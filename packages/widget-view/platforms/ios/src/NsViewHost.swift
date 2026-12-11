#if canImport(UIKit)
import UIKit

/// Thin UIKit host shell for `@ns-next/widget-view` (opcode 0xA0).
public final class NsViewHost: UIView {
    public static let widgetOpcode: UInt8 = 0xA0
    public static let propCornerRadius: UInt16 = 1
    public static let propBorderWidth: UInt16 = 2
    public static let propBorderColor: UInt16 = 3

    public override init(frame: CGRect) {
        super.init(frame: frame)
        self.clipsToBounds = false
    }

    @available(*, unavailable)
    public required init?(coder: NSCoder) {
        fatalError("init(coder:) is not supported for NsViewHost")
    }

    /// Converts packed 0xRRGGBBAA u32 into a UIColor.
    public static func color(fromRgba rgba: UInt32) -> UIColor {
        let r = CGFloat((rgba >> 24) & 0xFF) / 255.0
        let g = CGFloat((rgba >> 16) & 0xFF) / 255.0
        let b = CGFloat((rgba >> 8) & 0xFF) / 255.0
        let a = CGFloat(rgba & 0xFF) / 255.0
        return UIColor(red: r, green: g, blue: b, alpha: a)
    }

    /// Applies a layout rect computed by the C micro-kernel layout vtable.
    public func applyFrame(x: CGFloat, y: CGFloat, width: CGFloat, height: CGFloat) {
        self.frame = CGRect(x: x, y: y, width: max(0, width), height: max(0, height))
    }

    public func setBackgroundColor(rgba: UInt32) {
        self.backgroundColor = Self.color(fromRgba: rgba)
    }

    public func setCornerRadius(_ radius: CGFloat) {
        self.layer.cornerRadius = max(0, radius)
    }

    public func setBorderWidth(_ width: CGFloat) {
        self.layer.borderWidth = max(0, width)
    }

    public func setBorderColor(rgba: UInt32) {
        self.layer.borderColor = Self.color(fromRgba: rgba).cgColor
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
