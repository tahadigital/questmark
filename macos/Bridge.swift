import Cocoa
import Foundation
import WebKit

final class QuestmarkBridge: NSObject, WKScriptMessageHandler {
    private struct SaveSession {
        let handle: String
        let name: String
        let mime: String
        let tempURL: URL
        let fileHandle: FileHandle
    }

    weak var webView: WKWebView?
    weak var window: NSWindow?

    private let ioQueue = DispatchQueue(label: "com.questmark.bridge.io")
    private var sessions: [String: SaveSession] = [:]
    private let sessionsLock = NSLock()

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "questmarkNative" else { return }

        let dict: [String: Any]
        if let rawStr = message.body as? String,
           let data = rawStr.data(using: .utf8),
           let parsed = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
            dict = parsed
        } else if let rawDict = message.body as? [String: Any] {
            dict = rawDict
        } else {
            return
        }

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
            let mode = args["mode"] as? String ?? "light"
            let bg = args["bg"] as? String ?? (mode == "dark" ? "#111315" : "#F6F5F1")
            applyTheme(mode: mode, bgHex: bg)
            resolveJS(id: id, ok: true, payload: [:])
        case "openExternal":
            if let urlStr = args["url"] as? String, let url = URL(string: urlStr) {
                DispatchQueue.main.async {
                    NSWorkspace.shared.open(url)
                }
            }
            resolveJS(id: id, ok: true, payload: [:])
        case "exitApp":
            resolveJS(id: id, ok: true, payload: [:])
            DispatchQueue.main.async {
                NSApp.terminate(nil)
            }
        default:
            rejectJS(id: id, error: "Unknown bridge method: \(method)")
        }
    }

    private func handleSaveBegin(id: String, args: [String: Any]) {
        ioQueue.async { [weak self] in
            guard let self = self else { return }
            let rawName = args["name"] as? String ?? "questmark-dosya"
            let safeName = self.sanitizeFilename(rawName)
            let mime = args["mime"] as? String ?? "application/octet-stream"
            let handle = UUID().uuidString

            do {
                let dir = FileManager.default.temporaryDirectory
                    .appendingPathComponent("questmark-exports", isDirectory: true)
                try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
                let tempURL = dir.appendingPathComponent("\(handle)_\(safeName)")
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

            self.sessionsLock.lock()
            let session = self.sessions[handle]
            self.sessionsLock.unlock()

            guard let session = session else {
                self.rejectJS(id: id, error: "Invalid save handle")
                return
            }

            if !b64.isEmpty {
                guard let chunkData = Data(base64Encoded: b64, options: .ignoreUnknownCharacters) else {
                    self.rejectJS(id: id, error: "Invalid base64 chunk")
                    return
                }
                do {
                    try session.fileHandle.write(contentsOf: chunkData)
                } catch {
                    self.rejectJS(id: id, error: error.localizedDescription)
                    return
                }
            }
            self.resolveJS(id: id, ok: true, payload: [:])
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
                // Rename temp file to clean filename for sharing sheet
                let shareDir = FileManager.default.temporaryDirectory
                    .appendingPathComponent("questmark-share", isDirectory: true)
                try? FileManager.default.createDirectory(at: shareDir, withIntermediateDirectories: true)
                let shareURL = shareDir.appendingPathComponent(session.name)
                try? FileManager.default.removeItem(at: shareURL)
                try? FileManager.default.moveItem(at: session.tempURL, to: shareURL)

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
        guard let urlStr = args["url"] as? String, let url = URL(string: urlStr) else {
            rejectJS(id: id, error: "Invalid URL")
            return
        }

        let method = (args["method"] as? String ?? "GET").uppercased()
        let headers = args["headers"] as? [String: String] ?? [:]
        let body = args["body"] as? String
        let timeoutMs = args["timeoutMs"] as? Double ?? 45_000

        var request = URLRequest(url: url)
        request.httpMethod = method
        request.timeoutInterval = max(1.0, min(120.0, timeoutMs / 1000.0))

        for (k, v) in headers {
            request.setValue(v, forHTTPHeaderField: k)
        }

        if let body = body, method != "GET" && method != "HEAD" {
            request.httpBody = body.data(using: .utf8)
        }

        let task = URLSession.shared.dataTask(with: request) { [weak self] data, response, error in
            guard let self = self else { return }
            if let error = error {
                self.rejectJS(id: id, error: error.localizedDescription)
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
            if mode == "dark" {
                win.appearance = NSAppearance(named: .darkAqua)
            } else {
                win.appearance = NSAppearance(named: .aqua)
            }
            if let color = NSColor.fromHex(bgHex) {
                win.backgroundColor = color
            }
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
        let invalid = CharacterSet(charactersIn: "\\/:*?\"<>|\u{0000}")
        let cleaned = raw.components(separatedBy: invalid).joined(separator: "_").trimmingCharacters(in: .whitespacesAndNewlines)
        return cleaned.isEmpty ? "questmark-dosya" : cleaned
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
