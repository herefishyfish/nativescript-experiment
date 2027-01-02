#if os(macOS)
import AppKit

/// Flipped NSView so top-left origin frames computed by MasonKit map 1:1 to AppKit.
public final class NsFlippedView: NSView {
    public override var isFlipped: Bool { true }

    public override init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        wantsLayer = true
    }

    required init?(coder: NSCoder) {
        super.init(coder: coder)
        wantsLayer = true
    }
}

/// Thin macOS AppKit desktop host implementing the `@ns-next/kernel` `ns_host_vtable_t` contract
/// over `NSView`, `NSTextField` (label mode), and `NSImageView`.
public final class NsAppKitHost {
    public static let widgetView: UInt8 = 0xA0
    public static let widgetText: UInt8 = 0xA1
    public static let widgetImage: UInt8 = 0xA2

    public static let opSetBgColor: UInt8 = 0x60
    public static let opSetOpacity: UInt8 = 0x61
    public static let opSetVisibility: UInt8 = 0x62
    public static let opSetClip: UInt8 = 0x63

    private var views: [UInt32: NSView] = [:]
    private weak var rootContainer: NSView?

    public var reduceMotionEnabled: Bool {
        return NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
    }

    public init(rootContainer: NSView? = nil) {
        self.rootContainer = rootContainer
    }

    public func createView(nodeId: UInt32, widgetOpcode: UInt8, flags: UInt32) {
        _ = flags
        let view: NSView
        switch widgetOpcode {
        case Self.widgetText:
            let label = NSTextField(labelWithString: "")
            label.wantsLayer = true
            label.isEditable = false
            label.isBezeled = false
            label.drawsBackground = false
            view = label
        case Self.widgetImage:
            let imageView = NSImageView(frame: .zero)
            imageView.wantsLayer = true
            imageView.imageScaling = .scaleProportionallyUpOrDown
            view = imageView
        default:
            view = NsFlippedView(frame: .zero)
        }
        views[nodeId] = view
    }

    public func destroyView(nodeId: UInt32) {
        guard let view = views.removeValue(forKey: nodeId) else { return }
        view.removeFromSuperview()
    }

    public func attachChild(parentId: UInt32, childId: UInt32, index: UInt32) {
        guard let parent = views[parentId], let child = views[childId] else { return }
        child.removeFromSuperview()
        let count = parent.subviews.count
        if Int(index) >= count {
            parent.addSubview(child)
        } else {
            let anchor = parent.subviews[Int(index)]
            parent.addSubview(child, positioned: .below, relativeTo: anchor)
        }
    }

    public func detachChild(parentId: UInt32, childId: UInt32) {
        guard let parent = views[parentId], let child = views[childId] else { return }
        if child.superview === parent {
            child.removeFromSuperview()
        }
    }

    public func applyFrame(nodeId: UInt32, x: Float, y: Float, width: Float, height: Float) {
        guard let view = views[nodeId] else { return }
        view.frame = NSRect(x: CGFloat(x), y: CGFloat(y), width: CGFloat(width), height: CGFloat(height))
        if view.superview == nil, let root = rootContainer {
            root.addSubview(view)
        }
    }

    public func dispatchHostOp(opcode: UInt8, nodeId: UInt32, propId: UInt16, arg0: UInt32, arg1: UInt32) {
        _ = propId
        _ = arg1
        guard let view = views[nodeId] else { return }
        view.wantsLayer = true
        switch opcode {
        case Self.opSetBgColor:
            view.layer?.backgroundColor = Self.cgColorFromRgba(arg0)
        case Self.opSetOpacity:
            view.alphaValue = CGFloat(Float(bitPattern: arg0))
        case Self.opSetVisibility:
            view.isHidden = (arg0 != 0)
        case Self.opSetClip:
            view.layer?.masksToBounds = (arg0 != 0)
        default:
            break
        }
    }

    public func dispatchWidgetProp(opcode: UInt8, nodeId: UInt32, propId: UInt16, arg0: UInt32, arg1: UInt32) {
        _ = arg1
        guard let view = views[nodeId] else { return }
        switch opcode {
        case Self.widgetView:
            view.wantsLayer = true
            if propId == 1 {
                view.layer?.cornerRadius = CGFloat(Float(bitPattern: arg0))
            } else if propId == 2 {
                view.layer?.borderWidth = CGFloat(Float(bitPattern: arg0))
            } else if propId == 3 {
                view.layer?.borderColor = Self.cgColorFromRgba(arg0)
            }
        case Self.widgetText:
            guard let label = view as? NSTextField else { return }
            if propId == 2 {
                label.font = NSFont.systemFont(ofSize: CGFloat(Float(bitPattern: arg0)))
            } else if propId == 3 {
                label.textColor = Self.nsColorFromRgba(arg0)
            } else if propId == 4 {
                label.alignment = arg0 == 1 ? .center : (arg0 == 2 ? .right : .left)
            } else if propId == 5 {
                label.maximumNumberOfLines = Int(Int32(bitPattern: arg0))
            }
        case Self.widgetImage:
            guard let imageView = view as? NSImageView else { return }
            if propId == 2 {
                switch arg0 {
                case 0: imageView.imageScaling = .scaleNone
                case 3: imageView.imageScaling = .scaleAxesIndependently
                default: imageView.imageScaling = .scaleProportionallyUpOrDown
                }
            } else if propId == 3 {
                imageView.contentTintColor = Self.nsColorFromRgba(arg0)
            }
        default:
            break
        }
    }

    public func dispatchWidgetStringProp(opcode: UInt8, nodeId: UInt32, propId: UInt16, value: String) {
        guard let view = views[nodeId] else { return }
        if opcode == Self.widgetText, propId == 1, let label = view as? NSTextField {
            label.stringValue = value
        } else if opcode == Self.widgetImage, propId == 1, let imageView = view as? NSImageView {
            imageView.image = NSImage(contentsOfFile: value) ?? NSImage(named: value)
        }
    }

    private static func nsColorFromRgba(_ rgba: UInt32) -> NSColor {
        let r = CGFloat((rgba >> 24) & 0xFF) / 255.0
        let g = CGFloat((rgba >> 16) & 0xFF) / 255.0
        let b = CGFloat((rgba >> 8) & 0xFF) / 255.0
        let a = CGFloat(rgba & 0xFF) / 255.0
        return NSColor(srgbRed: r, green: g, blue: b, alpha: a)
    }

    private static func cgColorFromRgba(_ rgba: UInt32) -> CGColor {
        nsColorFromRgba(rgba).cgColor
    }
}
#endif
