import UIKit

/// Opens the iPhone's own keyboard on its emoji, for the field that is being written in. UIKit asks each field which
/// keyboard it wants; React Native's do not say, so the answer is added to them here.
@MainActor
enum EmojiKeyboard {
  /// The person asked for the emoji, and did not go back to the letters.
  private static var isWanted = false
  private static weak var writing: UIResponder?
  private static var observer: NSObjectProtocol?
  private static var onLetters: () -> Void = {}

  /// None when the person took the emoji out of the iPhone's keyboards.
  private static var emoji: UITextInputMode? {
    UITextInputMode.activeInputModes.first { $0.primaryLanguage == "emoji" }
  }

  /// False when this iPhone has no emoji keyboard. `onLetters` is told when the person goes back to the letters.
  static func show(_ onLetters: @escaping () -> Void) -> Bool {
    guard emoji != nil else { return false }
    self.onLetters = onLetters
    _ = prepare
    isWanted = true
    refresh()
    if observer == nil {
      observer = NotificationCenter.default.addObserver(
        forName: UITextInputMode.currentInputModeDidChangeNotification, object: nil, queue: .main
      ) { notification in
        MainActor.assumeIsolated {
          let mode = notification.object as? UITextInputMode
          guard isWanted, let language = mode?.primaryLanguage, language != "emoji" else { return }
          isWanted = false
          onLetters()
        }
      }
    }
    return true
  }

  static func hide() {
    guard isWanted else { return }
    isWanted = false
    refresh()
  }

  /// The keyboard that is open changes in its place.
  private static func refresh() {
    writing = nil
    UIApplication.shared.sendAction(#selector(UIResponder.vjudIsWriting), to: nil, from: nil, for: nil)
    writing?.reloadInputViews()
  }

  fileprivate static func found(_ responder: UIResponder) {
    writing = responder
  }

  private static let prepare: Void = {
    for name in ["RCTUITextView", "RCTUITextField"] {
      guard let field = NSClassFromString(name) else { continue }
      answer(#selector(getter: UIResponder.textInputMode), of: field) { emoji }
      // Without a name of its own iOS keeps the keyboard that was open.
      answer(#selector(getter: UIResponder.textInputContextIdentifier), of: field) { "vjud.emoji" as NSString }
    }
  }()

  /// Adds the answer to a class that leaves it to the one it comes from, which still gives it for the letters.
  private static func answer(
    _ selector: Selector, of field: AnyClass, with wanted: @escaping @MainActor () -> NSObject?
  ) {
    typealias Getter = @convention(c) (AnyObject, Selector) -> NSObject?
    guard let method = class_getInstanceMethod(field, selector) else { return }
    let usual = unsafeBitCast(method_getImplementation(method), to: Getter.self)
    let block: @convention(block) (AnyObject) -> NSObject? = { responder in
      var asked: NSObject?
      MainActor.assumeIsolated { asked = isWanted ? wanted() : nil }
      return asked ?? usual(responder, selector)
    }
    let added = imp_implementationWithBlock(block)
    if !class_addMethod(field, selector, added, method_getTypeEncoding(method)) {
      method_setImplementation(method, added)
    }
  }
}

extension UIResponder {
  @objc fileprivate func vjudIsWriting() {
    MainActor.assumeIsolated { EmojiKeyboard.found(self) }
  }
}
