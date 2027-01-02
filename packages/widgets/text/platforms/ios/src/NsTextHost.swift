#if canImport(UIKit)
import UIKit

/// Thin UIKit UILabel host shell for `@ns-next/widget-text` (opcode 0xA1).
public final class NsTextHost: UILabel {
    public static let widgetOpcode: UInt8 = 0xA1
    public static let propText: UInt16 = 1
    public static let propFontSize: UInt16 = 2
    public static let propColor: UInt16 = 3
    public static let propTextAlign: UInt16 = 4
    public static let propMaxLines: UInt16 = 5

    public override init(frame: CGRect) {
        super.init(frame: frame)
        self.numberOfLines = 0
        self.textAlignment = .left
    }

    @available(*, unavailable)
    public required init?(coder: NSCoder) {
        fatalError("init(coder:) is not supported for NsTextHost")
    }

    public static func color(fromRgba rgba: UInt32) -> UIColor {
        let r = CGFloat((rgba >> 24) & 0xFF) / 255.0
        let g = CGFloat((rgba >> 16) & 0xFF) / 255.0
        let b = CGFloat((rgba >> 8) & 0xFF) / 255.0
        let a = CGFloat(rgba & 0xFF) / 255.0
        return UIColor(red: r, green: g, blue: b, alpha: a)
    }

    public func applyFrame(x: CGFloat, y: CGFloat, width: CGFloat, height: CGFloat) {
        self.frame = CGRect(x: x, y: y, width: max(0, width), height: max(0, height))
    }

    /// Intrinsic measurement helper for MasonKit / swappable layout callbacks.
    public func measureIntrinsic(maxWidth: CGFloat, maxHeight: CGFloat) -> CGSize {
        let constrainedWidth = maxWidth.isFinite && maxWidth >= 0 ? maxWidth : CGFloat.greatestFiniteMagnitude
        let constrainedHeight = maxHeight.isFinite && maxHeight >= 0 ? maxHeight : CGFloat.greatestFiniteMagnitude
        let measured = self.sizeThatFits(CGSize(width: constrainedWidth, height: constrainedHeight))
        return CGSize(width: ceil(measured.width), height: ceil(measured.height))
    }

    public func setTextContent(_ value: String) {
        self.text = value
    }

    public func setFontSize(_ size: CGFloat) {
        let clamped = max(1, size)
        self.font = self.font?.withSize(clamped) ?? UIFont.systemFont(ofSize: clamped)
    }

    public func setTextColor(rgba: UInt32) {
        self.textColor = Self.color(fromRgba: rgba)
    }

    public func setTextAlign(_ align: Int32) {
        switch align {
        case 1:
            self.textAlignment = .center
        case 2:
            self.textAlignment = .right
        default:
            self.textAlignment = .left
        }
    }

    public func setMaxLines(_ lines: Int32) {
        self.numberOfLines = lines <= 0 ? 0 : Int(lines)
    }

    public func dispatchWidgetProp(propId: UInt16, arg0: UInt32, arg1: UInt32 = 0) {
        _ = arg1
        switch propId {
        case Self.propFontSize:
            setFontSize(CGFloat(Float(bitPattern: arg0)))
        case Self.propColor:
            setTextColor(rgba: arg0)
        case Self.propTextAlign:
            setTextAlign(Int32(bitPattern: arg0))
        case Self.propMaxLines:
            setMaxLines(Int32(bitPattern: arg0))
        default:
            break
        }
    }

    public func dispatchWidgetStringProp(propId: UInt16, value: String) {
        if propId == Self.propText {
            setTextContent(value)
        }
    }
}
#endif
