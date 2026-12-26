import UIKit
import WebKit

/// Serves the bundled page from a custom scheme instead of file://, so the WebView gets a
/// real origin and localStorage survives between launches (file:// origins do not).
final class BundleScheme: NSObject, WKURLSchemeHandler {
    static let scheme = "wardeya"

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        let path = url.path
        let name = (path.isEmpty || path == "/") ? "index" : ((path as NSString).deletingPathExtension as NSString).lastPathComponent
        let ext = (path.isEmpty || path == "/") ? "html" : (path as NSString).pathExtension
        guard let file = Bundle.main.url(forResource: name, withExtension: ext, subdirectory: "web") else {
            task.didFailWithError(NSError(domain: "wardeya", code: 404,
                                          userInfo: [NSLocalizedDescriptionKey: "not in bundle: \(path)"]))
            return
        }
        do {
            let data = try Data(contentsOf: file)
            let mime = ext == "html" ? "text/html" : "application/octet-stream"
            let response = URLResponse(url: url, mimeType: mime, expectedContentLength: data.count, textEncodingName: "utf-8")
            task.didReceive(response)
            task.didReceive(data)
            task.didFinish()
        } catch {
            task.didFailWithError(error)
        }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

final class ViewController: UIViewController {
    private var webView: WKWebView!

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0.043, green: 0.043, blue: 0.047, alpha: 1)

        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(BundleScheme(), forURLScheme: BundleScheme.scheme)
        config.allowsInlineMediaPlayback = true

        webView = WKWebView(frame: view.bounds, configuration: config)
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.backgroundColor = .clear
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        view.addSubview(webView)

        if let url = URL(string: "\(BundleScheme.scheme)://app/index.html") {
            webView.load(URLRequest(url: url))
        }
    }

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
}
