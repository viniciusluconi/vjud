import ExpoModulesCore

/// The system's segmented control, for a choice between a few things.
final class Segments: ExpoView {
  let onChoose = EventDispatcher()

  var labels: [String] = [] {
    didSet { if labels != oldValue { fill() } }
  }
  var selected = 0 {
    didSet { select() }
  }

  private let control = UISegmentedControl()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    control.addTarget(self, action: #selector(changed), for: .valueChanged)
    addSubview(control)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    control.frame = bounds
  }

  private func fill() {
    control.removeAllSegments()
    for (index, label) in labels.enumerated() {
      control.insertSegment(withTitle: label, at: index, animated: false)
    }
    select()
  }

  private func select() {
    control.selectedSegmentIndex =
      labels.indices.contains(selected) ? selected : UISegmentedControl.noSegment
  }

  @objc private func changed() {
    onChoose(["index": control.selectedSegmentIndex])
  }
}
