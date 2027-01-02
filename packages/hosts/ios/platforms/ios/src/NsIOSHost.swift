//
//  NsIOSHost.swift
//  @ns-experiment/host-ios
//
//  Thin UIKit host runtime for NativeScript Next on iOS.
//  Mirrors `NsAndroidRuntime.kt` / `packages/runtime/kernel/src/abi.ts` 1-to-1:
//    - Pluggable layout/view backends (`BACKEND_LEGACY = 1`, `BACKEND_MASON = 2`, etc.)
//    - Flat `nodeId -> UIView` table with zero per-property Objective-C bridge overhead
//    - 16-byte SAB command batch draining (`0x00..0x09` kernel, `0x10..0x12` direct props,
//      `0x20..0x25` layout, `0x60..0x69` host ops, `0xA0..0xFF` widget ops)
//    - Unified UIKit gesture/tap coordinator + `UIAccessibility.isReduceMotionEnabled` support
//

import Foundation
#if canImport(ImageIO)
import ImageIO
#endif
#if canImport(UIKit)
import UIKit

@objc(NsIOSBackendIds)
@objcMembers
public final class NsIOSBackendIds: NSObject {
    public static let backendDefault: Int32 = 0
    public static let backendLegacy: Int32 = 1
    public static let backendStandard: Int32 = 1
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
    func enableTapEvent(_ nodeId: Int32)
    func disableTapEvent(_ nodeId: Int32)
    func applyTransform(_ view: UIView, propId: Int32, value: Float, unit: Int32)
    func resetTransform(_ view: UIView)
}

public extension NsIOSHostContext {
    func enableTapEvent(_ nodeId: Int32) {}
    func disableTapEvent(_ nodeId: Int32) {}
    func applyTransform(_ view: UIView, propId: Int32, value: Float, unit: Int32) {
        NsIOSAnimationEngine.applyTransform(view, propId: propId, value: value, unit: unit)
    }
    func resetTransform(_ view: UIView) {
        NsIOSAnimationEngine.resetTransform(view)
    }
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
    func resetStyle(_ nodeId: Int32)
    func computeLayout(_ rootId: Int32, availableWidth: Float, availableHeight: Float)
    func applyCssBlock(_ nodeId: Int32, css: String)
    func setHostBgColor(_ nodeId: Int32, colorArgb: Int32) -> Bool
    func setHostClip(_ nodeId: Int32, clip: Bool) -> Bool
    func setHostVisibility(_ nodeId: Int32, visibility: Int32) -> Bool
    func dispatchWidgetProp(_ nodeId: Int32, opcode: Int32, propId: Int32, arg0: Int32, arg1: Int32)
    func onBatchStart()
    func onBatchEnd()
    func getNodeRect(_ nodeId: Int32) -> CGRect
}

public extension NsIOSLayoutBackend {
    func setLayoutStr(_ nodeId: Int32, propId: Int32, value: String) {}
    func setLayoutEdgesF32(_ nodeId: Int32, propId: Int32, edgeMask: Int32, value: Float, unit: Int32) {}
    func resetStyle(_ nodeId: Int32) {}
    func computeLayout(_ rootId: Int32, availableWidth: Float, availableHeight: Float) {}
    func applyCssBlock(_ nodeId: Int32, css: String) {}
    func setHostBgColor(_ nodeId: Int32, colorArgb: Int32) -> Bool { return false }
    func setHostClip(_ nodeId: Int32, clip: Bool) -> Bool { return false }
    func setHostVisibility(_ nodeId: Int32, visibility: Int32) -> Bool { return false }
    func dispatchWidgetProp(_ nodeId: Int32, opcode: Int32, propId: Int32, arg0: Int32, arg1: Int32) {
        setPropI32(nodeId, propId: propId, value: arg0)
    }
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

    // Canonical kernel opcodes (0x00..0x1F) matching `packages/runtime/kernel/src/abi.ts`
    public static let opNoop: Int32 = 0x00
    public static let opCreateNode: Int32 = 0x01
    public static let opDestroyNode: Int32 = 0x02
    public static let opAppendChild: Int32 = 0x03
    public static let opInsertBefore: Int32 = 0x04
    public static let opRemoveChild: Int32 = 0x05
    public static let opSetRoot: Int32 = 0x06
    public static let opMarkDirty: Int32 = 0x07
    public static let opComputeLayout: Int32 = 0x08
    public static let opCreateDynamic: Int32 = 0x09

    // Direct property convenience opcodes (0x10..0x12)
    public static let opSetPropI32: Int32 = 0x10
    public static let opSetPropF32: Int32 = 0x11
    public static let opSetPropStr: Int32 = 0x12

    // Canonical layout opcodes (0x20..0x5F) matching `packages/runtime/kernel/src/abi.ts`
    public static let opLayoutSetF32: Int32 = 0x20
    public static let opLayoutSetI32: Int32 = 0x21
    public static let opLayoutSetEdgesF32: Int32 = 0x22
    public static let opLayoutResetStyle: Int32 = 0x23
    public static let opLayoutSetStr: Int32 = 0x24
    public static let opApplyCssBlock: Int32 = 0x25

    // Canonical host opcodes (0x60..0x69) matching `packages/runtime/kernel/src/abi.ts`
    public static let opHostSetBgColor: Int32 = 0x60
    public static let opHostSetOpacity: Int32 = 0x61
    public static let opHostSetVisibility: Int32 = 0x62
    public static let opHostSetClip: Int32 = 0x63
    public static let opHostSetA11yI32: Int32 = 0x64
    public static let opHostSetA11yStr: Int32 = 0x65
    public static let opHostAdoptView: Int32 = 0x66
    public static let opHostSetTransform: Int32 = 0x67
    public static let opHostAnimSubmit: Int32 = 0x68
    public static let opHostAnimControl: Int32 = 0x69

    // Widget gesture opcode & prop IDs matching `NsAndroidRuntime.kt`
    public static let opWidgetGestures: Int32 = 0xA8
    private static let gesturePropEnable: Int32 = 1
    private static let gesturePropDisable: Int32 = 2
    private static let cmdFlagSlabPayload: Int32 = 0x01

    public weak var rootContainer: UIView?
    public weak var uiEventListener: NsIOSUiEventListener?

    private var backends: [Int32: NsIOSLayoutBackend] = [:]
    private var widgetPlugins: [Int32: NsIOSWidgetPlugin] = [:]
    private var pluginByNodeId: [Int32: NsIOSWidgetPlugin] = [:]
    private var defaultBackendId: Int32 = 0
    private var viewsByNodeId: [Int32: UIView] = [:]
    private var backendByNodeId: [Int32: NsIOSLayoutBackend] = [:]
    private var parkedHostedViews: [Int32: UIView] = [:]
    private var adoptedPlaceholders: [Int32: UIView] = [:]
    private var nextHostedViewHandle: Int32 = 1
    private var rootNodeId: Int32 = 0

    public lazy var animationEngine: NsIOSAnimationEngine = NsIOSAnimationEngine(host: self)
    public lazy var gestureCoordinator: NsIOSGestureCoordinator = NsIOSGestureCoordinator(host: self)

    public func registerWidgetPlugin(_ plugin: NsIOSWidgetPlugin) {
        widgetPlugins[plugin.widgetOpcode] = plugin
    }

    /// Parks an externally-created `UIView` and returns a positive handle for `HOST_ADOPT_VIEW (0x66)`.
    public func registerHostedView(_ view: UIView) -> Int32 {
        let handle = nextHostedViewHandle
        nextHostedViewHandle = (nextHostedViewHandle == Int32.max) ? 1 : (nextHostedViewHandle + 1)
        parkedHostedViews[handle] = view
        return handle
    }

    public func unregisterHostedView(_ handle: Int32) {
        parkedHostedViews.removeValue(forKey: handle)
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
        let removedView = viewsByNodeId.removeValue(forKey: nodeId)
        backendByNodeId.removeValue(forKey: nodeId)
        adoptedPlaceholders.removeValue(forKey: nodeId)
        if let plugin = pluginByNodeId.removeValue(forKey: nodeId) {
            plugin.destroyView(nodeId: nodeId)
        }
        removedView?.removeFromSuperview()
        animationEngine.onNodeDestroyed(nodeId)
        gestureCoordinator.removeGestures(forNode: nodeId)
        if rootNodeId == nodeId {
            rootNodeId = 0
        }
    }

    public func applyTransform(_ view: UIView, propId: Int32, value: Float, unit: Int32) {
        animationEngine.applyTransform(view, propId: propId, value: value, unit: unit)
    }

    public func resetTransform(_ view: UIView) {
        animationEngine.applyTransform(view, propId: NsIOSAnimationEngine.transformReset, value: 0, unit: 0)
    }

    public func adoptView(_ nodeId: Int32, view: UIView) {
        replaceNodeView(nodeId, with: view, storePlaceholder: true)
    }

    public func enableTapEvent(_ nodeId: Int32) {
        guard let view = viewsByNodeId[nodeId] else { return }
        gestureCoordinator.setTapEnabled(true, forNode: nodeId, on: view)
    }

    public func disableTapEvent(_ nodeId: Int32) {
        guard let view = viewsByNodeId[nodeId] else { return }
        gestureCoordinator.setTapEnabled(false, forNode: nodeId, on: view)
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
            for i in 0..<count {
                let byteOffset = i * 16
                let word0 = UInt32(littleEndian: cmdRaw.loadUnaligned(fromByteOffset: byteOffset, as: UInt32.self))
                let word1 = UInt32(littleEndian: cmdRaw.loadUnaligned(fromByteOffset: byteOffset + 4, as: UInt32.self))
                let word2 = UInt32(littleEndian: cmdRaw.loadUnaligned(fromByteOffset: byteOffset + 8, as: UInt32.self))
                let word3 = UInt32(littleEndian: cmdRaw.loadUnaligned(fromByteOffset: byteOffset + 12, as: UInt32.self))

                let opcode = Int32(word0 & 0xFF)
                let flags = Int32((word0 >> 8) & 0xFF)
                let propId = Int32((word0 >> 16) & 0xFFFF)
                let nodeId = Int32(bitPattern: word1)
                let arg0 = Int32(bitPattern: word2)
                let arg1 = Int32(bitPattern: word3)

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
        let len = Int(length)
        guard start <= slab.count - len else { return "" }
        return String(data: slab.subdata(in: start..<(start + len)), encoding: .utf8) ?? ""
    }

    private func teardownExistingNodeIfNeeded(_ nodeId: Int32) {
        guard viewsByNodeId[nodeId] != nil || backendByNodeId[nodeId] != nil || pluginByNodeId[nodeId] != nil else {
            return
        }
        backendByNodeId[nodeId]?.destroyNode(nodeId)
        unregisterNativeView(nodeId)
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
        case Self.opNoop:
            break
        case Self.opCreateNode:
            guard nodeId != 0 else { return }
            teardownExistingNodeIfNeeded(nodeId)
            let widgetOpcode = arg0 & 0xFF
            let backendHint = arg1 & 0xFF
            if let plugin = widgetPlugins[widgetOpcode] {
                let view = plugin.createView(nodeId: nodeId, host: self)
                viewsByNodeId[nodeId] = view
                pluginByNodeId[nodeId] = plugin
            } else if let backend = resolveBackend(forOpcode: widgetOpcode, hintBackendId: backendHint),
                      let view = backend.createNode(nodeId, widgetOpcode: widgetOpcode) {
                viewsByNodeId[nodeId] = view
                backendByNodeId[nodeId] = backend
            }
        case Self.opDestroyNode:
            backendByNodeId[nodeId]?.destroyNode(nodeId)
            unregisterNativeView(nodeId)
        case Self.opAppendChild:
            let childId = arg0
            if let backend = backendByNodeId[nodeId] {
                _ = backend.attachChild(parentId: nodeId, childId: childId, index: -1)
            } else if let parent = viewsByNodeId[nodeId], let child = viewsByNodeId[childId], parent !== child {
                child.removeFromSuperview()
                parent.addSubview(child)
            }
        case Self.opInsertBefore:
            let childId = arg0
            let anchorId = arg1
            let targetIndex: Int32
            if anchorId != 0,
               let parent = viewsByNodeId[nodeId],
               let anchor = viewsByNodeId[anchorId],
               let idx = parent.subviews.firstIndex(of: anchor) {
                targetIndex = Int32(idx)
            } else {
                targetIndex = -1
            }
            if let backend = backendByNodeId[nodeId] {
                _ = backend.attachChild(parentId: nodeId, childId: childId, index: targetIndex)
            } else if let parent = viewsByNodeId[nodeId], let child = viewsByNodeId[childId], parent !== child {
                child.removeFromSuperview()
                if targetIndex >= 0 && Int(targetIndex) <= parent.subviews.count {
                    parent.insertSubview(child, at: Int(targetIndex))
                } else {
                    parent.addSubview(child)
                }
            }
        case Self.opRemoveChild:
            let childId = arg0
            if let backend = backendByNodeId[nodeId] {
                _ = backend.detachChild(parentId: nodeId, childId: childId)
            } else if let parent = viewsByNodeId[nodeId],
                      let child = viewsByNodeId[childId],
                      child.superview === parent {
                child.removeFromSuperview()
            }
        case Self.opSetRoot:
            rootNodeId = nodeId
            if let container = rootContainer, let rootView = viewsByNodeId[nodeId] {
                mountRootView(rootView, in: container)
            }
        case Self.opMarkDirty:
            if let view = viewsByNodeId[nodeId] {
                view.setNeedsLayout()
                view.superview?.setNeedsLayout()
            }
        case Self.opComputeLayout:
            let targetRoot = nodeId != 0 ? nodeId : rootNodeId
            let availW = Float(bitPattern: UInt32(bitPattern: arg0))
            let availH = Float(bitPattern: UInt32(bitPattern: arg1))
            if let backend = backendByNodeId[targetRoot] {
                backend.computeLayout(targetRoot, availableWidth: availW, availableHeight: availH)
            } else if let rootView = viewsByNodeId[targetRoot] {
                if availW.isFinite && availW > 0 && availH.isFinite && availH > 0 {
                    rootView.frame = CGRect(x: rootView.frame.origin.x, y: rootView.frame.origin.y, width: CGFloat(availW), height: CGFloat(availH))
                }
                rootView.setNeedsLayout()
                rootView.layoutIfNeeded()
            }
        case Self.opCreateDynamic:
            guard nodeId != 0 else { return }
            teardownExistingNodeIfNeeded(nodeId)
            let widgetTypeId = propId
            let backendHint = arg0 & 0xFF
            if let plugin = widgetPlugins[widgetTypeId] {
                let view = plugin.createView(nodeId: nodeId, host: self)
                viewsByNodeId[nodeId] = view
                pluginByNodeId[nodeId] = plugin
            } else if let backend = resolveBackend(forOpcode: 0xFF, hintBackendId: backendHint),
                      let view = backend.createNode(nodeId, widgetOpcode: widgetTypeId) {
                viewsByNodeId[nodeId] = view
                backendByNodeId[nodeId] = backend
            }
        case Self.opSetPropI32:
            if let plugin = pluginByNodeId[nodeId] {
                plugin.setPropI32(nodeId: nodeId, propId: propId, value: arg0)
            } else {
                backendByNodeId[nodeId]?.setPropI32(nodeId, propId: propId, value: arg0)
            }
        case Self.opSetPropF32:
            let fVal = Float(bitPattern: UInt32(bitPattern: arg0))
            if let plugin = pluginByNodeId[nodeId] {
                plugin.setPropF32(nodeId: nodeId, propId: propId, value: fVal, unit: arg1)
            } else {
                backendByNodeId[nodeId]?.setPropF32(nodeId, propId: propId, value: fVal, unit: arg1)
            }
        case Self.opSetPropStr:
            let str = decodeSlabString(slab, offset: arg0, length: arg1)
            if let plugin = pluginByNodeId[nodeId] {
                plugin.setPropStr(nodeId: nodeId, propId: propId, value: str)
            } else {
                backendByNodeId[nodeId]?.setPropStr(nodeId, propId: propId, value: str)
            }
        case Self.opLayoutSetF32:
            let fVal = Float(bitPattern: UInt32(bitPattern: arg0))
            backendByNodeId[nodeId]?.setLayoutF32(nodeId, propId: propId, value: fVal, unit: arg1)
        case Self.opLayoutSetI32:
            backendByNodeId[nodeId]?.setLayoutI32(nodeId, propId: propId, value: arg0)
        case Self.opLayoutSetEdgesF32:
            let fVal = Float(bitPattern: UInt32(bitPattern: arg0))
            let edgeMask = arg1 & 0x0F
            let unit = (arg1 >> 4) & 0x0F
            backendByNodeId[nodeId]?.setLayoutEdgesF32(nodeId, propId: propId, edgeMask: edgeMask, value: fVal, unit: unit)
        case Self.opLayoutResetStyle:
            backendByNodeId[nodeId]?.resetStyle(nodeId)
        case Self.opLayoutSetStr:
            let str = decodeSlabString(slab, offset: arg0, length: arg1)
            backendByNodeId[nodeId]?.setLayoutStr(nodeId, propId: propId, value: str)
        case Self.opApplyCssBlock:
            let css = decodeSlabString(slab, offset: arg0, length: arg1)
            backendByNodeId[nodeId]?.applyCssBlock(nodeId, css: css)
        case Self.opHostSetBgColor:
            if let backend = backendByNodeId[nodeId], backend.setHostBgColor(nodeId, colorArgb: arg0) {
                break
            }
            viewsByNodeId[nodeId]?.backgroundColor = colorFromArgb(arg0)
        case Self.opHostSetOpacity:
            if let view = viewsByNodeId[nodeId] {
                let rawAlpha = Float(bitPattern: UInt32(bitPattern: arg0))
                if rawAlpha.isFinite {
                    view.alpha = CGFloat(max(0, min(1, rawAlpha)))
                }
            }
        case Self.opHostSetVisibility:
            if let backend = backendByNodeId[nodeId], backend.setHostVisibility(nodeId, visibility: arg0) {
                break
            }
            if let view = viewsByNodeId[nodeId] {
                view.isHidden = (arg0 != 0)
            }
        case Self.opHostSetClip:
            let clip = (arg0 != 0)
            if let backend = backendByNodeId[nodeId], backend.setHostClip(nodeId, clip: clip) {
                break
            }
            viewsByNodeId[nodeId]?.clipsToBounds = clip
        case Self.opHostSetA11yI32:
            if let view = viewsByNodeId[nodeId] {
                applyA11yI32(view, propId: propId, value: arg0)
            }
        case Self.opHostSetA11yStr:
            if let view = viewsByNodeId[nodeId] {
                let str = decodeSlabString(slab, offset: arg0, length: arg1)
                applyA11yStr(view, propId: propId, value: str)
            }
        case Self.opHostAdoptView:
            handleHostAdoptView(nodeId: nodeId, handle: arg0)
        case Self.opHostSetTransform:
            if let view = viewsByNodeId[nodeId] {
                let fVal = Float(bitPattern: UInt32(bitPattern: arg0))
                animationEngine.applyTransform(view, propId: propId, value: fVal, unit: arg1)
            }
        case Self.opHostAnimSubmit:
            _ = animationEngine.submitBinary(nodeId: nodeId, slab: slab, offset: arg0, length: arg1)
        case Self.opHostAnimControl:
            animationEngine.control(nodeId: nodeId, controlOp: propId, animId: arg0, arg1: arg1)
        default:
            if opcode >= 0xA0 && opcode <= 0xFF {
                dispatchWidgetOpcode(opcode: opcode, flags: flags, propId: propId, nodeId: nodeId, arg0: arg0, arg1: arg1, slab: slab)
            }
        }
    }

    private func dispatchWidgetOpcode(
        opcode: Int32,
        flags: Int32,
        propId: Int32,
        nodeId: Int32,
        arg0: Int32,
        arg1: Int32,
        slab: Data
    ) {
        if opcode == Self.opWidgetGestures {
            guard let view = viewsByNodeId[nodeId] else { return }
            if propId == Self.gesturePropEnable {
                gestureCoordinator.enableGestureType(arg0, forNode: nodeId, on: view)
            } else if propId == Self.gesturePropDisable {
                gestureCoordinator.disableGestureType(arg0, forNode: nodeId, on: view)
            }
            return
        }
        if (flags & Self.cmdFlagSlabPayload) != 0 {
            let str = decodeSlabString(slab, offset: arg0, length: arg1)
            if let plugin = pluginByNodeId[nodeId] {
                plugin.setPropStr(nodeId: nodeId, propId: propId, value: str)
            } else {
                backendByNodeId[nodeId]?.setPropStr(nodeId, propId: propId, value: str)
            }
            return
        }
        if let plugin = pluginByNodeId[nodeId] {
            plugin.setPropI32(nodeId: nodeId, propId: propId, value: arg0)
        } else {
            backendByNodeId[nodeId]?.dispatchWidgetProp(nodeId, opcode: opcode, propId: propId, arg0: arg0, arg1: arg1)
        }
    }

    private func handleHostAdoptView(nodeId: Int32, handle: Int32) {
        if handle == 0 {
            guard let placeholder = adoptedPlaceholders.removeValue(forKey: nodeId) else { return }
            replaceNodeView(nodeId, with: placeholder, storePlaceholder: false)
            return
        }
        guard let hosted = parkedHostedViews.removeValue(forKey: handle) else { return }
        replaceNodeView(nodeId, with: hosted, storePlaceholder: true)
    }

    private func replaceNodeView(_ nodeId: Int32, with newView: UIView, storePlaceholder: Bool) {
        let oldView = viewsByNodeId[nodeId]
        guard oldView !== newView else { return }
        if storePlaceholder, let old = oldView, adoptedPlaceholders[nodeId] == nil {
            adoptedPlaceholders[nodeId] = old
        }
        let parent = oldView?.superview
        let insertIndex = (oldView != nil && parent != nil) ? parent?.subviews.firstIndex(of: oldView!) : nil
        let frame = oldView?.frame ?? newView.frame

        oldView?.removeFromSuperview()
        newView.removeFromSuperview()
        newView.frame = frame

        if let parent = parent {
            if let idx = insertIndex, idx >= 0 && idx <= parent.subviews.count {
                parent.insertSubview(newView, at: idx)
            } else {
                parent.addSubview(newView)
            }
            parent.setNeedsLayout()
        }
        viewsByNodeId[nodeId] = newView
        gestureCoordinator.reattachGestures(forNode: nodeId, on: newView)
        if rootNodeId == nodeId, let container = rootContainer {
            mountRootView(newView, in: container)
        }
    }

    private func applyA11yI32(_ view: UIView, propId: Int32, value: Int32) {
        switch propId {
        case 1: // ENABLED
            view.isAccessibilityElement = (value != 0)
        case 2: // HIDDEN
            view.accessibilityElementsHidden = (value != 0)
        case 3: // ROLE
            var traits = view.accessibilityTraits
            traits.remove([.button, .link, .header, .image, .searchField, .summaryElement, .staticText, .adjustable, .playsSound, .keyboardKey])
            switch value {
            case 1, 5, 13: traits.insert(.button)
            case 2: traits.insert(.link)
            case 3: traits.insert(.header)
            case 4: traits.insert(.image)
            case 6: traits.insert(.searchField)
            case 7: traits.insert(.summaryElement)
            case 8: traits.insert(.staticText)
            case 9: traits.insert(.adjustable)
            case 16: traits.insert(.playsSound)
            case 17: traits.insert(.keyboardKey)
            default: break
            }
            view.accessibilityTraits = traits
        case 4: // STATE
            var traits = view.accessibilityTraits
            traits.remove([.selected, .notEnabled])
            if value == 1 || value == 2 {
                traits.insert(.selected)
            } else if value == 4 {
                traits.insert(.notEnabled)
            }
            view.accessibilityTraits = traits
        case 6: // HEADING
            if value != 0 {
                view.accessibilityTraits.insert(.header)
            } else {
                view.accessibilityTraits.remove(.header)
            }
        default:
            break
        }
    }

    private func applyA11yStr(_ view: UIView, propId: Int32, value: String) {
        let nonEmpty = value.isEmpty ? nil : value
        switch propId {
        case 10: view.accessibilityLabel = nonEmpty
        case 11: view.accessibilityHint = nonEmpty
        case 12: view.accessibilityValue = nonEmpty
        case 13: view.accessibilityIdentifier = nonEmpty
        default: break
        }
    }

    private func colorFromArgb(_ argb: Int32) -> UIColor {
        let u = UInt32(bitPattern: argb)
        let a = CGFloat((u >> 24) & 0xFF) / 255.0
        let r = CGFloat((u >> 16) & 0xFF) / 255.0
        let g = CGFloat((u >> 8) & 0xFF) / 255.0
        let b = CGFloat(u & 0xFF) / 255.0
        return UIColor(red: r, green: g, blue: b, alpha: a)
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
        let backendSnapshot = backendByNodeId
        let pluginSnapshot = pluginByNodeId
        for (id, backend) in backendSnapshot {
            backend.destroyNode(id)
        }
        for (id, plugin) in pluginSnapshot {
            plugin.destroyView(nodeId: id)
        }
        animationEngine.cancelAll()
        gestureCoordinator.removeAllGestures()
        pluginByNodeId.removeAll()
        viewsByNodeId.removeAll()
        backendByNodeId.removeAll()
        parkedHostedViews.removeAll()
        adoptedPlaceholders.removeAll()
        rootNodeId = 0
    }
}

/// Cancellable handle carrying a per-request `UUID` token for bounded remote image fetches.
public final class NsIOSImageFetchHandle: NSObject {
    public let token: UUID
    private weak var task: URLSessionDataTask?
    private let onCancel: () -> Void
    fileprivate init(token: UUID, task: URLSessionDataTask, onCancel: @escaping () -> Void) {
        self.token = token; self.task = task; self.onCancel = onCancel; super.init()
    }
    public func cancel() { onCancel(); task?.cancel() }
}

/// Streaming `URLSessionDataDelegate` image fetcher with hard accumulated-byte limits
/// (enforced on chunked transfers with no `Content-Length`), pre-decode ImageIO pixel
/// dimension bounds (`<= 8192x8192`, `<= 64MP`), and overflow-safe cache byte-cost math.
public final class NsIOSBoundedImageFetcher: NSObject {
    public static let defaultMaxResponseBytes: Int = 25 * 1024 * 1024
    public static let maxPixelDimension: Int = 8192
    public static let maxPixelCount: Int = 64 * 1024 * 1024
    public static let shared = NsIOSBoundedImageFetcher()

    private final class TaskEntry {
        let token: UUID; let maxBytes: Int; var data = Data(); var exceeded = false
        let completion: (UIImage?, UUID) -> Void
        init(token: UUID, maxBytes: Int, completion: @escaping (UIImage?, UUID) -> Void) {
            self.token = token; self.maxBytes = maxBytes; self.completion = completion
        }
    }

    private final class StreamingDelegate: NSObject, URLSessionDataDelegate {
        private let lock = NSLock()
        private var entries: [Int: TaskEntry] = [:]
        func register(taskId: Int, token: UUID, maxBytes: Int, completion: @escaping (UIImage?, UUID) -> Void) {
            lock.lock(); entries[taskId] = TaskEntry(token: token, maxBytes: maxBytes, completion: completion); lock.unlock()
        }
        func remove(taskId: Int) { lock.lock(); entries.removeValue(forKey: taskId); lock.unlock() }

        func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse, completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
            lock.lock(); let entry = entries[dataTask.taskIdentifier]; lock.unlock()
            guard let entry = entry, let http = response as? HTTPURLResponse,
                  (200...299).contains(http.statusCode),
                  http.expectedContentLength < 0 || http.expectedContentLength <= Int64(entry.maxBytes) else {
                remove(taskId: dataTask.taskIdentifier); completionHandler(.cancel); return
            }
            completionHandler(.allow)
        }

        func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
            var shouldCancel = false
            lock.lock()
            if let entry = entries[dataTask.taskIdentifier] {
                if entry.exceeded || data.count > entry.maxBytes || entry.data.count > entry.maxBytes - data.count {
                    entry.exceeded = true; entry.data.removeAll(keepingCapacity: false)
                    entries.removeValue(forKey: dataTask.taskIdentifier); shouldCancel = true
                } else {
                    entry.data.append(data)
                }
            }
            lock.unlock()
            if shouldCancel { dataTask.cancel() }
        }

        func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
            lock.lock(); let entry = entries.removeValue(forKey: task.taskIdentifier); lock.unlock()
            guard let entry = entry else { return }
            let image = (error == nil && !entry.exceeded)
                ? NsIOSBoundedImageFetcher.decodeValidatedImage(entry.data, maxBytes: entry.maxBytes)
                : nil
            entry.completion(image, entry.token)
        }
    }

    private let defaultMaxBytes: Int
    private let delegate = StreamingDelegate()
    private let session: URLSession

    public init(configuration: URLSessionConfiguration = .default, maxBytes: Int = NsIOSBoundedImageFetcher.defaultMaxResponseBytes) {
        self.defaultMaxBytes = max(1, maxBytes)
        self.session = URLSession(configuration: configuration, delegate: delegate, delegateQueue: nil)
        super.init()
    }
    deinit { session.invalidateAndCancel() }

    public static func decodeValidatedImage(_ data: Data, maxBytes: Int = defaultMaxResponseBytes, maxDimension: Int = maxPixelDimension, maxPixels: Int = maxPixelCount) -> UIImage? {
        guard !data.isEmpty, data.count <= maxBytes else { return nil }
        #if canImport(ImageIO)
        let opts = [kCGImageSourceShouldCache: false] as CFDictionary
        guard let src = CGImageSourceCreateWithData(data as CFData, opts),
              let props = CGImageSourceCopyPropertiesAtIndex(src, 0, opts) as? [CFString: Any],
              let w = (props[kCGImagePropertyPixelWidth] as? NSNumber)?.intValue,
              let h = (props[kCGImagePropertyPixelHeight] as? NSNumber)?.intValue,
              w > 0, h > 0, w <= maxDimension, h <= maxDimension else { return nil }
        let (pixels, overflow) = w.multipliedReportingOverflow(by: h)
        guard !overflow, pixels <= maxPixels else { return nil }
        #endif
        return UIImage(data: data)
    }

    public static func safeImageCost(_ image: UIImage) -> Int {
        let w = Double(image.size.width), h = Double(image.size.height), s = Double(image.scale)
        guard w.isFinite, h.isFinite, s.isFinite, w > 0, h > 0, s > 0 else { return 0 }
        let raw = w * h * s * s * 4.0
        return (!raw.isFinite || raw >= Double(Int.max)) ? Int.max : max(0, Int(raw))
    }

    public func fetchImage(url: URL, maxBytes: Int? = nil, token: UUID = UUID(), completion: @escaping (UIImage?, UUID) -> Void) -> NsIOSImageFetchHandle {
        let limit = max(1, maxBytes ?? defaultMaxBytes)
        let task = session.dataTask(with: url)
        let taskId = task.taskIdentifier
        delegate.register(taskId: taskId, token: token, maxBytes: limit, completion: completion)
        let handle = NsIOSImageFetchHandle(token: token, task: task) { [weak delegate] in delegate?.remove(taskId: taskId) }
        task.resume()
        return handle
    }

    public func clearCache() { session.configuration.urlCache?.removeAllCachedResponses() }
}
#endif
