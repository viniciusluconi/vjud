import ExpoModulesCore

struct QuestionText: Record {
  @Field var title: String = ""
  @Field var message: String?
  @Field var action: String = ""
  @Field var cancel: String = ""
  @Field var isDestructive: Bool = false
}

/// The system's alert with two buttons. The app can take it back, such as when the session ends.
@MainActor
enum Question {
  private static weak var alert: UIAlertController?
  private static var answer: ((Bool) -> Void)?

  static func ask(
    _ text: QuestionText,
    tint: UIColor?,
    over controller: UIViewController,
    answer: @escaping (Bool) -> Void
  ) {
    let alert = UIAlertController(title: text.title, message: text.message, preferredStyle: .alert)
    alert.view.tintColor = tint
    alert.addAction(UIAlertAction(title: text.cancel, style: .cancel) { _ in end(false) })
    let action = UIAlertAction(
      title: text.action,
      style: text.isDestructive ? .destructive : .default
    ) { _ in end(true) }
    alert.addAction(action)
    if !text.isDestructive { alert.preferredAction = action }
    self.alert = alert
    self.answer = answer
    controller.present(alert, animated: true)
  }

  /// At once, for what is under it to be able to leave too.
  static func takeBack() {
    alert?.dismiss(animated: false)
    end(false)
  }

  private static func end(_ choice: Bool) {
    let last = answer
    answer = nil
    alert = nil
    last?(choice)
  }
}
