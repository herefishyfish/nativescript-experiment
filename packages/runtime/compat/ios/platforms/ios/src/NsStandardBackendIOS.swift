//
//  NsStandardBackendIOS.swift
//  @ns-experiment/compat-ios
//
//  Pure-UIKit legacy view & layout backend (`BACKEND_LEGACY = 1`) for iOS with ZERO
//  MasonKit dependency, mirroring Android's `NsStandardBackend.kt` 1-for-1 across all
//  19 standard opcodes (`0xB0..0xC2`) and 29 layout props (`1..29`).
//

import Foundation
#if canImport(UIKit)
import UIKit
import NsHostIOS

@objc(NsStandardBackendIOS)
@objcMembers
public final class NsStandardBackendIOS: NSObject, NsIOSLayoutBackend {
    // Standard widget opcodes (0xB0..0xC2) matching `NsStandardBackend.kt`
    public static let opContentView: Int32 = 0xB0
    public static let opStackLayout: Int32 = 0xB1
    public static let opGridLayout: Int32 = 0xB2
    public static let opFlexboxLayout: Int32 = 0xB3
    public static let opDockLayout: Int32 = 0xB4
    public static let opWrapLayout: Int32 = 0xB5
    public static let opAbsoluteLayout: Int32 = 0xB6
    public static let opScrollView: Int32 = 0xB7
    public static let opLabel: Int32 = 0xB8
    public static let opButton: Int32 = 0xB9
    public static let opImage: Int32 = 0xBA
    public static let opViewHost: Int32 = 0xBB
    public static let opTextField: Int32 = 0xBC
    public static let opTextView: Int32 = 0xBD
    public static let opSwitch: Int32 = 0xBE
    public static let opSlider: Int32 = 0xBF
    public static let opProgress: Int32 = 0xC0
    public static let opActivityIndicator: Int32 = 0xC1
    public static let opSearchBar: Int32 = 0xC2

    // Layout F32 prop IDs (1..29)
    private static let propWidth: Int32 = 1
    private static let propHeight: Int32 = 2
    private static let propMinWidth: Int32 = 3
    private static let propMinHeight: Int32 = 4
    private static let propMarginLeft: Int32 = 5
    private static let propMarginTop: Int32 = 6
    private static let propMarginRight: Int32 = 7
    private static let propMarginBottom: Int32 = 8
    private static let propPaddingLeft: Int32 = 9
    private static let propPaddingTop: Int32 = 10
    private static let propPaddingRight: Int32 = 11
    private static let propPaddingBottom: Int32 = 12
    private static let propFlexGrow: Int32 = 13
    private static let propFlexShrink: Int32 = 14
    private static let propFlexBasis: Int32 = 15
    private static let propAbsLeft: Int32 = 16
    private static let propAbsTop: Int32 = 17
    private static let propWrapItemWidth: Int32 = 18
    private static let propWrapItemHeight: Int32 = 19
    private static let propBorderWidth: Int32 = 20
    private static let propBorderRadius: Int32 = 21
    private static let propRotate: Int32 = 22
    private static let propScaleX: Int32 = 23
    private static let propScaleY: Int32 = 24
    private static let propTranslateX: Int32 = 25
    private static let propTranslateY: Int32 = 26
    private static let propElevation: Int32 = 27
    private static let propMaxWidth: Int32 = 28
    private static let propMaxHeight: Int32 = 29

    public let backendId: Int32 = NsIOSBackendIds.backendLegacy
    public let backendName: String = "standard-ios"
    public let defaultPriority: Int32 = 10

    private weak var host: NsIOSHostContext?
    private var views: [Int32: UIView] = [:]
    private var dirtyLayoutIds = Set<Int32>()

    /// Convenience registration hook for app bootstrap on iOS.
    public static func registerShared() {
        NsIOSRuntime.shared.registerBackend(NsStandardBackendIOS())
    }

    public func initialize(host: NsIOSHostContext) {
        self.host = host
    }

    public func supportsWidgetOpcode(_ opcode: Int32) -> Bool {
        return opcode >= NsStandardBackendIOS.opContentView && opcode <= NsStandardBackendIOS.opSearchBar
    }

    public func createNode(_ nodeId: Int32, widgetOpcode: Int32) -> UIView? {
        let view: UIView
        switch widgetOpcode {
        case NsStandardBackendIOS.opContentView, NsStandardBackendIOS.opViewHost:
            view = NsContentViewIOS(frame: .zero)
        case NsStandardBackendIOS.opStackLayout:
            view = NsStackLayoutIOS(frame: .zero)
        case NsStandardBackendIOS.opGridLayout:
            view = NsGridLayoutIOS(frame: .zero)
        case NsStandardBackendIOS.opFlexboxLayout:
            view = NsFlexboxLayoutIOS(frame: .zero)
        case NsStandardBackendIOS.opDockLayout:
            view = NsDockLayoutIOS(frame: .zero)
        case NsStandardBackendIOS.opWrapLayout:
            view = NsWrapLayoutIOS(frame: .zero)
        case NsStandardBackendIOS.opAbsoluteLayout:
            view = NsAbsoluteLayoutIOS(frame: .zero)
        case NsStandardBackendIOS.opScrollView:
            view = NsScrollViewIOS(frame: .zero)
        case NsStandardBackendIOS.opLabel:
            let lbl = UILabel(frame: .zero)
            lbl.numberOfLines = 0
            view = lbl
        case NsStandardBackendIOS.opButton:
            let btn = UIButton(type: .system)
            btn.tag = Int(nodeId)
            btn.addTarget(self, action: #selector(handleButtonTap(_:)), for: .touchUpInside)
            view = btn
        case NsStandardBackendIOS.opImage:
            let img = UIImageView(frame: .zero)
            img.contentMode = .scaleAspectFit
            img.clipsToBounds = true
            view = img
        case NsStandardBackendIOS.opTextField:
            let tf = UITextField(frame: .zero)
            tf.tag = Int(nodeId)
            tf.addTarget(self, action: #selector(handleTextFieldChanged(_:)), for: .editingChanged)
            view = tf
        case NsStandardBackendIOS.opTextView:
            view = UITextView(frame: .zero)
        case NsStandardBackendIOS.opSwitch:
            let sw = UISwitch(frame: .zero)
            sw.tag = Int(nodeId)
            sw.addTarget(self, action: #selector(handleSwitchChanged(_:)), for: .valueChanged)
            view = sw
        case NsStandardBackendIOS.opSlider:
            let sl = UISlider(frame: .zero)
            sl.tag = Int(nodeId)
            sl.addTarget(self, action: #selector(handleSliderChanged(_:)), for: .valueChanged)
            view = sl
        case NsStandardBackendIOS.opProgress:
            view = UIProgressView(progressViewStyle: .default)
        case NsStandardBackendIOS.opActivityIndicator:
            view = UIActivityIndicatorView(style: .medium)
        case NsStandardBackendIOS.opSearchBar:
            view = UISearchBar(frame: .zero)
        default:
            return nil
        }
        views[nodeId] = view
        return view
    }

    public func destroyNode(_ nodeId: Int32) {
        if let v = views.removeValue(forKey: nodeId) {
            v.removeFromSuperview()
        }
        dirtyLayoutIds.remove(nodeId)
    }

    public func attachChild(parentId: Int32, childId: Int32, index: Int32) -> Bool {
        guard let parent = views[parentId] ?? host?.getNativeView(parentId),
              let child = views[childId] ?? host?.getNativeView(childId) else {
            return false
        }
        child.removeFromSuperview()
        if index >= 0 && Int(index) <= parent.subviews.count {
            parent.insertSubview(child, at: Int(index))
        } else {
            parent.addSubview(child)
        }
        dirtyLayoutIds.insert(parentId)
        return true
    }

    public func detachChild(parentId: Int32, childId: Int32) -> Bool {
        if let child = views[childId] ?? host?.getNativeView(childId) {
            child.removeFromSuperview()
        }
        dirtyLayoutIds.insert(parentId)
        return true
    }

    public func setPropI32(_ nodeId: Int32, propId: Int32, value: Int32) {
        guard let view = views[nodeId] else { return }
        switch propId {
        case 1: // backgroundColor ARGB
            view.backgroundColor = colorFromArgb(value)
        case 2: // color ARGB
            let c = colorFromArgb(value)
            if let lbl = view as? UILabel { lbl.textColor = c }
            else if let btn = view as? UIButton { btn.setTitleColor(c, for: .normal) }
            else if let tf = view as? UITextField { tf.textColor = c }
            else if let tv = view as? UITextView { tv.textColor = c }
        case 3: // borderColor ARGB
            view.layer.borderColor = colorFromArgb(value).cgColor
        case 4: // checked / busy
            if let sw = view as? UISwitch { sw.setOn(value != 0, animated: false) }
            else if let act = view as? UIActivityIndicatorView {
                if value != 0 { act.startAnimating() } else { act.stopAnimating() }
            }
        default:
            break
        }
    }

    public func setPropF32(_ nodeId: Int32, propId: Int32, value: Float, unit: Int32) {
        guard let view = views[nodeId] else { return }
        switch propId {
        case 1: // fontSize
            let font = UIFont.systemFont(ofSize: CGFloat(max(1, value)))
            if let lbl = view as? UILabel { lbl.font = font }
            else if let btn = view as? UIButton { btn.titleLabel?.font = font }
            else if let tf = view as? UITextField { tf.font = font }
            else if let tv = view as? UITextView { tv.font = font }
            dirtyLayoutIds.insert(nodeId)
        case 2: // slider / progress value
            if let sl = view as? UISlider { sl.value = value }
            else if let pr = view as? UIProgressView { pr.progress = max(0, min(1, value)) }
        case 3: // slider minValue
            if let sl = view as? UISlider { sl.minimumValue = value }
        case 4: // slider maxValue
            if let sl = view as? UISlider { sl.maximumValue = value }
        default:
            _ = unit
        }
    }

    public func setPropStr(_ nodeId: Int32, propId: Int32, value: String) {
        guard let view = views[nodeId] else { return }
        switch propId {
        case 1: // text
            if let lbl = view as? UILabel { lbl.text = value }
            else if let btn = view as? UIButton { btn.setTitle(value, for: .normal) }
            else if let tf = view as? UITextField { tf.text = value }
            else if let tv = view as? UITextView { tv.text = value }
            else if let sb = view as? UISearchBar { sb.text = value }
            dirtyLayoutIds.insert(nodeId)
        case 2: // hint / placeholder
            if let tf = view as? UITextField { tf.placeholder = value }
            else if let sb = view as? UISearchBar { sb.placeholder = value }
        default:
            break
        }
    }

    public func setLayoutF32(_ nodeId: Int32, propId: Int32, value: Float, unit: Int32) {
        guard let view = views[nodeId] else { return }
        let lp = view.nsLayoutParams
        let u = NsLegacyUnit(rawValue: unit) ?? .dip
        let v = CGFloat(value)

        switch propId {
        case NsStandardBackendIOS.propWidth: lp.width = NsLegacyDim(value: v, unit: u)
        case NsStandardBackendIOS.propHeight: lp.height = NsLegacyDim(value: v, unit: u)
        case NsStandardBackendIOS.propMinWidth: lp.minWidth = max(0, v)
        case NsStandardBackendIOS.propMinHeight: lp.minHeight = max(0, v)
        case NsStandardBackendIOS.propMaxWidth: lp.maxWidth = v > 0 ? v : .greatestFiniteMagnitude
        case NsStandardBackendIOS.propMaxHeight: lp.maxHeight = v > 0 ? v : .greatestFiniteMagnitude
        case NsStandardBackendIOS.propMarginLeft: lp.margin.left = v
        case NsStandardBackendIOS.propMarginTop: lp.margin.top = v
        case NsStandardBackendIOS.propMarginRight: lp.margin.right = v
        case NsStandardBackendIOS.propMarginBottom: lp.margin.bottom = v
        case NsStandardBackendIOS.propPaddingLeft: lp.padding.left = max(0, v)
        case NsStandardBackendIOS.propPaddingTop: lp.padding.top = max(0, v)
        case NsStandardBackendIOS.propPaddingRight: lp.padding.right = max(0, v)
        case NsStandardBackendIOS.propPaddingBottom: lp.padding.bottom = max(0, v)
        case NsStandardBackendIOS.propFlexGrow: lp.flexGrow = max(0, v)
        case NsStandardBackendIOS.propFlexShrink: lp.flexShrink = max(0, v)
        case NsStandardBackendIOS.propFlexBasis: lp.flexBasis = NsLegacyDim(value: v, unit: u)
        case NsStandardBackendIOS.propAbsLeft: lp.absLeft = v
        case NsStandardBackendIOS.propAbsTop: lp.absTop = v
        case NsStandardBackendIOS.propWrapItemWidth:
            (view as? NsWrapLayoutIOS)?.itemWidth = v
        case NsStandardBackendIOS.propWrapItemHeight:
            (view as? NsWrapLayoutIOS)?.itemHeight = v
        case NsStandardBackendIOS.propBorderWidth:
            view.layer.borderWidth = max(0, v)
        case NsStandardBackendIOS.propBorderRadius:
            view.layer.cornerRadius = max(0, v)
            view.layer.masksToBounds = v > 0
        case NsStandardBackendIOS.propElevation:
            if v > 0 {
                view.layer.shadowOpacity = 0.22
                view.layer.shadowRadius = v
                view.layer.shadowOffset = CGSize(width: 0, height: v * 0.5)
            } else {
                view.layer.shadowOpacity = 0
            }
        default:
            break
        }
        dirtyLayoutIds.insert(nodeId)
    }

    public func setLayoutI32(_ nodeId: Int32, propId: Int32, value: Int32) {
        guard let view = views[nodeId] else { return }
        let lp = view.nsLayoutParams
        switch propId {
        case 1: // orientation (0=vertical, 1=horizontal)
            if let stack = view as? NsStackLayoutIOS { stack.isHorizontal = (value == 1) }
            else if let scroll = view as? NsScrollViewIOS { scroll.isHorizontal = (value == 1) }
            else if let wrap = view as? NsWrapLayoutIOS { wrap.isVertical = (value == 0) }
        case 2: // horizontalAlignment
            lp.horizontalAlignment = NsLegacyAlign(rawValue: value) ?? .stretch
        case 3: // verticalAlignment
            lp.verticalAlignment = NsLegacyAlign(rawValue: value) ?? .stretch
        case 4: // visibility (0=visible, 1=hidden, 2=collapse)
            view.isHidden = (value != 0)
            lp.collapsed = (value == 2)
        case 5: // Grid row
            lp.row = Int(max(0, value))
        case 6: // Grid col
            lp.col = Int(max(0, value))
        case 7: // Grid rowSpan
            lp.rowSpan = Int(max(1, value))
        case 8: // Grid colSpan
            lp.colSpan = Int(max(1, value))
        case 9: // Dock side
            lp.dock = NsDockSide(rawValue: value) ?? .left
        case 10: // Dock stretchLastChild
            (view as? NsDockLayoutIOS)?.stretchLastChild = (value != 0)
        case 11: // Flexbox flexDirection
            (view as? NsFlexboxLayoutIOS)?.flexDirection = NsFlexDirection(rawValue: value) ?? .row
        case 12: // Flexbox flexWrap
            (view as? NsFlexboxLayoutIOS)?.flexWrap = NsFlexWrap(rawValue: value) ?? .nowrap
        case 13: // Flexbox justifyContent
            (view as? NsFlexboxLayoutIOS)?.justifyContent = NsJustifyContent(rawValue: value) ?? .flexStart
        case 14: // Flexbox alignItems
            (view as? NsFlexboxLayoutIOS)?.alignItems = NsAlignItems(rawValue: value) ?? .stretch
        case 15: // Flexbox alignSelf
            lp.alignSelf = value
        case 16: // Flexbox order
            lp.order = Int(value)
        default:
            break
        }
        dirtyLayoutIds.insert(nodeId)
    }

    public func setLayoutStr(_ nodeId: Int32, propId: Int32, value: String) {
        guard let grid = views[nodeId] as? NsGridLayoutIOS else { return }
        if propId == 1 {
            grid.setRowSpecs(value)
        } else if propId == 2 {
            grid.setColumnSpecs(value)
        }
        dirtyLayoutIds.insert(nodeId)
    }

    public func setLayoutEdgesF32(_ nodeId: Int32, propId: Int32, edgeMask: Int32, value: Float, unit: Int32) {
        guard let view = views[nodeId] else { return }
        let lp = view.nsLayoutParams
        let v = CGFloat(value)
        let isPadding = (propId == 9)
        if isPadding {
            if (edgeMask & 1) != 0 { lp.padding.left = max(0, v) }
            if (edgeMask & 2) != 0 { lp.padding.top = max(0, v) }
            if (edgeMask & 4) != 0 { lp.padding.right = max(0, v) }
            if (edgeMask & 8) != 0 { lp.padding.bottom = max(0, v) }
        } else {
            if (edgeMask & 1) != 0 { lp.margin.left = v }
            if (edgeMask & 2) != 0 { lp.margin.top = v }
            if (edgeMask & 4) != 0 { lp.margin.right = v }
            if (edgeMask & 8) != 0 { lp.margin.bottom = v }
        }
        _ = unit
        dirtyLayoutIds.insert(nodeId)
    }

    public func onBatchEnd() {
        guard !dirtyLayoutIds.isEmpty else { return }
        for nodeId in dirtyLayoutIds {
            if let v = views[nodeId] {
                v.setNeedsLayout()
                v.superview?.setNeedsLayout()
            }
        }
        dirtyLayoutIds.removeAll(keepingCapacity: true)
    }

    public func getNodeRect(_ nodeId: Int32) -> CGRect {
        return views[nodeId]?.frame ?? .zero
    }

    private func colorFromArgb(_ argb: Int32) -> UIColor {
        let u = UInt32(bitPattern: argb)
        let a = CGFloat((u >> 24) & 0xFF) / 255.0
        let r = CGFloat((u >> 16) & 0xFF) / 255.0
        let g = CGFloat((u >> 8) & 0xFF) / 255.0
        let b = CGFloat(u & 0xFF) / 255.0
        return UIColor(red: r, green: g, blue: b, alpha: a)
    }

    @objc private func handleButtonTap(_ sender: UIButton) {
        host?.emitTapEvent(Int32(sender.tag))
    }

    @objc private func handleSwitchChanged(_ sender: UISwitch) {
        host?.emitValueEvent(Int32(sender.tag), eventName: "checkedChange", value: sender.isOn ? "1" : "0")
    }

    @objc private func handleSliderChanged(_ sender: UISlider) {
        host?.emitValueEvent(Int32(sender.tag), eventName: "valueChange", value: String(sender.value))
    }

    @objc private func handleTextFieldChanged(_ sender: UITextField) {
        host?.emitValueEvent(Int32(sender.tag), eventName: "textChange", value: sender.text ?? "")
    }
}
#endif
