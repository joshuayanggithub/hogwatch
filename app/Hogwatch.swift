// Hogwatch: the menu bar icon, the panel under it, and the full window.
// The page of the panel is loaded once, when the app starts, and then kept. A click only
// shows the window, so nothing loads from the beginning. The data comes from the hogwatch
// daemon on this Mac (127.0.0.1).
import AppKit
import WebKit

let home = FileManager.default.homeDirectoryForCurrentUser
let keyFile = home.appendingPathComponent(".config/hogwatch/panel-key")
let logFile = home.appendingPathComponent("Library/Logs/hogwatch/app.log")
let env = ProcessInfo.processInfo.environment
let port = Int(env["HOGWATCH_PORT"] ?? "") ?? 8392
let testing = env["HOGWATCH_TEST"] != nil          // measure and take pictures, no icon

func log(_ text: String) {
    let line = Data("\(ISO8601DateFormatter().string(from: Date())) \(text)\n".utf8)
    if testing { FileHandle.standardOutput.write(line); return }
    let size = (try? FileManager.default.attributesOfItem(atPath: logFile.path)[.size]) as? Int ?? 0
    if size > 200_000 { try? FileManager.default.removeItem(at: logFile) }
    guard let f = try? FileHandle(forWritingTo: logFile) else { try? line.write(to: logFile); return }
    f.seekToEndOfFile(); f.write(line); try? f.close()
}

/// The address of the panel server. It contains a secret key, so it never goes to the log.
func address(_ page: String = "") -> URL? {
    guard let key = try? String(contentsOf: keyFile, encoding: .utf8) else { return nil }
    return URL(string: "http://127.0.0.1:\(port)/\(key.trimmingCharacters(in: .whitespacesAndNewlines))/\(page)")
}

/// CPU use of this Mac since the last call, in percent.
var lastTicks: [Double] = []
func cpuNow() -> Int? {
    var info = host_cpu_load_info(), n = mach_msg_type_number_t(MemoryLayout<host_cpu_load_info>.size / 4)
    let ok = withUnsafeMutablePointer(to: &info) {
        $0.withMemoryRebound(to: integer_t.self, capacity: Int(n)) { host_statistics(mach_host_self(), HOST_CPU_LOAD_INFO, $0, &n) }
    }
    guard ok == KERN_SUCCESS else { return nil }
    let t = info.cpu_ticks, ticks = [t.0, t.1, t.2, t.3].map(Double.init)      // user, system, idle, nice
    defer { lastTicks = ticks }
    guard lastTicks.count == 4 else { return nil }
    let d = zip(ticks, lastTicks).map(-), all = d.reduce(0, +)
    return all > 0 && d.allSatisfy({ $0 >= 0 }) ? Int(((all - d[2]) / all * 100).rounded()) : nil
}

/// One line of the text menu, as the daemon sends it.
struct Line: Decodable {
    var text: String, style: String? = nil, kids: [Line]? = nil, stop: Stop? = nil
    struct Stop: Codable { var pc: String, pid: Int, id: String, mode: String }
}
struct Status: Decodable { var alert: Bool, home: String, page: String, lines: [Line] }

final class PanelWindow: NSPanel { override var canBecomeKey: Bool { true } }

let standard = NSSize(width: 360, height: 720), smallest = NSSize(width: 300, height: 360)

/// The background of the panel. Its left, right and bottom edges change the size; a double
/// click on an edge brings the standard size back. The top stays under the menu bar.
final class Frame: NSView {
    struct Edge: OptionSet { let rawValue: Int; static let left = Edge(rawValue: 1), right = Edge(rawValue: 2), bottom = Edge(rawValue: 4) }
    static let rim: CGFloat = 5, corner: CGFloat = 16
    var from: (frame: NSRect, at: NSPoint, edge: Edge)?, resized: ((NSSize) -> Void)?

    override var wantsUpdateLayer: Bool { true }
    override func updateLayer() {        // the same colours as the page
        let dark = effectiveAppearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua
        layer?.backgroundColor = CGColor(gray: dark ? 25 / 255 : 1, alpha: 1)
        layer?.borderColor = CGColor(gray: dark ? 1 : 0, alpha: 0.16)
        layer?.borderWidth = 0.5
        layer?.cornerRadius = 12
        layer?.masksToBounds = true
    }
    func edge(_ p: NSPoint) -> Edge {
        var e: Edge = [], low = p.y < Self.corner
        if p.x < Self.rim || (low && p.x < Self.corner && p.y + p.x < Self.corner) { e.insert(.left) }
        if p.x > bounds.width - Self.rim || (low && p.y + bounds.width - p.x < Self.corner) { e.insert(.right) }
        low = p.y < Self.rim || (low && !e.isEmpty)
        if low { e.insert(.bottom) }
        return e
    }
    override func hitTest(_ p: NSPoint) -> NSView? { edge(convert(p, from: superview)).isEmpty ? super.hitTest(p) : self }
    override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
    override func resetCursorRects() {
        let w = bounds.width, h = bounds.height, r = Self.rim, c = Self.corner
        addCursorRect(NSRect(x: 0, y: c, width: r, height: h - c), cursor: .resizeLeftRight)
        addCursorRect(NSRect(x: w - r, y: c, width: r, height: h - c), cursor: .resizeLeftRight)
        addCursorRect(NSRect(x: c, y: 0, width: w - 2 * c, height: r), cursor: .resizeUpDown)
        if #available(macOS 15, *) {
            addCursorRect(NSRect(x: 0, y: 0, width: c, height: c), cursor: .frameResize(position: .bottomLeft, directions: .all))
            addCursorRect(NSRect(x: w - c, y: 0, width: c, height: c), cursor: .frameResize(position: .bottomRight, directions: .all))
        }
    }
    func place(_ e: NSEvent) -> NSPoint { testing ? window!.convertPoint(toScreen: e.locationInWindow) : NSEvent.mouseLocation }
    override func mouseDown(with e: NSEvent) {
        guard let window else { return }
        if e.clickCount == 2 { from = nil; resized?(standard); return }
        from = (window.frame, place(e), edge(convert(e.locationInWindow, from: nil)))
    }
    override func mouseDragged(with e: NSEvent) {
        guard let window, let from else { return }
        let p = place(e), room = (window.screen ?? NSScreen.main)?.visibleFrame ?? from.frame
        var f = from.frame
        if from.edge.contains(.right) { f.size.width = min(max(smallest.width, f.width + p.x - from.at.x), room.maxX - f.minX) }
        if from.edge.contains(.left) {
            f.size.width = min(max(smallest.width, f.width + from.at.x - p.x), f.maxX - room.minX)
            f.origin.x = from.frame.maxX - f.width
        }
        if from.edge.contains(.bottom) {
            f.size.height = min(max(smallest.height, f.height + from.at.y - p.y), f.maxY - room.minY)
            f.origin.y = from.frame.maxY - f.height
        }
        window.setFrame(f, display: true)
    }
    override func mouseUp(with e: NSEvent) {
        if from != nil, let window { resized?(window.frame.size) }
        from = nil
    }
}

/// What the Settings page can change in this app.
enum Choice {
    static let store = UserDefaults.standard
    static var size: NSSize {
        get { let a = store.array(forKey: "size") as? [Double] ?? []; return a.count == 2 ? NSSize(width: a[0], height: a[1]) : standard }
        set { store.set([Double(newValue.width), Double(newValue.height)], forKey: "size") }
    }
    static var cpu: Bool {
        get { store.object(forKey: "cpu") as? Bool ?? true }
        set { store.set(newValue, forKey: "cpu") }
    }
    /// launchd starts this app at login. "Off" is a note for launchd; the file stays.
    static let job = "gui/\(getuid())/com.joshuayang.hogwatch-menu"
    static func launchctl(_ a: String...) -> String {
        let p = Process(), out = Pipe()
        p.executableURL = URL(fileURLWithPath: "/bin/launchctl"); p.arguments = a; p.standardOutput = out; p.standardError = Pipe()
        try? p.run()
        let text = String(decoding: out.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self)
        p.waitUntilExit()
        return text
    }
    static var login: Bool {
        get { !launchctl("print-disabled", "gui/\(getuid())").contains("\"com.joshuayang.hogwatch-menu\" => disabled") }
        set { _ = launchctl(newValue ? "enable" : "disable", job) }
    }
}

final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKScriptMessageHandler, NSMenuDelegate, NSWindowDelegate {
    var item: NSStatusItem?, web: WKWebView!, window: PanelWindow!, status: Status?
    var ready = false, retrying = false, clicked: CFAbsoluteTime?, monitors: [Any] = []
    var painted: ((Double) -> Void)?
    var full: NSWindow?, fullWeb: WKWebView?          // the full window, only while it is open

    func applicationDidFinishLaunching(_ n: Notification) {
        makeWindow()
        makeMainMenu()
        load()
        if testing { return test() }
        let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        item.button?.target = self
        item.button?.action = #selector(click)
        item.button?.sendAction(on: [.leftMouseDown, .rightMouseDown])
        item.button?.imagePosition = .imageLeading
        item.button?.font = .monospacedDigitSystemFont(ofSize: 13, weight: .regular)
        self.item = item
        _ = cpuNow()
        drawIcon()
        every(5) { [weak self] in self?.drawIcon() }
        every(15) { [weak self] in self?.readStatus() }
        every(60) { [weak self] in self?.warm() }
        readStatus()
        let center = NSWorkspace.shared.notificationCenter
        for name in [NSWorkspace.activeSpaceDidChangeNotification, NSWorkspace.didActivateApplicationNotification] {
            center.addObserver(forName: name, object: nil, queue: .main) { [weak self] n in
                let to = n.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication
                if to?.processIdentifier != getpid() { self?.hide() }
            }
        }
        center.addObserver(forName: NSWorkspace.didWakeNotification, object: nil, queue: .main) { [weak self] _ in self?.warm() }
        log("started")
        // launchd starts the app with --background; from Finder or Spotlight, show the window
        if !CommandLine.arguments.contains("--background") { openFull() }
    }

    func every(_ seconds: Double, _ work: @escaping () -> Void) {
        let t = Timer(timeInterval: seconds, repeats: true) { _ in work() }
        t.tolerance = seconds / 5
        RunLoop.main.add(t, forMode: .common)
    }

    // MARK: the page, always loaded

    func makeWindow() {
        let back = Frame(frame: NSRect(origin: .zero, size: Choice.size)), rim = Frame.rim
        back.wantsLayer = true
        back.resized = { [weak self] size in
            Choice.size = size
            self?.placePanel()
        }
        web = newPage(NSRect(x: rim, y: rim, width: back.bounds.width - 2 * rim, height: back.bounds.height - rim - 1))
        back.addSubview(web)
        window = PanelWindow(contentRect: back.frame, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        window.title = "Hogwatch"
        window.isOpaque = false
        window.backgroundColor = .clear
        window.hasShadow = true
        window.level = .popUpMenu
        window.animationBehavior = .none
        window.isReleasedWhenClosed = false
        window.hidesOnDeactivate = false
        window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle]
        window.contentView = back
    }

    func newPage(_ frame: NSRect) -> WKWebView {
        let set = WKWebViewConfiguration()
        set.userContentController.add(self, name: "hogwatch")
        let w = WKWebView(frame: frame, configuration: set)
        w.navigationDelegate = self
        w.autoresizingMask = [.width, .height]
        return w
    }

    func load() {
        ready = false
        guard let url = address() else { return again() }
        web.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20))
    }

    func again() {                       // the daemon is not up yet: try again
        guard !retrying else { return }
        retrying = true
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { self.retrying = false; self.load() }
    }

    func js(_ code: String) { if ready { web.evaluateJavaScript(code + ";0") } }
    func warm() { if !window.isVisible { js("hogwatch.warm()") } }

    func nativeChoices(_ w: WKWebView) {
        w.evaluateJavaScript("hogwatch.native({cpu: \(Choice.cpu), login: \(Choice.login)});0")
    }

    func webView(_ w: WKWebView, didFinish n: WKNavigation!) {
        nativeChoices(w)
        guard w === web else { return }
        ready = true
        js(window.isVisible ? "hogwatch.show()" : "hogwatch.hide()")
        warm()
    }
    func failed(_ w: WKWebView) {
        if w === web { return again() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { if w === self.fullWeb { self.loadFull() } }
    }
    func webView(_ w: WKWebView, didFail n: WKNavigation!, withError e: Error) { failed(w) }
    func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) { failed(w) }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) {
        log("macOS stopped the page; loading it again")
        w === web ? load() : loadFull()
    }
    func webView(_ w: WKWebView, decidePolicyFor r: WKNavigationResponse) async -> WKNavigationResponsePolicy {
        if (r.response as? HTTPURLResponse)?.statusCode == 200 { return .allow }
        return .cancel                   // then didFailProvisionalNavigation tries again
    }
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction) async -> WKNavigationActionPolicy {
        a.request.url?.host == "127.0.0.1" && a.request.url?.port == port ? .allow : .cancel
    }

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        guard let body = m.body as? [String: Any] else { return }
        let on = body["value"] as? Bool ?? false
        switch body["do"] as? String {
        case "window": hide(); openFull(body["value"] as? String)
        case "rules": NSWorkspace.shared.open(home.appendingPathComponent(".config/hogwatch/rules.txt"))
        case "resetsize": Choice.size = standard; placePanel()
        case "cpu": Choice.cpu = on; drawIcon()
        case "login": Choice.login = on
        case "painted": measured()
        default: break
        }
    }

    func measured() {
        guard let start = clicked else { return }
        clicked = nil
        let ms = (CFAbsoluteTimeGetCurrent() - start) * 1000
        log(String(format: "panel visible %.0f ms after the click", ms))
        painted?(ms)
    }

    // MARK: open and close

    @objc func click() {
        let e = NSApp.currentEvent
        if e?.type == .rightMouseDown || e?.modifierFlags.contains(.control) == true { return showMenu() }
        window.isVisible ? hide() : show()
    }

    /// Under the icon, with the size that the user chose, as far as the screen has space.
    func placePanel() {
        let screen = item?.button?.window?.screen ?? NSScreen.main
        guard let space = screen?.visibleFrame else { return }
        var at = NSPoint(x: space.maxX, y: space.maxY)
        if let b = item?.button, let bar = b.window {
            let r = bar.convertToScreen(b.convert(b.bounds, to: nil))
            at = NSPoint(x: r.midX, y: min(r.minY, space.maxY))
        }
        let size = NSSize(width: min(Choice.size.width, space.width - 12), height: min(Choice.size.height, at.y - space.minY - 12))
        let x = max(space.minX + 6, min(at.x - size.width / 2, space.maxX - size.width - 6))
        window.setFrame(NSRect(origin: NSPoint(x: x, y: at.y - 5 - size.height), size: size), display: window.isVisible)
    }

    func show() {
        clicked = CFAbsoluteTimeGetCurrent()
        placePanel()
        js("hogwatch.show()")
        testing ? window.orderFrontRegardless() : window.makeKeyAndOrderFront(nil)
        if testing { return }
        window.makeFirstResponder(web)
        item?.button?.highlight(true)
        monitors = [
            NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) { [weak self] _ in
                guard let self else { return }           // a click on the icon has its own action
                if let bar = self.item?.button?.window, bar.frame.contains(NSEvent.mouseLocation) { return }
                self.hide()
            },
            NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] e in
                if e.keyCode == 53 { self?.hide(); return nil }                             // Escape
                return e
            }].compactMap { $0 }
    }

    func hide() {
        guard window.isVisible else { return }
        window.orderOut(nil)
        item?.button?.highlight(false)
        monitors.forEach(NSEvent.removeMonitor)
        monitors = []
        js("hogwatch.hide()")
    }

    // MARK: the full window

    @objc func openFull(_ tab: Any? = nil) {
        let tab = tab as? String
        if full == nil {
            let w = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1200, height: 800),
                             styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
            w.title = "Hogwatch"
            w.isReleasedWhenClosed = false
            w.contentMinSize = NSSize(width: 480, height: 420)
            w.collectionBehavior = [.fullScreenPrimary]
            w.delegate = self
            w.center()
            w.setFrameAutosaveName("full")
            let page = newPage(w.contentLayoutRect)
            w.contentView = page
            full = w; fullWeb = page
            loadFull(tab)
        } else if let tab {
            fullWeb?.evaluateJavaScript("hogwatch.go('\(tab == "settings" || tab == "jobs" ? tab : "pc")');0")
        }
        if testing { return }
        NSApp.setActivationPolicy(.regular)          // an app with a Dock icon while the window is open
        full?.makeKeyAndOrderFront(nil)
        NSApp.activate()
    }
    func loadFull(_ tab: String? = nil) {
        guard let url = address("?window" + (tab == "settings" || tab == "jobs" ? "#\(tab!)" : "")) else { return }
        fullWeb?.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20))
    }
    func windowWillClose(_ n: Notification) {        // back to a menu bar app; the page is removed
        guard n.object as? NSWindow === full else { return }
        fullWeb?.configuration.userContentController.removeAllScriptMessageHandlers()
        full?.contentView = nil
        full = nil; fullWeb = nil
        NSApp.setActivationPolicy(.accessory)
    }
    func applicationShouldHandleReopen(_ a: NSApplication, hasVisibleWindows: Bool) -> Bool { openFull(); return false }

    @objc func goTo(_ i: NSMenuItem) {
        openFull()
        let first = i.tag == 0, js = i.tag == 2 ? "hogwatch.go('jobs')" : i.tag == 3 ? "hogwatch.go('settings')"
            : "hogwatch.computer(\(first ? 0 : 1))"
        fullWeb?.evaluateJavaScript(js + ";0")
    }

    func makeMainMenu() {
        let bar = NSMenu()
        func menu(_ title: String, _ items: [(String, Selector?, String, Int)]) {
            let m = NSMenu(title: title), top = NSMenuItem()
            for (text, action, key, tag) in items {
                if text == "-" { m.addItem(.separator()); continue }
                let i = NSMenuItem(title: text, action: action, keyEquivalent: key)
                i.tag = tag
                if action == #selector(goTo) { i.target = self }
                m.addItem(i)
            }
            top.submenu = m
            bar.addItem(top)
        }
        menu("Hogwatch", [("About Hogwatch", #selector(NSApplication.orderFrontStandardAboutPanel(_:)), "", 0), ("-", nil, "", 0),
                          ("Settings…", #selector(goTo), ",", 3), ("-", nil, "", 0), ("Hide Hogwatch", #selector(NSApplication.hide(_:)), "h", 0),
                          ("-", nil, "", 0), ("Quit Hogwatch", #selector(NSApplication.terminate(_:)), "q", 0)])
        menu("Edit", [("Cut", #selector(NSText.cut(_:)), "x", 0), ("Copy", #selector(NSText.copy(_:)), "c", 0),
                      ("Paste", #selector(NSText.paste(_:)), "v", 0), ("Select All", #selector(NSText.selectAll(_:)), "a", 0)])
        menu("View", [("Mac", #selector(goTo), "1", 0), ("Desktop", #selector(goTo), "2", 1), ("Jobs", #selector(goTo), "3", 2)])
        menu("Window", [("Close", #selector(NSWindow.performClose(_:)), "w", 0), ("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m", 0),
                        ("Zoom", #selector(NSWindow.performZoom(_:)), "", 0)])
        NSApp.mainMenu = bar
    }

    // MARK: icon and text menu

    func drawIcon() {
        let alert = status?.alert == true
        var image = NSImage(systemSymbolName: "flame", accessibilityDescription: "Hogwatch")
        if alert { image = image?.withSymbolConfiguration(.init(paletteColors: [.systemRed])) }
        image?.isTemplate = !alert
        item?.button?.image = image
        if let cpu = cpuNow() { item?.button?.title = Choice.cpu ? " \(cpu)%" : "" }
        item?.button?.toolTip = "Hogwatch: CPU of this Mac"
    }

    func readStatus() {
        guard let url = address("menu") else { return }
        URLSession.shared.dataTask(with: URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10)) { data, _, _ in
            guard let data, let new = try? JSONDecoder().decode(Status.self, from: data) else { return }
            DispatchQueue.main.async {
                let old = self.status
                self.status = new
                if let old, old.page != new.page, !self.window.isVisible { log("new version of the page"); self.load() }
                else if let old, old.page != new.page { self.status?.page = old.page }     // later, when it is closed
            }
        }.resume()
    }

    func showMenu() {
        hide()
        guard let item else { return }
        let menu = NSMenu()
        menu.autoenablesItems = false
        for line in status?.lines ?? [Line(text: "No data yet")] { menu.addItem(entry(line)) }
        menu.addItem(.separator())
        add(menu, "Open Hogwatch", #selector(openFull(_:)))
        add(menu, "History of both computers (web page)", #selector(history))
        add(menu, "Quit Hogwatch", #selector(quit))
        menu.delegate = self
        item.menu = menu                                 // shows it under the icon
        item.button?.performClick(nil)
    }
    func menuDidClose(_ menu: NSMenu) { DispatchQueue.main.async { self.item?.menu = nil } }

    func add(_ menu: NSMenu, _ text: String, _ action: Selector) {
        let i = NSMenuItem(title: text, action: action, keyEquivalent: "")
        i.target = self
        menu.addItem(i)
    }

    func entry(_ line: Line) -> NSMenuItem {
        if line.style == "line" { return .separator() }
        let i = NSMenuItem(title: line.text, action: nil, keyEquivalent: "")
        let font: NSFont? = switch line.style {
            case "row": .monospacedSystemFont(ofSize: 12, weight: .regular)
            case "title": .systemFont(ofSize: 14, weight: .semibold)
            case "small": .systemFont(ofSize: 11)
            default: nil
        }
        var look: [NSAttributedString.Key: Any] = [.font: font ?? .menuFont(ofSize: 0)]
        if line.stop?.mode == "force" { look[.foregroundColor] = NSColor.systemRed }
        i.attributedTitle = NSAttributedString(string: line.text, attributes: look)
        i.isEnabled = line.stop != nil || line.kids != nil
        if let stop = line.stop {
            i.representedObject = stop
            i.target = self
            i.action = #selector(stopIt)
        }
        if let kids = line.kids {
            let sub = NSMenu()
            sub.autoenablesItems = false
            kids.forEach { sub.addItem(entry($0)) }
            i.submenu = sub
        }
        return i
    }

    @objc func stopIt(_ i: NSMenuItem) {
        guard let stop = i.representedObject as? Line.Stop, let url = address("stop") else { return }
        var r = URLRequest(url: url, timeoutInterval: 45)
        r.httpMethod = "POST"
        r.httpBody = try? JSONEncoder().encode(stop)
        URLSession.shared.dataTask(with: r) { data, _, e in
            let answer = data.flatMap { try? JSONDecoder().decode([String: String].self, from: $0) }
            let problem = answer?["problem"] ?? e?.localizedDescription ?? "Hogwatch does not answer."
            DispatchQueue.main.async {
                self.readStatus()
                if problem.isEmpty { return }
                let a = NSAlert()
                a.messageText = "Hogwatch did not stop it"
                a.informativeText = problem
                NSApp.activate()
                a.runModal()
            }
        }.resume()
    }
    @objc func history() { if let s = status, let u = URL(string: s.home) { NSWorkspace.shared.open(u) } }
    @objc func quit() { NSApp.terminate(nil) }

    // MARK: test: HOGWATCH_TEST=<folder> uses the panel without a visible window

    func check(_ name: String, _ ok: Bool, _ more: String = "") { log("\(ok ? "PASS" : "FAIL") \(name) \(more)") }

    /// Drag an edge of the panel with made-up mouse events, which go only to this window.
    func drag(_ at: NSPoint, by d: NSSize) {
        let view = window.contentView as! Frame
        func event(_ type: NSEvent.EventType, _ screen: NSPoint) -> NSEvent {
            NSEvent.mouseEvent(with: type, location: window.convertPoint(fromScreen: screen), modifierFlags: [], timestamp: 0,
                               windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1)!
        }
        let start = window.convertPoint(toScreen: at)
        check("the edge takes the mouse", view.hitTest(at) === view)
        view.mouseDown(with: event(.leftMouseDown, start))
        for i in 1...4 {
            let k = CGFloat(i) / 4
            view.mouseDragged(with: event(.leftMouseDragged, NSPoint(x: start.x + d.width * k, y: start.y + d.height * k)))
        }
        view.mouseUp(with: event(.leftMouseUp, NSPoint(x: start.x + d.width, y: start.y + d.height)))
    }

    func testSize() {
        let before = Choice.size
        Choice.size = standard
        show()
        let top = window.frame.maxY
        drag(NSPoint(x: 2, y: 2), by: NSSize(width: -120, height: 90))
        check("the bottom left corner changes the size", window.frame.size == NSSize(width: 480, height: 630) && window.frame.maxY == top, "\(window.frame.size)")
        check("the page has the new size", abs(web.frame.width - 470) < 1 && abs(web.frame.height - 624) < 1, "\(web.frame.size)")
        hide(); show()
        check("the size stays", window.frame.size == NSSize(width: 480, height: 630))
        drag(NSPoint(x: 2, y: 300), by: NSSize(width: 900, height: 0))
        check("not smaller than the smallest size", window.frame.width == smallest.width, "\(window.frame.width)")
        check("the middle belongs to the page", window.contentView!.hitTest(NSPoint(x: 150, y: 300)) !== window.contentView)
        hide()
        Choice.size = before
    }

    func testFull() {
        openFull("jobs")
        DispatchQueue.main.asyncAfter(deadline: .now() + 4) {
            self.fullWeb!.evaluateJavaScript("[document.body.className, state.tab, $('grow').hidden, native && native.cpu, innerWidth].join()") { v, _ in
                self.check("the full window shows the jobs", (v as? String)?.hasPrefix("window,jobs,true,true") == true, "\(v ?? "")")
                self.full!.close()
                self.check("the window is removed after close", self.full == nil && self.fullWeb == nil)
            }
        }
    }

    func test() {
        window.alphaValue = 0
        window.ignoresMouseEvents = true
        var times: [Double] = []
        func round() {
            clicked = nil
            show()
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) {
                if times.count == 1 {
                    self.web.takeSnapshot(with: nil) { image, _ in
                        if let t = image?.tiffRepresentation, let png = NSBitmapImageRep(data: t)?.representation(using: .png, properties: [:]) {
                            try? png.write(to: URL(fileURLWithPath: env["HOGWATCH_TEST"]!).appendingPathComponent("app.png"))
                        }
                    }
                }
                self.hide()
                DispatchQueue.main.asyncAfter(deadline: .now() + (times.count == 5 ? 12 : 0.5)) {
                    if times.count < 8 { return round() }
                    self.check("a click shows the panel fast", times.sorted()[4] < 150, "\(times.map { Int($0) }) ms")
                    exit(0)
                }
            }
        }
        painted = { times.append($0) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 45) { log("too slow"); exit(1) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) { self.check("page loaded", self.ready); self.testSize(); self.testFull() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 9) { round() }
    }
}

let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
app.setActivationPolicy(.accessory)
app.run()
