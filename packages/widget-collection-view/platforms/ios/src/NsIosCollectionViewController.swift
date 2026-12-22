#if canImport(UIKit)
import Foundation
import ObjectiveC
import QuartzCore
import UIKit
import NsExperimentIosRuntime

// MARK: - Declarative Template Model (1:1 parity with Android NsCollectionViewTemplates.kt)

internal enum NsIosCvContainerKind {
    case row, col, box
}

internal enum NsIosCvSlotKind {
    case text
    case textColor
    case image
    case imageTint
    case badgeText
    case badgeBg
    case viewBg
    case viewVisible
    case viewOpacity
    case padLeft
}

internal enum NsIosCvAlign {
    case none, start, center, end, top, bottom, centerV, centerH, topEnd, bottomEnd, bottomStart
}

internal struct NsIosCvNodeSpec {
    var type: String
    var containerKind: NsIosCvContainerKind = .col
    var justify: String = "start"
    var alignItems: String = "start"
    var gap: CGFloat = 0
    var children: [NsIosCvNodeSpec] = []

    // Common layout/style
    var widthPt: CGFloat = -1   // -1 = wrap, -2 = match
    var heightPt: CGFloat = -1
    var weight: CGFloat = 0
    var margin = UIEdgeInsets.zero
    var padding = UIEdgeInsets.zero
    var bgColor: UIColor?
    var cornerRadius: CGFloat = 0
    var borderWidth: CGFloat = 0
    var borderColor: UIColor?
    var alignSelf: NsIosCvAlign = .none

    // Bindings
    var bind: String?
    var colorBind: String?
    var tintBind: String?
    var visibleBind: String?
    var bgBind: String?
    var opacityBind: String?
    var padLeftBind: String?
    var tapAction: String?

    // Text / Badge
    var text: String = ""
    var fontSize: CGFloat = 14
    var bold: Bool = false
    var italic: Bool = false
    var color: UIColor?
    var maxLines: Int = 0
    var textAlign: NSTextAlignment = .left
    var lineBreakMode: NSLineBreakMode = .byTruncatingTail
    var hideWhenEmpty: Bool = true

    // Image
    var src: String = ""
    var contentMode: UIView.ContentMode = .scaleAspectFill
    var placeholderColor: UIColor?
    var tintColor: UIColor?
}

internal struct NsIosCvCompiledTemplate {
    static let spanSizeFull = -1
    static let defaultName = "default"

    let name: String
    let reuseId: String
    let spanSize: Int
    let heightPt: CGFloat // <= 0 means wrap / fallback to rowHeight
    let root: NsIosCvNodeSpec
}

// MARK: - Lightweight Cell View Hierarchy (Zero Auto Layout overhead during 120Hz scrolling!)

private var cvCellMetaKey: UInt8 = 0
private var cvBoundImageUrlKey: UInt8 = 0

private final class NsIosCvNodeMeta {
    var widthPt: CGFloat = -1
    var heightPt: CGFloat = -1
    var weight: CGFloat = 0
    var margin = UIEdgeInsets.zero
    var padding = UIEdgeInsets.zero
    var alignSelf: NsIosCvAlign = .none
    var isCollapsed = false
}

private extension UIView {
    var cvMeta: NsIosCvNodeMeta {
        if let existing = objc_getAssociatedObject(self, &cvCellMetaKey) as? NsIosCvNodeMeta {
            return existing
        }
        let m = NsIosCvNodeMeta()
        objc_setAssociatedObject(self, &cvCellMetaKey, m, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
        return m
    }

    var cvBoundImageUrl: String? {
        get { objc_getAssociatedObject(self, &cvBoundImageUrlKey) as? String }
        set { objc_setAssociatedObject(self, &cvBoundImageUrlKey, newValue, .OBJC_ASSOCIATION_RETAIN_NONATOMIC) }
    }
}

private final class NsIosCvPaddedLabel: UILabel {
    override func drawText(in rect: CGRect) {
        let p = cvMeta.padding
        super.drawText(in: rect.inset(by: p))
    }

    override func sizeThatFits(_ size: CGSize) -> CGSize {
        let p = cvMeta.padding
        let inner = super.sizeThatFits(CGSize(
            width: max(0, size.width - p.left - p.right),
            height: max(0, size.height - p.top - p.bottom)
        ))
        return CGSize(width: ceil(inner.width) + p.left + p.right, height: ceil(inner.height) + p.top + p.bottom)
    }
}

private final class NsIosCvContainerView: UIView {
    let kind: NsIosCvContainerKind
    let justify: String
    let alignItems: String
    let gap: CGFloat

    init(kind: NsIosCvContainerKind, justify: String, alignItems: String, gap: CGFloat) {
        self.kind = kind
        self.justify = justify
        self.alignItems = alignItems
        self.gap = max(0, gap)
        super.init(frame: .zero)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) is not supported")
    }

    private func measureChild(_ child: UIView, maxW: CGFloat, maxH: CGFloat) -> CGSize {
        let m = child.cvMeta
        let targetW: CGFloat
        let targetH: CGFloat
        if m.widthPt >= 0 {
            targetW = m.widthPt
        } else if m.widthPt == -2 {
            targetW = maxW
        } else {
            let fit = child.sizeThatFits(CGSize(width: maxW, height: m.heightPt >= 0 ? m.heightPt : maxH))
            targetW = min(maxW, ceil(fit.width))
        }
        if m.heightPt >= 0 {
            targetH = m.heightPt
        } else if m.heightPt == -2 {
            targetH = maxH
        } else {
            let fit = child.sizeThatFits(CGSize(width: targetW > 0 ? targetW : maxW, height: maxH))
            targetH = min(maxH, ceil(fit.height))
        }
        return CGSize(width: max(0, targetW), height: max(0, targetH))
    }

    override func sizeThatFits(_ size: CGSize) -> CGSize {
        let p = cvMeta.padding
        let innerMaxW = max(0, size.width - p.left - p.right)
        let innerMaxH = max(0, size.height - p.top - p.bottom)
        let visible = subviews.filter { !$0.cvMeta.isCollapsed }
        guard !visible.isEmpty else {
            return CGSize(width: p.left + p.right, height: p.top + p.bottom)
        }

        switch kind {
        case .box:
            var maxW: CGFloat = 0
            var maxH: CGFloat = 0
            for child in visible {
                let m = child.cvMeta
                let s = measureChild(child, maxW: max(0, innerMaxW - m.margin.left - m.margin.right),
                                     maxH: max(0, innerMaxH - m.margin.top - m.margin.bottom))
                maxW = max(maxW, s.width + m.margin.left + m.margin.right)
                maxH = max(maxH, s.height + m.margin.top + m.margin.bottom)
            }
            return CGSize(width: maxW + p.left + p.right, height: maxH + p.top + p.bottom)
        case .row:
            var totalW: CGFloat = 0
            var maxH: CGFloat = 0
            for (idx, child) in visible.enumerated() {
                let m = child.cvMeta
                let s = measureChild(child, maxW: max(0, innerMaxW - totalW - m.margin.left - m.margin.right),
                                     maxH: max(0, innerMaxH - m.margin.top - m.margin.bottom))
                totalW += (idx > 0 ? gap : 0) + s.width + m.margin.left + m.margin.right
                maxH = max(maxH, s.height + m.margin.top + m.margin.bottom)
            }
            return CGSize(width: totalW + p.left + p.right, height: maxH + p.top + p.bottom)
        case .col:
            var maxW: CGFloat = 0
            var totalH: CGFloat = 0
            for (idx, child) in visible.enumerated() {
                let m = child.cvMeta
                let s = measureChild(child, maxW: max(0, innerMaxW - m.margin.left - m.margin.right),
                                     maxH: max(0, innerMaxH - m.margin.top - m.margin.bottom))
                maxW = max(maxW, s.width + m.margin.left + m.margin.right)
                totalH += (idx > 0 ? gap : 0) + s.height + m.margin.top + m.margin.bottom
            }
            return CGSize(width: maxW + p.left + p.right, height: totalH + p.top + p.bottom)
        }
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        let p = cvMeta.padding
        let innerW = max(0, bounds.width - p.left - p.right)
        let innerH = max(0, bounds.height - p.top - p.bottom)
        let visible = subviews.filter { !$0.cvMeta.isCollapsed }
        guard !visible.isEmpty else { return }

        switch kind {
        case .box:
            for child in visible {
                let m = child.cvMeta
                let availW = max(0, innerW - m.margin.left - m.margin.right)
                let availH = max(0, innerH - m.margin.top - m.margin.bottom)
                let s = measureChild(child, maxW: availW, maxH: availH)
                var x = p.left + m.margin.left
                var y = p.top + m.margin.top
                switch m.alignSelf {
                case .center:
                    x += (availW - s.width) * 0.5
                    y += (availH - s.height) * 0.5
                case .end, .topEnd:
                    x = p.left + innerW - m.margin.right - s.width
                case .bottomEnd:
                    x = p.left + innerW - m.margin.right - s.width
                    y = p.top + innerH - m.margin.bottom - s.height
                case .bottom, .bottomStart:
                    y = p.top + innerH - m.margin.bottom - s.height
                case .centerH:
                    x += (availW - s.width) * 0.5
                case .centerV:
                    y += (availH - s.height) * 0.5
                default: break
                }
                child.frame = CGRect(x: x, y: y, width: s.width, height: s.height)
            }
        case .row:
            let totalGap = visible.count > 1 ? CGFloat(visible.count - 1) * gap : 0
            var fixedW: CGFloat = 0
            var totalWeight: CGFloat = 0
            var sizes = Array(repeating: CGSize.zero, count: visible.count)
            for (i, child) in visible.enumerated() {
                let m = child.cvMeta
                fixedW += m.margin.left + m.margin.right
                if m.weight > 0 && m.widthPt < 0 {
                    totalWeight += m.weight
                } else {
                    let s = measureChild(child, maxW: max(0, innerW - m.margin.left - m.margin.right),
                                         maxH: max(0, innerH - m.margin.top - m.margin.bottom))
                    sizes[i] = s
                    fixedW += s.width
                }
            }
            let remaining = max(0, innerW - fixedW - totalGap)
            if totalWeight > 0 {
                for (i, child) in visible.enumerated() where child.cvMeta.weight > 0 && child.cvMeta.widthPt < 0 {
                    let m = child.cvMeta
                    let w = remaining * (m.weight / totalWeight)
                    let fit = child.sizeThatFits(CGSize(width: w, height: max(0, innerH - m.margin.top - m.margin.bottom)))
                    sizes[i] = CGSize(width: w, height: m.heightPt >= 0 ? m.heightPt : (m.heightPt == -2 ? max(0, innerH - m.margin.top - m.margin.bottom) : ceil(fit.height)))
                }
            }
            let contentW = sizes.reduce(CGFloat(0)) { $0 + $1.width } + visible.reduce(CGFloat(0)) { $0 + $1.cvMeta.margin.left + $1.cvMeta.margin.right } + totalGap
            let free = max(0, innerW - contentW)
            var x = p.left
            if justify == "center" { x += free * 0.5 }
            else if justify == "end" || justify == "flex-end" || justify == "right" { x += free }
            for (i, child) in visible.enumerated() {
                let m = child.cvMeta
                let s = sizes[i]
                let availH = max(0, innerH - m.margin.top - m.margin.bottom)
                var y = p.top + m.margin.top
                let align = m.alignSelf != .none ? m.alignSelf : (alignItems == "center" ? .center : (alignItems == "end" || alignItems == "flex-end" || alignItems == "bottom" ? .end : .start))
                if align == .center || align == .centerV { y += (availH - s.height) * 0.5 }
                else if align == .end || align == .bottom { y = p.top + innerH - m.margin.bottom - s.height }
                x += m.margin.left
                child.frame = CGRect(x: x, y: y, width: s.width, height: s.height)
                x += s.width + m.margin.right + gap
            }
        case .col:
            let totalGap = visible.count > 1 ? CGFloat(visible.count - 1) * gap : 0
            var fixedH: CGFloat = 0
            var totalWeight: CGFloat = 0
            var sizes = Array(repeating: CGSize.zero, count: visible.count)
            for (i, child) in visible.enumerated() {
                let m = child.cvMeta
                fixedH += m.margin.top + m.margin.bottom
                if m.weight > 0 && m.heightPt < 0 {
                    totalWeight += m.weight
                } else {
                    let s = measureChild(child, maxW: max(0, innerW - m.margin.left - m.margin.right),
                                         maxH: max(0, innerH - m.margin.top - m.margin.bottom))
                    sizes[i] = s
                    fixedH += s.height
                }
            }
            let remaining = max(0, innerH - fixedH - totalGap)
            if totalWeight > 0 {
                for (i, child) in visible.enumerated() where child.cvMeta.weight > 0 && child.cvMeta.heightPt < 0 {
                    let m = child.cvMeta
                    let h = remaining * (m.weight / totalWeight)
                    let fit = child.sizeThatFits(CGSize(width: max(0, innerW - m.margin.left - m.margin.right), height: h))
                    sizes[i] = CGSize(width: m.widthPt >= 0 ? m.widthPt : (m.widthPt == -2 ? max(0, innerW - m.margin.left - m.margin.right) : ceil(fit.width)), height: h)
                }
            }
            let contentH = sizes.reduce(CGFloat(0)) { $0 + $1.height } + visible.reduce(CGFloat(0)) { $0 + $1.cvMeta.margin.top + $1.cvMeta.margin.bottom } + totalGap
            let free = max(0, innerH - contentH)
            var y = p.top
            if justify == "center" { y += free * 0.5 }
            else if justify == "end" || justify == "flex-end" || justify == "bottom" { y += free }
            for (i, child) in visible.enumerated() {
                let m = child.cvMeta
                let s = sizes[i]
                let availW = max(0, innerW - m.margin.left - m.margin.right)
                var x = p.left + m.margin.left
                let align = m.alignSelf != .none ? m.alignSelf : (alignItems == "center" ? .center : (alignItems == "end" || alignItems == "flex-end" || alignItems == "right" ? .end : .start))
                if align == .center || align == .centerH { x += (availW - s.width) * 0.5 }
                else if align == .end { x = p.left + innerW - m.margin.right - s.width }
                y += m.margin.top
                child.frame = CGRect(x: x, y: y, width: s.width, height: s.height)
                y += s.height + m.margin.bottom + gap
            }
        }
    }
}

// MARK: - Slot Bindings & Cell

private struct NsIosCvSlotBinding {
    let kind: NsIosCvSlotKind
    let key: String
    let keyPath: [String]?
    let view: UIView
    let hintWidthPt: CGFloat
    let hintHeightPt: CGFloat
    let defaultText: String
    let defaultColor: UIColor?
    let hideWhenEmpty: Bool
    let defaultPadLeft: CGFloat
}

private final class NsIosCvActionTarget: NSObject {
    let action: String
    weak var cell: NsIosCvCell?
    var handler: ((Int, String) -> Void)?

    init(action: String, cell: NsIosCvCell) {
        self.action = action
        self.cell = cell
    }

    @objc func handleTap() {
        guard let cell = cell else { return }
        handler?(cell.boundIndex, action)
    }
}

private final class NsIosCvCell: UICollectionViewCell {
    private var compiledReuseId: String?
    private var rootView: UIView?
    private var slots: [NsIosCvSlotBinding] = []
    private var imageViews: [UIImageView] = []
    private var actionTargets: [NsIosCvActionTarget] = []
    var boundIndex: Int = -1

    func configureIfNeeded(template: NsIosCvCompiledTemplate, onAction: @escaping (Int, String) -> Void) {
        guard compiledReuseId != template.reuseId else { return }
        for sv in contentView.subviews { sv.removeFromSuperview() }
        slots.removeAll(keepingCapacity: true)
        imageViews.removeAll(keepingCapacity: true)
        actionTargets.removeAll(keepingCapacity: true)

        let built = buildTree(spec: template.root, onAction: onAction)
        contentView.addSubview(built)
        rootView = built
        compiledReuseId = template.reuseId
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        rootView?.frame = contentView.bounds
        rootView?.setNeedsLayout()
        rootView?.layoutIfNeeded()
    }

    override func prepareForReuse() {
        super.prepareForReuse()
        boundIndex = -1
        for img in imageViews {
            NsIosHttpHelper.shared.cancelLoad(for: img)
            img.cvBoundImageUrl = nil
            img.image = nil
        }
    }

    func cancelAllImageLoads() {
        for img in imageViews {
            NsIosHttpHelper.shared.cancelLoad(for: img)
            img.cvBoundImageUrl = nil
        }
    }

    private func buildTree(spec: NsIosCvNodeSpec, onAction: @escaping (Int, String) -> Void) -> UIView {
        let view: UIView
        switch spec.type {
        case "row", "col", "box", "stack":
            let container = NsIosCvContainerView(kind: spec.containerKind, justify: spec.justify, alignItems: spec.alignItems, gap: spec.gap)
            for childSpec in spec.children {
                container.addSubview(buildTree(spec: childSpec, onAction: onAction))
            }
            view = container
        case "text":
            let lbl = NsIosCvPaddedLabel()
            lbl.text = spec.text
            lbl.font = Self.makeFont(size: spec.fontSize, bold: spec.bold, italic: spec.italic)
            lbl.textColor = spec.color ?? UIColor(red: 0.067, green: 0.094, blue: 0.153, alpha: 1)
            lbl.numberOfLines = spec.maxLines
            lbl.textAlignment = spec.textAlign
            lbl.lineBreakMode = spec.lineBreakMode
            if let key = spec.bind {
                slots.append(NsIosCvSlotBinding(kind: .text, key: key, keyPath: Self.splitPath(key), view: lbl,
                                                hintWidthPt: 0, hintHeightPt: 0, defaultText: spec.text,
                                                defaultColor: nil, hideWhenEmpty: false, defaultPadLeft: 0))
            }
            if let key = spec.colorBind {
                slots.append(NsIosCvSlotBinding(kind: .textColor, key: key, keyPath: Self.splitPath(key), view: lbl,
                                                hintWidthPt: 0, hintHeightPt: 0, defaultText: "",
                                                defaultColor: lbl.textColor, hideWhenEmpty: false, defaultPadLeft: 0))
            }
            view = lbl
        case "image":
            let img = UIImageView()
            img.contentMode = spec.contentMode
            img.clipsToBounds = true
            if let tint = spec.tintColor { img.tintColor = tint }
            imageViews.append(img)
            if let key = spec.bind {
                slots.append(NsIosCvSlotBinding(kind: .image, key: key, keyPath: Self.splitPath(key), view: img,
                                                hintWidthPt: max(0, spec.widthPt), hintHeightPt: max(0, spec.heightPt),
                                                defaultText: spec.src, defaultColor: nil, hideWhenEmpty: false, defaultPadLeft: 0))
            } else if !spec.src.isEmpty {
                Self.loadImage(img, url: spec.src, hintW: max(0, spec.widthPt), hintH: max(0, spec.heightPt))
            }
            if let key = spec.tintBind {
                slots.append(NsIosCvSlotBinding(kind: .imageTint, key: key, keyPath: Self.splitPath(key), view: img,
                                                hintWidthPt: 0, hintHeightPt: 0, defaultText: "",
                                                defaultColor: spec.tintColor, hideWhenEmpty: false, defaultPadLeft: 0))
            }
            view = img
        case "badge":
            let lbl = NsIosCvPaddedLabel()
            lbl.text = spec.text
            lbl.textAlignment = .center
            lbl.numberOfLines = 1
            lbl.font = Self.makeFont(size: spec.fontSize, bold: spec.bold, italic: false)
            lbl.textColor = spec.color ?? .white
            lbl.backgroundColor = spec.bgColor ?? UIColor(red: 0.23, green: 0.51, blue: 0.96, alpha: 1)
            lbl.layer.cornerRadius = spec.cornerRadius
            lbl.layer.masksToBounds = true
            if spec.hideWhenEmpty && spec.text.isEmpty && spec.bind != nil {
                lbl.isHidden = true
                lbl.cvMeta.isCollapsed = true
            }
            if let key = spec.bind {
                slots.append(NsIosCvSlotBinding(kind: .badgeText, key: key, keyPath: Self.splitPath(key), view: lbl,
                                                hintWidthPt: 0, hintHeightPt: 0, defaultText: spec.text,
                                                defaultColor: nil, hideWhenEmpty: spec.hideWhenEmpty, defaultPadLeft: 0))
            }
            if let key = spec.colorBind {
                slots.append(NsIosCvSlotBinding(kind: .textColor, key: key, keyPath: Self.splitPath(key), view: lbl,
                                                hintWidthPt: 0, hintHeightPt: 0, defaultText: "",
                                                defaultColor: lbl.textColor, hideWhenEmpty: false, defaultPadLeft: 0))
            }
            if let key = spec.bgBind {
                slots.append(NsIosCvSlotBinding(kind: .badgeBg, key: key, keyPath: Self.splitPath(key), view: lbl,
                                                hintWidthPt: 0, hintHeightPt: 0, defaultText: "",
                                                defaultColor: lbl.backgroundColor, hideWhenEmpty: false, defaultPadLeft: 0))
            }
            view = lbl
        default:
            view = UIView()
        }

        let meta = view.cvMeta
        meta.widthPt = spec.widthPt
        meta.heightPt = spec.heightPt
        meta.weight = spec.weight
        meta.margin = spec.margin
        meta.padding = spec.padding
        meta.alignSelf = spec.alignSelf

        if spec.type != "badge" {
            if let bg = spec.bgColor ?? spec.placeholderColor { view.backgroundColor = bg }
            if spec.cornerRadius > 0 {
                view.layer.cornerRadius = spec.cornerRadius
                view.clipsToBounds = true
            }
            if spec.borderWidth > 0 {
                view.layer.borderWidth = spec.borderWidth
                view.layer.borderColor = (spec.borderColor ?? UIColor(white: 0.9, alpha: 1)).cgColor
            }
        } else if spec.borderWidth > 0 {
            view.layer.borderWidth = spec.borderWidth
            view.layer.borderColor = (spec.borderColor ?? UIColor(white: 0.9, alpha: 1)).cgColor
        }

        if let key = spec.bgBind, spec.type != "badge" {
            slots.append(NsIosCvSlotBinding(kind: .viewBg, key: key, keyPath: Self.splitPath(key), view: view,
                                            hintWidthPt: 0, hintHeightPt: 0, defaultText: "",
                                            defaultColor: spec.bgColor ?? .clear, hideWhenEmpty: false, defaultPadLeft: 0))
        }
        if let key = spec.visibleBind {
            slots.append(NsIosCvSlotBinding(kind: .viewVisible, key: key, keyPath: Self.splitPath(key), view: view,
                                            hintWidthPt: 0, hintHeightPt: 0, defaultText: "",
                                            defaultColor: nil, hideWhenEmpty: false, defaultPadLeft: 0))
        }
        if let key = spec.opacityBind {
            slots.append(NsIosCvSlotBinding(kind: .viewOpacity, key: key, keyPath: Self.splitPath(key), view: view,
                                            hintWidthPt: 0, hintHeightPt: 0, defaultText: "",
                                            defaultColor: nil, hideWhenEmpty: false, defaultPadLeft: 0))
        }
        if let key = spec.padLeftBind {
            slots.append(NsIosCvSlotBinding(kind: .padLeft, key: key, keyPath: Self.splitPath(key), view: view,
                                            hintWidthPt: 0, hintHeightPt: 0, defaultText: "",
                                            defaultColor: nil, hideWhenEmpty: false, defaultPadLeft: spec.padding.left))
        }
        if let action = spec.tapAction {
            view.isUserInteractionEnabled = true
            let target = NsIosCvActionTarget(action: action, cell: self)
            target.handler = onAction
            actionTargets.append(target)
            let tap = UITapGestureRecognizer(target: target, action: #selector(NsIosCvActionTarget.handleTap))
            view.addGestureRecognizer(tap)
        }

        return view
    }

    func bind(item: [String: Any], index: Int) {
        boundIndex = index
        var layoutDirty = false
        for slot in slots {
            let raw = Self.resolve(item: item, key: slot.key, path: slot.keyPath)
            switch slot.kind {
            case .text:
                if let lbl = slot.view as? UILabel {
                    let s = Self.rawToString(raw, fallback: slot.defaultText)
                    if lbl.text != s { lbl.text = s }
                }
            case .textColor:
                if let lbl = slot.view as? UILabel {
                    if let c = Self.parseColor(raw) ?? slot.defaultColor { lbl.textColor = c }
                }
            case .image:
                if let img = slot.view as? UIImageView {
                    let url = Self.rawToString(raw, fallback: slot.defaultText)
                    if url.isEmpty {
                        if img.cvBoundImageUrl != nil {
                            NsIosHttpHelper.shared.cancelLoad(for: img)
                            img.cvBoundImageUrl = nil
                            img.image = nil
                        }
                    } else if url != img.cvBoundImageUrl {
                        Self.loadImage(img, url: url, hintW: slot.hintWidthPt, hintH: slot.hintHeightPt)
                    }
                }
            case .imageTint:
                if let img = slot.view as? UIImageView {
                    if let c = Self.parseColor(raw) ?? slot.defaultColor {
                        img.tintColor = c
                        if let cur = img.image { img.image = cur.withRenderingMode(.alwaysTemplate) }
                    } else {
                        img.tintColor = nil
                        if let cur = img.image { img.image = cur.withRenderingMode(.alwaysOriginal) }
                    }
                }
            case .badgeText:
                if let lbl = slot.view as? UILabel {
                    let s = Self.rawToString(raw, fallback: slot.defaultText)
                    if slot.hideWhenEmpty {
                        let collapsed = s.isEmpty
                        if lbl.cvMeta.isCollapsed != collapsed {
                            lbl.cvMeta.isCollapsed = collapsed
                            lbl.isHidden = collapsed
                            layoutDirty = true
                        }
                        if collapsed { continue }
                    }
                    if lbl.text != s { lbl.text = s }
                }
            case .badgeBg, .viewBg:
                if let c = Self.parseColor(raw) ?? slot.defaultColor {
                    slot.view.backgroundColor = c
                }
            case .viewVisible:
                let (hidden, collapsed) = Self.resolveVisibility(raw)
                if slot.view.isHidden != hidden || slot.view.cvMeta.isCollapsed != collapsed {
                    slot.view.isHidden = hidden
                    slot.view.cvMeta.isCollapsed = collapsed
                    layoutDirty = true
                }
            case .viewOpacity:
                let alpha: CGFloat
                if let n = raw as? NSNumber { alpha = min(1, max(0, CGFloat(n.doubleValue))) }
                else if let s = raw as? String, let d = Double(s) { alpha = min(1, max(0, CGFloat(d))) }
                else { alpha = 1 }
                if slot.view.alpha != alpha { slot.view.alpha = alpha }
            case .padLeft:
                let padL: CGFloat
                if let n = raw as? NSNumber { padL = max(0, CGFloat(n.doubleValue)) }
                else if let s = raw as? String, let d = Double(s) { padL = max(0, CGFloat(d)) }
                else { padL = slot.defaultPadLeft }
                if slot.view.cvMeta.padding.left != padL {
                    slot.view.cvMeta.padding.left = padL
                    layoutDirty = true
                }
            }
        }
        if layoutDirty {
            rootView?.setNeedsLayout()
        }
    }

    private static func loadImage(_ img: UIImageView, url: String, hintW: CGFloat, hintH: CGFloat) {
        img.cvBoundImageUrl = url
        if url.hasPrefix("res://") {
            NsIosHttpHelper.shared.cancelLoad(for: img)
            img.image = UIImage(named: String(url.dropFirst(6)))
        } else {
            let scale = max(1, Float(img.window?.screen.scale ?? UIScreen.main.scale))
            let hintWPx = hintW > 0 ? Int32((Float(hintW) * scale).rounded()) : 0
            let hintHPx = hintH > 0 ? Int32((Float(hintH) * scale).rounded()) : 0
            NsIosHttpHelper.shared.loadImage(into: img, url: url, hintWidthPx: hintWPx, hintHeightPx: hintHPx)
        }
    }

    private static func makeFont(size: CGFloat, bold: Bool, italic: Bool) -> UIFont {
        let base = UIFont.systemFont(ofSize: size, weight: bold ? .bold : .regular)
        if italic, let desc = base.fontDescriptor.withSymbolicTraits(bold ? [.traitBold, .traitItalic] : [.traitItalic]) {
            return UIFont(descriptor: desc, size: size)
        }
        return base
    }

    private static func splitPath(_ key: String) -> [String]? {
        key.contains(".") ? key.split(separator: ".").map(String.init) : nil
    }

    private static func resolve(item: [String: Any], key: String, path: [String]?) -> Any? {
        guard let path = path else { return item[key] }
        var cur: Any? = item
        for seg in path {
            guard let dict = cur as? [String: Any] else { return nil }
            cur = dict[seg]
            if cur == nil { return nil }
        }
        return cur
    }

    private static func rawToString(_ raw: Any?, fallback: String) -> String {
        guard let raw = raw, !(raw is NSNull) else { return fallback }
        if let s = raw as? String { return s }
        return String(describing: raw)
    }

    private static func resolveVisibility(_ raw: Any?) -> (Bool, Bool) {
        guard let raw = raw, !(raw is NSNull) else { return (true, true) }
        if let b = raw as? Bool { return b ? (false, false) : (true, true) }
        if let n = raw as? NSNumber { return n.doubleValue != 0 ? (false, false) : (true, true) }
        if let s = raw as? String {
            switch s.trimmingCharacters(in: .whitespaces).lowercased() {
            case "", "false", "0", "gone", "collapse", "collapsed", "none": return (true, true)
            case "invisible", "hidden": return (true, false)
            default: return (false, false)
            }
        }
        return (false, false)
    }

    private static func parseColor(_ raw: Any?) -> UIColor? {
        guard let raw = raw, !(raw is NSNull) else { return nil }
        if let n = raw as? NSNumber { return NsIosColor.fromArgb(n.int32Value) }
        if let s = raw as? String { return NsIosColor.parseCssHex(s) }
        return nil
    }
}

// MARK: - Custom FlowLayout

internal final class NsIosCvFlowLayout: UICollectionViewFlowLayout {
    override init() {
        super.init()
        minimumLineSpacing = 0
        minimumInteritemSpacing = 0
        sectionInset = .zero
        scrollDirection = .vertical
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) is not supported")
    }
}

// MARK: - Controller

internal final class NsIosCollectionViewController: NSObject, UICollectionViewDataSource, UICollectionViewDelegateFlowLayout {
    private weak var collectionView: UICollectionView?
    private let layout: NsIosCvFlowLayout
    private let nodeId: Int32
    private let emitValueEvent: (String, String) -> Void

    private var items: [[String: Any]] = []
    private var templatesByName: [String: NsIosCvCompiledTemplate] = [:]
    private var defaultTemplate: NsIosCvCompiledTemplate
    private var registeredReuseIds = Set<String>()

    private var templateKeyField = "_template"
    private var explicitSpanCount: Int = 0
    private var colWidthPt: CGFloat = 0
    private var rowHeightPt: CGFloat = 0
    private var itemSpacingPt: CGFloat = 0
    private var loadMoreThreshold: Int = 5
    private var loadMoreFiredForCount: Int = -1
    private var scrollEventsEnabled = false
    private var scrollThrottleSec: CFTimeInterval = 0.016
    private var lastScrollEmitTime: CFTimeInterval = 0
    private var pendingScrollEmit = false
    private var recyclePoolSize: Int = 16
    private var destroyed = false

    init(collectionView: UICollectionView, layout: NsIosCvFlowLayout, nodeId: Int32, emitValueEvent: @escaping (String, String) -> Void) {
        self.collectionView = collectionView
        self.layout = layout
        self.nodeId = nodeId
        self.emitValueEvent = emitValueEvent
        self.defaultTemplate = Self.makeFallbackTemplate()
        super.init()

        templatesByName[NsIosCvCompiledTemplate.defaultName] = defaultTemplate
        collectionView.dataSource = self
        collectionView.delegate = self
        registerReuseId(defaultTemplate.reuseId)
    }

    private static func makeFallbackTemplate() -> NsIosCvCompiledTemplate {
        var spec = NsIosCvNodeSpec(type: "text")
        spec.bind = "title"
        spec.fontSize = 15
        spec.maxLines = 2
        spec.widthPt = -2
        spec.heightPt = -1
        spec.padding = UIEdgeInsets(top: 10, left: 12, bottom: 10, right: 12)
        return NsIosCvCompiledTemplate(name: NsIosCvCompiledTemplate.defaultName, reuseId: "cv_default", spanSize: 1, heightPt: -1, root: spec)
    }

    private func registerReuseId(_ id: String) {
        guard !registeredReuseIds.contains(id) else { return }
        registeredReuseIds.insert(id)
        collectionView?.register(NsIosCvCell.self, forCellWithReuseIdentifier: id)
    }

    private func effectiveSpanCount() -> Int {
        if explicitSpanCount > 0 { return explicitSpanCount }
        if colWidthPt > 0, let cv = collectionView {
            let extent = layout.scrollDirection == .vertical ? cv.bounds.width : cv.bounds.height
            if extent > 0 { return max(1, Int(floor(extent / colWidthPt))) }
        }
        return 1
    }

    private func template(for index: Int) -> NsIosCvCompiledTemplate {
        guard index >= 0 && index < items.count else { return defaultTemplate }
        if let key = items[index][templateKeyField] as? String, let tpl = templatesByName[key] {
            return tpl
        }
        return templatesByName[NsIosCvCompiledTemplate.defaultName] ?? defaultTemplate
    }

    // MARK: - Public Mutators

    func setTemplatesJson(_ json: String) {
        let compiled = Self.compileTemplates(json)
        templatesByName.removeAll(keepingCapacity: true)
        if compiled.isEmpty {
            defaultTemplate = Self.makeFallbackTemplate()
            templatesByName[NsIosCvCompiledTemplate.defaultName] = defaultTemplate
            registerReuseId(defaultTemplate.reuseId)
        } else {
            for tpl in compiled {
                templatesByName[tpl.name] = tpl
                registerReuseId(tpl.reuseId)
            }
            defaultTemplate = templatesByName[NsIosCvCompiledTemplate.defaultName] ?? compiled[0]
        }
        collectionView?.reloadData()
    }

    func setItemsJson(_ json: String) {
        let oldCount = items.count
        items = Self.parseItemsArray(json)
        if items.count > oldCount || items.isEmpty { loadMoreFiredForCount = -1 }
        collectionView?.reloadData()
    }

    func applyPatchesJson(_ json: String) {
        guard let data = json.data(using: .utf8),
              let ops = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]],
              !ops.isEmpty else { return }
        let oldCount = items.count

        // Fall back to reloadData when off-window so UICollectionView never asserts on batch deltas.
        let canBatch = (collectionView?.window != nil)
        if canBatch, let cv = collectionView, ops.count == 1, let opObj = ops.first {
            let op = ((opObj["op"] as? String) ?? "").trimmingCharacters(in: .whitespaces).lowercased()
            if applySingleBatchOp(op, obj: opObj, on: cv) {
                if items.count > oldCount || items.isEmpty { loadMoreFiredForCount = -1 }
                return
            }
        }

        for opObj in ops {
            let op = ((opObj["op"] as? String) ?? "").trimmingCharacters(in: .whitespaces).lowercased()
            switch op {
            case "append":
                if let arr = opObj["items"] as? [Any] { items.append(contentsOf: Self.unwrapItems(arr)) }
            case "insert":
                if let arr = opObj["items"] as? [Any] {
                    let parsed = Self.unwrapItems(arr)
                    let idx = min(max(0, (opObj["index"] as? NSNumber)?.intValue ?? items.count), items.count)
                    items.insert(contentsOf: parsed, at: idx)
                }
            case "remove":
                let idx = (opObj["index"] as? NSNumber)?.intValue ?? -1
                let count = (opObj["count"] as? NSNumber)?.intValue ?? 1
                if idx >= 0 && idx < items.count && count > 0 {
                    let actual = min(count, items.count - idx)
                    items.removeSubrange(idx..<(idx + actual))
                }
            case "update":
                let idx = (opObj["index"] as? NSNumber)?.intValue ?? -1
                guard idx >= 0 && idx < items.count else { continue }
                if let single = opObj["item"] as? [String: Any] {
                    items[idx] = single
                } else if let arr = opObj["items"] as? [Any] {
                    let parsed = Self.unwrapItems(arr)
                    let count = min(parsed.count, items.count - idx)
                    for k in 0..<count { items[idx + k] = parsed[k] }
                }
            case "move":
                let from = (opObj["from"] as? NSNumber)?.intValue ?? -1
                let to = (opObj["to"] as? NSNumber)?.intValue ?? -1
                if from >= 0 && from < items.count && to >= 0 && to < items.count && from != to {
                    let moved = items.remove(at: from)
                    items.insert(moved, at: to)
                }
            case "replace":
                items = (opObj["items"] as? [Any]).map(Self.unwrapItems) ?? []
            default: break
            }
        }
        if items.count > oldCount || items.isEmpty { loadMoreFiredForCount = -1 }
        collectionView?.reloadData()
    }

    private func applySingleBatchOp(_ op: String, obj: [String: Any], on cv: UICollectionView) -> Bool {
        switch op {
        case "append":
            guard let arr = obj["items"] as? [Any] else { return false }
            let parsed = Self.unwrapItems(arr)
            guard !parsed.isEmpty else { return true }
            let start = items.count
            let paths = (start..<(start + parsed.count)).map { IndexPath(item: $0, section: 0) }
            cv.performBatchUpdates({
                self.items.append(contentsOf: parsed)
                cv.insertItems(at: paths)
            })
            return true
        case "insert":
            guard let arr = obj["items"] as? [Any] else { return false }
            let parsed = Self.unwrapItems(arr)
            guard !parsed.isEmpty else { return true }
            let idx = min(max(0, (obj["index"] as? NSNumber)?.intValue ?? items.count), items.count)
            let paths = (idx..<(idx + parsed.count)).map { IndexPath(item: $0, section: 0) }
            cv.performBatchUpdates({
                self.items.insert(contentsOf: parsed, at: idx)
                cv.insertItems(at: paths)
            })
            return true
        case "remove":
            let idx = (obj["index"] as? NSNumber)?.intValue ?? -1
            let count = (obj["count"] as? NSNumber)?.intValue ?? 1
            guard idx >= 0 && idx < items.count && count > 0 else { return true }
            let actual = min(count, items.count - idx)
            let paths = (idx..<(idx + actual)).map { IndexPath(item: $0, section: 0) }
            cv.performBatchUpdates({
                self.items.removeSubrange(idx..<(idx + actual))
                cv.deleteItems(at: paths)
            })
            return true
        case "update":
            let idx = (obj["index"] as? NSNumber)?.intValue ?? -1
            guard idx >= 0 && idx < items.count else { return true }
            if let single = obj["item"] as? [String: Any] {
                cv.performBatchUpdates({
                    self.items[idx] = single
                    cv.reloadItems(at: [IndexPath(item: idx, section: 0)])
                })
                return true
            }
            guard let arr = obj["items"] as? [Any] else { return false }
            let parsed = Self.unwrapItems(arr)
            let count = min(parsed.count, items.count - idx)
            guard count > 0 else { return true }
            let paths = (idx..<(idx + count)).map { IndexPath(item: $0, section: 0) }
            cv.performBatchUpdates({
                for k in 0..<count { self.items[idx + k] = parsed[k] }
                cv.reloadItems(at: paths)
            })
            return true
        case "move":
            let from = (obj["from"] as? NSNumber)?.intValue ?? -1
            let to = (obj["to"] as? NSNumber)?.intValue ?? -1
            guard from >= 0 && from < items.count && to >= 0 && to < items.count && from != to else { return true }
            cv.performBatchUpdates({
                let moved = self.items.remove(at: from)
                self.items.insert(moved, at: to)
                cv.moveItem(at: IndexPath(item: from, section: 0), to: IndexPath(item: to, section: 0))
            })
            return true
        default:
            return false
        }
    }

    func setTemplateKeyField(_ field: String) {
        let trimmed = field.trimmingCharacters(in: .whitespacesAndNewlines)
        if !trimmed.isEmpty && trimmed != templateKeyField {
            templateKeyField = trimmed
            collectionView?.reloadData()
        }
    }

    func setOrientation(_ value: Int) {
        let next: UICollectionView.ScrollDirection = (value == 1) ? .horizontal : .vertical
        guard layout.scrollDirection != next else { return }
        layout.scrollDirection = next
        collectionView?.alwaysBounceVertical = (next == .vertical)
        collectionView?.alwaysBounceHorizontal = (next == .horizontal)
        layout.invalidateLayout()
    }

    func setSpanCount(_ count: Int) {
        explicitSpanCount = max(0, count)
        layout.invalidateLayout()
    }

    func setColWidthPt(_ widthPt: CGFloat) {
        colWidthPt = (widthPt.isFinite && widthPt > 0) ? widthPt : 0
        layout.invalidateLayout()
    }

    func setRowHeightPt(_ heightPt: CGFloat) {
        rowHeightPt = (heightPt.isFinite && heightPt > 0) ? heightPt : 0
        layout.invalidateLayout()
    }

    func setItemSpacingPt(_ spacingPt: CGFloat) {
        let v = (spacingPt.isFinite && spacingPt > 0) ? spacingPt : 0
        guard itemSpacingPt != v else { return }
        itemSpacingPt = v
        layout.minimumLineSpacing = v
        layout.minimumInteritemSpacing = v
        layout.invalidateLayout()
    }

    func setLoadMoreThreshold(_ threshold: Int) {
        loadMoreThreshold = max(0, threshold)
        if loadMoreThreshold == 0 { loadMoreFiredForCount = -1 }
    }

    func setScrollEventsEnabled(_ enabled: Bool) {
        scrollEventsEnabled = enabled
        if !enabled { pendingScrollEmit = false }
    }

    func setScrollThrottleMs(_ ms: Int) {
        scrollThrottleSec = CFTimeInterval(min(1000, max(0, ms))) / 1000.0
    }

    func setRecyclePoolSize(_ size: Int) {
        recyclePoolSize = min(64, max(2, size))
    }

    func scrollToIndex(_ index: Int, animated: Bool) {
        guard !items.isEmpty, let cv = collectionView else { return }
        let clamped = min(max(0, index), items.count - 1)
        let pos: UICollectionView.ScrollPosition = layout.scrollDirection == .vertical ? .top : .left
        cv.scrollToItem(at: IndexPath(item: clamped, section: 0), at: pos, animated: animated)
    }

    func destroy() {
        guard !destroyed else { return }
        destroyed = true
        if let cv = collectionView {
            for cell in cv.visibleCells {
                (cell as? NsIosCvCell)?.cancelAllImageLoads()
            }
            cv.dataSource = nil
            cv.delegate = nil
        }
    }

    // MARK: - UICollectionViewDataSource & Delegate

    func collectionView(_ collectionView: UICollectionView, numberOfItemsInSection section: Int) -> Int {
        items.count
    }

    func collectionView(_ collectionView: UICollectionView, cellForItemAt indexPath: IndexPath) -> UICollectionViewCell {
        let tpl = template(for: indexPath.item)
        registerReuseId(tpl.reuseId)
        let cell = collectionView.dequeueReusableCell(withReuseIdentifier: tpl.reuseId, for: indexPath) as! NsIosCvCell
        cell.configureIfNeeded(template: tpl) { [weak self] pos, action in
            guard let self = self, !self.destroyed else { return }
            self.emitValueEvent("itemAction", "\(pos):\(action)")
        }
        cell.bind(item: items[indexPath.item], index: indexPath.item)
        return cell
    }

    func collectionView(_ collectionView: UICollectionView, didSelectItemAt indexPath: IndexPath) {
        guard !destroyed else { return }
        emitValueEvent("itemTap", String(indexPath.item))
    }

    func collectionView(_ collectionView: UICollectionView, layout collectionViewLayout: UICollectionViewLayout, sizeForItemAt indexPath: IndexPath) -> CGSize {
        let tpl = template(for: indexPath.item)
        let spanCount = effectiveSpanCount()
        let spanSize = tpl.spanSize == NsIosCvCompiledTemplate.spanSizeFull
            ? spanCount
            : min(max(1, tpl.spanSize), spanCount)
        let isVertical = layout.scrollDirection == .vertical

        if isVertical {
            let totalW = max(1, collectionView.bounds.width)
            let gaps = spanCount > 1 ? CGFloat(spanCount - 1) * itemSpacingPt : 0
            let cellW: CGFloat
            if spanSize >= spanCount {
                cellW = totalW
            } else {
                cellW = floor(((totalW - gaps) / CGFloat(spanCount)) * CGFloat(spanSize) + CGFloat(spanSize - 1) * itemSpacingPt)
            }
            let h: CGFloat
            if tpl.heightPt > 0 { h = tpl.heightPt }
            else if rowHeightPt > 0 { h = rowHeightPt }
            else if tpl.root.heightPt > 0 { h = tpl.root.heightPt }
            else { h = 64 }
            return CGSize(width: max(1, cellW), height: max(1, h))
        } else {
            let totalH = max(1, collectionView.bounds.height)
            let w: CGFloat
            if tpl.root.widthPt > 0 { w = tpl.root.widthPt }
            else if colWidthPt > 0 { w = colWidthPt }
            else { w = 140 }
            let gaps = spanCount > 1 ? CGFloat(spanCount - 1) * itemSpacingPt : 0
            let h = spanSize >= spanCount ? totalH : floor((totalH - gaps) / CGFloat(spanCount))
            return CGSize(width: max(1, w), height: max(1, h))
        }
    }

    func scrollViewDidScroll(_ scrollView: UIScrollView) {
        guard !destroyed, let cv = collectionView else { return }
        let visiblePaths = cv.indexPathsForVisibleItems
        var firstVisible = -1
        var lastVisible = -1
        if !visiblePaths.isEmpty {
            let sorted = visiblePaths.map(\.item).sorted()
            firstVisible = sorted.first ?? -1
            lastVisible = sorted.last ?? -1
        }

        let total = items.count
        if loadMoreThreshold > 0 && total > 0 && lastVisible >= 0 && loadMoreFiredForCount != total {
            if lastVisible >= total - loadMoreThreshold {
                loadMoreFiredForCount = total
                emitValueEvent("loadMoreItems", String(total))
            }
        }

        if scrollEventsEnabled {
            let now = CACurrentMediaTime()
            if now - lastScrollEmitTime >= scrollThrottleSec {
                emitScrollSnapshot(scrollView, firstVisible: firstVisible, lastVisible: lastVisible, now: now)
            } else {
                pendingScrollEmit = true
            }
        }
    }

    func scrollViewDidEndDecelerating(_ scrollView: UIScrollView) {
        flushPendingScroll(scrollView)
    }

    func scrollViewDidEndDragging(_ scrollView: UIScrollView, willDecelerate decelerate: Bool) {
        if !decelerate { flushPendingScroll(scrollView) }
    }

    private func flushPendingScroll(_ scrollView: UIScrollView) {
        guard !destroyed, scrollEventsEnabled, pendingScrollEmit, let cv = collectionView else { return }
        let sorted = cv.indexPathsForVisibleItems.map(\.item).sorted()
        emitScrollSnapshot(scrollView, firstVisible: sorted.first ?? -1, lastVisible: sorted.last ?? -1, now: CACurrentMediaTime())
    }

    private func emitScrollSnapshot(_ sv: UIScrollView, firstVisible: Int, lastVisible: Int, now: CFTimeInterval) {
        lastScrollEmitTime = now
        pendingScrollEmit = false
        let ox = Int(sv.contentOffset.x.rounded())
        let oy = Int(sv.contentOffset.y.rounded())
        emitValueEvent("scroll", "\(ox),\(oy),\(firstVisible),\(lastVisible)")
    }

    // MARK: - JSON Parsing

    private static func parseItemsArray(_ json: String) -> [[String: Any]] {
        let trimmed = json.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.hasPrefix("["),
              let data = trimmed.data(using: .utf8),
              let arr = try? JSONSerialization.jsonObject(with: data) as? [Any] else {
            return []
        }
        return unwrapItems(arr)
    }

    private static func unwrapItems(_ arr: [Any]) -> [[String: Any]] {
        arr.map { elem in
            if let dict = elem as? [String: Any] { return dict }
            return ["title": elem is NSNull ? "" : String(describing: elem)]
        }
    }

    private static func compileTemplates(_ json: String) -> [NsIosCvCompiledTemplate] {
        let trimmed = json.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty,
              let data = trimmed.data(using: .utf8),
              let parsed = try? JSONSerialization.jsonObject(with: data) else {
            return []
        }
        var out: [NsIosCvCompiledTemplate] = []
        if let arr = parsed as? [[String: Any]] {
            for (idx, obj) in arr.enumerated() {
                let name = ((obj["name"] as? String)?.trimmingCharacters(in: .whitespaces)).flatMap { $0.isEmpty ? nil : $0 } ?? NsIosCvCompiledTemplate.defaultName
                if let tpl = parseTemplate(name: name, reuseId: "cv_\(idx)_\(name)", obj: obj) {
                    out.append(tpl)
                }
            }
        } else if let dict = parsed as? [String: Any] {
            for (idx, (key, rawVal)) in dict.enumerated() {
                guard let obj = rawVal as? [String: Any] else { continue }
                let name = ((obj["name"] as? String)?.trimmingCharacters(in: .whitespaces)).flatMap { $0.isEmpty ? nil : $0 } ?? key
                if let tpl = parseTemplate(name: name, reuseId: "cv_\(idx)_\(name)", obj: obj) {
                    out.append(tpl)
                }
            }
        }
        return out
    }

    private static func parseTemplate(name: String, reuseId: String, obj: [String: Any]) -> NsIosCvCompiledTemplate? {
        let rootObj = (obj["root"] as? [String: Any]) ?? obj
        guard let rootSpec = parseNodeSpec(rootObj) else { return nil }
        let spanSize: Int
        if let n = obj["spanSize"] as? NSNumber {
            spanSize = n.intValue < 0 ? NsIosCvCompiledTemplate.spanSizeFull : max(1, n.intValue)
        } else if let s = obj["spanSize"] as? String {
            let l = s.trimmingCharacters(in: .whitespaces).lowercased()
            spanSize = (l == "full" || l == "all" || l == "match") ? NsIosCvCompiledTemplate.spanSizeFull : max(1, Int(l) ?? 1)
        } else {
            spanSize = 1
        }
        let hPt = (obj["height"] as? NSNumber).map { CGFloat($0.doubleValue) } ?? -1
        return NsIosCvCompiledTemplate(name: name, reuseId: reuseId, spanSize: spanSize, heightPt: hPt > 0 ? hPt : -1, root: rootSpec)
    }

    private static func parseNodeSpec(_ obj: [String: Any]) -> NsIosCvNodeSpec? {
        let rawType = ((obj["type"] as? String) ?? "").trimmingCharacters(in: .whitespaces).lowercased()
        guard ["row", "col", "box", "stack", "text", "image", "badge"].contains(rawType) else { return nil }
        var spec = NsIosCvNodeSpec(type: rawType)
        let isContainer = (rawType == "row" || rawType == "col" || rawType == "box" || rawType == "stack")
        spec.widthPt = parseDim(obj["width"], defaultVal: isContainer ? -2 : -1)
        spec.heightPt = parseDim(obj["height"], defaultVal: -1)
        spec.weight = max(0, CGFloat((obj["weight"] as? NSNumber)?.doubleValue ?? 0))
        spec.margin = parseEdges(obj, prefix: "margin")
        spec.padding = parseEdges(obj, prefix: "padding")
        spec.bgColor = parseColorVal(obj["bgColor"] ?? obj["backgroundColor"])
        spec.cornerRadius = max(0, CGFloat((obj["cornerRadius"] as? NSNumber)?.doubleValue ?? 0))
        spec.borderWidth = max(0, CGFloat((obj["borderWidth"] as? NSNumber)?.doubleValue ?? 0))
        spec.borderColor = parseColorVal(obj["borderColor"])
        spec.alignSelf = parseAlign((obj["alignSelf"] as? String) ?? "")
        spec.visibleBind = nonBlank(obj["visibleBind"])
        spec.bgBind = nonBlank(obj["bgBind"])
        spec.opacityBind = nonBlank(obj["opacityBind"])
        spec.padLeftBind = nonBlank(obj["padLeftBind"])
        spec.tapAction = nonBlank(obj["tapAction"])

        switch rawType {
        case "row", "col", "box", "stack":
            spec.containerKind = rawType == "row" ? .row : (rawType == "col" ? .col : .box)
            spec.gap = max(0, CGFloat((obj["gap"] as? NSNumber)?.doubleValue ?? 0))
            spec.justify = ((obj["justifyContent"] as? String) ?? "start").lowercased()
            spec.alignItems = ((obj["alignItems"] as? String) ?? "start").lowercased()
            if let arr = obj["children"] as? [[String: Any]] {
                spec.children = arr.compactMap(parseNodeSpec)
            }
        case "text":
            spec.text = (obj["text"] as? String) ?? ""
            spec.bind = nonBlank(obj["bind"])
            let fs = (obj["fontSize"] as? NSNumber)?.doubleValue ?? 14
            spec.fontSize = CGFloat(fs > 0 ? fs : 14)
            spec.bold = (obj["bold"] as? Bool) ?? false
            spec.italic = (obj["italic"] as? Bool) ?? false
            spec.color = parseColorVal(obj["color"])
            spec.colorBind = nonBlank(obj["colorBind"])
            spec.maxLines = max(0, (obj["maxLines"] as? NSNumber)?.intValue ?? 0)
            switch ((obj["align"] as? String) ?? "").lowercased() {
            case "center": spec.textAlign = .center
            case "right", "end": spec.textAlign = .right
            default: spec.textAlign = .left
            }
            let ellip = ((obj["ellipsize"] as? String) ?? (spec.maxLines > 0 ? "end" : "")).lowercased()
            switch ellip {
            case "start": spec.lineBreakMode = .byTruncatingHead
            case "middle": spec.lineBreakMode = .byTruncatingMiddle
            case "end": spec.lineBreakMode = .byTruncatingTail
            default: spec.lineBreakMode = .byWordWrapping
            }
        case "image":
            spec.src = (obj["src"] as? String) ?? ""
            spec.bind = nonBlank(obj["bind"])
            spec.placeholderColor = parseColorVal(obj["placeholderColor"])
            spec.tintColor = parseColorVal(obj["tintColor"])
            spec.tintBind = nonBlank(obj["tintBind"])
            switch ((obj["scaleType"] as? String) ?? "centerCrop").lowercased() {
            case "fitcenter", "aspectfit", "contain", "centerinside": spec.contentMode = .scaleAspectFit
            case "fitxy", "fill", "stretch": spec.contentMode = .scaleToFill
            case "center", "none": spec.contentMode = .center
            default: spec.contentMode = .scaleAspectFill
            }
        case "badge":
            spec.text = (obj["text"] as? String) ?? ""
            spec.bind = nonBlank(obj["bind"])
            let fs = (obj["fontSize"] as? NSNumber)?.doubleValue ?? 11
            spec.fontSize = CGFloat(fs > 0 ? fs : 11)
            spec.bold = (obj["bold"] as? Bool) ?? true
            spec.color = parseColorVal(obj["color"]) ?? .white
            spec.colorBind = nonBlank(obj["colorBind"])
            spec.hideWhenEmpty = (obj["hideWhenEmpty"] as? Bool) ?? true
            if obj["padding"] == nil && obj["paddingLeft"] == nil && obj["paddingTop"] == nil {
                spec.padding = UIEdgeInsets(top: 3, left: 8, bottom: 3, right: 8)
            }
            if obj["cornerRadius"] == nil { spec.cornerRadius = 12 }
        default: break
        }
        return spec
    }

    private static func nonBlank(_ raw: Any?) -> String? {
        guard let s = (raw as? String)?.trimmingCharacters(in: .whitespacesAndNewlines), !s.isEmpty else { return nil }
        return s
    }

    private static func parseDim(_ raw: Any?, defaultVal: CGFloat) -> CGFloat {
        if let n = raw as? NSNumber {
            let d = n.doubleValue
            return (d.isFinite && d >= 0) ? CGFloat(d) : defaultVal
        }
        if let s = raw as? String {
            let l = s.trimmingCharacters(in: .whitespaces).lowercased()
            if l == "match" || l == "match_parent" || l == "100%" || l == "fill" { return -2 }
            if l == "wrap" || l == "wrap_content" || l == "auto" { return -1 }
            if let d = Double(l), d.isFinite && d >= 0 { return CGFloat(d) }
        }
        return defaultVal
    }

    private static func parseEdges(_ obj: [String: Any], prefix: String) -> UIEdgeInsets {
        var top: CGFloat = 0, left: CGFloat = 0, bottom: CGFloat = 0, right: CGFloat = 0
        if let n = obj[prefix] as? NSNumber {
            let v = CGFloat(n.doubleValue); top = v; left = v; bottom = v; right = v
        } else if let arr = obj[prefix] as? [NSNumber] {
            if arr.count == 1 {
                let v = CGFloat(arr[0].doubleValue); top = v; left = v; bottom = v; right = v
            } else if arr.count == 2 {
                let v = CGFloat(arr[0].doubleValue); let h = CGFloat(arr[1].doubleValue)
                top = v; bottom = v; left = h; right = h
            } else if arr.count == 4 {
                top = CGFloat(arr[0].doubleValue); right = CGFloat(arr[1].doubleValue)
                bottom = CGFloat(arr[2].doubleValue); left = CGFloat(arr[3].doubleValue)
            }
        } else if let d = obj[prefix] as? [String: NSNumber] {
            left = CGFloat(d["left"]?.doubleValue ?? 0)
            top = CGFloat(d["top"]?.doubleValue ?? 0)
            right = CGFloat(d["right"]?.doubleValue ?? 0)
            bottom = CGFloat(d["bottom"]?.doubleValue ?? 0)
        }
        if let v = obj["\(prefix)Left"] as? NSNumber { left = CGFloat(v.doubleValue) }
        if let v = obj["\(prefix)Top"] as? NSNumber { top = CGFloat(v.doubleValue) }
        if let v = obj["\(prefix)Right"] as? NSNumber { right = CGFloat(v.doubleValue) }
        if let v = obj["\(prefix)Bottom"] as? NSNumber { bottom = CGFloat(v.doubleValue) }
        return UIEdgeInsets(top: top, left: left, bottom: bottom, right: right)
    }

    private static func parseAlign(_ raw: String) -> NsIosCvAlign {
        switch raw.trimmingCharacters(in: .whitespaces).lowercased() {
        case "center": return .center
        case "start", "left", "flex-start": return .start
        case "end", "right", "flex-end": return .end
        case "top": return .top
        case "bottom": return .bottom
        case "center-vertical", "centervertical": return .centerV
        case "center-horizontal", "centerhorizontal": return .centerH
        case "top-end", "topright": return .topEnd
        case "bottom-end", "bottomright": return .bottomEnd
        case "bottom-start", "bottomleft": return .bottomStart
        default: return .none
        }
    }

    private static func parseColorVal(_ raw: Any?) -> UIColor? {
        guard let raw = raw, !(raw is NSNull) else { return nil }
        if let n = raw as? NSNumber { return NsIosColor.fromArgb(n.int32Value) }
        if let s = raw as? String { return NsIosColor.parseCssHex(s) }
        return nil
    }
}
#endif
