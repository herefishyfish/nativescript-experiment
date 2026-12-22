#if canImport(UIKit)
import Foundation
import ObjectiveC
import UIKit
import NsExperimentIosRuntime

private var collectionViewControllerKey: UInt8 = 0

/// Standalone zero-opcode widget plugin registering `"ns/CollectionView"` via `NsIosWireRegistry`.
/// Zero Mason dependency and zero JS/ObjC calls per scroll frame.
public final class NsIosCollectionViewPlugin: NSObject, NsIosWidgetPlugin {
    public static let widgetCollectionView = "ns/CollectionView"

    public var pluginName: String { "collection-view" }

    public override init() {
        super.init()
    }

    private static func controller(for view: UIView) -> NsIosCollectionViewController? {
        objc_getAssociatedObject(view, &collectionViewControllerKey) as? NsIosCollectionViewController
    }

    public func register(into registry: NsIosWireRegistry) {
        registry.registerWidget(Self.widgetCollectionView) { builder in
            builder.create { nodeId, _ in
                let layout = NsIosCvFlowLayout()
                let cv = UICollectionView(frame: .zero, collectionViewLayout: layout)
                cv.backgroundColor = .clear
                cv.alwaysBounceVertical = true
                let ctrl = NsIosCollectionViewController(
                    collectionView: cv,
                    layout: layout,
                    nodeId: nodeId,
                    emitValueEvent: { eventName, value in
                        builder.emitValueEvent(nodeId: nodeId, eventName: eventName, value: value)
                    }
                )
                objc_setAssociatedObject(cv, &collectionViewControllerKey, ctrl, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
                return cv
            }

            builder.onStrProp("templatesJson") { view, value in
                Self.controller(for: view)?.setTemplatesJson(value)
            }

            builder.onStrProp("itemsJson") { view, value in
                Self.controller(for: view)?.setItemsJson(value)
            }

            builder.onStrProp("patchItemsJson") { view, value in
                Self.controller(for: view)?.applyPatchesJson(value)
            }

            builder.onStrProp("templateKeyField") { view, value in
                Self.controller(for: view)?.setTemplateKeyField(value)
            }

            builder.onI32Prop("orientation") { view, value in
                Self.controller(for: view)?.setOrientation(Int(value))
            }

            builder.onI32Prop("spanCount") { view, value in
                Self.controller(for: view)?.setSpanCount(Int(value))
            }

            builder.onF32Prop("colWidth") { view, value in
                Self.controller(for: view)?.setColWidthPt(CGFloat(value))
            }

            builder.onF32Prop("rowHeight") { view, value in
                Self.controller(for: view)?.setRowHeightPt(CGFloat(value))
            }

            builder.onF32Prop("itemSpacing") { view, value in
                Self.controller(for: view)?.setItemSpacingPt(CGFloat(value))
            }

            builder.onI32Prop("loadMoreThreshold") { view, value in
                Self.controller(for: view)?.setLoadMoreThreshold(Int(value))
            }

            builder.onBoolProp("scrollEventsEnabled") { view, enabled in
                Self.controller(for: view)?.setScrollEventsEnabled(enabled)
            }

            builder.onI32Prop("scrollThrottleMs") { view, value in
                Self.controller(for: view)?.setScrollThrottleMs(Int(value))
            }

            builder.onI32Prop("scrollToIndex") { view, index in
                Self.controller(for: view)?.scrollToIndex(Int(index), animated: false)
            }

            builder.onColorProp("backgroundColor") { view, argb in
                view.backgroundColor = NsIosColor.fromArgb(argb)
            }

            builder.onI32Prop("recyclePoolSize") { view, value in
                Self.controller(for: view)?.setRecyclePoolSize(Int(value))
            }

            builder.onDestroy { view in
                Self.controller(for: view)?.destroy()
                objc_setAssociatedObject(view, &collectionViewControllerKey, nil, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
            }
        }
    }
}

@objc(NsIosCollectionViewRegistration)
public final class NsIosCollectionViewRegistration: NSObject {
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
        NsIosRuntime.shared.registerWidgetPlugin(NsIosCollectionViewPlugin())
    }
}
#endif
