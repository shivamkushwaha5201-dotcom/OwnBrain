import AppKit
import WebKit
import UniformTypeIdentifiers

private let localURL = URL(string: "http://127.0.0.1:3001")!

final class OwnBrainApp: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    private var window: NSWindow!
    private var webView: WKWebView?
    private var runner: Process?
    private var output: Pipe?
    private var received = Data()
    private var ready = false
    private var terminating = false
    private let status = NSTextField(wrappingLabelWithString: "Preparing OwnBrain…")
    private let progress = NSProgressIndicator()
    private var retry: NSButton!
    private lazy var dataDirectory: URL = {
        if let override = ProcessInfo.processInfo.environment["OWNBRAIN_APP_DATA"] {
            return URL(fileURLWithPath: override, isDirectory: true)
        }
        return FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("OwnBrain", isDirectory: true)
    }()

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.regular)
        configureMenu()
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1180, height: 790),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = "OwnBrain"
        window.setFrameAutosaveName("OwnBrain.Main")
        window.minSize = NSSize(width: 620, height: 480)
        if !window.setFrameUsingName("OwnBrain.Main") { window.center() }
        showSetup()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        start()
    }

    private func configureMenu() {
        let menu = NSMenu()
        let app = NSMenuItem()
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "About OwnBrain", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(withTitle: "Open Logs Folder", action: #selector(openLogs), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Quit OwnBrain", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        app.submenu = appMenu
        menu.addItem(app)
        let edit = NSMenuItem()
        let editMenu = NSMenu(title: "Edit")
        for (label, action, key) in [
            ("Undo", Selector(("undo:")), "z"),
            ("Cut", #selector(NSText.cut(_:)), "x"),
            ("Copy", #selector(NSText.copy(_:)), "c"),
            ("Paste", #selector(NSText.paste(_:)), "v"),
            ("Select All", #selector(NSText.selectAll(_:)), "a")
        ] {
            editMenu.addItem(withTitle: label, action: action, keyEquivalent: key)
        }
        edit.submenu = editMenu
        menu.addItem(edit)
        NSApp.mainMenu = menu
    }

    private func showSetup() {
        let content = NSView()
        let title = NSTextField(labelWithString: "OwnBrain")
        title.font = .systemFont(ofSize: 30, weight: .semibold)
        let icon = NSImageView(image: NSApp.applicationIconImage)
        icon.imageScaling = .scaleProportionallyUpOrDown
        icon.widthAnchor.constraint(equalToConstant: 74).isActive = true
        icon.heightAnchor.constraint(equalToConstant: 74).isActive = true
        status.alignment = .center
        status.font = .systemFont(ofSize: 14)
        status.maximumNumberOfLines = 4
        status.widthAnchor.constraint(equalToConstant: 415).isActive = true
        progress.style = .bar
        progress.minValue = 0
        progress.maxValue = 100
        progress.isIndeterminate = true
        progress.widthAnchor.constraint(equalToConstant: 300).isActive = true
        progress.startAnimation(nil)
        retry = NSButton(title: "Try Again", target: self, action: #selector(start))
        retry.bezelStyle = .rounded
        retry.isHidden = true
        let stack = NSStackView(views: [icon, title, status, progress, retry])
        stack.orientation = .vertical
        stack.alignment = .centerX
        stack.spacing = 16
        stack.translatesAutoresizingMaskIntoConstraints = false
        content.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerXAnchor.constraint(equalTo: content.centerXAnchor),
            stack.centerYAnchor.constraint(equalTo: content.centerYAnchor)
        ])
        window.contentView = content
    }

    @objc private func start() {
        guard runner?.isRunning != true, let resources = Bundle.main.resourceURL else { return }
        retry.isHidden = true
        status.stringValue = "Preparing OwnBrain…"
        progress.isHidden = false
        progress.isIndeterminate = true
        progress.startAnimation(nil)
        received.removeAll()
        ready = false
        let task = Process()
        task.executableURL = resources.appendingPathComponent("bin/node")
        task.arguments = [resources.appendingPathComponent("bootstrap.cjs").path]
        var env = ProcessInfo.processInfo.environment
        env.removeValue(forKey: "NODE_OPTIONS")
        env["OWNBRAIN_DATA_DIR"] = dataDirectory.path
        task.environment = env
        let pipe = Pipe()
        output = pipe
        task.standardOutput = pipe
        task.standardError = FileHandle.nullDevice
        pipe.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let data = handle.availableData
            if data.isEmpty { handle.readabilityHandler = nil; return }
            DispatchQueue.main.async { self?.consume(data) }
        }
        task.terminationHandler = { [weak self] _ in
            DispatchQueue.main.async {
                guard let self, !self.terminating else { return }
                if self.ready {
                    self.webView = nil
                    self.showSetup()
                }
                if self.retry.isHidden {
                    self.showError("OwnBrain stopped. Open Logs Folder from the OwnBrain menu for details.")
                }
            }
        }
        runner = task
        do { try task.run() }
        catch { showError("Could not launch the bundled runtime. Reinstall OwnBrain and try again.") }
    }

    private func consume(_ data: Data) {
        received.append(data)
        while let newline = received.firstIndex(of: 10) {
            let line = Data(received[..<newline])
            received.removeSubrange(...newline)
            guard let event = try? JSONSerialization.jsonObject(with: line) as? [String: Any] else { continue }
            if let error = event["error"] as? String { showError(error) }
            else if event["ready"] as? Bool == true { showWebApp() }
            else if let message = event["message"] as? String {
                status.stringValue = message
                if let value = event["progress"] as? Double {
                    progress.isIndeterminate = false
                    progress.doubleValue = value * 100
                } else {
                    progress.isIndeterminate = true
                    progress.startAnimation(nil)
                }
            }
        }
    }

    private func showError(_ message: String) {
        status.stringValue = message
        progress.isHidden = true
        retry.isHidden = false
    }

    private func showWebApp() {
        ready = true
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        window.contentView = webView
        self.webView = webView
        webView.load(URLRequest(url: localURL))
    }

    @objc private func openLogs() {
        NSWorkspace.shared.open(dataDirectory.appendingPathComponent("logs"))
    }

    func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        if action.shouldPerformDownload && (url.scheme == "blob" || url.host == "127.0.0.1") {
            decisionHandler(.download)
        } else if url.scheme == "http", url.host == localURL.host, url.port == localURL.port {
            if action.targetFrame == nil { view.load(action.request); decisionHandler(.cancel) }
            else { decisionHandler(.allow) }
        } else {
            if action.navigationType == .linkActivated && ["https", "http", "mailto"].contains(url.scheme ?? "") {
                NSWorkspace.shared.open(url)
            }
            decisionHandler(.cancel)
        }
    }

    func webView(_ view: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        decisionHandler(response.canShowMIMEType ? .allow : .download)
    }

    func webView(_ view: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ view: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedFilename
        panel.beginSheetModal(for: window) { completionHandler($0 == .OK ? panel.url : nil) }
    }

    func webView(_ view: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.canChooseFiles = !parameters.allowsDirectories
        panel.beginSheetModal(for: window) { completionHandler($0 == .OK ? panel.urls : nil) }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard let runner, runner.isRunning else { return .terminateNow }
        terminating = true
        runner.terminate()
        DispatchQueue.global().async {
            runner.waitUntilExit()
            DispatchQueue.main.async { sender.reply(toApplicationShouldTerminate: true) }
        }
        return .terminateLater
    }
}

let app = NSApplication.shared
let delegate = OwnBrainApp()
app.delegate = delegate
app.run()
