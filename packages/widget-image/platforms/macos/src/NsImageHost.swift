#if canImport(AppKit)
import AppKit

/// Thin AppKit NSImageView host shell for `@ns-next/widget-image` (opcode 0xA2) on macOS.
public final class NsImageHost: NSImageView {
    public static let widgetOpcode: UInt8 = 0xA2
    public static let propSrc: UInt16 = 1
    public static let propStretch: UInt16 = 2
    public static let propTintColor: UInt16 = 3

    public private(set) var currentSrc: String = ""

    public override init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        self.imageScaling = .scaleProportionallyDown
        self.imageFrameStyle = .none
    }

    @available(*, unavailable)
    public required init?(coder: NSCoder) {
        fatalError("init(coder:) is not supported for NsImageHost")
    }

    public static func color(fromRgba rgba: UInt32) -> NSColor {
        let r = CGFloat((rgba >> 24) & 0xFF) / 255.0
        let g = CGFloat((rgba >> 16) & 0xFF) / 255.0
        let b = CGFloat((rgba >> 8) & 0xFF) / 255.0
        let a = CGFloat(rgba & 0xFF) / 255.0
        return NSColor(srgbRed: r, green: g, blue: b, alpha: a)
    }

    public func applyFrame(x: CGFloat, y: CGFloat, width: CGFloat, height: CGFloat) {
        self.frame = NSRect(x: x, y: y, width: max(0, width), height: max(0, height))
    }

    public func setImageSrc(_ src: String) {
        self.currentSrc = src
        if src.isEmpty {
            self.image = nil
            return
        }
        if src.hasPrefix("res://") {
            let name = String(src.dropFirst("res://".count))
            self.image = NSImage(named: NSImage.Name(name))
        } else {
            self.image = NSImage(contentsOfFile: src) ?? NSImage(named: NSImage.Name(src))
        }
    }

    public func setStretchMode(_ stretch: Int32) {
        switch stretch {
        case 0:
            self.imageScaling = .scaleNone
        case 2:
            self.imageScaling = .scaleProportionallyUpOrDown
        case 3:
            self.imageScaling = .scaleAxesIndependently
        default:
            self.imageScaling = .scaleProportionallyDown
        }
    }

    public func setTintColor(rgba: UInt32) {
        if rgba == 0 {
            self.contentTintColor = nil
        } else {
            self.contentTintColor = Self.color(fromRgba: rgba)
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
