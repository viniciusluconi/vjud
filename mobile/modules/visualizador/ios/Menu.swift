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
}

/// The system's menu with these entries. `choose` gets the place of the one that was touched.
@MainActor private func makeMenu(
  _ entries: [MenuEntry],
  title: String = "",
  choose: @escaping (Int) -> Void
) -> UIMenu {
  var groups: [Int: [UIAction]] = [:]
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
  }
  return UIMenu(
    title: title,
    children: groups.sorted { $0.key < $1.key }.map {
      UIMenu(options: .displayInline, children: $0.value)
    }
  )
}

/// Opens the system's menu out of something that React draws. A menu only comes out of a button of UIKit, so a clear
/// one is put over what was touched.
@available(iOS 17.4, *)
final class MenuButton: UIButton {
  private var answer: ((Int?) -> Void)?

  static func open(
    _ entries: [MenuEntry],
    title: String,
    over view: UIView,
    answer: @escaping (Int?) -> Void
  ) {
    guard let window = view.window else { return answer(nil) }
    let button = MenuButton(frame: view.convert(view.bounds, to: window))
    button.answer = answer
    button.accessibilityElementsHidden = true
    button.preferredMenuElementOrder = .fixed
    button.showsMenuAsPrimaryAction = true
    button.menu = makeMenu(entries, title: title) { [weak button] in button?.end($0) }
    window.addSubview(button)
    button.performPrimaryAction()
  }

  override func contextMenuInteraction(
    _ interaction: UIContextMenuInteraction,
    willEndFor configuration: UIContextMenuConfiguration,
    animator: (any UIContextMenuInteractionAnimating)?
  ) {
    super.contextMenuInteraction(interaction, willEndFor: configuration, animator: animator)
    let leave = { [weak self] in
      // An entry has already answered, before the menu left.
      self?.end(nil)
      self?.removeFromSuperview()
    }
    if let animator { animator.addCompletion(leave) } else { leave() }
  }

  private func end(_ choice: Int?) {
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

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    addInteraction(UIContextMenuInteraction(delegate: self))
  }

  func contextMenuInteraction(
    _ interaction: UIContextMenuInteraction,
    configurationForMenuAtLocation location: CGPoint
  ) -> UIContextMenuConfiguration? {
    guard !entries.isEmpty else { return nil }
    forgetTouches()
    return UIContextMenuConfiguration(identifier: nil, previewProvider: nil) { [weak self] _ in
      guard let self else { return nil }
      return makeMenu(entries) { [weak self] in self?.onChoose(["index": $0]) }
    }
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

  /// Without this React would also take the end of the touch for a press on the row.
  private func forgetTouches() {
    guard let handler = NSClassFromString("RCTSurfaceTouchHandler") else { return }
    var view: UIView? = self
    while let current = view {
      if let recognizer = current.gestureRecognizers?.first(where: { $0.isKind(of: handler) }) {
        recognizer.isEnabled = false
        recognizer.isEnabled = true
        return
      }
      view = current.superview
    }
  }
}
