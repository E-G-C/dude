// Opens one page in WebKit the way the macOS app does, in a sandboxed frame, runs a script
// inside that frame, and prints the text it returns. send-from-webkit.mjs builds and runs it.
// Exit code 3 means that the page never finished loading, or left for another one; 1 is any other problem.
//
// Usage: send-from-webkit <page-url> <width> <height> <script-file>
import AppKit
import WebKit

func stop(_ message: String, code: Int32 = 1) -> Never {
  FileHandle.standardError.write(Data("\(message)\n".utf8))
  exit(code)
}

final class Page: NSObject, WKNavigationDelegate {
  let view: WKWebView, window: NSWindow, script: String
  var frame: WKFrameInfo?, left = false

  init(url: URL, size: NSSize, script: String) {
    self.script = script
    // Website data stays in memory. The default store would write it to the home folder.
    let configuration = WKWebViewConfiguration()
    configuration.websiteDataStore = .nonPersistent()
    view = WKWebView(frame: NSRect(origin: .zero, size: size), configuration: configuration)
    let offScreen = NSRect(origin: NSPoint(x: -30000, y: -30000), size: size)
    window = NSWindow(contentRect: offScreen, styleMask: [.borderless], backing: .buffered, defer: false)
    super.init()
    // The page must behave as in an open window.
    view.setValue(false, forKey: "windowOcclusionDetectionEnabled")
    view.navigationDelegate = self
    window.appearance = NSAppearance(named: .aqua)
    window.contentView = view
    window.orderFrontRegardless()
    view.loadHTMLString("""
      <!doctype html>
      <style>
        html, body { margin: 0; overflow: hidden }
        iframe { border: 0; display: block; width: \(Int(size.width))px; height: \(Int(size.height))px }
      </style>
      <iframe sandbox="allow-scripts" src="\(url.absoluteString)"></iframe>
      """, baseURL: URL(string: "/", relativeTo: url)!.absoluteURL)
    DispatchQueue.main.asyncAfter(deadline: .now() + 45) { stop("The page did not finish loading in 45 seconds.", code: 3) }
  }

  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    if let target = action.targetFrame, !target.isMainFrame { left = frame != nil; frame = target }
    decisionHandler(.allow)
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    webView.callAsyncJavaScript(script, arguments: [:], in: frame, in: .page) { result in
      switch result {
      case .success(let value):
        FileHandle.standardOutput.write(Data((value as? String ?? "").utf8))
        exit(0)
      case .failure(let error):
        // The script ends with the page that it runs in.
        if self.left { stop("The page left before it could be recorded.", code: 3) }
        stop((error as NSError).userInfo["WKJavaScriptExceptionMessage"] as? String ?? error.localizedDescription)
      }
    }
  }
}

let arguments = CommandLine.arguments
guard arguments.count == 5, let url = URL(string: arguments[1]), let width = Double(arguments[2]), let height = Double(arguments[3]),
  let script = try? String(contentsOfFile: arguments[4], encoding: .utf8)
else { stop("Usage: send-from-webkit <page-url> <width> <height> <script-file>") }
let application = NSApplication.shared
application.setActivationPolicy(.prohibited)
let page = Page(url: url, size: NSSize(width: width, height: height), script: script)
application.run()
