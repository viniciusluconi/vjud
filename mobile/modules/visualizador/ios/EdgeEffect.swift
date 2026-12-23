import ExpoModulesCore

/// Behind a bar that React draws: the list blurs and fades as it goes under it, as under a bar of the system. It came
/// with iOS 26; before that nothing is drawn.
final class EdgeEffect: ExpoView {
  var edge = UIRectEdge.top
  /// Without the line that iOS 27 puts at the end of the bar.
  var isSoft = false
  /// For a list that goes upwards, such as a conversation, where the iPhone would draw the effect upside down: it is
  /// drawn on an empty list of this view, which never moves.
  var isOwn = false

  /// The effect takes the shape of the texts and controls of UIKit that are in the bar. React's do not count, so there
  /// is one here that is not seen.
  private let element = UILabel()
  private static let elementHeight: CGFloat = 44
  /// How far up the list is looked for.
  private static let levels = 4

  private lazy var still = StillList()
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
    let isTop = edge == .top
    let height = min(Self.elementHeight, bounds.height)
    element.frame = CGRect(x: 0, y: isTop ? bounds.height - height : 0, width: bounds.width, height: height)
    if isOwn {
      // Past the bar, where the effect still fades.
      let tall = bounds.height + 160
      still.frame = CGRect(x: 0, y: isTop ? 0 : bounds.height - tall, width: bounds.width, height: tall)
    }
    // The list may come after the bar, or give its place to another.
    if list?.window == nil { attach() }
  }

  func attach() {
    guard #available(iOS 26.0, *), window != nil else { return }
    if isOwn, still.superview == nil { insertSubview(still, at: 0) }
    guard let found = isOwn ? still : findList() else { return }
    guard found !== list || interaction == nil else { return }
    detach()
    // React Native gives a used list to the next screen with its edges as they were.
    let effect = edge == .top ? found.topEdgeEffect : found.bottomEdgeEffect
    effect.style = isSoft ? .soft : .automatic
    effect.isHidden = false
    let added = UIScrollEdgeElementContainerInteraction()
    added.scrollView = found
    added.edge = edge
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

/// Stopped halfway, because the effect goes away at the end of a list.
private final class StillList: UIScrollView {
  init() {
    super.init(frame: .zero)
    isUserInteractionEnabled = false
    isScrollEnabled = false
    scrollsToTop = false
    showsVerticalScrollIndicator = false
    contentInsetAdjustmentBehavior = .never
  }

  required init?(coder: NSCoder) { nil }

  override var frame: CGRect {
    didSet {
      contentSize = CGSize(width: bounds.width, height: 3 * bounds.height)
      contentOffset = CGPoint(x: 0, y: bounds.height)
    }
  }
}
