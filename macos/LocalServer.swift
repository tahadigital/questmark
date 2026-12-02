import Foundation
import Network

final class LocalServer {
    enum ServerError: Error, LocalizedError {
        case noAvailablePort
        case failedToStart(String)

        var errorDescription: String? {
            switch self {
            case .noAvailablePort:
                return "No available loopback port found in range 47831..47850."
            case .failedToStart(let msg):
                return "Failed to start local server: \(msg)"
            }
        }
    }

    private static let maxHeaderBytes = 16 * 1024

    private let wwwRoot: URL
    private let canonicalRootPath: String
    private let queue = DispatchQueue(label: "com.questmark.localserver", attributes: .concurrent)
    private var listener: NWListener?
    private(set) var port: UInt16 = 0

    var baseURL: URL {
        URL(string: "http://127.0.0.1:\(port)/index.html")!
    }

    var origin: String {
        "http://127.0.0.1:\(port)"
    }

    init(wwwRoot: URL) {
        self.wwwRoot = wwwRoot.resolvingSymlinksInPath().standardizedFileURL
        self.canonicalRootPath = self.wwwRoot.path
    }

    @discardableResult
    func start(preferredPort: UInt16 = 47831, maxPort: UInt16 = 47850) throws -> UInt16 {
        for candidate in preferredPort...maxPort {
            if let started = tryStart(on: candidate) {
                self.listener = started
                self.port = candidate
                return candidate
            }
        }
        throw ServerError.noAvailablePort
    }

    func stop() {
        listener?.cancel()
        listener = nil
    }

    private func tryStart(on candidatePort: UInt16) -> NWListener? {
        guard let nwPort = NWEndpoint.Port(rawValue: candidatePort) else {
            return nil
        }

        let params = NWParameters.tcp
        params.allowLocalEndpointReuse = true
        params.requiredLocalEndpoint = NWEndpoint.hostPort(
            host: NWEndpoint.Host("127.0.0.1"),
            port: nwPort
        )

        guard let candidateListener = try? NWListener(using: params) else {
            return nil
        }

        let sem = DispatchSemaphore(value: 0)
        var didReady = false
        var finished = false
        let lock = NSLock()

        candidateListener.stateUpdateHandler = { state in
            lock.lock()
            let alreadyFinished = finished
            switch state {
            case .ready:
                if !alreadyFinished {
                    didReady = true
                    finished = true
                    sem.signal()
                }
            case .failed, .cancelled:
                if !alreadyFinished {
                    didReady = false
                    finished = true
                    sem.signal()
                }
            default:
                break
            }
            lock.unlock()
        }

        candidateListener.newConnectionHandler = { [weak self] connection in
            self?.handleConnection(connection)
        }

        candidateListener.start(queue: queue)
        _ = sem.wait(timeout: .now() + 2.0)

        if didReady {
            return candidateListener
        } else {
            candidateListener.cancel()
            return nil
        }
    }

    private func handleConnection(_ connection: NWConnection) {
        connection.start(queue: queue)
        receiveRequest(connection: connection, buffer: Data())
    }

    private func receiveRequest(connection: NWConnection, buffer: Data) {
        let remaining = Self.maxHeaderBytes - buffer.count + 1
        guard remaining > 0 else {
            sendAndClose(connection, data: httpError(status: 431, reason: "Request Header Fields Too Large"))
            return
        }

        connection.receive(minimumIncompleteLength: 1, maximumLength: remaining) { [weak self] data, _, isComplete, error in
            guard let self = self else {
                connection.cancel()
                return
            }
            if error != nil {
                connection.cancel()
                return
            }

            var nextBuffer = buffer
            if let chunk = data, !chunk.isEmpty {
                nextBuffer.append(chunk)
            }

            if nextBuffer.count > Self.maxHeaderBytes {
                self.sendAndClose(connection, data: self.httpError(status: 431, reason: "Request Header Fields Too Large"))
                return
            }

            let headerEnd = Data("\r\n\r\n".utf8)
            if nextBuffer.range(of: headerEnd) != nil || isComplete {
                guard !nextBuffer.isEmpty else {
                    connection.cancel()
                    return
                }
                let response = self.buildResponse(for: nextBuffer)
                self.sendAndClose(connection, data: response)
                return
            }

            self.receiveRequest(connection: connection, buffer: nextBuffer)
        }
    }

    private func sendAndClose(_ connection: NWConnection, data: Data) {
        connection.send(content: data, completion: .contentProcessed { _ in
            connection.cancel()
        })
    }

    private func isAllowedHostHeader(_ rawHost: String) -> Bool {
        let host = rawHost.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if host == "127.0.0.1" || host == "127.0.0.1:\(port)" {
            return true
        }
        return false
    }

    private func isInsideRoot(_ url: URL) -> Bool {
        let resolved = url.resolvingSymlinksInPath().standardizedFileURL.path
        return resolved == canonicalRootPath || resolved.hasPrefix(canonicalRootPath + "/")
    }

    private func buildResponse(for requestData: Data) -> Data {
        guard requestData.count <= Self.maxHeaderBytes,
              let requestStr = String(data: requestData, encoding: .utf8) else {
            return httpError(status: 400, reason: "Bad Request")
        }

        let lines = requestStr.components(separatedBy: "\r\n")
        guard let firstLine = lines.first, !firstLine.isEmpty else {
            return httpError(status: 400, reason: "Bad Request")
        }

        // Validate Host header when present to prevent DNS rebinding against loopback
        for line in lines.dropFirst() {
            if line.isEmpty { break }
            if let colon = line.firstIndex(of: ":") {
                let name = line[..<colon].trimmingCharacters(in: .whitespaces).lowercased()
                if name == "host" {
                    let value = String(line[line.index(after: colon)...])
                    if !isAllowedHostHeader(value) {
                        return httpError(status: 403, reason: "Forbidden")
                    }
                }
            }
        }

        let parts = firstLine.split(separator: " ")
        guard parts.count >= 2 else {
            return httpError(status: 400, reason: "Bad Request")
        }

        let method = String(parts[0]).uppercased()
        guard method == "GET" || method == "HEAD" else {
            return httpError(status: 405, reason: "Method Not Allowed")
        }

        let rawTarget = String(parts[1])
        guard rawTarget.count <= 2048 else {
            return httpError(status: 414, reason: "URI Too Long")
        }

        let pathOnly = rawTarget.split(separator: "?", maxSplits: 1).first.map(String.init) ?? "/"
        let lowerRawPath = pathOnly.lowercased()
        if lowerRawPath.contains("%00") || lowerRawPath.contains("\u{0000}") ||
           lowerRawPath.contains("\\") || lowerRawPath.contains("%5c") ||
           lowerRawPath.contains("..") || lowerRawPath.contains("%2e%2e") {
            return httpError(status: 403, reason: "Forbidden")
        }

        guard let decodedPath = pathOnly.removingPercentEncoding else {
            return httpError(status: 400, reason: "Bad Request")
        }

        if decodedPath.contains("\u{0000}") || decodedPath.contains("\\") {
            return httpError(status: 403, reason: "Forbidden")
        }

        let segments = decodedPath.split(separator: "/", omittingEmptySubsequences: true)
        for seg in segments {
            if seg == "." || seg == ".." {
                return httpError(status: 403, reason: "Forbidden")
            }
        }

        var relPath = decodedPath.hasPrefix("/") ? String(decodedPath.dropFirst()) : decodedPath
        if relPath.isEmpty {
            relPath = "index.html"
        }

        var fileURL = wwwRoot.appendingPathComponent(relPath).standardizedFileURL
        guard isInsideRoot(fileURL) else {
            return httpError(status: 403, reason: "Forbidden")
        }

        let fm = FileManager.default
        var isDir: ObjCBool = false
        if fm.fileExists(atPath: fileURL.path, isDirectory: &isDir) {
            if isDir.boolValue {
                // Never expose directory listings; only serve index.html inside root
                fileURL = fileURL.appendingPathComponent("index.html").standardizedFileURL
            }
        } else if fileURL.pathExtension.isEmpty {
            // SPA fallback for extensionless paths
            fileURL = wwwRoot.appendingPathComponent("index.html").standardizedFileURL
        }

        let canonicalFileURL = fileURL.resolvingSymlinksInPath().standardizedFileURL
        guard isInsideRoot(canonicalFileURL) else {
            return httpError(status: 403, reason: "Forbidden")
        }

        guard fm.fileExists(atPath: canonicalFileURL.path, isDirectory: &isDir),
              !isDir.boolValue,
              let body = try? Data(contentsOf: canonicalFileURL) else {
            return httpError(status: 404, reason: "Not Found")
        }

        let mime = mimeType(for: canonicalFileURL.pathExtension.lowercased())
        let noCacheNames: Set<String> = ["index.html", "sw.js", "registerSW.js", "manifest.webmanifest"]
        let cacheHeader = noCacheNames.contains(canonicalFileURL.lastPathComponent)
            ? "no-cache, no-store, must-revalidate"
            : "public, max-age=31536000"

        var header = "HTTP/1.1 200 OK\r\n"
        header += "Content-Type: \(mime)\r\n"
        header += "Content-Length: \(body.count)\r\n"
        header += "Cache-Control: \(cacheHeader)\r\n"
        header += "X-Content-Type-Options: nosniff\r\n"
        header += "Referrer-Policy: no-referrer\r\n"
        header += "X-Frame-Options: DENY\r\n"
        header += "Cross-Origin-Resource-Policy: same-origin\r\n"
        header += "Connection: close\r\n\r\n"

        var out = Data(header.utf8)
        if method == "GET" {
            out.append(body)
        }
        return out
    }

    private func httpError(status: Int, reason: String) -> Data {
        let body = Data("\(status) \(reason)".utf8)
        var header = "HTTP/1.1 \(status) \(reason)\r\n"
        header += "Content-Type: text/plain; charset=utf-8\r\n"
        header += "Content-Length: \(body.count)\r\n"
        header += "X-Content-Type-Options: nosniff\r\n"
        header += "Referrer-Policy: no-referrer\r\n"
        header += "X-Frame-Options: DENY\r\n"
        header += "Connection: close\r\n\r\n"
        var out = Data(header.utf8)
        out.append(body)
        return out
    }

    private func mimeType(for ext: String) -> String {
        switch ext {
        case "html", "htm": return "text/html; charset=utf-8"
        case "js", "mjs": return "application/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "json": return "application/json; charset=utf-8"
        case "webmanifest": return "application/manifest+json; charset=utf-8"
        case "wasm": return "application/wasm"
        case "svg": return "image/svg+xml; charset=utf-8"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "webp": return "image/webp"
        case "gif": return "image/gif"
        case "ico": return "image/x-icon"
        case "ttf": return "font/ttf"
        case "otf": return "font/otf"
        case "woff": return "font/woff"
        case "woff2": return "font/woff2"
        case "pdf": return "application/pdf"
        case "txt": return "text/plain; charset=utf-8"
        default: return "application/octet-stream"
        }
    }
}
