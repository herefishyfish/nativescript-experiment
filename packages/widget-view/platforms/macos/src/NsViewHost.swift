#if canImport(AppKit)
import AppKit

/// Transform property IDs matching `ns_transform_prop_t` in `ns_kernel.h`.
public enum NsTransformProp {
    public static let translateX: UInt16 = 1
    public static let translateY: UInt16 = 2
    public static let scaleX: UInt16 = 3
    public static let scaleY: UInt16 = 4
    public static let rotate: UInt16 = 5
    public static let rotateX: UInt16 = 6
    public static let rotateY: UInt16 = 7
    public static let originX: UInt16 = 8
    public static let originY: UInt16 = 9
    public static let reset: UInt16 = 10
}

/// Thin AppKit host shell for `@ns-next/widget-view` (opcode 0xA0) on macOS.
public final class NsViewHost: NSView {
    public static let widgetOpcode: UInt8 = 0xA0
    public static let propCornerRadius: UInt16 = 1
    public static let propBorderWidth: UInt16 = 2
    public static let propBorderColor: UInt16 = 3

    public static let opSetBgColor: UInt8 = 0x60
    public static let opSetOpacity: UInt8 = 0x61
    public static let opSetVisibility: UInt8 = 0x62
    public static let opSetClip: UInt8 = 0x63
    public static let opSetTransform: UInt8 = 0x67

    private var tx: CGFloat = 0
    private var ty: CGFloat = 0
    private var sx: CGFloat = 1
    private var sy: CGFloat = 1
    private var rz: CGFloat = 0
    private var rx: CGFloat = 0
    private var ry: CGFloat = 0
    private var ox: CGFloat = 0.5
    private var oy: CGFloat = 0.5

    /// Use top-left coordinate origin to match the cross-platform layout engine.
    public override var isFlipped: Bool { true }

    public override init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        self.wantsLayer = true
    }

    @available(*, unavailable)
    public required init?(coder: NSCoder) {
        fatalError("init(coder:) is not supported for NsViewHost")
    }

    /// Converts packed 0xRRGGBBAA u32 into an NSColor.
    public static func color(fromRgba rgba: UInt32) -> NSColor {
        let r = CGFloat((rgba >> 24) & 0xFF) / 255.0
        let g = CGFloat((rgba >> 16) & 0xFF) / 255.0
        let b = CGFloat((rgba >> 8) & 0xFF) / 255.0
        let a = CGFloat(rgba & 0xFF) / 255.0
        return NSColor(srgbRed: r, green: g, blue: b, alpha: a)
    }

    /// Applies a layout rect computed by the C micro-kernel layout vtable.
    public func applyFrame(x: CGFloat, y: CGFloat, width: CGFloat, height: CGFloat) {
        self.frame = NSRect(x: x, y: y, width: max(0, width), height: max(0, height))
    }

    public func setBackgroundColor(rgba: UInt32) {
        self.wantsLayer = true
        self.layer?.backgroundColor = Self.color(fromRgba: rgba).cgColor
    }

    public func setCornerRadius(_ radius: CGFloat) {
        self.wantsLayer = true
        self.layer?.cornerRadius = max(0, radius)
    }

    public func setBorderWidth(_ width: CGFloat) {
        self.wantsLayer = true
        self.layer?.borderWidth = max(0, width)
    }

    public func setBorderColor(rgba: UInt32) {
        self.wantsLayer = true
        self.layer?.borderColor = Self.color(fromRgba: rgba).cgColor
    }

    /// Applies a decomposed transform property (`ns_transform_prop_t`) onto the backing `CALayer`.
    public func applyTransform(propId: UInt16, value: Float) {
        guard propId == NsTransformProp.reset || value.isFinite else { return }
        switch propId {
        case NsTransformProp.translateX: tx = CGFloat(value)
        case NsTransformProp.translateY: ty = CGFloat(value)
        case NsTransformProp.scaleX: sx = CGFloat(value)
        case NsTransformProp.scaleY: sy = CGFloat(value)
        case NsTransformProp.rotate: rz = CGFloat(value)
        case NsTransformProp.rotateX: rx = CGFloat(value)
        case NsTransformProp.rotateY: ry = CGFloat(value)
        case NsTransformProp.originX: ox = CGFloat(value)
        case NsTransformProp.originY: oy = CGFloat(value)
        case NsTransformProp.reset:
            tx = 0
            ty = 0
            sx = 1
            sy = 1
            rz = 0
            rx = 0
            ry = 0
            ox = 0.5
            oy = 0.5
        default:
            return
        }
        rebuildTransform()
    }

    private func rebuildTransform() {
        self.wantsLayer = true
        guard let layer = self.layer else { return }
        var t = CATransform3DIdentity
        if rx != 0 || ry != 0 {
            t.m34 = -1.0 / 1000.0
        }
        t = CATransform3DTranslate(t, tx, ty, 0)
        if rz != 0 {
            t = CATransform3DRotate(t, rz * .pi / 180.0, 0, 0, 1)
        }
        if rx != 0 {
            t = CATransform3DRotate(t, rx * .pi / 180.0, 1, 0, 0)
        }
        if ry != 0 {
            t = CATransform3DRotate(t, ry * .pi / 180.0, 0, 1, 0)
        }
        t = CATransform3DScale(t, sx, sy, 1)

        let newAnchor = CGPoint(x: ox, y: oy)
        let oldAnchor = layer.anchorPoint
        if oldAnchor != newAnchor {
            let bounds = layer.bounds
            let dx = (newAnchor.x - oldAnchor.x) * bounds.width
            let dy = (newAnchor.y - oldAnchor.y) * bounds.height
            layer.anchorPoint = newAnchor
            layer.position = CGPoint(x: layer.position.x + dx, y: layer.position.y + dy)
        }
        layer.transform = t
    }

    /// Dispatches a host opcode (`0x60..0x63`, `0x67`) from the C micro-kernel.
    public func dispatchHostOp(opcode: UInt8, propId: UInt16, arg0: UInt32, arg1: UInt32 = 0) {
        _ = arg1
        switch opcode {
        case Self.opSetBgColor:
            setBackgroundColor(rgba: arg0)
        case Self.opSetOpacity:
            self.alphaValue = CGFloat(Float(bitPattern: arg0))
        case Self.opSetVisibility:
            self.isHidden = (arg0 != 0)
        case Self.opSetClip:
            self.wantsLayer = true
            self.layer?.masksToBounds = (arg0 != 0)
        case Self.opSetTransform:
            applyTransform(propId: propId, value: Float(bitPattern: arg0))
        default:
            break
        }
    }

    /// Dispatches a binary widget property command from the C micro-kernel.
    public func dispatchWidgetProp(propId: UInt16, arg0: UInt32, arg1: UInt32 = 0) {
        _ = arg1
        switch propId {
        case Self.propCornerRadius:
            setCornerRadius(CGFloat(Float(bitPattern: arg0)))
        case Self.propBorderWidth:
            setBorderWidth(CGFloat(Float(bitPattern: arg0)))
        case Self.propBorderColor:
            setBorderColor(rgba: arg0)
        default:
            break
        }
    }
}
#endif
