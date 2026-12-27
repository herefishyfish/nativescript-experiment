#if canImport(UIKit)
import Foundation
import ObjectiveC
import QuartzCore
import UIKit

// MARK: - Layout Constants (1:1 parity with Android NsLegacyLayoutParams)

public enum NsIosLayoutConstants {
    public static let matchParent: CGFloat = -1
    public static let wrapContent: CGFloat = -2

    public static let alignStretch: Int32 = 0
    public static let alignStart: Int32 = 1
    public static let alignCenter: Int32 = 2
    public static let alignEnd: Int32 = 3

    public static let orientationVertical: Int32 = 0
    public static let orientationHorizontal: Int32 = 1

    public static let dockLeft: Int32 = 0
    public static let dockTop: Int32 = 1
    public static let dockRight: Int32 = 2
    public static let dockBottom: Int32 = 3

    public static let flexDirectionRow: Int32 = 0
    public static let flexDirectionColumn: Int32 = 1
    public static let flexDirectionRowReverse: Int32 = 2
    public static let flexDirectionColumnReverse: Int32 = 3

    public static let flexWrapNoWrap: Int32 = 0
    public static let flexWrapWrap: Int32 = 1
    public static let flexWrapWrapReverse: Int32 = 2

    public static let justifyFlexStart: Int32 = 0
    public static let justifyFlexEnd: Int32 = 1
    public static let justifyCenter: Int32 = 2
    public static let justifySpaceBetween: Int32 = 3
    public static let justifySpaceAround: Int32 = 4
    public static let justifySpaceEvenly: Int32 = 5

    public static let alignItemsStretch: Int32 = 0
    public static let alignItemsFlexStart: Int32 = 1
    public static let alignItemsFlexEnd: Int32 = 2
    public static let alignItemsCenter: Int32 = 3
    public static let alignItemsBaseline: Int32 = 4

    public static let alignSelfAuto: Int32 = 0
    public static let alignSelfStretch: Int32 = 1
    public static let alignSelfFlexStart: Int32 = 2
    public static let alignSelfFlexEnd: Int32 = 3
    public static let alignSelfCenter: Int32 = 4
    public static let alignSelfBaseline: Int32 = 5

    public static let alignContentStretch: Int32 = 0
    public static let alignContentFlexStart: Int32 = 1
    public static let alignContentFlexEnd: Int32 = 2
    public static let alignContentCenter: Int32 = 3
    public static let alignContentSpaceBetween: Int32 = 4
    public static let alignContentSpaceAround: Int32 = 5

    public static let insetUnset: CGFloat = .nan
}

// MARK: - Measure Mode & Size

public enum NsIosMeasureMode: Int {
    case unspecified = 0
    case atMost = 1
    case exact = 2
}

public struct NsIosMeasureSpec: Equatable {
    public var size: CGFloat
    public var mode: NsIosMeasureMode

    public init(size: CGFloat, mode: NsIosMeasureMode) {
        self.size = size.isFinite ? max(0, size) : 0
        self.mode = mode
    }

    public static let unspecified = NsIosMeasureSpec(size: 0, mode: .unspecified)
    public static func exact(_ size: CGFloat) -> NsIosMeasureSpec {
        NsIosMeasureSpec(size: size, mode: .exact)
    }
    public static func atMost(_ size: CGFloat) -> NsIosMeasureSpec {
        NsIosMeasureSpec(size: size, mode: .atMost)
    }
}

// MARK: - Associated-Object Visibility & LayoutParams (works on ANY UIView!)

private var nsLayoutParamsKey: UInt8 = 0
private var nsVisibilityKey: UInt8 = 0
private var nsBorderStateKey: UInt8 = 0

/// NativeScript visibility matching `HostVisibility` (`0=visible`, `1=hidden`, `2=collapsed`).
public enum NsIosVisibility: Int32 {
    case visible = 0
    case hidden = 1
    case collapsed = 2
}

public final class NsIosLayoutParams {
    public var width: CGFloat = NsIosLayoutConstants.wrapContent
    public var height: CGFloat = NsIosLayoutConstants.wrapContent
    public var widthPercent: CGFloat = -1
    public var heightPercent: CGFloat = -1
    public var minWidth: CGFloat = 0
    public var minHeight: CGFloat = 0
    public var maxWidth: CGFloat = -1
    public var maxHeight: CGFloat = -1
    public var maxWidthPercent: CGFloat = -1
    public var maxHeightPercent: CGFloat = -1

    public var marginLeft: CGFloat = 0
    public var marginTop: CGFloat = 0
    public var marginRight: CGFloat = 0
    public var marginBottom: CGFloat = 0

    public var paddingLeft: CGFloat = 0
    public var paddingTop: CGFloat = 0
    public var paddingRight: CGFloat = 0
    public var paddingBottom: CGFloat = 0

    public var horizontalAlignment: Int32 = NsIosLayoutConstants.alignStretch
    public var verticalAlignment: Int32 = NsIosLayoutConstants.alignStretch

    // GridLayout
    public var row: Int = 0
    public var col: Int = 0
    public var rowSpan: Int = 1
    public var colSpan: Int = 1
    public var explicitGridRow: Int = -1
    public var explicitGridCol: Int = -1

    // DockLayout
    public var dock: Int32 = NsIosLayoutConstants.dockLeft

    // AbsoluteLayout & CSS absolute positioning
    public var left: CGFloat = 0
    public var top: CGFloat = 0
    public var positionAbsolute: Bool = false
    public var insetLeft: CGFloat = .nan
    public var insetTop: CGFloat = .nan
    public var insetRight: CGFloat = .nan
    public var insetBottom: CGFloat = .nan

    // FlexboxLayout & aspect ratio
    public var flexGrow: CGFloat = 0
    public var flexShrink: CGFloat = 1
    public var flexAlignSelf: Int32 = NsIosLayoutConstants.alignSelfAuto
    public var flexOrder: Int = 1
    public var flexBasis: CGFloat = -1
    public var flexBasisPercent: CGFloat = -1
    public var flexWrapBefore: Bool = false
    public var aspectRatio: CGFloat = -1

    // Cached last measured size from layout traversal
    public var measuredSize: CGSize = .zero

    public init(width: CGFloat = NsIosLayoutConstants.wrapContent, height: CGFloat = NsIosLayoutConstants.wrapContent) {
        self.width = width
        self.height = height
    }
}

public extension UIView {
    /// Associated `NsIosLayoutParams` stored lazily on any `UIView` or hosted plugin view.
    var nsLayoutParams: NsIosLayoutParams {
        if let existing = objc_getAssociatedObject(self, &nsLayoutParamsKey) as? NsIosLayoutParams {
            return existing
        }
        let created = NsIosLayoutParams()
        objc_setAssociatedObject(self, &nsLayoutParamsKey, created, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
        return created
    }

    var nsExistingLayoutParams: NsIosLayoutParams? {
        objc_getAssociatedObject(self, &nsLayoutParamsKey) as? NsIosLayoutParams
    }

    /// Logical NativeScript visibility distinguishing `hidden` (occupies space) from `collapsed` (skipped in layout).
    var nsVisibility: NsIosVisibility {
        get {
            if let raw = objc_getAssociatedObject(self, &nsVisibilityKey) as? NSNumber,
               let vis = NsIosVisibility(rawValue: raw.int32Value) {
                return vis
            }
            return isHidden ? .hidden : .visible
        }
        set {
            objc_setAssociatedObject(self, &nsVisibilityKey, NSNumber(value: newValue.rawValue), .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
            isHidden = (newValue != .visible)
        }
    }

    var nsIsCollapsed: Bool {
        nsVisibility == .collapsed
    }

    var nsBorderState: NsIosBorderState? {
        get { objc_getAssociatedObject(self, &nsBorderStateKey) as? NsIosBorderState }
        set { objc_setAssociatedObject(self, &nsBorderStateKey, newValue, .OBJC_ASSOCIATION_RETAIN_NONATOMIC) }
    }
}

// MARK: - Background, Per-Edge Borders, Per-Corner Radius & Gradient Layer Helper

public final class NsIosBorderState {
    public var borderTop: CGFloat = 0
    public var borderRight: CGFloat = 0
    public var borderBottom: CGFloat = 0
    public var borderLeft: CGFloat = 0
    public var colorTop: UIColor = .black
    public var colorRight: UIColor = .black
    public var colorBottom: UIColor = .black
    public var colorLeft: UIColor = .black
    public var radiusTL: CGFloat = 0
    public var radiusTR: CGFloat = 0
    public var radiusBR: CGFloat = 0
    public var radiusBL: CGFloat = 0
    public var cornerCurveContinuous: Bool = false
    public var backgroundColor: UIColor?
    public var gradientColors: [CGColor]?
    public var gradientStart: CGPoint = CGPoint(x: 0.5, y: 0)
    public var gradientEnd: CGPoint = CGPoint(x: 0.5, y: 1)

    private var edgeTopLayer: CALayer?
    private var edgeRightLayer: CALayer?
    private var edgeBottomLayer: CALayer?
    private var edgeLeftLayer: CALayer?
    private var gradientLayer: CAGradientLayer?
    private var maskLayer: CAShapeLayer?
    private var borderStrokeLayer: CAShapeLayer?

    public init() {}

    public func hasAnyBorder() -> Bool {
        borderTop > 0 || borderRight > 0 || borderBottom > 0 || borderLeft > 0
    }

    public func hasAnyRadius() -> Bool {
        radiusTL > 0 || radiusTR > 0 || radiusBR > 0 || radiusBL > 0
    }

    public func isUniformBorder() -> Bool {
        borderTop == borderRight &&
        borderRight == borderBottom &&
        borderBottom == borderLeft &&
        colorTop == colorRight &&
        colorRight == colorBottom &&
        colorBottom == colorLeft
    }

    public func isUniformRadius() -> Bool {
        radiusTL == radiusTR && radiusTR == radiusBR && radiusBR == radiusBL
    }

    public func apply(to view: UIView) {
        let bounds = view.bounds
        let layer = view.layer

        // Background color or gradient
        if let colors = gradientColors, colors.count >= 2 {
            let gl = gradientLayer ?? {
                let g = CAGradientLayer()
                layer.insertSublayer(g, at: 0)
                gradientLayer = g
                return g
            }()
            gl.colors = colors
            gl.startPoint = gradientStart
            gl.endPoint = gradientEnd
            CATransaction.begin()
            CATransaction.setDisableActions(true)
            gl.frame = bounds
            CATransaction.commit()
            view.backgroundColor = .clear
        } else {
            gradientLayer?.removeFromSuperlayer()
            gradientLayer = nil
            if let bg = backgroundColor {
                view.backgroundColor = bg
            }
        }

        let anyRadius = hasAnyRadius()
        let anyBorder = hasAnyBorder()
        let uniformR = isUniformRadius()
        let uniformB = isUniformBorder()

        if !anyRadius {
            layer.cornerRadius = 0
            layer.cornerCurve = .circular
            maskLayer = nil
            if view.layer.mask != nil {
                view.layer.mask = nil
            }
            borderStrokeLayer?.removeFromSuperlayer()
            borderStrokeLayer = nil
        } else if uniformR {
            maskLayer = nil
            if view.layer.mask != nil {
                view.layer.mask = nil
            }
            layer.cornerRadius = radiusTL
            layer.cornerCurve = cornerCurveContinuous ? .continuous : .circular
            borderStrokeLayer?.removeFromSuperlayer()
            borderStrokeLayer = nil
            if view is UIImageView {
                view.clipsToBounds = true
            }
        } else {
            layer.cornerRadius = 0
            layer.cornerCurve = cornerCurveContinuous ? .continuous : .circular
            if bounds.width > 0 && bounds.height > 0 {
                let path = makeRoundedPath(bounds: bounds, tl: radiusTL, tr: radiusTR, br: radiusBR, bl: radiusBL)
                let mask = maskLayer ?? {
                    let m = CAShapeLayer()
                    maskLayer = m
                    return m
                }()
                mask.path = path.cgPath
                layer.mask = mask
                if anyBorder && uniformB {
                    let stroke = borderStrokeLayer ?? {
                        let s = CAShapeLayer()
                        s.fillColor = UIColor.clear.cgColor
                        layer.addSublayer(s)
                        borderStrokeLayer = s
                        return s
                    }()
                    stroke.path = path.cgPath
                    stroke.strokeColor = colorTop.cgColor
                    stroke.lineWidth = borderTop * 2
                    stroke.frame = bounds
                } else {
                    borderStrokeLayer?.removeFromSuperlayer()
                    borderStrokeLayer = nil
                }
            }
        }

        if anyBorder && uniformB && (uniformR || !anyRadius) {
            removeEdgeLayers()
            layer.borderWidth = borderTop
            layer.borderColor = colorTop.cgColor
        } else if anyBorder && !uniformB {
            layer.borderWidth = 0
            layer.borderColor = nil
            layoutAsymmetricEdges(on: layer, bounds: bounds)
        } else {
            layer.borderWidth = 0
            layer.borderColor = nil
            removeEdgeLayers()
        }
    }

    public func updateLayout(on view: UIView) {
        let bounds = view.bounds
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        if let gl = gradientLayer {
            gl.frame = bounds
        }
        if hasAnyRadius() && !isUniformRadius() && bounds.width > 0 && bounds.height > 0 {
            let path = makeRoundedPath(bounds: bounds, tl: radiusTL, tr: radiusTR, br: radiusBR, bl: radiusBL)
            maskLayer?.path = path.cgPath
            if let stroke = borderStrokeLayer {
                stroke.frame = bounds
                stroke.path = path.cgPath
            }
        }
        if hasAnyBorder() && !isUniformBorder() {
            layoutAsymmetricEdges(on: view.layer, bounds: bounds)
        }
        CATransaction.commit()
    }

    private func layoutAsymmetricEdges(on layer: CALayer, bounds: CGRect) {
        let w = bounds.width
        let h = bounds.height
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        edgeTopLayer = syncEdgeLayer(edgeTopLayer, parent: layer, thickness: borderTop, color: colorTop,
                                     frame: CGRect(x: 0, y: 0, width: w, height: borderTop))
        edgeRightLayer = syncEdgeLayer(edgeRightLayer, parent: layer, thickness: borderRight, color: colorRight,
                                       frame: CGRect(x: max(0, w - borderRight), y: 0, width: borderRight, height: h))
        edgeBottomLayer = syncEdgeLayer(edgeBottomLayer, parent: layer, thickness: borderBottom, color: colorBottom,
                                        frame: CGRect(x: 0, y: max(0, h - borderBottom), width: w, height: borderBottom))
        edgeLeftLayer = syncEdgeLayer(edgeLeftLayer, parent: layer, thickness: borderLeft, color: colorLeft,
                                      frame: CGRect(x: 0, y: 0, width: borderLeft, height: h))
        CATransaction.commit()
    }

    private func syncEdgeLayer(_ existing: CALayer?, parent: CALayer, thickness: CGFloat, color: UIColor, frame: CGRect) -> CALayer? {
        guard thickness > 0 else {
            existing?.removeFromSuperlayer()
            return nil
        }
        let edge = existing ?? {
            let l = CALayer()
            parent.addSublayer(l)
            return l
        }()
        edge.backgroundColor = color.cgColor
        edge.frame = frame
        return edge
    }

    private func removeEdgeLayers() {
        edgeTopLayer?.removeFromSuperlayer()
        edgeTopLayer = nil
        edgeRightLayer?.removeFromSuperlayer()
        edgeRightLayer = nil
        edgeBottomLayer?.removeFromSuperlayer()
        edgeBottomLayer = nil
        edgeLeftLayer?.removeFromSuperlayer()
        edgeLeftLayer = nil
    }

    private func makeRoundedPath(bounds: CGRect, tl: CGFloat, tr: CGFloat, br: CGFloat, bl: CGFloat) -> UIBezierPath {
        let minX = bounds.minX
        let minY = bounds.minY
        let maxX = bounds.maxX
        let maxY = bounds.maxY
        let maxR = min(bounds.width, bounds.height) * 0.5
        let ctl = min(max(0, tl), maxR)
        let ctr = min(max(0, tr), maxR)
        let cbr = min(max(0, br), maxR)
        let cbl = min(max(0, bl), maxR)

        let path = UIBezierPath()
        path.move(to: CGPoint(x: minX + ctl, y: minY))
        path.addLine(to: CGPoint(x: maxX - ctr, y: minY))
        if ctr > 0 {
            path.addArc(withCenter: CGPoint(x: maxX - ctr, y: minY + ctr), radius: ctr,
                        startAngle: -.pi / 2, endAngle: 0, clockwise: true)
        }
        path.addLine(to: CGPoint(x: maxX, y: maxY - cbr))
        if cbr > 0 {
            path.addArc(withCenter: CGPoint(x: maxX - cbr, y: maxY - cbr), radius: cbr,
                        startAngle: 0, endAngle: .pi / 2, clockwise: true)
        }
        path.addLine(to: CGPoint(x: minX + cbl, y: maxY))
        if cbl > 0 {
            path.addArc(withCenter: CGPoint(x: minX + cbl, y: maxY - cbl), radius: cbl,
                        startAngle: .pi / 2, endAngle: .pi, clockwise: true)
        }
        path.addLine(to: CGPoint(x: minX, y: minY + ctl))
        if ctl > 0 {
            path.addArc(withCenter: CGPoint(x: minX + ctl, y: minY + ctl), radius: ctl,
                        startAngle: .pi, endAngle: .pi * 1.5, clockwise: true)
        }
        path.close()
        return path
    }
}

// MARK: - Child Measurement Helper for Any UIView

public enum NsIosMeasureHelper {
    @inline(__always)
    public static func measureView(_ view: UIView, widthSpec: NsIosMeasureSpec, heightSpec: NsIosMeasureSpec) -> CGSize {
        let lp = view.nsLayoutParams
        if let group = view as? NsIosLegacyLayoutGroup {
            let size = group.measureSelf(widthSpec: widthSpec, heightSpec: heightSpec)
            lp.measuredSize = size
            return size
        }
        if let scroll = view as? NsIosScrollView {
            let size = scroll.measureSelf(widthSpec: widthSpec, heightSpec: heightSpec)
            lp.measuredSize = size
            return size
        }

        let targetW: CGFloat
        let targetH: CGFloat
        let needW = widthSpec.mode != .exact
        let needH = heightSpec.mode != .exact

        if !needW && !needH {
            targetW = widthSpec.size
            targetH = heightSpec.size
        } else {
            let constraintW = widthSpec.mode == .unspecified ? CGFloat.greatestFiniteMagnitude : widthSpec.size
            let constraintH = heightSpec.mode == .unspecified ? CGFloat.greatestFiniteMagnitude : heightSpec.size
            let fitInput = CGSize(
                width: widthSpec.mode == .exact ? widthSpec.size : constraintW,
                height: heightSpec.mode == .exact ? heightSpec.size : constraintH
            )
            let fit: CGSize
            if let label = view as? UILabel {
                let insetH = lp.paddingLeft + lp.paddingRight
                let insetV = lp.paddingTop + lp.paddingBottom
                let textFit = label.sizeThatFits(CGSize(
                    width: max(0, fitInput.width - insetH),
                    height: max(0, fitInput.height - insetV)
                ))
                fit = CGSize(width: ceil(textFit.width) + insetH, height: ceil(textFit.height) + insetV)
            } else if let textView = view as? UITextView {
                let raw = textView.sizeThatFits(fitInput)
                fit = CGSize(width: ceil(raw.width), height: ceil(raw.height))
            } else if let imageView = view as? UIImageView, let img = imageView.image {
                let imgSize = img.size
                if widthSpec.mode == .exact && imgSize.width > 0 {
                    let scaledH = imgSize.height * (widthSpec.size / imgSize.width)
                    fit = CGSize(width: widthSpec.size, height: ceil(scaledH))
                } else if heightSpec.mode == .exact && imgSize.height > 0 {
                    let scaledW = imgSize.width * (heightSpec.size / imgSize.height)
                    fit = CGSize(width: ceil(scaledW), height: heightSpec.size)
                } else {
                    fit = imgSize
                }
            } else {
                let raw = view.sizeThatFits(fitInput)
                let fallbackW = raw.width.isFinite ? max(0, ceil(raw.width)) : 0
                let fallbackH = raw.height.isFinite ? max(0, ceil(raw.height)) : 0
                fit = CGSize(width: fallbackW, height: fallbackH)
            }

            switch widthSpec.mode {
            case .exact: targetW = widthSpec.size
            case .atMost: targetW = min(fit.width, widthSpec.size)
            case .unspecified: targetW = fit.width
            }
            switch heightSpec.mode {
            case .exact: targetH = heightSpec.size
            case .atMost: targetH = min(fit.height, heightSpec.size)
            case .unspecified: targetH = fit.height
            }
        }

        let finalSize = CGSize(width: max(0, targetW), height: max(0, targetH))
        lp.measuredSize = finalSize
        return finalSize
    }
}

// MARK: - Base Pure-UIKit Layout Container

open class NsIosLegacyLayoutGroup: UIView {
    public var paddingTop: CGFloat = 0 {
        didSet { if oldValue != paddingTop { invalidateLayout() } }
    }
    public var paddingLeft: CGFloat = 0 {
        didSet { if oldValue != paddingLeft { invalidateLayout() } }
    }
    public var paddingBottom: CGFloat = 0 {
        didSet { if oldValue != paddingBottom { invalidateLayout() } }
    }
    public var paddingRight: CGFloat = 0 {
        didSet { if oldValue != paddingRight { invalidateLayout() } }
    }

    public func setPadding(left: CGFloat, top: CGFloat, right: CGFloat, bottom: CGFloat) {
        let l = max(0, left), t = max(0, top), r = max(0, right), b = max(0, bottom)
        if paddingLeft != l || paddingTop != t || paddingRight != r || paddingBottom != b {
            paddingLeft = l
            paddingTop = t
            paddingRight = r
            paddingBottom = b
            invalidateLayout()
        }
    }

    open func invalidateLayout() {
        setNeedsLayout()
    }

    public override init(frame: CGRect) {
        super.init(frame: frame)
        clipsToBounds = false
    }

    @available(*, unavailable)
    public required init?(coder: NSCoder) {
        fatalError("init(coder:) is not supported")
    }

    open override func layoutSubviews() {
        super.layoutSubviews()
        nsBorderState?.updateLayout(on: self)
        let w = bounds.width
        let h = bounds.height
        if w > 0 || h > 0 {
            _ = measureSelf(widthSpec: .exact(w), heightSpec: .exact(h))
        }
        layoutChildren(width: w, height: h)
    }

    open override func sizeThatFits(_ size: CGSize) -> CGSize {
        let wSpec: NsIosMeasureSpec = (size.width.isFinite && size.width > 0 && size.width < CGFloat.greatestFiniteMagnitude / 2)
            ? .atMost(size.width) : .unspecified
        let hSpec: NsIosMeasureSpec = (size.height.isFinite && size.height > 0 && size.height < CGFloat.greatestFiniteMagnitude / 2)
            ? .atMost(size.height) : .unspecified
        return measureSelf(widthSpec: wSpec, heightSpec: hSpec)
    }

    open func measureSelf(widthSpec: NsIosMeasureSpec, heightSpec: NsIosMeasureSpec) -> CGSize {
        CGSize(
            width: resolveMeasuredDim(paddingLeft + paddingRight, spec: widthSpec),
            height: resolveMeasuredDim(paddingTop + paddingBottom, spec: heightSpec)
        )
    }

    open func layoutChildren(width: CGFloat, height: CGFloat) {}

    // MARK: Child Param Helpers

    public func requestLayoutIfAttached(_ child: UIView) {
        if child.superview === self {
            invalidateLayout()
        }
    }

    public func resolvePercentDim(_ dim: CGFloat, percent: CGFloat, basis: CGFloat, basisDefinite: Bool) -> CGFloat {
        if percent >= 0 {
            if basisDefinite && basis >= 0 {
                return max(0, (basis * percent).rounded())
            }
            return NsIosLayoutConstants.wrapContent
        }
        return dim
    }

    public func resolveMaxDim(_ maxPt: CGFloat, maxPercent: CGFloat, basis: CGFloat, basisDefinite: Bool) -> CGFloat {
        if maxPercent >= 0 && basisDefinite && basis >= 0 {
            return max(0, (basis * maxPercent).rounded())
        }
        return maxPt
    }

    public func makeChildSpec(
        available: CGFloat,
        parentMode: NsIosMeasureMode,
        childDim: CGFloat,
        minPt: CGFloat,
        stretch: Bool,
        maxPt: CGFloat = -1
    ) -> NsIosMeasureSpec {
        let rawAvail = max(0, available)
        let avail = maxPt >= 0 ? min(rawAvail, maxPt) : rawAvail
        if childDim >= 0 {
            let clamped = maxPt >= 0 ? min(max(childDim, minPt), maxPt) : max(childDim, minPt)
            return .exact(clamped)
        }
        let shouldFill = (childDim == NsIosLayoutConstants.matchParent) || stretch
        switch parentMode {
        case .exact:
            return shouldFill ? .exact(max(avail, minPt)) : .atMost(avail)
        case .atMost:
            return .atMost(avail)
        case .unspecified:
            return maxPt >= 0 ? .atMost(maxPt) : .unspecified
        }
    }

    public func resolveMeasuredDim(_ desired: CGFloat, spec: NsIosMeasureSpec) -> CGFloat {
        let val = max(desired, 0)
        switch spec.mode {
        case .exact: return spec.size
        case .atMost: return min(val, spec.size)
        case .unspecified: return val
        }
    }

    public func layoutChildInSlot(
        _ child: UIView,
        slotLeft: CGFloat,
        slotTop: CGFloat,
        slotWidth: CGFloat,
        slotHeight: CGFloat,
        lp: NsIosLayoutParams,
        hAlign: Int32? = nil,
        vAlign: Int32? = nil,
        percentBasisW: CGFloat? = nil,
        percentBasisH: CGFloat? = nil
    ) {
        let effHAlign = hAlign ?? lp.horizontalAlignment
        let effVAlign = vAlign ?? lp.verticalAlignment
        let basisW = percentBasisW ?? slotWidth
        let basisH = percentBasisH ?? slotHeight

        let availW = max(0, slotWidth - lp.marginLeft - lp.marginRight)
        let availH = max(0, slotHeight - lp.marginTop - lp.marginBottom)

        let resolvedW = resolvePercentDim(lp.width, percent: lp.widthPercent, basis: basisW, basisDefinite: true)
        let resolvedH = resolvePercentDim(lp.height, percent: lp.heightPercent, basis: basisH, basisDefinite: true)
        let maxW = resolveMaxDim(lp.maxWidth, maxPercent: lp.maxWidthPercent, basis: basisW, basisDefinite: true)
        let maxH = resolveMaxDim(lp.maxHeight, maxPercent: lp.maxHeightPercent, basis: basisH, basisDefinite: true)
        let explicitW = resolvedW >= 0
        let explicitH = resolvedH >= 0

        var finalW: CGFloat
        if explicitW {
            finalW = max(resolvedW, lp.minWidth)
        } else if effHAlign == NsIosLayoutConstants.alignStretch || resolvedW == NsIosLayoutConstants.matchParent {
            finalW = max(availW, lp.minWidth)
        } else {
            finalW = max(lp.measuredSize.width, lp.minWidth)
        }

        var finalH: CGFloat
        if explicitH {
            finalH = max(resolvedH, lp.minHeight)
        } else if effVAlign == NsIosLayoutConstants.alignStretch || resolvedH == NsIosLayoutConstants.matchParent {
            finalH = max(availH, lp.minHeight)
        } else {
            finalH = max(lp.measuredSize.height, lp.minHeight)
        }

        if maxW >= 0 { finalW = min(finalW, maxW) }
        if maxH >= 0 { finalH = min(finalH, maxH) }

        let x: CGFloat
        switch effHAlign {
        case NsIosLayoutConstants.alignStart:
            x = slotLeft + lp.marginLeft
        case NsIosLayoutConstants.alignEnd:
            x = slotLeft + slotWidth - lp.marginRight - finalW
        case NsIosLayoutConstants.alignCenter:
            x = slotLeft + lp.marginLeft + (availW - finalW) * 0.5
        default:
            x = explicitW
                ? slotLeft + lp.marginLeft + (availW - finalW) * 0.5
                : slotLeft + lp.marginLeft
        }

        let y: CGFloat
        switch effVAlign {
        case NsIosLayoutConstants.alignStart:
            y = slotTop + lp.marginTop
        case NsIosLayoutConstants.alignEnd:
            y = slotTop + slotHeight - lp.marginBottom - finalH
        case NsIosLayoutConstants.alignCenter:
            y = slotTop + lp.marginTop + (availH - finalH) * 0.5
        default:
            y = explicitH
                ? slotTop + lp.marginTop + (availH - finalH) * 0.5
                : slotTop + lp.marginTop
        }

        let nextFrame = CGRect(x: x, y: y, width: finalW, height: finalH)
        let sizeChanged = child.bounds.size != nextFrame.size
        child.frame = nextFrame
        lp.measuredSize = nextFrame.size
        if sizeChanged {
            child.nsBorderState?.updateLayout(on: child)
            if child is NsIosLegacyLayoutGroup || child is NsIosScrollView {
                child.setNeedsLayout()
            }
        }
    }
}

// MARK: - 1. NsIosContentView

open class NsIosContentView: NsIosLegacyLayoutGroup {
    public func setContent(_ child: UIView?) {
        for sv in subviews { sv.removeFromSuperview() }
        if let child = child {
            child.removeFromSuperview()
            addSubview(child)
        }
        invalidateLayout()
    }

    open override func measureSelf(widthSpec: NsIosMeasureSpec, heightSpec: NsIosMeasureSpec) -> CGSize {
        let padH = paddingLeft + paddingRight
        let padV = paddingTop + paddingBottom
        let innerW = max(0, widthSpec.size - padH)
        let innerH = max(0, heightSpec.size - padV)

        var maxW: CGFloat = 0
        var maxH: CGFloat = 0

        for child in subviews where !child.nsIsCollapsed {
            let lp = child.nsLayoutParams
            let mH = lp.marginLeft + lp.marginRight
            let mV = lp.marginTop + lp.marginBottom
            let rw = resolvePercentDim(lp.width, percent: lp.widthPercent, basis: innerW, basisDefinite: widthSpec.mode != .unspecified)
            let rh = resolvePercentDim(lp.height, percent: lp.heightPercent, basis: innerH, basisDefinite: heightSpec.mode != .unspecified)
            let mxW = resolveMaxDim(lp.maxWidth, maxPercent: lp.maxWidthPercent, basis: innerW, basisDefinite: widthSpec.mode != .unspecified)
            let mxH = resolveMaxDim(lp.maxHeight, maxPercent: lp.maxHeightPercent, basis: innerH, basisDefinite: heightSpec.mode != .unspecified)
            let cw = makeChildSpec(available: innerW - mH, parentMode: widthSpec.mode, childDim: rw, minPt: lp.minWidth,
                                   stretch: lp.horizontalAlignment == NsIosLayoutConstants.alignStretch, maxPt: mxW)
            let ch = makeChildSpec(available: innerH - mV, parentMode: heightSpec.mode, childDim: rh, minPt: lp.minHeight,
                                   stretch: lp.verticalAlignment == NsIosLayoutConstants.alignStretch, maxPt: mxH)
            let s = NsIosMeasureHelper.measureView(child, widthSpec: cw, heightSpec: ch)
            maxW = max(maxW, max(s.width, lp.minWidth) + mH)
            maxH = max(maxH, max(s.height, lp.minHeight) + mV)
        }

        return CGSize(
            width: resolveMeasuredDim(maxW + padH, spec: widthSpec),
            height: resolveMeasuredDim(maxH + padV, spec: heightSpec)
        )
    }

    open override func layoutChildren(width: CGFloat, height: CGFloat) {
        let innerW = max(0, width - paddingLeft - paddingRight)
        let innerH = max(0, height - paddingTop - paddingBottom)
        for child in subviews where !child.nsIsCollapsed {
            layoutChildInSlot(child, slotLeft: paddingLeft, slotTop: paddingTop, slotWidth: innerW, slotHeight: innerH, lp: child.nsLayoutParams)
        }
    }
}

// MARK: - 2. NsIosStackLayout

open class NsIosStackLayout: NsIosLegacyLayoutGroup {
    public private(set) var orientation: Int32 = NsIosLayoutConstants.orientationVertical

    public func setOrientation(_ value: Int32) {
        let norm = value == NsIosLayoutConstants.orientationHorizontal
            ? NsIosLayoutConstants.orientationHorizontal
            : NsIosLayoutConstants.orientationVertical
        if orientation != norm {
            orientation = norm
            invalidateLayout()
        }
    }

    open override func measureSelf(widthSpec: NsIosMeasureSpec, heightSpec: NsIosMeasureSpec) -> CGSize {
        let padH = paddingLeft + paddingRight
        let padV = paddingTop + paddingBottom
        let innerW = max(0, widthSpec.size - padH)
        let innerH = max(0, heightSpec.size - padV)
        let isHoriz = orientation == NsIosLayoutConstants.orientationHorizontal

        var totalW: CGFloat = 0
        var totalH: CGFloat = 0

        for child in subviews where !child.nsIsCollapsed {
            let lp = child.nsLayoutParams
            let mH = lp.marginLeft + lp.marginRight
            let mV = lp.marginTop + lp.marginBottom
            let rw = resolvePercentDim(lp.width, percent: lp.widthPercent, basis: innerW, basisDefinite: widthSpec.mode != .unspecified)
            let rh = resolvePercentDim(lp.height, percent: lp.heightPercent, basis: innerH, basisDefinite: heightSpec.mode != .unspecified)
            let mxW = resolveMaxDim(lp.maxWidth, maxPercent: lp.maxWidthPercent, basis: innerW, basisDefinite: widthSpec.mode != .unspecified)
            let mxH = resolveMaxDim(lp.maxHeight, maxPercent: lp.maxHeightPercent, basis: innerH, basisDefinite: heightSpec.mode != .unspecified)

            let cwSpec: NsIosMeasureSpec
            let chSpec: NsIosMeasureSpec
            if isHoriz {
                if rw >= 0 {
                    cwSpec = .exact(mxW >= 0 ? min(max(rw, lp.minWidth), mxW) : max(rw, lp.minWidth))
                } else {
                    cwSpec = mxW >= 0 ? .atMost(mxW) : .unspecified
                }
                chSpec = makeChildSpec(available: innerH - mV, parentMode: heightSpec.mode, childDim: rh, minPt: lp.minHeight,
                                       stretch: lp.verticalAlignment == NsIosLayoutConstants.alignStretch, maxPt: mxH)
            } else {
                cwSpec = makeChildSpec(available: innerW - mH, parentMode: widthSpec.mode, childDim: rw, minPt: lp.minWidth,
                                       stretch: lp.horizontalAlignment == NsIosLayoutConstants.alignStretch, maxPt: mxW)
                if rh >= 0 {
                    chSpec = .exact(mxH >= 0 ? min(max(rh, lp.minHeight), mxH) : max(rh, lp.minHeight))
                } else {
                    chSpec = mxH >= 0 ? .atMost(mxH) : .unspecified
                }
            }

            let s = NsIosMeasureHelper.measureView(child, widthSpec: cwSpec, heightSpec: chSpec)
            let cw = max(s.width, lp.minWidth) + mH
            let ch = max(s.height, lp.minHeight) + mV
            if isHoriz {
                totalW += cw
                totalH = max(totalH, ch)
            } else {
                totalW = max(totalW, cw)
                totalH += ch
            }
        }

        return CGSize(
            width: resolveMeasuredDim(totalW + padH, spec: widthSpec),
            height: resolveMeasuredDim(totalH + padV, spec: heightSpec)
        )
    }

    open override func layoutChildren(width: CGFloat, height: CGFloat) {
        let innerW = max(0, width - paddingLeft - paddingRight)
        let innerH = max(0, height - paddingTop - paddingBottom)
        let isHoriz = orientation == NsIosLayoutConstants.orientationHorizontal
        var cursor: CGFloat = isHoriz ? paddingLeft : paddingTop

        for child in subviews where !child.nsIsCollapsed {
            let lp = child.nsLayoutParams
            let cw = (isHoriz && lp.widthPercent >= 0)
                ? max((innerW * lp.widthPercent).rounded(), lp.minWidth)
                : max(lp.measuredSize.width, lp.minWidth)
            let ch = (!isHoriz && lp.heightPercent >= 0)
                ? max((innerH * lp.heightPercent).rounded(), lp.minHeight)
                : max(lp.measuredSize.height, lp.minHeight)

            if isHoriz {
                let slotW = cw + lp.marginLeft + lp.marginRight
                layoutChildInSlot(child, slotLeft: cursor, slotTop: paddingTop, slotWidth: slotW, slotHeight: innerH,
                                  lp: lp, hAlign: NsIosLayoutConstants.alignStart, vAlign: lp.verticalAlignment,
                                  percentBasisW: innerW, percentBasisH: innerH)
                cursor += slotW
            } else {
                let slotH = ch + lp.marginTop + lp.marginBottom
                layoutChildInSlot(child, slotLeft: paddingLeft, slotTop: cursor, slotWidth: innerW, slotHeight: slotH,
                                  lp: lp, hAlign: lp.horizontalAlignment, vAlign: NsIosLayoutConstants.alignStart,
                                  percentBasisW: innerW, percentBasisH: innerH)
                cursor += slotH
            }
        }
    }
}

// MARK: - 3. NsIosGridLayout (compat rows/columns + CSS Grid auto-placement/gap)

open class NsIosGridLayout: NsIosLegacyLayoutGroup {
    private enum TrackKind { case point, auto, star }
    private struct TrackSpec: Equatable {
        var kind: TrackKind
        var value: CGFloat
    }

    private var rowsSpecStr: String = "*"
    private var colsSpecStr: String = "*"
    private var rowTracks: [TrackSpec] = [TrackSpec(kind: .star, value: 1)]
    private var colTracks: [TrackSpec] = [TrackSpec(kind: .star, value: 1)]
    private var hasAutoRows: Bool = false
    private var hasAutoCols: Bool = false

    private var rowGap: CGFloat = 0
    private var columnGap: CGFloat = 0
    private var autoPlacement: Bool = false
    private var hasExplicitRows: Bool = false
    private var autoFlowColumn: Bool = false
    private var autoRowTrack = TrackSpec(kind: .auto, value: 0)
    private var autoColTrack = TrackSpec(kind: .auto, value: 0)

    private var colSizes: [CGFloat] = [0]
    private var rowSizes: [CGFloat] = [0]

    public func setGap(row: CGFloat, column: CGFloat) {
        let r = max(0, row), c = max(0, column)
        if rowGap != r || columnGap != c {
            rowGap = r
            columnGap = c
            invalidateLayout()
        }
    }

    public func setAutoPlacement(_ enabled: Bool) {
        if autoPlacement != enabled {
            autoPlacement = enabled
            invalidateLayout()
        }
    }

    public func setAutoFlowColumn(_ enabled: Bool) {
        if autoFlowColumn != enabled {
            autoFlowColumn = enabled
            invalidateLayout()
        }
    }

    public func setAutoRows(_ spec: String) {
        let parsed = parseCssTracks(spec)
        let next = parsed.first ?? TrackSpec(kind: .auto, value: 0)
        if autoRowTrack != next {
            autoRowTrack = next
            invalidateLayout()
        }
    }

    public func setAutoColumns(_ spec: String) {
        let parsed = parseCssTracks(spec)
        let next = parsed.first ?? TrackSpec(kind: .auto, value: 0)
        if autoColTrack != next {
            autoColTrack = next
            invalidateLayout()
        }
    }

    public func setRows(_ spec: String) {
        guard rowsSpecStr != spec else { return }
        rowsSpecStr = spec
        let parsed = parseTracks(spec)
        rowTracks = parsed
        hasAutoRows = parsed.contains { $0.kind == .auto }
        invalidateLayout()
    }

    public func setColumns(_ spec: String) {
        guard colsSpecStr != spec else { return }
        colsSpecStr = spec
        let parsed = parseTracks(spec)
        colTracks = parsed
        hasAutoCols = parsed.contains { $0.kind == .auto }
        invalidateLayout()
    }

    public func setCssRows(_ spec: String) {
        let trimmed = spec.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty || trimmed.lowercased() == "none" {
            if hasExplicitRows {
                hasExplicitRows = false
                rowsSpecStr = ""
                rowTracks = [TrackSpec(kind: .auto, value: 0)]
                hasAutoRows = true
                invalidateLayout()
            }
            return
        }
        hasExplicitRows = true
        guard rowsSpecStr != trimmed else { return }
        rowsSpecStr = trimmed
        let parsed = parseCssTracks(trimmed)
        rowTracks = parsed
        hasAutoRows = parsed.contains { $0.kind == .auto }
        invalidateLayout()
    }

    public func setCssColumns(_ spec: String) {
        let trimmed = spec.trimmingCharacters(in: .whitespacesAndNewlines)
        if colsSpecStr == trimmed && autoPlacement { return }
        colsSpecStr = trimmed
        let parsed = parseCssTracks(trimmed)
        colTracks = parsed
        hasAutoCols = parsed.contains { $0.kind == .auto }
        invalidateLayout()
    }

    private func parseTracks(_ raw: String) -> [TrackSpec] {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty { return [TrackSpec(kind: .star, value: 1)] }
        let parts: [Substring]
        if trimmed.contains(",") {
            parts = trimmed.split(separator: ",")
        } else {
            parts = trimmed.split { $0.isWhitespace }
        }
        let scale = max(1, UIScreen.main.scale)
        var out: [TrackSpec] = []
        for p in parts {
            let s = p.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            if s.isEmpty { continue }
            if s == "auto" {
                out.append(TrackSpec(kind: .auto, value: 0))
            } else if s == "*" {
                out.append(TrackSpec(kind: .star, value: 1))
            } else if s.hasSuffix("*") {
                let w = Double(s.dropLast().trimmingCharacters(in: .whitespaces)) ?? 1
                out.append(TrackSpec(kind: .star, value: CGFloat(w > 0 ? w : 1)))
            } else if s.hasSuffix("px") {
                let px = Double(s.dropLast(2).trimmingCharacters(in: .whitespaces)) ?? 0
                out.append(TrackSpec(kind: .point, value: max(0, CGFloat(px) / scale)))
            } else if s.hasSuffix("dip") {
                let pt = Double(s.dropLast(3).trimmingCharacters(in: .whitespaces)) ?? 0
                out.append(TrackSpec(kind: .point, value: max(0, CGFloat(pt))))
            } else if s.hasSuffix("dp") || s.hasSuffix("pt") {
                let pt = Double(s.dropLast(2).trimmingCharacters(in: .whitespaces)) ?? 0
                out.append(TrackSpec(kind: .point, value: max(0, CGFloat(pt))))
            } else if let v = Double(s) {
                out.append(TrackSpec(kind: .point, value: max(0, CGFloat(v))))
            } else {
                out.append(TrackSpec(kind: .auto, value: 0))
            }
        }
        return out.isEmpty ? [TrackSpec(kind: .star, value: 1)] : out
    }

    private func parseCssTracks(_ raw: String) -> [TrackSpec] {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty || trimmed.lowercased() == "none" {
            return [TrackSpec(kind: .star, value: 1)]
        }
        let expanded = expandCssRepeat(trimmed)
        let tokens = tokenizeCssTracks(expanded)
        var out: [TrackSpec] = []
        for rawTok in tokens {
            let s = unwrapMinmax(rawTok.trimmingCharacters(in: .whitespacesAndNewlines).lowercased())
            if s.isEmpty { continue }
            if s == "auto" || s == "min-content" || s == "max-content" {
                out.append(TrackSpec(kind: .auto, value: 0))
            } else if s == "*" {
                out.append(TrackSpec(kind: .star, value: 1))
            } else if s.hasSuffix("fr") {
                let w = Double(s.dropLast(2).trimmingCharacters(in: .whitespaces)) ?? 1
                out.append(TrackSpec(kind: .star, value: CGFloat(w > 0 ? w : 1)))
            } else if s.hasSuffix("*") {
                let w = Double(s.dropLast().trimmingCharacters(in: .whitespaces)) ?? 1
                out.append(TrackSpec(kind: .star, value: CGFloat(w > 0 ? w : 1)))
            } else if s.hasSuffix("px") || s.hasSuffix("dp") || s.hasSuffix("pt") {
                let pt = Double(s.dropLast(2).trimmingCharacters(in: .whitespaces)) ?? 0
                out.append(TrackSpec(kind: .point, value: max(0, CGFloat(pt))))
            } else if s.hasSuffix("dip") {
                let pt = Double(s.dropLast(3).trimmingCharacters(in: .whitespaces)) ?? 0
                out.append(TrackSpec(kind: .point, value: max(0, CGFloat(pt))))
            } else if s.hasSuffix("%") {
                let pct = Double(s.dropLast().trimmingCharacters(in: .whitespaces)) ?? 1
                out.append(TrackSpec(kind: .star, value: CGFloat(pct > 0 ? pct : 1)))
            } else if let v = Double(s) {
                out.append(TrackSpec(kind: .point, value: max(0, CGFloat(v))))
            } else {
                out.append(TrackSpec(kind: .auto, value: 0))
            }
        }
        return out.isEmpty ? [TrackSpec(kind: .star, value: 1)] : out
    }

    private func expandCssRepeat(_ input: String) -> String {
        let chars = Array(input)
        var out = ""
        var i = 0
        while i < chars.count {
            if i + 7 <= chars.count && String(chars[i..<(i + 7)]).lowercased() == "repeat(" {
                var depth = 0
                var j = i + 6
                while j < chars.count {
                    if chars[j] == "(" { depth += 1 }
                    else if chars[j] == ")" {
                        depth -= 1
                        if depth == 0 { break }
                    }
                    j += 1
                }
                if j < chars.count && chars[j] == ")" {
                    let inside = String(chars[(i + 7)..<j])
                    if let comma = inside.firstIndex(of: ",") {
                        let countStr = inside[..<comma].trimmingCharacters(in: .whitespaces)
                        let pattern = inside[inside.index(after: comma)...].trimmingCharacters(in: .whitespaces)
                        let count = min(64, max(1, Int(countStr) ?? 1))
                        out += Array(repeating: pattern, count: count).joined(separator: " ")
                        i = j + 1
                        continue
                    }
                }
            }
            out.append(chars[i])
            i += 1
        }
        return out
    }

    private func tokenizeCssTracks(_ input: String) -> [String] {
        var out: [String] = []
        var cur = ""
        var depth = 0
        for ch in input {
            if ch == "(" { depth += 1; cur.append(ch) }
            else if ch == ")" { if depth > 0 { depth -= 1 }; cur.append(ch) }
            else if depth == 0 && (ch.isWhitespace || ch == ",") {
                if !cur.isEmpty { out.append(cur); cur.removeAll(keepingCapacity: true) }
            } else {
                cur.append(ch)
            }
        }
        if !cur.isEmpty { out.append(cur) }
        return out
    }

    private func unwrapMinmax(_ tok: String) -> String {
        if tok.hasPrefix("minmax(") && tok.hasSuffix(")") {
            let start = tok.index(tok.startIndex, offsetBy: 7)
            let end = tok.index(before: tok.endIndex)
            let inner = tok[start..<end]
            if let comma = inner.lastIndex(of: ",") {
                return inner[inner.index(after: comma)...].trimmingCharacters(in: .whitespaces)
            }
        }
        return tok
    }

    private func spanSize(_ sizes: [CGFloat], start: Int, span: Int, gap: CGFloat) -> CGFloat {
        var sum: CGFloat = 0
        for i in start..<(start + span) where i < sizes.count { sum += sizes[i] }
        if span > 1 && gap > 0 { sum += CGFloat(span - 1) * gap }
        return sum
    }

    private func spanHasKind(_ tracks: [TrackSpec], start: Int, span: Int, kind: TrackKind) -> Bool {
        for i in start..<(start + span) where i < tracks.count {
            if tracks[i].kind == kind { return true }
        }
        return false
    }

    private func runAutoPlacement() -> ([TrackSpec], [TrackSpec]) {
        let baseCols = colTracks
        let baseRows = hasExplicitRows ? rowTracks : []
        var colCount = max(1, baseCols.count)
        var rowCount = baseRows.count

        for child in subviews where !child.nsIsCollapsed {
            let lp = child.nsLayoutParams
            if lp.explicitGridCol >= 0 {
                colCount = max(colCount, lp.explicitGridCol + max(1, lp.colSpan))
            }
            if lp.explicitGridRow >= 0 {
                rowCount = max(rowCount, lp.explicitGridRow + max(1, lp.rowSpan))
            }
        }
        if rowCount == 0 { rowCount = 1 }

        var occupied: [[Bool]] = []
        func ensureRows(_ needed: Int) {
            while occupied.count < needed {
                occupied.append(Array(repeating: false, count: colCount))
            }
        }
        func isFree(_ r: Int, _ c: Int, _ rs: Int, _ cs: Int) -> Bool {
            if c < 0 || c + cs > colCount { return false }
            ensureRows(r + rs)
            for rr in r..<(r + rs) {
                for cc in c..<(c + cs) {
                    if occupied[rr][cc] { return false }
                }
            }
            return true
        }
        func markUsed(_ r: Int, _ c: Int, _ rs: Int, _ cs: Int) {
            ensureRows(r + rs)
            for rr in r..<(r + rs) {
                for cc in c..<(c + cs) where cc < occupied[rr].count {
                    occupied[rr][cc] = true
                }
            }
        }

        for child in subviews where !child.nsIsCollapsed {
            let lp = child.nsLayoutParams
            if lp.explicitGridRow >= 0 && lp.explicitGridCol >= 0 {
                let r = lp.explicitGridRow
                let c = min(max(0, lp.explicitGridCol), colCount - 1)
                let rs = max(1, lp.rowSpan)
                let cs = min(max(1, lp.colSpan), colCount - c)
                lp.row = r
                lp.col = c
                markUsed(r, c, rs, cs)
            }
        }

        var curRow = 0
        var curCol = 0
        for child in subviews where !child.nsIsCollapsed {
            let lp = child.nsLayoutParams
            if lp.explicitGridRow >= 0 && lp.explicitGridCol >= 0 { continue }
            let rs = max(1, lp.rowSpan)
            let cs = min(max(1, lp.colSpan), colCount)

            if lp.explicitGridCol >= 0 {
                let c = min(max(0, lp.explicitGridCol), colCount - 1)
                let effCs = min(max(1, lp.colSpan), colCount - c)
                var r = c < curCol ? curRow + 1 : curRow
                while !isFree(r, c, rs, effCs) { r += 1 }
                lp.row = r; lp.col = c
                markUsed(r, c, rs, effCs)
                curRow = r; curCol = c + effCs
                if curCol >= colCount { curRow += 1; curCol = 0 }
            } else if lp.explicitGridRow >= 0 {
                let r = lp.explicitGridRow
                var c = 0
                while c + cs <= colCount && !isFree(r, c, rs, cs) { c += 1 }
                let placedC = (c + cs <= colCount) ? c : 0
                lp.row = r; lp.col = placedC
                markUsed(r, placedC, rs, cs)
            } else if autoFlowColumn {
                let maxRows = max(max(baseRows.count, rowCount), rs)
                var placed = false
                var c = curCol
                var r = curRow
                while !placed {
                    if c + cs > colCount {
                        let nextCols = c + cs
                        for idx in occupied.indices {
                            occupied[idx].append(contentsOf: repeatElement(false, count: nextCols - occupied[idx].count))
                        }
                        colCount = nextCols
                    }
                    if r + rs <= maxRows && isFree(r, c, rs, cs) {
                        lp.row = r; lp.col = c
                        markUsed(r, c, rs, cs)
                        curCol = c; curRow = r + rs
                        if curRow >= maxRows { curCol += 1; curRow = 0 }
                        placed = true
                    } else {
                        r += 1
                        if r + rs > maxRows { r = 0; c += 1 }
                    }
                }
            } else {
                var r = curRow
                var c = curCol
                while true {
                    if c + cs > colCount { r += 1; c = 0 }
                    if isFree(r, c, rs, cs) {
                        lp.row = r; lp.col = c
                        markUsed(r, c, rs, cs)
                        curRow = r; curCol = c + cs
                        if curCol >= colCount { curRow += 1; curCol = 0 }
                        break
                    }
                    c += 1
                }
            }
        }

        let finalRowCount = max(1, max(rowCount, occupied.count))
        var effCols = baseCols
        while effCols.count < colCount { effCols.append(autoColTrack) }
        var effRows = hasExplicitRows ? baseRows : []
        while effRows.count < finalRowCount { effRows.append(autoRowTrack) }
        return (effCols, effRows)
    }

    open override func measureSelf(widthSpec: NsIosMeasureSpec, heightSpec: NsIosMeasureSpec) -> CGSize {
        let padH = paddingLeft + paddingRight
        let padV = paddingTop + paddingBottom
        let availW = max(0, widthSpec.size - padH)
        let availH = max(0, heightSpec.size - padV)

        let cols: [TrackSpec]
        let rows: [TrackSpec]
        let effHasAutoCols: Bool
        let effHasAutoRows: Bool
        if autoPlacement {
            (cols, rows) = runAutoPlacement()
            effHasAutoCols = cols.contains { $0.kind == .auto }
            effHasAutoRows = rows.contains { $0.kind == .auto }
        } else {
            cols = colTracks
            rows = rowTracks
            effHasAutoCols = hasAutoCols
            effHasAutoRows = hasAutoRows
        }

        let cCount = max(1, cols.count)
        let rCount = max(1, rows.count)
        let totalColGaps = cCount > 1 ? CGFloat(cCount - 1) * columnGap : 0
        let totalRowGaps = rCount > 1 ? CGFloat(rCount - 1) * rowGap : 0

        colSizes = (0..<cCount).map { cols[$0].kind == .point ? cols[$0].value : 0 }
        rowSizes = (0..<rCount).map { rows[$0].kind == .point ? rows[$0].value : 0 }

        // Pass 1: AUTO columns
        if effHasAutoCols {
            for child in subviews where !child.nsIsCollapsed {
                let lp = child.nsLayoutParams
                let c = min(max(0, lp.col), cCount - 1)
                let cs = min(max(1, lp.colSpan), cCount - c)
                if cs == 1 && cols[c].kind == .auto {
                    let cw = lp.width >= 0 ? NsIosMeasureSpec.exact(max(lp.width, lp.minWidth)) : .unspecified
                    let ch = lp.height >= 0 ? NsIosMeasureSpec.exact(max(lp.height, lp.minHeight)) : .unspecified
                    let s = NsIosMeasureHelper.measureView(child, widthSpec: cw, heightSpec: ch)
                    colSizes[c] = max(colSizes[c], max(s.width, lp.minWidth) + lp.marginLeft + lp.marginRight)
                }
            }
            for child in subviews where !child.nsIsCollapsed {
                let lp = child.nsLayoutParams
                let c = min(max(0, lp.col), cCount - 1)
                let cs = min(max(1, lp.colSpan), cCount - c)
                if cs > 1 && spanHasKind(cols, start: c, span: cs, kind: .auto) && !spanHasKind(cols, start: c, span: cs, kind: .star) {
                    let cw = lp.width >= 0 ? NsIosMeasureSpec.exact(max(lp.width, lp.minWidth)) : .unspecified
                    let ch = lp.height >= 0 ? NsIosMeasureSpec.exact(max(lp.height, lp.minHeight)) : .unspecified
                    let s = NsIosMeasureHelper.measureView(child, widthSpec: cw, heightSpec: ch)
                    let needed = max(s.width, lp.minWidth) + lp.marginLeft + lp.marginRight
                    let deficit = needed - spanSize(colSizes, start: c, span: cs, gap: columnGap)
                    if deficit > 0 {
                        let autoCols = (c..<(c + cs)).filter { cols[$0].kind == .auto }
                        if !autoCols.isEmpty {
                            let share = deficit / CGFloat(autoCols.count)
                            for idx in autoCols { colSizes[idx] += share }
                        }
                    }
                }
            }
        }

        // Pass 2: STAR columns
        var totalColStars: CGFloat = 0
        var nonStarW: CGFloat = 0
        var lastStarCol = -1
        for c in 0..<cCount {
            if cols[c].kind == .star { totalColStars += cols[c].value; lastStarCol = c }
            else { nonStarW += colSizes[c] }
        }
        if totalColStars > 0 {
            if widthSpec.mode != .unspecified {
                let starSpace = max(0, availW - nonStarW - totalColGaps)
                var dist: CGFloat = 0
                for c in 0..<cCount where cols[c].kind == .star {
                    let sz = (c == lastStarCol)
                        ? max(0, starSpace - dist)
                        : max(0, (starSpace * (cols[c].value / totalColStars)).rounded())
                    colSizes[c] = sz
                    dist += sz
                }
            } else {
                var maxUnit: CGFloat = 0
                for child in subviews where !child.nsIsCollapsed {
                    let lp = child.nsLayoutParams
                    let c = min(max(0, lp.col), cCount - 1)
                    let cs = min(max(1, lp.colSpan), cCount - c)
                    var spanStars: CGFloat = 0
                    var spanFixed: CGFloat = 0
                    for idx in c..<(c + cs) {
                        if cols[idx].kind == .star { spanStars += cols[idx].value } else { spanFixed += colSizes[idx] }
                    }
                    if spanStars > 0 {
                        let cw = lp.width >= 0 ? NsIosMeasureSpec.exact(max(lp.width, lp.minWidth)) : .unspecified
                        let s = NsIosMeasureHelper.measureView(child, widthSpec: cw, heightSpec: .unspecified)
                        let needed = max(0, max(s.width, lp.minWidth) + lp.marginLeft + lp.marginRight - spanFixed)
                        maxUnit = max(maxUnit, needed / spanStars)
                    }
                }
                for c in 0..<cCount where cols[c].kind == .star {
                    colSizes[c] = ceil(maxUnit * cols[c].value)
                }
            }
        }

        // Pass 3: AUTO rows
        if effHasAutoRows {
            for child in subviews where !child.nsIsCollapsed {
                let lp = child.nsLayoutParams
                let r = min(max(0, lp.row), rCount - 1)
                let rs = min(max(1, lp.rowSpan), rCount - r)
                if rs == 1 && rows[r].kind == .auto {
                    let c = min(max(0, lp.col), cCount - 1)
                    let cs = min(max(1, lp.colSpan), cCount - c)
                    let rawCellW = spanSize(colSizes, start: c, span: cs, gap: columnGap)
                    let cellW = max(0, rawCellW - lp.marginLeft - lp.marginRight)
                    let rw = resolvePercentDim(lp.width, percent: lp.widthPercent, basis: rawCellW, basisDefinite: true)
                    let cw = makeChildSpec(available: cellW, parentMode: .exact, childDim: rw, minPt: lp.minWidth,
                                           stretch: lp.horizontalAlignment == NsIosLayoutConstants.alignStretch)
                    let ch = lp.height >= 0 ? NsIosMeasureSpec.exact(max(lp.height, lp.minHeight)) : .unspecified
                    let s = NsIosMeasureHelper.measureView(child, widthSpec: cw, heightSpec: ch)
                    rowSizes[r] = max(rowSizes[r], max(s.height, lp.minHeight) + lp.marginTop + lp.marginBottom)
                }
            }
            for child in subviews where !child.nsIsCollapsed {
                let lp = child.nsLayoutParams
                let r = min(max(0, lp.row), rCount - 1)
                let rs = min(max(1, lp.rowSpan), rCount - r)
                if rs > 1 && spanHasKind(rows, start: r, span: rs, kind: .auto) && !spanHasKind(rows, start: r, span: rs, kind: .star) {
                    let c = min(max(0, lp.col), cCount - 1)
                    let cs = min(max(1, lp.colSpan), cCount - c)
                    let rawCellW = spanSize(colSizes, start: c, span: cs, gap: columnGap)
                    let cellW = max(0, rawCellW - lp.marginLeft - lp.marginRight)
                    let rw = resolvePercentDim(lp.width, percent: lp.widthPercent, basis: rawCellW, basisDefinite: true)
                    let cw = makeChildSpec(available: cellW, parentMode: .exact, childDim: rw, minPt: lp.minWidth,
                                           stretch: lp.horizontalAlignment == NsIosLayoutConstants.alignStretch)
                    let ch = lp.height >= 0 ? NsIosMeasureSpec.exact(max(lp.height, lp.minHeight)) : .unspecified
                    let s = NsIosMeasureHelper.measureView(child, widthSpec: cw, heightSpec: ch)
                    let needed = max(s.height, lp.minHeight) + lp.marginTop + lp.marginBottom
                    let deficit = needed - spanSize(rowSizes, start: r, span: rs, gap: rowGap)
                    if deficit > 0 {
                        let autoRows = (r..<(r + rs)).filter { rows[$0].kind == .auto }
                        if !autoRows.isEmpty {
                            let share = deficit / CGFloat(autoRows.count)
                            for idx in autoRows { rowSizes[idx] += share }
                        }
                    }
                }
            }
        }

        // Pass 4: STAR rows
        var totalRowStars: CGFloat = 0
        var nonStarH: CGFloat = 0
        var lastStarRow = -1
        for r in 0..<rCount {
            if rows[r].kind == .star { totalRowStars += rows[r].value; lastStarRow = r }
            else { nonStarH += rowSizes[r] }
        }
        if totalRowStars > 0 {
            if heightSpec.mode != .unspecified {
                let starSpace = max(0, availH - nonStarH - totalRowGaps)
                var dist: CGFloat = 0
                for r in 0..<rCount where rows[r].kind == .star {
                    let sz = (r == lastStarRow)
                        ? max(0, starSpace - dist)
                        : max(0, (starSpace * (rows[r].value / totalRowStars)).rounded())
                    rowSizes[r] = sz
                    dist += sz
                }
            } else {
                var maxUnit: CGFloat = 0
                for child in subviews where !child.nsIsCollapsed {
                    let lp = child.nsLayoutParams
                    let r = min(max(0, lp.row), rCount - 1)
                    let rs = min(max(1, lp.rowSpan), rCount - r)
                    let c = min(max(0, lp.col), cCount - 1)
                    let cs = min(max(1, lp.colSpan), cCount - c)
                    var spanStars: CGFloat = 0
                    var spanFixed: CGFloat = 0
                    for idx in r..<(r + rs) {
                        if rows[idx].kind == .star { spanStars += rows[idx].value } else { spanFixed += rowSizes[idx] }
                    }
                    if spanStars > 0 {
                        let rawCellW = spanSize(colSizes, start: c, span: cs, gap: columnGap)
                        let cellW = max(0, rawCellW - lp.marginLeft - lp.marginRight)
                        let rw = resolvePercentDim(lp.width, percent: lp.widthPercent, basis: rawCellW, basisDefinite: true)
                        let cw = makeChildSpec(available: cellW, parentMode: .exact, childDim: rw, minPt: lp.minWidth,
                                               stretch: lp.horizontalAlignment == NsIosLayoutConstants.alignStretch)
                        let ch = lp.height >= 0 ? NsIosMeasureSpec.exact(max(lp.height, lp.minHeight)) : .unspecified
                        let s = NsIosMeasureHelper.measureView(child, widthSpec: cw, heightSpec: ch)
                        let needed = max(0, max(s.height, lp.minHeight) + lp.marginTop + lp.marginBottom - spanFixed)
                        maxUnit = max(maxUnit, needed / spanStars)
                    }
                }
                for r in 0..<rCount where rows[r].kind == .star {
                    rowSizes[r] = ceil(maxUnit * rows[r].value)
                }
            }
        }

        // Pass 5: Measure every child within resolved cell bounds
        for child in subviews where !child.nsIsCollapsed {
            let lp = child.nsLayoutParams
            let r = min(max(0, lp.row), rCount - 1)
            let rs = min(max(1, lp.rowSpan), rCount - r)
            let c = min(max(0, lp.col), cCount - 1)
            let cs = min(max(1, lp.colSpan), cCount - c)
            let rawCellW = spanSize(colSizes, start: c, span: cs, gap: columnGap)
            let rawCellH = spanSize(rowSizes, start: r, span: rs, gap: rowGap)
            let cellW = max(0, rawCellW - lp.marginLeft - lp.marginRight)
            let cellH = max(0, rawCellH - lp.marginTop - lp.marginBottom)
            let rw = resolvePercentDim(lp.width, percent: lp.widthPercent, basis: rawCellW, basisDefinite: true)
            let rh = resolvePercentDim(lp.height, percent: lp.heightPercent, basis: rawCellH, basisDefinite: true)
            let cw = makeChildSpec(available: cellW, parentMode: .exact, childDim: rw, minPt: lp.minWidth,
                                   stretch: lp.horizontalAlignment == NsIosLayoutConstants.alignStretch)
            let ch = makeChildSpec(available: cellH, parentMode: .exact, childDim: rh, minPt: lp.minHeight,
                                   stretch: lp.verticalAlignment == NsIosLayoutConstants.alignStretch)
            _ = NsIosMeasureHelper.measureView(child, widthSpec: cw, heightSpec: ch)
        }

        let totalW = colSizes.reduce(0, +) + totalColGaps + padH
        let totalH = rowSizes.reduce(0, +) + totalRowGaps + padV
        return CGSize(
            width: resolveMeasuredDim(totalW, spec: widthSpec),
            height: resolveMeasuredDim(totalH, spec: heightSpec)
        )
    }

    open override func layoutChildren(width: CGFloat, height: CGFloat) {
        let cCount = colSizes.count
        let rCount = rowSizes.count
        guard cCount > 0, rCount > 0 else { return }

        var colOffsets = Array(repeating: CGFloat(0), count: cCount)
        var cx = paddingLeft
        for c in 0..<cCount { colOffsets[c] = cx; cx += colSizes[c] + columnGap }

        var rowOffsets = Array(repeating: CGFloat(0), count: rCount)
        var ry = paddingTop
        for r in 0..<rCount { rowOffsets[r] = ry; ry += rowSizes[r] + rowGap }

        for child in subviews where !child.nsIsCollapsed {
            let lp = child.nsLayoutParams
            let r = min(max(0, lp.row), rCount - 1)
            let rs = min(max(1, lp.rowSpan), rCount - r)
            let c = min(max(0, lp.col), cCount - 1)
            let cs = min(max(1, lp.colSpan), cCount - c)
            let cellW = spanSize(colSizes, start: c, span: cs, gap: columnGap)
            let cellH = spanSize(rowSizes, start: r, span: rs, gap: rowGap)
            layoutChildInSlot(child, slotLeft: colOffsets[c], slotTop: rowOffsets[r], slotWidth: cellW, slotHeight: cellH, lp: lp)
        }
    }
}

// MARK: - 4. NsIosFlexboxLayout (with cached line breaks, gap, aspectRatio, position:absolute)

open class NsIosFlexboxLayout: NsIosLegacyLayoutGroup {
    private final class FlexItem {
        let view: UIView
        let lp: NsIosLayoutParams
        let sourceIndex: Int
        var baseMain: CGFloat
        var mainSize: CGFloat
        var crossSize: CGFloat
        let mainMarginStart: CGFloat
        let mainMarginEnd: CGFloat
        let crossMarginStart: CGFloat
        let crossMarginEnd: CGFloat
        let minMain: CGFloat
        let minCross: CGFloat
        let maxMain: CGFloat
        let maxCross: CGFloat
        let crossAuto: Bool

        init(view: UIView, lp: NsIosLayoutParams, sourceIndex: Int, baseMain: CGFloat, crossSize: CGFloat,
             mainMarginStart: CGFloat, mainMarginEnd: CGFloat, crossMarginStart: CGFloat, crossMarginEnd: CGFloat,
             minMain: CGFloat, minCross: CGFloat, maxMain: CGFloat, maxCross: CGFloat, crossAuto: Bool) {
            self.view = view
            self.lp = lp
            self.sourceIndex = sourceIndex
            self.baseMain = baseMain
            self.mainSize = baseMain
            self.crossSize = crossSize
            self.mainMarginStart = mainMarginStart
            self.mainMarginEnd = mainMarginEnd
            self.crossMarginStart = crossMarginStart
            self.crossMarginEnd = crossMarginEnd
            self.minMain = minMain
            self.minCross = minCross
            self.maxMain = maxMain
            self.maxCross = maxCross
            self.crossAuto = crossAuto
        }
    }

    private final class FlexLine {
        var items: [FlexItem] = []
        var mainSum: CGFloat = 0
        var crossSize: CGFloat = 0
        var maxBaseline: CGFloat = 0
    }

    public private(set) var flexDirection: Int32 = NsIosLayoutConstants.flexDirectionRow
    public private(set) var flexWrap: Int32 = NsIosLayoutConstants.flexWrapNoWrap
    public private(set) var justifyContent: Int32 = NsIosLayoutConstants.justifyFlexStart
    public private(set) var alignItems: Int32 = NsIosLayoutConstants.alignItemsStretch
    public private(set) var alignContent: Int32 = NsIosLayoutConstants.alignContentStretch
    private var rowGap: CGFloat = 0
    private var columnGap: CGFloat = 0

    private var cachedLines: [FlexLine] = []
    private var cachedSolveValid: Bool = false
    private var cachedAvailMain: CGFloat = -1
    private var cachedMainMode: NsIosMeasureMode = .unspecified
    private var cachedAvailCross: CGFloat = -1
    private var cachedCrossMode: NsIosMeasureMode = .unspecified
    private var cachedContentMain: CGFloat = -1
    private var cachedContentCross: CGFloat = -1
    private var cachedHasMainRelative: Bool = false
    private var cachedHasCrossRelative: Bool = false

    public override func invalidateLayout() {
        cachedSolveValid = false
        super.invalidateLayout()
    }

    open override func didAddSubview(_ subview: UIView) {
        super.didAddSubview(subview)
        cachedSolveValid = false
    }

    open override func willRemoveSubview(_ subview: UIView) {
        super.willRemoveSubview(subview)
        cachedSolveValid = false
    }

    public func setFlexDirection(_ value: Int32) {
        if flexDirection != value { flexDirection = value; invalidateLayout() }
    }

    public func setFlexWrap(_ value: Int32) {
        if flexWrap != value { flexWrap = value; invalidateLayout() }
    }

    public func setJustifyContent(_ value: Int32) {
        if justifyContent != value { justifyContent = value; invalidateLayout() }
    }

    public func setAlignItems(_ value: Int32) {
        if alignItems != value { alignItems = value; invalidateLayout() }
    }

    public func setAlignContent(_ value: Int32) {
        if alignContent != value { alignContent = value; invalidateLayout() }
    }

    public func setGap(row: CGFloat, column: CGFloat) {
        let r = max(0, row), c = max(0, column)
        if rowGap != r || columnGap != c {
            rowGap = r
            columnGap = c
            invalidateLayout()
        }
    }

    private func isRowDirection() -> Bool {
        flexDirection == NsIosLayoutConstants.flexDirectionRow ||
        flexDirection == NsIosLayoutConstants.flexDirectionRowReverse
    }

    private func isMainReversed() -> Bool {
        flexDirection == NsIosLayoutConstants.flexDirectionRowReverse ||
        flexDirection == NsIosLayoutConstants.flexDirectionColumnReverse
    }

    private func effectiveCrossAlign(_ lp: NsIosLayoutParams) -> Int32 {
        switch lp.flexAlignSelf {
        case NsIosLayoutConstants.alignSelfStretch: return NsIosLayoutConstants.alignItemsStretch
        case NsIosLayoutConstants.alignSelfFlexStart: return NsIosLayoutConstants.alignItemsFlexStart
        case NsIosLayoutConstants.alignSelfFlexEnd: return NsIosLayoutConstants.alignItemsFlexEnd
        case NsIosLayoutConstants.alignSelfCenter: return NsIosLayoutConstants.alignItemsCenter
        case NsIosLayoutConstants.alignSelfBaseline: return NsIosLayoutConstants.alignItemsBaseline
        default: return alignItems
        }
    }

    private func collectAndSolve(availW: CGFloat, wMode: NsIosMeasureMode, availH: CGFloat, hMode: NsIosMeasureMode) -> (CGFloat, CGFloat) {
        let isRow = isRowDirection()
        let inf = CGFloat.greatestFiniteMagnitude
        let mainLimit = isRow ? (wMode == .unspecified ? inf : availW) : (hMode == .unspecified ? inf : availH)
        let crossLimit = isRow ? (hMode == .unspecified ? inf : availH) : (wMode == .unspecified ? inf : availW)
        let crossDefinite = isRow ? (hMode == .exact) : (wMode == .exact)
        let mainDefinite = isRow ? (wMode != .unspecified) : (hMode != .unspecified)
        let mainGap = isRow ? columnGap : rowGap
        let crossGap = isRow ? rowGap : columnGap

        var items: [FlexItem] = []
        var needsSort = false
        var firstOrder: Int?
        var hasMainRelative = false
        var hasCrossRelative = false

        for (i, child) in subviews.enumerated() where !child.nsIsCollapsed {
            let lp = child.nsLayoutParams
            if lp.positionAbsolute {
                measureAbsoluteChild(child, lp: lp, availW: availW, wMode: wMode, availH: availH, hMode: hMode)
                continue
            }
            if let fo = firstOrder {
                if lp.flexOrder != fo { needsSort = true }
            } else {
                firstOrder = lp.flexOrder
            }

            let mMainStart = isRow ? lp.marginLeft : lp.marginTop
            let mMainEnd = isRow ? lp.marginRight : lp.marginBottom
            let mCrossStart = isRow ? lp.marginTop : lp.marginLeft
            let mCrossEnd = isRow ? lp.marginBottom : lp.marginRight
            let minMain = isRow ? lp.minWidth : lp.minHeight
            let minCross = isRow ? lp.minHeight : lp.minWidth
            let maxMain = isRow
                ? resolveMaxDim(lp.maxWidth, maxPercent: lp.maxWidthPercent, basis: availW, basisDefinite: wMode != .unspecified)
                : resolveMaxDim(lp.maxHeight, maxPercent: lp.maxHeightPercent, basis: availH, basisDefinite: hMode != .unspecified)
            let maxCross = isRow
                ? resolveMaxDim(lp.maxHeight, maxPercent: lp.maxHeightPercent, basis: availH, basisDefinite: hMode != .unspecified)
                : resolveMaxDim(lp.maxWidth, maxPercent: lp.maxWidthPercent, basis: availW, basisDefinite: wMode != .unspecified)
            let mainDim = isRow ? lp.width : lp.height
            let crossDim = isRow ? lp.height : lp.width
            let mainPercent = isRow ? lp.widthPercent : lp.heightPercent
            let crossPercent = isRow ? lp.heightPercent : lp.widthPercent

            if mainDim == NsIosLayoutConstants.matchParent || mainPercent >= 0 || lp.flexBasisPercent >= 0 || lp.flexGrow > 0 || lp.flexShrink > 0 {
                hasMainRelative = true
            }
            if crossDim == NsIosLayoutConstants.matchParent || crossPercent >= 0 {
                hasCrossRelative = true
            }

            var basisMain: CGFloat = -1
            if lp.flexBasisPercent >= 0 && mainLimit < inf {
                basisMain = max((mainLimit * lp.flexBasisPercent).rounded(), minMain)
            } else if lp.flexBasis >= 0 {
                basisMain = max(lp.flexBasis, minMain)
            } else if mainPercent >= 0 && mainLimit < inf {
                basisMain = max((mainLimit * mainPercent).rounded(), minMain)
            } else if mainDim >= 0 {
                basisMain = max(mainDim, minMain)
            } else if mainDim == NsIosLayoutConstants.matchParent && mainLimit < inf {
                basisMain = max(max(0, mainLimit - mMainStart - mMainEnd), minMain)
            }

            var crossExplicit: CGFloat = -1
            if crossPercent >= 0 && crossLimit < inf {
                crossExplicit = max((crossLimit * crossPercent).rounded(), minCross)
            } else if crossDim >= 0 {
                crossExplicit = max(crossDim, minCross)
            } else if crossDim == NsIosLayoutConstants.matchParent && crossLimit < inf {
                crossExplicit = max(max(0, crossLimit - mCrossStart - mCrossEnd), minCross)
            }

            if lp.aspectRatio > 0 && lp.aspectRatio.isFinite {
                if isRow {
                    if basisMain >= 0 && crossExplicit < 0 { crossExplicit = max((basisMain / lp.aspectRatio).rounded(), minCross) }
                    else if crossExplicit >= 0 && basisMain < 0 { basisMain = max((crossExplicit * lp.aspectRatio).rounded(), minMain) }
                } else {
                    if crossExplicit >= 0 && basisMain < 0 { basisMain = max((crossExplicit / lp.aspectRatio).rounded(), minMain) }
                    else if basisMain >= 0 && crossExplicit < 0 { crossExplicit = max((basisMain * lp.aspectRatio).rounded(), minCross) }
                }
            }

            if basisMain >= 0 && maxMain >= 0 { basisMain = min(basisMain, maxMain) }
            if crossExplicit >= 0 && maxCross >= 0 { crossExplicit = min(crossExplicit, maxCross) }

            let mainSpec: NsIosMeasureSpec
            if basisMain >= 0 {
                mainSpec = .exact(basisMain)
            } else if mainLimit < inf && flexWrap != NsIosLayoutConstants.flexWrapNoWrap {
                let lim = max(0, mainLimit - mMainStart - mMainEnd)
                mainSpec = .atMost(maxMain >= 0 ? min(lim, maxMain) : lim)
            } else if maxMain >= 0 {
                mainSpec = .atMost(maxMain)
            } else {
                mainSpec = .unspecified
            }

            let crossSpec: NsIosMeasureSpec
            if crossExplicit >= 0 {
                crossSpec = .exact(crossExplicit)
            } else if crossLimit < inf {
                let lim = max(0, crossLimit - mCrossStart - mCrossEnd)
                crossSpec = .atMost(maxCross >= 0 ? min(lim, maxCross) : lim)
            } else if maxCross >= 0 {
                crossSpec = .atMost(maxCross)
            } else {
                crossSpec = .unspecified
            }

            let measured = isRow
                ? NsIosMeasureHelper.measureView(child, widthSpec: mainSpec, heightSpec: crossSpec)
                : NsIosMeasureHelper.measureView(child, widthSpec: crossSpec, heightSpec: mainSpec)

            var mMain = basisMain >= 0 ? basisMain : max(isRow ? measured.width : measured.height, minMain)
            var mCross = crossExplicit >= 0 ? crossExplicit : max(isRow ? measured.height : measured.width, minCross)
            if maxMain >= 0 { mMain = min(mMain, maxMain) }
            if maxCross >= 0 { mCross = min(mCross, maxCross) }

            items.append(FlexItem(
                view: child, lp: lp, sourceIndex: i, baseMain: mMain, crossSize: mCross,
                mainMarginStart: mMainStart, mainMarginEnd: mMainEnd,
                crossMarginStart: mCrossStart, crossMarginEnd: mCrossEnd,
                minMain: minMain, minCross: minCross, maxMain: maxMain, maxCross: maxCross,
                crossAuto: crossExplicit < 0
            ))
        }

        if needsSort {
            items.sort { lhs, rhs in
                if lhs.lp.flexOrder != rhs.lp.flexOrder { return lhs.lp.flexOrder < rhs.lp.flexOrder }
                return lhs.sourceIndex < rhs.sourceIndex
            }
        }

        var lines: [FlexLine] = []
        let wrapEnabled = (flexWrap != NsIosLayoutConstants.flexWrapNoWrap) && mainLimit < inf
        var current = FlexLine()
        for it in items {
            let outerMain = it.baseMain + it.mainMarginStart + it.mainMarginEnd
            let gapBefore = current.items.isEmpty ? 0 : mainGap
            if !current.items.isEmpty && (it.lp.flexWrapBefore || (wrapEnabled && current.mainSum + gapBefore + outerMain > mainLimit)) {
                lines.append(current)
                current = FlexLine()
            }
            if !current.items.isEmpty { current.mainSum += mainGap }
            current.items.append(it)
            current.mainSum += outerMain
        }
        if !current.items.isEmpty { lines.append(current) }

        for line in lines {
            if mainDefinite && mainLimit < inf {
                let freeSpace = mainLimit - line.mainSum
                if freeSpace > 0 {
                    let totalGrow = line.items.reduce(CGFloat(0)) { $0 + $1.lp.flexGrow }
                    if totalGrow > 0 {
                        let lastIdx = line.items.lastIndex { $0.lp.flexGrow > 0 } ?? -1
                        var used: CGFloat = 0
                        for (idx, it) in line.items.enumerated() where it.lp.flexGrow > 0 {
                            let extra = idx == lastIdx
                                ? max(0, freeSpace - used)
                                : max(0, (freeSpace * (it.lp.flexGrow / totalGrow)).rounded())
                            let grown = max(it.baseMain + extra, it.minMain)
                            it.mainSize = it.maxMain >= 0 ? min(grown, it.maxMain) : grown
                            used += extra
                        }
                    }
                } else if freeSpace < 0 {
                    let overflow = -freeSpace
                    let totalWeight = line.items.reduce(CGFloat(0)) { $0 + $1.lp.flexShrink * max($1.baseMain, 1) }
                    if totalWeight > 0 {
                        let lastIdx = line.items.lastIndex { $0.lp.flexShrink > 0 } ?? -1
                        var shrunk: CGFloat = 0
                        for (idx, it) in line.items.enumerated() where it.lp.flexShrink > 0 {
                            let weight = it.lp.flexShrink * max(it.baseMain, 1)
                            let delta = idx == lastIdx
                                ? max(0, overflow - shrunk)
                                : max(0, (overflow * (weight / totalWeight)).rounded())
                            let next = max(it.baseMain - delta, it.minMain)
                            shrunk += max(0, it.baseMain - next)
                            it.mainSize = next
                        }
                    }
                }
            }

            var lineMain: CGFloat = line.items.count > 1 ? CGFloat(line.items.count - 1) * mainGap : 0
            var lineCross: CGFloat = 0
            var maxBaseline: CGFloat = 0
            for it in line.items {
                lineMain += it.mainSize + it.mainMarginStart + it.mainMarginEnd
                if it.mainSize != it.baseMain && it.crossAuto {
                    let mSpec = NsIosMeasureSpec.exact(it.mainSize)
                    let cSpec: NsIosMeasureSpec
                    if crossLimit < inf {
                        let lim = max(0, crossLimit - it.crossMarginStart - it.crossMarginEnd)
                        cSpec = .atMost(it.maxCross >= 0 ? min(lim, it.maxCross) : lim)
                    } else if it.maxCross >= 0 {
                        cSpec = .atMost(it.maxCross)
                    } else {
                        cSpec = .unspecified
                    }
                    let measured = isRow
                        ? NsIosMeasureHelper.measureView(it.view, widthSpec: mSpec, heightSpec: cSpec)
                        : NsIosMeasureHelper.measureView(it.view, widthSpec: cSpec, heightSpec: mSpec)
                    var nextCross = max(isRow ? measured.height : measured.width, it.minCross)
                    if it.maxCross >= 0 { nextCross = min(nextCross, it.maxCross) }
                    it.crossSize = nextCross
                }
                lineCross = max(lineCross, it.crossSize + it.crossMarginStart + it.crossMarginEnd)
                if isRow && effectiveCrossAlign(it.lp) == NsIosLayoutConstants.alignItemsBaseline {
                    if let lbl = it.view as? UILabel, let font = lbl.font {
                        maxBaseline = max(maxBaseline, it.crossMarginStart + font.ascender)
                    }
                }
            }
            line.mainSum = lineMain
            line.crossSize = lineCross
            line.maxBaseline = maxBaseline
        }

        if lines.count == 1 && crossDefinite && crossLimit < inf {
            lines[0].crossSize = crossLimit
        }

        for line in lines {
            for it in line.items {
                if it.crossAuto && effectiveCrossAlign(it.lp) == NsIosLayoutConstants.alignItemsStretch {
                    let stretched = max(max(0, line.crossSize - it.crossMarginStart - it.crossMarginEnd), it.minCross)
                    it.crossSize = it.maxCross >= 0 ? min(stretched, it.maxCross) : stretched
                }
                let finalW = isRow ? it.mainSize : it.crossSize
                let finalH = isRow ? it.crossSize : it.mainSize
                if it.lp.measuredSize.width != finalW || it.lp.measuredSize.height != finalH {
                    _ = NsIosMeasureHelper.measureView(it.view, widthSpec: .exact(finalW), heightSpec: .exact(finalH))
                }
            }
        }

        cachedLines = lines
        let maxLineMain = lines.reduce(CGFloat(0)) { max($0, $1.mainSum) }
        let sumLineCross = lines.reduce(CGFloat(0)) { $0 + $1.crossSize } + (lines.count > 1 ? CGFloat(lines.count - 1) * crossGap : 0)

        cachedAvailMain = isRow ? availW : availH
        cachedMainMode = isRow ? wMode : hMode
        cachedAvailCross = isRow ? availH : availW
        cachedCrossMode = isRow ? hMode : wMode
        cachedContentMain = maxLineMain
        cachedContentCross = sumLineCross
        cachedHasMainRelative = hasMainRelative
        cachedHasCrossRelative = hasCrossRelative
        cachedSolveValid = true

        return isRow ? (maxLineMain, sumLineCross) : (sumLineCross, maxLineMain)
    }

    open override func measureSelf(widthSpec: NsIosMeasureSpec, heightSpec: NsIosMeasureSpec) -> CGSize {
        let padH = paddingLeft + paddingRight
        let padV = paddingTop + paddingBottom
        let availW = max(0, widthSpec.size - padH)
        let availH = max(0, heightSpec.size - padV)

        cachedSolveValid = false
        let (cw, ch) = collectAndSolve(availW: availW, wMode: widthSpec.mode, availH: availH, hMode: heightSpec.mode)
        return CGSize(
            width: resolveMeasuredDim(cw + padH, spec: widthSpec),
            height: resolveMeasuredDim(ch + padV, spec: heightSpec)
        )
    }

    open override func layoutChildren(width: CGFloat, height: CGFloat) {
        let innerW = max(0, width - paddingLeft - paddingRight)
        let innerH = max(0, height - paddingTop - paddingBottom)
        guard !subviews.isEmpty else { return }

        let isRow = isRowDirection()
        let mainTotal = isRow ? innerW : innerH
        let crossTotal = isRow ? innerH : innerW

        let mainMatches = (cachedMainMode != .unspecified && cachedAvailMain == mainTotal) ||
            (!cachedHasMainRelative && cachedContentMain == mainTotal)
        let crossMatches = (cachedCrossMode == .exact && cachedAvailCross == crossTotal) ||
            (!cachedHasCrossRelative && cachedContentCross == crossTotal)
        if !cachedSolveValid || !mainMatches || !crossMatches {
            _ = collectAndSolve(availW: innerW, wMode: .exact, availH: innerH, hMode: .exact)
        }

        let lines = cachedLines
        let mainGap = isRow ? columnGap : rowGap
        let crossGap = isRow ? rowGap : columnGap

        if !lines.isEmpty {
            let mainReversed = isMainReversed()
            let wrapReversed = (flexWrap == NsIosLayoutConstants.flexWrapWrapReverse)
            let sumCross = lines.reduce(CGFloat(0)) { $0 + $1.crossSize } + (lines.count > 1 ? CGFloat(lines.count - 1) * crossGap : 0)
            let freeCross = max(0, crossTotal - sumCross)

            var crossCursor: CGFloat = 0
            var alignCrossGap: CGFloat = 0
            var stretchAdd: CGFloat = 0
            if lines.count > 1 && freeCross > 0 {
                switch alignContent {
                case NsIosLayoutConstants.alignContentStretch:
                    stretchAdd = freeCross / CGFloat(lines.count)
                case NsIosLayoutConstants.alignContentFlexEnd:
                    crossCursor = freeCross
                case NsIosLayoutConstants.alignContentCenter:
                    crossCursor = freeCross * 0.5
                case NsIosLayoutConstants.alignContentSpaceBetween:
                    alignCrossGap = freeCross / CGFloat(lines.count - 1)
                case NsIosLayoutConstants.alignContentSpaceAround:
                    alignCrossGap = freeCross / CGFloat(lines.count)
                    crossCursor = alignCrossGap * 0.5
                default:
                    break
                }
            }
            let effCrossGap = crossGap + alignCrossGap
            let ordered = wrapReversed ? Array(lines.reversed()) : lines

            for line in ordered {
                let lineCrossStart = crossCursor
                let lineCross = line.crossSize + stretchAdd
                let count = line.items.count
                let freeMain = max(0, mainTotal - line.mainSum)

                var mainStartOffset: CGFloat = 0
                var justifyGap: CGFloat = 0
                switch justifyContent {
                case NsIosLayoutConstants.justifyFlexEnd:
                    mainStartOffset = freeMain
                case NsIosLayoutConstants.justifyCenter:
                    mainStartOffset = freeMain * 0.5
                case NsIosLayoutConstants.justifySpaceBetween:
                    if count > 1 { justifyGap = freeMain / CGFloat(count - 1) }
                case NsIosLayoutConstants.justifySpaceAround:
                    if count > 0 { justifyGap = freeMain / CGFloat(count); mainStartOffset = justifyGap * 0.5 }
                case NsIosLayoutConstants.justifySpaceEvenly:
                    if count > 0 { justifyGap = freeMain / CGFloat(count + 1); mainStartOffset = justifyGap }
                default:
                    break
                }
                let effMainGap = mainGap + justifyGap
                var mainCursor = mainReversed ? (mainTotal - mainStartOffset) : mainStartOffset

                for it in line.items {
                    var itemCross = it.crossSize
                    if it.crossAuto && effectiveCrossAlign(it.lp) == NsIosLayoutConstants.alignItemsStretch {
                        let stretched = max(max(0, lineCross - it.crossMarginStart - it.crossMarginEnd), it.minCross)
                        itemCross = it.maxCross >= 0 ? min(stretched, it.maxCross) : stretched
                    }
                    let finalW = isRow ? it.mainSize : itemCross
                    let finalH = isRow ? itemCross : it.mainSize
                    let availCross = max(0, lineCross - it.crossMarginStart - it.crossMarginEnd)

                    let crossPos: CGFloat
                    switch effectiveCrossAlign(it.lp) {
                    case NsIosLayoutConstants.alignItemsFlexEnd:
                        crossPos = lineCrossStart + lineCross - it.crossMarginEnd - itemCross
                    case NsIosLayoutConstants.alignItemsCenter:
                        crossPos = lineCrossStart + it.crossMarginStart + (availCross - itemCross) * 0.5
                    case NsIosLayoutConstants.alignItemsBaseline:
                        if isRow, let lbl = it.view as? UILabel, let font = lbl.font, line.maxBaseline > 0 {
                            crossPos = lineCrossStart + (line.maxBaseline - font.ascender)
                        } else {
                            crossPos = lineCrossStart + it.crossMarginStart
                        }
                    default:
                        crossPos = lineCrossStart + it.crossMarginStart
                    }

                    let mainPos: CGFloat
                    if mainReversed {
                        mainCursor -= (it.mainMarginEnd + it.mainSize)
                        mainPos = mainCursor
                        mainCursor -= (it.mainMarginStart + effMainGap)
                    } else {
                        mainPos = mainCursor + it.mainMarginStart
                        mainCursor += (it.mainMarginStart + it.mainSize + it.mainMarginEnd + effMainGap)
                    }

                    let x = paddingLeft + (isRow ? mainPos : crossPos)
                    let y = paddingTop + (isRow ? crossPos : mainPos)
                    let frame = CGRect(x: x, y: y, width: finalW, height: finalH)
                    let sizeChanged = it.view.bounds.size != frame.size
                    it.view.frame = frame
                    it.lp.measuredSize = frame.size
                    if sizeChanged {
                        it.view.nsBorderState?.updateLayout(on: it.view)
                        if it.view is NsIosLegacyLayoutGroup || it.view is NsIosScrollView {
                            it.view.setNeedsLayout()
                        }
                    }
                }
                crossCursor += lineCross + effCrossGap
            }
        }

        for child in subviews where !child.nsIsCollapsed {
            let lp = child.nsLayoutParams
            if lp.positionAbsolute {
                layoutAbsoluteChild(child, lp: lp, innerW: innerW, innerH: innerH)
            }
        }
    }

    private func measureAbsoluteChild(_ child: UIView, lp: NsIosLayoutParams, availW: CGFloat, wMode: NsIosMeasureMode, availH: CGFloat, hMode: NsIosMeasureMode) {
        let hasL = !lp.insetLeft.isNaN
        let hasR = !lp.insetRight.isNaN
        let hasT = !lp.insetTop.isNaN
        let hasB = !lp.insetBottom.isNaN
        let rw = resolvePercentDim(lp.width, percent: lp.widthPercent, basis: availW, basisDefinite: wMode != .unspecified)
        let rh = resolvePercentDim(lp.height, percent: lp.heightPercent, basis: availH, basisDefinite: hMode != .unspecified)
        let cw: NsIosMeasureSpec
        if rw >= 0 { cw = .exact(max(rw, lp.minWidth)) }
        else if hasL && hasR && wMode != .unspecified { cw = .exact(max(0, availW - lp.insetLeft - lp.insetRight - lp.marginLeft - lp.marginRight)) }
        else if wMode != .unspecified { cw = .atMost(availW) }
        else { cw = .unspecified }

        let ch: NsIosMeasureSpec
        if rh >= 0 { ch = .exact(max(rh, lp.minHeight)) }
        else if hasT && hasB && hMode != .unspecified { ch = .exact(max(0, availH - lp.insetTop - lp.insetBottom - lp.marginTop - lp.marginBottom)) }
        else if hMode != .unspecified { ch = .atMost(availH) }
        else { ch = .unspecified }

        _ = NsIosMeasureHelper.measureView(child, widthSpec: cw, heightSpec: ch)
    }

    private func layoutAbsoluteChild(_ child: UIView, lp: NsIosLayoutParams, innerW: CGFloat, innerH: CGFloat) {
        let hasL = !lp.insetLeft.isNaN
        let hasR = !lp.insetRight.isNaN
        let hasT = !lp.insetTop.isNaN
        let hasB = !lp.insetBottom.isNaN
        let rw = resolvePercentDim(lp.width, percent: lp.widthPercent, basis: innerW, basisDefinite: true)
        let rh = resolvePercentDim(lp.height, percent: lp.heightPercent, basis: innerH, basisDefinite: true)
        let w: CGFloat
        if rw >= 0 { w = max(rw, lp.minWidth) }
        else if hasL && hasR { w = max(max(0, innerW - lp.insetLeft - lp.insetRight - lp.marginLeft - lp.marginRight), lp.minWidth) }
        else { w = max(lp.measuredSize.width, lp.minWidth) }

        let h: CGFloat
        if rh >= 0 { h = max(rh, lp.minHeight) }
        else if hasT && hasB { h = max(max(0, innerH - lp.insetTop - lp.insetBottom - lp.marginTop - lp.marginBottom), lp.minHeight) }
        else { h = max(lp.measuredSize.height, lp.minHeight) }

        let x: CGFloat
        if hasL { x = paddingLeft + lp.insetLeft + lp.marginLeft }
        else if hasR { x = paddingLeft + innerW - lp.insetRight - lp.marginRight - w }
        else { x = paddingLeft + lp.left + lp.marginLeft }

        let y: CGFloat
        if hasT { y = paddingTop + lp.insetTop + lp.marginTop }
        else if hasB { y = paddingTop + innerH - lp.insetBottom - lp.marginBottom - h }
        else { y = paddingTop + lp.top + lp.marginTop }

        let frame = CGRect(x: x, y: y, width: w, height: h)
        let sizeChanged = child.bounds.size != frame.size
        child.frame = frame
        lp.measuredSize = frame.size
        if sizeChanged {
            child.nsBorderState?.updateLayout(on: child)
            if child is NsIosLegacyLayoutGroup || child is NsIosScrollView {
                child.setNeedsLayout()
            }
        }
    }
}

// MARK: - 5. NsIosDockLayout

open class NsIosDockLayout: NsIosLegacyLayoutGroup {
    public private(set) var stretchLastChild: Bool = true

    public func setStretchLastChild(_ value: Bool) {
        if stretchLastChild != value {
            stretchLastChild = value
            invalidateLayout()
        }
    }

    private func lastVisibleIndex() -> Int? {
        for i in stride(from: subviews.count - 1, through: 0, by: -1) {
            if !subviews[i].nsIsCollapsed { return i }
        }
        return nil
    }

    open override func measureSelf(widthSpec: NsIosMeasureSpec, heightSpec: NsIosMeasureSpec) -> CGSize {
        let padH = paddingLeft + paddingRight
        let padV = paddingTop + paddingBottom
        var remW = max(0, widthSpec.size - padH)
        var remH = max(0, heightSpec.size - padV)
        var accumW: CGFloat = 0
        var accumH: CGFloat = 0
        var maxReqW: CGFloat = 0
        var maxReqH: CGFloat = 0
        let lastIdx = lastVisibleIndex()

        for (i, child) in subviews.enumerated() where !child.nsIsCollapsed {
            let lp = child.nsLayoutParams
            let mH = lp.marginLeft + lp.marginRight
            let mV = lp.marginTop + lp.marginBottom
            let isLastStretched = (i == lastIdx) && stretchLastChild
            let rw = resolvePercentDim(lp.width, percent: lp.widthPercent, basis: remW, basisDefinite: widthSpec.mode != .unspecified)
            let rh = resolvePercentDim(lp.height, percent: lp.heightPercent, basis: remH, basisDefinite: heightSpec.mode != .unspecified)

            let cwSpec: NsIosMeasureSpec
            let chSpec: NsIosMeasureSpec
            if isLastStretched {
                cwSpec = makeChildSpec(available: remW - mH, parentMode: widthSpec.mode, childDim: rw, minPt: lp.minWidth,
                                       stretch: lp.horizontalAlignment == NsIosLayoutConstants.alignStretch)
                chSpec = makeChildSpec(available: remH - mV, parentMode: heightSpec.mode, childDim: rh, minPt: lp.minHeight,
                                       stretch: lp.verticalAlignment == NsIosLayoutConstants.alignStretch)
            } else if lp.dock == NsIosLayoutConstants.dockLeft || lp.dock == NsIosLayoutConstants.dockRight {
                cwSpec = makeChildSpec(available: remW - mH, parentMode: widthSpec.mode == .unspecified ? .unspecified : .atMost,
                                       childDim: rw, minPt: lp.minWidth, stretch: false)
                chSpec = makeChildSpec(available: remH - mV, parentMode: heightSpec.mode, childDim: rh, minPt: lp.minHeight,
                                       stretch: lp.verticalAlignment == NsIosLayoutConstants.alignStretch)
            } else {
                cwSpec = makeChildSpec(available: remW - mH, parentMode: widthSpec.mode, childDim: rw, minPt: lp.minWidth,
                                       stretch: lp.horizontalAlignment == NsIosLayoutConstants.alignStretch)
                chSpec = makeChildSpec(available: remH - mV, parentMode: heightSpec.mode == .unspecified ? .unspecified : .atMost,
                                       childDim: rh, minPt: lp.minHeight, stretch: false)
            }

            let s = NsIosMeasureHelper.measureView(child, widthSpec: cwSpec, heightSpec: chSpec)
            let cw = max(s.width, lp.minWidth) + mH
            let ch = max(s.height, lp.minHeight) + mV
            if isLastStretched {
                maxReqW = max(maxReqW, accumW + cw)
                maxReqH = max(maxReqH, accumH + ch)
            } else if lp.dock == NsIosLayoutConstants.dockLeft || lp.dock == NsIosLayoutConstants.dockRight {
                accumW += cw
                maxReqW = max(maxReqW, accumW)
                maxReqH = max(maxReqH, accumH + ch)
                remW = max(0, remW - cw)
            } else {
                accumH += ch
                maxReqW = max(maxReqW, accumW + cw)
                maxReqH = max(maxReqH, accumH)
                remH = max(0, remH - ch)
            }
        }

        return CGSize(
            width: resolveMeasuredDim(maxReqW + padH, spec: widthSpec),
            height: resolveMeasuredDim(maxReqH + padV, spec: heightSpec)
        )
    }

    open override func layoutChildren(width: CGFloat, height: CGFloat) {
        var left = paddingLeft
        var top = paddingTop
        var right = max(left, width - paddingRight)
        var bottom = max(top, height - paddingBottom)
        let lastIdx = lastVisibleIndex()

        for (i, child) in subviews.enumerated() where !child.nsIsCollapsed {
            let lp = child.nsLayoutParams
            let remW = max(0, right - left)
            let remH = max(0, bottom - top)
            if i == lastIdx && stretchLastChild {
                layoutChildInSlot(child, slotLeft: left, slotTop: top, slotWidth: remW, slotHeight: remH, lp: lp)
                break
            }
            let rChildW = lp.widthPercent >= 0 ? max((remW * lp.widthPercent).rounded(), lp.minWidth) : max(lp.measuredSize.width, lp.minWidth)
            let rChildH = lp.heightPercent >= 0 ? max((remH * lp.heightPercent).rounded(), lp.minHeight) : max(lp.measuredSize.height, lp.minHeight)
            let childTotalW = rChildW + lp.marginLeft + lp.marginRight
            let childTotalH = rChildH + lp.marginTop + lp.marginBottom

            switch lp.dock {
            case NsIosLayoutConstants.dockLeft:
                let slotW = min(childTotalW, remW)
                layoutChildInSlot(child, slotLeft: left, slotTop: top, slotWidth: slotW, slotHeight: remH, lp: lp,
                                  hAlign: NsIosLayoutConstants.alignStart, vAlign: lp.verticalAlignment, percentBasisW: remW, percentBasisH: remH)
                left += slotW
            case NsIosLayoutConstants.dockRight:
                let slotW = min(childTotalW, remW)
                layoutChildInSlot(child, slotLeft: right - slotW, slotTop: top, slotWidth: slotW, slotHeight: remH, lp: lp,
                                  hAlign: NsIosLayoutConstants.alignEnd, vAlign: lp.verticalAlignment, percentBasisW: remW, percentBasisH: remH)
                right -= slotW
            case NsIosLayoutConstants.dockTop:
                let slotH = min(childTotalH, remH)
                layoutChildInSlot(child, slotLeft: left, slotTop: top, slotWidth: remW, slotHeight: slotH, lp: lp,
                                  hAlign: lp.horizontalAlignment, vAlign: NsIosLayoutConstants.alignStart, percentBasisW: remW, percentBasisH: remH)
                top += slotH
            default:
                let slotH = min(childTotalH, remH)
                layoutChildInSlot(child, slotLeft: left, slotTop: bottom - slotH, slotWidth: remW, slotHeight: slotH, lp: lp,
                                  hAlign: lp.horizontalAlignment, vAlign: NsIosLayoutConstants.alignEnd, percentBasisW: remW, percentBasisH: remH)
                bottom -= slotH
            }
        }
    }
}

// MARK: - 6. NsIosWrapLayout

open class NsIosWrapLayout: NsIosLegacyLayoutGroup {
    public private(set) var orientation: Int32 = NsIosLayoutConstants.orientationHorizontal
    public private(set) var itemWidth: CGFloat = 0
    public private(set) var itemHeight: CGFloat = 0

    public func setOrientation(_ value: Int32) {
        let norm = value == NsIosLayoutConstants.orientationVertical
            ? NsIosLayoutConstants.orientationVertical
            : NsIosLayoutConstants.orientationHorizontal
        if orientation != norm { orientation = norm; invalidateLayout() }
    }

    public func setItemWidth(_ value: CGFloat) {
        let v = max(0, value)
        if itemWidth != v { itemWidth = v; invalidateLayout() }
    }

    public func setItemHeight(_ value: CGFloat) {
        let v = max(0, value)
        if itemHeight != v { itemHeight = v; invalidateLayout() }
    }

    open override func measureSelf(widthSpec: NsIosMeasureSpec, heightSpec: NsIosMeasureSpec) -> CGSize {
        let padH = paddingLeft + paddingRight
        let padV = paddingTop + paddingBottom
        let inf = CGFloat.greatestFiniteMagnitude
        let availW = widthSpec.mode == .unspecified ? inf : max(0, widthSpec.size - padH)
        let availH = heightSpec.mode == .unspecified ? inf : max(0, heightSpec.size - padV)
        let isHoriz = orientation == NsIosLayoutConstants.orientationHorizontal

        var lineMain: CGFloat = 0
        var lineCross: CGFloat = 0
        var totalMain: CGFloat = 0
        var totalCross: CGFloat = 0

        for child in subviews where !child.nsIsCollapsed {
            let lp = child.nsLayoutParams
            let mH = lp.marginLeft + lp.marginRight
            let mV = lp.marginTop + lp.marginBottom
            let rw = resolvePercentDim(lp.width, percent: lp.widthPercent, basis: availW, basisDefinite: widthSpec.mode != .unspecified)
            let rh = resolvePercentDim(lp.height, percent: lp.heightPercent, basis: availH, basisDefinite: heightSpec.mode != .unspecified)

            let cwSpec: NsIosMeasureSpec
            if itemWidth > 0 { cwSpec = .exact(max(0, itemWidth - mH)) }
            else if rw >= 0 { cwSpec = .exact(max(rw, lp.minWidth)) }
            else if widthSpec.mode == .unspecified { cwSpec = .unspecified }
            else { cwSpec = .atMost(max(0, availW - mH)) }

            let chSpec: NsIosMeasureSpec
            if itemHeight > 0 { chSpec = .exact(max(0, itemHeight - mV)) }
            else if rh >= 0 { chSpec = .exact(max(rh, lp.minHeight)) }
            else if heightSpec.mode == .unspecified { chSpec = .unspecified }
            else { chSpec = .atMost(max(0, availH - mV)) }

            let s = NsIosMeasureHelper.measureView(child, widthSpec: cwSpec, heightSpec: chSpec)
            let slotW = itemWidth > 0 ? itemWidth : max(s.width, lp.minWidth) + mH
            let slotH = itemHeight > 0 ? itemHeight : max(s.height, lp.minHeight) + mV

            if isHoriz {
                if lineMain > 0 && lineMain + slotW > availW {
                    totalMain = max(totalMain, lineMain)
                    totalCross += lineCross
                    lineMain = slotW; lineCross = slotH
                } else {
                    lineMain += slotW; lineCross = max(lineCross, slotH)
                }
            } else {
                if lineMain > 0 && lineMain + slotH > availH {
                    totalMain = max(totalMain, lineMain)
                    totalCross += lineCross
                    lineMain = slotH; lineCross = slotW
                } else {
                    lineMain += slotH; lineCross = max(lineCross, slotW)
                }
            }
        }

        totalMain = max(totalMain, lineMain)
        totalCross += lineCross
        let desiredW = (isHoriz ? totalMain : totalCross) + padH
        let desiredH = (isHoriz ? totalCross : totalMain) + padV
        return CGSize(
            width: resolveMeasuredDim(desiredW, spec: widthSpec),
            height: resolveMeasuredDim(desiredH, spec: heightSpec)
        )
    }

    open override func layoutChildren(width: CGFloat, height: CGFloat) {
        let innerW = max(0, width - paddingLeft - paddingRight)
        let innerH = max(0, height - paddingTop - paddingBottom)
        let isHoriz = orientation == NsIosLayoutConstants.orientationHorizontal
        var x = paddingLeft
        var y = paddingTop
        var lineCross: CGFloat = 0

        for child in subviews where !child.nsIsCollapsed {
            let lp = child.nsLayoutParams
            let slotW: CGFloat = itemWidth > 0 ? itemWidth : (lp.widthPercent >= 0
                ? max((innerW * lp.widthPercent).rounded(), lp.minWidth) + lp.marginLeft + lp.marginRight
                : max(lp.measuredSize.width, lp.minWidth) + lp.marginLeft + lp.marginRight)
            let slotH: CGFloat = itemHeight > 0 ? itemHeight : (lp.heightPercent >= 0
                ? max((innerH * lp.heightPercent).rounded(), lp.minHeight) + lp.marginTop + lp.marginBottom
                : max(lp.measuredSize.height, lp.minHeight) + lp.marginTop + lp.marginBottom)

            if isHoriz {
                if x > paddingLeft && (x - paddingLeft) + slotW > innerW {
                    x = paddingLeft; y += lineCross; lineCross = 0
                }
                layoutChildInSlot(child, slotLeft: x, slotTop: y, slotWidth: slotW, slotHeight: slotH, lp: lp,
                                  hAlign: itemWidth > 0 ? lp.horizontalAlignment : NsIosLayoutConstants.alignStart,
                                  vAlign: itemHeight > 0 ? lp.verticalAlignment : NsIosLayoutConstants.alignStart,
                                  percentBasisW: innerW, percentBasisH: innerH)
                x += slotW
                lineCross = max(lineCross, slotH)
            } else {
                if y > paddingTop && (y - paddingTop) + slotH > innerH {
                    y = paddingTop; x += lineCross; lineCross = 0
                }
                layoutChildInSlot(child, slotLeft: x, slotTop: y, slotWidth: slotW, slotHeight: slotH, lp: lp,
                                  hAlign: itemWidth > 0 ? lp.horizontalAlignment : NsIosLayoutConstants.alignStart,
                                  vAlign: itemHeight > 0 ? lp.verticalAlignment : NsIosLayoutConstants.alignStart,
                                  percentBasisW: innerW, percentBasisH: innerH)
                y += slotH
                lineCross = max(lineCross, slotW)
            }
        }
    }
}

// MARK: - 7. NsIosAbsoluteLayout

open class NsIosAbsoluteLayout: NsIosLegacyLayoutGroup {
    open override func measureSelf(widthSpec: NsIosMeasureSpec, heightSpec: NsIosMeasureSpec) -> CGSize {
        let padH = paddingLeft + paddingRight
        let padV = paddingTop + paddingBottom
        let availW = max(0, widthSpec.size - padH)
        let availH = max(0, heightSpec.size - padV)

        var maxRight: CGFloat = 0
        var maxBottom: CGFloat = 0

        for child in subviews where !child.nsIsCollapsed {
            let lp = child.nsLayoutParams
            let rw = resolvePercentDim(lp.width, percent: lp.widthPercent, basis: availW, basisDefinite: widthSpec.mode != .unspecified)
            let rh = resolvePercentDim(lp.height, percent: lp.heightPercent, basis: availH, basisDefinite: heightSpec.mode != .unspecified)
            let cw = rw >= 0 ? NsIosMeasureSpec.exact(max(rw, lp.minWidth)) : .unspecified
            let ch = rh >= 0 ? NsIosMeasureSpec.exact(max(rh, lp.minHeight)) : .unspecified
            let s = NsIosMeasureHelper.measureView(child, widthSpec: cw, heightSpec: ch)
            maxRight = max(maxRight, lp.left + lp.marginLeft + max(s.width, lp.minWidth) + lp.marginRight)
            maxBottom = max(maxBottom, lp.top + lp.marginTop + max(s.height, lp.minHeight) + lp.marginBottom)
        }

        return CGSize(
            width: resolveMeasuredDim(maxRight + padH, spec: widthSpec),
            height: resolveMeasuredDim(maxBottom + padV, spec: heightSpec)
        )
    }

    open override func layoutChildren(width: CGFloat, height: CGFloat) {
        let innerW = max(0, width - paddingLeft - paddingRight)
        let innerH = max(0, height - paddingTop - paddingBottom)
        for child in subviews where !child.nsIsCollapsed {
            let lp = child.nsLayoutParams
            let rw = resolvePercentDim(lp.width, percent: lp.widthPercent, basis: innerW, basisDefinite: true)
            let rh = resolvePercentDim(lp.height, percent: lp.heightPercent, basis: innerH, basisDefinite: true)
            let cw = rw >= 0 ? max(rw, lp.minWidth) : max(lp.measuredSize.width, lp.minWidth)
            let ch = rh >= 0 ? max(rh, lp.minHeight) : max(lp.measuredSize.height, lp.minHeight)
            let frame = CGRect(x: paddingLeft + lp.left + lp.marginLeft, y: paddingTop + lp.top + lp.marginTop, width: cw, height: ch)
            let sizeChanged = child.bounds.size != frame.size
            child.frame = frame
            lp.measuredSize = frame.size
            if sizeChanged {
                child.nsBorderState?.updateLayout(on: child)
                if child is NsIosLegacyLayoutGroup || child is NsIosScrollView {
                    child.setNeedsLayout()
                }
            }
        }
    }
}

// MARK: - ScrollView & TabView Wrappers

open class NsIosScrollView: UIScrollView {
    public var orientation: Int32 = NsIosLayoutConstants.orientationVertical {
        didSet {
            if oldValue != orientation {
                setNeedsLayout()
            }
        }
    }

    public func measureSelf(widthSpec: NsIosMeasureSpec, heightSpec: NsIosMeasureSpec) -> CGSize {
        let isHoriz = orientation == NsIosLayoutConstants.orientationHorizontal
        var w = widthSpec.size
        var h = heightSpec.size
        if let content = subviews.first {
            let lp = content.nsLayoutParams
            let cwSpec: NsIosMeasureSpec = isHoriz
                ? (lp.width >= 0 ? .exact(lp.width) : .unspecified)
                : (widthSpec.mode == .unspecified ? .unspecified : .exact(max(0, widthSpec.size - lp.marginLeft - lp.marginRight)))
            let chSpec: NsIosMeasureSpec = isHoriz
                ? (heightSpec.mode == .unspecified ? .unspecified : .exact(max(0, heightSpec.size - lp.marginTop - lp.marginBottom)))
                : (lp.height >= 0 ? .exact(lp.height) : .unspecified)
            let measured = NsIosMeasureHelper.measureView(content, widthSpec: cwSpec, heightSpec: chSpec)
            if widthSpec.mode != .exact { w = widthSpec.mode == .atMost ? min(measured.width, widthSpec.size) : measured.width }
            if heightSpec.mode != .exact { h = heightSpec.mode == .atMost ? min(measured.height, heightSpec.size) : measured.height }
        }
        return CGSize(width: max(0, w), height: max(0, h))
    }

    open override func layoutSubviews() {
        super.layoutSubviews()
        nsBorderState?.updateLayout(on: self)
        guard let content = subviews.first(where: { $0 is NsIosLegacyLayoutGroup || $0.nsExistingLayoutParams != nil || !($0 is UIImageView) }) else {
            return
        }
        let isHoriz = orientation == NsIosLayoutConstants.orientationHorizontal
        let lp = content.nsLayoutParams
        let availW = max(0, bounds.width - lp.marginLeft - lp.marginRight)
        let availH = max(0, bounds.height - lp.marginTop - lp.marginBottom)

        let cwSpec: NsIosMeasureSpec = isHoriz
            ? (lp.width >= 0 ? .exact(lp.width) : .unspecified)
            : .exact(lp.width >= 0 ? lp.width : availW)
        let chSpec: NsIosMeasureSpec = isHoriz
            ? .exact(lp.height >= 0 ? lp.height : availH)
            : (lp.height >= 0 ? .exact(lp.height) : .unspecified)
        let measured = NsIosMeasureHelper.measureView(content, widthSpec: cwSpec, heightSpec: chSpec)
        let targetW = isHoriz ? max(measured.width, lp.minWidth) : max(availW, measured.width)
        let targetH = isHoriz ? max(availH, measured.height) : max(measured.height, lp.minHeight)
        let nextFrame = CGRect(x: lp.marginLeft, y: lp.marginTop, width: targetW, height: targetH)
        let sizeChanged = content.bounds.size != nextFrame.size
        content.frame = nextFrame
        lp.measuredSize = nextFrame.size
        contentSize = CGSize(
            width: targetW + lp.marginLeft + lp.marginRight,
            height: targetH + lp.marginTop + lp.marginBottom
        )
        if sizeChanged {
            content.nsBorderState?.updateLayout(on: content)
            if content is NsIosLegacyLayoutGroup {
                content.setNeedsLayout()
            }
        }
    }
}

open class NsIosTabViewContainer: NsIosContentView {
    private var pendingContent: UIView?
    private var hasPendingContent = false

    public func setTabContent(_ child: UIView?) {
        guard let child = child else {
            pendingContent = nil
            hasPendingContent = false
            setContent(nil)
            return
        }
        if subviews.count == 1 && subviews[0] === child && !hasPendingContent {
            return
        }
        pendingContent = child
        hasPendingContent = true
        invalidateLayout()
    }

    open override func measureSelf(widthSpec: NsIosMeasureSpec, heightSpec: NsIosMeasureSpec) -> CGSize {
        if hasPendingContent {
            hasPendingContent = false
            let next = pendingContent
            pendingContent = nil
            setContent(next)
        }
        return super.measureSelf(widthSpec: widthSpec, heightSpec: heightSpec)
    }
}
#endif
