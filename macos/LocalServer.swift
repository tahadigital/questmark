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
        self.wwwRoot = wwwRoot.standardizedFileURL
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
        connection.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, _, error in
            guard let self = self else {
                connection.cancel()
                return
            }
            if error != nil || data == nil || data!.isEmpty {
                connection.cancel()
                return
            }
            let response = self.buildResponse(for: data!)
            connection.send(content: response, completion: .contentProcessed { _ in
                connection.cancel()
            })
        }
    }

    private func buildResponse(for requestData: Data) -> Data {
        guard let requestStr = String(data: requestData, encoding: .utf8),
              let firstLine = requestStr.components(separatedBy: "\r\n").first else {
            return httpError(status: 400, reason: "Bad Request")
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
        let pathOnly = rawTarget.split(separator: "?", maxSplits: 1).first.map(String.init) ?? "/"
        let decodedPath = pathOnly.removingPercentEncoding ?? pathOnly

        var relPath = decodedPath.hasPrefix("/") ? String(decodedPath.dropFirst()) : decodedPath
        if relPath.isEmpty {
            relPath = "index.html"
        }

        var fileURL = wwwRoot.appendingPathComponent(relPath).standardizedFileURL
        // Guard against path traversal
        if fileURL.path != canonicalRootPath && !fileURL.path.hasPrefix(canonicalRootPath + "/") {
            return httpError(status: 403, reason: "Forbidden")
        }

        let fm = FileManager.default
        var isDir: ObjCBool = false
        if fm.fileExists(atPath: fileURL.path, isDirectory: &isDir) {
            if isDir.boolValue {
                fileURL = fileURL.appendingPathComponent("index.html")
            }
        } else if fileURL.pathExtension.isEmpty {
            // SPA fallback for extensionless paths
            fileURL = wwwRoot.appendingPathComponent("index.html")
        }

        guard fm.fileExists(atPath: fileURL.path, isDirectory: &isDir),
              !isDir.boolValue,
              let body = try? Data(contentsOf: fileURL) else {
            return httpError(status: 404, reason: "Not Found")
        }

        let mime = mimeType(for: fileURL.pathExtension.lowercased())
        let noCacheNames: Set<String> = ["index.html", "sw.js", "registerSW.js", "manifest.webmanifest"]
        let cacheHeader = noCacheNames.contains(fileURL.lastPathComponent)
            ? "no-cache, no-store, must-revalidate"
            : "public, max-age=31536000"

        var header = "HTTP/1.1 200 OK\r\n"
        header += "Content-Type: \(mime)\r\n"
        header += "Content-Length: \(body.count)\r\n"
        header += "Cache-Control: \(cacheHeader)\r\n"
        header += "X-Content-Type-Options: nosniff\r\n"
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
