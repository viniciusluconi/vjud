import AVFoundation
import ExpoModulesCore
import Photos
import UIKit

/// The newest photos and videos of the phone, for the tray of a conversation. It never asks for permission: it only
/// lists what the person already lets the app see.
enum RecentPhotos {
  /// The longest side of a photo that is sent, in pixels: a document in it can still be read.
  private static let longest = 3000
  private static let quality = 0.8

  static func list(_ limit: Int) -> [[String: Any]] {
    let status = PHPhotoLibrary.authorizationStatus(for: .readWrite)
    guard status == .authorized || status == .limited else { return [] }
    let options = PHFetchOptions()
    options.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]
    options.predicate = NSPredicate(
      format: "mediaType == %d OR mediaType == %d",
      PHAssetMediaType.image.rawValue, PHAssetMediaType.video.rawValue)
    options.fetchLimit = limit
    var photos: [[String: Any]] = []
    PHAsset.fetchAssets(with: options).enumerateObjects { asset, _, _ in
      photos.append([
        "id": asset.localIdentifier,
        "isVideo": asset.mediaType == .video,
        "seconds": asset.duration,
      ])
    }
    return photos
  }

  /// Copies one to a file that WhatsApp takes: a photo as JPEG, and a video as MP4.
  static func file(of id: String) async throws -> [String: Any] {
    guard let asset = PHAsset.fetchAssets(withLocalIdentifiers: [id], options: nil).firstObject
    else { throw unavailable() }
    let isVideo = asset.mediaType == .video
    let file = FileManager.default.temporaryDirectory
      .appendingPathComponent(UUID().uuidString)
      .appendingPathExtension(isVideo ? "mp4" : "jpg")
    var width = asset.pixelWidth
    var height = asset.pixelHeight
    if isVideo {
      try await write(video: asset, to: file)
    } else {
      let image = try await picture(of: asset)
      guard let data = image.jpegData(compressionQuality: quality) else { throw unavailable() }
      try data.write(to: file)
      width = Int(image.size.width * image.scale)
      height = Int(image.size.height * image.scale)
    }
    let original = PHAssetResource.assetResources(for: asset).first?.originalFilename ?? ""
    let size = try FileManager.default.attributesOfItem(atPath: file.path)[.size] as? NSNumber
    return [
      "uri": file.absoluteString,
      "name": (original as NSString).deletingPathExtension,
      "size": size?.intValue ?? 0,
      "width": width,
      "height": height,
    ]
  }

  private static func picture(of asset: PHAsset) async throws -> UIImage {
    let options = PHImageRequestOptions()
    options.deliveryMode = .highQualityFormat
    options.resizeMode = .exact
    options.isNetworkAccessAllowed = true
    let side = CGFloat(min(longest, max(asset.pixelWidth, asset.pixelHeight)))
    let image: UIImage? = await withCheckedContinuation { continuation in
      PHImageManager.default().requestImage(
        for: asset, targetSize: CGSize(width: side, height: side), contentMode: .aspectFit,
        options: options
      ) { image, info in
        // A poor copy may come before the good one, and only one answer can be given.
        if let isPoor = info?[PHImageResultIsDegradedKey] as? Bool, isPoor { return }
        continuation.resume(returning: image)
      }
    }
    guard let image else { throw unavailable() }
    return image
  }

  private static func write(video asset: PHAsset, to file: URL) async throws {
    let options = PHVideoRequestOptions()
    options.deliveryMode = .highQualityFormat
    options.isNetworkAccessAllowed = true
    let session: AVAssetExportSession? = await withCheckedContinuation { continuation in
      PHImageManager.default().requestExportSession(
        forVideo: asset, options: options, exportPreset: AVAssetExportPresetMediumQuality
      ) { session, _ in
        continuation.resume(returning: session)
      }
    }
    guard let session else { throw unavailable() }
    session.outputURL = file
    session.outputFileType = .mp4
    session.shouldOptimizeForNetworkUse = true
    await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
      session.exportAsynchronously { continuation.resume() }
    }
    guard session.status == .completed else { throw session.error ?? unavailable() }
  }

  private static func unavailable() -> Error {
    NSError(
      domain: "Visualizador", code: 1,
      userInfo: [NSLocalizedDescriptionKey: "The photo is not available"])
  }
}
