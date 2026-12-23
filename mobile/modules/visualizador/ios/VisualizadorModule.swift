import ExpoModulesCore
import PDFKit
import Photos

public final class VisualizadorModule: Module {
  public func definition() -> ModuleDefinition {
    Name("Visualizador")

    // Answers false when the person did not allow it.
    AsyncFunction("saveToPhotos") { (file: URL, isVideo: Bool) async throws -> Bool in
      guard await PHPhotoLibrary.requestAuthorization(for: .addOnly) == .authorized else {
        return false
      }
      try await PHPhotoLibrary.shared().performChanges {
        if isVideo {
          PHAssetChangeRequest.creationRequestForAssetFromVideo(atFileURL: file)
        } else {
          PHAssetChangeRequest.creationRequestForAssetFromImage(atFileURL: file)
        }
      }
      return true
    }

    AsyncFunction("countPages") { (file: URL) -> Int in
      PDFDocument(url: file)?.pageCount ?? 0
    }

    AsyncFunction("readSound") { (file: URL, bars: Int) throws -> [String: Any] in
      try Sound.read(file, bars: bars)
    }

    View(PdfReader.self) {
      Events("onLoad", "onFail", "onPage")

      Prop("file") { (view: PdfReader, file: URL?) in
        view.open(file)
      }

      Prop("surface") { (view: PdfReader, color: UIColor?) in
        view.surface = color
      }

      AsyncFunction("goTo") { (view: PdfReader, page: Int) in
        view.go(to: page)
      }

      AsyncFunction("find") { (view: PdfReader) in
        view.find()
      }
    }

    View(QuickLookView.self) {
      Events("onFail")

      Prop("file") { (view: QuickLookView, file: URL?) in
        view.file = file
      }

      OnViewDidUpdateProps { (view: QuickLookView) in
        view.refresh()
      }
    }

    View(EmailPage.self) {
      Events("onHeight", "onLink")

      Prop("html") { (view: EmailPage, html: String) in
        view.show(html)
      }
    }
  }
}
