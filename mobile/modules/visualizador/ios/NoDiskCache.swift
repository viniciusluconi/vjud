import ExpoModulesCore

/// Keeps what the server answers only in memory. By itself iOS writes it to the disk, where it would stay after the
/// person signs out.
public final class NoDiskCache: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    willFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    URLCache.shared.removeAllCachedResponses()
    URLCache.shared = URLCache(memoryCapacity: 0, diskCapacity: 0)
    return true
  }
}
