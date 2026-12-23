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

    // Only since iOS 17.4 can a menu be opened by the app.
    Constant("hasMenus") { () -> Bool in
      if #available(iOS 17.4, *) { return true }
      return false
    }

    // Answers with the place of the entry that was touched, or with nothing.
    AsyncFunction("openMenu") {
      (tag: Int, title: String, entries: [MenuEntry], promise: Promise) in
      guard #available(iOS 17.4, *),
        let view = self.appContext?.findView(withTag: tag, ofType: UIView.self)
      else { return promise.resolve(nil) }
      MenuButton.open(entries, title: title, over: view) { promise.resolve($0) }
    }.runOnQueue(.main)

    // Answers true when the person goes ahead.
    AsyncFunction("ask") { (text: QuestionText, tint: UIColor?, promise: Promise) in
      guard let controller = self.appContext?.utilities?.currentViewController() else {
        return promise.resolve(false)
      }
      MainActor.assumeIsolated {
        Question.ask(text, tint: tint, over: controller) { promise.resolve($0) }
      }
    }.runOnQueue(.main)

    AsyncFunction("takeQuestionBack") {
      MainActor.assumeIsolated { Question.takeBack() }
    }.runOnQueue(.main)

    View(ContextMenu.self) {
      Events("onChoose")

      Prop("entries") { (view: ContextMenu, entries: [MenuEntry]) in
        view.entries = entries
      }

      Prop("surface") { (view: ContextMenu, color: UIColor?) in
        view.surface = color
      }

      Prop("radius") { (view: ContextMenu, radius: Double) in
        view.radius = radius
      }
    }

    View(EdgeEffect.self) {
      Prop("edge") { (view: EdgeEffect, edge: String) in
        view.edge = edge == "bottom" ? .bottom : .top
      }

      Prop("soft") { (view: EdgeEffect, isSoft: Bool) in
        view.isSoft = isSoft
      }

      Prop("own") { (view: EdgeEffect, isOwn: Bool) in
        view.isOwn = isOwn
      }

      // Another number says that the screen draws another list now.
      Prop("list") { (_: EdgeEffect, _: Int) in }

      OnViewDidUpdateProps { (view: EdgeEffect) in
        view.attach()
      }
    }

    View(Segments.self) {
      Events("onChoose")

      Prop("labels") { (view: Segments, labels: [String]) in
        view.labels = labels
      }

      Prop("selected") { (view: Segments, selected: Int) in
        view.selected = selected
      }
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
