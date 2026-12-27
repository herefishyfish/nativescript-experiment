#if canImport(UIKit)
import Foundation
import QuartzCore
import UIKit
import NsExperimentIosRuntime

/// Single-responsibility helper owned by `NsIosStandardBackend` executing universal
/// `@ns-experiment/kernel` widgets (`0xA0..0xAC`), canonical `StyleProp` (1..33), and
/// universal CSS string props (100..112) on pure UIKit views with ZERO Mason dependency.
internal final class NsIosStandardUniversalAdapter {
    static let universalMin: Int32 = 0xA0
    static let universalMax: Int32 = 0xAC

    // Universal widget opcodes
    static let opWidgetView: Int32 = 0xA0
    static let opWidgetText: Int32 = 0xA1
    static let opWidgetImage: Int32 = 0xA2
    static let opWidgetScroll: Int32 = 0xA3
    static let opWidgetInput: Int32 = 0xA4
    static let opWidgetButton: Int32 = 0xAA
    static let opWidgetSwitch: Int32 = 0xAB
    static let opWidgetSlider: Int32 = 0xAC

    // Host opcodes (0x60..0x66)
    private static let opHostSetBgColor: Int32 = 0x60
    private static let opHostSetOpacity: Int32 = 0x61
    private static let opHostSetVisibility: Int32 = 0x62
    private static let opHostSetClip: Int32 = 0x63
    private static let opHostAdoptView: Int32 = 0x66

    // Universal CSS string prop IDs (100..112)
    static let strPropGridTemplateColumns: Int32 = 100
    static let strPropGridTemplateRows: Int32 = 101
    static let strPropGridColumn: Int32 = 102
    static let strPropGridRow: Int32 = 103
    static let strPropBoxShadow: Int32 = 104
    static let strPropBackground: Int32 = 105
    static let strPropBorderRadius: Int32 = 106
    static let strPropBorder: Int32 = 107
    static let strPropOverflowX: Int32 = 108
    static let strPropOverflowY: Int32 = 109
    static let strPropGridAutoFlow: Int32 = 110
    static let strPropGridAutoRows: Int32 = 111
    static let strPropGridAutoColumns: Int32 = 112
    static let strPropCornerShape: Int32 = 113

    // Input widget prop IDs (0xA4)
    private static let inputPropText: Int32 = 1
    private static let inputPropHint: Int32 = 2
    private static let inputPropKeyboardType: Int32 = 3
    private static let inputPropSecure: Int32 = 4
    private static let inputPropEditable: Int32 = 5
    private static let inputPropMaxLength: Int32 = 6
    private static let inputPropFocus: Int32 = 7
    private static let inputPropFontSize: Int32 = 8
    private static let inputPropColor: Int32 = 9
    private static let inputPropHintColor: Int32 = 10

    // Switch widget prop IDs (0xAB)
    private static let switchPropChecked: Int32 = 1
    private static let switchPropEnabled: Int32 = 2
    private static let switchPropColor: Int32 = 3
    private static let switchPropOffColor: Int32 = 4

    // Slider widget prop IDs (0xAC)
    private static let sliderPropValue: Int32 = 1
    private static let sliderPropMinValue: Int32 = 2
    private static let sliderPropMaxValue: Int32 = 3
    private static let sliderPropStep: Int32 = 4
    private static let sliderPropEnabled: Int32 = 5
    private static let sliderPropColor: Int32 = 6
    private static let sliderPropTrackColor: Int32 = 7

    // Canonical StyleProp IDs
    private static let styleDisplay: Int32 = 1
    private static let styleFlexDirection: Int32 = 2
    private static let styleFlexWrap: Int32 = 3
    private static let styleJustifyContent: Int32 = 4
    private static let styleAlignItems: Int32 = 5
    private static let styleAlignSelf: Int32 = 6
    private static let stylePositionType: Int32 = 7

    private static let styleWidth: Int32 = 10
    private static let styleHeight: Int32 = 11
    private static let styleMinWidth: Int32 = 12
    private static let styleMinHeight: Int32 = 13
    private static let styleMaxWidth: Int32 = 14
    private static let styleMaxHeight: Int32 = 15
    private static let styleFlexGrow: Int32 = 16
    private static let styleFlexShrink: Int32 = 17
    private static let styleFlexBasis: Int32 = 18
    private static let styleGap: Int32 = 19
    private static let styleRowGap: Int32 = 20
    private static let styleColumnGap: Int32 = 21
    private static let styleAspectRatio: Int32 = 22

    private static let styleMargin: Int32 = 30
    private static let stylePadding: Int32 = 31
    private static let styleBorder: Int32 = 32
    private static let styleInset: Int32 = 33

    // StyleUnit values
    private static let unitAuto: Int32 = 0
    private static let unitPoints: Int32 = 1
    private static let unitPercent: Int32 = 2

    // DisplayMode values
    private static let displayFlex: Int32 = 0
    private static let displayBlock: Int32 = 1
    private static let displayNone: Int32 = 2
    private static let displayGrid: Int32 = 3
    private static let displayInlineGrid: Int32 = 7

    // Dirty bitmask
    private static let dirtyLP = 1 << 0
    private static let dirtyPadding = 1 << 1
    private static let dirtyBg = 1 << 2
    private static let dirtyFont = 1 << 3

    private final class ControlProxy: NSObject, UITextFieldDelegate {
        weak var adapter: NsIosStandardUniversalAdapter?
        weak var record: UniversalNodeRecord?
        var tapGesture: UITapGestureRecognizer?
        var maxLength: Int = 0

        @objc func handleTap() {
            guard let adapter = adapter, let rec = record else { return }
            adapter.host.emitNodeEvent(nodeId: rec.nodeId, eventName: "tap")
        }

        @objc func handleTextChanged(_ field: UITextField) {
            guard let adapter = adapter, let rec = record, !rec.suppressEvents else { return }
            let next = field.text ?? ""
            rec.lastText = next
            adapter.host.emitNodeValueEvent(nodeId: rec.nodeId, eventName: "textChange", value: next)
        }

        func textFieldShouldReturn(_ textField: UITextField) -> Bool {
            guard let adapter = adapter, let rec = record, !rec.suppressEvents else { return true }
            adapter.host.emitNodeValueEvent(nodeId: rec.nodeId, eventName: "returnPress", value: textField.text ?? "")
            return true
        }

        func textField(_ textField: UITextField, shouldChangeCharactersIn range: NSRange, replacementString string: String) -> Bool {
            guard maxLength > 0 else { return true }
            let current = (textField.text ?? "") as NSString
            let updated = current.replacingCharacters(in: range, with: string)
            return updated.count <= maxLength
        }

        @objc func handleSwitchChanged(_ sw: UISwitch) {
            guard let adapter = adapter, let rec = record, !rec.suppressEvents else { return }
            adapter.host.emitNodeValueEvent(nodeId: rec.nodeId, eventName: "checkedChange", value: sw.isOn ? "true" : "false")
        }

        @objc func handleSliderChanged(_ slider: UISlider) {
            guard let adapter = adapter, let rec = record, !rec.suppressEvents else { return }
            let raw = slider.value
            let value: Float
            if rec.sliderStep > 0 {
                let snapped = rec.sliderMin + ((raw - rec.sliderMin) / rec.sliderStep).rounded() * rec.sliderStep
                value = min(max(snapped, rec.sliderMin), rec.sliderMax)
            } else {
                value = min(max(raw, rec.sliderMin), rec.sliderMax)
            }
            rec.sliderValue = value
            let rounded = value.rounded()
            let formatted = abs(value - rounded) < 0.0001 ? String(Int(rounded)) : String(format: "%.2f", value)
            adapter.host.emitNodeValueEvent(nodeId: rec.nodeId, eventName: "valueChange", value: formatted)
        }
    }

    private final class UniversalNodeRecord {
        let nodeId: Int32
        let widgetOpcode: Int32
        var view: UIView
        var dirtyFlags: Int = 0
        var scrollContent: NsIosFlexboxLayout?
        var scrollHorizontal = false
        var overflowX = "visible"
        var overflowY = "visible"

        var displayMode: Int32 = NsIosStandardUniversalAdapter.displayFlex
        var hostVisibility: NsIosVisibility = .visible
        var baseOpacity: CGFloat = 1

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
        var padLeft: CGFloat = 0
        var padTop: CGFloat = 0
        var padRight: CGFloat = 0
        var padBottom: CGFloat = 0
        var aspectRatio: CGFloat = -1

        var flexDirection: Int32 = NsIosLayoutConstants.flexDirectionColumn
        var flexWrap: Int32 = NsIosLayoutConstants.flexWrapNoWrap
        var justifyContent: Int32 = NsIosLayoutConstants.justifyFlexStart
        var alignItems: Int32 = NsIosLayoutConstants.alignItemsStretch
        var rowGap: CGFloat = 0
        var columnGap: CGFloat = 0

        var flexGrow: CGFloat = 0
        var flexShrink: CGFloat = 1
        var flexBasis: CGFloat = -1
        var flexBasisPercent: CGFloat = -1
        var flexAlignSelf: Int32 = NsIosLayoutConstants.alignSelfAuto

        var positionAbsolute = false
        var insetLeft: CGFloat = .nan
        var insetTop: CGFloat = .nan
        var insetRight: CGFloat = .nan
        var insetBottom: CGFloat = .nan

        var gridTemplateCols: String?
        var gridTemplateRows: String?
        var gridAutoFlowCol = false
        var gridAutoRows: String?
        var gridAutoCols: String?
        var explicitGridRow: Int = -1
        var explicitGridCol: Int = -1
        var gridRowSpan: Int = 1
        var gridColSpan: Int = 1

        var bgColor: UIColor?
        var bgGradientColors: [CGColor]?
        var bgGradientStart = CGPoint(x: 0.5, y: 0)
        var bgGradientEnd = CGPoint(x: 0.5, y: 1)
        var borderLeft: CGFloat = 0
        var borderTop: CGFloat = 0
        var borderRight: CGFloat = 0
        var borderBottom: CGFloat = 0
        var borderColor: UIColor = .black
        var radiusTL: CGFloat = 0
        var radiusTR: CGFloat = 0
        var radiusBR: CGFloat = 0
        var radiusBL: CGFloat = 0
        var cornerCurveContinuous: Bool = false

        var lastText: String?
        var lastImageSrc: String?
        var fontWeight: Int = 400
        var fontSize: CGFloat = 14
        var suppressEvents = false
        var inputKeyboardType: Int32 = 0
        var inputSecure = false
        var inputHintColor: UIColor = UIColor(red: 0.58, green: 0.64, blue: 0.72, alpha: 1)
        var sliderMin: Float = 0
        var sliderMax: Float = 100
        var sliderStep: Float = 1
        var sliderValue: Float = 0

        var adoptedView: UIView?
        var placeholderView: UIView?
        var controlProxy: ControlProxy?
        var isClickable = false
        var hasNativeLayout = false

        init(nodeId: Int32, widgetOpcode: Int32, view: UIView) {
            self.nodeId = nodeId
            self.widgetOpcode = widgetOpcode
            self.view = view
        }
    }

    private let host: NsIosBackendHost
    private let backendName: String
    private var nodes: [Int32: UniversalNodeRecord] = [:]
    private var dirtyNodes: [UniversalNodeRecord] = []
    private var inBatch = false
    private(set) var layoutDirty = false
    private var rootNodeId: Int32 = 0
    private var lastRootWidth: CGFloat = -1
    private var lastRootHeight: CGFloat = -1

    init(host: NsIosBackendHost, backendName: String) {
        self.host = host
        self.backendName = backendName
    }

    var hasNodes: Bool { !nodes.isEmpty }
    var nodeCount: Int { nodes.count }
    func containsNode(_ nodeId: Int32) -> Bool { nodes[nodeId] != nil }
    func getNativeView(_ nodeId: Int32) -> UIView? { nodes[nodeId]?.view }
    func getContainerView(_ nodeId: Int32) -> UIView? {
        guard let rec = nodes[nodeId] else { return nil }
        return rec.scrollContent ?? rec.view
    }

    func markLayoutDirty() { layoutDirty = true }

    func onRootNodeAttached(_ nodeId: Int32) {
        rootNodeId = nodeId
        layoutDirty = true
    }

    func onBatchBegin() {
        inBatch = true
        dirtyNodes.removeAll(keepingCapacity: true)
    }

    func onBatchEnd() {
        flushAllDirty()
        inBatch = false
    }

    private func markDirty(_ rec: UniversalNodeRecord, flag: Int, inBatch: Bool) {
        if inBatch || self.inBatch {
            if rec.dirtyFlags == 0 { dirtyNodes.append(rec) }
            rec.dirtyFlags |= flag
        } else {
            rec.dirtyFlags |= flag
            flushRecord(rec)
        }
    }

    private func flushAllDirty() {
        guard !dirtyNodes.isEmpty else { return }
        for rec in dirtyNodes where rec.dirtyFlags != 0 {
            flushRecord(rec)
        }
        dirtyNodes.removeAll(keepingCapacity: true)
    }

    // MARK: - View Lifecycle

    func createView(nodeId: Int32, opcode op: Int32, flags: Int32, inBatch: Bool) -> UIView? {
        guard nodeId != 0 else { return nil }
        if let existing = nodes[nodeId] { return existing.view }
        _ = flags

        let rec: UniversalNodeRecord
        switch op {
        case Self.opWidgetText:
            let lbl = UILabel()
            lbl.numberOfLines = 0
            lbl.textAlignment = .left
            lbl.font = UIFont.systemFont(ofSize: 14)
            lbl.textColor = .black
            rec = UniversalNodeRecord(nodeId: nodeId, widgetOpcode: op, view: lbl)
            rec.displayMode = Self.displayBlock
        case Self.opWidgetImage:
            let img = UIImageView()
            img.contentMode = .scaleAspectFit
            img.clipsToBounds = true
            rec = UniversalNodeRecord(nodeId: nodeId, widgetOpcode: op, view: img)
            rec.displayMode = Self.displayBlock
        case Self.opWidgetScroll:
            let content = NsIosFlexboxLayout()
            content.setFlexDirection(NsIosLayoutConstants.flexDirectionColumn)
            content.setAlignItems(NsIosLayoutConstants.alignItemsStretch)
            let scroll = NsIosScrollView()
            scroll.orientation = NsIosLayoutConstants.orientationVertical
            scroll.showsVerticalScrollIndicator = true
            scroll.showsHorizontalScrollIndicator = false
            scroll.addSubview(content)
            rec = UniversalNodeRecord(nodeId: nodeId, widgetOpcode: op, view: scroll)
            rec.scrollContent = content
            rec.overflowX = "hidden"
            rec.overflowY = "scroll"
            rec.flexShrink = 1
        case Self.opWidgetButton:
            let lbl = UILabel()
            lbl.numberOfLines = 0
            lbl.textAlignment = .center
            lbl.isUserInteractionEnabled = true
            lbl.font = UIFont.systemFont(ofSize: 14)
            lbl.textColor = .black
            rec = UniversalNodeRecord(nodeId: nodeId, widgetOpcode: op, view: lbl)
        case Self.opWidgetInput:
            let tf = UITextField()
            tf.textColor = NsIosColor.fromArgb(Int32(bitPattern: 0xFFF8FAFC))
            tf.font = UIFont.systemFont(ofSize: 15)
            tf.returnKeyType = .done
            tf.autocorrectionType = .no
            rec = UniversalNodeRecord(nodeId: nodeId, widgetOpcode: op, view: tf)
            rec.displayMode = Self.displayBlock
            rec.height = 46
            rec.minHeight = 36
            rec.fontSize = 15
            rec.padLeft = 12; rec.padRight = 12; rec.padTop = 4; rec.padBottom = 4
        case Self.opWidgetSwitch:
            let sw = UISwitch()
            rec = UniversalNodeRecord(nodeId: nodeId, widgetOpcode: op, view: sw)
            rec.displayMode = Self.displayBlock
            rec.width = 51
            rec.height = 31
        case Self.opWidgetSlider:
            let slider = UISlider()
            slider.minimumValue = 0
            slider.maximumValue = 100
            slider.value = 0
            let tint = NsIosColor.fromArgb(Int32(bitPattern: 0xFF00B894))
            slider.minimumTrackTintColor = tint
            slider.maximumTrackTintColor = NsIosColor.fromArgb(Int32(bitPattern: 0xFF334155))
            rec = UniversalNodeRecord(nodeId: nodeId, widgetOpcode: op, view: slider)
            rec.displayMode = Self.displayBlock
            rec.flexShrink = 1
            rec.height = 36
            rec.minWidth = 80
        default:
            let flex = NsIosFlexboxLayout()
            flex.setFlexDirection(NsIosLayoutConstants.flexDirectionColumn)
            flex.setAlignItems(NsIosLayoutConstants.alignItemsStretch)
            rec = UniversalNodeRecord(nodeId: nodeId, widgetOpcode: op, view: flex)
        }

        rec.view.tag = Int(nodeId)
        wireControlListeners(rec)
        nodes[nodeId] = rec
        layoutDirty = true
        markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        return rec.view
    }

    func destroyView(_ nodeId: Int32) -> Bool {
        guard let rec = nodes.removeValue(forKey: nodeId) else { return false }
        rec.dirtyFlags = 0
        rec.suppressEvents = true
        layoutDirty = true
        if let proxy = rec.controlProxy, let tap = proxy.tapGesture {
            rec.view.removeGestureRecognizer(tap)
            proxy.tapGesture = nil
        }
        if let img = rec.view as? UIImageView {
            NsIosHttpHelper.shared.cancelLoad(for: img)
        }
        rec.view.removeFromSuperview()
        rec.scrollContent?.removeFromSuperview()
        rec.scrollContent = nil
        rec.adoptedView = nil
        rec.placeholderView = nil
        rec.controlProxy = nil
        if rootNodeId == nodeId { rootNodeId = 0 }
        return true
    }

    func attachChild(parentId: Int32, childId: Int32, index: Int32) -> Bool {
        guard let parentRec = nodes[parentId], let childRec = nodes[childId] else { return false }
        let parentView = parentRec.scrollContent ?? parentRec.view
        let childView = childRec.view
        guard parentView !== childView else { return true }
        layoutDirty = true
        attachView(childView, to: parentView, index: Int(index))
        markDirty(childRec, flag: Self.dirtyLP, inBatch: inBatch)
        return true
    }

    func detachChild(parentId: Int32, childId: Int32) -> Bool {
        guard let parentRec = nodes[parentId], let childRec = nodes[childId] else { return false }
        if childRec.view.superview === (parentRec.scrollContent ?? parentRec.view) {
            childRec.view.removeFromSuperview()
            layoutDirty = true
        }
        return true
    }

    func attachExternalChild(parentId: Int32, childView: UIView, index: Int32) -> Bool {
        guard let parentRec = nodes[parentId] else { return false }
        let parentView = parentRec.scrollContent ?? parentRec.view
        guard parentView !== childView else { return true }
        layoutDirty = true
        attachView(childView, to: parentView, index: Int(index))
        return true
    }

    func detachExternalChild(parentId: Int32, childView: UIView) -> Bool {
        guard let parentRec = nodes[parentId] else { return false }
        if childView.superview === (parentRec.scrollContent ?? parentRec.view) {
            childView.removeFromSuperview()
            layoutDirty = true
        }
        return true
    }

    func onChildAttachedToUniversalParent(_ childId: Int32) {
        guard let rec = nodes[childId] else { return }
        markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
    }

    private func attachView(_ child: UIView, to parent: UIView, index: Int) {
        child.removeFromSuperview()
        if index < 0 || index >= parent.subviews.count {
            parent.addSubview(child)
        } else {
            parent.insertSubview(child, at: index)
        }
        parent.setNeedsLayout()
    }

    // MARK: - Accessibility & Clickability

    func onVoiceOverChanged(enabled: Bool) {
        guard enabled else { return }
        for rec in nodes.values {
            host.applyAccessibilityIfNeeded(nodeId: rec.nodeId, view: rec.view)
        }
    }

    func onNodeClickableChanged(nodeId: Int32, clickable: Bool) -> Bool {
        guard let rec = nodes[nodeId] else { return false }
        applyTapEnabled(rec, clickable)
        return true
    }

    private func ensureProxy(_ rec: UniversalNodeRecord) -> ControlProxy {
        if let p = rec.controlProxy { return p }
        let p = ControlProxy()
        p.adapter = self
        p.record = rec
        rec.controlProxy = p
        return p
    }

    private func applyTapEnabled(_ rec: UniversalNodeRecord, _ enabled: Bool) {
        rec.isClickable = enabled
        let view = rec.view
        if enabled {
            view.isUserInteractionEnabled = true
            let proxy = ensureProxy(rec)
            if proxy.tapGesture == nil {
                let tap = UITapGestureRecognizer(target: proxy, action: #selector(ControlProxy.handleTap))
                view.addGestureRecognizer(tap)
                proxy.tapGesture = tap
            }
        } else if let tap = rec.controlProxy?.tapGesture {
            view.removeGestureRecognizer(tap)
            rec.controlProxy?.tapGesture = nil
        }
    }

    // MARK: - Host Opcodes (0x60..0x66)

    func dispatchHostOp(opcode: Int32, propId: Int32, nodeId: Int32, arg0: Int32, arg1: Int32, inBatch: Bool) -> Bool {
        _ = propId; _ = arg1
        guard let rec = nodes[nodeId] else { return false }
        switch opcode & 0xFF {
        case Self.opHostAdoptView:
            adoptHostedView(rec, handle: arg0, inBatch: inBatch)
        case Self.opHostSetBgColor:
            rec.bgGradientColors = nil
            rec.bgColor = NsIosColor.fromRgba(UInt32(bitPattern: arg0))
            markDirty(rec, flag: Self.dirtyBg, inBatch: inBatch)
        case Self.opHostSetOpacity:
            let alpha = min(1, max(0, CGFloat(Float(bitPattern: UInt32(bitPattern: arg0)))))
            rec.baseOpacity = alpha
            rec.view.alpha = alpha
        case Self.opHostSetVisibility:
            layoutDirty = true
            let vis: NsIosVisibility
            switch arg0 {
            case 1: vis = .hidden
            case 2: vis = .collapsed
            default: vis = .visible
            }
            rec.hostVisibility = vis
            rec.view.nsVisibility = (rec.displayMode == Self.displayNone) ? .collapsed : vis
            if !inBatch { rec.view.superview?.setNeedsLayout() }
        case Self.opHostSetClip:
            layoutDirty = true
            rec.view.clipsToBounds = (arg0 != 0)
        default:
            break
        }
        return true
    }

    private func adoptHostedView(_ rec: UniversalNodeRecord, handle: Int32, inBatch: Bool) {
        let hosted = handle == 0 ? nil : host.takeHostedView(handle: handle)
        guard let newHosted = hosted else {
            guard let oldAdopted = rec.adoptedView else { return }
            let placeholder = rec.placeholderView ?? {
                let f = NsIosFlexboxLayout()
                f.setFlexDirection(NsIosLayoutConstants.flexDirectionColumn)
                return f
            }()
            swapNodeView(rec, oldView: oldAdopted, newView: placeholder, reparentChildren: false, inBatch: inBatch)
            rec.adoptedView = nil
            return
        }
        guard rec.view !== newHosted else { return }
        if rec.placeholderView == nil { rec.placeholderView = rec.view }
        let oldView = rec.view
        rec.adoptedView = newHosted
        swapNodeView(rec, oldView: oldView, newView: newHosted, reparentChildren: false, inBatch: inBatch)
    }

    // MARK: - Widget Props (0xA0..0xAC)

    func dispatchWidgetProp(opcode: Int32, nodeId: Int32, propId: Int32, arg0: Int32, arg1: Int32, inBatch: Bool) -> Bool {
        _ = arg1
        guard let rec = nodes[nodeId] else { return false }
        let op = opcode & 0xFF
        switch op {
        case Self.opWidgetView:
            applyViewNumericStyleProp(rec, propId: propId, arg0: arg0, inBatch: inBatch)
        case Self.opWidgetScroll:
            if propId == 1 && (arg0 == 1 || arg0 == 2) {
                applyScrollOrientation(rec, horizontal: true, inBatch: inBatch)
            } else if propId == 1 && arg0 == 0 && rec.scrollHorizontal {
                applyScrollOrientation(rec, horizontal: false, inBatch: inBatch)
            } else {
                applyViewNumericStyleProp(rec, propId: propId, arg0: arg0, inBatch: inBatch)
            }
        case Self.opWidgetText, Self.opWidgetButton:
            guard let lbl = rec.view as? UILabel else { return true }
            switch propId {
            case 2: // FONT_SIZE
                layoutDirty = true
                rec.fontSize = max(1, CGFloat(Float(bitPattern: UInt32(bitPattern: arg0))))
                markDirty(rec, flag: Self.dirtyFont, inBatch: inBatch)
            case 3: // COLOR (0xRRGGBBAA)
                lbl.textColor = NsIosColor.fromRgba(UInt32(bitPattern: arg0))
            case 4: // TEXT_ALIGN
                switch arg0 {
                case 1: lbl.textAlignment = .center
                case 2: lbl.textAlignment = .right
                default: lbl.textAlignment = .left
                }
            case 5: // MAX_LINES
                layoutDirty = true
                let lines = max(0, Int(arg0))
                lbl.numberOfLines = lines
                lbl.lineBreakMode = lines == 0 ? .byWordWrapping : .byTruncatingTail
            case 6: // BOLD / font-weight
                layoutDirty = true
                if arg0 == 1 { rec.fontWeight = 700 }
                else if arg0 >= 100 { rec.fontWeight = min(900, max(100, Int(arg0))) }
                else { rec.fontWeight = 400 }
                markDirty(rec, flag: Self.dirtyFont, inBatch: inBatch)
            case 7: // LINE_HEIGHT
                layoutDirty = true
                let lh = Float(bitPattern: UInt32(bitPattern: arg0))
                if let text = lbl.text, lh.isFinite && lh > 0 {
                    let para = NSMutableParagraphStyle()
                    para.minimumLineHeight = CGFloat(lh)
                    para.maximumLineHeight = CGFloat(lh)
                    para.alignment = lbl.textAlignment
                    lbl.attributedText = NSAttributedString(string: text, attributes: [
                        .font: lbl.font as Any,
                        .foregroundColor: lbl.textColor as Any,
                        .paragraphStyle: para
                    ])
                }
            default: break
            }
        case Self.opWidgetImage:
            guard let img = rec.view as? UIImageView else { return true }
            switch propId {
            case 2: // OBJECT_FIT
                switch arg0 {
                case 0: img.contentMode = .center
                case 2: img.contentMode = .scaleAspectFill
                case 3: img.contentMode = .scaleToFill
                case 4: img.contentMode = .scaleAspectFit
                default: img.contentMode = .scaleAspectFit
                }
            case 3: // TINT_COLOR
                if arg0 == 0 {
                    img.tintColor = nil
                    if let cur = img.image { img.image = cur.withRenderingMode(.alwaysOriginal) }
                } else {
                    img.tintColor = NsIosColor.fromRgba(UInt32(bitPattern: arg0))
                    if let cur = img.image { img.image = cur.withRenderingMode(.alwaysTemplate) }
                }
            default: break
            }
        case Self.opWidgetInput, Self.opWidgetSwitch, Self.opWidgetSlider:
            applyControlProp(rec, op: op, propId: propId, arg0: arg0)
        default: break
        }
        return true
    }

    private func applyViewNumericStyleProp(_ rec: UniversalNodeRecord, propId: Int32, arg0: Int32, inBatch: Bool) {
        let f = Float(bitPattern: UInt32(bitPattern: arg0))
        switch propId {
        case 1:
            let r: CGFloat = (f.isFinite && f > 0) ? CGFloat(f) : 0
            rec.radiusTL = r; rec.radiusTR = r; rec.radiusBR = r; rec.radiusBL = r
            markDirty(rec, flag: Self.dirtyBg, inBatch: inBatch)
        case 2:
            layoutDirty = true
            let w: CGFloat = (f.isFinite && f > 0) ? CGFloat(f) : 0
            rec.borderLeft = w; rec.borderTop = w; rec.borderRight = w; rec.borderBottom = w
            markDirty(rec, flag: Self.dirtyBg | Self.dirtyPadding, inBatch: inBatch)
        case 3:
            rec.borderColor = NsIosColor.fromRgba(UInt32(bitPattern: arg0))
            markDirty(rec, flag: Self.dirtyBg, inBatch: inBatch)
        default: break
        }
    }

    func dispatchWidgetStr(opcode: Int32, nodeId: Int32, propId: Int32, value: String, inBatch: Bool) -> Bool {
        guard let rec = nodes[nodeId] else { return false }
        if propId >= Self.strPropGridTemplateColumns {
            applyStringStyleProp(rec, propId: propId, value: value, inBatch: inBatch)
            return true
        }
        switch opcode & 0xFF {
        case Self.opWidgetText, Self.opWidgetButton:
            if propId == 1 {
                rec.lastText = value
                if let lbl = rec.view as? UILabel, lbl.text != value {
                    lbl.text = value
                    if rec.width == NsIosLayoutConstants.wrapContent || rec.height == NsIosLayoutConstants.wrapContent {
                        layoutDirty = true
                    }
                }
            }
        case Self.opWidgetImage:
            if propId == 1 {
                rec.lastImageSrc = value
                if let img = rec.view as? UIImageView {
                    loadImage(into: img, src: value, rec: rec)
                }
            }
        case Self.opWidgetInput:
            if let tf = rec.view as? UITextField {
                if propId == Self.inputPropText {
                    rec.lastText = value
                    if tf.text != value {
                        rec.suppressEvents = true
                        tf.text = value
                        rec.suppressEvents = false
                    }
                } else if propId == Self.inputPropHint {
                    tf.attributedPlaceholder = NSAttributedString(string: value, attributes: [.foregroundColor: rec.inputHintColor])
                }
            }
        default: break
        }
        return true
    }

    private func applyStringStyleProp(_ rec: UniversalNodeRecord, propId: Int32, value: String, inBatch: Bool) {
        switch propId {
        case Self.strPropGridTemplateColumns:
            layoutDirty = true
            rec.gridTemplateCols = value
            ensureGridContainer(rec, inBatch: inBatch)?.setCssColumns(value)
        case Self.strPropGridTemplateRows:
            layoutDirty = true
            rec.gridTemplateRows = value
            ensureGridContainer(rec, inBatch: inBatch)?.setCssRows(value)
        case Self.strPropGridColumn:
            layoutDirty = true
            let (start, span) = parseCssGridPlacement(value)
            rec.explicitGridCol = start; rec.gridColSpan = span
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.strPropGridRow:
            layoutDirty = true
            let (start, span) = parseCssGridPlacement(value)
            rec.explicitGridRow = start; rec.gridRowSpan = span
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.strPropGridAutoFlow:
            layoutDirty = true
            let isCol = value.trimmingCharacters(in: .whitespaces).lowercased().hasPrefix("column")
            rec.gridAutoFlowCol = isCol
            ensureGridContainer(rec, inBatch: inBatch)?.setAutoFlowColumn(isCol)
        case Self.strPropGridAutoRows:
            layoutDirty = true
            rec.gridAutoRows = value
            ensureGridContainer(rec, inBatch: inBatch)?.setAutoRows(value)
        case Self.strPropGridAutoColumns:
            layoutDirty = true
            rec.gridAutoCols = value
            ensureGridContainer(rec, inBatch: inBatch)?.setAutoColumns(value)
        case Self.strPropBoxShadow:
            applyBoxShadow(rec.view, raw: value)
        case Self.strPropBackground:
            applyCssBackground(rec, raw: value, inBatch: inBatch)
        case Self.strPropBorderRadius:
            applyCssBorderRadius(rec, raw: value, inBatch: inBatch)
        case Self.strPropBorder:
            layoutDirty = true
            applyCssBorder(rec, raw: value, inBatch: inBatch)
        case Self.strPropOverflowX:
            layoutDirty = true
            rec.overflowX = value.trimmingCharacters(in: .whitespaces).lowercased()
            applyOverflow(rec, inBatch: inBatch)
        case Self.strPropOverflowY:
            layoutDirty = true
            rec.overflowY = value.trimmingCharacters(in: .whitespaces).lowercased()
            applyOverflow(rec, inBatch: inBatch)
        case Self.strPropCornerShape:
            let norm = value.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            rec.cornerCurveContinuous = (norm == "squircle" || norm == "continuous" || norm == "superellipse")
            markDirty(rec, flag: Self.dirtyBg, inBatch: inBatch)
        default: break
        }
    }

    // MARK: - Canonical StyleProps (1..33)

    func setStyleF32(nodeId: Int32, propId: Int32, value: Float, unit: Int32, inBatch: Bool) -> Bool {
        guard let rec = nodes[nodeId] else { return false }
        layoutDirty = true
        let f = CGFloat(value)
        switch propId {
        case Self.styleWidth:
            if unit == Self.unitAuto || !value.isFinite {
                rec.width = NsIosLayoutConstants.wrapContent; rec.widthPercent = -1
            } else if unit == Self.unitPercent {
                rec.width = NsIosLayoutConstants.wrapContent; rec.widthPercent = max(0, f / 100)
            } else {
                rec.width = max(0, f); rec.widthPercent = -1
            }
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.styleHeight:
            if unit == Self.unitAuto || !value.isFinite {
                rec.height = NsIosLayoutConstants.wrapContent; rec.heightPercent = -1
            } else if unit == Self.unitPercent {
                rec.height = NsIosLayoutConstants.wrapContent; rec.heightPercent = max(0, f / 100)
            } else {
                rec.height = max(0, f); rec.heightPercent = -1
            }
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.styleMinWidth:
            rec.minWidth = (unit == Self.unitAuto || !value.isFinite) ? 0 : max(0, f)
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.styleMinHeight:
            rec.minHeight = (unit == Self.unitAuto || !value.isFinite) ? 0 : max(0, f)
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.styleMaxWidth:
            if unit == Self.unitAuto || !value.isFinite || value < 0 {
                rec.maxWidth = -1; rec.maxWidthPercent = -1
            } else if unit == Self.unitPercent {
                rec.maxWidth = -1; rec.maxWidthPercent = max(0, f / 100)
            } else {
                rec.maxWidth = max(0, f); rec.maxWidthPercent = -1
            }
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.styleMaxHeight:
            if unit == Self.unitAuto || !value.isFinite || value < 0 {
                rec.maxHeight = -1; rec.maxHeightPercent = -1
            } else if unit == Self.unitPercent {
                rec.maxHeight = -1; rec.maxHeightPercent = max(0, f / 100)
            } else {
                rec.maxHeight = max(0, f); rec.maxHeightPercent = -1
            }
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.styleFlexGrow:
            rec.flexGrow = (value.isFinite && value >= 0) ? f : 0
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.styleFlexShrink:
            rec.flexShrink = (value.isFinite && value >= 0) ? f : 1
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.styleFlexBasis:
            if unit == Self.unitAuto || !value.isFinite || value < 0 {
                rec.flexBasis = -1; rec.flexBasisPercent = -1
            } else if unit == Self.unitPercent {
                rec.flexBasis = -1; rec.flexBasisPercent = max(0, f / 100)
            } else {
                rec.flexBasis = max(0, f); rec.flexBasisPercent = -1
            }
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.styleGap:
            let g = value.isFinite ? max(0, f) : 0
            rec.rowGap = g; rec.columnGap = g
            applyContainerGap(rec)
        case Self.styleRowGap:
            rec.rowGap = value.isFinite ? max(0, f) : 0
            applyContainerGap(rec)
        case Self.styleColumnGap:
            rec.columnGap = value.isFinite ? max(0, f) : 0
            applyContainerGap(rec)
        case Self.styleAspectRatio:
            rec.aspectRatio = (value.isFinite && value > 0) ? f : -1
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        default: break
        }
        return true
    }

    func setStyleI32(nodeId: Int32, propId: Int32, value: Int32, inBatch: Bool) -> Bool {
        guard let rec = nodes[nodeId] else { return false }
        layoutDirty = true
        switch propId {
        case Self.styleDisplay:
            rec.displayMode = value
            if value == Self.displayNone {
                rec.view.nsVisibility = .collapsed
            } else {
                rec.view.nsVisibility = rec.hostVisibility
                if value == Self.displayGrid || value == Self.displayInlineGrid {
                    _ = ensureGridContainer(rec, inBatch: inBatch)
                } else if rec.widgetOpcode == Self.opWidgetView && rec.view is NsIosGridLayout {
                    _ = ensureFlexContainer(rec, inBatch: inBatch)
                }
            }
        case Self.styleFlexDirection:
            let dir = min(3, max(0, value))
            rec.flexDirection = dir
            (rec.scrollContent ?? (rec.view as? NsIosFlexboxLayout))?.setFlexDirection(dir)
        case Self.styleFlexWrap:
            let w = min(2, max(0, value))
            rec.flexWrap = w
            (rec.scrollContent ?? (rec.view as? NsIosFlexboxLayout))?.setFlexWrap(w)
        case Self.styleJustifyContent:
            let jc = min(5, max(0, value))
            rec.justifyContent = jc
            (rec.scrollContent ?? (rec.view as? NsIosFlexboxLayout))?.setJustifyContent(jc)
        case Self.styleAlignItems:
            let ai = min(4, max(0, value))
            rec.alignItems = ai
            (rec.scrollContent ?? (rec.view as? NsIosFlexboxLayout))?.setAlignItems(ai)
        case Self.styleAlignSelf:
            rec.flexAlignSelf = min(5, max(0, value))
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.stylePositionType:
            rec.positionAbsolute = (value == 1)
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        default: break
        }
        return true
    }

    func setStyleEdgesF32(nodeId: Int32, propId: Int32, value: Float, edgeMask: Int32, inBatch: Bool) -> Bool {
        guard let rec = nodes[nodeId] else { return false }
        layoutDirty = true
        // Canonical universal EdgeMask: bit0=TOP, bit1=RIGHT, bit2=BOTTOM, bit3=LEFT
        let mask = edgeMask == 0 ? 0x0F : edgeMask
        let top = (mask & 1) != 0
        let right = (mask & 2) != 0
        let bottom = (mask & 4) != 0
        let left = (mask & 8) != 0
        let v = CGFloat(value)

        switch propId {
        case Self.styleMargin:
            let px = value.isFinite ? v : 0
            if top { rec.marginTop = px }
            if right { rec.marginRight = px }
            if bottom { rec.marginBottom = px }
            if left { rec.marginLeft = px }
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        case Self.stylePadding:
            let px = (value.isFinite && value > 0) ? v : 0
            if top { rec.padTop = px }
            if right { rec.padRight = px }
            if bottom { rec.padBottom = px }
            if left { rec.padLeft = px }
            markDirty(rec, flag: Self.dirtyPadding, inBatch: inBatch)
        case Self.styleBorder:
            let px = (value.isFinite && value > 0) ? v : 0
            if top { rec.borderTop = px }
            if right { rec.borderRight = px }
            if bottom { rec.borderBottom = px }
            if left { rec.borderLeft = px }
            markDirty(rec, flag: Self.dirtyBg | Self.dirtyPadding, inBatch: inBatch)
        case Self.styleInset:
            let px: CGFloat = value.isNaN ? .nan : (value.isFinite ? v : .nan)
            if top { rec.insetTop = px }
            if right { rec.insetRight = px }
            if bottom { rec.insetBottom = px }
            if left { rec.insetLeft = px }
            markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
        default: break
        }
        return true
    }

    func resetStyle(nodeId: Int32, inBatch: Bool) -> Bool {
        guard let rec = nodes[nodeId] else { return false }
        layoutDirty = true
        rec.displayMode = (rec.widgetOpcode == Self.opWidgetText || rec.widgetOpcode == Self.opWidgetImage)
            ? Self.displayBlock : Self.displayFlex
        rec.view.nsVisibility = rec.hostVisibility
        rec.flexDirection = NsIosLayoutConstants.flexDirectionColumn
        rec.flexWrap = NsIosLayoutConstants.flexWrapNoWrap
        rec.justifyContent = NsIosLayoutConstants.justifyFlexStart
        rec.alignItems = NsIosLayoutConstants.alignItemsStretch
        rec.rowGap = 0; rec.columnGap = 0
        rec.width = NsIosLayoutConstants.wrapContent; rec.height = NsIosLayoutConstants.wrapContent
        rec.widthPercent = -1; rec.heightPercent = -1
        rec.minWidth = 0; rec.minHeight = 0
        rec.maxWidth = -1; rec.maxHeight = -1
        rec.maxWidthPercent = -1; rec.maxHeightPercent = -1
        rec.marginLeft = 0; rec.marginTop = 0; rec.marginRight = 0; rec.marginBottom = 0
        rec.padLeft = 0; rec.padTop = 0; rec.padRight = 0; rec.padBottom = 0
        rec.flexGrow = 0; rec.flexShrink = 1; rec.flexBasis = -1; rec.flexBasisPercent = -1
        rec.flexAlignSelf = NsIosLayoutConstants.alignSelfAuto
        rec.positionAbsolute = false
        rec.insetLeft = .nan; rec.insetTop = .nan; rec.insetRight = .nan; rec.insetBottom = .nan
        rec.aspectRatio = -1
        rec.borderLeft = 0; rec.borderTop = 0; rec.borderRight = 0; rec.borderBottom = 0
        rec.radiusTL = 0; rec.radiusTR = 0; rec.radiusBR = 0; rec.radiusBL = 0
        if let flex = rec.scrollContent ?? (rec.view as? NsIosFlexboxLayout) {
            flex.setFlexDirection(rec.flexDirection)
            flex.setFlexWrap(rec.flexWrap)
            flex.setJustifyContent(rec.justifyContent)
            flex.setAlignItems(rec.alignItems)
            flex.setGap(row: 0, column: 0)
        }
        (rec.view as? NsIosGridLayout)?.setGap(row: 0, column: 0)
        markDirty(rec, flag: Self.dirtyLP | Self.dirtyPadding | Self.dirtyBg, inBatch: inBatch)
        return true
    }

    // MARK: - Layout & Rect Queries

    func computeLayout(rootId: Int32, availableWidth: Float, availableHeight: Float) -> Bool {
        guard let rec = nodes[rootId] else { return false }
        flushAllDirty()
        let w = (availableWidth.isFinite && availableWidth > 0) ? CGFloat(availableWidth) : CGFloat(host.viewportWidthPt)
        let h = (availableHeight.isFinite && availableHeight > 0) ? CGFloat(availableHeight) : CGFloat(host.viewportHeightPt)
        if !layoutDirty && rec.hasNativeLayout && lastRootWidth == w && lastRootHeight == h {
            return true
        }
        let size = NsIosMeasureHelper.measureView(
            rec.view,
            widthSpec: w > 0 ? .exact(w) : .unspecified,
            heightSpec: h > 0 ? .exact(h) : .unspecified
        )
        let origin = rec.view.frame.origin
        rec.view.frame = CGRect(origin: origin, size: size)
        rec.view.layoutIfNeeded()
        if let group = rec.view as? NsIosLegacyLayoutGroup {
            group.layoutChildren(width: size.width, height: size.height)
        }
        lastRootWidth = w
        lastRootHeight = h
        layoutDirty = false
        rec.hasNativeLayout = true
        return true
    }

    func getRect(_ nodeId: Int32) -> NsRect? {
        guard let v = nodes[nodeId]?.view else { return nil }
        let f = v.frame
        return NsRect(x: Float(f.origin.x), y: Float(f.origin.y), width: Float(f.size.width), height: Float(f.size.height))
    }

    func applyFrame(nodeId: Int32, x: Float, y: Float, width: Float, height: Float, inBatch: Bool) -> Bool {
        guard let rec = nodes[nodeId] else { return false }
        rec.width = max(0, CGFloat(width))
        rec.height = max(0, CGFloat(height))
        if !inBatch {
            rec.view.frame = CGRect(x: CGFloat(x), y: CGFloat(y), width: rec.width, height: rec.height)
            rec.view.nsBorderState?.updateLayout(on: rec.view)
            rec.view.layoutIfNeeded()
        }
        return true
    }

    // MARK: - Container Swaps & Overflow

    private func applyContainerGap(_ rec: UniversalNodeRecord) {
        let target = rec.scrollContent ?? rec.view
        if let flex = target as? NsIosFlexboxLayout {
            flex.setGap(row: rec.rowGap, column: rec.columnGap)
        } else if let grid = target as? NsIosGridLayout {
            grid.setGap(row: rec.rowGap, column: rec.columnGap)
        }
    }

    private func applyOverflow(_ rec: UniversalNodeRecord, inBatch: Bool) {
        if rec.widgetOpcode == Self.opWidgetScroll {
            let sx = rec.overflowX == "scroll" || rec.overflowX == "auto"
            let sy = rec.overflowY == "scroll" || rec.overflowY == "auto"
            applyScrollOrientation(rec, horizontal: sx && !sy, inBatch: inBatch)
            return
        }
        let clip = rec.overflowX == "hidden" || rec.overflowX == "clip" ||
            rec.overflowY == "hidden" || rec.overflowY == "clip"
        rec.view.clipsToBounds = clip
    }

    private func applyScrollOrientation(_ rec: UniversalNodeRecord, horizontal: Bool, inBatch: Bool) {
        guard rec.widgetOpcode == Self.opWidgetScroll, rec.scrollHorizontal != horizontal else { return }
        rec.scrollHorizontal = horizontal
        if let sv = rec.view as? NsIosScrollView {
            sv.orientation = horizontal ? NsIosLayoutConstants.orientationHorizontal : NsIosLayoutConstants.orientationVertical
            sv.showsHorizontalScrollIndicator = horizontal
            sv.showsVerticalScrollIndicator = !horizontal
        }
        markDirty(rec, flag: Self.dirtyLP, inBatch: inBatch)
    }

    private func ensureGridContainer(_ rec: UniversalNodeRecord, inBatch: Bool) -> NsIosGridLayout? {
        guard rec.widgetOpcode == Self.opWidgetView else { return nil }
        if let g = rec.view as? NsIosGridLayout { return g }
        let grid = NsIosGridLayout()
        grid.setAutoPlacement(true)
        grid.setGap(row: rec.rowGap, column: rec.columnGap)
        if let cols = rec.gridTemplateCols { grid.setCssColumns(cols) }
        if let rows = rec.gridTemplateRows { grid.setCssRows(rows) }
        grid.setAutoFlowColumn(rec.gridAutoFlowCol)
        if let ar = rec.gridAutoRows { grid.setAutoRows(ar) }
        if let ac = rec.gridAutoCols { grid.setAutoColumns(ac) }
        swapNodeView(rec, oldView: rec.view, newView: grid, reparentChildren: true, inBatch: inBatch)
        return grid
    }

    private func ensureFlexContainer(_ rec: UniversalNodeRecord, inBatch: Bool) -> NsIosFlexboxLayout? {
        guard rec.widgetOpcode == Self.opWidgetView else { return nil }
        if let f = rec.view as? NsIosFlexboxLayout { return f }
        let flex = NsIosFlexboxLayout()
        flex.setFlexDirection(rec.flexDirection)
        flex.setFlexWrap(rec.flexWrap)
        flex.setJustifyContent(rec.justifyContent)
        flex.setAlignItems(rec.alignItems)
        flex.setGap(row: rec.rowGap, column: rec.columnGap)
        swapNodeView(rec, oldView: rec.view, newView: flex, reparentChildren: true, inBatch: inBatch)
        return flex
    }

    private func swapNodeView(_ rec: UniversalNodeRecord, oldView: UIView, newView: UIView, reparentChildren: Bool, inBatch: Bool) {
        let parent = oldView.superview
        let idx = parent?.subviews.firstIndex(of: oldView) ?? -1
        let moved = reparentChildren ? oldView.subviews : []
        for child in moved { child.removeFromSuperview() }
        oldView.removeFromSuperview()

        newView.tag = Int(rec.nodeId)
        newView.nsVisibility = oldView.nsVisibility
        newView.alpha = oldView.alpha
        newView.clipsToBounds = oldView.clipsToBounds
        newView.frame = oldView.frame
        newView.accessibilityLabel = oldView.accessibilityLabel
        newView.accessibilityHint = oldView.accessibilityHint
        newView.accessibilityIdentifier = oldView.accessibilityIdentifier
        newView.accessibilityTraits = oldView.accessibilityTraits
        rec.view = newView

        for child in moved {
            newView.addSubview(child)
            if let childRec = nodes[Int32(child.tag)] {
                markDirty(childRec, flag: Self.dirtyLP, inBatch: inBatch)
            }
        }
        if let parent = parent {
            if idx >= 0 && idx <= parent.subviews.count { parent.insertSubview(newView, at: idx) }
            else { parent.addSubview(newView) }
        }
        if rec.isClickable {
            rec.controlProxy?.tapGesture = nil
            applyTapEnabled(rec, true)
        }
        host.onNodeViewReplaced(nodeId: rec.nodeId, newView: newView)
        markDirty(rec, flag: Self.dirtyPadding | Self.dirtyBg | Self.dirtyLP, inBatch: inBatch)
    }

    // MARK: - Form Controls

    private func wireControlListeners(_ rec: UniversalNodeRecord) {
        switch rec.widgetOpcode {
        case Self.opWidgetInput:
            guard let tf = rec.view as? UITextField else { return }
            let p = ensureProxy(rec)
            tf.delegate = p
            tf.addTarget(p, action: #selector(ControlProxy.handleTextChanged(_:)), for: .editingChanged)
        case Self.opWidgetSwitch:
            guard let sw = rec.view as? UISwitch else { return }
            let p = ensureProxy(rec)
            sw.addTarget(p, action: #selector(ControlProxy.handleSwitchChanged(_:)), for: .valueChanged)
        case Self.opWidgetSlider:
            guard let sl = rec.view as? UISlider else { return }
            let p = ensureProxy(rec)
            sl.addTarget(p, action: #selector(ControlProxy.handleSliderChanged(_:)), for: .valueChanged)
        default: break
        }
    }

    private func applyControlProp(_ rec: UniversalNodeRecord, op: Int32, propId: Int32, arg0: Int32) {
        switch op {
        case Self.opWidgetInput:
            guard let tf = rec.view as? UITextField else { return }
            switch propId {
            case Self.inputPropKeyboardType:
                rec.inputKeyboardType = arg0
                switch arg0 {
                case 1: tf.keyboardType = .emailAddress
                case 2: tf.keyboardType = .numberPad
                case 3: tf.keyboardType = .phonePad
                case 4: tf.keyboardType = .URL
                case 5: tf.keyboardType = .decimalPad
                default: tf.keyboardType = .default
                }
            case Self.inputPropSecure:
                rec.inputSecure = (arg0 != 0)
                tf.isSecureTextEntry = (arg0 != 0)
            case Self.inputPropEditable:
                let editable = (arg0 != 0)
                tf.isEnabled = editable
                tf.alpha = editable ? rec.baseOpacity : rec.baseOpacity * 0.55
            case Self.inputPropMaxLength:
                ensureProxy(rec).maxLength = max(0, Int(arg0))
            case Self.inputPropFocus:
                if arg0 != 0 { tf.becomeFirstResponder() } else { tf.resignFirstResponder() }
            case Self.inputPropFontSize:
                let sz = max(1, CGFloat(Float(bitPattern: UInt32(bitPattern: arg0))))
                rec.fontSize = sz
                tf.font = UIFont.systemFont(ofSize: sz)
            case Self.inputPropColor:
                tf.textColor = NsIosColor.fromRgba(UInt32(bitPattern: arg0))
            case Self.inputPropHintColor:
                let c = NsIosColor.fromRgba(UInt32(bitPattern: arg0))
                rec.inputHintColor = c
                if let ph = tf.placeholder {
                    tf.attributedPlaceholder = NSAttributedString(string: ph, attributes: [.foregroundColor: c])
                }
            default: break
            }
        case Self.opWidgetSwitch:
            guard let sw = rec.view as? UISwitch else { return }
            switch propId {
            case Self.switchPropChecked:
                let on = (arg0 != 0)
                if sw.isOn != on {
                    rec.suppressEvents = true
                    sw.setOn(on, animated: false)
                    rec.suppressEvents = false
                }
            case Self.switchPropEnabled:
                let enabled = (arg0 != 0)
                sw.isEnabled = enabled
                sw.alpha = enabled ? rec.baseOpacity : rec.baseOpacity * 0.45
            case Self.switchPropColor:
                sw.onTintColor = NsIosColor.fromRgba(UInt32(bitPattern: arg0))
            case Self.switchPropOffColor:
                sw.tintColor = NsIosColor.fromRgba(UInt32(bitPattern: arg0))
                sw.backgroundColor = NsIosColor.fromRgba(UInt32(bitPattern: arg0))
                sw.layer.cornerRadius = 16
            default: break
            }
        case Self.opWidgetSlider:
            guard let sl = rec.view as? UISlider else { return }
            switch propId {
            case Self.sliderPropValue:
                let v = Float(bitPattern: UInt32(bitPattern: arg0))
                if v.isFinite {
                    rec.sliderValue = v
                    rec.suppressEvents = true
                    sl.setValue(min(max(v, rec.sliderMin), rec.sliderMax), animated: false)
                    rec.suppressEvents = false
                }
            case Self.sliderPropMinValue:
                let v = Float(bitPattern: UInt32(bitPattern: arg0))
                if v.isFinite {
                    rec.sliderMin = v
                    sl.minimumValue = v
                }
            case Self.sliderPropMaxValue:
                let v = Float(bitPattern: UInt32(bitPattern: arg0))
                if v.isFinite {
                    rec.sliderMax = max(rec.sliderMin, v)
                    sl.maximumValue = rec.sliderMax
                }
            case Self.sliderPropStep:
                let v = Float(bitPattern: UInt32(bitPattern: arg0))
                if v.isFinite { rec.sliderStep = max(0, v) }
            case Self.sliderPropEnabled:
                let enabled = (arg0 != 0)
                sl.isEnabled = enabled
                sl.alpha = enabled ? rec.baseOpacity : rec.baseOpacity * 0.45
            case Self.sliderPropColor:
                let c = NsIosColor.fromRgba(UInt32(bitPattern: arg0))
                sl.minimumTrackTintColor = c
                sl.thumbTintColor = c
            case Self.sliderPropTrackColor:
                sl.maximumTrackTintColor = NsIosColor.fromRgba(UInt32(bitPattern: arg0))
            default: break
            }
        default: break
        }
    }

    // MARK: - Flush Record

    private func flushRecord(_ rec: UniversalNodeRecord) {
        let flags = rec.dirtyFlags
        rec.dirtyFlags = 0
        let v = rec.view

        if (flags & Self.dirtyPadding) != 0 {
            if let content = rec.scrollContent {
                content.setPadding(left: rec.padLeft, top: rec.padTop, right: rec.padRight, bottom: rec.padBottom)
            } else if let group = v as? NsIosLegacyLayoutGroup {
                group.setPadding(left: rec.padLeft + rec.borderLeft, top: rec.padTop + rec.borderTop,
                                 right: rec.padRight + rec.borderRight, bottom: rec.padBottom + rec.borderBottom)
            } else {
                let lp = v.nsLayoutParams
                lp.paddingLeft = rec.padLeft + rec.borderLeft
                lp.paddingTop = rec.padTop + rec.borderTop
                lp.paddingRight = rec.padRight + rec.borderRight
                lp.paddingBottom = rec.padBottom + rec.borderBottom
            }
        }

        if (flags & Self.dirtyBg) != 0 {
            let bs = v.nsBorderState ?? {
                let s = NsIosBorderState()
                v.nsBorderState = s
                return s
            }()
            bs.backgroundColor = rec.bgColor
            bs.gradientColors = rec.bgGradientColors
            bs.gradientStart = rec.bgGradientStart
            bs.gradientEnd = rec.bgGradientEnd
            bs.borderLeft = rec.borderLeft; bs.borderTop = rec.borderTop
            bs.borderRight = rec.borderRight; bs.borderBottom = rec.borderBottom
            bs.colorLeft = rec.borderColor; bs.colorTop = rec.borderColor
            bs.colorRight = rec.borderColor; bs.colorBottom = rec.borderColor
            bs.radiusTL = rec.radiusTL; bs.radiusTR = rec.radiusTR
            bs.radiusBR = rec.radiusBR; bs.radiusBL = rec.radiusBL
            bs.cornerCurveContinuous = rec.cornerCurveContinuous
            bs.apply(to: v)
        }

        if (flags & Self.dirtyFont) != 0, let lbl = v as? UILabel {
            lbl.font = UIFont.systemFont(ofSize: rec.fontSize, weight: uiFontWeight(rec.fontWeight))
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
            lp.aspectRatio = rec.aspectRatio
            lp.positionAbsolute = rec.positionAbsolute
            lp.insetLeft = rec.insetLeft; lp.insetTop = rec.insetTop
            lp.insetRight = rec.insetRight; lp.insetBottom = rec.insetBottom
            lp.explicitGridRow = rec.explicitGridRow; lp.explicitGridCol = rec.explicitGridCol
            lp.rowSpan = max(1, rec.gridRowSpan); lp.colSpan = max(1, rec.gridColSpan)
            if rec.explicitGridRow >= 0 { lp.row = rec.explicitGridRow }
            if rec.explicitGridCol >= 0 { lp.col = rec.explicitGridCol }
            lp.flexGrow = rec.flexGrow; lp.flexShrink = rec.flexShrink
            lp.flexAlignSelf = rec.flexAlignSelf
            lp.flexBasis = rec.flexBasis; lp.flexBasisPercent = rec.flexBasisPercent
            if let parent = v.superview as? NsIosLegacyLayoutGroup {
                parent.invalidateLayout()
            } else {
                v.superview?.setNeedsLayout()
            }
        }
    }

    private func uiFontWeight(_ weight: Int) -> UIFont.Weight {
        switch weight {
        case ..<200: return .ultraLight
        case 200..<300: return .thin
        case 300..<400: return .light
        case 400..<500: return .regular
        case 500..<600: return .medium
        case 600..<700: return .semibold
        case 700..<800: return .bold
        case 800..<900: return .heavy
        default: return .black
        }
    }

    // MARK: - Image & CSS Parsing Helpers

    private func loadImage(into img: UIImageView, src: String, rec: UniversalNodeRecord) {
        let trimmed = src.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            NsIosHttpHelper.shared.cancelLoad(for: img)
            img.image = nil
            return
        }
        if trimmed.hasPrefix("res://") {
            NsIosHttpHelper.shared.cancelLoad(for: img)
            img.image = UIImage(named: String(trimmed.dropFirst(6)))
            return
        }
        if trimmed.hasPrefix("data:"), let comma = trimmed.firstIndex(of: ",") {
            NsIosHttpHelper.shared.cancelLoad(for: img)
            let b64 = String(trimmed[trimmed.index(after: comma)...])
            if let data = Data(base64Encoded: b64, options: .ignoreUnknownCharacters) {
                img.image = UIImage(data: data)
            }
            return
        }
        if trimmed.hasPrefix("file://") || trimmed.hasPrefix("/") {
            NsIosHttpHelper.shared.cancelLoad(for: img)
            let path = trimmed.hasPrefix("file://") ? String(trimmed.dropFirst(7)) : trimmed
            img.image = UIImage(contentsOfFile: path)
            return
        }
        if trimmed.hasPrefix("http://") || trimmed.hasPrefix("https://") {
            let hintW = rec.width > 0 ? rec.width : img.bounds.width
            let hintH = rec.height > 0 ? rec.height : img.bounds.height
            let scale = max(1, host.scale)
            let hintWPx = hintW > 0 ? Int32((Float(hintW) * scale).rounded()) : 0
            let hintHPx = hintH > 0 ? Int32((Float(hintH) * scale).rounded()) : 0
            NsIosHttpHelper.shared.loadImage(into: img, url: trimmed, hintWidthPx: hintWPx, hintHeightPx: hintHPx)
        }
    }

    private func parseCssGridPlacement(_ raw: String) -> (Int, Int) {
        let s = raw.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if s.isEmpty || s == "auto" { return (-1, 1) }
        if let slash = s.firstIndex(of: "/") {
            let left = s[..<slash].trimmingCharacters(in: .whitespaces)
            let right = s[s.index(after: slash)...].trimmingCharacters(in: .whitespaces)
            let startLine = Int(left)
            let start0 = (startLine ?? 0) >= 1 ? (startLine! - 1) : -1
            let span: Int
            if right.hasPrefix("span") {
                span = max(1, Int(right.dropFirst(4).trimmingCharacters(in: .whitespaces)) ?? 1)
            } else if let endLine = Int(right) {
                if endLine < 0 { span = 64 }
                else if let sl = startLine, endLine > sl { span = endLine - sl }
                else { span = 1 }
            } else {
                span = 1
            }
            return (start0, span)
        }
        if s.hasPrefix("span") {
            return (-1, max(1, Int(s.dropFirst(4).trimmingCharacters(in: .whitespaces)) ?? 1))
        }
        if let line = Int(s), line >= 1 { return (line - 1, 1) }
        return (-1, 1)
    }

    private func applyBoxShadow(_ view: UIView, raw: String) {
        let s = raw.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if s.isEmpty || s == "none" {
            view.layer.shadowOpacity = 0
            return
        }
        let tokens = s.split { $0.isWhitespace }.map(String.init)
        var nums: [CGFloat] = []
        for tok in tokens {
            if tok.hasPrefix("rgb") || tok.hasPrefix("#") || tok == "inset" { break }
            let clean = tok.replacingOccurrences(of: "px", with: "")
                .replacingOccurrences(of: "dp", with: "")
                .replacingOccurrences(of: "dip", with: "")
            if let v = Double(clean) { nums.append(CGFloat(v)) }
        }
        let ox = nums.count > 0 ? nums[0] : 0
        let oy = nums.count > 1 ? nums[1] : 2
        let blur = nums.count > 2 ? abs(nums[2]) : abs(oy)
        view.layer.shadowColor = UIColor.black.cgColor
        view.layer.shadowOffset = CGSize(width: ox, height: oy)
        view.layer.shadowRadius = max(0, blur * 0.5)
        view.layer.shadowOpacity = 0.25
    }

    private func applyCssBorderRadius(_ rec: UniversalNodeRecord, raw: String, inBatch: Bool) {
        let vals = raw.split { $0.isWhitespace }.compactMap { tok -> CGFloat? in
            let clean = tok.replacingOccurrences(of: "px", with: "")
                .replacingOccurrences(of: "dp", with: "")
                .replacingOccurrences(of: "dip", with: "")
            return Double(clean).map { max(0, CGFloat($0)) }
        }
        guard !vals.isEmpty else { return }
        switch vals.count {
        case 1: rec.radiusTL = vals[0]; rec.radiusTR = vals[0]; rec.radiusBR = vals[0]; rec.radiusBL = vals[0]
        case 2: rec.radiusTL = vals[0]; rec.radiusTR = vals[1]; rec.radiusBR = vals[0]; rec.radiusBL = vals[1]
        case 3: rec.radiusTL = vals[0]; rec.radiusTR = vals[1]; rec.radiusBR = vals[2]; rec.radiusBL = vals[1]
        default: rec.radiusTL = vals[0]; rec.radiusTR = vals[1]; rec.radiusBR = vals[2]; rec.radiusBL = vals[3]
        }
        markDirty(rec, flag: Self.dirtyBg, inBatch: inBatch)
    }

    private func applyCssBorder(_ rec: UniversalNodeRecord, raw: String, inBatch: Bool) {
        let s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if s.lowercased() == "none" {
            rec.borderLeft = 0; rec.borderTop = 0; rec.borderRight = 0; rec.borderBottom = 0
            markDirty(rec, flag: Self.dirtyBg | Self.dirtyPadding, inBatch: inBatch)
            return
        }
        for part in splitTopLevelSpaces(s) {
            if let col = parseCssColor(part) {
                rec.borderColor = col
                continue
            }
            let clean = part.replacingOccurrences(of: "px", with: "")
                .replacingOccurrences(of: "dp", with: "")
                .replacingOccurrences(of: "dip", with: "")
            if let w = Double(clean), w >= 0 {
                let pt = CGFloat(w)
                rec.borderLeft = pt; rec.borderTop = pt; rec.borderRight = pt; rec.borderBottom = pt
            }
        }
        markDirty(rec, flag: Self.dirtyBg | Self.dirtyPadding, inBatch: inBatch)
    }

    private func applyCssBackground(_ rec: UniversalNodeRecord, raw: String, inBatch: Bool) {
        let s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if s.isEmpty || s.lowercased() == "none" || s.lowercased() == "transparent" {
            rec.bgGradientColors = nil
            rec.bgColor = .clear
            markDirty(rec, flag: Self.dirtyBg, inBatch: inBatch)
            return
        }
        if let solid = parseCssColor(s) {
            rec.bgGradientColors = nil
            rec.bgColor = solid
            markDirty(rec, flag: Self.dirtyBg, inBatch: inBatch)
            return
        }
        if s.lowercased().hasPrefix("linear-gradient(") && s.hasSuffix(")") {
            let start = s.index(s.startIndex, offsetBy: 16)
            let end = s.index(before: s.endIndex)
            let parts = splitTopLevelCommas(String(s[start..<end]))
            if parts.count >= 2 {
                var startPt = CGPoint(x: 0.5, y: 0)
                var endPt = CGPoint(x: 0.5, y: 1)
                var idx = 0
                let first = parts[0].trimmingCharacters(in: .whitespaces).lowercased()
                if first.hasPrefix("to ") || first.hasSuffix("deg") {
                    (startPt, endPt) = parseGradientPoints(first)
                    idx = 1
                }
                var colors: [CGColor] = []
                for i in idx..<parts.count {
                    if let tok = splitTopLevelSpaces(parts[i]).first, let c = parseCssColor(tok) {
                        colors.append(c.cgColor)
                    }
                }
                if colors.count >= 2 {
                    rec.bgGradientStart = startPt
                    rec.bgGradientEnd = endPt
                    rec.bgGradientColors = colors
                    markDirty(rec, flag: Self.dirtyBg, inBatch: inBatch)
                }
            }
        }
    }

    private func parseGradientPoints(_ dir: String) -> (CGPoint, CGPoint) {
        switch dir {
        case "to right", "90deg": return (CGPoint(x: 0, y: 0.5), CGPoint(x: 1, y: 0.5))
        case "to left", "270deg": return (CGPoint(x: 1, y: 0.5), CGPoint(x: 0, y: 0.5))
        case "to top", "0deg": return (CGPoint(x: 0.5, y: 1), CGPoint(x: 0.5, y: 0))
        case "to bottom right", "135deg": return (CGPoint(x: 0, y: 0), CGPoint(x: 1, y: 1))
        case "to bottom left", "225deg": return (CGPoint(x: 1, y: 0), CGPoint(x: 0, y: 1))
        case "to top right", "45deg": return (CGPoint(x: 0, y: 1), CGPoint(x: 1, y: 0))
        case "to top left", "315deg": return (CGPoint(x: 1, y: 1), CGPoint(x: 0, y: 0))
        default: return (CGPoint(x: 0.5, y: 0), CGPoint(x: 0.5, y: 1))
        }
    }

    private func parseCssColor(_ raw: String) -> UIColor? {
        let s = raw.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if s.isEmpty { return nil }
        if s == "transparent" { return .clear }
        if s.hasPrefix("#") { return NsIosColor.parseCssHex(s) }
        if s.hasPrefix("rgb(") || s.hasPrefix("rgba("),
           let open = s.firstIndex(of: "("), let close = s.lastIndex(of: ")"), close > open {
            let nums = s[s.index(after: open)..<close].split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }
            if nums.count >= 3, let r = Double(nums[0]), let g = Double(nums[1]), let b = Double(nums[2]) {
                let a = nums.count >= 4 ? (Double(nums[3]) ?? 1.0) : 1.0
                return UIColor(red: CGFloat(min(255, max(0, r)) / 255),
                               green: CGFloat(min(255, max(0, g)) / 255),
                               blue: CGFloat(min(255, max(0, b)) / 255),
                               alpha: CGFloat(min(1, max(0, a))))
            }
        }
        switch s {
        case "black": return .black
        case "white": return .white
        case "red": return .red
        case "green": return UIColor(red: 0, green: 128.0 / 255.0, blue: 0, alpha: 1)
        case "blue": return .blue
        case "gray", "grey": return .gray
        case "yellow": return .yellow
        case "cyan", "aqua": return .cyan
        case "magenta", "fuchsia": return .magenta
        default: return nil
        }
    }

    private func splitTopLevelCommas(_ input: String) -> [String] {
        var out: [String] = []
        var cur = ""
        var depth = 0
        for ch in input {
            if ch == "(" { depth += 1; cur.append(ch) }
            else if ch == ")" { if depth > 0 { depth -= 1 }; cur.append(ch) }
            else if ch == "," && depth == 0 { out.append(cur); cur.removeAll(keepingCapacity: true) }
            else { cur.append(ch) }
        }
        if !cur.isEmpty { out.append(cur) }
        return out
    }

    private func splitTopLevelSpaces(_ input: String) -> [String] {
        var out: [String] = []
        var cur = ""
        var depth = 0
        for ch in input {
            if ch == "(" { depth += 1; cur.append(ch) }
            else if ch == ")" { if depth > 0 { depth -= 1 }; cur.append(ch) }
            else if ch.isWhitespace && depth == 0 {
                if !cur.isEmpty { out.append(cur); cur.removeAll(keepingCapacity: true) }
            } else { cur.append(ch) }
        }
        if !cur.isEmpty { out.append(cur) }
        return out
    }

    // MARK: - Diagnostics

    func verifyRenderedNodes() -> NsBackendVerifyResult {
        var hasView = false
        var hasText = false
        var anyImage = false
        var hasImage = false
        for rec in nodes.values {
            let r = rec.view.frame
            if !r.origin.x.isFinite || !r.origin.y.isFinite || !r.size.width.isFinite || !r.size.height.isFinite || r.size.width < 0 || r.size.height < 0 {
                return NsBackendVerifyResult(valid: false, hasView: false, hasText: false, anyImage: false, hasImage: false)
            }
            if rec.view.nsIsCollapsed || rec.displayMode == Self.displayNone || (r.width <= 0 && r.height <= 0) {
                continue
            }
            switch rec.widgetOpcode {
            case Self.opWidgetText: hasText = hasText || !(rec.lastText?.isEmpty ?? true)
            case Self.opWidgetButton:
                hasView = true
                if !(rec.lastText?.isEmpty ?? true) { hasText = true }
            case Self.opWidgetImage:
                anyImage = true
                hasImage = hasImage || !(rec.lastImageSrc?.isEmpty ?? true)
            default: hasView = true
            }
        }
        return NsBackendVerifyResult(valid: true, hasView: hasView, hasText: hasText, anyImage: anyImage, hasImage: hasImage)
    }

    func collectNodeSnapshots(_ out: inout [NsNodeSnapshot]) {
        for rec in nodes.values {
            let f = rec.view.frame
            out.append(NsNodeSnapshot(
                nodeId: rec.nodeId,
                backendName: backendName,
                widgetOpcode: UInt8(truncatingIfNeeded: rec.widgetOpcode),
                view: rec.view,
                rect: NsRect(x: Float(f.origin.x), y: Float(f.origin.y), width: Float(f.size.width), height: Float(f.size.height)),
                text: rec.lastText,
                src: rec.lastImageSrc
            ))
        }
    }
}
#endif
