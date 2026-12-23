import ExpoModulesCore
import QuickLook

/// Shows Word, Excel, pictures and the other files the iPhone knows, as the Files app does.
final class QuickLookView: ExpoView, QLPreviewControllerDataSource {
  let onFail = EventDispatcher()

  var file: URL?
  /// The file begins after what covers it, and goes behind it as it scrolls.
  var covered: Covered? {
    didSet { leaveRoom() }
  }

  private var shown: URL?
  private var preview: QLPreviewController?

  override func layoutSubviews() {
    super.layoutSubviews()
    preview?.view.frame = bounds
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    refresh()
  }

  /// Quick Look is a screen of its own, which only works as a part of the one that holds this view.
  func refresh() {
    guard window != nil, let file else {
      remove()
      return
    }
    guard file != shown, let holder else { return }
    remove()
    shown = file
    guard FileManager.default.fileExists(atPath: file.path),
      QLPreviewController.canPreview(file as NSURL)
    else {
      onFail()
      return
    }
    let preview = QLPreviewController()
    preview.dataSource = self
    holder.addChild(preview)
    preview.view.frame = bounds
    addSubview(preview.view)
    preview.didMove(toParent: holder)
    self.preview = preview
    leaveRoom()
  }

  private func leaveRoom() {
    guard let covered else { return }
    // The phone's own bars are in what was given, and iOS already counts them.
    let phone = window?.safeAreaInsets ?? .zero
    preview?.additionalSafeAreaInsets = UIEdgeInsets(
      top: max(0, CGFloat(covered.top) - phone.top),
      left: 0,
      bottom: max(0, CGFloat(covered.bottom) - phone.bottom),
      right: 0
    )
  }

  private func remove() {
    shown = nil
    preview?.willMove(toParent: nil)
    preview?.view.removeFromSuperview()
    preview?.removeFromParent()
    preview = nil
  }

  func numberOfPreviewItems(in controller: QLPreviewController) -> Int {
    return shown == nil ? 0 : 1
  }

  func previewController(
    _ controller: QLPreviewController,
    previewItemAt index: Int
  ) -> any QLPreviewItem {
    return (shown ?? URL(fileURLWithPath: "/")) as NSURL
  }
}
