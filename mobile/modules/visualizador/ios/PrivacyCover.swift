import ExpoModulesCore
import UIKit

/// Covers the app in the picture that iOS takes of it for the app switcher, right after it leaves the screen. The
/// Control Center or Face ID only make the app inactive, so nothing flashes then.
public final class PrivacyCover: ExpoAppDelegateSubscriber {
  private var cover: UIWindow?

  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    let center = NotificationCenter.default
    center.addObserver(
      self,
      selector: #selector(hideContent),
      name: UIScene.didEnterBackgroundNotification,
      object: nil
    )
    center.addObserver(
      self,
      selector: #selector(showContent),
      name: UIScene.didActivateNotification,
      object: nil
    )
    return true
  }

  @objc private func hideContent(_ notification: Notification) {
    guard cover == nil, let scene = notification.object as? UIWindowScene else { return }
    let style = scene.keyWindow?.overrideUserInterfaceStyle ?? .unspecified
    // A window of its own stays over sheets and alerts too.
    let window = UIWindow(windowScene: scene)
    window.windowLevel = UIWindow.Level(rawValue: UIWindow.Level.alert.rawValue + 2)
    window.overrideUserInterfaceStyle = style
    window.isUserInteractionEnabled = false
    window.rootViewController = openingScreen()
    window.isHidden = false
    cover = window
  }

  @objc private func showContent() {
    guard let window = cover else { return }
    cover = nil
    // The app's lock, when it is on, has this time to take the place of the cover.
    UIView.animate(withDuration: 0.2, delay: 0.1) {
      window.alpha = 0
    } completion: { _ in
      window.isHidden = true
    }
  }

  /// The same screen the app opens with: the background and the mark.
  private func openingScreen() -> UIViewController {
    let name = Bundle.main.object(forInfoDictionaryKey: "UILaunchStoryboardName") as? String
    if let name, let screen = UIStoryboard(name: name, bundle: nil).instantiateInitialViewController() {
      return screen
    }
    let blank = UIViewController()
    blank.view.backgroundColor = .systemBackground
    return blank
  }
}
