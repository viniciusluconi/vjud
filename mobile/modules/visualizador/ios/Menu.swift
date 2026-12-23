import ExpoModulesCore

struct MenuEntry: Record {
  @Field var label: String = ""
  /// One of the iPhone's own symbols.
  @Field var symbol: String?
  /// Under the label.
  @Field var hint: String?
  @Field var isDestructive: Bool = false
  @Field var isDisabled: Bool = false
  @Field var isChecked: Bool = false
  /// Neighbours of another group come after a line.
  @Field var group: Int = 0
  /// The name of its group, over the first of it.
  @Field var heading: String?
}

/// The system's menu with these entries. `choose` gets the place of the one that was touched.
@MainActor private func makeMenu(
  _ entries: [MenuEntry],
  title: String = "",
  choose: @escaping (Int) -> Void
) -> UIMenu {
  var groups: [Int: [UIAction]] = [:]
  var headings: [Int: String] = [:]
  for (index, entry) in entries.enumerated() {
    let action = UIAction(
      title: entry.label,
      subtitle: entry.hint,
      image: entry.symbol.flatMap { UIImage(systemName: $0) },
      state: entry.isChecked ? .on : .off
    ) { _ in choose(index) }
    if entry.isDestructive { action.attributes.insert(.destructive) }
    if entry.isDisabled { action.attributes.insert(.disabled) }
    groups[entry.group, default: []].append(action)
    headings[entry.group] = entry.heading
  }
  return UIMenu(
    title: title,
    children: groups.sorted { $0.key < $1.key }.map {
      UIMenu(title: headings[$0.key] ?? "", options: .displayInline, children: $0.value)
    }
  )
}

/// What waits for the app's menus to leave. Their controller goes away a little after the choice, and nothing can be
/// presented from it meanwhile.
@MainActor
enum Menus {
  private static var open = 0
  private static var waiting: [() -> Void] = []

  static func came() { open += 1 }

  static func left() {
    open -= 1
    guard open == 0 else { return }
    let ready = waiting
    waiting = []
    ready.forEach { $0() }
  }

  static func whenGone(_ run: @escaping () -> Void) {
    if open == 0 { run() } else { waiting.append(run) }
  }
}

/// Opens the system's menu out of something that React draws. A menu only comes out of a button of UIKit, so a clear
/// one is put over what was touched.
@available(iOS 17.4, *)
final class MenuButton: UIButton {
  /// How it ended when no entry was chosen.
  static let nothing = -1
  static let notOpened = -2

  private static weak var current: MenuButton?
  private var answer: ((Int) -> Void)?
  private var isOpen = false
  private var hasLeft = false

  /// `answer` gets the place of the entry, `nothing` or `notOpened`.
  static func open(
    _ entries: [MenuEntry],
    title: String,
    over view: UIView,
    answer: @escaping (Int) -> Void
  ) {
    // A second touch, before the menu of the first one is on the screen.
    guard current == nil else { return answer(nothing) }
    // UIKit presents the menu from the controller above the button, and finds none right under a window.
    guard !entries.isEmpty, view.window != nil, let host = view.holder?.view else {
      return answer(notOpened)
    }
    // The touch that closes the menu also reaches what is under the finger. While it is open this takes it.
    let cover = UIView(frame: host.bounds)
    cover.isUserInteractionEnabled = false
    cover.accessibilityElementsHidden = true
    host.addSubview(cover)
    let button = MenuButton(frame: view.convert(view.bounds, to: cover))
    button.answer = answer
    button.preferredMenuElementOrder = .fixed
    button.showsMenuAsPrimaryAction = true
    button.menu = makeMenu(entries, title: title) { [weak button] in button?.end($0) }
    cover.addSubview(button)
    current = button
    button.performPrimaryAction()
    // UIKit says nothing when it opens none, such as while something else is coming or going.
    DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak button] in
      guard let button, !button.isOpen else { return }
      button.end(notOpened)
      button.leave()
    }
  }

  /// Closes the one that is open, without a choice.
  static func close() {
    // One that never showed stops the app when it is dismissed.
    if let current, current.isOpen { current.contextMenuInteraction?.dismissMenu() }
  }

  override func contextMenuInteraction(
    _ interaction: UIContextMenuInteraction,
    willDisplayMenuFor configuration: UIContextMenuConfiguration,
    animator: (any UIContextMenuInteractionAnimating)?
  ) {
    super.contextMenuInteraction(interaction, willDisplayMenuFor: configuration, animator: animator)
    guard !isOpen else { return }
    isOpen = true
    superview?.isUserInteractionEnabled = true
    Menus.came()
  }

  override func contextMenuInteraction(
    _ interaction: UIContextMenuInteraction,
    willEndFor configuration: UIContextMenuConfiguration,
    animator: (any UIContextMenuInteractionAnimating)?
  ) {
    super.contextMenuInteraction(interaction, willEndFor: configuration, animator: animator)
    if let animator { animator.addCompletion { self.leave() } } else { leave() }
  }

  /// The screen under the menu may be taken away while it is open, and UIKit may not say that the menu ended.
  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil { leave() }
  }

  private func leave() {
    guard !hasLeft else { return }
    hasLeft = true
    if isOpen { Menus.left() }
    // An entry has already answered, before the menu left.
    end(Self.nothing)
    if Self.current === self { Self.current = nil }
    superview?.removeFromSuperview()
  }

  private func end(_ choice: Int) {
    answer?(choice)
    answer = nil
  }
}

/// A row that opens the system's menu when it is held: the row itself comes forward, with the menu beside it.
final class ContextMenu: ExpoView, UIContextMenuInteractionDelegate {
  let onChoose = EventDispatcher()

  var entries: [MenuEntry] = []
  /// What is behind the row while it is lifted.
  var surface: UIColor?
  var radius: CGFloat = 0

  private var isOpen = false {
    didSet { if isOpen != oldValue { isOpen ? Menus.came() : Menus.left() } }
  }

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    addInteraction(UIContextMenuInteraction(delegate: self))
  }

  /// The row may be taken away while its menu is open, and UIKit may not say that the menu ended.
  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil { isOpen = false }
  }

  func contextMenuInteraction(
    _ interaction: UIContextMenuInteraction,
    configurationForMenuAtLocation location: CGPoint
  ) -> UIContextMenuConfiguration? {
    guard !entries.isEmpty else { return nil }
    return UIContextMenuConfiguration(identifier: nil, previewProvider: nil) { [weak self] _ in
      guard let self else { return nil }
      // The ones of the row may change while the menu is open, and their places with them.
      let entries = entries
      return makeMenu(entries) { [weak self] in self?.onChoose(["label": entries[$0].label]) }
    }
  }

  func contextMenuInteraction(
    _ interaction: UIContextMenuInteraction,
    willDisplayMenuFor configuration: UIContextMenuConfiguration,
    animator: (any UIContextMenuInteractionAnimating)?
  ) {
    forgetTouches()
    isOpen = true
  }

  func contextMenuInteraction(
    _ interaction: UIContextMenuInteraction,
    willEndFor configuration: UIContextMenuConfiguration,
    animator: (any UIContextMenuInteractionAnimating)?
  ) {
    // The touch that closes the menu is not a press on what is under the finger.
    let touches = reactTouches
    touches?.isEnabled = false
    let gone = {
      touches?.isEnabled = true
      self.isOpen = false
    }
    if let animator { animator.addCompletion(gone) } else { gone() }
  }

  func contextMenuInteraction(
    _ interaction: UIContextMenuInteraction,
    configuration: UIContextMenuConfiguration,
    highlightPreviewForItemWithIdentifier identifier: any NSCopying
  ) -> UITargetedPreview? {
    lifted
  }

  func contextMenuInteraction(
    _ interaction: UIContextMenuInteraction,
    configuration: UIContextMenuConfiguration,
    dismissalPreviewForItemWithIdentifier identifier: any NSCopying
  ) -> UITargetedPreview? {
    lifted
  }

  private var lifted: UITargetedPreview? {
    guard window != nil else { return nil }
    let look = UIPreviewParameters()
    look.backgroundColor = surface ?? .clear
    look.visiblePath = UIBezierPath(roundedRect: bounds, cornerRadius: radius)
    return UITargetedPreview(view: self, parameters: look)
  }

  /// Without this React would also take the end of the touch for a press on the row. One that ends before the menu
  /// shows still is.
  private func forgetTouches() {
    guard let touches = reactTouches else { return }
    touches.isEnabled = false
    touches.isEnabled = true
  }
}

extension UIView {
  /// The controller this view is in.
  var holder: UIViewController? {
    var responder: UIResponder? = next
    while let current = responder {
      if let controller = current as? UIViewController { return controller }
      responder = current.next
    }
    return nil
  }

  /// What gives the touches of this view to React.
  fileprivate var reactTouches: UIGestureRecognizer? {
    guard let handler = NSClassFromString("RCTSurfaceTouchHandler") else { return nil }
    var view: UIView? = self
    while let current = view {
      if let found = current.gestureRecognizers?.first(where: { $0.isKind(of: handler) }) {
        return found
      }
      view = current.superview
    }
    return nil
  }
}
