//
//  NsIOSHost.swift
//  @ns-experiment/host-ios
//
//  Thin UIKit host runtime for NativeScript Next on iOS.
//  Mirrors `NsAndroidRuntime.kt` / `NsBackendIds`:
//    - Pluggable layout/view backends (`BACKEND_LEGACY = 1`, `BACKEND_MASON = 2`, etc.)
//    - Flat `nodeId -> UIView` table with zero per-property Objective-C bridge overhead
//    - 16-byte SAB command batch draining (`0x60..0x69` host ops + `0x20..0x25` layout ops)
//    - Unified UIKit tap/value event listener + `UIAccessibility.isReduceMotionEnabled` support
//

import Foundation
#if canImport(UIKit)
import UIKit

@objc(NsIOSBackendIds)
@objcMembers
public final class NsIOSBackendIds: NSObject {
    public static let backendLegacy: Int32 = 1
    public static let backendMason: Int32 = 2
    public static let backendYoga: Int32 = 3
    public static let backendDynamic: Int32 = 15
    public static let maxBackends: Int32 = 256
}

public protocol NsIOSHostContext: AnyObject {
    var rootContainer: UIView? { get }
    var displayScale: CGFloat { get }
    var reduceMotionEnabled: Bool { get }
    func getNativeView(_ nodeId: Int32) -> UIView?
    func registerNativeView(_ nodeId: Int32, view: UIView)
    func unregisterNativeView(_ nodeId: Int32)
    func emitTapEvent(_ nodeId: Int32)
    func emitValueEvent(_ nodeId: Int32, eventName: String, value: String)
}

/// Pluggable iOS layout/view backend protocol (implemented by `@ns-experiment/compat-ios`
/// for `BACKEND_LEGACY = 1` and `@ns-experiment/layout-mason-ios` for `BACKEND_MASON = 2`).
public protocol NsIOSLayoutBackend: AnyObject {
    var backendId: Int32 { get }
    var backendName: String { get }
    var defaultPriority: Int32 { get }

    func initialize(host: NsIOSHostContext)
    func supportsWidgetOpcode(_ opcode: Int32) -> Bool
    func createNode(_ nodeId: Int32, widgetOpcode: Int32) -> UIView?
    func destroyNode(_ nodeId: Int32)
    func attachChild(parentId: Int32, childId: Int32, index: Int32) -> Bool
    func detachChild(parentId: Int32, childId: Int32) -> Bool
    func setPropI32(_ nodeId: Int32, propId: Int32, value: Int32)
    func setPropF32(_ nodeId: Int32, propId: Int32, value: Float, unit: Int32)
    func setPropStr(_ nodeId: Int32, propId: Int32, value: String)
    func setLayoutF32(_ nodeId: Int32, propId: Int32, value: Float, unit: Int32)
    func setLayoutI32(_ nodeId: Int32, propId: Int32, value: Int32)
    func setLayoutStr(_ nodeId: Int32, propId: Int32, value: String)
    func setLayoutEdgesF32(_ nodeId: Int32, propId: Int32, edgeMask: Int32, value: Float, unit: Int32)
    func applyCssBlock(_ nodeId: Int32, css: String)
    func onBatchStart()
    func onBatchEnd()
    func getNodeRect(_ nodeId: Int32) -> CGRect
}

public extension NsIOSLayoutBackend {
    func setLayoutStr(_ nodeId: Int32, propId: Int32, value: String) {}
    func setLayoutEdgesF32(_ nodeId: Int32, propId: Int32, edgeMask: Int32, value: Float, unit: Int32) {}
    func applyCssBlock(_ nodeId: Int32, css: String) {}
    func onBatchStart() {}
    func onBatchEnd() {}
}

/// Callback interface registered by the JS runtime to receive native UI events in one crossing.
@objc(NsIOSUiEventListener)
public protocol NsIOSUiEventListener: AnyObject {
    func onNodeTap(_ nodeId: Int32)
    func onNodeValueEvent(_ nodeId: Int32, eventName: String, value: String)
}

/// Central iOS UIKit host runtime singleton.
@objc(NsIOSRuntime)
@objcMembers
public final class NsIOSRuntime: NSObject, NsIOSHostContext, NsIOSAnimationHost {
    public static let shared = NsIOSRuntime()

    // Canonical SAB opcodes matching `packages/runtime/kernel/src/abi.ts`
    public static let opCreateNode: Int32 = 0x01
    public static let opDestroyNode: Int32 = 0x02
    public static let opAttachChild: Int32 = 0x03
    public static let opDetachChild: Int32 = 0x04
    public static let opSetRoot: Int32 = 0x05
    public static let opSetPropI32: Int32 = 0x10
    public static let opSetPropF32: Int32 = 0x11
    public static let opSetPropStr: Int32 = 0x12
    public static let opLayoutSetF32: Int32 = 0x20
    public static let opLayoutSetI32: Int32 = 0x21
    public static let opLayoutSetEdgesF32: Int32 = 0x22
    public static let opLayoutSetStr: Int32 = 0x24
    public static let opApplyCssBlock: Int32 = 0x25
    public static let opHostSetVisibility: Int32 = 0x62
    public static let opHostSetOpacity: Int32 = 0x63
    public static let opHostAdoptView: Int32 = 0x66
    public static let opHostSetTransform: Int32 = 0x67

    public weak var rootContainer: UIView?
    public weak var uiEventListener: NsIOSUiEventListener?

    private var backends: [Int32: NsIOSLayoutBackend] = [:]
    private var widgetPlugins: [Int32: NsIOSWidgetPlugin] = [:]
    private var pluginByNodeId: [Int32: NsIOSWidgetPlugin] = [:]
    private var defaultBackendId: Int32 = 0
    private var viewsByNodeId: [Int32: UIView] = [:]
    private var backendByNodeId: [Int32: NsIOSLayoutBackend] = [:]
    private var rootNodeId: Int32 = 0
    private var tapRecognizers: [Int32: UITapGestureRecognizer] = [:]
    public lazy var animationEngine: NsIOSAnimationEngine = NsIOSAnimationEngine(host: self)
    public lazy var gestureCoordinator: NsIOSGestureCoordinator = NsIOSGestureCoordinator(host: self)

    public func registerWidgetPlugin(_ plugin: NsIOSWidgetPlugin) {
        widgetPlugins[plugin.widgetOpcode] = plugin
    }

    public func setGestureMask(_ maskRaw: Int32, forNode nodeId: Int32) {
        guard let view = viewsByNodeId[nodeId] else { return }
        gestureCoordinator.setGestureMask(NsIOSGestureMask(rawValue: maskRaw), forNode: nodeId, on: view)
    }

    public func emitAnimationEvent(_ nodeId: Int32, eventName: String, animId: String) {
        emitValueEvent(nodeId, eventName: eventName, value: animId)
    }

    public var displayScale: CGFloat {
        return UIScreen.main.scale
    }

    public var reduceMotionEnabled: Bool {
        return UIAccessibility.isReduceMotionEnabled
    }

    public func registerBackend(_ backend: NsIOSLayoutBackend) {
        backend.initialize(host: self)
        backends[backend.backendId] = backend
        if defaultBackendId == 0 {
            defaultBackendId = backend.backendId
        } else if let current = backends[defaultBackendId], backend.defaultPriority > current.defaultPriority {
            defaultBackendId = backend.backendId
        }
    }

    public func setDefaultBackend(_ backendId: Int32) {
        if backends[backendId] != nil {
            defaultBackendId = backendId
        }
    }

    public func attachRootContainer(_ container: UIView) {
        rootContainer = container
        if rootNodeId != 0, let rootView = viewsByNodeId[rootNodeId] {
            mountRootView(rootView, in: container)
        }
    }

    public func getNativeView(_ nodeId: Int32) -> UIView? {
        return viewsByNodeId[nodeId]
    }

    public func registerNativeView(_ nodeId: Int32, view: UIView) {
        viewsByNodeId[nodeId] = view
    }

    public func unregisterNativeView(_ nodeId: Int32) {
        viewsByNodeId.removeValue(forKey: nodeId)
        backendByNodeId.removeValue(forKey: nodeId)
        if let plugin = pluginByNodeId.removeValue(forKey: nodeId) {
            plugin.destroyView(nodeId: nodeId)
        }
        animationEngine.onNodeDestroyed(nodeId)
        gestureCoordinator.removeGestures(forNode: nodeId)
        if let rec = tapRecognizers.removeValue(forKey: nodeId) {
            rec.view?.removeGestureRecognizer(rec)
        }
    }

    public func adoptView(_ nodeId: Int32, view: UIView) {
        viewsByNodeId[nodeId] = view
    }

    public func enableTapEvent(_ nodeId: Int32) {
        guard let view = viewsByNodeId[nodeId], tapRecognizers[nodeId] == nil else { return }
        view.isUserInteractionEnabled = true
        let rec = NsNodeTapRecognizer(nodeId: nodeId, target: self, action: #selector(handleNodeTap(_:)))
        view.addGestureRecognizer(rec)
        tapRecognizers[nodeId] = rec
    }

    @objc private func handleNodeTap(_ sender: NsNodeTapRecognizer) {
        emitTapEvent(sender.nodeId)
    }

    public func emitTapEvent(_ nodeId: Int32) {
        uiEventListener?.onNodeTap(nodeId)
    }

    public func emitValueEvent(_ nodeId: Int32, eventName: String, value: String) {
        uiEventListener?.onNodeValueEvent(nodeId, eventName: eventName, value: value)
    }

    private func resolveBackend(forOpcode opcode: Int32, hintBackendId: Int32) -> NsIOSLayoutBackend? {
        if hintBackendId != 0, let b = backends[hintBackendId] {
            return b
        }
        if let def = backends[defaultBackendId], def.supportsWidgetOpcode(opcode) {
            return def
        }
        for b in backends.values where b.supportsWidgetOpcode(opcode) {
            return b
        }
        return backends[defaultBackendId]
    }

    /// Executes a batch of 16-byte little-endian SAB commands (`word0, nodeId, arg0, arg1`)
    /// plus trailing UTF-8 slab bytes in a single UI-thread pass.
    @discardableResult
    public func executeBatch(commands: Data, slab: Data) -> Int32 {
        let count = commands.count / 16
        guard count > 0 else { return 0 }

        for backend in backends.values {
            backend.onBatchStart()
        }

        commands.withUnsafeBytes { cmdRaw in
            let words = cmdRaw.bindMemory(to: UInt32.self)
            for i in 0..<count {
                let base = i * 4
                let word0 = words[base]
                let opcode = Int32(word0 & 0xFF)
                let flags = Int32((word0 >> 8) & 0xFF)
                let propId = Int32((word0 >> 16) & 0xFFFF)
                let nodeId = Int32(bitPattern: words[base + 1])
                let arg0 = Int32(bitPattern: words[base + 2])
                let arg1 = Int32(bitPattern: words[base + 3])

                dispatchCommand(
                    opcode: opcode,
                    flags: flags,
                    propId: propId,
                    nodeId: nodeId,
                    arg0: arg0,
                    arg1: arg1,
                    slab: slab
                )
            }
        }

        for backend in backends.values {
            backend.onBatchEnd()
        }
        return Int32(count)
    }

    private func decodeSlabString(_ slab: Data, offset: Int32, length: Int32) -> String {
        guard offset >= 0, length > 0 else { return "" }
        let start = Int(offset)
        let end = start + Int(length)
        guard end <= slab.count else { return "" }
        return String(data: slab.subdata(in: start..<end), encoding: .utf8) ?? ""
    }

    private func dispatchCommand(
        opcode: Int32,
        flags: Int32,
        propId: Int32,
        nodeId: Int32,
        arg0: Int32,
        arg1: Int32,
        slab: Data
    ) {
        switch opcode {
        case NsIOSRuntime.opCreateNode:
            let widgetOpcode = arg0
            let backendHint = arg1
            if let plugin = widgetPlugins[widgetOpcode] {
                let view = plugin.createView(nodeId: nodeId, host: self)
                viewsByNodeId[nodeId] = view
                pluginByNodeId[nodeId] = plugin
            } else if let backend = resolveBackend(forOpcode: widgetOpcode, hintBackendId: backendHint),
               let view = backend.createNode(nodeId, widgetOpcode: widgetOpcode) {
                viewsByNodeId[nodeId] = view
                backendByNodeId[nodeId] = backend
            }
        case NsIOSRuntime.opDestroyNode:
            backendByNodeId[nodeId]?.destroyNode(nodeId)
            unregisterNativeView(nodeId)
        case NsIOSRuntime.opAttachChild:
            let childId = arg0
            let index = arg1
            if let backend = backendByNodeId[nodeId] {
                _ = backend.attachChild(parentId: nodeId, childId: childId, index: index)
            } else if let parent = viewsByNodeId[nodeId], let child = viewsByNodeId[childId] {
                child.removeFromSuperview()
                if index >= 0 && Int(index) <= parent.subviews.count {
                    parent.insertSubview(child, at: Int(index))
                } else {
                    parent.addSubview(child)
                }
            }
        case NsIOSRuntime.opDetachChild:
            let childId = arg0
            if let backend = backendByNodeId[nodeId] {
                _ = backend.detachChild(parentId: nodeId, childId: childId)
            } else {
                viewsByNodeId[childId]?.removeFromSuperview()
            }
        case NsIOSRuntime.opSetRoot:
            rootNodeId = nodeId
            if let container = rootContainer, let rootView = viewsByNodeId[nodeId] {
                mountRootView(rootView, in: container)
            }
        case NsIOSRuntime.opSetPropI32:
            if let plugin = pluginByNodeId[nodeId] {
                plugin.setPropI32(nodeId: nodeId, propId: propId, value: arg0)
            } else {
                backendByNodeId[nodeId]?.setPropI32(nodeId, propId: propId, value: arg0)
            }
        case NsIOSRuntime.opSetPropF32:
            let fVal = Float(bitPattern: UInt32(bitPattern: arg0))
            if let plugin = pluginByNodeId[nodeId] {
                plugin.setPropF32(nodeId: nodeId, propId: propId, value: fVal, unit: arg1)
            } else {
                backendByNodeId[nodeId]?.setPropF32(nodeId, propId: propId, value: fVal, unit: arg1)
            }
        case NsIOSRuntime.opSetPropStr:
            let str = decodeSlabString(slab, offset: arg0, length: arg1)
            if let plugin = pluginByNodeId[nodeId] {
                plugin.setPropStr(nodeId: nodeId, propId: propId, value: str)
            } else {
                backendByNodeId[nodeId]?.setPropStr(nodeId, propId: propId, value: str)
            }
        case NsIOSRuntime.opLayoutSetF32:
            let fVal = Float(bitPattern: UInt32(bitPattern: arg0))
            backendByNodeId[nodeId]?.setLayoutF32(nodeId, propId: propId, value: fVal, unit: arg1)
        case NsIOSRuntime.opLayoutSetI32:
            backendByNodeId[nodeId]?.setLayoutI32(nodeId, propId: propId, value: arg0)
        case NsIOSRuntime.opLayoutSetEdgesF32:
            let fVal = Float(bitPattern: UInt32(bitPattern: arg0))
            let edgeMask = arg1 & 0x0F
            let unit = (arg1 >> 4) & 0x0F
            backendByNodeId[nodeId]?.setLayoutEdgesF32(nodeId, propId: propId, edgeMask: edgeMask, value: fVal, unit: unit)
        case NsIOSRuntime.opLayoutSetStr:
            let str = decodeSlabString(slab, offset: arg0, length: arg1)
            backendByNodeId[nodeId]?.setLayoutStr(nodeId, propId: propId, value: str)
        case NsIOSRuntime.opApplyCssBlock:
            let css = decodeSlabString(slab, offset: arg0, length: arg1)
            backendByNodeId[nodeId]?.applyCssBlock(nodeId, css: css)
        case NsIOSRuntime.opHostSetVisibility:
            if let view = viewsByNodeId[nodeId] {
                view.isHidden = (arg0 != 0)
            }
        case NsIOSRuntime.opHostSetOpacity:
            if let view = viewsByNodeId[nodeId] {
                let alpha = CGFloat(Float(bitPattern: UInt32(bitPattern: arg0)))
                view.alpha = max(0, min(1, alpha))
            }
        default:
            _ = flags
        }
    }

    private func mountRootView(_ rootView: UIView, in container: UIView) {
        for sub in container.subviews where sub !== rootView {
            sub.removeFromSuperview()
        }
        if rootView.superview !== container {
            rootView.frame = container.bounds
            rootView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            container.addSubview(rootView)
        } else {
            rootView.frame = container.bounds
        }
        rootView.setNeedsLayout()
    }

    public func getNodeRect(_ nodeId: Int32) -> CGRect {
        if let backend = backendByNodeId[nodeId] {
            return backend.getNodeRect(nodeId)
        }
        return viewsByNodeId[nodeId]?.frame ?? .zero
    }

    public func reset() {
        for (id, backend) in backendByNodeId {
            backend.destroyNode(id)
        }
        for rec in tapRecognizers.values {
            rec.view?.removeGestureRecognizer(rec)
        }
        tapRecognizers.removeAll()
        viewsByNodeId.removeAll()
        backendByNodeId.removeAll()
        rootNodeId = 0
    }
}

private final class NsNodeTapRecognizer: UITapGestureRecognizer {
    let nodeId: Int32
    init(nodeId: Int32, target: Any?, action: Selector?) {
        self.nodeId = nodeId
        super.init(target: target, action: action)
    }
}
#endif
