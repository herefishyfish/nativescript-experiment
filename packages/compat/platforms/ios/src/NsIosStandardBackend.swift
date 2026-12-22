#if canImport(UIKit)
import Foundation
import QuartzCore
import UIKit
import NsExperimentIosRuntime

/// Pure-UIKit standard NativeScript layout & widget backend (`BACKEND_STANDARD = 1`)
/// with ZERO Mason dependency. Handles all `0xB0..0xC2` compat opcodes and delegates
/// `0xA0..0xAC` universal framework widgets to `NsIosStandardUniversalAdapter`.
@objc(NsIosStandardBackend)
public final class NsIosStandardBackend:
    NSObject,
    NsIosLayoutBackend,
    NsIosHostStylingBackend,
    NsIosWidgetDispatchBackend,
    NsIosLayoutEngineBackend,
    NsIosDirectRectBackend,
    NsIosRootLayoutBackend
{
    // Compat widget opcodes (0xB0..0xC2)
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

    // Optional content-view subtypes via CREATE_NODE flags >> 8
    public static let subtypePage: Int32 = 1
    public static let subtypeFrame: Int32 = 2
    public static let subtypeActionBar: Int32 = 3
    public static let subtypeTabView: Int32 = 4
    public static let subtypeListView: Int32 = 5
    public static let subtypeSegmentedControl: Int32 = 6

    // Host opcodes (0x60..0x66)
    private static let opHostSetBgColor: Int32 = 0x60
    private static let opHostSetOpacity: Int32 = 0x61
    private static let opHostSetVisibility: Int32 = 0x62
    private static let opHostSetClip: Int32 = 0x63
    private static let opHostAdoptView: Int32 = 0x66

    // Compat units (0=dip/pt, 1=percent(0..1), 2=auto, 3=px)
    private static let unitDip: Int32 = 0
    private static let unitPercent: Int32 = 1
    private static let unitAuto: Int32 = 2
    private static let unitPx: Int32 = 3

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

    // Layout Edges F32 prop IDs (compat EdgeMask: bit0=L/TL, bit1=T/TR, bit2=R/BR, bit3=B/BL)
    private static let edgesMargin: Int32 = 5
    private static let edgesPadding: Int32 = 9
    private static let edgesBorderWidth: Int32 = 20
    private static let edgesBorderRadius: Int32 = 21

    // Layout I32 prop IDs (30..54)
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

    // Widget prop IDs (0xB0..0xC2)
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
    private static let wpropLetterSpacing: Int32 = 14
    private static let wpropLineHeight: Int32 = 15
    private static let wpropTextDecoration: Int32 = 16
    private static let wpropTextTransform: Int32 = 17
    private static let wpropScrollOrientation: Int32 = 18
    private static let wpropImageSrc: Int32 = 19
    private static let wpropImageStretch: Int32 = 20
    private static let wpropImageTintColor: Int32 = 21
    private static let wpropScrollBarVisible: Int32 = 22
    private static let wpropIncludeFontPadding: Int32 = 23
    private static let wpropLineSpacingExtra: Int32 = 24
    private static let wpropEllipsize: Int32 = 25
    private static let wpropFormattedText: Int32 = 26
    private static let wpropHint: Int32 = 28
    private static let wpropHintColor: Int32 = 29
    private static let wpropSecure: Int32 = 30
    private static let wpropKeyboardType: Int32 = 31
    private static let wpropEditable: Int32 = 32
    private static let wpropMaxLength: Int32 = 33
    private static let wpropReturnKeyType: Int32 = 34
    private static let wpropChecked: Int32 = 35
    private static let wpropOffBackgroundColor: Int32 = 36
    private static let wpropSliderValue: Int32 = 37
    private static let wpropSliderMin: Int32 = 38
    private static let wpropSliderMax: Int32 = 39
    private static let wpropBusy: Int32 = 40
    private static let wpropScrollListenerEnabled: Int32 = 41
    private static let wpropScrollTo: Int32 = 42
    private static let wpropTextFieldBgColor: Int32 = 43
    private static let wpropFormattedSpansJson: Int32 = 44
    private static let wpropColorTint: Int32 = 45

    private static let dirtyLP = 1 << 0
    private static let dirtyPadding = 1 << 1
    private static let dirtyBg = 1 << 2
    private static let dirtyFont = 1 << 3
    private static let dirtyText = 1 << 4
    private static let dirtyImage = 1 << 5

    private final class PaddedLabel: UILabel {
        override func drawText(in rect: CGRect) {
            let lp = nsExistingLayoutParams
            let insets = UIEdgeInsets(
                top: lp?.paddingTop ?? 0,
                left: lp?.paddingLeft ?? 0,
                bottom: lp?.paddingBottom ?? 0,
                right: lp?.paddingRight ?? 0
            )
            super.drawText(in: rect.inset(by: insets))
        }
    }

    private final class ControlProxy: NSObject, UITextFieldDelegate, UITextViewDelegate, UISearchBarDelegate, UIScrollViewDelegate {
        weak var backend: NsIosStandardBackend?
        weak var record: StandardNodeRecord?
        var tapGesture: UITapGestureRecognizer?
        var maxLength: Int = 0

        @objc func handleTap() {
            guard let backend = backend, let rec = record else { return }
            backend.host?.emitNodeEvent(nodeId: rec.nodeId, eventName: "tap")
        }

        @objc func handleTextFieldChanged(_ field: UITextField) {
            guard let backend = backend, let rec = record, !rec.suppressEvents else { return }
            let next = field.text ?? ""
            if rec.rawText != next {
                rec.rawText = next
                backend.host?.emitNodeValueEvent(nodeId: rec.nodeId, eventName: "textChange", value: next)
            }
        }

        func textFieldShouldReturn(_ textField: UITextField) -> Bool {
            guard let backend = backend, let rec = record, !rec.suppressEvents else { return true }
            backend.host?.emitNodeValueEvent(nodeId: rec.nodeId, eventName: "returnPress", value: textField.text ?? "")
            return true
        }

        func textField(_ textField: UITextField, shouldChangeCharactersIn range: NSRange, replacementString string: String) -> Bool {
            guard maxLength > 0 else { return true }
            let current = (textField.text ?? "") as NSString
            return current.replacingCharacters(in: range, with: string).count <= maxLength
        }

        func textViewDidChange(_ textView: UITextView) {
            guard let backend = backend, let rec = record, !rec.suppressEvents else { return }
            let next = textView.text ?? ""
            if rec.rawText != next {
                rec.rawText = next
                backend.host?.emitNodeValueEvent(nodeId: rec.nodeId, eventName: "textChange", value: next)
            }
        }

        func textView(_ textView: UITextView, shouldChangeTextIn range: NSRange, replacementText text: String) -> Bool {
            guard maxLength > 0 else { return true }
            let current = (textView.text ?? "") as NSString
            return current.replacingCharacters(in: range, with: text).count <= maxLength
        }

        @objc func handleSwitchChanged(_ sw: UISwitch) {
            guard let backend = backend, let rec = record, !rec.suppressEvents else { return }
            backend.host?.emitNodeValueEvent(nodeId: rec.nodeId, eventName: "checkedChange", value: sw.isOn ? "true" : "false")
        }

        @objc func handleSliderChanged(_ slider: UISlider) {
            guard let backend = backend, let rec = record, !rec.suppressEvents else { return }
            rec.sliderValue = slider.value
            let rounded = slider.value.rounded()
            let formatted = abs(slider.value - rounded) < 0.0001 ? String(Int(rounded)) : String(slider.value)
            backend.host?.emitNodeValueEvent(nodeId: rec.nodeId, eventName: "valueChange", value: formatted)
        }

        @objc func handleSegmentedChanged(_ seg: UISegmentedControl) {
            guard let backend = backend, let rec = record, !rec.suppressEvents else { return }
            backend.host?.emitNodeValueEvent(nodeId: rec.nodeId, eventName: "selectedIndexChange", value: String(seg.selectedSegmentIndex))
        }

        func searchBar(_ searchBar: UISearchBar, textDidChange searchText: String) {
            guard let backend = backend, let rec = record, !rec.suppressEvents else { return }
            if rec.rawText != searchText {
                rec.rawText = searchText
                backend.host?.emitNodeValueEvent(nodeId: rec.nodeId, eventName: "textChange", value: searchText)
            }
        }

        func searchBarSearchButtonClicked(_ searchBar: UISearchBar) {
            guard let backend = backend, let rec = record, !rec.suppressEvents else { return }
            backend.host?.emitNodeValueEvent(nodeId: rec.nodeId, eventName: "submit", value: searchBar.text ?? "")
        }

        func scrollViewDidScroll(_ scrollView: UIScrollView) {
            guard let backend = backend, let rec = record, rec.scrollListenerEnabled else { return }
            let x = Int(scrollView.contentOffset.x.rounded())
            let y = Int(scrollView.contentOffset.y.rounded())
            backend.host?.emitNodeValueEvent(nodeId: rec.nodeId, eventName: "scroll", value: "\(x),\(y)")
        }
    }

    private final class StandardNodeRecord {
        let nodeId: Int32
        let widgetOpcode: Int32
        var view: UIView
        var dirtyFlags: Int = 0

        // Layout params (points)
        var width: CGFloat = NsIosLayoutConstants.wrapContent
        var height: CGFloat = NsIosLayoutConstants.wrapContent
        var widthPercent: CGFloat = -1
        var heightPercent: CGFloat = -1
        var minWidth: CGFloat = 0
        var minHeight: CGFloat = 0
        var maxWidth: CGFloat = -1
        var maxHeight: CGFloat = -1
        var maxWidthPercent: CGFloat = -1
        var maxHeightPercent: CGFloat = -1
        var marginLeft: CGFloat = 0
        var marginTop: CGFloat = 0
        var marginRight: CGFloat = 0
        var marginBottom: CGFloat = 0
        var horizontalAlignment: Int32 = NsIosLayoutConstants.alignStretch
        var verticalAlignment: Int32 = NsIosLayoutConstants.alignStretch
        var padLeft: CGFloat = 0
        var padTop: CGFloat = 0
        var padRight: CGFloat = 0
        var padBottom: CGFloat = 0

        var gridRow: Int = 0
        var gridCol: Int = 0
        var gridRowSpan: Int = 1
        var gridColSpan: Int = 1
        var dock: Int32 = NsIosLayoutConstants.dockLeft
        var absLeft: CGFloat = 0
        var absTop: CGFloat = 0
        var flexGrow: CGFloat = 0
        var flexShrink: CGFloat = 1
        var flexBasis: CGFloat = -1
        var flexBasisPercent: CGFloat = -1
        var flexAlignSelf: Int32 = NsIosLayoutConstants.alignSelfAuto
        var flexOrder: Int = 1
        var flexWrapBefore = false

        // Transform
        var rotateDeg: CGFloat = 0
        var scaleX: CGFloat = 1
        var scaleY: CGFloat = 1
        var translateX: CGFloat = 0
        var translateY: CGFloat = 0

        // Border / background
        var bgColor: UIColor?
        var borderLeft: CGFloat = 0
        var borderTop: CGFloat = 0
        var borderRight: CGFloat = 0
        var borderBottom: CGFloat = 0
        var borderColorLeft: UIColor = .black
        var borderColorTop: UIColor = .black
        var borderColorRight: UIColor = .black
        var borderColorBottom: UIColor = .black
        var radiusTL: CGFloat = 0
        var radiusTR: CGFloat = 0
        var radiusBR: CGFloat = 0
        var radiusBL: CGFloat = 0

        // Text / font / image / controls
        var rawText: String?
        var textTransform: Int32 = 0
        var fontSize: CGFloat = 14
        var fontBold = false
        var fontItalic = false
        var fontFamily: String?
        var maxLines: Int = 0
        var lineBreakMode: NSLineBreakMode = .byTruncatingTail
        var letterSpacing: CGFloat = 0
        var lineHeight: CGFloat = -1
        var lineSpacingExtra: CGFloat = 0
        var textDecoration: Int32 = 0
        var lastImageSrc: String?
        var imageTintColor: UIColor?
        var scrollOrientation: Int32 = NsIosLayoutConstants.orientationVertical
        var scrollBarVisible = true
        var scrollListenerEnabled = false
        var tapEnabled = false
        var suppressEvents = false
        var inputKeyboardType: Int32 = 0
        var inputSecure = false
        var hintColor: UIColor?
        var sliderMin: Float = 0
        var sliderMax: Float = 100
        var sliderValue: Float = 0
        var progressMax: Float = 100

        var adoptedView: UIView?
        var placeholderView: UIView?
        var controlProxy: ControlProxy?

        init(nodeId: Int32, widgetOpcode: Int32, view: UIView) {
            self.nodeId = nodeId
            self.widgetOpcode = widgetOpcode
            self.view = view
        }
    }

    public var backendId: Int32 { NsBackendIds.backendStandard }
    public var backendName: String { "standard" }
    public var defaultPriority: Int { 100 }

    private var host: NsIosBackendHost?
    private var universal: NsIosStandardUniversalAdapter?
    private var nodes: [Int32: StandardNodeRecord] = [:]
    private var dirtyNodes: [StandardNodeRecord] = []
    private var inBatch = false
    private var layoutDirty = false

    public override init() {
        super.init()
    }

    public func initialize(host: NsIosBackendHost) {
        self.host = host
        self.universal = NsIosStandardUniversalAdapter(host: host, backendName: backendName)
    }

    private func markDirty(_ rec: StandardNodeRecord, flag: Int, inBatch: Bool) {
        if inBatch || self.inBatch {
            if rec.dirtyFlags == 0 { dirtyNodes.append(rec) }
            rec.dirtyFlags |= flag
        } else {
            rec.dirtyFlags |= flag
            flushRecord(rec)
        }
    }

    public func onBatchBegin() {
        inBatch = true
        dirtyNodes.removeAll(keepingCapacity: true)
        universal?.onBatchBegin()
    }

    public func onBatchEnd(isUiRoot: Bool, rootNodeId: Int32) {
        _ = isUiRoot; _ = rootNodeId
        for rec in dirtyNodes where rec.dirtyFlags != 0 {
            flushRecord(rec)
        }
        dirtyNodes.removeAll(keepingCapacity: true)
        if let u = universal, u.hasNodes { u.onBatchEnd() }
        inBatch = false
    }

    public func isLayoutDirty() -> Bool {
        layoutDirty || (universal?.hasNodes == true && universal?.layoutDirty == true)
    }

    public func markLayoutDirty() {
        layoutDirty = true
        if let u = universal, u.hasNodes { u.markLayoutDirty() }
    }

    public func onRootNodeAttached(rootNodeId: Int32) {
        if let u = universal, u.hasNodes && u.containsNode(rootNodeId) {
            u.onRootNodeAttached(rootNodeId)
        }
    }

    public func getNodeCount() -> Int {
        nodes.count + (universal?.nodeCount ?? 0)
    }

    public func getNativeView(nodeId: Int32) -> UIView? {
        if let v = nodes[nodeId]?.view { return v }
        return universal?.hasNodes == true ? universal?.getNativeView(nodeId) : nil
    }

    // MARK: - View Creation / Destruction / Parenting

    public func createView(nodeId: Int32, widgetOpcode: UInt8, flags: Int32, inBatch: Bool) -> UIView? {
        guard nodeId != 0 else { return nil }
        let op = Int32(widgetOpcode)
        if op >= NsIosStandardUniversalAdapter.universalMin && op <= NsIosStandardUniversalAdapter.universalMax {
            return universal?.createView(nodeId: nodeId, opcode: op, flags: flags, inBatch: inBatch)
        }
        if let existing = nodes[nodeId] { return existing.view }
        let subtype = (flags >> 8) & 0xFFFFFF

        let view: UIView
        switch op {
        case Self.opContentView:
            switch subtype {
            case Self.subtypeTabView: view = NsIosTabViewContainer()
            case Self.subtypeListView: view = UITableView(frame: .zero, style: .plain)
            case Self.subtypeSegmentedControl: view = UISegmentedControl()
            default: view = NsIosContentView() // Page, Frame, ActionBar, ContentView
            }
        case Self.opStackLayout:
            let stack = NsIosStackLayout()
            if subtype == NsIosLayoutConstants.orientationHorizontal {
                stack.setOrientation(NsIosLayoutConstants.orientationHorizontal)
            }
            view = stack
        case Self.opGridLayout: view = NsIosGridLayout()
        case Self.opFlexboxLayout: view = NsIosFlexboxLayout()
        case Self.opDockLayout: view = NsIosDockLayout()
        case Self.opWrapLayout: view = NsIosWrapLayout()
        case Self.opAbsoluteLayout: view = NsIosAbsoluteLayout()
        case Self.opScrollView:
            let sv = NsIosScrollView()
            sv.orientation = subtype == NsIosLayoutConstants.orientationHorizontal
                ? NsIosLayoutConstants.orientationHorizontal
                : NsIosLayoutConstants.orientationVertical
            view = sv
        case Self.opLabel:
            let lbl = PaddedLabel()
            lbl.numberOfLines = 1
            lbl.lineBreakMode = .byTruncatingTail
            lbl.textAlignment = .left
            lbl.font = UIFont.systemFont(ofSize: 14)
            view = lbl
        case Self.opButton:
            let btn = UIButton(type: .system)
            btn.titleLabel?.font = UIFont.systemFont(ofSize: 14)
            view = btn
        case Self.opImage:
            let img = UIImageView()
            img.contentMode = .scaleAspectFit
            img.clipsToBounds = true
            view = img
        case Self.opViewHost:
            view = NsIosContentView()
        case Self.opTextField:
            let tf = UITextField()
            tf.returnKeyType = .done
            tf.borderStyle = .none
            view = tf
        case Self.opTextView:
            let tv = UITextView()
            tv.font = UIFont.systemFont(ofSize: 14)
            view = tv
        case Self.opSwitch:
            view = UISwitch()
        case Self.opSlider:
            let sl = UISlider()
            sl.minimumValue = 0
            sl.maximumValue = 100
            sl.value = 0
            view = sl
        case Self.opProgress:
            let pv = UIProgressView(progressViewStyle: .default)
            pv.progress = 0
            view = pv
        case Self.opActivityIndicator:
            let ai = UIActivityIndicatorView(style: .medium)
            ai.hidesWhenStopped = true
            ai.isHidden = true
            view = ai
        case Self.opSearchBar:
            let sb = UISearchBar()
            sb.searchBarStyle = .minimal
            view = sb
        default:
            view = NsIosContentView()
        }

        view.tag = Int(nodeId)
        let rec = StandardNodeRecord(nodeId: nodeId, widgetOpcode: op, view: view)
        if op == Self.opScrollView {
            rec.scrollOrientation = subtype == NsIosLayoutConstants.orientationHorizontal
                ? NsIosLayoutConstants.orientationHorizontal
                : NsIosLayoutConstants.orientationVertical
        }
        wireControlListeners(rec)
        nodes[nodeId] = rec
        if let h = host, h.isVoiceOverEnabled {
            h.applyAccessibilityIfNeeded(nodeId: nodeId, view: view)
        }
        return view
    }

    public func destroyView(nodeId: Int32) {
        guard let rec = nodes.removeValue(forKey: nodeId) else {
            _ = universal?.destroyView(nodeId)
            return
        }
        rec.dirtyFlags = 0
        rec.suppressEvents = true
        if let proxy = rec.controlProxy, let tap = proxy.tapGesture {
            rec.view.removeGestureRecognizer(tap)
            proxy.tapGesture = nil
        }
        if let img = rec.view as? UIImageView {
            NsIosHttpHelper.shared.cancelLoad(for: img)
        }
        if let sv = rec.view as? UIScrollView { sv.delegate = nil }
        if let tf = rec.view as? UITextField { tf.delegate = nil }
        if let tv = rec.view as? UITextView { tv.delegate = nil }
        if let sb = rec.view as? UISearchBar { sb.delegate = nil }
        rec.view.removeFromSuperview()
        rec.controlProxy = nil
        rec.adoptedView = nil
        rec.placeholderView = nil
    }

    public func attachChild(parentId: Int32, childId: Int32, index: Int32) {
        let parentRec = nodes[parentId]
        let childRec = nodes[childId]
        if let pr = parentRec, let cr = childRec {
            guard pr.view !== cr.view else { return }
            attachView(cr.view, to: pr.view, index: Int(index))
            markDirty(cr, flag: Self.dirtyLP, inBatch: inBatch)
            return
        }
        guard let u = universal, u.hasNodes else { return }
        if parentRec == nil && childRec == nil {
            _ = u.attachChild(parentId: parentId, childId: childId, index: index)
            return
        }
        guard let parentView = parentRec?.view ?? u.getContainerView(parentId),
              let childView = childRec?.view ?? u.getNativeView(childId),
              parentView !== childView else { return }
        attachView(childView, to: parentView, index: Int(index))
        if let cr = childRec {
            markDirty(cr, flag: Self.dirtyLP, inBatch: inBatch)
        } else {
            u.onChildAttachedToUniversalParent(childId)
        }
    }

    public func detachChild(parentId: Int32, childId: Int32) {
        let parentRec = nodes[parentId]
        let childRec = nodes[childId]
        if let pr = parentRec, let cr = childRec {
            if cr.view.superview === pr.view { cr.view.removeFromSuperview() }
            return
        }
        guard let u = universal, u.hasNodes else { return }
        if parentRec == nil && childRec == nil {
            _ = u.detachChild(parentId: parentId, childId: childId)
            return
        }
        if let parentView = parentRec?.view ?? u.getContainerView(parentId),
           let childView = childRec?.view ?? u.getNativeView(childId),
           childView.superview === parentView {
            childView.removeFromSuperview()
        }
    }

    public func attachExternalChild(parentId: Int32, childView: UIView, index: Int32) {
        guard let parentRec = nodes[parentId] else {
            _ = universal?.attachExternalChild(parentId: parentId, childView: childView, index: index)
            return
        }
        guard parentRec.view !== childView else { return }
        attachView(childView, to: parentRec.view, index: Int(index))
    }

    public func detachExternalChild(parentId: Int32, childView: UIView) {
        guard let parentRec = nodes[parentId] else {
            _ = universal?.detachExternalChild(parentId: parentId, childView: childView)
            return
        }
        if childView.superview === parentRec.view {
            childView.removeFromSuperview()
        }
    }

    private func attachView(_ child: UIView, to parent: UIView, index: Int) {
        child.removeFromSuperview()
        if parent is UIScrollView {
            for sv in parent.subviews where !(sv is UIImageView) || sv.nsExistingLayoutParams != nil {
                sv.removeFromSuperview()
            }
        }
        if index < 0 || index >= parent.subviews.count {
            parent.addSubview(child)
        } else {
            parent.insertSubview(child, at: index)
        }
        parent.setNeedsLayout()
    }

    // MARK: - Accessibility & Events

    public func onVoiceOverChanged(enabled: Bool) {
        guard enabled, let h = host else { return }
        for rec in nodes.values {
            h.applyAccessibilityIfNeeded(nodeId: rec.nodeId, view: rec.view)
        }
        if let u = universal, u.hasNodes { u.onVoiceOverChanged(enabled: true) }
    }

    public func onNodeClickableChanged(nodeId: Int32, clickable: Bool) {
        guard let rec = nodes[nodeId] else {
            _ = universal?.onNodeClickableChanged(nodeId: nodeId, clickable: clickable)
            return
        }
        applyTapEnabled(rec, clickable)
    }

    private func ensureProxy(_ rec: StandardNodeRecord) -> ControlProxy {
        if let p = rec.controlProxy { return p }
        let p = ControlProxy()
        p.backend = self
        p.record = rec
        rec.controlProxy = p
        return p
    }

    private func applyTapEnabled(_ rec: StandardNodeRecord, _ enabled: Bool) {
        guard rec.tapEnabled != enabled else { return }
        rec.tapEnabled = enabled
        let view = rec.view
        if let btn = view as? UIButton {
            let p = ensureProxy(rec)
            if enabled {
                btn.addTarget(p, action: #selector(ControlProxy.handleTap), for: .touchUpInside)
            } else {
                btn.removeTarget(p, action: #selector(ControlProxy.handleTap), for: .touchUpInside)
            }
            return
        }
        if enabled {
            view.isUserInteractionEnabled = true
            let p = ensureProxy(rec)
            if p.tapGesture == nil {
                let tap = UITapGestureRecognizer(target: p, action: #selector(ControlProxy.handleTap))
                view.addGestureRecognizer(tap)
                p.tapGesture = tap
            }
        } else if let tap = rec.controlProxy?.tapGesture {
            view.removeGestureRecognizer(tap)
            rec.controlProxy?.tapGesture = nil
        }
    }

    private func wireControlListeners(_ rec: StandardNodeRecord) {
        switch rec.widgetOpcode {
        case Self.opButton:
            guard let btn = rec.view as? UIButton else { return }
            let p = ensureProxy(rec)
            btn.addTarget(p, action: #selector(ControlProxy.handleTap), for: .touchUpInside)
            rec.tapEnabled = true
        case Self.opTextField:
            guard let tf = rec.view as? UITextField else { return }
            let p = ensureProxy(rec)
            tf.delegate = p
            tf.addTarget(p, action: #selector(ControlProxy.handleTextFieldChanged(_:)), for: .editingChanged)
        case Self.opTextView:
            guard let tv = rec.view as? UITextView else { return }
            tv.delegate = ensureProxy(rec)
        case Self.opSwitch:
            guard let sw = rec.view as? UISwitch else { return }
            sw.addTarget(ensureProxy(rec), action: #selector(ControlProxy.handleSwitchChanged(_:)), for: .valueChanged)
        case Self.opSlider:
            guard let sl = rec.view as? UISlider else { return }
            sl.addTarget(ensureProxy(rec), action: #selector(ControlProxy.handleSliderChanged(_:)), for: .valueChanged)
        case Self.opSearchBar:
            guard let sb = rec.view as? UISearchBar else { return }
            sb.delegate = ensureProxy(rec)
        case Self.opContentView:
            if let seg = rec.view as? UISegmentedControl {
                seg.addTarget(ensureProxy(rec), action: #selector(ControlProxy.handleSegmentedChanged(_:)), for: .valueChanged)
            }
        default: break
        }
    }

    // MARK: - Host Ops (0x60..0x66)

    public func dispatchHostOp(opcode: UInt8, propId: Int32, nodeId: Int32, arg0: Int32, arg1: Int32, inBatch: Bool) {
        let op = Int32(opcode)
        guard let rec = nodes[nodeId] else {
            if let u = universal, u.hasNodes, u.dispatchHostOp(opcode: op, propId: propId, nodeId: nodeId, arg0: arg0, arg1: arg1, inBatch: inBatch) {
                return
            }
            if op == Self.opHostAdoptView && arg0 != 0 {
                _ = host?.takeHostedView(handle: arg0)
            }
            return
        }
        switch op {
        case Self.opHostAdoptView:
            adoptHostedView(rec, handle: arg0, inBatch: inBatch)
        case Self.opHostSetBgColor:
            rec.bgColor = NsIosColor.fromArgb(arg0)
            markDirty(rec, flag: Self.dirtyBg, inBatch: inBatch)
        case Self.opHostSetOpacity:
            let alpha = min(1, max(0, CGFloat(Float(bitPattern: UInt32(bitPattern: arg0)))))
            rec.view.alpha = alpha
        case Self.opHostSetVisibility:
            let vis: NsIosVisibility
            switch arg0 {
            case 1: vis = .hidden
            case 2: vis = .collapsed
            default: vis = .visible
            }
            rec.view.nsVisibility = vis
            layoutDirty = true
            rec.view.superview?.setNeedsLayout()
        case Self.opHostSetClip:
            rec.view.clipsToBounds = (arg0 != 0)
        default: break
        }
    }

    private func adoptHostedView(_ rec: StandardNodeRecord, handle: Int32, inBatch: Bool) {
        let hosted = handle == 0 ? nil : host?.takeHostedView(handle: handle)
        guard let newHosted = hosted else {
            guard let oldAdopted = rec.adoptedView else { return }
            let placeholder = rec.placeholderView ?? NsIosContentView()
            swapNodeView(rec, oldView: oldAdopted, newView: placeholder, inBatch: inBatch)
            rec.adoptedView = nil
            return
        }
        guard rec.view !== newHosted else { return }
        if rec.placeholderView == nil { rec.placeholderView = rec.view }
        let oldView = rec.view
        rec.adoptedView = newHosted
        swapNodeView(rec, oldView: oldView, newView: newHosted, inBatch: inBatch)
    }

    private func swapNodeView(_ rec: StandardNodeRecord, oldView: UIView, newView: UIView, inBatch: Bool) {
        let parent = oldView.superview
        let idx = parent?.subviews.firstIndex(of: oldView) ?? -1
        oldView.removeFromSuperview()
        newView.removeFromSuperview()
        if newView.tag == 0 { newView.tag = Int(rec.nodeId) }
        newView.frame = oldView.frame
        rec.view = newView
        if let parent = parent {
            if idx >= 0 && idx <= parent.subviews.count { parent.insertSubview(newView, at: idx) }
            else { parent.addSubview(newView) }
        }
        if rec.tapEnabled {
            rec.tapEnabled = false
            applyTapEnabled(rec, true)
        }
        host?.onNodeViewReplaced(nodeId: rec.nodeId, newView: newView)
        markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
    }

    // MARK: - Layout Ops (0x20..0x23)

    private func toPt(_ value: Float, unit: Int32) -> CGFloat {
        guard value.isFinite else { return 0 }
        let s = max(1, CGFloat(host?.scale ?? Float(UIScreen.main.scale)))
        return unit == Self.unitPx ? CGFloat(value) / s : CGFloat(value)
    }

    public func setStyleF32(nodeId: Int32, propId: Int32, value: Float, unit: Int32, inBatch: Bool) {
        guard let rec = nodes[nodeId] else {
            _ = universal?.setStyleF32(nodeId: nodeId, propId: propId, value: value, unit: unit, inBatch: inBatch)
            return
        }
        switch propId {
        case Self.propWidth:
            if unit == Self.unitAuto || !value.isFinite {
                rec.width = NsIosLayoutConstants.wrapContent; rec.widthPercent = -1
            } else if unit == Self.unitPercent {
                rec.width = value == 1 ? NsIosLayoutConstants.matchParent : NsIosLayoutConstants.wrapContent
                rec.widthPercent = (value >= 0 && value != 1) ? CGFloat(value) : -1
            } else {
                rec.width = max(0, toPt(value, unit: unit)); rec.widthPercent = -1
            }
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.propHeight:
            if unit == Self.unitAuto || !value.isFinite {
                rec.height = NsIosLayoutConstants.wrapContent; rec.heightPercent = -1
            } else if unit == Self.unitPercent {
                rec.height = value == 1 ? NsIosLayoutConstants.matchParent : NsIosLayoutConstants.wrapContent
                rec.heightPercent = (value >= 0 && value != 1) ? CGFloat(value) : -1
            } else {
                rec.height = max(0, toPt(value, unit: unit)); rec.heightPercent = -1
            }
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.propMinWidth:
            rec.minWidth = unit == Self.unitAuto ? 0 : max(0, toPt(value, unit: unit))
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.propMinHeight:
            rec.minHeight = unit == Self.unitAuto ? 0 : max(0, toPt(value, unit: unit))
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.propMaxWidth:
            if unit == Self.unitAuto || !value.isFinite || value < 0 { rec.maxWidth = -1; rec.maxWidthPercent = -1 }
            else if unit == Self.unitPercent { rec.maxWidth = -1; rec.maxWidthPercent = CGFloat(value) }
            else { rec.maxWidth = max(0, toPt(value, unit: unit)); rec.maxWidthPercent = -1 }
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.propMaxHeight:
            if unit == Self.unitAuto || !value.isFinite || value < 0 { rec.maxHeight = -1; rec.maxHeightPercent = -1 }
            else if unit == Self.unitPercent { rec.maxHeight = -1; rec.maxHeightPercent = CGFloat(value) }
            else { rec.maxHeight = max(0, toPt(value, unit: unit)); rec.maxHeightPercent = -1 }
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.propMarginLeft: rec.marginLeft = toPt(value, unit: unit); markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.propMarginTop: rec.marginTop = toPt(value, unit: unit); markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.propMarginRight: rec.marginRight = toPt(value, unit: unit); markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.propMarginBottom: rec.marginBottom = toPt(value, unit: unit); markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.propPaddingLeft: rec.padLeft = max(0, toPt(value, unit: unit)); markDirty(rec, flag: Self.dirtyPadding, inBatch: inBatch)
        case Self.propPaddingTop: rec.padTop = max(0, toPt(value, unit: unit)); markDirty(rec, flag: Self.dirtyPadding, inBatch: inBatch)
        case Self.propPaddingRight: rec.padRight = max(0, toPt(value, unit: unit)); markDirty(rec, flag: Self.dirtyPadding, inBatch: inBatch)
        case Self.propPaddingBottom: rec.padBottom = max(0, toPt(value, unit: unit)); markDirty(rec, flag: Self.dirtyPadding, inBatch: inBatch)
        case Self.propFlexGrow:
            rec.flexGrow = (value.isFinite && value >= 0) ? CGFloat(value) : 0
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.propFlexShrink:
            rec.flexShrink = (value.isFinite && value >= 0) ? CGFloat(value) : 1
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.propFlexBasis:
            if unit == Self.unitAuto || !value.isFinite || value < 0 { rec.flexBasis = -1; rec.flexBasisPercent = -1 }
            else if unit == Self.unitPercent { rec.flexBasis = -1; rec.flexBasisPercent = CGFloat(value) }
            else { rec.flexBasis = max(0, toPt(value, unit: unit)); rec.flexBasisPercent = -1 }
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.propAbsLeft: rec.absLeft = toPt(value, unit: unit); markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.propAbsTop: rec.absTop = toPt(value, unit: unit); markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.propWrapItemWidth:
            (rec.view as? NsIosWrapLayout)?.setItemWidth(max(0, toPt(value, unit: unit)))
        case Self.propWrapItemHeight:
            (rec.view as? NsIosWrapLayout)?.setItemHeight(max(0, toPt(value, unit: unit)))
        case Self.propBorderWidth:
            let pt = max(0, toPt(value, unit: unit))
            rec.borderLeft = pt; rec.borderTop = pt; rec.borderRight = pt; rec.borderBottom = pt
            markDirty(rec, flag: Self.dirtyBg, inBatch: inBatch)
        case Self.propBorderRadius:
            let pt = max(0, toPt(value, unit: unit))
            rec.radiusTL = pt; rec.radiusTR = pt; rec.radiusBR = pt; rec.radiusBL = pt
            markDirty(rec, flag: Self.dirtyBg, inBatch: inBatch)
        case Self.propRotate: rec.rotateDeg = value.isFinite ? CGFloat(value) : 0; applyTransform(rec)
        case Self.propScaleX: rec.scaleX = value.isFinite ? CGFloat(value) : 1; applyTransform(rec)
        case Self.propScaleY: rec.scaleY = value.isFinite ? CGFloat(value) : 1; applyTransform(rec)
        case Self.propTranslateX: rec.translateX = toPt(value, unit: unit); applyTransform(rec)
        case Self.propTranslateY: rec.translateY = toPt(value, unit: unit); applyTransform(rec)
        case Self.propElevation:
            let el = max(0, toPt(value, unit: unit))
            rec.view.layer.shadowColor = UIColor.black.cgColor
            rec.view.layer.shadowOffset = CGSize(width: 0, height: el * 0.5)
            rec.view.layer.shadowRadius = el
            rec.view.layer.shadowOpacity = el > 0 ? 0.22 : 0
        default: break
        }
    }

    private func applyTransform(_ rec: StandardNodeRecord) {
        var t = CGAffineTransform.identity
        if rec.translateX != 0 || rec.translateY != 0 {
            t = t.translatedBy(x: rec.translateX, y: rec.translateY)
        }
        if rec.rotateDeg != 0 {
            t = t.rotated(by: rec.rotateDeg * .pi / 180)
        }
        if rec.scaleX != 1 || rec.scaleY != 1 {
            t = t.scaledBy(x: rec.scaleX, y: rec.scaleY)
        }
        rec.view.transform = t
    }

    public func setStyleEdgesF32(nodeId: Int32, propId: Int32, value: Float, edgeMask: Int32, inBatch: Bool) {
        guard let rec = nodes[nodeId] else {
            _ = universal?.setStyleEdgesF32(nodeId: nodeId, propId: propId, value: value, edgeMask: edgeMask, inBatch: inBatch)
            return
        }
        // Compat EdgeMask: bit0=L/TL, bit1=T/TR, bit2=R/BR, bit3=B/BL
        let mask = edgeMask == 0 ? 0x0F : edgeMask
        let pt = value.isFinite ? CGFloat(value) : 0
        switch propId {
        case Self.edgesMargin:
            if (mask & 1) != 0 { rec.marginLeft = pt }
            if (mask & 2) != 0 { rec.marginTop = pt }
            if (mask & 4) != 0 { rec.marginRight = pt }
            if (mask & 8) != 0 { rec.marginBottom = pt }
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.edgesPadding:
            let p = max(0, pt)
            if (mask & 1) != 0 { rec.padLeft = p }
            if (mask & 2) != 0 { rec.padTop = p }
            if (mask & 4) != 0 { rec.padRight = p }
            if (mask & 8) != 0 { rec.padBottom = p }
            markDirty(rec, flag: Self.dirtyPadding, inBatch: inBatch)
        case Self.edgesBorderWidth:
            let b = max(0, pt)
            if (mask & 1) != 0 { rec.borderLeft = b }
            if (mask & 2) != 0 { rec.borderTop = b }
            if (mask & 4) != 0 { rec.borderRight = b }
            if (mask & 8) != 0 { rec.borderBottom = b }
            markDirty(rec, flag: Self.dirtyBg, inBatch: inBatch)
        case Self.edgesBorderRadius:
            let r = max(0, pt)
            if (mask & 1) != 0 { rec.radiusTL = r }
            if (mask & 2) != 0 { rec.radiusTR = r }
            if (mask & 4) != 0 { rec.radiusBR = r }
            if (mask & 8) != 0 { rec.radiusBL = r }
            markDirty(rec, flag: Self.dirtyBg, inBatch: inBatch)
        default: break
        }
    }

    public func setStyleI32(nodeId: Int32, propId: Int32, value: Int32, inBatch: Bool) {
        guard let rec = nodes[nodeId] else {
            _ = universal?.setStyleI32(nodeId: nodeId, propId: propId, value: value, inBatch: inBatch)
            return
        }
        switch propId {
        case Self.propHorizontalAlignment:
            rec.horizontalAlignment = min(3, max(0, value))
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.propVerticalAlignment:
            rec.verticalAlignment = min(3, max(0, value))
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.propOrientation:
            if let stack = rec.view as? NsIosStackLayout { stack.setOrientation(value) }
            else if let wrap = rec.view as? NsIosWrapLayout { wrap.setOrientation(value) }
        case Self.propGridRow: rec.gridRow = max(0, Int(value)); markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.propGridCol: rec.gridCol = max(0, Int(value)); markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.propGridRowSpan: rec.gridRowSpan = max(1, Int(value)); markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.propGridColSpan: rec.gridColSpan = max(1, Int(value)); markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.propGridRowColPacked:
            rec.gridRow = Int(value & 0xFFFF)
            rec.gridCol = Int((UInt32(bitPattern: value) >> 16) & 0xFFFF)
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.propDock:
            rec.dock = min(3, max(0, value))
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.propStretchLastChild:
            (rec.view as? NsIosDockLayout)?.setStretchLastChild(value != 0)
        case Self.propFlexDirection:
            // Wire: 0=row, 1=row-reverse, 2=column, 3=column-reverse
            let mapped: Int32
            switch value {
            case 1: mapped = NsIosLayoutConstants.flexDirectionRowReverse
            case 2: mapped = NsIosLayoutConstants.flexDirectionColumn
            case 3: mapped = NsIosLayoutConstants.flexDirectionColumnReverse
            default: mapped = NsIosLayoutConstants.flexDirectionRow
            }
            (rec.view as? NsIosFlexboxLayout)?.setFlexDirection(mapped)
        case Self.propFlexWrap: (rec.view as? NsIosFlexboxLayout)?.setFlexWrap(value)
        case Self.propJustifyContent: (rec.view as? NsIosFlexboxLayout)?.setJustifyContent(value)
        case Self.propAlignItems: (rec.view as? NsIosFlexboxLayout)?.setAlignItems(value)
        case Self.propAlignContent: (rec.view as? NsIosFlexboxLayout)?.setAlignContent(value)
        case Self.propAlignSelf: rec.flexAlignSelf = value; markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.propFlexOrder: rec.flexOrder = Int(value); markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.propFlexWrapBefore: rec.flexWrapBefore = (value != 0); markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.propBorderColor: applyBorderColor(rec, argb: value, mask: 0x0F, inBatch: inBatch)
        case Self.propBorderColorLeft: applyBorderColor(rec, argb: value, mask: 1, inBatch: inBatch)
        case Self.propBorderColorTop: applyBorderColor(rec, argb: value, mask: 2, inBatch: inBatch)
        case Self.propBorderColorRight: applyBorderColor(rec, argb: value, mask: 4, inBatch: inBatch)
        case Self.propBorderColorBottom: applyBorderColor(rec, argb: value, mask: 8, inBatch: inBatch)
        case Self.propIsEnabled:
            let enabled = (value != 0)
            rec.view.isUserInteractionEnabled = enabled
            (rec.view as? UIControl)?.isEnabled = enabled
        case Self.propClipToOutline:
            rec.view.clipsToBounds = (value != 0)
        default: break
        }
    }

    private func applyBorderColor(_ rec: StandardNodeRecord, argb: Int32, mask: Int32, inBatch: Bool) {
        let c = NsIosColor.fromArgb(argb)
        let m = mask == 0 ? 0x0F : mask
        if (m & 1) != 0 { rec.borderColorLeft = c }
        if (m & 2) != 0 { rec.borderColorTop = c }
        if (m & 4) != 0 { rec.borderColorRight = c }
        if (m & 8) != 0 { rec.borderColorBottom = c }
        markDirty(rec, flag: Self.dirtyBg, inBatch: inBatch)
    }

    public func resetStyle(nodeId: Int32, inBatch: Bool) {
        guard let rec = nodes[nodeId] else {
            _ = universal?.resetStyle(nodeId: nodeId, inBatch: inBatch)
            return
        }
        rec.width = NsIosLayoutConstants.wrapContent; rec.height = NsIosLayoutConstants.wrapContent
        rec.widthPercent = -1; rec.heightPercent = -1
        rec.minWidth = 0; rec.minHeight = 0; rec.maxWidth = -1; rec.maxHeight = -1
        rec.maxWidthPercent = -1; rec.maxHeightPercent = -1
        rec.marginLeft = 0; rec.marginTop = 0; rec.marginRight = 0; rec.marginBottom = 0
        rec.padLeft = 0; rec.padTop = 0; rec.padRight = 0; rec.padBottom = 0
        rec.horizontalAlignment = NsIosLayoutConstants.alignStretch
        rec.verticalAlignment = NsIosLayoutConstants.alignStretch
        rec.gridRow = 0; rec.gridCol = 0; rec.gridRowSpan = 1; rec.gridColSpan = 1
        rec.dock = NsIosLayoutConstants.dockLeft; rec.absLeft = 0; rec.absTop = 0
        rec.flexGrow = 0; rec.flexShrink = 1; rec.flexBasis = -1; rec.flexBasisPercent = -1
        rec.flexAlignSelf = NsIosLayoutConstants.alignSelfAuto; rec.flexOrder = 1; rec.flexWrapBefore = false
        rec.bgColor = .clear
        rec.borderLeft = 0; rec.borderTop = 0; rec.borderRight = 0; rec.borderBottom = 0
        rec.borderColorLeft = .black; rec.borderColorTop = .black; rec.borderColorRight = .black; rec.borderColorBottom = .black
        rec.radiusTL = 0; rec.radiusTR = 0; rec.radiusBR = 0; rec.radiusBL = 0
        rec.rotateDeg = 0; rec.scaleX = 1; rec.scaleY = 1; rec.translateX = 0; rec.translateY = 0
        rec.view.transform = .identity
        rec.view.layer.shadowOpacity = 0
        markDirty(rec, flag: Self.dirtyLP | Self.dirtyPadding | Self.dirtyBg, inBatch: inBatch)
    }

    public func computeLayout(rootId: Int32, availableWidth: Float, availableHeight: Float) {
        guard let rec = nodes[rootId] else {
            _ = universal?.computeLayout(rootId: rootId, availableWidth: availableWidth, availableHeight: availableHeight)
            return
        }
        for r in dirtyNodes where r.dirtyFlags != 0 { flushRecord(r) }
        dirtyNodes.removeAll(keepingCapacity: true)
        let w = (availableWidth.isFinite && availableWidth > 0) ? CGFloat(availableWidth) : (rec.view.superview?.bounds.width ?? 0)
        let h = (availableHeight.isFinite && availableHeight > 0) ? CGFloat(availableHeight) : (rec.view.superview?.bounds.height ?? 0)
        let size = NsIosMeasureHelper.measureView(
            rec.view,
            widthSpec: w > 0 ? .exact(w) : .unspecified,
            heightSpec: h > 0 ? .exact(h) : .unspecified
        )
        let origin = rec.view.frame.origin
        rec.view.frame = CGRect(origin: origin, size: size)
        if let group = rec.view as? NsIosLegacyLayoutGroup {
            group.layoutChildren(width: size.width, height: size.height)
        }
        layoutDirty = false
    }

    public func getRect(nodeId: Int32) -> NsRect? {
        guard let v = nodes[nodeId]?.view else {
            return universal?.hasNodes == true ? universal?.getRect(nodeId) : nil
        }
        let f = v.frame
        return NsRect(x: Float(f.origin.x), y: Float(f.origin.y), width: Float(f.size.width), height: Float(f.size.height))
    }

    public func writeRectPt(nodeId: Int32, outRect: UnsafeMutablePointer<Float>) -> Bool {
        guard let v = getNativeView(nodeId: nodeId) else { return false }
        let f = v.frame
        outRect[0] = Float(f.origin.x)
        outRect[1] = Float(f.origin.y)
        outRect[2] = Float(f.size.width)
        outRect[3] = Float(f.size.height)
        return true
    }

    public func applyFrame(nodeId: Int32, x: Float, y: Float, width: Float, height: Float, inBatch: Bool) {
        if nodes[nodeId] == nil && universal?.hasNodes == true {
            _ = universal?.applyFrame(nodeId: nodeId, x: x, y: y, width: width, height: height, inBatch: inBatch)
        }
    }

    // MARK: - Widget Dispatch (0xB0..0xC2)

    public func dispatchWidgetProp(opcode: UInt8, nodeId: Int32, propId: Int32, arg0: Int32, arg1: Int32, inBatch: Bool) {
        guard let rec = nodes[nodeId] else {
            _ = universal?.dispatchWidgetProp(opcode: Int32(opcode), nodeId: nodeId, propId: propId, arg0: arg0, arg1: arg1, inBatch: inBatch)
            return
        }
        switch propId {
        case Self.wpropTextColor:
            let c = NsIosColor.fromArgb(arg0)
            if let lbl = rec.view as? UILabel { lbl.textColor = c }
            else if let btn = rec.view as? UIButton { btn.setTitleColor(c, for: .normal) }
            else if let tf = rec.view as? UITextField { tf.textColor = c }
            else if let tv = rec.view as? UITextView { tv.textColor = c }
            else if let sb = rec.view as? UISearchBar { sb.searchTextField.textColor = c }
        case Self.wpropFontSize:
            let sz = Float(bitPattern: UInt32(bitPattern: arg0))
            if sz.isFinite && sz > 0 {
                rec.fontSize = CGFloat(sz)
                markDirty(rec, flag: Self.dirtyFont, inBatch: inBatch)
            }
        case Self.wpropFontWeight:
            rec.fontBold = (arg0 == 1 || arg0 >= 600)
            markDirty(rec, flag: Self.dirtyFont, inBatch: inBatch)
        case Self.wpropFontStyle:
            rec.fontItalic = (arg0 == 1)
            markDirty(rec, flag: Self.dirtyFont, inBatch: inBatch)
        case Self.wpropTextAlignment:
            let align: NSTextAlignment
            switch arg0 {
            case 2: align = .center
            case 3: align = .right
            default: align = .left
            }
            if let lbl = rec.view as? UILabel { lbl.textAlignment = align }
            else if let tf = rec.view as? UITextField { tf.textAlignment = align }
            else if let tv = rec.view as? UITextView { tv.textAlignment = align }
        case Self.wpropTextWrap:
            guard let lbl = rec.view as? UILabel else { return }
            if arg0 != 0 {
                lbl.numberOfLines = rec.maxLines > 0 ? rec.maxLines : 0
                lbl.lineBreakMode = .byWordWrapping
            } else {
                lbl.numberOfLines = 1
                lbl.lineBreakMode = rec.lineBreakMode
            }
        case Self.wpropMaxLines:
            rec.maxLines = max(0, Int(arg0))
            (rec.view as? UILabel)?.numberOfLines = rec.maxLines
        case Self.wpropTapEnabled:
            applyTapEnabled(rec, arg0 != 0)
        case Self.wpropLetterSpacing:
            let ls = Float(bitPattern: UInt32(bitPattern: arg0))
            if ls.isFinite {
                rec.letterSpacing = CGFloat(ls)
                markDirty(rec, flag: Self.dirtyText, inBatch: inBatch)
            }
        case Self.wpropLineHeight:
            let lh = Float(bitPattern: UInt32(bitPattern: arg0))
            rec.lineHeight = lh.isFinite ? CGFloat(lh) : -1
            markDirty(rec, flag: Self.dirtyText, inBatch: inBatch)
        case Self.wpropTextDecoration:
            rec.textDecoration = arg0
            markDirty(rec, flag: Self.dirtyText, inBatch: inBatch)
        case Self.wpropTextTransform:
            rec.textTransform = arg0
            markDirty(rec, flag: Self.dirtyText, inBatch: inBatch)
        case Self.wpropScrollOrientation:
            if let sv = rec.view as? NsIosScrollView {
                rec.scrollOrientation = arg0 == NsIosLayoutConstants.orientationHorizontal
                    ? NsIosLayoutConstants.orientationHorizontal
                    : NsIosLayoutConstants.orientationVertical
                sv.orientation = rec.scrollOrientation
            }
        case Self.wpropImageStretch:
            guard let img = rec.view as? UIImageView else { return }
            switch arg0 {
            case 0: img.contentMode = .topLeft
            case 2: img.contentMode = .scaleAspectFill
            case 3: img.contentMode = .scaleToFill
            default: img.contentMode = .scaleAspectFit
            }
        case Self.wpropImageTintColor:
            guard let img = rec.view as? UIImageView else { return }
            if arg0 == 0 {
                rec.imageTintColor = nil
                img.tintColor = nil
                if let cur = img.image { img.image = cur.withRenderingMode(.alwaysOriginal) }
            } else {
                let c = NsIosColor.fromArgb(arg0)
                rec.imageTintColor = c
                img.tintColor = c
                if let cur = img.image { img.image = cur.withRenderingMode(.alwaysTemplate) }
            }
        case Self.wpropScrollBarVisible:
            let show = (arg0 != 0)
            rec.scrollBarVisible = show
            if let sv = rec.view as? UIScrollView {
                sv.showsVerticalScrollIndicator = show
                sv.showsHorizontalScrollIndicator = show
            }
        case Self.wpropIncludeFontPadding: break
        case Self.wpropLineSpacingExtra:
            let extra = Float(bitPattern: UInt32(bitPattern: arg0))
            rec.lineSpacingExtra = (extra.isFinite && extra > 0) ? CGFloat(extra) : 0
            markDirty(rec, flag: Self.dirtyText, inBatch: inBatch)
        case Self.wpropEllipsize:
            let mode: NSLineBreakMode
            switch arg0 {
            case 1: mode = .byTruncatingHead
            case 2: mode = .byTruncatingMiddle
            case 3: mode = .byTruncatingTail
            default: mode = .byClipping
            }
            rec.lineBreakMode = mode
            (rec.view as? UILabel)?.lineBreakMode = mode
        case Self.wpropHintColor:
            let c = NsIosColor.fromArgb(arg0)
            rec.hintColor = c
            if let tf = rec.view as? UITextField, let ph = tf.placeholder {
                tf.attributedPlaceholder = NSAttributedString(string: ph, attributes: [.foregroundColor: c])
            } else if let sb = rec.view as? UISearchBar, let ph = sb.placeholder {
                sb.searchTextField.attributedPlaceholder = NSAttributedString(string: ph, attributes: [.foregroundColor: c])
            }
        case Self.wpropSecure:
            rec.inputSecure = (arg0 != 0)
            (rec.view as? UITextField)?.isSecureTextEntry = rec.inputSecure
        case Self.wpropKeyboardType:
            rec.inputKeyboardType = arg0
            let kt = mapKeyboardType(arg0)
            if let tf = rec.view as? UITextField { tf.keyboardType = kt }
            else if let tv = rec.view as? UITextView { tv.keyboardType = kt }
        case Self.wpropEditable:
            let editable = (arg0 != 0)
            if let tf = rec.view as? UITextField { tf.isEnabled = editable }
            else if let tv = rec.view as? UITextView { tv.isEditable = editable }
        case Self.wpropMaxLength:
            ensureProxy(rec).maxLength = max(0, Int(arg0))
        case Self.wpropReturnKeyType:
            let rt: UIReturnKeyType
            switch arg0 {
            case 1: rt = .next
            case 2: rt = .go
            case 3: rt = .search
            case 4: rt = .send
            default: rt = .done
            }
            if let tf = rec.view as? UITextField { tf.returnKeyType = rt }
            else if let tv = rec.view as? UITextView { tv.returnKeyType = rt }
        case Self.wpropChecked:
            if let sw = rec.view as? UISwitch {
                let on = (arg0 != 0)
                if sw.isOn != on {
                    rec.suppressEvents = true
                    sw.setOn(on, animated: false)
                    rec.suppressEvents = false
                }
            }
        case Self.wpropOffBackgroundColor:
            if let sw = rec.view as? UISwitch {
                let c = NsIosColor.fromArgb(arg0)
                sw.tintColor = c
                sw.backgroundColor = c
                sw.layer.cornerRadius = 16
            }
        case Self.wpropSliderValue:
            let v = Float(bitPattern: UInt32(bitPattern: arg0))
            guard v.isFinite else { return }
            if let sl = rec.view as? UISlider {
                rec.sliderValue = v
                rec.suppressEvents = true
                sl.setValue(min(max(v, rec.sliderMin), rec.sliderMax), animated: false)
                rec.suppressEvents = false
            } else if let pv = rec.view as? UIProgressView {
                pv.progress = rec.progressMax > 0 ? min(1, max(0, v / rec.progressMax)) : 0
            }
        case Self.wpropSliderMin:
            let v = Float(bitPattern: UInt32(bitPattern: arg0))
            if v.isFinite, let sl = rec.view as? UISlider {
                rec.sliderMin = v
                sl.minimumValue = v
            }
        case Self.wpropSliderMax:
            let v = Float(bitPattern: UInt32(bitPattern: arg0))
            guard v.isFinite else { return }
            if let sl = rec.view as? UISlider {
                rec.sliderMax = max(rec.sliderMin, v)
                sl.maximumValue = rec.sliderMax
            } else if let pv = rec.view as? UIProgressView {
                rec.progressMax = max(0, v)
            }
        case Self.wpropBusy:
            if let ai = rec.view as? UIActivityIndicatorView {
                if arg0 != 0 { ai.isHidden = false; ai.startAnimating() }
                else { ai.stopAnimating(); ai.isHidden = true }
            }
        case Self.wpropScrollListenerEnabled:
            let enabled = (arg0 != 0)
            rec.scrollListenerEnabled = enabled
            if let sv = rec.view as? UIScrollView {
                sv.delegate = enabled ? ensureProxy(rec) : nil
            }
        case Self.wpropScrollTo:
            guard let sv = rec.view as? UIScrollView else { return }
            let isHoriz = (arg1 & 2) != 0
            let animated = (arg1 & 1) != 0
            let offset = CGPoint(x: isHoriz ? CGFloat(arg0) : sv.contentOffset.x,
                                 y: isHoriz ? sv.contentOffset.y : CGFloat(arg0))
            sv.setContentOffset(offset, animated: animated)
        case Self.wpropTextFieldBgColor:
            if let sb = rec.view as? UISearchBar {
                sb.searchTextField.backgroundColor = NsIosColor.fromArgb(arg0)
            }
        case Self.wpropColorTint:
            let c = NsIosColor.fromArgb(arg0)
            if let sw = rec.view as? UISwitch { sw.onTintColor = c }
            else if let sl = rec.view as? UISlider { sl.minimumTrackTintColor = c; sl.thumbTintColor = c }
            else if let pv = rec.view as? UIProgressView { pv.progressTintColor = c }
            else if let ai = rec.view as? UIActivityIndicatorView { ai.color = c }
        case Self.propBorderColor:
            applyBorderColor(rec, argb: arg0, mask: arg1, inBatch: inBatch)
        case Self.propGridRowColPacked:
            rec.gridRow = Int(arg0 & 0xFFFF)
            rec.gridCol = Int((UInt32(bitPattern: arg0) >> 16) & 0xFFFF)
            let rSpan = Int(arg1 & 0xFFFF)
            let cSpan = Int((UInt32(bitPattern: arg1) >> 16) & 0xFFFF)
            rec.gridRowSpan = rSpan > 0 ? rSpan : 1
            rec.gridColSpan = cSpan > 0 ? cSpan : 1
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        default: break
        }
    }

    public func dispatchWidgetStr(opcode: UInt8, nodeId: Int32, propId: Int32, value: String, inBatch: Bool) {
        guard let rec = nodes[nodeId] else {
            _ = universal?.dispatchWidgetStr(opcode: Int32(opcode), nodeId: nodeId, propId: propId, value: value, inBatch: inBatch)
            return
        }
        switch propId {
        case Self.wpropText:
            rec.rawText = value
            if let lbl = rec.view as? UILabel {
                lbl.text = transformText(value, mode: rec.textTransform)
                if rec.letterSpacing != 0 || rec.lineHeight >= 0 || rec.textDecoration != 0 || rec.lineSpacingExtra > 0 {
                    markDirty(rec, flag: Self.dirtyText, inBatch: inBatch)
                }
            } else if let btn = rec.view as? UIButton {
                btn.setTitle(transformText(value, mode: rec.textTransform), for: .normal)
            } else if let tf = rec.view as? UITextField, tf.text != value {
                rec.suppressEvents = true; tf.text = value; rec.suppressEvents = false
            } else if let tv = rec.view as? UITextView, tv.text != value {
                rec.suppressEvents = true; tv.text = value; rec.suppressEvents = false
            } else if let sb = rec.view as? UISearchBar, sb.text != value {
                rec.suppressEvents = true; sb.text = value; rec.suppressEvents = false
            }
        case Self.wpropFormattedText:
            rec.rawText = value
            if let lbl = rec.view as? UILabel {
                lbl.attributedText = buildFormattedText(value, defaultFont: lbl.font)
            }
        case Self.wpropFormattedSpansJson:
            if let lbl = rec.view as? UILabel {
                let attr = buildFormattedSpans(value, defaultFont: lbl.font)
                lbl.attributedText = attr
                rec.rawText = attr.string
            }
        case Self.wpropHint:
            if let tf = rec.view as? UITextField {
                if let hc = rec.hintColor {
                    tf.attributedPlaceholder = NSAttributedString(string: value, attributes: [.foregroundColor: hc])
                } else {
                    tf.placeholder = value
                }
            } else if let sb = rec.view as? UISearchBar {
                sb.placeholder = value
            }
        case Self.wpropGridRowsSpec:
            (rec.view as? NsIosGridLayout)?.setRows(value)
        case Self.wpropGridColsSpec:
            (rec.view as? NsIosGridLayout)?.setColumns(value)
        case Self.wpropFontFamily:
            rec.fontFamily = value.isEmpty ? nil : value
            markDirty(rec, flag: Self.dirtyFont, inBatch: inBatch)
        case Self.wpropImageSrc:
            if rec.lastImageSrc != value {
                rec.lastImageSrc = value
                markDirty(rec, flag: Self.dirtyImage, inBatch: inBatch)
            }
        default: break
        }
    }

    // MARK: - Flush Record

    private func flushRecord(_ rec: StandardNodeRecord) {
        let flags = rec.dirtyFlags
        rec.dirtyFlags = 0
        let v = rec.view

        if (flags & Self.dirtyPadding) != 0 {
            if let group = v as? NsIosLegacyLayoutGroup {
                group.setPadding(left: rec.padLeft, top: rec.padTop, right: rec.padRight, bottom: rec.padBottom)
            } else {
                let lp = v.nsLayoutParams
                lp.paddingLeft = rec.padLeft; lp.paddingTop = rec.padTop
                lp.paddingRight = rec.padRight; lp.paddingBottom = rec.padBottom
                v.setNeedsDisplay()
            }
        }

        if (flags & Self.dirtyBg) != 0 {
            let bs = v.nsBorderState ?? {
                let s = NsIosBorderState()
                v.nsBorderState = s
                return s
            }()
            bs.backgroundColor = rec.bgColor
            bs.borderLeft = rec.borderLeft; bs.borderTop = rec.borderTop
            bs.borderRight = rec.borderRight; bs.borderBottom = rec.borderBottom
            bs.colorLeft = rec.borderColorLeft; bs.colorTop = rec.borderColorTop
            bs.colorRight = rec.borderColorRight; bs.colorBottom = rec.borderColorBottom
            bs.radiusTL = rec.radiusTL; bs.radiusTR = rec.radiusTR
            bs.radiusBR = rec.radiusBR; bs.radiusBL = rec.radiusBL
            bs.apply(to: v)
        }

        if (flags & Self.dirtyFont) != 0 {
            let font = buildFont(size: rec.fontSize, bold: rec.fontBold, italic: rec.fontItalic, family: rec.fontFamily)
            if let lbl = v as? UILabel { lbl.font = font }
            else if let btn = v as? UIButton { btn.titleLabel?.font = font }
            else if let tf = v as? UITextField { tf.font = font }
            else if let tv = v as? UITextView { tv.font = font }
            else if let sb = v as? UISearchBar { sb.searchTextField.font = font }
        }

        if (flags & Self.dirtyText) != 0, let lbl = v as? UILabel, let raw = rec.rawText {
            let transformed = transformText(raw, mode: rec.textTransform)
            let needsAttr = rec.letterSpacing != 0 || rec.lineHeight >= 0 || rec.textDecoration != 0 || rec.lineSpacingExtra > 0
            if needsAttr {
                var attrs: [NSAttributedString.Key: Any] = [
                    .font: lbl.font as Any,
                    .foregroundColor: lbl.textColor as Any
                ]
                if rec.letterSpacing != 0 { attrs[.kern] = rec.letterSpacing * rec.fontSize }
                if (rec.textDecoration & 1) != 0 { attrs[.underlineStyle] = NSUnderlineStyle.single.rawValue }
                if (rec.textDecoration & 2) != 0 { attrs[.strikethroughStyle] = NSUnderlineStyle.single.rawValue }
                if rec.lineHeight >= 0 || rec.lineSpacingExtra > 0 {
                    let para = NSMutableParagraphStyle()
                    para.alignment = lbl.textAlignment
                    para.lineBreakMode = lbl.lineBreakMode
                    if rec.lineHeight >= 0 {
                        para.minimumLineHeight = rec.lineHeight
                        para.maximumLineHeight = rec.lineHeight
                    }
                    if rec.lineSpacingExtra > 0 { para.lineSpacing = rec.lineSpacingExtra }
                    attrs[.paragraphStyle] = para
                }
                lbl.attributedText = NSAttributedString(string: transformed, attributes: attrs)
            } else {
                lbl.text = transformed
            }
        }

        if (flags & Self.dirtyLP) != 0 {
            let lp = v.nsLayoutParams
            lp.width = rec.width; lp.height = rec.height
            lp.widthPercent = rec.widthPercent; lp.heightPercent = rec.heightPercent
            lp.minWidth = rec.minWidth; lp.minHeight = rec.minHeight
            lp.maxWidth = rec.maxWidth; lp.maxHeight = rec.maxHeight
            lp.maxWidthPercent = rec.maxWidthPercent; lp.maxHeightPercent = rec.maxHeightPercent
            lp.marginLeft = rec.marginLeft; lp.marginTop = rec.marginTop
            lp.marginRight = rec.marginRight; lp.marginBottom = rec.marginBottom
            lp.horizontalAlignment = rec.horizontalAlignment
            lp.verticalAlignment = rec.verticalAlignment
            lp.row = rec.gridRow; lp.col = rec.gridCol
            lp.rowSpan = rec.gridRowSpan; lp.colSpan = rec.gridColSpan
            lp.dock = rec.dock
            lp.left = rec.absLeft; lp.top = rec.absTop
            lp.flexGrow = rec.flexGrow; lp.flexShrink = rec.flexShrink
            lp.flexBasis = rec.flexBasis; lp.flexBasisPercent = rec.flexBasisPercent
            lp.flexAlignSelf = rec.flexAlignSelf
            lp.flexOrder = rec.flexOrder; lp.flexWrapBefore = rec.flexWrapBefore
            if let parent = v.superview as? NsIosLegacyLayoutGroup { parent.invalidateLayout() }
            else { v.superview?.setNeedsLayout() }
        }

        if (flags & Self.dirtyImage) != 0, let img = v as? UIImageView, let src = rec.lastImageSrc {
            applyImageSrc(img, src: src, rec: rec)
        }
    }

    // MARK: - Helpers

    private func mapKeyboardType(_ raw: Int32) -> UIKeyboardType {
        switch raw {
        case 1: return .numbersAndPunctuation
        case 2: return .phonePad
        case 3: return .numbersAndPunctuation
        case 4: return .URL
        case 5: return .emailAddress
        case 6: return .numberPad
        case 7: return .decimalPad
        default: return .default
        }
    }

    private func buildFont(size: CGFloat, bold: Bool, italic: Bool, family: String?) -> UIFont {
        let base: UIFont
        if let fam = family, !fam.isEmpty, let custom = UIFont(name: fam, size: size) {
            base = custom
        } else {
            base = UIFont.systemFont(ofSize: size, weight: bold ? .bold : .regular)
        }
        var traits: UIFontDescriptor.SymbolicTraits = []
        if bold { traits.insert(.traitBold) }
        if italic { traits.insert(.traitItalic) }
        if !traits.isEmpty, let desc = base.fontDescriptor.withSymbolicTraits(traits) {
            return UIFont(descriptor: desc, size: size)
        }
        return base
    }

    private func transformText(_ text: String, mode: Int32) -> String {
        switch mode {
        case 1: return text.capitalized
        case 2: return text.uppercased()
        case 3: return text.lowercased()
        default: return text
        }
    }

    private func buildFormattedText(_ value: String, defaultFont: UIFont) -> NSAttributedString {
        guard value.hasPrefix("\u{0001}") else {
            return NSAttributedString(string: value, attributes: [.font: defaultFont])
        }
        let body = String(value.dropFirst())
        guard let data = body.data(using: .utf8),
              let arr = try? JSONSerialization.jsonObject(with: data) as? [[Any]] else {
            return NSAttributedString(string: body, attributes: [.font: defaultFont])
        }
        let out = NSMutableAttributedString()
        for entry in arr {
            guard !entry.isEmpty else { continue }
            let str = (entry[0] as? String) ?? ""
            if str.isEmpty { continue }
            var attrs: [NSAttributedString.Key: Any] = [:]
            if entry.count > 1, let num = entry[1] as? NSNumber {
                attrs[.foregroundColor] = NsIosColor.fromArgb(num.int32Value)
            }
            let bold = entry.count > 2 && ((entry[2] as? NSNumber)?.intValue ?? 0) != 0
            let italic = entry.count > 3 && ((entry[3] as? NSNumber)?.intValue ?? 0) != 0
            let fs = (entry.count > 4 ? (entry[4] as? NSNumber)?.doubleValue : nil) ?? Double(defaultFont.pointSize)
            attrs[.font] = buildFont(size: CGFloat(fs > 0 ? fs : Double(defaultFont.pointSize)), bold: bold, italic: italic, family: nil)
            out.append(NSAttributedString(string: str, attributes: attrs))
        }
        return out
    }

    private func buildFormattedSpans(_ json: String, defaultFont: UIFont) -> NSAttributedString {
        guard !json.isEmpty,
              let data = json.data(using: .utf8),
              let arr = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]] else {
            return NSAttributedString(string: json, attributes: [.font: defaultFont])
        }
        let out = NSMutableAttributedString()
        for obj in arr {
            guard let text = obj["t"] as? String, !text.isEmpty else { continue }
            var attrs: [NSAttributedString.Key: Any] = [:]
            if let c = obj["c"] as? NSNumber { attrs[.foregroundColor] = NsIosColor.fromArgb(c.int32Value) }
            if let bg = obj["bg"] as? NSNumber { attrs[.backgroundColor] = NsIosColor.fromArgb(bg.int32Value) }
            let fs = (obj["fs"] as? NSNumber)?.doubleValue ?? Double(defaultFont.pointSize)
            var bold = false
            if let fw = obj["fw"] as? NSNumber { bold = fw.intValue == 1 || fw.intValue >= 600 }
            else if let fws = obj["fw"] as? String {
                let l = fws.lowercased()
                bold = l == "bold" || l == "semibold" || l == "extrabold" || l == "black" || ((Int(l) ?? 0) >= 600)
            }
            var italic = false
            if let fi = obj["fi"] as? NSNumber { italic = fi.intValue != 0 }
            else if let fis = obj["fi"] as? String { italic = fis.lowercased() == "italic" || fis.lowercased() == "true" || fis == "1" }
            let family = obj["ff"] as? String
            attrs[.font] = buildFont(size: CGFloat(fs > 0 ? fs : Double(defaultFont.pointSize)), bold: bold, italic: italic, family: family)
            if let td = obj["td"] as? NSNumber {
                let bits = td.intValue
                if (bits & 1) != 0 { attrs[.underlineStyle] = NSUnderlineStyle.single.rawValue }
                if (bits & 2) != 0 { attrs[.strikethroughStyle] = NSUnderlineStyle.single.rawValue }
            } else if let tds = obj["td"] as? String {
                if tds.lowercased().contains("underline") { attrs[.underlineStyle] = NSUnderlineStyle.single.rawValue }
                if tds.lowercased().contains("line-through") { attrs[.strikethroughStyle] = NSUnderlineStyle.single.rawValue }
            }
            out.append(NSAttributedString(string: text, attributes: attrs))
        }
        return out
    }

    private func applyImageSrc(_ img: UIImageView, src: String, rec: StandardNodeRecord) {
        let trimmed = src.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            NsIosHttpHelper.shared.cancelLoad(for: img)
            img.image = nil
            return
        }
        if trimmed.hasPrefix("http://") || trimmed.hasPrefix("https://") {
            let hintW = rec.width > 0 ? rec.width : img.bounds.width
            let hintH = rec.height > 0 ? rec.height : img.bounds.height
            let scale = max(1, host?.scale ?? Float(UIScreen.main.scale))
            let hintWPx = hintW > 0 ? Int32((Float(hintW) * scale).rounded()) : 0
            let hintHPx = hintH > 0 ? Int32((Float(hintH) * scale).rounded()) : 0
            NsIosHttpHelper.shared.loadImage(into: img, url: trimmed, hintWidthPx: hintWPx, hintHeightPx: hintHPx)
            return
        }
        NsIosHttpHelper.shared.cancelLoad(for: img)
        let loaded: UIImage?
        if trimmed.hasPrefix("res://") {
            loaded = UIImage(named: String(trimmed.dropFirst(6)))
        } else if trimmed.hasPrefix("data:"), let comma = trimmed.firstIndex(of: ","),
                  let data = Data(base64Encoded: String(trimmed[trimmed.index(after: comma)...]), options: .ignoreUnknownCharacters) {
            loaded = UIImage(data: data)
        } else if trimmed.hasPrefix("file://") || trimmed.hasPrefix("/") {
            let path = trimmed.hasPrefix("file://") ? String(trimmed.dropFirst(7)) : trimmed
            loaded = UIImage(contentsOfFile: path)
        } else {
            loaded = nil
        }
        if let tint = rec.imageTintColor, let image = loaded {
            img.tintColor = tint
            img.image = image.withRenderingMode(.alwaysTemplate)
        } else {
            img.image = loaded
        }
    }

    // MARK: - Diagnostics

    public func verifyRenderedNodes() -> NsBackendVerifyResult {
        let hasUniv = universal?.hasNodes == true
        if nodes.isEmpty && hasUniv, let u = universal {
            return u.verifyRenderedNodes()
        }
        var hasView = false
        var hasText = false
        var anyImage = false
        var hasImage = false
        for rec in nodes.values {
            let r = rec.view.frame
            if r.width < 0 || r.height < 0 {
                return NsBackendVerifyResult(valid: false, hasView: false, hasText: false, anyImage: false, hasImage: false)
            }
            if rec.view.nsIsCollapsed || (r.width <= 0 && r.height <= 0) { continue }
            switch rec.widgetOpcode {
            case Self.opLabel: hasText = hasText || !(rec.rawText?.isEmpty ?? true)
            case Self.opButton:
                hasView = true
                if !(rec.rawText?.isEmpty ?? true) { hasText = true }
            case Self.opImage:
                anyImage = true
                hasImage = hasImage || !(rec.lastImageSrc?.isEmpty ?? true)
            default: hasView = true
            }
        }
        if hasUniv, let u = universal {
            let ur = u.verifyRenderedNodes()
            if !ur.valid { return NsBackendVerifyResult(valid: false, hasView: false, hasText: false, anyImage: false, hasImage: false) }
            hasView = hasView || ur.hasView
            hasText = hasText || ur.hasText
            anyImage = anyImage || ur.anyImage
            hasImage = hasImage || ur.hasImage
        }
        return NsBackendVerifyResult(valid: true, hasView: hasView, hasText: hasText, anyImage: anyImage, hasImage: hasImage)
    }

    public func collectNodeSnapshots(into out: inout [NsNodeSnapshot]) {
        for rec in nodes.values {
            let f = rec.view.frame
            out.append(NsNodeSnapshot(
                nodeId: rec.nodeId,
                backendName: backendName,
                widgetOpcode: UInt8(truncatingIfNeeded: rec.widgetOpcode),
                view: rec.view,
                rect: NsRect(x: Float(f.origin.x), y: Float(f.origin.y), width: Float(f.size.width), height: Float(f.size.height)),
                text: rec.rawText,
                src: rec.lastImageSrc
            ))
        }
        if let u = universal, u.hasNodes {
            u.collectNodeSnapshots(&out)
        }
    }
}
#endif
