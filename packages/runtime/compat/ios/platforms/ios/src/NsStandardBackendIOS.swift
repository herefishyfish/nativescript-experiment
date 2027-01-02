//
//  NsStandardBackendIOS.swift
//  @ns-experiment/compat-ios
//
//  Pure-UIKit legacy view & layout backend (`BACKEND_LEGACY = 1`) for iOS with ZERO
//  MasonKit dependency, mirroring Android's `NsStandardBackend.kt` 1-for-1 across all
//  19 standard opcodes (`0xB0..0xC2`), layout props (`1..29`, `30..54`), canonical TRBL
//  `EdgeMask` (`TOP=1, RIGHT=2, BOTTOM=4, LEFT=8`), and widget props (`1..45`).
//

import Foundation
#if canImport(UIKit)
import UIKit
import NsHostIOS
#if canImport(NsImageCacheIOS)
import NsImageCacheIOS
#endif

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

    // Canonical TRBL EdgeMask matching `packages/runtime/kernel/src/abi.ts`
    public static let edgeTop: Int32 = 1 << 0
    public static let edgeRight: Int32 = 1 << 1
    public static let edgeBottom: Int32 = 1 << 2
    public static let edgeLeft: Int32 = 1 << 3

    // Layout F32 prop IDs (1..29) matching `NsStandardBackend.kt`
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

    // Layout I32 prop IDs (30..54) matching `NsStandardBackend.kt` & `sab-android.ts`
    private static let propHorizontalAlignment: Int32 = 30
    private static let propVerticalAlignment: Int32 = 31
    private static let propOrientation: Int32 = 32
    private static let propGridRow: Int32 = 33
    private static let propGridCol: Int32 = 34
    private static let propGridRowSpan: Int32 = 35
    private static let propGridColSpan: Int32 = 36
    private static let propDock: Int32 = 37
    private static let propStretchLastChild: Int32 = 38
    private static let propFlexDirection: Int32 = 39
    private static let propFlexWrap: Int32 = 40
    private static let propJustifyContent: Int32 = 41
    private static let propAlignItems: Int32 = 42
    private static let propAlignContent: Int32 = 43
    private static let propAlignSelf: Int32 = 44
    private static let propFlexOrder: Int32 = 45
    private static let propFlexWrapBefore: Int32 = 46
    private static let propBorderColor: Int32 = 47
    private static let propIsEnabled: Int32 = 48
    private static let propClipToOutline: Int32 = 49
    private static let propGridRowColPacked: Int32 = 50
    private static let propBorderColorLeft: Int32 = 51
    private static let propBorderColorTop: Int32 = 52
    private static let propBorderColorRight: Int32 = 53
    private static let propBorderColorBottom: Int32 = 54

    // Canonical Widget prop IDs matching `NsStandardBackend.kt` & `sab-android.ts`
    private static let wpropText: Int32 = 1
    private static let wpropTextColor: Int32 = 2
    private static let wpropFontSize: Int32 = 3
    private static let wpropFontWeight: Int32 = 4
    private static let wpropFontStyle: Int32 = 5
    private static let wpropTextAlignment: Int32 = 6
    private static let wpropTextWrap: Int32 = 7
    private static let wpropMaxLines: Int32 = 8
    private static let wpropGridRowsSpec: Int32 = 9
    private static let wpropGridColsSpec: Int32 = 10
    private static let wpropFontFamily: Int32 = 11
    private static let wpropTapEnabled: Int32 = 12
    private static let wpropScrollOrientation: Int32 = 18
    private static let wpropImageSrc: Int32 = 19
    private static let wpropImageStretch: Int32 = 20
    private static let wpropImageTintColor: Int32 = 21
    private static let wpropScrollBarVisible: Int32 = 22
    private static let wpropHint: Int32 = 28
    private static let wpropSecure: Int32 = 30
    private static let wpropEditable: Int32 = 32
    private static let wpropChecked: Int32 = 35
    private static let wpropSliderValue: Int32 = 37
    private static let wpropSliderMin: Int32 = 38
    private static let wpropSliderMax: Int32 = 39
    private static let wpropBusy: Int32 = 40
    private static let wpropColorTint: Int32 = 45

    private static let maxRemoteImageBytes: Int = 25 * 1024 * 1024

    private struct NodeVisualState {
        var cornerRadius: CGFloat = 0
        var elevation: CGFloat = 0
        var explicitClip: Bool = false
        var borderColorTop: UIColor?
        var borderColorRight: UIColor?
        var borderColorBottom: UIColor?
        var borderColorLeft: UIColor?
    }

    public let backendId: Int32 = NsIOSBackendIds.backendLegacy
    public let backendName: String = "standard-ios"
    public let defaultPriority: Int32 = 10

    private weak var host: NsIOSHostContext?
    private var views: [Int32: UIView] = [:]
    private var dirtyLayoutIds = Set<Int32>()
    private var visualStates: [Int32: NodeVisualState] = [:]
    private var progressMaxByNode: [Int32: Float] = [:]
    private var imageTokenByNode: [Int32: UUID] = [:]
    private var imageHandleByNode: [Int32: NsIOSImageFetchHandle] = [:]

    /// Convenience registration hook for app bootstrap on iOS.
    public static func registerShared() {
        NsIOSRuntime.shared.registerBackend(NsStandardBackendIOS())
    }

    public func initialize(host: NsIOSHostContext) {
        self.host = host
    }

    public func supportsWidgetOpcode(_ opcode: Int32) -> Bool {
        return opcode >= Self.opContentView && opcode <= Self.opSearchBar
    }

    public func createNode(_ nodeId: Int32, widgetOpcode: Int32) -> UIView? {
        let view: UIView
        switch widgetOpcode {
        case Self.opContentView, Self.opViewHost:
            view = NsContentViewIOS(frame: .zero)
        case Self.opStackLayout:
            view = NsStackLayoutIOS(frame: .zero)
        case Self.opGridLayout:
            view = NsGridLayoutIOS(frame: .zero)
        case Self.opFlexboxLayout:
            view = NsFlexboxLayoutIOS(frame: .zero)
        case Self.opDockLayout:
            view = NsDockLayoutIOS(frame: .zero)
        case Self.opWrapLayout:
            view = NsWrapLayoutIOS(frame: .zero)
        case Self.opAbsoluteLayout:
            view = NsAbsoluteLayoutIOS(frame: .zero)
        case Self.opScrollView:
            view = NsScrollViewIOS(frame: .zero)
        case Self.opLabel:
            let lbl = UILabel(frame: .zero)
            lbl.numberOfLines = 0
            view = lbl
        case Self.opButton:
            let btn = UIButton(type: .system)
            btn.tag = Int(nodeId)
            btn.addTarget(self, action: #selector(handleButtonTap(_:)), for: .touchUpInside)
            view = btn
        case Self.opImage:
            let img = UIImageView(frame: .zero)
            img.contentMode = .scaleAspectFit
            img.clipsToBounds = true
            view = img
        case Self.opTextField:
            let tf = UITextField(frame: .zero)
            tf.tag = Int(nodeId)
            tf.addTarget(self, action: #selector(handleTextFieldChanged(_:)), for: .editingChanged)
            view = tf
        case Self.opTextView:
            view = UITextView(frame: .zero)
        case Self.opSwitch:
            let sw = UISwitch(frame: .zero)
            sw.tag = Int(nodeId)
            sw.addTarget(self, action: #selector(handleSwitchChanged(_:)), for: .valueChanged)
            view = sw
        case Self.opSlider:
            let sl = UISlider(frame: .zero)
            sl.tag = Int(nodeId)
            sl.minimumValue = 0
            sl.maximumValue = 100
            sl.addTarget(self, action: #selector(handleSliderChanged(_:)), for: .valueChanged)
            view = sl
        case Self.opProgress:
            view = UIProgressView(progressViewStyle: .default)
        case Self.opActivityIndicator:
            view = UIActivityIndicatorView(style: .medium)
        case Self.opSearchBar:
            view = UISearchBar(frame: .zero)
        default:
            return nil
        }
        views[nodeId] = view
        return view
    }

    public func destroyNode(_ nodeId: Int32) {
        imageHandleByNode.removeValue(forKey: nodeId)?.cancel()
        imageTokenByNode.removeValue(forKey: nodeId)
        visualStates.removeValue(forKey: nodeId)
        progressMaxByNode.removeValue(forKey: nodeId)
        if let v = views.removeValue(forKey: nodeId) {
            #if canImport(NsImageCacheIOS)
            if let iv = v as? UIImageView {
                NsImageCacheIOS.shared.cancelLoad(for: iv)
            }
            #endif
            if let sv = v.superview as? NsScrollViewIOS, sv.contentView === v {
                sv.contentView = nil
            }
            v.removeFromSuperview()
        }
        dirtyLayoutIds.remove(nodeId)
    }

    public func attachChild(parentId: Int32, childId: Int32, index: Int32) -> Bool {
        guard let parent = views[parentId] ?? host?.getNativeView(parentId),
              let child = views[childId] ?? host?.getNativeView(childId),
              parent !== child else {
            return false
        }
        child.removeFromSuperview()
        if let scroll = parent as? NsScrollViewIOS {
            scroll.contentView?.removeFromSuperview()
            scroll.contentView = child
            scroll.addSubview(child)
        } else if index >= 0 && Int(index) <= parent.subviews.count {
            parent.insertSubview(child, at: Int(index))
        } else {
            parent.addSubview(child)
        }
        dirtyLayoutIds.insert(parentId)
        return true
    }

    public func detachChild(parentId: Int32, childId: Int32) -> Bool {
        guard let parent = views[parentId] ?? host?.getNativeView(parentId),
              let child = views[childId] ?? host?.getNativeView(childId) else {
            return false
        }
        guard child.superview === parent else {
            return false
        }
        if let scroll = parent as? NsScrollViewIOS, scroll.contentView === child {
            scroll.contentView = nil
        }
        child.removeFromSuperview()
        dirtyLayoutIds.insert(parentId)
        return true
    }

    public func dispatchWidgetProp(_ nodeId: Int32, opcode: Int32, propId: Int32, arg0: Int32, arg1: Int32) {
        _ = opcode
        switch propId {
        case Self.wpropFontSize, Self.wpropSliderValue, Self.wpropSliderMin, Self.wpropSliderMax:
            let fVal = Float(bitPattern: UInt32(bitPattern: arg0))
            setPropF32(nodeId, propId: propId, value: fVal, unit: arg1)
        case Self.propBorderColor:
            guard let view = views[nodeId] else { return }
            applyBorderColor(nodeId: nodeId, view: view, colorArgb: arg0, edgeMask: arg1)
        case Self.propGridRowColPacked:
            guard let view = views[nodeId] else { return }
            let lp = view.nsLayoutParams
            let packedPos = UInt32(bitPattern: arg0)
            let packedSpan = UInt32(bitPattern: arg1)
            lp.row = Int(packedPos & 0xFFFF)
            lp.col = Int((packedPos >> 16) & 0xFFFF)
            let rowSpan = Int(packedSpan & 0xFFFF)
            let colSpan = Int((packedSpan >> 16) & 0xFFFF)
            lp.rowSpan = rowSpan > 0 ? rowSpan : 1
            lp.colSpan = colSpan > 0 ? colSpan : 1
            dirtyLayoutIds.insert(nodeId)
        default:
            setPropI32(nodeId, propId: propId, value: arg0)
        }
    }

    public func setPropI32(_ nodeId: Int32, propId: Int32, value: Int32) {
        guard let view = views[nodeId] else { return }
        switch propId {
        case Self.wpropTextColor:
            let c = colorFromArgb(value)
            if let lbl = view as? UILabel { lbl.textColor = c }
            else if let btn = view as? UIButton { btn.setTitleColor(c, for: .normal) }
            else if let tf = view as? UITextField { tf.textColor = c }
            else if let tv = view as? UITextView { tv.textColor = c }
        case Self.wpropFontWeight:
            let bold = (value == 1 || value >= 600)
            applyFontWeight(to: view, bold: bold)
            dirtyLayoutIds.insert(nodeId)
        case Self.wpropFontStyle:
            applyFontItalic(to: view, italic: value == 1)
            dirtyLayoutIds.insert(nodeId)
        case Self.wpropTextAlignment:
            let align: NSTextAlignment
            switch value {
            case 1: align = .center
            case 2: align = .right
            default: align = .left
            }
            if let lbl = view as? UILabel { lbl.textAlignment = align }
            else if let tf = view as? UITextField { tf.textAlignment = align }
            else if let tv = view as? UITextView { tv.textAlignment = align }
        case Self.wpropTextWrap:
            if let lbl = view as? UILabel {
                lbl.numberOfLines = (value != 0) ? 0 : 1
                lbl.lineBreakMode = (value != 0) ? .byWordWrapping : .byTruncatingTail
                dirtyLayoutIds.insert(nodeId)
            }
        case Self.wpropMaxLines:
            if let lbl = view as? UILabel {
                lbl.numberOfLines = value <= 0 ? 0 : Int(value)
                dirtyLayoutIds.insert(nodeId)
            }
        case Self.wpropTapEnabled:
            if value != 0 {
                host?.enableTapEvent(nodeId)
            } else {
                host?.disableTapEvent(nodeId)
            }
        case Self.wpropScrollOrientation:
            (view as? NsScrollViewIOS)?.isHorizontal = (value == 1)
            dirtyLayoutIds.insert(nodeId)
        case Self.wpropImageStretch:
            if let img = view as? UIImageView {
                switch value {
                case 0: img.contentMode = .center
                case 2: img.contentMode = .scaleAspectFill
                case 3: img.contentMode = .scaleToFill
                default: img.contentMode = .scaleAspectFit
                }
            }
        case Self.wpropImageTintColor:
            if let img = view as? UIImageView {
                img.tintColor = (value == 0) ? nil : colorFromArgb(value)
            }
        case Self.wpropScrollBarVisible:
            if let sv = view as? UIScrollView {
                let show = (value != 0)
                sv.showsVerticalScrollIndicator = show
                sv.showsHorizontalScrollIndicator = show
            }
        case Self.wpropSecure:
            (view as? UITextField)?.isSecureTextEntry = (value != 0)
        case Self.wpropEditable:
            let editable = (value != 0)
            if let tf = view as? UITextField { tf.isEnabled = editable }
            else if let tv = view as? UITextView { tv.isEditable = editable }
        case Self.wpropChecked:
            if let sw = view as? UISwitch {
                sw.setOn(value != 0, animated: false)
            }
        case Self.wpropBusy:
            if let act = view as? UIActivityIndicatorView {
                if value != 0 {
                    act.isHidden = false
                    act.startAnimating()
                } else {
                    act.stopAnimating()
                    act.isHidden = true
                }
            }
        case Self.wpropColorTint:
            let c = colorFromArgb(value)
            if let sw = view as? UISwitch { sw.onTintColor = c }
            else if let sl = view as? UISlider { sl.minimumTrackTintColor = c }
            else if let pr = view as? UIProgressView { pr.progressTintColor = c }
            else if let act = view as? UIActivityIndicatorView { act.color = c }
        case Self.propBorderColor:
            applyBorderColor(nodeId: nodeId, view: view, colorArgb: value, edgeMask: 0x0F)
        case Self.propGridRowColPacked:
            let lp = view.nsLayoutParams
            let packedPos = UInt32(bitPattern: value)
            lp.row = Int(packedPos & 0xFFFF)
            lp.col = Int((packedPos >> 16) & 0xFFFF)
            dirtyLayoutIds.insert(nodeId)
        default:
            break
        }
    }

    public func setPropF32(_ nodeId: Int32, propId: Int32, value: Float, unit: Int32) {
        guard let view = views[nodeId], value.isFinite else { return }
        switch propId {
        case Self.wpropFontSize:
            let size = CGFloat(max(1, value))
            let font = UIFont.systemFont(ofSize: size)
            if let lbl = view as? UILabel { lbl.font = font }
            else if let btn = view as? UIButton { btn.titleLabel?.font = font }
            else if let tf = view as? UITextField { tf.font = font }
            else if let tv = view as? UITextView { tv.font = font }
            dirtyLayoutIds.insert(nodeId)
        case Self.wpropSliderValue:
            if let sl = view as? UISlider {
                sl.value = max(sl.minimumValue, min(sl.maximumValue, value))
            } else if let pr = view as? UIProgressView {
                let maxVal = progressMaxByNode[nodeId] ?? 100.0
                let normalized = maxVal > 0 ? (value / maxVal) : value
                pr.progress = max(0, min(1, normalized))
            }
        case Self.wpropSliderMin:
            if let sl = view as? UISlider {
                sl.minimumValue = value
                if sl.value < value { sl.value = value }
            }
        case Self.wpropSliderMax:
            if let sl = view as? UISlider {
                sl.maximumValue = value
                if sl.value > value { sl.value = value }
            } else if view is UIProgressView {
                progressMaxByNode[nodeId] = max(0, value)
            }
        default:
            _ = unit
        }
    }

    public func setPropStr(_ nodeId: Int32, propId: Int32, value: String) {
        guard let view = views[nodeId] else { return }
        switch propId {
        case Self.wpropText:
            if let lbl = view as? UILabel { lbl.text = value }
            else if let btn = view as? UIButton { btn.setTitle(value, for: .normal) }
            else if let tf = view as? UITextField { tf.text = value }
            else if let tv = view as? UITextView { tv.text = value }
            else if let sb = view as? UISearchBar { sb.text = value }
            dirtyLayoutIds.insert(nodeId)
        case Self.wpropGridRowsSpec:
            (view as? NsGridLayoutIOS)?.setRowSpecs(value)
            dirtyLayoutIds.insert(nodeId)
        case Self.wpropGridColsSpec:
            (view as? NsGridLayoutIOS)?.setColumnSpecs(value)
            dirtyLayoutIds.insert(nodeId)
        case Self.wpropFontFamily:
            applyFontFamily(to: view, family: value)
            dirtyLayoutIds.insert(nodeId)
        case Self.wpropImageSrc:
            if let img = view as? UIImageView {
                loadImageSrc(value, nodeId: nodeId, into: img)
            }
        case Self.wpropHint:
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
        let safeVal: CGFloat = value.isFinite ? CGFloat(value) : 0

        switch propId {
        case Self.propWidth: lp.width = NsLegacyDim(value: safeVal, unit: u)
        case Self.propHeight: lp.height = NsLegacyDim(value: safeVal, unit: u)
        case Self.propMinWidth: lp.minWidth = max(0, safeVal)
        case Self.propMinHeight: lp.minHeight = max(0, safeVal)
        case Self.propMaxWidth: lp.maxWidth = safeVal > 0 ? safeVal : .greatestFiniteMagnitude
        case Self.propMaxHeight: lp.maxHeight = safeVal > 0 ? safeVal : .greatestFiniteMagnitude
        case Self.propMarginLeft: lp.margin.left = safeVal
        case Self.propMarginTop: lp.margin.top = safeVal
        case Self.propMarginRight: lp.margin.right = safeVal
        case Self.propMarginBottom: lp.margin.bottom = safeVal
        case Self.propPaddingLeft: lp.padding.left = max(0, safeVal)
        case Self.propPaddingTop: lp.padding.top = max(0, safeVal)
        case Self.propPaddingRight: lp.padding.right = max(0, safeVal)
        case Self.propPaddingBottom: lp.padding.bottom = max(0, safeVal)
        case Self.propFlexGrow: lp.flexGrow = max(0, safeVal)
        case Self.propFlexShrink: lp.flexShrink = max(0, safeVal)
        case Self.propFlexBasis: lp.flexBasis = NsLegacyDim(value: safeVal, unit: u)
        case Self.propAbsLeft: lp.absLeft = safeVal
        case Self.propAbsTop: lp.absTop = safeVal
        case Self.propWrapItemWidth:
            (view as? NsWrapLayoutIOS)?.itemWidth = safeVal
        case Self.propWrapItemHeight:
            (view as? NsWrapLayoutIOS)?.itemHeight = safeVal
        case Self.propBorderWidth:
            view.layer.borderWidth = max(0, safeVal)
        case Self.propBorderRadius:
            var state = visualStates[nodeId] ?? NodeVisualState()
            state.cornerRadius = max(0, safeVal)
            visualStates[nodeId] = state
            syncVisualState(view: view, state: state)
        case Self.propRotate:
            applyHostTransform(view, propId: NsIOSAnimationEngine.transformRotate, value: value.isFinite ? value : 0, unit: 0)
            return
        case Self.propScaleX:
            applyHostTransform(view, propId: NsIOSAnimationEngine.transformScaleX, value: value.isFinite ? value : 1, unit: 0)
            return
        case Self.propScaleY:
            applyHostTransform(view, propId: NsIOSAnimationEngine.transformScaleY, value: value.isFinite ? value : 1, unit: 0)
            return
        case Self.propTranslateX:
            applyHostTransform(view, propId: NsIOSAnimationEngine.transformTranslateX, value: value.isFinite ? value : 0, unit: unit)
            return
        case Self.propTranslateY:
            applyHostTransform(view, propId: NsIOSAnimationEngine.transformTranslateY, value: value.isFinite ? value : 0, unit: unit)
            return
        case Self.propElevation:
            var state = visualStates[nodeId] ?? NodeVisualState()
            state.elevation = max(0, safeVal)
            visualStates[nodeId] = state
            syncVisualState(view: view, state: state)
        default:
            break
        }
        dirtyLayoutIds.insert(nodeId)
    }

    public func setLayoutI32(_ nodeId: Int32, propId: Int32, value: Int32) {
        guard let view = views[nodeId] else { return }
        let lp = view.nsLayoutParams
        switch propId {
        case Self.propHorizontalAlignment:
            lp.horizontalAlignment = NsLegacyAlign(rawValue: value) ?? .stretch
        case Self.propVerticalAlignment:
            lp.verticalAlignment = NsLegacyAlign(rawValue: value) ?? .stretch
        case Self.propOrientation:
            if let stack = view as? NsStackLayoutIOS { stack.isHorizontal = (value == 1) }
            else if let scroll = view as? NsScrollViewIOS { scroll.isHorizontal = (value == 1) }
            else if let wrap = view as? NsWrapLayoutIOS { wrap.isVertical = (value == 0) }
        case Self.propGridRow:
            lp.row = Int(max(0, value))
        case Self.propGridCol:
            lp.col = Int(max(0, value))
        case Self.propGridRowSpan:
            lp.rowSpan = Int(max(1, value))
        case Self.propGridColSpan:
            lp.colSpan = Int(max(1, value))
        case Self.propDock:
            lp.dock = NsDockSide(rawValue: value) ?? .left
        case Self.propStretchLastChild:
            (view as? NsDockLayoutIOS)?.stretchLastChild = (value != 0)
        case Self.propFlexDirection:
            (view as? NsFlexboxLayoutIOS)?.flexDirection = NsFlexDirection(rawValue: value) ?? .row
        case Self.propFlexWrap:
            (view as? NsFlexboxLayoutIOS)?.flexWrap = NsFlexWrap(rawValue: value) ?? .nowrap
        case Self.propJustifyContent:
            (view as? NsFlexboxLayoutIOS)?.justifyContent = NsJustifyContent(rawValue: value) ?? .flexStart
        case Self.propAlignItems:
            (view as? NsFlexboxLayoutIOS)?.alignItems = NsAlignItems(rawValue: value) ?? .stretch
        case Self.propAlignContent:
            break
        case Self.propAlignSelf:
            lp.alignSelf = value
        case Self.propFlexOrder:
            lp.order = Int(value)
        case Self.propFlexWrapBefore:
            lp.flexWrapBefore = (value != 0)
        case Self.propBorderColor:
            applyBorderColor(nodeId: nodeId, view: view, colorArgb: value, edgeMask: 0x0F)
        case Self.propBorderColorTop:
            applyBorderColor(nodeId: nodeId, view: view, colorArgb: value, edgeMask: Self.edgeTop)
        case Self.propBorderColorRight:
            applyBorderColor(nodeId: nodeId, view: view, colorArgb: value, edgeMask: Self.edgeRight)
        case Self.propBorderColorBottom:
            applyBorderColor(nodeId: nodeId, view: view, colorArgb: value, edgeMask: Self.edgeBottom)
        case Self.propBorderColorLeft:
            applyBorderColor(nodeId: nodeId, view: view, colorArgb: value, edgeMask: Self.edgeLeft)
        case Self.propIsEnabled:
            let enabled = (value != 0)
            view.isUserInteractionEnabled = enabled
            if let control = view as? UIControl {
                control.isEnabled = enabled
            }
        case Self.propClipToOutline:
            var state = visualStates[nodeId] ?? NodeVisualState()
            state.explicitClip = (value != 0)
            visualStates[nodeId] = state
            syncVisualState(view: view, state: state)
        case Self.propGridRowColPacked:
            lp.row = Int(value & 0xFFFF)
            lp.col = Int((UInt32(bitPattern: value) >> 16) & 0xFFFF)
        default:
            break
        }
        dirtyLayoutIds.insert(nodeId)
    }

    public func setLayoutStr(_ nodeId: Int32, propId: Int32, value: String) {
        guard let grid = views[nodeId] as? NsGridLayoutIOS else { return }
        if propId == Self.wpropGridRowsSpec || propId == 61 {
            grid.setRowSpecs(value)
            dirtyLayoutIds.insert(nodeId)
        } else if propId == Self.wpropGridColsSpec || propId == 60 {
            grid.setColumnSpecs(value)
            dirtyLayoutIds.insert(nodeId)
        }
    }

    /// Applies edge values using canonical TRBL `EdgeMask` (`TOP=1, RIGHT=2, BOTTOM=4, LEFT=8`).
    public func setLayoutEdgesF32(_ nodeId: Int32, propId: Int32, edgeMask: Int32, value: Float, unit: Int32) {
        guard let view = views[nodeId], value.isFinite else { return }
        let lp = view.nsLayoutParams
        let u = NsLegacyUnit(rawValue: unit) ?? .dip
        let v = toPoints(value: CGFloat(value), unit: u)
        let mask = (edgeMask == 0) ? 0x0F : edgeMask

        switch propId {
        case Self.propPaddingLeft, 31: // padding (9 or canonical StyleProp.PADDING = 31)
            let nonNeg = max(0, v)
            if (mask & Self.edgeTop) != 0 { lp.padding.top = nonNeg }
            if (mask & Self.edgeRight) != 0 { lp.padding.right = nonNeg }
            if (mask & Self.edgeBottom) != 0 { lp.padding.bottom = nonNeg }
            if (mask & Self.edgeLeft) != 0 { lp.padding.left = nonNeg }
        case Self.propMarginLeft, 30: // margin (5 or canonical StyleProp.MARGIN = 30)
            if (mask & Self.edgeTop) != 0 { lp.margin.top = v }
            if (mask & Self.edgeRight) != 0 { lp.margin.right = v }
            if (mask & Self.edgeBottom) != 0 { lp.margin.bottom = v }
            if (mask & Self.edgeLeft) != 0 { lp.margin.left = v }
        case Self.propBorderWidth, 32: // border (20 or canonical StyleProp.BORDER = 32)
            view.layer.borderWidth = max(0, v)
        case Self.propBorderRadius:
            var state = visualStates[nodeId] ?? NodeVisualState()
            state.cornerRadius = max(0, v)
            visualStates[nodeId] = state
            syncVisualState(view: view, state: state)
        default:
            break
        }
        dirtyLayoutIds.insert(nodeId)
    }

    public func resetStyle(_ nodeId: Int32) {
        guard let view = views[nodeId] else { return }
        view.nsLayoutParams.reset()
        visualStates.removeValue(forKey: nodeId)
        if let h = host {
            h.resetTransform(view)
        } else {
            NsIOSAnimationEngine.resetTransform(view)
        }
        view.layer.borderWidth = 0
        view.layer.borderColor = nil
        view.layer.cornerRadius = 0
        view.layer.shadowOpacity = 0
        view.layer.masksToBounds = (view is UIImageView)
        dirtyLayoutIds.insert(nodeId)
    }

    public func computeLayout(_ rootId: Int32, availableWidth: Float, availableHeight: Float) {
        onBatchEnd()
        guard let view = views[rootId] else { return }
        if availableWidth.isFinite && availableWidth > 0 && availableHeight.isFinite && availableHeight > 0 {
            view.frame = CGRect(
                x: view.frame.origin.x,
                y: view.frame.origin.y,
                width: CGFloat(availableWidth),
                height: CGFloat(availableHeight)
            )
        }
        view.setNeedsLayout()
        view.layoutIfNeeded()
    }

    public func setHostBgColor(_ nodeId: Int32, colorArgb: Int32) -> Bool {
        guard let view = views[nodeId] else { return false }
        view.backgroundColor = colorFromArgb(colorArgb)
        return true
    }

    public func setHostClip(_ nodeId: Int32, clip: Bool) -> Bool {
        guard let view = views[nodeId] else { return false }
        var state = visualStates[nodeId] ?? NodeVisualState()
        state.explicitClip = clip
        visualStates[nodeId] = state
        syncVisualState(view: view, state: state)
        return true
    }

    public func setHostVisibility(_ nodeId: Int32, visibility: Int32) -> Bool {
        guard let view = views[nodeId] else { return false }
        view.isHidden = (visibility != 0)
        view.nsLayoutParams.collapsed = (visibility == 2)
        dirtyLayoutIds.insert(nodeId)
        return true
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

    // MARK: - Helpers

    private func toPoints(value: CGFloat, unit: NsLegacyUnit) -> CGFloat {
        if unit == .px {
            return value / max(1, UIScreen.main.scale)
        }
        return value
    }

    private func syncVisualState(view: UIView, state: NodeVisualState) {
        view.layer.cornerRadius = state.cornerRadius
        if state.elevation > 0 {
            // Do not set masksToBounds = true when shadow is active; CALayer.cornerRadius
            // still rounds the view's own background and border without clipping the shadow.
            view.layer.masksToBounds = false
            view.layer.shadowOpacity = 0.22
            view.layer.shadowRadius = state.elevation
            view.layer.shadowOffset = CGSize(width: 0, height: state.elevation * 0.5)
        } else {
            view.layer.shadowOpacity = 0
            view.layer.masksToBounds = state.explicitClip || state.cornerRadius > 0 || (view is UIImageView)
        }
    }

    private func applyBorderColor(nodeId: Int32, view: UIView, colorArgb: Int32, edgeMask: Int32) {
        let color = colorFromArgb(colorArgb)
        let mask = (edgeMask == 0) ? 0x0F : edgeMask
        var state = visualStates[nodeId] ?? NodeVisualState()
        if (mask & Self.edgeTop) != 0 { state.borderColorTop = color }
        if (mask & Self.edgeRight) != 0 { state.borderColorRight = color }
        if (mask & Self.edgeBottom) != 0 { state.borderColorBottom = color }
        if (mask & Self.edgeLeft) != 0 { state.borderColorLeft = color }
        visualStates[nodeId] = state
        if mask == 0x0F {
            view.layer.borderColor = color.cgColor
        } else {
            let resolved = state.borderColorTop ?? state.borderColorRight ?? state.borderColorBottom ?? state.borderColorLeft ?? color
            view.layer.borderColor = resolved.cgColor
        }
    }

    private func applyHostTransform(_ view: UIView, propId: Int32, value: Float, unit: Int32) {
        if let h = host {
            h.applyTransform(view, propId: propId, value: value, unit: unit)
        } else {
            NsIOSAnimationEngine.applyTransform(view, propId: propId, value: value, unit: unit)
        }
    }

    private func applyFontWeight(to view: UIView, bold: Bool) {
        let size = currentFontSize(of: view)
        let font = UIFont.systemFont(ofSize: size, weight: bold ? .bold : .regular)
        assignFont(font, to: view)
    }

    private func applyFontItalic(to view: UIView, italic: Bool) {
        let size = currentFontSize(of: view)
        let font = italic ? UIFont.italicSystemFont(ofSize: size) : UIFont.systemFont(ofSize: size)
        assignFont(font, to: view)
    }

    private func applyFontFamily(to view: UIView, family: String) {
        let trimmed = family.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        let size = currentFontSize(of: view)
        if let custom = UIFont(name: trimmed, size: size) {
            assignFont(custom, to: view)
        }
    }

    private func currentFontSize(of view: UIView) -> CGFloat {
        if let lbl = view as? UILabel { return lbl.font?.pointSize ?? 14 }
        if let btn = view as? UIButton { return btn.titleLabel?.font?.pointSize ?? 14 }
        if let tf = view as? UITextField { return tf.font?.pointSize ?? 14 }
        if let tv = view as? UITextView { return tv.font?.pointSize ?? 14 }
        return 14
    }

    private func assignFont(_ font: UIFont, to view: UIView) {
        if let lbl = view as? UILabel { lbl.font = font }
        else if let btn = view as? UIButton { btn.titleLabel?.font = font }
        else if let tf = view as? UITextField { tf.font = font }
        else if let tv = view as? UITextView { tv.font = font }
    }

    private func loadImageSrc(_ src: String, nodeId: Int32, into imageView: UIImageView) {
        imageHandleByNode.removeValue(forKey: nodeId)?.cancel()
        let token = UUID()
        imageTokenByNode[nodeId] = token

        let trimmed = src.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty {
            #if canImport(NsImageCacheIOS)
            NsImageCacheIOS.shared.cancelLoad(for: imageView)
            #endif
            imageView.image = nil
            return
        }
        if trimmed.hasPrefix("res://") {
            #if canImport(NsImageCacheIOS)
            NsImageCacheIOS.shared.cancelLoad(for: imageView)
            #endif
            let name = String(trimmed.dropFirst("res://".count))
            imageView.image = UIImage(named: name)
            return
        }
        #if canImport(NsImageCacheIOS)
        NsImageCacheIOS.shared.loadImage(urlString: trimmed, into: imageView)
        #else
        guard let url = URL(string: trimmed),
              let scheme = url.scheme?.lowercased(),
              scheme == "http" || scheme == "https",
              let host = url.host, !host.isEmpty else {
            imageView.image = nil
            return
        }
        let handle = NsIOSBoundedImageFetcher.shared.fetchImage(
            url: url,
            maxBytes: Self.maxRemoteImageBytes,
            token: token
        ) { [weak self, weak imageView] img, completedToken in
            DispatchQueue.main.async {
                guard let self = self, self.imageTokenByNode[nodeId] == completedToken else { return }
                self.imageHandleByNode.removeValue(forKey: nodeId)
                if let img = img {
                    imageView?.image = img
                }
            }
        }
        imageHandleByNode[nodeId] = handle
        #endif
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
