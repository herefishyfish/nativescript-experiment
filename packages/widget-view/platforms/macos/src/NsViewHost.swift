#if canImport(AppKit)
import AppKit

/// Thin AppKit host shell for `@ns-next/widget-view` (opcode 0xA0) on macOS.
public final class NsViewHost: NSView {
    public static let widgetOpcode: UInt8 = 0xA0
    public static let propCornerRadius: UInt16 = 1
    public static let propBorderWidth: UInt16 = 2
    public static let propBorderColor: UInt16 = 3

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
