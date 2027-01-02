//
//  NsLegacyLayoutsIOS.swift
//  @ns-experiment/compat-ios
//
//  Pure-UIKit NativeScript legacy layout containers matching Android's
//  `NsLegacyLayoutBase.kt` and `NsLegacyContainers.kt` with zero MasonKit dependency:
//    - NsLegacyLayoutParams (width/height/min/max, margins, alignment, grid/dock/flex/abs props)
//    - NsContentViewIOS (0xB0)
//    - NsStackLayoutIOS (0xB1)
//    - NsDockLayoutIOS (0xB4)
//    - NsWrapLayoutIOS (0xB5)
//    - NsAbsoluteLayoutIOS (0xB6)
//    - NsScrollViewIOS (0xB7)
//

import Foundation
#if canImport(UIKit)
import UIKit

public enum NsLegacyUnit: Int32 {
    case dip = 0
    case percent = 1
    case auto = 2
    case px = 3
}

public struct NsLegacyDim {
    public var value: CGFloat
    public var unit: NsLegacyUnit

    public static let auto = NsLegacyDim(value: 0, unit: .auto)

    public init(value: CGFloat, unit: NsLegacyUnit) {
        self.value = value
        self.unit = unit
    }

    public func resolve(parentSize: CGFloat, scale: CGFloat) -> CGFloat? {
        switch unit {
        case .auto:
            return nil
        case .dip:
            return max(0, value)
        case .px:
            return max(0, value / max(1, scale))
        case .percent:
            return parentSize.isFinite && parentSize >= 0 ? max(0, parentSize * value) : nil
        }
    }
}

public enum NsLegacyAlign: Int32 {
    case stretch = 0
    case start = 1
    case center = 2
    case end = 3
}

public enum NsDockSide: Int32 {
    case left = 0
    case top = 1
    case right = 2
    case bottom = 3
}

/// Associated per-view layout parameters attached to any `UIView` managed by `NsStandardBackendIOS`.
public final class NsLegacyLayoutParams {
    public var width: NsLegacyDim = .auto
    public var height: NsLegacyDim = .auto
    public var minWidth: CGFloat = 0
    public var minHeight: CGFloat = 0
    public var maxWidth: CGFloat = .greatestFiniteMagnitude
    public var maxHeight: CGFloat = .greatestFiniteMagnitude
    public var margin = UIEdgeInsets.zero
    public var padding = UIEdgeInsets.zero
    public var horizontalAlignment: NsLegacyAlign = .stretch
    public var verticalAlignment: NsLegacyAlign = .stretch
    public var collapsed: Bool = false

    // GridLayout child props
    public var row: Int = 0
    public var col: Int = 0
    public var rowSpan: Int = 1
    public var colSpan: Int = 1

    // DockLayout child prop
    public var dock: NsDockSide = .left

    // AbsoluteLayout child props
    public var absLeft: CGFloat = 0
    public var absTop: CGFloat = 0

    // FlexboxLayout child props
    public var flexGrow: CGFloat = 0
    public var flexShrink: CGFloat = 1
    public var flexBasis: NsLegacyDim = .auto
    public var alignSelf: Int32 = -1
    public var order: Int = 0
    public var flexWrapBefore: Bool = false

    public func reset() {
        width = .auto
        height = .auto
        minWidth = 0
        minHeight = 0
        maxWidth = .greatestFiniteMagnitude
        maxHeight = .greatestFiniteMagnitude
        margin = .zero
        padding = .zero
        horizontalAlignment = .stretch
        verticalAlignment = .stretch
        collapsed = false
        row = 0
        col = 0
        rowSpan = 1
        colSpan = 1
        dock = .left
        absLeft = 0
        absTop = 0
        flexGrow = 0
        flexShrink = 1
        flexBasis = .auto
        alignSelf = -1
        order = 0
        flexWrapBefore = false
    }
}

private var nsLayoutParamsKey: UInt8 = 0

public extension UIView {
    var nsLayoutParams: NsLegacyLayoutParams {
        if let existing = objc_getAssociatedObject(self, &nsLayoutParamsKey) as? NsLegacyLayoutParams {
            return existing
        }
        let created = NsLegacyLayoutParams()
        objc_setAssociatedObject(self, &nsLayoutParamsKey, created, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
        return created
    }
}

/// Shared base class for all NativeScript legacy layout containers on UIKit.
open class NsLegacyLayoutView: UIView {
    public var effectivePadding: UIEdgeInsets {
        return nsLayoutParams.padding
    }

    open func measureSize(fitting available: CGSize) -> CGSize {
        return sizeThatFits(available)
    }

    public func measureChild(_ child: UIView, available: CGSize) -> CGSize {
        let lp = child.nsLayoutParams
        if lp.collapsed || child.isHidden {
            return .zero
        }
        let scale = UIScreen.main.scale
        let horizMargin = lp.margin.left + lp.margin.right
        let vertMargin = lp.margin.top + lp.margin.bottom
        let availW = max(0, available.width - horizMargin)
        let availH = max(0, available.height - vertMargin)

        let explicitW = lp.width.resolve(parentSize: available.width, scale: scale)
        let explicitH = lp.height.resolve(parentSize: available.height, scale: scale)
        let fitSize = CGSize(
            width: min(explicitW ?? availW, lp.maxWidth),
            height: min(explicitH ?? availH, lp.maxHeight)
        )

        let intrinsic: CGSize
        if let layoutChild = child as? NsLegacyLayoutView {
            intrinsic = layoutChild.measureSize(fitting: fitSize)
        } else {
            intrinsic = child.sizeThatFits(fitSize)
        }

        let resolvedW = max(lp.minWidth, min(lp.maxWidth, explicitW ?? intrinsic.width))
        let resolvedH = max(lp.minHeight, min(lp.maxHeight, explicitH ?? intrinsic.height))
        return CGSize(width: resolvedW, height: resolvedH)
    }

    public func arrangeChild(
        _ child: UIView,
        in slot: CGRect,
        defaultHAlign: NsLegacyAlign = .stretch,
        defaultVAlign: NsLegacyAlign = .stretch,
        measuredSize: CGSize? = nil
    ) {
        let lp = child.nsLayoutParams
        if lp.collapsed || child.isHidden {
            child.frame = .zero
            return
        }
        let scale = UIScreen.main.scale
        let inner = slot.inset(by: lp.margin)
        let availW = max(0, inner.width)
        let availH = max(0, inner.height)

        let explicitW = lp.width.resolve(parentSize: slot.width, scale: scale)
        let explicitH = lp.height.resolve(parentSize: slot.height, scale: scale)

        let hAlign = lp.horizontalAlignment == .stretch ? defaultHAlign : lp.horizontalAlignment
        let vAlign = lp.verticalAlignment == .stretch ? defaultVAlign : lp.verticalAlignment

        let needsMeasureW = (explicitW == nil && hAlign != .stretch)
        let needsMeasureH = (explicitH == nil && vAlign != .stretch)
        let measured: CGSize
        if let preMeasured = measuredSize {
            measured = preMeasured
        } else if needsMeasureW || needsMeasureH {
            measured = measureChild(
                child,
                available: CGSize(
                    width: availW + lp.margin.left + lp.margin.right,
                    height: availH + lp.margin.top + lp.margin.bottom
                )
            )
        } else {
            measured = .zero
        }

        let w: CGFloat
        if let ew = explicitW {
            w = max(lp.minWidth, min(lp.maxWidth, ew))
        } else if hAlign == .stretch {
            w = max(lp.minWidth, min(lp.maxWidth, availW))
        } else {
            w = max(lp.minWidth, min(lp.maxWidth, min(measured.width, availW)))
        }

        let h: CGFloat
        if let eh = explicitH {
            h = max(lp.minHeight, min(lp.maxHeight, eh))
        } else if vAlign == .stretch {
            h = max(lp.minHeight, min(lp.maxHeight, availH))
        } else {
            h = max(lp.minHeight, min(lp.maxHeight, min(measured.height, availH)))
        }

        let x: CGFloat
        switch hAlign {
        case .center: x = inner.minX + (availW - w) * 0.5
        case .end:    x = inner.maxX - w
        default:      x = inner.minX
        }

        let y: CGFloat
        switch vAlign {
        case .center: y = inner.minY + (availH - h) * 0.5
        case .end:    y = inner.maxY - h
        default:      y = inner.minY
        }

        child.frame = CGRect(x: x, y: y, width: max(0, w), height: max(0, h))
    }
}

// MARK: - ContentView (0xB0)

public final class NsContentViewIOS: NsLegacyLayoutView {
    public override func measureSize(fitting available: CGSize) -> CGSize {
        let pad = effectivePadding
        let inner = CGSize(width: max(0, available.width - pad.left - pad.right), height: max(0, available.height - pad.top - pad.bottom))
        var maxW: CGFloat = 0
        var maxH: CGFloat = 0
        for child in subviews {
            let lp = child.nsLayoutParams
            if lp.collapsed || child.isHidden { continue }
            let sz = measureChild(child, available: inner)
            maxW = max(maxW, sz.width + lp.margin.left + lp.margin.right)
            maxH = max(maxH, sz.height + lp.margin.top + lp.margin.bottom)
        }
        return CGSize(width: maxW + pad.left + pad.right, height: maxH + pad.top + pad.bottom)
    }

    public override func layoutSubviews() {
        super.layoutSubviews()
        let contentRect = bounds.inset(by: effectivePadding)
        for child in subviews {
            arrangeChild(child, in: contentRect)
        }
    }
}

// MARK: - StackLayout (0xB1)

public final class NsStackLayoutIOS: NsLegacyLayoutView {
    /// `true` = horizontal, `false` = vertical (default matches NativeScript StackLayout).
    public var isHorizontal: Bool = false {
        didSet { setNeedsLayout() }
    }

    public override func measureSize(fitting available: CGSize) -> CGSize {
        let pad = effectivePadding
        let innerW = max(0, available.width - pad.left - pad.right)
        let innerH = max(0, available.height - pad.top - pad.bottom)
        var totalMain: CGFloat = 0
        var maxCross: CGFloat = 0
        for child in subviews {
            let lp = child.nsLayoutParams
            if lp.collapsed || child.isHidden { continue }
            let childAvail = isHorizontal
                ? CGSize(width: CGFloat.greatestFiniteMagnitude, height: innerH)
                : CGSize(width: innerW, height: CGFloat.greatestFiniteMagnitude)
            let sz = measureChild(child, available: childAvail)
            if isHorizontal {
                totalMain += sz.width + lp.margin.left + lp.margin.right
                maxCross = max(maxCross, sz.height + lp.margin.top + lp.margin.bottom)
            } else {
                totalMain += sz.height + lp.margin.top + lp.margin.bottom
                maxCross = max(maxCross, sz.width + lp.margin.left + lp.margin.right)
            }
        }
        return isHorizontal
            ? CGSize(width: totalMain + pad.left + pad.right, height: maxCross + pad.top + pad.bottom)
            : CGSize(width: maxCross + pad.left + pad.right, height: totalMain + pad.top + pad.bottom)
    }

    public override func layoutSubviews() {
        super.layoutSubviews()
        let rect = bounds.inset(by: effectivePadding)
        var cursor: CGFloat = isHorizontal ? rect.minX : rect.minY
        for child in subviews {
            let lp = child.nsLayoutParams
            if lp.collapsed || child.isHidden {
                child.frame = .zero
                continue
            }
            let childAvail = isHorizontal
                ? CGSize(width: max(0, rect.maxX - cursor), height: rect.height)
                : CGSize(width: rect.width, height: max(0, rect.maxY - cursor))
            let sz = measureChild(child, available: childAvail)
            if isHorizontal {
                let slotW = sz.width + lp.margin.left + lp.margin.right
                let slot = CGRect(x: cursor, y: rect.minY, width: slotW, height: rect.height)
                arrangeChild(child, in: slot, defaultHAlign: .start, defaultVAlign: .stretch, measuredSize: sz)
                cursor += slotW
            } else {
                let slotH = sz.height + lp.margin.top + lp.margin.bottom
                let slot = CGRect(x: rect.minX, y: cursor, width: rect.width, height: slotH)
                arrangeChild(child, in: slot, defaultHAlign: .stretch, defaultVAlign: .start, measuredSize: sz)
                cursor += slotH
            }
        }
    }
}

// MARK: - DockLayout (0xB4)

public final class NsDockLayoutIOS: NsLegacyLayoutView {
    public var stretchLastChild: Bool = true {
        didSet { setNeedsLayout() }
    }

    public override func measureSize(fitting available: CGSize) -> CGSize {
        let pad = effectivePadding
        var remW = max(0, available.width - pad.left - pad.right)
        var remH = max(0, available.height - pad.top - pad.bottom)
        var usedW: CGFloat = 0
        var usedH: CGFloat = 0
        var maxW: CGFloat = 0
        var maxH: CGFloat = 0

        for child in subviews {
            let lp = child.nsLayoutParams
            if lp.collapsed || child.isHidden { continue }
            let sz = measureChild(child, available: CGSize(width: remW, height: remH))
            let cw = sz.width + lp.margin.left + lp.margin.right
            let ch = sz.height + lp.margin.top + lp.margin.bottom
            switch lp.dock {
            case .left, .right:
                usedW += cw
                remW = max(0, remW - cw)
                maxH = max(maxH, usedH + ch)
            case .top, .bottom:
                usedH += ch
                remH = max(0, remH - ch)
                maxW = max(maxW, usedW + cw)
            }
        }
        return CGSize(
            width: max(maxW, usedW) + pad.left + pad.right,
            height: max(maxH, usedH) + pad.top + pad.bottom
        )
    }

    public override func layoutSubviews() {
        super.layoutSubviews()
        let rect = bounds.inset(by: effectivePadding)
        var left = rect.minX
        var top = rect.minY
        var right = rect.maxX
        var bottom = rect.maxY

        let visible = subviews.filter { !$0.isHidden && !$0.nsLayoutParams.collapsed }
        for (idx, child) in visible.enumerated() {
            let lp = child.nsLayoutParams
            let remW = max(0, right - left)
            let remH = max(0, bottom - top)
            if stretchLastChild && idx == visible.count - 1 {
                arrangeChild(child, in: CGRect(x: left, y: top, width: remW, height: remH))
                continue
            }
            let sz = measureChild(child, available: CGSize(width: remW, height: remH))
            let cw = sz.width + lp.margin.left + lp.margin.right
            let ch = sz.height + lp.margin.top + lp.margin.bottom
            switch lp.dock {
            case .left:
                arrangeChild(child, in: CGRect(x: left, y: top, width: cw, height: remH), defaultHAlign: .start, defaultVAlign: .stretch, measuredSize: sz)
                left += cw
            case .top:
                arrangeChild(child, in: CGRect(x: left, y: top, width: remW, height: ch), defaultHAlign: .stretch, defaultVAlign: .start, measuredSize: sz)
                top += ch
            case .right:
                arrangeChild(child, in: CGRect(x: right - cw, y: top, width: cw, height: remH), defaultHAlign: .end, defaultVAlign: .stretch, measuredSize: sz)
                right -= cw
            case .bottom:
                arrangeChild(child, in: CGRect(x: left, y: bottom - ch, width: remW, height: ch), defaultHAlign: .stretch, defaultVAlign: .end, measuredSize: sz)
                bottom -= ch
            }
        }
    }
}

// MARK: - WrapLayout (0xB5)

public final class NsWrapLayoutIOS: NsLegacyLayoutView {
    public var isVertical: Bool = false { didSet { setNeedsLayout() } }
    public var itemWidth: CGFloat = -1 { didSet { setNeedsLayout() } }
    public var itemHeight: CGFloat = -1 { didSet { setNeedsLayout() } }

    public override func measureSize(fitting available: CGSize) -> CGSize {
        let pad = effectivePadding
        let limitMain = isVertical
            ? max(0, available.height - pad.top - pad.bottom)
            : max(0, available.width - pad.left - pad.right)
        var lineMain: CGFloat = 0
        var lineCross: CGFloat = 0
        var totalMain: CGFloat = 0
        var totalCross: CGFloat = 0

        for child in subviews {
            let lp = child.nsLayoutParams
            if lp.collapsed || child.isHidden { continue }
            let raw = measureChild(child, available: available)
            let cw = (itemWidth > 0 ? itemWidth : raw.width) + lp.margin.left + lp.margin.right
            let ch = (itemHeight > 0 ? itemHeight : raw.height) + lp.margin.top + lp.margin.bottom
            let cMain = isVertical ? ch : cw
            let cCross = isVertical ? cw : ch
            if lineMain > 0 && lineMain + cMain > limitMain {
                totalMain = max(totalMain, lineMain)
                totalCross += lineCross
                lineMain = cMain
                lineCross = cCross
            } else {
                lineMain += cMain
                lineCross = max(lineCross, cCross)
            }
        }
        totalMain = max(totalMain, lineMain)
        totalCross += lineCross
        return isVertical
            ? CGSize(width: totalCross + pad.left + pad.right, height: totalMain + pad.top + pad.bottom)
            : CGSize(width: totalMain + pad.left + pad.right, height: totalCross + pad.top + pad.bottom)
    }

    public override func layoutSubviews() {
        super.layoutSubviews()
        let rect = bounds.inset(by: effectivePadding)
        let limitMain = isVertical ? rect.height : rect.width
        var cursorMain: CGFloat = 0
        var cursorCross: CGFloat = 0
        var lineCross: CGFloat = 0

        for child in subviews {
            let lp = child.nsLayoutParams
            if lp.collapsed || child.isHidden {
                child.frame = .zero
                continue
            }
            let raw = measureChild(child, available: rect.size)
            let resolvedW = itemWidth > 0 ? itemWidth : raw.width
            let resolvedH = itemHeight > 0 ? itemHeight : raw.height
            let cw = resolvedW + lp.margin.left + lp.margin.right
            let ch = resolvedH + lp.margin.top + lp.margin.bottom
            let cMain = isVertical ? ch : cw
            let cCross = isVertical ? cw : ch

            if cursorMain > 0 && cursorMain + cMain > limitMain {
                cursorMain = 0
                cursorCross += lineCross
                lineCross = 0
            }

            let slot = isVertical
                ? CGRect(x: rect.minX + cursorCross, y: rect.minY + cursorMain, width: cw, height: ch)
                : CGRect(x: rect.minX + cursorMain, y: rect.minY + cursorCross, width: cw, height: ch)
            arrangeChild(child, in: slot, defaultHAlign: .start, defaultVAlign: .start, measuredSize: CGSize(width: resolvedW, height: resolvedH))
            cursorMain += cMain
            lineCross = max(lineCross, cCross)
        }
    }
}

// MARK: - AbsoluteLayout (0xB6)

public final class NsAbsoluteLayoutIOS: NsLegacyLayoutView {
    public override func measureSize(fitting available: CGSize) -> CGSize {
        let pad = effectivePadding
        var maxX: CGFloat = 0
        var maxY: CGFloat = 0
        for child in subviews {
            let lp = child.nsLayoutParams
            if lp.collapsed || child.isHidden { continue }
            let sz = measureChild(child, available: available)
            maxX = max(maxX, lp.absLeft + sz.width + lp.margin.left + lp.margin.right)
            maxY = max(maxY, lp.absTop + sz.height + lp.margin.top + lp.margin.bottom)
        }
        return CGSize(width: maxX + pad.left + pad.right, height: maxY + pad.top + pad.bottom)
    }

    public override func layoutSubviews() {
        super.layoutSubviews()
        let rect = bounds.inset(by: effectivePadding)
        for child in subviews {
            let lp = child.nsLayoutParams
            if lp.collapsed || child.isHidden {
                child.frame = .zero
                continue
            }
            let sz = measureChild(child, available: rect.size)
            let slot = CGRect(
                x: rect.minX + lp.absLeft,
                y: rect.minY + lp.absTop,
                width: sz.width + lp.margin.left + lp.margin.right,
                height: sz.height + lp.margin.top + lp.margin.bottom
            )
            arrangeChild(child, in: slot, defaultHAlign: .start, defaultVAlign: .start, measuredSize: sz)
        }
    }
}

// MARK: - ScrollView (0xB7)

public final class NsScrollViewIOS: UIScrollView {
    /// Explicit content view tracked by `NsStandardBackendIOS` (so user `UIImageView` content
    /// is never mistaken for UIKit's internal scroll indicators).
    public weak var contentView: UIView?

    public var isHorizontal: Bool = false {
        didSet {
            alwaysBounceHorizontal = isHorizontal
            alwaysBounceVertical = !isHorizontal
            setNeedsLayout()
        }
    }

    public override init(frame: CGRect) {
        super.init(frame: frame)
        alwaysBounceVertical = true
    }

    required init?(coder: NSCoder) {
        super.init(coder: coder)
        alwaysBounceVertical = true
    }

    private static func isInternalScrollIndicator(_ view: UIView) -> Bool {
        let className = NSStringFromClass(type(of: view))
        return className.hasPrefix("_UIScrollView")
    }

    public override func layoutSubviews() {
        super.layoutSubviews()
        let pad = nsLayoutParams.padding
        let innerW = max(0, bounds.width - pad.left - pad.right)
        let innerH = max(0, bounds.height - pad.top - pad.bottom)

        let resolvedContent: UIView?
        if let explicit = contentView, explicit.superview === self {
            resolvedContent = explicit
        } else {
            resolvedContent = subviews.first(where: { !Self.isInternalScrollIndicator($0) })
        }

        guard let content = resolvedContent else {
            contentSize = bounds.size
            return
        }
        let target = isHorizontal
            ? CGSize(width: CGFloat.greatestFiniteMagnitude, height: innerH)
            : CGSize(width: innerW, height: CGFloat.greatestFiniteMagnitude)
        let measured: CGSize
        if let layoutContent = content as? NsLegacyLayoutView {
            measured = layoutContent.measureSize(fitting: target)
        } else {
            measured = content.sizeThatFits(target)
        }
        let cw = isHorizontal ? max(innerW, measured.width) : innerW
        let ch = isHorizontal ? innerH : max(innerH, measured.height)
        content.frame = CGRect(x: pad.left, y: pad.top, width: cw, height: ch)
        contentSize = CGSize(width: cw + pad.left + pad.right, height: ch + pad.top + pad.bottom)
    }
}
#endif
