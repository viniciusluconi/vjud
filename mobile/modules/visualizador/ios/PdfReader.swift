import ExpoModulesCore
import PDFKit

/// What floats over the ends of a file, counted from the edges of the screen.
struct Covered: Record {
  @Field var top: Double = 0
  @Field var bottom: Double = 0
}

/// Shows a PDF of the phone: one page under the other, with the iPhone's own zoom, selection and search.
final class PdfReader: ExpoView {
  let onLoad = EventDispatcher()
  let onFail = EventDispatcher()
  let onPage = EventDispatcher()

  var surface: UIColor? {
    didSet { pdf.backgroundColor = surface ?? .clear }
  }

  /// The pages begin after what covers them, and go behind it as they scroll.
  var covered: Covered? {
    didSet { leaveRoom() }
  }

  private let pdf = PDFView()
  private var file: URL?
  /// Around each page.
  private static let margin: CGFloat = 12

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    pdf.displayMode = .singlePageContinuous
    pdf.pageBreakMargins = UIEdgeInsets(
      top: Self.margin,
      left: Self.margin,
      bottom: Self.margin,
      right: Self.margin
    )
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
    leaveRoom()
    goToStart()
    // PDFKit only puts the pages in their place a little later.
    DispatchQueue.main.async { self.goToStart() }
    onLoad(["pages": document.pageCount])
  }

  private func leaveRoom() {
    guard let covered, let list = pdf.firstList else { return }
    // The phone's own bars are already in what was given.
    list.contentInsetAdjustmentBehavior = .never
    list.contentInset.top = CGFloat(covered.top)
    list.contentInset.bottom = CGFloat(covered.bottom)
    list.verticalScrollIndicatorInsets = list.contentInset
  }

  private func goToStart() {
    guard let covered, let list = pdf.firstList else { return }
    list.contentOffset.y = -CGFloat(covered.top)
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
    // It would stop behind what covers it.
    guard let covered, let list = pdf.firstList else { return }
    let top = CGFloat(covered.top)
    let place = pdf.convert(target.bounds(for: pdf.displayBox), from: target)
    let begins = list.contentOffset.y + place.minY - Self.margin
    let last = list.contentSize.height + CGFloat(covered.bottom) - list.bounds.height
    list.contentOffset.y = max(-top, min(begins - top, last))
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

extension UIView {
  /// The first list in it, however deep.
  fileprivate var firstList: UIScrollView? {
    for view in subviews {
      if let list = (view as? UIScrollView) ?? view.firstList { return list }
    }
    return nil
  }
}
