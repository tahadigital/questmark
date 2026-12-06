import Cocoa
import Foundation
import WebKit

@main
final class QuestmarkAppDelegate: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate {
    static func main() {
        let app = NSApplication.shared
        let delegate = QuestmarkAppDelegate()
        app.delegate = delegate
        app.setActivationPolicy(.regular)
        app.run()
    }

    private var window: NSWindow!
    private var webView: WKWebView!
    private var server: LocalServer!
    private let bridge = QuestmarkBridge()

    private var isSmokeMode = false
    private var isSmokeSeedMode = false
    private var smokeOutPath: String?
    private var smokeShotPath: String?
    private var smokeHandled = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        parseArgs()

        guard let wwwRoot = resolveWWWRoot() else {
            fputs("ERROR: Could not locate www bundle directory.\n", stderr)
            NSApp.terminate(nil)
            return
        }

        server = LocalServer(wwwRoot: wwwRoot)
        do {
            _ = try server.start(preferredPort: 47831, maxPort: 47850)
        } catch {
            fputs("ERROR: \(error.localizedDescription)\n", stderr)
            NSApp.terminate(nil)
            return
        }

        bridge.allowedPort = server.port

        setupMainMenu()
        setupWindowAndWebView()

        // Clear stale HTTP/ServiceWorker/CacheStorage caches across app version upgrades
        // while strictly preserving IndexedDB & localStorage user data.
        let cacheTypes: Set<String> = [
            WKWebsiteDataTypeDiskCache,
            WKWebsiteDataTypeMemoryCache,
            WKWebsiteDataTypeFetchCache,
            WKWebsiteDataTypeServiceWorkerRegistrations,
        ]
        let loadInitialPage = { [weak self] in
            guard let self = self else { return }
            let request = URLRequest(url: self.server.baseURL, cachePolicy: .reloadIgnoringLocalCacheData)
            self.webView.load(request)
        }
        WKWebsiteDataStore.default().removeData(ofTypes: cacheTypes, modifiedSince: .distantPast) {
            loadInitialPage()
        }

        if !isSmokeMode && !isSmokeSeedMode {
            window.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
        } else {
            // Keep window laid out off-front or visible so WKWebView paints properly for takeSnapshot
            window.orderBack(nil)
            DispatchQueue.main.asyncAfter(deadline: .now() + 18.0) { [weak self] in
                guard let self = self, !self.smokeHandled else { return }
                self.writeSmokeFailure("Timed out waiting for #root to render")
                exit(1)
            }
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        true
    }

    func applicationWillTerminate(_ notification: Notification) {
        bridge.cleanup()
        server?.stop()
    }

    private func parseArgs() {
        let args = CommandLine.arguments
        var i = 1
        while i < args.count {
            switch args[i] {
            case "--smoke":
                isSmokeMode = true
            case "--smoke-seed":
                isSmokeSeedMode = true
            case "--smoke-out":
                if i + 1 < args.count {
                    smokeOutPath = args[i + 1]
                    i += 1
                }
            case "--smoke-shot":
                if i + 1 < args.count {
                    smokeShotPath = args[i + 1]
                    i += 1
                }
            default:
                break
            }
            i += 1
        }
    }

    private func resolveWWWRoot() -> URL? {
        if let resURL = Bundle.main.resourceURL {
            let bundled = resURL.appendingPathComponent("www", isDirectory: true)
            if FileManager.default.fileExists(atPath: bundled.appendingPathComponent("index.html").path) {
                return bundled
            }
        }
        if let qmRoot = ProcessInfo.processInfo.environment["QM_ROOT"] {
            let fallback = URL(fileURLWithPath: qmRoot).appendingPathComponent("web/dist", isDirectory: true)
            if FileManager.default.fileExists(atPath: fallback.appendingPathComponent("index.html").path) {
                return fallback
            }
        }
        return nil
    }

    private func resolveDistDir() -> URL {
        if let qmRoot = ProcessInfo.processInfo.environment["QM_ROOT"] {
            return URL(fileURLWithPath: qmRoot).appendingPathComponent("dist", isDirectory: true)
        }
        let parent = Bundle.main.bundleURL.deletingLastPathComponent()
        if parent.lastPathComponent == "dist" {
            return parent
        }
        return URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
            .appendingPathComponent("dist", isDirectory: true)
    }

    private func setupWindowAndWebView() {
        let rect = NSRect(x: 0, y: 0, width: 1280, height: 820)
        window = NSWindow(
            contentRect: rect,
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = "Questmark"
        window.minSize = NSSize(width: 900, height: 600)
        window.titlebarAppearsTransparent = false
        window.toolbarStyle = .unified
        window.collectionBehavior.insert(.fullScreenPrimary)
        window.isReleasedWhenClosed = false

        // Initial appearance aligned to system preference until JS theme sync arrives
        let initialDark = NSApp.effectiveAppearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
        window.appearance = NSAppearance(named: initialDark ? .darkAqua : .aqua)
        window.backgroundColor = initialDark
            ? NSColor(srgbRed: 0.067, green: 0.075, blue: 0.082, alpha: 1.0)
            : NSColor(srgbRed: 0.965, green: 0.961, blue: 0.945, alpha: 1.0)

        window.center()
        if !isSmokeMode && !isSmokeSeedMode {
            window.setFrameAutosaveName("QuestmarkMainWindow")
        }

        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.userContentController.add(bridge, name: "questmarkNative")
        config.userContentController.add(bridge, name: "questmark")

        #if DEBUG
        config.preferences.setValue(true, forKey: "developerExtrasEnabled")
        #endif

        webView = WKWebView(frame: window.contentView!.bounds, configuration: config)
        webView.autoresizingMask = [.width, .height]
        webView.uiDelegate = self
        webView.navigationDelegate = self
        #if DEBUG
        if #available(macOS 13.3, *) {
            webView.isInspectable = true
        }
        #endif

        bridge.webView = webView
        bridge.window = window

        window.contentView?.addSubview(webView)
    }

    // MARK: - Native Turkish Menu Bar

    private func setupMainMenu() {
        let mainMenu = NSMenu()

        // App menu
        let appMenuItem = NSMenuItem()
        let appMenu = NSMenu(title: "Questmark")
        appMenu.addItem(withTitle: "Questmark Hakkında", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(makeItem("Ayarlar…", action: #selector(menuOpenSettings), key: ","))
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "Questmark'ı Gizle", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        let hideOthers = NSMenuItem(title: "Diğerlerini Gizle", action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h")
        hideOthers.keyEquivalentModifierMask = [.command, .option]
        appMenu.addItem(hideOthers)
        appMenu.addItem(withTitle: "Tümünü Göster", action: #selector(NSApplication.unhideAllApplications(_:)), keyEquivalent: "")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "Questmark'tan Çık", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appMenuItem.submenu = appMenu
        mainMenu.addItem(appMenuItem)

        // Dosya
        let fileMenuItem = NSMenuItem()
        let fileMenu = NSMenu(title: "Dosya")
        fileMenu.addItem(makeItem("Yeni Soru", action: #selector(menuNewQuestion), key: "n"))
        fileMenu.addItem(makeItem("Belge Tara", action: #selector(menuScanDoc), key: "n", mods: [.command, .shift]))
        fileMenu.addItem(makeItem("PDF'den Kırp", action: #selector(menuPdfImport), key: "i", mods: [.command, .shift]))
        fileMenu.addItem(NSMenuItem.separator())
        fileMenu.addItem(makeItem("Yedekle (.qmark)", action: #selector(menuExportBackup), key: "e"))
        fileMenu.addItem(makeItem("İçe Aktar (.qmark)", action: #selector(menuImportBackup), key: "i"))
        fileMenuItem.submenu = fileMenu
        mainMenu.addItem(fileMenuItem)

        // Düzenle (essential for Cmd+C/V/X/A/Z in WebView inputs & clipboard paste)
        let editMenuItem = NSMenuItem()
        let editMenu = NSMenu(title: "Düzenle")
        editMenu.addItem(withTitle: "Geri Al", action: Selector(("undo:")), keyEquivalent: "z")
        editMenu.addItem(withTitle: "Yinele", action: Selector(("redo:")), keyEquivalent: "Z")
        editMenu.addItem(NSMenuItem.separator())
        editMenu.addItem(withTitle: "Kes", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "Kopyala", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "Yapıştır", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "Tümünü Seç", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editMenuItem.submenu = editMenu
        mainMenu.addItem(editMenuItem)

        // Görünüm
        let viewMenuItem = NSMenuItem()
        let viewMenu = NSMenu(title: "Görünüm")
        viewMenu.addItem(makeItem("Aydınlık Tema", action: #selector(menuThemeLight), key: ""))
        viewMenu.addItem(makeItem("Karanlık Tema", action: #selector(menuThemeDark), key: ""))
        viewMenu.addItem(makeItem("Sistem Teması", action: #selector(menuThemeSystem), key: ""))
        viewMenu.addItem(NSMenuItem.separator())
        viewMenu.addItem(makeItem("Yakınlaştır", action: #selector(menuZoomIn), key: "+"))
        viewMenu.addItem(makeItem("Uzaklaştır", action: #selector(menuZoomOut), key: "-"))
        viewMenu.addItem(makeItem("Gerçek Boyut", action: #selector(menuZoomReset), key: "0"))
        viewMenu.addItem(NSMenuItem.separator())
        let fullScreenItem = NSMenuItem(title: "Tam Ekrana Geç", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        fullScreenItem.keyEquivalentModifierMask = [.command, .control]
        viewMenu.addItem(fullScreenItem)
        viewMenuItem.submenu = viewMenu
        mainMenu.addItem(viewMenuItem)

        // Tekrar & Modüller
        let reviewMenuItem = NSMenuItem()
        let reviewMenu = NSMenu(title: "Tekrar")
        reviewMenu.addItem(makeItem("Tekrar Başlat", action: #selector(menuStartReview), key: "r"))
        reviewMenu.addItem(makeItem("Tekrar Ekranı", action: #selector(menuStartReview), key: "1"))
        reviewMenu.addItem(makeItem("Soru Kasası", action: #selector(menuOpenVault), key: "2"))
        reviewMenu.addItem(makeItem("Kitap Atölyesi", action: #selector(menuOpenBooks), key: "3"))
        reviewMenu.addItem(makeItem("Konular & Testler", action: #selector(menuCurriculumTracker), key: "4"))
        reviewMenu.addItem(makeItem("Program & Kronometre", action: #selector(menuStudyPlanner), key: "5"))
        reviewMenu.addItem(NSMenuItem.separator())
        reviewMenu.addItem(makeItem("ÖSYM Mini Deneme", action: #selector(menuMiniExam), key: "d", mods: [.command, .shift]))
        reviewMenu.addItem(makeItem("Altın Kurallar", action: #selector(menuGoldenRules), key: "k", mods: [.command, .shift]))
        reviewMenu.addItem(makeItem("Müfredat Haritası", action: #selector(menuCurriculumMap), key: "m", mods: [.command, .shift]))
        reviewMenu.addItem(NSMenuItem.separator())
        reviewMenu.addItem(makeItem("Instants & Mini Oyunlar", action: #selector(menuPlayArcade), key: "o", mods: [.command, .shift]))
        reviewMenu.addItem(makeItem("YKS Araçları", action: #selector(menuYksTools), key: "t", mods: [.command, .shift]))
        reviewMenu.addItem(makeItem("Topluluk · Beta", action: #selector(menuCommunity), key: "b", mods: [.command, .shift]))
        reviewMenuItem.submenu = reviewMenu
        mainMenu.addItem(reviewMenuItem)

        // Pencere
        let windowMenuItem = NSMenuItem()
        let windowMenu = NSMenu(title: "Pencere")
        windowMenu.addItem(withTitle: "Simge Durumuna Küçült", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windowMenu.addItem(withTitle: "Büyüt", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        windowMenu.addItem(NSMenuItem.separator())
        windowMenu.addItem(withTitle: "Kapat", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        windowMenuItem.submenu = windowMenu
        mainMenu.addItem(windowMenuItem)

        // Yardım
        let helpMenuItem = NSMenuItem()
        let helpMenu = NSMenu(title: "Yardım")
        helpMenu.addItem(makeItem("Questmark Web Sitesi", action: #selector(menuOpenWebsite), key: ""))
        helpMenu.addItem(makeItem("Geliştiriciye Ulaş (E-posta)", action: #selector(menuContactDeveloper), key: ""))
        helpMenuItem.submenu = helpMenu
        mainMenu.addItem(helpMenuItem)

        NSApp.mainMenu = mainMenu
        NSApp.windowsMenu = windowMenu
        NSApp.helpMenu = helpMenu
    }

    private func makeItem(_ title: String, action: Selector, key: String, mods: NSEvent.ModifierFlags = [.command]) -> NSMenuItem {
        let item = NSMenuItem(title: title, action: action, keyEquivalent: key)
        item.target = self
        if !key.isEmpty {
            item.keyEquivalentModifierMask = mods
        }
        return item
    }

    private func navigateHash(_ hash: String) {
        let escaped = hash.replacingOccurrences(of: "'", with: "\\'")
        webView.evaluateJavaScript("location.hash = '\(escaped)';", completionHandler: nil)
    }

    private func setWebTheme(_ theme: String) {
        let js = """
        (function() {
          try {
            localStorage.setItem('qm_theme', '\(theme)');
            var dark = '\(theme)' === 'dark' || ('\(theme)' === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
            document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
            var bg = dark ? '#111315' : '#F6F5F1';
            var meta = document.querySelector('meta[name="theme-color"]');
            if (meta) meta.setAttribute('content', bg);
            var req = indexedDB.open('questmark-db');
            req.onsuccess = function() {
              var db = req.result;
              if (!db.objectStoreNames.contains('kv')) return;
              var tx = db.transaction('kv', 'readwrite');
              var store = tx.objectStore('kv');
              var g = store.get('settings');
              g.onsuccess = function() {
                var val = (g.result && g.result.value) ? g.result.value : {};
                val.theme = '\(theme)';
                store.put({ key: 'settings', value: val });
              };
            };
          } catch (e) {}
        })();
        """
        webView.evaluateJavaScript(js, completionHandler: nil)
        let isDark = theme == "dark" || (theme == "system" && NSApp.effectiveAppearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua)
        bridge.applyTheme(mode: isDark ? "dark" : "light", bgHex: isDark ? "#111315" : "#F6F5F1")
    }

    @objc private func menuOpenSettings() { navigateHash("#/settings") }
    @objc private func menuNewQuestion() { navigateHash("#/capture") }
    @objc private func menuScanDoc() { navigateHash("#/scan") }
    @objc private func menuPdfImport() { navigateHash("#/scanner?mode=pdf") }
    @objc private func menuStartReview() { navigateHash("#/review") }
    @objc private func menuOpenVault() { navigateHash("#/vault") }
    @objc private func menuOpenBooks() { navigateHash("#/books") }
    @objc private func menuCurriculumTracker() { navigateHash("#/curriculum") }
    @objc private func menuStudyPlanner() { navigateHash("#/planner") }
    @objc private func menuMiniExam() { navigateHash("#/review/exam") }
    @objc private func menuGoldenRules() { navigateHash("#/vault/rules") }
    @objc private func menuCurriculumMap() { navigateHash("#/vault/map") }
    @objc private func menuPlayArcade() { navigateHash("#/play") }
    @objc private func menuYksTools() { navigateHash("#/tools") }
    @objc private func menuCommunity() { navigateHash("#/community") }
    @objc private func menuThemeLight() { setWebTheme("light") }
    @objc private func menuThemeDark() { setWebTheme("dark") }
    @objc private func menuThemeSystem() { setWebTheme("system") }

    @objc private func menuZoomIn() {
        webView.pageZoom = min(1.75, webView.pageZoom + 0.1)
    }

    @objc private func menuZoomOut() {
        webView.pageZoom = max(0.75, webView.pageZoom - 0.1)
    }

    @objc private func menuZoomReset() {
        webView.pageZoom = 1.0
    }

    @objc private func menuOpenWebsite() {
        if let url = URL(string: "https://questmark.pages.dev") {
            NSWorkspace.shared.open(url)
        }
    }

    @objc private func menuContactDeveloper() {
        if let url = URL(string: "mailto:tahayasinaltas25@gmail.com") {
            NSWorkspace.shared.open(url)
        }
    }

    @objc private func menuExportBackup() {
        navigateHash("#/settings")
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in
            self?.webView.evaluateJavaScript("window.dispatchEvent(new Event('qm-trigger-export'));", completionHandler: nil)
        }
    }

    @objc private func menuImportBackup() {
        navigateHash("#/settings")
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in
            self?.webView.evaluateJavaScript("window.dispatchEvent(new Event('qm-trigger-import'));", completionHandler: nil)
        }
    }

    private func isLocalLoopbackURL(_ url: URL) -> Bool {
        let scheme = (url.scheme ?? "").lowercased()
        guard scheme == "http" else { return false }
        guard url.host == "127.0.0.1" else { return false }
        return url.port == Int(server.port)
    }

    // MARK: - WKUIDelegate (Native file picker, dialogs, target="_blank", media permissions)

    func webView(
        _ webView: WKWebView,
        runOpenPanelWith parameters: WKOpenPanelParameters,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping ([URL]?) -> Void
    ) {
        guard frame.securityOrigin.host == "127.0.0.1",
              frame.securityOrigin.port == Int(server.port) else {
            completionHandler(nil)
            return
        }

        let panel = NSOpenPanel()
        panel.title = "Questmark — Dosya Seç"
        panel.canChooseFiles = true
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection

        panel.beginSheetModal(for: window) { response in
            if response == .OK {
                completionHandler(panel.urls)
            } else {
                completionHandler(nil)
            }
        }
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptAlertPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping () -> Void
    ) {
        let alert = NSAlert()
        alert.messageText = "Questmark"
        alert.informativeText = message
        alert.alertStyle = .informational
        alert.addButton(withTitle: "Tamam")
        alert.beginSheetModal(for: window) { _ in
            completionHandler()
        }
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptConfirmPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping (Bool) -> Void
    ) {
        let alert = NSAlert()
        alert.messageText = "Questmark"
        alert.informativeText = message
        alert.alertStyle = .warning
        alert.addButton(withTitle: "Tamam")
        alert.addButton(withTitle: "Vazgeç")
        alert.beginSheetModal(for: window) { response in
            completionHandler(response == .alertFirstButtonReturn)
        }
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptTextInputPanelWithPrompt prompt: String,
        defaultText: String?,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping (String?) -> Void
    ) {
        let alert = NSAlert()
        alert.messageText = "Questmark"
        alert.informativeText = prompt
        alert.addButton(withTitle: "Tamam")
        alert.addButton(withTitle: "Vazgeç")

        let input = NSTextField(frame: NSRect(x: 0, y: 0, width: 280, height: 24))
        input.stringValue = defaultText ?? ""
        alert.accessoryView = input

        alert.beginSheetModal(for: window) { response in
            if response == .alertFirstButtonReturn {
                completionHandler(input.stringValue)
            } else {
                completionHandler(nil)
            }
        }
    }

    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        guard let url = navigationAction.request.url else { return nil }
        let scheme = (url.scheme ?? "").lowercased()
        if isLocalLoopbackURL(url) {
            webView.load(navigationAction.request)
        } else if scheme == "https" || scheme == "http" || scheme == "mailto" {
            NSWorkspace.shared.open(url)
        }
        return nil
    }

    @available(macOS 12.0, *)
    func webView(
        _ webView: WKWebView,
        requestMediaCapturePermissionFor origin: WKSecurityOrigin,
        initiatedByFrame frame: WKFrameInfo,
        type: WKMediaCaptureType,
        decisionHandler: @escaping (WKPermissionDecision) -> Void
    ) {
        if origin.protocol.lowercased() == "http" &&
           origin.host == "127.0.0.1" &&
           origin.port == Int(server.port) {
            decisionHandler(.grant)
        } else {
            decisionHandler(.deny)
        }
    }

    // MARK: - WKNavigationDelegate (Isolate native JS bridge strictly to 127.0.0.1 loopback)

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = navigationAction.request.url else {
            decisionHandler(.cancel)
            return
        }
        let scheme = (url.scheme ?? "").lowercased()

        if isLocalLoopbackURL(url) {
            decisionHandler(.allow)
            return
        }

        if scheme == "mailto" || scheme == "https" || scheme == "http" {
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
            return
        }

        if scheme == "about" || scheme == "blob" {
            decisionHandler(.allow)
            return
        }

        // Deny file://, javascript:, or arbitrary custom schemes
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if isSmokeMode && !smokeHandled {
            pollRootForSmoke(attempt: 0)
        } else if isSmokeSeedMode && !smokeHandled {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { [weak self] in
                self?.runSmokePersistenceCheck()
            }
        }
    }

    // MARK: - Smoke Verification (--smoke & --smoke-seed)

    private func pollRootForSmoke(attempt: Int) {
        guard !smokeHandled else { return }
        let checkJs = """
        (function() {
          var r = document.querySelector('#root');
          return {
            ready: !!(r && r.children && r.children.length > 0),
            children: r ? r.children.length : 0,
            title: document.title || '',
            origin: location.origin || '',
            hasBridge: !!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.questmarkNative && window.webkit.messageHandlers.questmark)
          };
        })()
        """
        webView.evaluateJavaScript(checkJs) { [weak self] result, _ in
            guard let self = self, !self.smokeHandled else { return }
            if let info = result as? [String: Any], (info["ready"] as? Bool) == true {
                self.smokeHandled = true
                // Allow a brief paint settle before snapshot
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
                    self.captureSmokeArtifacts(info: info)
                }
            } else if attempt < 40 {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) {
                    self.pollRootForSmoke(attempt: attempt + 1)
                }
            } else {
                self.smokeHandled = true
                self.writeSmokeFailure("#root remained empty after 10s")
                exit(1)
            }
        }
    }

    private func captureSmokeArtifacts(info: [String: Any]) {
        let distDir = resolveDistDir()
        let outURL = smokeOutPath.map { URL(fileURLWithPath: $0) }
            ?? distDir.appendingPathComponent("smoke-macos.json")
        let shotURL = smokeShotPath.map { URL(fileURLWithPath: $0) }
            ?? distDir.appendingPathComponent("shots/macos-home.png")

        try? FileManager.default.createDirectory(at: outURL.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? FileManager.default.createDirectory(at: shotURL.deletingLastPathComponent(), withIntermediateDirectories: true)

        let snapConfig = WKSnapshotConfiguration()
        snapConfig.rect = webView.bounds

        webView.takeSnapshot(with: snapConfig) { [weak self] image, error in
            guard let self = self else { return }
            var shotOk = false
            if let image = image,
               let tiff = image.tiffRepresentation,
               let bitmap = NSBitmapImageRep(data: tiff),
               let pngData = bitmap.representation(using: .png, properties: [:]) {
                do {
                    try pngData.write(to: shotURL)
                    shotOk = true
                } catch {
                    fputs("WARN: Could not write screenshot: \(error)\n", stderr)
                }
            } else if let error = error {
                fputs("WARN: takeSnapshot failed: \(error)\n", stderr)
            }

            let payload: [String: Any] = [
                "ok": true,
                "origin": info["origin"] as? String ?? self.server.origin,
                "port": Int(self.server.port),
                "rootChildren": info["children"] as? Int ?? 0,
                "title": info["title"] as? String ?? "Questmark",
                "hasNativeBridge": info["hasBridge"] as? Bool ?? false,
                "screenshotPath": shotURL.path,
                "screenshotOk": shotOk,
                "timestamp": ISO8601DateFormatter().string(from: Date())
            ]
            if let json = try? JSONSerialization.data(withJSONObject: payload, options: [.prettyPrinted, .sortedKeys]) {
                try? json.write(to: outURL)
            }
            exit(0)
        }
    }

    private func runSmokePersistenceCheck() {
        guard !smokeHandled else { return }
        smokeHandled = true

        let js = """
        return await new Promise(function(resolve, reject) {
          var req = indexedDB.open('questmark-db');
          req.onerror = function() { reject(String(req.error)); };
          req.onsuccess = function() {
            var db = req.result;
            if (!db.objectStoreNames.contains('kv')) {
              resolve({ ok: false, error: 'kv store missing' });
              return;
            }
            var tx = db.transaction('kv', 'readwrite');
            var store = tx.objectStore('kv');
            var getReq = store.get('macos_smoke_persist');
            getReq.onsuccess = function() {
              var prev = getReq.result && getReq.result.value ? getReq.result.value : null;
              var nextCount = prev ? (prev.count + 1) : 1;
              store.put({ key: 'macos_smoke_persist', value: { count: nextCount, origin: location.origin, at: Date.now() } });
              tx.oncomplete = function() {
                resolve({ ok: true, count: nextCount, origin: location.origin });
              };
            };
            getReq.onerror = function() { reject(String(getReq.error)); };
          };
        });
        """

        webView.callAsyncJavaScript(js, arguments: [:], in: nil, in: .page) { [weak self] result in
            guard let self = self else { return }
            let distDir = self.resolveDistDir()
            let outURL = self.smokeOutPath.map { URL(fileURLWithPath: $0) }
                ?? distDir.appendingPathComponent("smoke-macos-persist.json")
            try? FileManager.default.createDirectory(at: outURL.deletingLastPathComponent(), withIntermediateDirectories: true)

            switch result {
            case .success(let val):
                if let dict = val as? [String: Any],
                   let data = try? JSONSerialization.data(withJSONObject: dict, options: [.prettyPrinted]) {
                    try? data.write(to: outURL)
                    exit((dict["ok"] as? Bool) == true ? 0 : 1)
                } else {
                    self.writeSmokeFailure("Unexpected persistence check result")
                    exit(1)
                }
            case .failure(let err):
                self.writeSmokeFailure(err.localizedDescription)
                exit(1)
            }
        }
    }

    private func writeSmokeFailure(_ message: String) {
        let distDir = resolveDistDir()
        let outURL = smokeOutPath.map { URL(fileURLWithPath: $0) }
            ?? distDir.appendingPathComponent("smoke-macos.json")
        try? FileManager.default.createDirectory(at: outURL.deletingLastPathComponent(), withIntermediateDirectories: true)
        let payload: [String: Any] = ["ok": false, "error": message]
        if let json = try? JSONSerialization.data(withJSONObject: payload, options: [.prettyPrinted]) {
            try? json.write(to: outURL)
        }
    }
}
