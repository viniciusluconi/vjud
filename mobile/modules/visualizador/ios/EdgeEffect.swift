import ExpoModulesCore

/// Behind a bar that React draws: the list blurs and fades as it goes under it, as under a bar of the system. It came
/// with iOS 26; before that nothing is drawn.
final class EdgeEffect: ExpoView {
  /// The effect takes the shape of the texts and controls of UIKit that are in the bar. React's do not count, so there
  /// is one here that is not seen.
  private let element = UILabel()
  private static let elementHeight: CGFloat = 44
  /// How far up the list is looked for.
  private static let levels = 4

  private var interaction: UIInteraction?
  private weak var list: UIScrollView?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isUserInteractionEnabled = false
    accessibilityElementsHidden = true
    // An empty one does not count either.
    element.text = "."
    element.textColor = .clear
    addSubview(element)
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil { detach() } else { attach() }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    let height = min(Self.elementHeight, bounds.height)
    element.frame = CGRect(x: 0, y: bounds.height - height, width: bounds.width, height: height)
    // The list may come after the bar, or give its place to another.
    if list?.window == nil { attach() }
  }

  func attach() {
    guard #available(iOS 26.0, *), window != nil, let found = findList() else { return }
    guard found !== list || interaction == nil else { return }
    detach()
    // React Native gives a used list to the next screen with its edges as they were.
    found.topEdgeEffect.style = .automatic
    found.topEdgeEffect.isHidden = false
    let added = UIScrollEdgeElementContainerInteraction()
    added.scrollView = found
    added.edge = .top
    addInteraction(added)
    interaction = added
    list = found
  }

  private func detach() {
    if let interaction { removeInteraction(interaction) }
    interaction = nil
    list = nil
  }

  private func findList() -> UIScrollView? {
    var child: UIView = self
    for _ in 0..<Self.levels {
      guard let parent = child.superview else { return nil }
      for view in parent.subviews where view !== child {
        if let found = Self.search(view) { return found }
      }
      child = parent
    }
    return nil
  }

  /// A text field and a row of filters scroll too, and are not the list.
  private static func search(_ view: UIView) -> UIScrollView? {
    if let scroll = view as? UIScrollView, !(scroll is UITextView),
      scroll.alwaysBounceVertical || !scroll.alwaysBounceHorizontal
    {
      return scroll
    }
    for child in view.subviews {
      if let found = search(child) { return found }
    }
    return nil
  }
}
