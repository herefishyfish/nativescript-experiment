#if canImport(UIKit)
import Foundation
import ObjectiveC
import UIKit
import NsExperimentIosRuntime

private var listPickerStateKey: UInt8 = 0
private var datePickerStateKey: UInt8 = 0
private var timePickerStateKey: UInt8 = 0

/// Zero-opcode iOS picker widget plugin shipped by `@ns-experiment/compat`.
/// Registers `"standard/ListPicker"`, `"standard/DatePicker"`, and `"standard/TimePicker"`
/// strictly through `NsIosWireRegistry` matching Android/TS prop and event names 1:1.
public final class NsIosPickerWidgetPlugin: NSObject, NsIosWidgetPlugin {
    public static let widgetListPicker = "standard/ListPicker"
    public static let widgetDatePicker = "standard/DatePicker"
    public static let widgetTimePicker = "standard/TimePicker"

    private static let defaultMinDateMs: Double = -2208988800000 // 1900-01-01T00:00:00Z
    private static let defaultMaxDateMs: Double = 4133894400000  // 2100-12-31T00:00:00Z

    public var pluginName: String { "standard-pickers" }

    public override init() {
        super.init()
    }

    public func register(into registry: NsIosWireRegistry) {
        registerListPicker(registry)
        registerDatePicker(registry)
        registerTimePicker(registry)
    }

    // MARK: - standard/ListPicker (UIPickerView)

    private final class ListPickerController: NSObject, UIPickerViewDataSource, UIPickerViewDelegate {
        var items: [String] = []
        var selectedIndex: Int = 0
        var textColor: UIColor?
        var wrapSelectorWheel: Bool = true
        var suppressEvents: Bool = false
        var destroyed: Bool = false
        var emitSelection: ((Int) -> Void)?

        func numberOfComponents(in pickerView: UIPickerView) -> Int { 1 }

        func pickerView(_ pickerView: UIPickerView, numberOfRowsInComponent component: Int) -> Int {
            items.count
        }

        func pickerView(_ pickerView: UIPickerView, attributedTitleForRow row: Int, forComponent component: Int) -> NSAttributedString? {
            guard row >= 0 && row < items.count else { return nil }
            let attrs: [NSAttributedString.Key: Any] = textColor.map { [.foregroundColor: $0] } ?? [:]
            return NSAttributedString(string: items[row], attributes: attrs)
        }

        func pickerView(_ pickerView: UIPickerView, didSelectRow row: Int, inComponent component: Int) {
            guard !suppressEvents, !destroyed else { return }
            selectedIndex = row
            emitSelection?(row)
        }
    }

    private func registerListPicker(_ registry: NsIosWireRegistry) {
        registry.registerWidget(Self.widgetListPicker) { builder in
            builder.create { nodeId, _ in
                let picker = UIPickerView()
                let ctrl = ListPickerController()
                ctrl.emitSelection = { [weak picker] row in
                    guard picker != nil else { return }
                    builder.emitValueEvent(nodeId: nodeId, eventName: "selectedIndexChange", value: String(row))
                }
                picker.dataSource = ctrl
                picker.delegate = ctrl
                objc_setAssociatedObject(picker, &listPickerStateKey, ctrl, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
                return picker
            }

            builder.onStrProp("itemsJson") { view, json in
                guard let picker = view as? UIPickerView,
                      let ctrl = objc_getAssociatedObject(view, &listPickerStateKey) as? ListPickerController else { return }
                let items = Self.parseItemsJson(json)
                ctrl.suppressEvents = true
                defer { ctrl.suppressEvents = false }
                ctrl.items = items
                picker.reloadAllComponents()
                if items.isEmpty {
                    ctrl.selectedIndex = 0
                } else {
                    let clamped = min(max(0, ctrl.selectedIndex), items.count - 1)
                    ctrl.selectedIndex = clamped
                    picker.selectRow(clamped, inComponent: 0, animated: false)
                }
            }

            builder.onI32Prop("selectedIndex") { view, rawIndex in
                guard let picker = view as? UIPickerView,
                      let ctrl = objc_getAssociatedObject(view, &listPickerStateKey) as? ListPickerController else { return }
                let target = max(0, Int(rawIndex))
                ctrl.selectedIndex = target
                guard !ctrl.items.isEmpty else { return }
                let clamped = min(target, ctrl.items.count - 1)
                ctrl.selectedIndex = clamped
                ctrl.suppressEvents = true
                defer { ctrl.suppressEvents = false }
                picker.selectRow(clamped, inComponent: 0, animated: false)
            }

            builder.onColorProp("color") { view, argb in
                guard let picker = view as? UIPickerView,
                      let ctrl = objc_getAssociatedObject(view, &listPickerStateKey) as? ListPickerController else { return }
                ctrl.textColor = NsIosColor.fromArgb(argb)
                picker.reloadAllComponents()
            }

            builder.onI32Prop("wrapSelectorWheel") { view, raw in
                guard let ctrl = objc_getAssociatedObject(view, &listPickerStateKey) as? ListPickerController else { return }
                ctrl.wrapSelectorWheel = raw != 0
            }

            builder.onI32Prop("enabled") { view, raw in
                view.isUserInteractionEnabled = raw != 0
                view.alpha = raw != 0 ? 1.0 : 0.45
            }

            builder.onDestroy { view in
                if let ctrl = objc_getAssociatedObject(view, &listPickerStateKey) as? ListPickerController {
                    ctrl.destroyed = true
                    ctrl.suppressEvents = true
                    ctrl.emitSelection = nil
                }
                if let picker = view as? UIPickerView {
                    picker.dataSource = nil
                    picker.delegate = nil
                }
                objc_setAssociatedObject(view, &listPickerStateKey, nil, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
            }
        }
    }

    private static func parseItemsJson(_ json: String) -> [String] {
        guard let data = json.data(using: .utf8),
              let arr = try? JSONSerialization.jsonObject(with: data) as? [Any] else {
            return []
        }
        return arr.map { elem in
            if elem is NSNull { return "" }
            return String(describing: elem)
        }
    }

    // MARK: - standard/DatePicker (UIDatePicker .date)

    private final class DatePickerController: NSObject {
        var year: Int
        var month1To12: Int
        var day: Int
        var suppressEvents = false
        var destroyed = false
        var emitDate: ((String) -> Void)?

        init(year: Int, month1To12: Int, day: Int) {
            self.year = year
            self.month1To12 = month1To12
            self.day = day
        }

        @objc func handleValueChanged(_ sender: UIDatePicker) {
            guard !suppressEvents, !destroyed else { return }
            let comps = Calendar.current.dateComponents([.year, .month, .day], from: sender.date)
            let y = comps.year ?? year
            let m = comps.month ?? month1To12
            let d = comps.day ?? day
            year = y
            month1To12 = m
            day = d
            emitDate?("\(y)-\(m)-\(d)")
        }
    }

    private func registerDatePicker(_ registry: NsIosWireRegistry) {
        registry.registerWidget(Self.widgetDatePicker) { builder in
            builder.create { nodeId, _ in
                let picker = UIDatePicker()
                picker.datePickerMode = .date
                if #available(iOS 13.4, *) {
                    picker.preferredDatePickerStyle = .wheels
                }
                let nowComps = Calendar.current.dateComponents([.year, .month, .day], from: Date())
                let ctrl = DatePickerController(
                    year: nowComps.year ?? 2026,
                    month1To12: nowComps.month ?? 1,
                    day: nowComps.day ?? 1
                )
                ctrl.emitDate = { [weak picker] value in
                    guard picker != nil else { return }
                    builder.emitValueEvent(nodeId: nodeId, eventName: "dateChange", value: value)
                }
                picker.addTarget(ctrl, action: #selector(DatePickerController.handleValueChanged(_:)), for: .valueChanged)
                objc_setAssociatedObject(picker, &datePickerStateKey, ctrl, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
                return picker
            }

            builder.onI32Prop("year") { view, year in
                guard let picker = view as? UIDatePicker,
                      let ctrl = objc_getAssociatedObject(view, &datePickerStateKey) as? DatePickerController else { return }
                ctrl.year = Int(year)
                Self.applyDateState(picker: picker, ctrl: ctrl)
            }

            builder.onI32Prop("month") { view, month1To12 in
                guard let picker = view as? UIDatePicker,
                      let ctrl = objc_getAssociatedObject(view, &datePickerStateKey) as? DatePickerController else { return }
                ctrl.month1To12 = min(12, max(1, Int(month1To12)))
                Self.applyDateState(picker: picker, ctrl: ctrl)
            }

            builder.onI32Prop("day") { view, day in
                guard let picker = view as? UIDatePicker,
                      let ctrl = objc_getAssociatedObject(view, &datePickerStateKey) as? DatePickerController else { return }
                ctrl.day = min(31, max(1, Int(day)))
                Self.applyDateState(picker: picker, ctrl: ctrl)
            }

            builder.onStrProp("minDateMs") { view, raw in
                guard let picker = view as? UIDatePicker,
                      let ctrl = objc_getAssociatedObject(view, &datePickerStateKey) as? DatePickerController else { return }
                let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
                let ms: Double
                if trimmed.isEmpty {
                    ms = Self.defaultMinDateMs
                } else if let parsed = Double(trimmed), parsed.isFinite {
                    ms = parsed
                } else {
                    return
                }
                let date = Date(timeIntervalSince1970: ms / 1000.0)
                ctrl.suppressEvents = true
                defer { ctrl.suppressEvents = false }
                if let curMax = picker.maximumDate, date > curMax {
                    picker.maximumDate = date
                }
                picker.minimumDate = date
            }

            builder.onStrProp("maxDateMs") { view, raw in
                guard let picker = view as? UIDatePicker,
                      let ctrl = objc_getAssociatedObject(view, &datePickerStateKey) as? DatePickerController else { return }
                let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
                let ms: Double
                if trimmed.isEmpty {
                    ms = Self.defaultMaxDateMs
                } else if let parsed = Double(trimmed), parsed.isFinite {
                    ms = parsed
                } else {
                    return
                }
                let date = Date(timeIntervalSince1970: ms / 1000.0)
                ctrl.suppressEvents = true
                defer { ctrl.suppressEvents = false }
                if let curMin = picker.minimumDate, date < curMin {
                    picker.minimumDate = date
                }
                picker.maximumDate = date
            }

            builder.onI32Prop("enabled") { view, raw in
                (view as? UIControl)?.isEnabled = raw != 0
                view.alpha = raw != 0 ? 1.0 : 0.45
            }

            builder.onDestroy { view in
                if let ctrl = objc_getAssociatedObject(view, &datePickerStateKey) as? DatePickerController {
                    ctrl.destroyed = true
                    ctrl.suppressEvents = true
                    ctrl.emitDate = nil
                    (view as? UIDatePicker)?.removeTarget(ctrl, action: nil, for: .allEvents)
                }
                objc_setAssociatedObject(view, &datePickerStateKey, nil, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
            }
        }
    }

    private static func applyDateState(picker: UIDatePicker, ctrl: DatePickerController) {
        let cal = Calendar(identifier: .gregorian)
        let firstComps = DateComponents(year: ctrl.year, month: ctrl.month1To12, day: 1)
        let maxDay: Int
        if let firstDate = cal.date(from: firstComps), let range = cal.range(of: .day, in: .month, for: firstDate) {
            maxDay = range.count
        } else {
            maxDay = 28
        }
        let clampedDay = min(max(1, ctrl.day), maxDay)
        ctrl.day = clampedDay
        if let targetDate = cal.date(from: DateComponents(year: ctrl.year, month: ctrl.month1To12, day: clampedDay)) {
            ctrl.suppressEvents = true
            defer { ctrl.suppressEvents = false }
            picker.setDate(targetDate, animated: false)
        }
    }

    // MARK: - standard/TimePicker (UIDatePicker .time)

    private final class TimePickerController: NSObject {
        var hour: Int
        var minute: Int
        var minHour: Int = 0
        var minMinute: Int = 0
        var maxHour: Int = 23
        var maxMinute: Int = 59
        var minuteInterval: Int = 1
        var suppressEvents = false
        var destroyed = false
        var emitTime: ((String) -> Void)?

        init(hour: Int, minute: Int) {
            self.hour = hour
            self.minute = minute
        }

        func normalize(hour rawH: Int, minute rawM: Int) -> (Int, Int) {
            var h = min(23, max(0, rawH))
            var m = min(59, max(0, rawM))
            let interval = max(1, minuteInterval)
            if interval > 1 {
                let maxSnap = (59 / interval) * interval
                m = min(maxSnap, max(0, ((m + interval / 2) / interval) * interval))
            }
            let minTotal = min(23, max(0, minHour)) * 60 + min(59, max(0, minMinute))
            let maxTotal = min(23, max(0, maxHour)) * 60 + min(59, max(0, maxMinute))
            if minTotal <= maxTotal {
                let total = min(maxTotal, max(minTotal, h * 60 + m))
                h = total / 60
                m = total % 60
            }
            return (h, m)
        }

        @objc func handleValueChanged(_ sender: UIDatePicker) {
            guard !suppressEvents, !destroyed else { return }
            let comps = Calendar.current.dateComponents([.hour, .minute], from: sender.date)
            let rawH = comps.hour ?? hour
            let rawM = comps.minute ?? minute
            let (nh, nm) = normalize(hour: rawH, minute: rawM)
            hour = nh
            minute = nm
            if nh != rawH || nm != rawM {
                NsIosPickerWidgetPlugin.applyTimeState(picker: sender, ctrl: self)
            }
            emitTime?("\(nh):\(nm)")
        }
    }

    private func registerTimePicker(_ registry: NsIosWireRegistry) {
        registry.registerWidget(Self.widgetTimePicker) { builder in
            builder.create { nodeId, _ in
                let picker = UIDatePicker()
                picker.datePickerMode = .time
                if #available(iOS 13.4, *) {
                    picker.preferredDatePickerStyle = .wheels
                }
                let nowComps = Calendar.current.dateComponents([.hour, .minute], from: Date())
                let ctrl = TimePickerController(hour: nowComps.hour ?? 0, minute: nowComps.minute ?? 0)
                ctrl.emitTime = { [weak picker] value in
                    guard picker != nil else { return }
                    builder.emitValueEvent(nodeId: nodeId, eventName: "timeChange", value: value)
                }
                picker.addTarget(ctrl, action: #selector(TimePickerController.handleValueChanged(_:)), for: .valueChanged)
                objc_setAssociatedObject(picker, &timePickerStateKey, ctrl, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
                return picker
            }

            builder.onI32Prop("hour") { view, raw in
                guard let picker = view as? UIDatePicker,
                      let ctrl = objc_getAssociatedObject(view, &timePickerStateKey) as? TimePickerController else { return }
                ctrl.hour = min(23, max(0, Int(raw)))
                Self.applyTimeState(picker: picker, ctrl: ctrl)
            }

            builder.onI32Prop("minute") { view, raw in
                guard let picker = view as? UIDatePicker,
                      let ctrl = objc_getAssociatedObject(view, &timePickerStateKey) as? TimePickerController else { return }
                ctrl.minute = min(59, max(0, Int(raw)))
                Self.applyTimeState(picker: picker, ctrl: ctrl)
            }

            builder.onI32Prop("minHour") { view, raw in
                guard let picker = view as? UIDatePicker,
                      let ctrl = objc_getAssociatedObject(view, &timePickerStateKey) as? TimePickerController else { return }
                ctrl.minHour = min(23, max(0, Int(raw)))
                Self.applyTimeState(picker: picker, ctrl: ctrl)
            }

            builder.onI32Prop("minMinute") { view, raw in
                guard let picker = view as? UIDatePicker,
                      let ctrl = objc_getAssociatedObject(view, &timePickerStateKey) as? TimePickerController else { return }
                ctrl.minMinute = min(59, max(0, Int(raw)))
                Self.applyTimeState(picker: picker, ctrl: ctrl)
            }

            builder.onI32Prop("maxHour") { view, raw in
                guard let picker = view as? UIDatePicker,
                      let ctrl = objc_getAssociatedObject(view, &timePickerStateKey) as? TimePickerController else { return }
                ctrl.maxHour = min(23, max(0, Int(raw)))
                Self.applyTimeState(picker: picker, ctrl: ctrl)
            }

            builder.onI32Prop("maxMinute") { view, raw in
                guard let picker = view as? UIDatePicker,
                      let ctrl = objc_getAssociatedObject(view, &timePickerStateKey) as? TimePickerController else { return }
                ctrl.maxMinute = min(59, max(0, Int(raw)))
                Self.applyTimeState(picker: picker, ctrl: ctrl)
            }

            builder.onI32Prop("minuteInterval") { view, raw in
                guard let picker = view as? UIDatePicker,
                      let ctrl = objc_getAssociatedObject(view, &timePickerStateKey) as? TimePickerController else { return }
                let clamped = min(30, max(1, Int(raw)))
                ctrl.minuteInterval = clamped
                // UIDatePicker requires minuteInterval to evenly divide 60
                picker.minuteInterval = (60 % clamped == 0) ? clamped : 1
                Self.applyTimeState(picker: picker, ctrl: ctrl)
            }

            builder.onI32Prop("is24HourView") { view, raw in
                guard let picker = view as? UIDatePicker else { return }
                picker.locale = Locale(identifier: raw != 0 ? "en_GB" : "en_US")
            }

            builder.onI32Prop("enabled") { view, raw in
                (view as? UIControl)?.isEnabled = raw != 0
                view.alpha = raw != 0 ? 1.0 : 0.45
            }

            builder.onDestroy { view in
                if let ctrl = objc_getAssociatedObject(view, &timePickerStateKey) as? TimePickerController {
                    ctrl.destroyed = true
                    ctrl.suppressEvents = true
                    ctrl.emitTime = nil
                    (view as? UIDatePicker)?.removeTarget(ctrl, action: nil, for: .allEvents)
                }
                objc_setAssociatedObject(view, &timePickerStateKey, nil, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
            }
        }
    }

    private static func applyTimeState(picker: UIDatePicker, ctrl: TimePickerController) {
        let (nh, nm) = ctrl.normalize(hour: ctrl.hour, minute: ctrl.minute)
        ctrl.hour = nh
        ctrl.minute = nm
        var comps = Calendar.current.dateComponents([.year, .month, .day], from: picker.date)
        comps.hour = nh
        comps.minute = nm
        comps.second = 0
        if let nextDate = Calendar.current.date(from: comps) {
            ctrl.suppressEvents = true
            defer { ctrl.suppressEvents = false }
            picker.setDate(nextDate, animated: false)
        }
    }
}
#endif
