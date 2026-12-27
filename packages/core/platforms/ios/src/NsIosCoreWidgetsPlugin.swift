#if canImport(UIKit)
import Foundation
import ObjectiveC
import UIKit
import WebKit
import NsExperimentIosRuntime

private var textViewStateKey: UInt8 = 0
private var webViewStateKey: UInt8 = 0
private var listPickerStateKey: UInt8 = 0
private var datePickerStateKey: UInt8 = 0
private var bottomSheetStateKey: UInt8 = 0
private var progressStateKey: UInt8 = 0

/// Zero-opcode iOS universal core widget plugin registering:
/// `"ns/ActivityIndicator"`, `"ns/Progress"`, `"ns/TextView"`, `"ns/WebView"`,
/// `"ns/ListPicker"`, `"ns/DatePicker"`, and `"ns/BottomSheet"` (`UISheetPresentationController`).
@objc(NsIosCoreWidgetsPlugin)
public final class NsIosCoreWidgetsPlugin: NSObject, NsIosWidgetPlugin {
  public static let widgetActivityIndicator = "ns/ActivityIndicator"
  public static let widgetProgress = "ns/Progress"
  public static let widgetTextView = "ns/TextView"
  public static let widgetWebView = "ns/WebView"
  public static let widgetListPicker = "ns/ListPicker"
  public static let widgetDatePicker = "ns/DatePicker"
  public static let widgetBottomSheet = "ns/BottomSheet"

  public var pluginName: String { "core-universal-widgets-ios" }

  public override init() {
    super.init()
  }

  public func register(into registry: NsIosWireRegistry) {
    registerActivityIndicator(into: registry)
    registerProgress(into: registry)
    registerTextView(into: registry)
    registerWebView(into: registry)
    registerListPicker(into: registry)
    registerDatePicker(into: registry)
    registerBottomSheet(into: registry)
  }

  // MARK: - ns/ActivityIndicator

  private func registerActivityIndicator(into registry: NsIosWireRegistry) {
    registry.registerWidget(Self.widgetActivityIndicator) { builder in
      builder.create { _, _ in
        let spinner = UIActivityIndicatorView(style: .medium)
        spinner.hidesWhenStopped = true
        return spinner
      }

      builder.onBoolProp("busy") { view, busy in
        guard let spinner = view as? UIActivityIndicatorView else { return }
        if busy {
          spinner.startAnimating()
        } else {
          spinner.stopAnimating()
        }
      }

      builder.onColorProp("color") { view, argb in
        (view as? UIActivityIndicatorView)?.color = NsIosColor.fromArgb(argb)
      }
    }
  }

  // MARK: - ns/Progress

  private final class ProgressState {
    var value: Float = 0
    var maxValue: Float = 100

    func apply(to bar: UIProgressView) {
      let maxV = max(0.0001, maxValue)
      bar.progress = max(0, min(1, value / maxV))
    }
  }

  private func registerProgress(into registry: NsIosWireRegistry) {
    registry.registerWidget(Self.widgetProgress) { builder in
      builder.create { _, _ in
        let bar = UIProgressView(progressViewStyle: .default)
        objc_setAssociatedObject(bar, &progressStateKey, ProgressState(), .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
        return bar
      }

      builder.onF32Prop("value") { view, rawVal in
        guard let bar = view as? UIProgressView,
              let state = objc_getAssociatedObject(bar, &progressStateKey) as? ProgressState else { return }
        state.value = rawVal.isFinite ? rawVal : 0
        state.apply(to: bar)
      }

      builder.onF32Prop("maxValue") { view, rawMax in
        guard let bar = view as? UIProgressView,
              let state = objc_getAssociatedObject(bar, &progressStateKey) as? ProgressState else { return }
        state.maxValue = (rawMax.isFinite && rawMax > 0) ? rawMax : 100
        state.apply(to: bar)
      }

      builder.onColorProp("color") { view, argb in
        (view as? UIProgressView)?.progressTintColor = NsIosColor.fromArgb(argb)
      }

      builder.onColorProp("backgroundColor") { view, argb in
        (view as? UIProgressView)?.trackTintColor = NsIosColor.fromArgb(argb)
      }

      builder.onDestroy { view in
        objc_setAssociatedObject(view, &progressStateKey, nil, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
      }
    }
  }

  // MARK: - ns/TextView

  private final class TextViewDelegateBridge: NSObject, UITextViewDelegate {
    var emitValue: ((String, String) -> Void)?
    var maxLength: Int = 0
    var minLines: Int = 1
    var maxLines: Int = 0
    var suppressEvents = false
    weak var placeholderLabel: UILabel?

    func syncPlaceholder(for tv: UITextView) {
      placeholderLabel?.isHidden = !(tv.text ?? "").isEmpty
    }

    func textViewDidChange(_ textView: UITextView) {
      syncPlaceholder(for: textView)
      if !suppressEvents {
        emitValue?("textChange", textView.text ?? "")
      }
    }

    func textView(_ textView: UITextView, shouldChangeTextIn range: NSRange, replacementText text: String) -> Bool {
      guard maxLength > 0 else { return true }
      let current = textView.text ?? ""
      guard let swiftRange = Range(range, in: current) else { return true }
      let next = current.replacingCharacters(in: swiftRange, with: text)
      return next.count <= maxLength
    }
  }

  private func registerTextView(into registry: NsIosWireRegistry) {
    registry.registerWidget(Self.widgetTextView) { builder in
      builder.create { nodeId, _ in
        let tv = UITextView()
        tv.font = UIFont.systemFont(ofSize: 15)
        tv.textContainerInset = UIEdgeInsets(top: 8, left: 8, bottom: 8, right: 8)
        let ph = UILabel()
        ph.font = tv.font
        ph.textColor = UIColor.placeholderText
        ph.numberOfLines = 0
        ph.translatesAutoresizingMaskIntoConstraints = false
        tv.addSubview(ph)
        NSLayoutConstraint.activate([
          ph.topAnchor.constraint(equalTo: tv.topAnchor, constant: 8),
          ph.leadingAnchor.constraint(equalTo: tv.leadingAnchor, constant: 13),
          ph.trailingAnchor.constraint(equalTo: tv.trailingAnchor, constant: -13),
        ])
        let bridge = TextViewDelegateBridge()
        bridge.placeholderLabel = ph
        bridge.emitValue = { eventName, value in
          builder.emitValueEvent(nodeId: nodeId, eventName: eventName, value: value)
        }
        tv.delegate = bridge
        objc_setAssociatedObject(tv, &textViewStateKey, bridge, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
        return tv
      }

      builder.onStrProp("text") { view, value in
        guard let tv = view as? UITextView,
              let bridge = objc_getAssociatedObject(tv, &textViewStateKey) as? TextViewDelegateBridge else { return }
        if tv.text != value {
          bridge.suppressEvents = true
          tv.text = value
          bridge.suppressEvents = false
        }
        bridge.syncPlaceholder(for: tv)
      }

      builder.onStrProp("hint") { view, value in
        guard let bridge = objc_getAssociatedObject(view, &textViewStateKey) as? TextViewDelegateBridge else { return }
        bridge.placeholderLabel?.text = value
      }

      builder.onColorProp("textColor") { view, argb in
        (view as? UITextView)?.textColor = NsIosColor.fromArgb(argb)
      }

      builder.onColorProp("hintColor") { view, argb in
        guard let bridge = objc_getAssociatedObject(view, &textViewStateKey) as? TextViewDelegateBridge else { return }
        bridge.placeholderLabel?.textColor = NsIosColor.fromArgb(argb)
      }

      builder.onF32Prop("fontSize") { view, pt in
        guard let tv = view as? UITextView, pt.isFinite, pt > 0 else { return }
        let font = UIFont.systemFont(ofSize: CGFloat(pt))
        tv.font = font
        (objc_getAssociatedObject(view, &textViewStateKey) as? TextViewDelegateBridge)?.placeholderLabel?.font = font
      }

      builder.onI32Prop("minLines") { view, lines in
        (objc_getAssociatedObject(view, &textViewStateKey) as? TextViewDelegateBridge)?.minLines = max(1, Int(lines))
      }

      builder.onI32Prop("maxLines") { view, lines in
        let bridge = objc_getAssociatedObject(view, &textViewStateKey) as? TextViewDelegateBridge
        bridge?.maxLines = max(0, Int(lines))
        (view as? UITextView)?.textContainer.maximumNumberOfLines = max(0, Int(lines))
      }

      builder.onBoolProp("editable") { view, editable in
        (view as? UITextView)?.isEditable = editable
      }

      builder.onColorProp("backgroundColor") { view, argb in
        view.backgroundColor = NsIosColor.fromArgb(argb)
      }

      builder.onF32Prop("cornerRadius") { view, radiusPt in
        let r = (radiusPt.isFinite && radiusPt > 0) ? CGFloat(radiusPt) : 0
        view.layer.cornerRadius = r
        view.layer.masksToBounds = r > 0
      }

      builder.onI32Prop("maxLength") { view, maxLen in
        (objc_getAssociatedObject(view, &textViewStateKey) as? TextViewDelegateBridge)?.maxLength = max(0, Int(maxLen))
      }

      builder.onBoolProp("focus") { view, shouldFocus in
        guard let tv = view as? UITextView else { return }
        if shouldFocus { tv.becomeFirstResponder() } else { tv.resignFirstResponder() }
      }

      builder.onDestroy { view in
        if let tv = view as? UITextView { tv.delegate = nil }
        (objc_getAssociatedObject(view, &textViewStateKey) as? TextViewDelegateBridge)?.emitValue = nil
        objc_setAssociatedObject(view, &textViewStateKey, nil, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
      }
    }
  }

  // MARK: - ns/WebView (WKWebView)

  private final class WebViewNavDelegate: NSObject, WKNavigationDelegate {
    var emitValue: ((String, String) -> Void)?
    var lastBackSeq: Int32 = 0
    var lastForwardSeq: Int32 = 0
    var lastReloadSeq: Int32 = 0

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
      emitValue?("loadStarted", webView.url?.absoluteString ?? "")
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
      emitValue?("loadFinished", webView.url?.absoluteString ?? "")
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
      emitValue?("loadFinished", error.localizedDescription)
    }
  }

  private func registerWebView(into registry: NsIosWireRegistry) {
    registry.registerWidget(Self.widgetWebView) { builder in
      builder.create { nodeId, _ in
        let config = WKWebViewConfiguration()
        let wv = WKWebView(frame: .zero, configuration: config)
        let delegate = WebViewNavDelegate()
        delegate.emitValue = { eventName, value in
          builder.emitValueEvent(nodeId: nodeId, eventName: eventName, value: value)
        }
        wv.navigationDelegate = delegate
        objc_setAssociatedObject(wv, &webViewStateKey, delegate, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
        return wv
      }

      builder.onStrProp("src") { view, raw in
        guard let wv = view as? WKWebView, let url = URL(string: raw) else { return }
        wv.load(URLRequest(url: url))
      }

      builder.onStrProp("html") { view, html in
        (view as? WKWebView)?.loadHTMLString(html, baseURL: nil)
      }

      builder.onBoolProp("javascriptEnabled") { view, enabled in
        guard let wv = view as? WKWebView else { return }
        wv.configuration.defaultWebpagePreferences.allowsContentJavaScript = enabled
      }

      builder.onI32Prop("goBack") { view, seq in
        guard let wv = view as? WKWebView,
              let d = objc_getAssociatedObject(wv, &webViewStateKey) as? WebViewNavDelegate,
              seq != d.lastBackSeq else { return }
        d.lastBackSeq = seq
        if wv.canGoBack { wv.goBack() }
      }

      builder.onI32Prop("goForward") { view, seq in
        guard let wv = view as? WKWebView,
              let d = objc_getAssociatedObject(wv, &webViewStateKey) as? WebViewNavDelegate,
              seq != d.lastForwardSeq else { return }
        d.lastForwardSeq = seq
        if wv.canGoForward { wv.goForward() }
      }

      builder.onI32Prop("reload") { view, seq in
        guard let wv = view as? WKWebView,
              let d = objc_getAssociatedObject(wv, &webViewStateKey) as? WebViewNavDelegate,
              seq != d.lastReloadSeq else { return }
        d.lastReloadSeq = seq
        wv.reload()
      }

      builder.onDestroy { view in
        if let wv = view as? WKWebView {
          wv.stopLoading()
          wv.navigationDelegate = nil
        }
        (objc_getAssociatedObject(view, &webViewStateKey) as? WebViewNavDelegate)?.emitValue = nil
        objc_setAssociatedObject(view, &webViewStateKey, nil, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
      }
    }
  }

  // MARK: - ns/ListPicker

  private final class ListPickerBridge: NSObject, UIPickerViewDataSource, UIPickerViewDelegate {
    var items: [String] = []
    var tintColor: UIColor?
    var emitValue: ((String, String) -> Void)?

    func numberOfComponents(in pickerView: UIPickerView) -> Int { 1 }
    func pickerView(_ pickerView: UIPickerView, numberOfRowsInComponent component: Int) -> Int { items.count }

    func pickerView(_ pickerView: UIPickerView, attributedTitleForRow row: Int, forComponent component: Int) -> NSAttributedString? {
      let text = items[row]
      let attrs: [NSAttributedString.Key: Any] = tintColor.map { [.foregroundColor: $0] } ?? [:]
      return NSAttributedString(string: text, attributes: attrs)
    }

    func pickerView(_ pickerView: UIPickerView, didSelectRow row: Int, inComponent component: Int) {
      emitValue?("selectedIndexChange", String(row))
    }
  }

  private func registerListPicker(into registry: NsIosWireRegistry) {
    registry.registerWidget(Self.widgetListPicker) { builder in
      builder.create { nodeId, _ in
        let picker = UIPickerView()
        let bridge = ListPickerBridge()
        bridge.emitValue = { eventName, value in
          builder.emitValueEvent(nodeId: nodeId, eventName: eventName, value: value)
        }
        picker.dataSource = bridge
        picker.delegate = bridge
        objc_setAssociatedObject(picker, &listPickerStateKey, bridge, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
        return picker
      }

      builder.onStrProp("itemsJson") { view, json in
        guard let picker = view as? UIPickerView,
              let bridge = objc_getAssociatedObject(picker, &listPickerStateKey) as? ListPickerBridge else { return }
        if let data = json.data(using: .utf8),
           let arr = try? JSONSerialization.jsonObject(with: data) as? [Any] {
          bridge.items = arr.map { String(describing: $0) }
        } else {
          bridge.items = []
        }
        picker.reloadAllComponents()
      }

      builder.onI32Prop("selectedIndex") { view, rawIndex in
        guard let picker = view as? UIPickerView,
              let bridge = objc_getAssociatedObject(picker, &listPickerStateKey) as? ListPickerBridge,
              !bridge.items.isEmpty else { return }
        let idx = max(0, min(bridge.items.count - 1, Int(rawIndex)))
        picker.selectRow(idx, inComponent: 0, animated: false)
      }

      builder.onColorProp("color") { view, argb in
        guard let picker = view as? UIPickerView,
              let bridge = objc_getAssociatedObject(picker, &listPickerStateKey) as? ListPickerBridge else { return }
        bridge.tintColor = NsIosColor.fromArgb(argb)
        picker.reloadAllComponents()
      }

      builder.onBoolProp("wrapSelectorWheel") { _, _ in
        // UIPickerView handles cyclic scrolling only via virtual rows; kept for wire parity.
      }

      builder.onBoolProp("enabled") { view, enabled in
        view.isUserInteractionEnabled = enabled
        view.alpha = enabled ? 1.0 : 0.5
      }

      builder.onDestroy { view in
        if let picker = view as? UIPickerView {
          picker.dataSource = nil
          picker.delegate = nil
        }
        objc_setAssociatedObject(view, &listPickerStateKey, nil, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
      }
    }
  }

  // MARK: - ns/DatePicker

  private final class DatePickerBridge: NSObject {
    var year: Int = 2026
    var month: Int = 1
    var day: Int = 1
    var emitValue: ((String, String) -> Void)?

    func applyDate(to picker: UIDatePicker) {
      var comps = DateComponents()
      comps.year = year
      comps.month = max(1, min(12, month))
      comps.day = max(1, min(31, day))
      if let date = Calendar.current.date(from: comps) {
        picker.setDate(date, animated: false)
      }
    }

    @objc func handleChange(_ picker: UIDatePicker) {
      let comps = Calendar.current.dateComponents([.year, .month, .day], from: picker.date)
      year = comps.year ?? year
      month = comps.month ?? month
      day = comps.day ?? day
      let payload = String(format: "%04d-%02d-%02d", year, month, day)
      emitValue?("dateChange", payload)
    }
  }

  private func registerDatePicker(into registry: NsIosWireRegistry) {
    registry.registerWidget(Self.widgetDatePicker) { builder in
      builder.create { nodeId, _ in
        let picker = UIDatePicker()
        picker.datePickerMode = .date
        picker.preferredDatePickerStyle = .wheels
        let bridge = DatePickerBridge()
        bridge.emitValue = { eventName, value in
          builder.emitValueEvent(nodeId: nodeId, eventName: eventName, value: value)
        }
        picker.addTarget(bridge, action: #selector(DatePickerBridge.handleChange(_:)), for: .valueChanged)
        objc_setAssociatedObject(picker, &datePickerStateKey, bridge, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
        return picker
      }

      builder.onI32Prop("year") { view, y in
        guard let picker = view as? UIDatePicker,
              let bridge = objc_getAssociatedObject(picker, &datePickerStateKey) as? DatePickerBridge else { return }
        bridge.year = Int(y)
        bridge.applyDate(to: picker)
      }

      builder.onI32Prop("month") { view, m in
        guard let picker = view as? UIDatePicker,
              let bridge = objc_getAssociatedObject(picker, &datePickerStateKey) as? DatePickerBridge else { return }
        bridge.month = Int(m)
        bridge.applyDate(to: picker)
      }

      builder.onI32Prop("day") { view, d in
        guard let picker = view as? UIDatePicker,
              let bridge = objc_getAssociatedObject(picker, &datePickerStateKey) as? DatePickerBridge else { return }
        bridge.day = Int(d)
        bridge.applyDate(to: picker)
      }

      builder.onStrProp("minDateMs") { view, raw in
        guard let picker = view as? UIDatePicker, let ms = Double(raw) else { return }
        picker.minimumDate = Date(timeIntervalSince1970: ms / 1000.0)
      }

      builder.onStrProp("maxDateMs") { view, raw in
        guard let picker = view as? UIDatePicker, let ms = Double(raw) else { return }
        picker.maximumDate = Date(timeIntervalSince1970: ms / 1000.0)
      }

      builder.onBoolProp("enabled") { view, enabled in
        (view as? UIDatePicker)?.isEnabled = enabled
      }

      builder.onDestroy { view in
        if let picker = view as? UIDatePicker,
           let bridge = objc_getAssociatedObject(picker, &datePickerStateKey) as? DatePickerBridge {
          picker.removeTarget(bridge, action: nil, for: .valueChanged)
        }
        objc_setAssociatedObject(view, &datePickerStateKey, nil, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
      }
    }
  }

  // MARK: - ns/BottomSheet (UISheetPresentationController iOS 15+)

  private final class BottomSheetState: NSObject, UIAdaptivePresentationControllerDelegate {
    var titleText: String = ""
    var subtitleText: String = ""
    var actionsJson: String = "[]"
    var cancelText: String = "Cancel"
    var bgColor: UIColor = .systemBackground
    var textColor: UIColor = .label
    var cancelable = true
    var isOpen = false
    weak var presentedController: UIViewController?
    var emitValue: ((String, String) -> Void)?

    func syncOpenState(_ shouldOpen: Bool) {
      guard shouldOpen != isOpen else { return }
      isOpen = shouldOpen
      if shouldOpen {
        present()
      } else {
        dismiss(emitClose: false)
      }
    }

    private func topPresenter() -> UIViewController? {
      var cur = NsIosRuntime.shared.hostViewController
      while let next = cur?.presentedViewController {
        cur = next
      }
      return cur
    }

    private func present() {
      guard let presenter = topPresenter() else { return }
      let sheetVC = UIViewController()
      sheetVC.view.backgroundColor = bgColor
      sheetVC.isModalInPresentation = !cancelable
      sheetVC.modalPresentationStyle = .pageSheet

      if let sheet = sheetVC.sheetPresentationController {
        sheet.detents = [.medium(), .large()]
        sheet.prefersGrabberVisible = true
        sheet.prefersScrollingExpandsWhenScrolledToEdge = true
      }
      sheetVC.presentationController?.delegate = self

      let stack = UIStackView()
      stack.axis = .vertical
      stack.spacing = 12
      stack.translatesAutoresizingMaskIntoConstraints = false
      sheetVC.view.addSubview(stack)
      NSLayoutConstraint.activate([
        stack.topAnchor.constraint(equalTo: sheetVC.view.safeAreaLayoutGuide.topAnchor, constant: 20),
        stack.leadingAnchor.constraint(equalTo: sheetVC.view.leadingAnchor, constant: 20),
        stack.trailingAnchor.constraint(equalTo: sheetVC.view.trailingAnchor, constant: -20),
      ])

      if !titleText.isEmpty {
        let lbl = UILabel()
        lbl.text = titleText
        lbl.textColor = textColor
        lbl.font = UIFont.systemFont(ofSize: 18, weight: .semibold)
        stack.addArrangedSubview(lbl)
      }
      if !subtitleText.isEmpty {
        let lbl = UILabel()
        lbl.text = subtitleText
        lbl.textColor = textColor.withAlphaComponent(0.75)
        lbl.font = UIFont.systemFont(ofSize: 14)
        lbl.numberOfLines = 0
        stack.addArrangedSubview(lbl)
      }

      if let data = actionsJson.data(using: .utf8),
         let arr = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]] {
        for (idx, obj) in arr.enumerated() {
          let id = (obj["id"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "action-\(idx)"
          let label = (obj["title"] as? String) ?? id
          let btn = UIButton(type: .system)
          btn.setTitle(label, for: .normal)
          btn.setTitleColor(textColor, for: .normal)
          btn.contentHorizontalAlignment = .leading
          btn.addAction(UIAction { [weak self] _ in
            self?.isOpen = false
            self?.presentedController = nil
            sheetVC.dismiss(animated: true) {
              self?.emitValue?("actionTap", id)
            }
          }, for: .touchUpInside)
          stack.addArrangedSubview(btn)
        }
      }

      if cancelable {
        let cancelBtn = UIButton(type: .system)
        cancelBtn.setTitle(cancelText.isEmpty ? "Cancel" : cancelText, for: .normal)
        cancelBtn.addAction(UIAction { [weak self] _ in
          self?.dismiss(emitClose: true)
        }, for: .touchUpInside)
        stack.addArrangedSubview(cancelBtn)
      }

      presentedController = sheetVC
      presenter.present(sheetVC, animated: true)
    }

    func dismiss(emitClose: Bool) {
      let vc = presentedController
      presentedController = nil
      isOpen = false
      vc?.dismiss(animated: true) { [weak self] in
        if emitClose { self?.emitValue?("dismiss", "cancel") }
      }
    }

    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
      presentedController = nil
      isOpen = false
      emitValue?("dismiss", "swipe")
    }
  }

  private func registerBottomSheet(into registry: NsIosWireRegistry) {
    registry.registerWidget(Self.widgetBottomSheet) { builder in
      builder.create { nodeId, _ in
        let host = UIView(frame: .zero)
        host.isHidden = true
        let state = BottomSheetState()
        state.emitValue = { eventName, value in
          builder.emitValueEvent(nodeId: nodeId, eventName: eventName, value: value)
        }
        objc_setAssociatedObject(host, &bottomSheetStateKey, state, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
        return host
      }

      builder.onBoolProp("open") { view, open in
        (objc_getAssociatedObject(view, &bottomSheetStateKey) as? BottomSheetState)?.syncOpenState(open)
      }

      builder.onStrProp("title") { view, value in
        (objc_getAssociatedObject(view, &bottomSheetStateKey) as? BottomSheetState)?.titleText = value
      }

      builder.onStrProp("subtitle") { view, value in
        (objc_getAssociatedObject(view, &bottomSheetStateKey) as? BottomSheetState)?.subtitleText = value
      }

      builder.onStrProp("actionsJson") { view, json in
        (objc_getAssociatedObject(view, &bottomSheetStateKey) as? BottomSheetState)?.actionsJson = json
      }

      builder.onStrProp("cancelText") { view, value in
        (objc_getAssociatedObject(view, &bottomSheetStateKey) as? BottomSheetState)?.cancelText = value
      }

      builder.onColorProp("backgroundColor") { view, argb in
        (objc_getAssociatedObject(view, &bottomSheetStateKey) as? BottomSheetState)?.bgColor = NsIosColor.fromArgb(argb)
      }

      builder.onColorProp("textColor") { view, argb in
        (objc_getAssociatedObject(view, &bottomSheetStateKey) as? BottomSheetState)?.textColor = NsIosColor.fromArgb(argb)
      }

      builder.onBoolProp("cancelable") { view, cancelable in
        (objc_getAssociatedObject(view, &bottomSheetStateKey) as? BottomSheetState)?.cancelable = cancelable
      }

      builder.onDestroy { view in
        if let state = objc_getAssociatedObject(view, &bottomSheetStateKey) as? BottomSheetState {
          state.emitValue = nil
          state.dismiss(emitClose: false)
        }
        objc_setAssociatedObject(view, &bottomSheetStateKey, nil, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
      }
    }
  }
}
#endif
