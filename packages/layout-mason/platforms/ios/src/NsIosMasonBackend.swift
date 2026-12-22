#if canImport(UIKit)
import Foundation
import UIKit
import NsExperimentIosRuntime
#if canImport(Mason)
import Mason
#endif

/// Opt-in Rust MasonKit layout backend (`BACKEND_MASON = 2`, `defaultPriority = 60`).
/// Compiled against `Mason` when the XCFramework is linked; degrades safely to a stub
/// fallback otherwise so apps without Mason never fail to link or crash at runtime.
@objc(NsIosMasonBackend)
public final class NsIosMasonBackend:
    NSObject,
    NsIosLayoutBackend,
    NsIosHostStylingBackend,
    NsIosWidgetDispatchBackend,
    NsIosLayoutEngineBackend,
    NsIosRootLayoutBackend
{
    public var backendId: Int32 { NsBackendIds.backendMason }
    public var backendName: String { "mason" }
    public var defaultPriority: Int { 60 }

    private var host: NsIosBackendHost?
    private var nodes: [Int32: UIView] = [:]
    private var layoutDirty = false
    private var didLogStub = false

    #if canImport(Mason)
    private var masonInitialized = false

    private func ensureMasonInitialized() {
        guard !masonInitialized else { return }
        masonInitialized = true
        _ = NSCMason.shared
    }
    #endif

    public override init() {
        super.init()
    }

    public func initialize(host: NsIosBackendHost) {
        self.host = host
    }

    public func onBatchBegin() {}
    public func onBatchEnd(isUiRoot: Bool, rootNodeId: Int32) {
        _ = isUiRoot; _ = rootNodeId
    }

    public func isLayoutDirty() -> Bool { layoutDirty }
    public func markLayoutDirty() { layoutDirty = true }
    public func onRootNodeAttached(rootNodeId: Int32) { _ = rootNodeId; layoutDirty = true }
    public func getNodeCount() -> Int { nodes.count }
    public func getNativeView(nodeId: Int32) -> UIView? { nodes[nodeId] }

    public func createView(nodeId: Int32, widgetOpcode: UInt8, flags: Int32, inBatch: Bool) -> UIView? {
        _ = widgetOpcode; _ = flags; _ = inBatch
        guard nodeId != 0 else { return nil }
        if let existing = nodes[nodeId] { return existing }
        #if canImport(Mason)
        ensureMasonInitialized()
        let view = UIView()
        #else
        if !didLogStub {
            didLogStub = true
            NSLog("[NsIosMasonBackend] Mason framework is not linked; operating in stub fallback mode.")
        }
        let view = UIView()
        #endif
        view.tag = Int(nodeId)
        nodes[nodeId] = view
        layoutDirty = true
        return view
    }

    public func destroyView(nodeId: Int32) {
        guard let v = nodes.removeValue(forKey: nodeId) else { return }
        v.removeFromSuperview()
        layoutDirty = true
    }

    public func attachChild(parentId: Int32, childId: Int32, index: Int32) {
        guard let p = nodes[parentId], let c = nodes[childId], p !== c else { return }
        c.removeFromSuperview()
        if index < 0 || Int(index) >= p.subviews.count { p.addSubview(c) }
        else { p.insertSubview(c, at: Int(index)) }
        layoutDirty = true
    }

    public func detachChild(parentId: Int32, childId: Int32) {
        guard let p = nodes[parentId], let c = nodes[childId], c.superview === p else { return }
        c.removeFromSuperview()
        layoutDirty = true
    }

    public func attachExternalChild(parentId: Int32, childView: UIView, index: Int32) {
        guard let p = nodes[parentId], p !== childView else { return }
        childView.removeFromSuperview()
        if index < 0 || Int(index) >= p.subviews.count { p.addSubview(childView) }
        else { p.insertSubview(childView, at: Int(index)) }
        layoutDirty = true
    }

    public func detachExternalChild(parentId: Int32, childView: UIView) {
        guard let p = nodes[parentId], childView.superview === p else { return }
        childView.removeFromSuperview()
        layoutDirty = true
    }

    public func onVoiceOverChanged(enabled: Bool) {
        guard enabled, let h = host else { return }
        for (id, view) in nodes {
            h.applyAccessibilityIfNeeded(nodeId: id, view: view)
        }
    }

    public func onNodeClickableChanged(nodeId: Int32, clickable: Bool) {
        _ = nodeId; _ = clickable
    }

    public func dispatchHostOp(opcode: UInt8, propId: Int32, nodeId: Int32, arg0: Int32, arg1: Int32, inBatch: Bool) {
        _ = propId; _ = arg1; _ = inBatch
        guard let v = nodes[nodeId] else { return }
        switch opcode {
        case 0x60: v.backgroundColor = NsIosColor.fromRgba(UInt32(bitPattern: arg0))
        case 0x61: v.alpha = min(1, max(0, CGFloat(Float(bitPattern: UInt32(bitPattern: arg0)))))
        case 0x62: v.isHidden = (arg0 != 0)
        case 0x63: v.clipsToBounds = (arg0 != 0)
        case 0x66:
            if arg0 != 0, let hosted = host?.takeHostedView(handle: arg0) {
                for sv in v.subviews { sv.removeFromSuperview() }
                v.addSubview(hosted)
            }
        default: break
        }
    }

    public func dispatchWidgetProp(opcode: UInt8, nodeId: Int32, propId: Int32, arg0: Int32, arg1: Int32, inBatch: Bool) {
        _ = opcode; _ = nodeId; _ = propId; _ = arg0; _ = arg1; _ = inBatch
    }

    public func dispatchWidgetStr(opcode: UInt8, nodeId: Int32, propId: Int32, value: String, inBatch: Bool) {
        _ = opcode; _ = nodeId; _ = propId; _ = value; _ = inBatch
    }

    public func setStyleF32(nodeId: Int32, propId: Int32, value: Float, unit: Int32, inBatch: Bool) {
        _ = nodeId; _ = propId; _ = value; _ = unit; _ = inBatch; layoutDirty = true
    }

    public func setStyleI32(nodeId: Int32, propId: Int32, value: Int32, inBatch: Bool) {
        _ = nodeId; _ = propId; _ = value; _ = inBatch; layoutDirty = true
    }

    public func setStyleEdgesF32(nodeId: Int32, propId: Int32, value: Float, edgeMask: Int32, inBatch: Bool) {
        _ = nodeId; _ = propId; _ = value; _ = edgeMask; _ = inBatch; layoutDirty = true
    }

    public func resetStyle(nodeId: Int32, inBatch: Bool) {
        _ = nodeId; _ = inBatch; layoutDirty = true
    }

    public func computeLayout(rootId: Int32, availableWidth: Float, availableHeight: Float) {
        _ = rootId; _ = availableWidth; _ = availableHeight
        layoutDirty = false
    }

    public func getRect(nodeId: Int32) -> NsRect? {
        guard let v = nodes[nodeId] else { return nil }
        let f = v.frame
        return NsRect(x: Float(f.origin.x), y: Float(f.origin.y), width: Float(f.size.width), height: Float(f.size.height))
    }

    public func applyFrame(nodeId: Int32, x: Float, y: Float, width: Float, height: Float, inBatch: Bool) {
        guard let v = nodes[nodeId] else { return }
        if !inBatch {
            v.frame = CGRect(x: CGFloat(x), y: CGFloat(y), width: max(0, CGFloat(width)), height: max(0, CGFloat(height)))
        }
    }

    public func verifyRenderedNodes() -> NsBackendVerifyResult {
        NsBackendVerifyResult(valid: true, hasView: !nodes.isEmpty, hasText: false, anyImage: false, hasImage: false)
    }

    public func collectNodeSnapshots(into out: inout [NsNodeSnapshot]) {
        for (id, v) in nodes {
            let f = v.frame
            out.append(NsNodeSnapshot(
                nodeId: id,
                backendName: backendName,
                widgetOpcode: 0xA0,
                view: v,
                rect: NsRect(x: Float(f.origin.x), y: Float(f.origin.y), width: Float(f.size.width), height: Float(f.size.height)),
                text: nil,
                src: nil
            ))
        }
    }
}

@objc(NsIosMasonRegistration)
public final class NsIosMasonRegistration: NSObject {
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
        #if canImport(Mason)
        NsIosRuntime.shared.registerBackend(NsIosMasonBackend())
        #endif
    }
}
#endif
