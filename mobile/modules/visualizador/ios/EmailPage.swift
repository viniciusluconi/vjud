import ExpoModulesCore
import WebKit

/// Draws an e-mail as it was written, in a page that runs nothing, keeps nothing and goes nowhere. Its height
/// comes from WebKit itself, so not even the app needs a script in it.
final class EmailPage: ExpoView, WKNavigationDelegate, UIScrollViewDelegate {
  let onHeight = EventDispatcher()
  let onLink = EventDispatcher()

  private let web: WKWebView
  private var html = ""
  private var needsLoad = false
  private var height: CGFloat = 1
  private var changes = 0
  private var sizeObservation: NSKeyValueObservation?

  /// A page whose height depended on its own frame would grow forever.
  private static let maxChanges = 200

  required init(appContext: AppContext? = nil) {
    let configuration = WKWebViewConfiguration()
    configuration.websiteDataStore = .nonPersistent()
    configuration.defaultWebpagePreferences.allowsContentJavaScript = false
    web = WKWebView(frame: .zero, configuration: configuration)
    super.init(appContext: appContext)
    clipsToBounds = true

    web.navigationDelegate = self
    // Holding a link must not open its page in here.
    web.allowsLinkPreview = false
    // The sender chose the colours for white paper.
    web.overrideUserInterfaceStyle = .light
    web.scrollView.delegate = self
    web.scrollView.isScrollEnabled = false
    web.scrollView.bounces = false
    web.scrollView.contentInsetAdjustmentBehavior = .never
    addSubview(web)

    sizeObservation = web.scrollView.observe(\.contentSize) { [weak self] _, _ in
      MainActor.assumeIsolated {
        self?.follow()
      }
    }
  }

  func show(_ html: String) {
    guard html != self.html else { return }
    self.html = html
    needsLoad = true
    setNeedsLayout()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    guard bounds.width > 0 else { return }
    if needsLoad {
      needsLoad = false
      load()
    }
    web.frame = CGRect(x: 0, y: 0, width: bounds.width, height: height)
  }

  private func load() {
    // A page is never shorter than its frame: it starts small to be measured.
    height = 1
    changes = 0
    web.loadHTMLString(html, baseURL: nil)
  }

  private func follow() {
    let scroll = web.scrollView
    // Zoomed in, the page is larger only for who is looking closer.
    guard scroll.zoomScale <= scroll.minimumZoomScale * 1.01 else { return }
    let measured = scroll.contentSize.height.rounded(.up)
    guard abs(measured - height) >= 1, measured > 1, changes < Self.maxChanges else { return }
    height = measured
    changes += 1
    web.frame.size.height = measured
    onHeight(["height": measured])
  }

  func scrollViewDidZoom(_ scrollView: UIScrollView) {
    // At its own size the page scrolls together with the conversation.
    scrollView.isScrollEnabled = scrollView.zoomScale > scrollView.minimumZoomScale * 1.01
  }

  func webView(
    _ webView: WKWebView,
    decidePolicyFor navigationAction: WKNavigationAction,
    decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void
  ) {
    let address = navigationAction.request.url
    let ownPage =
      navigationAction.navigationType == .other && address?.absoluteString == "about:blank"
    decisionHandler(ownPage ? .allow : .cancel)
    // Only a touch opens something, and outside.
    if navigationAction.navigationType == .linkActivated, let address {
      onLink(["address": address.absoluteString])
    }
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    // An empty page ends as small as it began, and only here that is known.
    onHeight(["height": height])
  }

  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    // Short of memory, iOS closes the page and leaves it blank.
    load()
  }
}
