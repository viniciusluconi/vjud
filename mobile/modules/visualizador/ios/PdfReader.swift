import ExpoModulesCore
import PDFKit

/// Shows a PDF of the phone: one page under the other, with the iPhone's own zoom, selection and search.
final class PdfReader: ExpoView {
  let onLoad = EventDispatcher()
  let onFail = EventDispatcher()
  let onPage = EventDispatcher()

  var surface: UIColor? {
    didSet { pdf.backgroundColor = surface ?? .clear }
  }

  private let pdf = PDFView()
  private var file: URL?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    pdf.displayMode = .singlePageContinuous
    pdf.pageBreakMargins = UIEdgeInsets(top: 12, left: 12, bottom: 12, right: 12)
    pdf.isFindInteractionEnabled = true
    addSubview(pdf)
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(pageChanged),
      name: .PDFViewPageChanged,
      object: pdf
    )
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    guard pdf.frame != bounds else { return }
    pdf.frame = bounds
    fitWidth()
  }

  func open(_ file: URL?) {
    guard file != self.file else { return }
    self.file = file
    pdf.document = nil
    guard let file else { return }
    // The files of a whole case have hundreds of pages, and the screen must not wait for them.
    DispatchQueue.global(qos: .userInitiated).async {
      let document = PDFDocument(url: file)
      DispatchQueue.main.async {
        self.show(document, of: file)
      }
    }
  }

  private func show(_ document: PDFDocument?, of file: URL) {
    guard file == self.file else { return }
    guard let document, document.isLocked || document.pageCount > 0 else {
      onFail(["reason": "damaged"])
      return
    }
    guard !document.isLocked else {
      onFail(["reason": "locked"])
      return
    }
    pdf.document = document
    fitWidth()
    onLoad(["pages": document.pageCount])
  }

  /// A page opens as wide as the screen, and never gets smaller than that.
  private func fitWidth() {
    guard pdf.document != nil else { return }
    let scale = pdf.scaleFactorForSizeToFit
    guard scale > 0 else { return }
    // In this order the smallest is never over the largest, whatever they were before.
    pdf.minScaleFactor = min(pdf.minScaleFactor, scale)
    pdf.maxScaleFactor = scale * 8
    pdf.minScaleFactor = scale
    pdf.scaleFactor = scale
  }

  /// Pages are counted from 1. PDFKit stops the app when asked for one that does not exist.
  func go(to page: Int) {
    guard let document = pdf.document, page >= 1, page <= document.pageCount,
      let target = document.page(at: page - 1)
    else { return }
    pdf.go(to: target)
  }

  func find() {
    pdf.findInteraction.presentFindNavigator(showingReplace: false)
  }

  @objc private func pageChanged() {
    guard let document = pdf.document, let page = pdf.currentPage, page.document === document
    else { return }
    onPage(["page": document.index(for: page) + 1])
  }
}
