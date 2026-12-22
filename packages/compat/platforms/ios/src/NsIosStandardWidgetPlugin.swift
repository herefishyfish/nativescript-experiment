#if canImport(UIKit)
import Foundation
import ObjectiveC
import UIKit
import NsExperimentIosRuntime

private var badgeStateKey: UInt8 = 0

/// Zero-opcode built-in widget plugin shipped by `@ns-experiment/compat`.
/// Registers `"standard/Badge"` strictly through `NsIosWireRegistry`.
public final class NsIosStandardWidgetPlugin: NSObject, NsIosWidgetPlugin {
    public static let widgetBadge = "standard/Badge"

    private static let defaultBgArgb: Int32 = Int32(bitPattern: 0xFFEF4444)
    private static let defaultCornerRadiusPt: CGFloat = 12
    private static let defaultFontSizePt: CGFloat = 12

    private final class BadgeState: NSObject {
        var hasExplicitText = false
        var count: Int32 = 0
        var tapGesture: UITapGestureRecognizer?
        weak var owner: UILabel?
        var emitTap: (() -> Void)?

        @objc func handleTap() {
            emitTap?()
        }
    }

    private final class BadgeLabel: UILabel {
        var contentInsets = UIEdgeInsets(top: 2, left: 8, bottom: 2, right: 8)
        var minWidthPt: CGFloat = 20

        override func drawText(in rect: CGRect) {
            super.drawText(in: rect.inset(by: contentInsets))
        }

        override func sizeThatFits(_ size: CGSize) -> CGSize {
            let insetW = contentInsets.left + contentInsets.right
            let insetH = contentInsets.top + contentInsets.bottom
            let inner = super.sizeThatFits(CGSize(width: max(0, size.width - insetW), height: max(0, size.height - insetH)))
            return CGSize(width: max(minWidthPt, ceil(inner.width) + insetW), height: ceil(inner.height) + insetH)
        }
    }

    public var pluginName: String { "standard-widgets" }

    public override init() {
        super.init()
    }

    private static func state(for view: UIView) -> BadgeState? {
        objc_getAssociatedObject(view, &badgeStateKey) as? BadgeState
    }

    public func register(into registry: NsIosWireRegistry) {
        registry.registerWidget(Self.widgetBadge) { builder in
            builder.create { nodeId, _ in
                let label = BadgeLabel()
                label.textAlignment = .center
                label.numberOfLines = 1
                label.font = UIFont.boldSystemFont(ofSize: Self.defaultFontSizePt)
                label.textColor = .white
                label.backgroundColor = NsIosColor.fromArgb(Self.defaultBgArgb)
                label.layer.cornerRadius = Self.defaultCornerRadiusPt
                label.layer.masksToBounds = true
                label.isUserInteractionEnabled = false

                let state = BadgeState()
                state.owner = label
                state.emitTap = { [weak label] in
                    guard label != nil else { return }
                    builder.emitEvent(nodeId: nodeId, eventName: "tap")
                }
                objc_setAssociatedObject(label, &badgeStateKey, state, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
                return label
            }

            builder.onStrProp("text") { view, value in
                guard let label = view as? UILabel else { return }
                Self.state(for: view)?.hasExplicitText = !value.isEmpty
                label.text = value
            }

            builder.onColorProp("backgroundColor") { view, argb in
                view.backgroundColor = NsIosColor.fromArgb(argb)
            }

            builder.onColorProp("textColor") { view, argb in
                (view as? UILabel)?.textColor = NsIosColor.fromArgb(argb)
            }

            builder.onF32Prop("cornerRadius") { view, radiusPt in
                let r = (radiusPt.isFinite && radiusPt > 0) ? CGFloat(radiusPt) : 0
                view.layer.cornerRadius = r
                view.layer.masksToBounds = r > 0
            }

            builder.onI32Prop("count") { view, value in
                guard let label = view as? UILabel else { return }
                if let state = Self.state(for: view) {
                    state.count = value
                    if !state.hasExplicitText {
                        label.text = String(value)
                    }
                } else {
                    label.text = String(value)
                }
            }

            builder.onI32Prop("tapEnabled") { view, raw in
                guard let state = Self.state(for: view) else { return }
                if raw != 0 {
                    view.isUserInteractionEnabled = true
                    if state.tapGesture == nil {
                        let tap = UITapGestureRecognizer(target: state, action: #selector(BadgeState.handleTap))
                        view.addGestureRecognizer(tap)
                        state.tapGesture = tap
                    }
                } else {
                    if let tap = state.tapGesture {
                        view.removeGestureRecognizer(tap)
                        state.tapGesture = nil
                    }
                    view.isUserInteractionEnabled = false
                }
            }

            builder.onDestroy { view in
                if let state = Self.state(for: view), let tap = state.tapGesture {
                    view.removeGestureRecognizer(tap)
                    state.tapGesture = nil
                    state.emitTap = nil
                }
                objc_setAssociatedObject(view, &badgeStateKey, nil, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
            }
        }
    }
}
#endif
