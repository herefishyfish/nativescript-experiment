#if canImport(UIKit)
import UIKit

/// Thin UIKit UIImageView host shell for `@ns-next/widget-image` (opcode 0xA2).
public final class NsImageHost: UIImageView {
    public static let widgetOpcode: UInt8 = 0xA2
    public static let propSrc: UInt16 = 1
    public static let propStretch: UInt16 = 2
    public static let propTintColor: UInt16 = 3

    public private(set) var currentSrc: String = ""
    private var hasTint: Bool = false

    public override init(frame: CGRect) {
        super.init(frame: frame)
        self.contentMode = .scaleAspectFit
        self.clipsToBounds = true
    }

    @available(*, unavailable)
    public required init?(coder: NSCoder) {
        fatalError("init(coder:) is not supported for NsImageHost")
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

    public func setImageSrc(_ src: String) {
        self.currentSrc = src
        if src.isEmpty {
            self.image = nil
            return
        }
        let loaded: UIImage?
        if src.hasPrefix("res://") {
            let name = String(src.dropFirst("res://".count))
            loaded = UIImage(named: name)
        } else {
            loaded = UIImage(contentsOfFile: src) ?? UIImage(named: src)
        }
        self.image = hasTint ? loaded?.withRenderingMode(.alwaysTemplate) : loaded
    }

    public func setStretchMode(_ stretch: Int32) {
        switch stretch {
        case 0:
            self.contentMode = .center
        case 2:
            self.contentMode = .scaleAspectFill
        case 3:
            self.contentMode = .scaleToFill
        default:
            self.contentMode = .scaleAspectFit
        }
    }

    public func setTintColor(rgba: UInt32) {
        if rgba == 0 {
            self.hasTint = false
            self.tintColor = nil
            self.image = self.image?.withRenderingMode(.alwaysOriginal)
        } else {
            self.hasTint = true
            self.tintColor = Self.color(fromRgba: rgba)
            self.image = self.image?.withRenderingMode(.alwaysTemplate)
        }
    }

    public func dispatchWidgetProp(propId: UInt16, arg0: UInt32, arg1: UInt32 = 0) {
        _ = arg1
        switch propId {
        case Self.propStretch:
            setStretchMode(Int32(bitPattern: arg0))
        case Self.propTintColor:
            setTintColor(rgba: arg0)
        default:
            break
        }
    }

    public func dispatchWidgetStringProp(propId: UInt16, value: String) {
        if propId == Self.propSrc {
            setImageSrc(value)
        }
    }
}
#endif
