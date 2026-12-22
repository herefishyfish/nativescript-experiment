#if canImport(UIKit)
import Foundation
import ObjectiveC
import UIKit
import NsExperimentIosRuntime

private var imageCacheStateKey: UInt8 = 0

/// Dynamic zero-opcode widget plugin registering `"ns/ImageCacheIt"` via `NsIosWireRegistry`.
/// Mirrors Android `NsImageCacheWidgetPlugin.kt` props and events 1:1.
public final class NsIosImageCachePlugin: NSObject, NsIosWidgetPlugin {
    public static let widgetImageCacheIt = "ns/ImageCacheIt"

    public var pluginName: String { "image-cache" }

    private final class CachedImageState {
        let nodeId: Int32
        let emitValue: (String, String) -> Void
        var src: String = ""
        var placeHolder: String?
        var errorHolder: String?
        var fallback: String?
        var transition: String = NsIosDiskImageLoader.shared.defaultTransition
        var decodeWidthPt: CGFloat = 0
        var decodeHeightPt: CGFloat = 0
        var reloadScheduled = false
        var destroyed = false

        init(nodeId: Int32, emitValue: @escaping (String, String) -> Void) {
            self.nodeId = nodeId
            self.emitValue = emitValue
        }
    }

    public override init() {
        super.init()
    }

    private static func state(for view: UIView) -> CachedImageState? {
        objc_getAssociatedObject(view, &imageCacheStateKey) as? CachedImageState
    }

    private static func scheduleLoad(for imageView: UIImageView) {
        guard let state = state(for: imageView), !state.destroyed else { return }
        if state.src.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            state.reloadScheduled = false
            NsIosDiskImageLoader.shared.loadDetailed(
                src: "",
                into: imageView,
                targetWidthPt: 0,
                targetHeightPt: 0,
                placeHolder: state.placeHolder,
                errorHolder: state.errorHolder,
                fallback: state.fallback,
                transition: state.transition,
                onStart: nil,
                onSuccess: nil,
                onError: nil
            )
            return
        }
        guard !state.reloadScheduled else { return }
        state.reloadScheduled = true
        DispatchQueue.main.async { [weak imageView] in
            guard let img = imageView, let state = Self.state(for: img) else { return }
            state.reloadScheduled = false
            guard !state.destroyed else { return }
            let currentSrc = state.src
            NsIosDiskImageLoader.shared.loadDetailed(
                src: currentSrc,
                into: img,
                targetWidthPt: state.decodeWidthPt,
                targetHeightPt: state.decodeHeightPt,
                placeHolder: state.placeHolder,
                errorHolder: state.errorHolder,
                fallback: state.fallback,
                transition: state.transition,
                onStart: {
                    if !state.destroyed {
                        state.emitValue("loadStart", Self.jsonString(["src": currentSrc]))
                    }
                },
                onSuccess: { source in
                    if !state.destroyed {
                        state.emitValue("loadEnd", Self.jsonString(["src": currentSrc, "source": source]))
                    }
                },
                onError: { message in
                    if !state.destroyed {
                        state.emitValue("loadError", Self.jsonString(["src": currentSrc, "error": message]))
                    }
                }
            )
        }
    }

    private static func jsonString(_ obj: [String: Any]) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: obj),
              let str = String(data: data, encoding: .utf8) else { return "{}" }
        return str
    }

    public func register(into registry: NsIosWireRegistry) {
        registry.registerWidget(Self.widgetImageCacheIt) { builder in
            builder.create { nodeId, _ in
                let img = UIImageView()
                img.contentMode = .scaleAspectFill
                img.clipsToBounds = true
                let state = CachedImageState(nodeId: nodeId) { eventName, value in
                    builder.emitValueEvent(nodeId: nodeId, eventName: eventName, value: value)
                }
                objc_setAssociatedObject(img, &imageCacheStateKey, state, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
                return img
            }

            builder.onStrProp("src") { view, value in
                guard let img = view as? UIImageView, let state = Self.state(for: img) else { return }
                if state.src != value {
                    state.src = value
                    Self.scheduleLoad(for: img)
                }
            }

            builder.onStrProp("placeHolder") { view, value in
                guard let img = view as? UIImageView, let state = Self.state(for: img) else { return }
                let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
                state.placeHolder = trimmed.isEmpty ? nil : trimmed
                Self.scheduleLoad(for: img)
            }

            builder.onStrProp("errorHolder") { view, value in
                guard let img = view as? UIImageView, let state = Self.state(for: img) else { return }
                let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
                state.errorHolder = trimmed.isEmpty ? nil : trimmed
                if !state.src.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                    Self.scheduleLoad(for: img)
                }
            }

            builder.onStrProp("fallback") { view, value in
                guard let img = view as? UIImageView, let state = Self.state(for: img) else { return }
                let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
                state.fallback = trimmed.isEmpty ? nil : trimmed
                Self.scheduleLoad(for: img)
            }

            builder.onStrProp("stretch") { view, value in
                guard let img = view as? UIImageView else { return }
                switch value.trimmingCharacters(in: .whitespaces).lowercased() {
                case "aspectfit", "fitcenter", "contain": img.contentMode = .scaleAspectFit
                case "fill", "fitxy": img.contentMode = .scaleToFill
                case "none", "center": img.contentMode = .center
                default: img.contentMode = .scaleAspectFill
                }
            }

            builder.onStrProp("transition") { view, value in
                guard let state = Self.state(for: view) else { return }
                state.transition = value.trimmingCharacters(in: .whitespaces).lowercased() == "fade" ? "fade" : "none"
            }

            builder.onI32Prop("decodeWidth") { view, value in
                guard let img = view as? UIImageView, let state = Self.state(for: img) else { return }
                let next = CGFloat(max(0, value))
                if state.decodeWidthPt != next {
                    state.decodeWidthPt = next
                    if !state.src.isEmpty { Self.scheduleLoad(for: img) }
                }
            }

            builder.onI32Prop("decodeHeight") { view, value in
                guard let img = view as? UIImageView, let state = Self.state(for: img) else { return }
                let next = CGFloat(max(0, value))
                if state.decodeHeightPt != next {
                    state.decodeHeightPt = next
                    if !state.src.isEmpty { Self.scheduleLoad(for: img) }
                }
            }

            builder.onColorProp("tintColor") { view, argb in
                guard let img = view as? UIImageView else { return }
                if argb == 0 {
                    img.tintColor = nil
                    if let cur = img.image { img.image = cur.withRenderingMode(.alwaysOriginal) }
                } else {
                    img.tintColor = NsIosColor.fromArgb(argb)
                    if let cur = img.image { img.image = cur.withRenderingMode(.alwaysTemplate) }
                }
            }

            builder.onColorProp("backgroundColor") { view, argb in
                view.backgroundColor = NsIosColor.fromArgb(argb)
            }

            builder.onF32Prop("borderRadius") { view, radiusPt in
                let r = (radiusPt.isFinite && radiusPt > 0) ? CGFloat(radiusPt) : 0
                view.layer.cornerRadius = r
                view.clipsToBounds = r > 0
            }

            builder.onDestroy { view in
                if let img = view as? UIImageView {
                    Self.state(for: img)?.destroyed = true
                    NsIosDiskImageLoader.shared.cancelLoad(for: img)
                }
                objc_setAssociatedObject(view, &imageCacheStateKey, nil, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
            }
        }
    }
}

@objc(NsIosImageCacheRegistration)
public final class NsIosImageCacheRegistration: NSObject {
    private static let lock = NSLock()
    private static var didRegister = false

    @objc public static func registerAll() {
        lock.lock()
        guard !didRegister else {
            lock.unlock()
            return
        }
        didRegister = true
        lock.unlock()

        NsIosRuntime.shared.registerImageLoader(NsIosDiskImageLoader.shared)
        NsIosRuntime.shared.registerWidgetPlugin(NsIosImageCachePlugin())
    }
}
#endif
