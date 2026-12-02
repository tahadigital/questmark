import Cocoa
import Foundation
import WebKit

final class QuestmarkBridge: NSObject, WKScriptMessageHandler {
    private final class SaveSession {
        let handle: String
        let name: String
        let mime: String
        let tempURL: URL
        let fileHandle: FileHandle
        var bytesWritten: Int = 0

        init(handle: String, name: String, mime: String, tempURL: URL, fileHandle: FileHandle) {
            self.handle = handle
            self.name = name
            self.mime = mime
            self.tempURL = tempURL
            self.fileHandle = fileHandle
        }
    }

    private static let maxConcurrentSessions = 8
    private static let maxBase64ChunkChars = 2 * 1024 * 1024     // ~1.5 MiB decoded (web sends ~683 KiB)
    private static let maxTotalSaveBytes = 250 * 1024 * 1024     // 250 MiB cap per export
    private static let maxHttpPayloadBytes = 10 * 1024 * 1024    // 10 MiB cap for AI/HTTP bridge

    weak var webView: WKWebView?
    weak var window: NSWindow?
    var allowedPort: UInt16 = 0

    private final class HttpRedirectGuard: NSObject, URLSessionTaskDelegate {
        func urlSession(
            _ session: URLSession,
            task: URLSessionTask,
            willPerformHTTPRedirection response: HTTPURLResponse,
            newRequest request: URLRequest,
            completionHandler: @escaping (URLRequest?) -> Void
        ) {
            guard let nextURL = request.url, QuestmarkBridge.isAllowedHttpURL(nextURL) else {
                completionHandler(nil)
                return
            }
            completionHandler(request)
        }
    }

    private let ioQueue = DispatchQueue(label: "com.questmark.bridge.io")
    private var sessions: [String: SaveSession] = [:]
    private let sessionsLock = NSLock()
    private let httpRedirectGuard = HttpRedirectGuard()
    private lazy var httpSession: URLSession = {
        let cfg = URLSessionConfiguration.ephemeral
        cfg.httpShouldSetCookies = false
        return URLSession(configuration: cfg, delegate: httpRedirectGuard, delegateQueue: nil)
    }()

    static func isAllowedHttpURL(_ url: URL) -> Bool {
        guard let scheme = url.scheme?.lowercased() else { return false }
        if scheme == "https" {
            return url.host != nil && !(url.host ?? "").isEmpty
        }
        if scheme == "http" {
            let host = (url.host ?? "").lowercased()
            return host == "127.0.0.1" || host == "localhost"
        }
        return false
    }

    private func isTrustedOrigin(_ frameInfo: WKFrameInfo) -> Bool {
        guard frameInfo.isMainFrame else { return false }
        guard allowedPort != 0 else { return false }
        let origin = frameInfo.securityOrigin
        guard origin.protocol.lowercased() == "http" else { return false }
        guard origin.host == "127.0.0.1" else { return false }
        guard origin.port == Int(allowedPort) else { return false }
        return true
    }

    private func parseMessageBody(_ body: Any) -> [String: Any]? {
        if let rawStr = body as? String {
            guard rawStr.utf8.count <= Self.maxBase64ChunkChars + 65_536,
                  let data = rawStr.data(using: .utf8),
                  let parsed = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
                return nil
            }
            return parsed
        }
        return body as? [String: Any]
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        // Strict origin validation: only main frame loaded from our 127.0.0.1 loopback server
        guard isTrustedOrigin(message.frameInfo) else { return }

        if message.name == "questmark" {
            guard let dict = parseMessageBody(message.body) else { return }
            let msgType = (dict["type"] as? String ?? "").lowercased()
            if msgType == "theme" {
                let rawTheme = (dict["theme"] as? String ?? dict["mode"] as? String ?? "light").lowercased()
                let resolved = rawTheme == "dark" ? "dark" : "light"
                let bg = dict["bg"] as? String ?? (resolved == "dark" ? "#111315" : "#F6F5F1")
                applyTheme(mode: resolved, bgHex: bg)
            }
            return
        }

        guard message.name == "questmarkNative" else { return }
        guard let dict = parseMessageBody(message.body) else { return }

        let id = dict["id"] as? String ?? ""
        let method = dict["method"] as? String ?? ""
        let args = dict["args"] as? [String: Any] ?? [:]

        switch method {
        case "saveBegin":
            handleSaveBegin(id: id, args: args)
        case "saveChunk":
            handleSaveChunk(id: id, args: args)
        case "saveEnd":
            handleSaveEnd(id: id, args: args)
        case "http":
            handleHttp(id: id, args: args)
        case "haptic":
            resolveJS(id: id, ok: true, payload: [:])
        case "setTheme":
            let rawMode = (args["mode"] as? String ?? args["theme"] as? String ?? "light").lowercased()
            let mode = rawMode == "dark" ? "dark" : "light"
            let bg = args["bg"] as? String ?? (mode == "dark" ? "#111315" : "#F6F5F1")
            applyTheme(mode: mode, bgHex: bg)
            resolveJS(id: id, ok: true, payload: [:])
        case "openExternal":
            handleOpenExternal(id: id, args: args)
        case "exitApp":
            resolveJS(id: id, ok: true, payload: [:])
            DispatchQueue.main.async {
                NSApp.terminate(nil)
            }
        default:
            rejectJS(id: id, error: "Unknown bridge method: \(method)")
        }
    }

    private func handleOpenExternal(id: String, args: [String: Any]) {
        guard let urlStr = args["url"] as? String,
              let url = URL(string: urlStr.trimmingCharacters(in: .whitespacesAndNewlines)),
              let scheme = url.scheme?.lowercased(),
              scheme == "https" || scheme == "http" || scheme == "mailto" else {
            rejectJS(id: id, error: "Unsupported external URL scheme")
            return
        }
        DispatchQueue.main.async {
            NSWorkspace.shared.open(url)
        }
        resolveJS(id: id, ok: true, payload: [:])
    }

    private func handleSaveBegin(id: String, args: [String: Any]) {
        ioQueue.async { [weak self] in
            guard let self = self else { return }

            self.sessionsLock.lock()
            let activeCount = self.sessions.count
            self.sessionsLock.unlock()

            guard activeCount < Self.maxConcurrentSessions else {
                self.rejectJS(id: id, error: "Too many concurrent export sessions")
                return
            }

            if let declaredTotal = args["totalBytes"] as? NSNumber,
               declaredTotal.intValue > Self.maxTotalSaveBytes {
                self.rejectJS(id: id, error: "Export payload exceeds size limit")
                return
            }

            let rawName = args["name"] as? String ?? "questmark-dosya"
            let safeName = self.sanitizeFilename(rawName)
            let mime = args["mime"] as? String ?? "application/octet-stream"
            let handle = UUID().uuidString

            do {
                let dir = FileManager.default.temporaryDirectory
                    .appendingPathComponent("questmark-exports", isDirectory: true)
                    .standardizedFileURL
                try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
                let tempURL = dir.appendingPathComponent("\(handle)_\(safeName)").standardizedFileURL
                guard tempURL.deletingLastPathComponent() == dir,
                      tempURL.path.hasPrefix(dir.path + "/") else {
                    self.rejectJS(id: id, error: "Invalid export destination")
                    return
                }
                FileManager.default.createFile(atPath: tempURL.path, contents: nil)
                let fh = try FileHandle(forWritingTo: tempURL)

                self.sessionsLock.lock()
                self.sessions[handle] = SaveSession(
                    handle: handle,
                    name: safeName,
                    mime: mime,
                    tempURL: tempURL,
                    fileHandle: fh
                )
                self.sessionsLock.unlock()

                self.resolveJS(id: id, ok: true, payload: ["handle": handle])
            } catch {
                self.rejectJS(id: id, error: error.localizedDescription)
            }
        }
    }

    private func handleSaveChunk(id: String, args: [String: Any]) {
        ioQueue.async { [weak self] in
            guard let self = self else { return }
            let handle = args["handle"] as? String ?? ""
            let b64 = args["b64"] as? String ?? ""

            guard b64.utf8.count <= Self.maxBase64ChunkChars else {
                self.abortSession(handle: handle)
                self.rejectJS(id: id, error: "Chunk payload exceeds size limit")
                return
            }

            self.sessionsLock.lock()
            let session = self.sessions[handle]
            self.sessionsLock.unlock()

            guard let session = session else {
                self.rejectJS(id: id, error: "Invalid save handle")
                return
            }

            if !b64.isEmpty {
                guard let chunkData = Data(base64Encoded: b64, options: .ignoreUnknownCharacters) else {
                    self.abortSession(handle: handle)
                    self.rejectJS(id: id, error: "Invalid base64 chunk")
                    return
                }
                if session.bytesWritten + chunkData.count > Self.maxTotalSaveBytes {
                    self.abortSession(handle: handle)
                    self.rejectJS(id: id, error: "Export exceeds maximum allowed size")
                    return
                }
                do {
                    try session.fileHandle.write(contentsOf: chunkData)
                    session.bytesWritten += chunkData.count
                } catch {
                    self.abortSession(handle: handle)
                    self.rejectJS(id: id, error: error.localizedDescription)
                    return
                }
            }
            self.resolveJS(id: id, ok: true, payload: [:])
        }
    }

    private func abortSession(handle: String) {
        sessionsLock.lock()
        let session = sessions.removeValue(forKey: handle)
        sessionsLock.unlock()
        if let session = session {
            try? session.fileHandle.close()
            try? FileManager.default.removeItem(at: session.tempURL)
        }
    }

    private func handleSaveEnd(id: String, args: [String: Any]) {
        ioQueue.async { [weak self] in
            guard let self = self else { return }
            let handle = args["handle"] as? String ?? ""
            let action = args["action"] as? String ?? "save"

            self.sessionsLock.lock()
            let session = self.sessions.removeValue(forKey: handle)
            self.sessionsLock.unlock()

            guard let session = session else {
                self.rejectJS(id: id, error: "Invalid save handle")
                return
            }

            do {
                try session.fileHandle.synchronize()
                try session.fileHandle.close()
            } catch {
                try? FileManager.default.removeItem(at: session.tempURL)
                self.rejectJS(id: id, error: error.localizedDescription)
                return
            }

            if action == "share" {
                let shareRoot = FileManager.default.temporaryDirectory
                    .appendingPathComponent("questmark-share", isDirectory: true)
                    .appendingPathComponent(session.handle, isDirectory: true)
                    .standardizedFileURL
                try? FileManager.default.createDirectory(at: shareRoot, withIntermediateDirectories: true)
                let shareURL = shareRoot.appendingPathComponent(session.name).standardizedFileURL
                guard shareURL.deletingLastPathComponent() == shareRoot,
                      shareURL.path.hasPrefix(shareRoot.path + "/") else {
                    try? FileManager.default.removeItem(at: session.tempURL)
                    self.rejectJS(id: id, error: "Invalid share filename")
                    return
                }
                try? FileManager.default.removeItem(at: shareURL)
                do {
                    try FileManager.default.moveItem(at: session.tempURL, to: shareURL)
                } catch {
                    try? FileManager.default.removeItem(at: session.tempURL)
                    self.rejectJS(id: id, error: error.localizedDescription)
                    return
                }

                DispatchQueue.main.async {
                    guard let view = self.webView else {
                        self.rejectJS(id: id, error: "WebView unavailable")
                        return
                    }
                    let picker = NSSharingServicePicker(items: [shareURL])
                    let anchor = NSRect(x: view.bounds.midX - 1, y: view.bounds.midY - 1, width: 2, height: 2)
                    picker.show(relativeTo: anchor, of: view, preferredEdge: .minY)
                    self.resolveJS(id: id, ok: true, payload: ["ok": true])
                }
                return
            }

            // Native NSSavePanel
            DispatchQueue.main.async {
                let panel = NSSavePanel()
                panel.canCreateDirectories = true
                panel.nameFieldStringValue = session.name
                panel.title = "Questmark — Dosyayı Kaydet"

                if let docsDir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first {
                    let qmDir = docsDir.appendingPathComponent("Questmark", isDirectory: true)
                    try? FileManager.default.createDirectory(at: qmDir, withIntermediateDirectories: true)
                    panel.directoryURL = qmDir
                }

                let finish: (NSApplication.ModalResponse) -> Void = { response in
                    if response == .OK, let dest = panel.url {
                        self.ioQueue.async {
                            do {
                                if FileManager.default.fileExists(atPath: dest.path) {
                                    try FileManager.default.removeItem(at: dest)
                                }
                                try FileManager.default.moveItem(at: session.tempURL, to: dest)
                                self.resolveJS(id: id, ok: true, payload: ["ok": true, "path": dest.path])
                            } catch {
                                try? FileManager.default.removeItem(at: session.tempURL)
                                self.rejectJS(id: id, error: error.localizedDescription)
                            }
                        }
                    } else {
                        try? FileManager.default.removeItem(at: session.tempURL)
                        self.resolveJS(id: id, ok: false, payload: ["ok": false, "canceled": true])
                    }
                }

                if let win = self.window {
                    panel.beginSheetModal(for: win, completionHandler: finish)
                } else {
                    panel.begin(completionHandler: finish)
                }
            }
        }
    }

    private func handleHttp(id: String, args: [String: Any]) {
        guard let urlStr = args["url"] as? String,
              let url = URL(string: urlStr.trimmingCharacters(in: .whitespacesAndNewlines)),
              Self.isAllowedHttpURL(url) else {
            rejectJS(id: id, error: "Invalid or unsupported URL")
            return
        }

        let method = (args["method"] as? String ?? "GET").uppercased()
        guard method == "GET" || method == "POST" else {
            rejectJS(id: id, error: "Unsupported HTTP method")
            return
        }

        let headers = args["headers"] as? [String: String] ?? [:]
        let body = args["body"] as? String
        let timeoutMs = args["timeoutMs"] as? Double ?? 45_000

        var request = URLRequest(url: url)
        request.httpMethod = method
        request.timeoutInterval = max(1.0, min(120.0, timeoutMs / 1000.0))

        for (k, v) in headers {
            if k.contains("\r") || k.contains("\n") || v.contains("\r") || v.contains("\n") {
                rejectJS(id: id, error: "Invalid HTTP header")
                return
            }
            request.setValue(v, forHTTPHeaderField: k)
        }

        if let body = body, method != "GET" {
            guard let bodyData = body.data(using: .utf8),
                  bodyData.count <= Self.maxHttpPayloadBytes else {
                rejectJS(id: id, error: "HTTP request body exceeds limit")
                return
            }
            request.httpBody = bodyData
        }

        let task = httpSession.dataTask(with: request) { [weak self] data, response, error in
            guard let self = self else { return }
            if let error = error {
                self.rejectJS(id: id, error: error.localizedDescription)
                return
            }
            if let finalUrl = response?.url, !Self.isAllowedHttpURL(finalUrl) {
                self.rejectJS(id: id, error: "Disallowed redirect destination")
                return
            }
            if let data = data, data.count > Self.maxHttpPayloadBytes {
                self.rejectJS(id: id, error: "HTTP response exceeds size limit")
                return
            }
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            let text = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
            self.resolveJS(id: id, ok: true, payload: ["status": status, "text": text])
        }
        task.resume()
    }

    func applyTheme(mode: String, bgHex: String) {
        DispatchQueue.main.async { [weak self] in
            guard let win = self?.window else { return }
            let isDark = mode.lowercased() == "dark"
            win.appearance = NSAppearance(named: isDark ? .darkAqua : .aqua)
            win.titlebarAppearsTransparent = false
            if let color = NSColor.fromHex(bgHex) {
                win.backgroundColor = color
            } else {
                win.backgroundColor = isDark
                    ? NSColor(srgbRed: 0.067, green: 0.075, blue: 0.082, alpha: 1.0)
                    : NSColor(srgbRed: 0.965, green: 0.961, blue: 0.945, alpha: 1.0)
            }
            win.invalidateShadow()
        }
    }

    func cleanup() {
        sessionsLock.lock()
        let active = sessions.values
        sessions.removeAll()
        sessionsLock.unlock()
        for s in active {
            try? s.fileHandle.close()
            try? FileManager.default.removeItem(at: s.tempURL)
        }
    }

    private func resolveJS(id: String, ok: Bool, payload: [String: Any]) {
        guard !id.isEmpty else { return }
        let payloadData = (try? JSONSerialization.data(withJSONObject: payload)) ?? Data("{}".utf8)
        let payloadJsonStr = String(data: payloadData, encoding: .utf8) ?? "{}"

        // Safely quote both id and payload string via JSON array encoding
        guard let argsData = try? JSONSerialization.data(withJSONObject: [id, payloadJsonStr]),
              let argsArrayJson = String(data: argsData, encoding: .utf8) else {
            return
        }

        let js = "(function(a){ if (window.__qmNative) window.__qmNative.resolve(a[0], \(ok ? "true" : "false"), a[1]); })(\(argsArrayJson));"
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    private func rejectJS(id: String, error: String) {
        resolveJS(id: id, ok: false, payload: ["error": error])
    }

    private func sanitizeFilename(_ raw: String) -> String {
        // Strip path separators, null bytes, control chars, and shell/filesystem metacharacters
        let baseOnly = raw
            .replacingOccurrences(of: "\\", with: "/")
            .split(separator: "/")
            .last
            .map(String.init) ?? ""

        let invalid = CharacterSet(charactersIn: "\\/:*?\"<>|\u{0000}")
            .union(.controlCharacters)
            .union(.newlines)

        var cleaned = baseOnly
            .components(separatedBy: invalid)
            .joined(separator: "_")
            .trimmingCharacters(in: .whitespacesAndNewlines)

        // Prevent hidden dotfiles or relative traversal names like "." / ".."
        while cleaned.hasPrefix(".") {
            cleaned.removeFirst()
        }
        cleaned = cleaned.replacingOccurrences(of: "..", with: "_")
            .trimmingCharacters(in: .whitespacesAndNewlines)

        if cleaned.isEmpty {
            return "questmark-dosya"
        }

        // Cap length while preserving extension when possible
        if cleaned.count > 120 {
            let ns = cleaned as NSString
            let ext = ns.pathExtension
            if !ext.isEmpty && ext.count <= 12 {
                let stemLimit = 120 - ext.count - 1
                let stem = String(ns.deletingPathExtension.prefix(max(1, stemLimit)))
                cleaned = "\(stem).\(ext)"
            } else {
                cleaned = String(cleaned.prefix(120))
            }
        }
        return cleaned
    }
}

private extension NSColor {
    static func fromHex(_ hex: String) -> NSColor? {
        var str = hex.trimmingCharacters(in: .whitespacesAndNewlines)
        if str.hasPrefix("#") { str.removeFirst() }
        guard str.count == 6, let val = UInt64(str, radix: 16) else { return nil }
        let r = CGFloat((val >> 16) & 0xFF) / 255.0
        let g = CGFloat((val >> 8) & 0xFF) / 255.0
        let b = CGFloat(val & 0xFF) / 255.0
        return NSColor(srgbRed: r, green: g, blue: b, alpha: 1.0)
    }
}
