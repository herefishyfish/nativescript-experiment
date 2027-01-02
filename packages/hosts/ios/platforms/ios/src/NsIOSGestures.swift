//
//  NsIOSGestures.swift
//  @ns-experiment/host-ios
//
//  Unified UIKit gesture recognizer manager and `NsIOSWidgetPlugin` protocol matching
//  Android's gesture mask & SPI widget plugin model.
//

import Foundation
#if canImport(UIKit)
import UIKit

/// Pluggable iOS widget plugin protocol (implemented by `@ns-experiment/widget-collection-view-ios`,
/// `@ns-experiment/widget-navigation`, `@ns-experiment/widget-media`, `@ns-experiment/image-cache`).
public protocol NsIOSWidgetPlugin: AnyObject {
    var widgetName: String { get }
    var widgetOpcode: Int32 { get }
    func createView(nodeId: Int32, host: NsIOSHostContext) -> UIView
    func destroyView(nodeId: Int32)
    func setPropI32(nodeId: Int32, propId: Int32, value: Int32)
    func setPropF32(nodeId: Int32, propId: Int32, value: Float, unit: Int32)
    func setPropStr(nodeId: Int32, propId: Int32, value: String)
}

public extension NsIOSWidgetPlugin {
    func destroyView(nodeId: Int32) {}
    func setPropI32(nodeId: Int32, propId: Int32, value: Int32) {}
    func setPropF32(nodeId: Int32, propId: Int32, value: Float, unit: Int32) {}
    func setPropStr(nodeId: Int32, propId: Int32, value: String) {}
}

/// Bitmask matching `@ns-experiment/widget-gestures` / Android `NsAndroidRuntime.kt`.
public struct NsIOSGestureMask: OptionSet {
    public let rawValue: Int32
    public init(rawValue: Int32) { self.rawValue = rawValue }

    public static let tap        = NsIOSGestureMask(rawValue: 1 << 0)
    public static let doubleTap  = NsIOSGestureMask(rawValue: 1 << 1)
    public static let longPress  = NsIOSGestureMask(rawValue: 1 << 2)
    public static let pan        = NsIOSGestureMask(rawValue: 1 << 3)
    public static let swipe      = NsIOSGestureMask(rawValue: 1 << 4)
    public static let pinch      = NsIOSGestureMask(rawValue: 1 << 5)
    public static let rotation   = NsIOSGestureMask(rawValue: 1 << 6)
}

/// Attaches and coordinates native UIKit gesture recognizers per nodeId and forwards
/// normalized JSON payloads (`deltaX`, `deltaY`, `state`, `direction`, `scale`, `rotation`)
/// back through `NsIOSHostContext.emitValueEvent`.
public final class NsIOSGestureCoordinator: NSObject {
    /// Canonical gesture state codes matching `NsAndroidRuntime.kt` (`BEGAN=0..CANCELLED=3`).
    public static let stateBegan: Int = 0
    public static let stateChanged: Int = 1
    public static let stateEnded: Int = 2
    public static let stateCancelled: Int = 3

    private weak var host: NsIOSHostContext?
    private var recognizersByNode: [Int32: [UIGestureRecognizer]] = [:]
    private var explicitMasksByNode: [Int32: NsIOSGestureMask] = [:]
    private var tapEnabledNodes = Set<Int32>()

    public init(host: NsIOSHostContext) {
        self.host = host
        super.init()
    }

    /// Sets the explicit gesture mask for a node while deduplicating tap recognizers
    /// with any tap listener registered via `setTapEnabled(_:forNode:on:)`.
    public func setGestureMask(_ mask: NsIOSGestureMask, forNode nodeId: Int32, on view: UIView) {
        if mask.isEmpty {
            explicitMasksByNode.removeValue(forKey: nodeId)
        } else {
            explicitMasksByNode[nodeId] = mask
        }
        rebuildRecognizers(forNode: nodeId, on: view)
    }

    /// Enables or disables single-tap emission for a node through the shared coordinator,
    /// guaranteeing at most one single-tap recognizer per view.
    public func setTapEnabled(_ enabled: Bool, forNode nodeId: Int32, on view: UIView) {
        if enabled {
            tapEnabledNodes.insert(nodeId)
        } else {
            tapEnabledNodes.remove(nodeId)
        }
        rebuildRecognizers(forNode: nodeId, on: view)
    }

    /// Enables a single gesture bit matching `OP_WIDGET_GESTURES` (`GESTURE_PROP_ENABLE = 1`).
    public func enableGestureType(_ gestureType: Int32, forNode nodeId: Int32, on view: UIView) {
        guard let bit = maskForGestureType(gestureType) else { return }
        var mask = explicitMasksByNode[nodeId] ?? []
        mask.insert(bit)
        explicitMasksByNode[nodeId] = mask
        rebuildRecognizers(forNode: nodeId, on: view)
    }

    /// Disables a single gesture bit matching `OP_WIDGET_GESTURES` (`GESTURE_PROP_DISABLE = 2`).
    public func disableGestureType(_ gestureType: Int32, forNode nodeId: Int32, on view: UIView) {
        guard let bit = maskForGestureType(gestureType) else { return }
        var mask = explicitMasksByNode[nodeId] ?? []
        mask.remove(bit)
        if mask.isEmpty {
            explicitMasksByNode.removeValue(forKey: nodeId)
        } else {
            explicitMasksByNode[nodeId] = mask
        }
        rebuildRecognizers(forNode: nodeId, on: view)
    }

    /// Re-attaches existing gesture recognizers when a node's underlying view is replaced
    /// (e.g. via `HOST_ADOPT_VIEW`).
    public func reattachGestures(forNode nodeId: Int32, on view: UIView) {
        rebuildRecognizers(forNode: nodeId, on: view)
    }

    public func removeGestures(forNode nodeId: Int32) {
        explicitMasksByNode.removeValue(forKey: nodeId)
        tapEnabledNodes.remove(nodeId)
        detachRecognizers(forNode: nodeId)
    }

    public func removeAllGestures() {
        for list in recognizersByNode.values {
            for rec in list {
                rec.view?.removeGestureRecognizer(rec)
            }
        }
        recognizersByNode.removeAll()
        explicitMasksByNode.removeAll()
        tapEnabledNodes.removeAll()
    }

    private func maskForGestureType(_ gestureType: Int32) -> NsIOSGestureMask? {
        switch gestureType {
        case 1: return .tap
        case 2: return .doubleTap
        case 3: return .longPress
        case 4: return .pan
        case 5: return .pinch
        case 6: return .swipe
        case 7: return .rotation
        default: return nil
        }
    }

    private func detachRecognizers(forNode nodeId: Int32) {
        guard let list = recognizersByNode.removeValue(forKey: nodeId) else { return }
        for rec in list {
            rec.view?.removeGestureRecognizer(rec)
        }
    }

    private func rebuildRecognizers(forNode nodeId: Int32, on view: UIView) {
        detachRecognizers(forNode: nodeId)
        var effectiveMask = explicitMasksByNode[nodeId] ?? []
        if tapEnabledNodes.contains(nodeId) {
            effectiveMask.insert(.tap)
        }
        guard !effectiveMask.isEmpty else { return }
        view.isUserInteractionEnabled = true

        var attached: [UIGestureRecognizer] = []
        var tapRec: UITapGestureRecognizer?
        var doubleTapRec: UITapGestureRecognizer?

        if effectiveMask.contains(.doubleTap) {
            let rec = NsTaggedTapRecognizer(nodeId: nodeId, target: self, action: #selector(onDoubleTap(_:)))
            rec.numberOfTapsRequired = 2
            view.addGestureRecognizer(rec)
            attached.append(rec)
            doubleTapRec = rec
        }

        if effectiveMask.contains(.tap) {
            let rec = NsTaggedTapRecognizer(nodeId: nodeId, target: self, action: #selector(onTap(_:)))
            rec.numberOfTapsRequired = 1
            if let dt = doubleTapRec { rec.require(toFail: dt) }
            view.addGestureRecognizer(rec)
            attached.append(rec)
            tapRec = rec
        }

        if effectiveMask.contains(.longPress) {
            let rec = NsTaggedLongPressRecognizer(nodeId: nodeId, target: self, action: #selector(onLongPress(_:)))
            view.addGestureRecognizer(rec)
            attached.append(rec)
        }

        if effectiveMask.contains(.pan) {
            let rec = NsTaggedPanRecognizer(nodeId: nodeId, target: self, action: #selector(onPan(_:)))
            if let t = tapRec { t.require(toFail: rec) }
            view.addGestureRecognizer(rec)
            attached.append(rec)
        }

        if effectiveMask.contains(.swipe) {
            for dir: UISwipeGestureRecognizer.Direction in [.left, .right, .up, .down] {
                let rec = NsTaggedSwipeRecognizer(nodeId: nodeId, target: self, action: #selector(onSwipe(_:)))
                rec.direction = dir
                if let t = tapRec { t.require(toFail: rec) }
                view.addGestureRecognizer(rec)
                attached.append(rec)
            }
        }

        if effectiveMask.contains(.pinch) {
            let rec = NsTaggedPinchRecognizer(nodeId: nodeId, target: self, action: #selector(onPinch(_:)))
            view.addGestureRecognizer(rec)
            attached.append(rec)
        }

        if effectiveMask.contains(.rotation) {
            let rec = NsTaggedRotationRecognizer(nodeId: nodeId, target: self, action: #selector(onRotation(_:)))
            view.addGestureRecognizer(rec)
            attached.append(rec)
        }

        recognizersByNode[nodeId] = attached
    }

    private func stateNumber(_ state: UIGestureRecognizer.State) -> Int? {
        switch state {
        case .began: return Self.stateBegan
        case .changed: return Self.stateChanged
        case .ended: return Self.stateEnded
        case .cancelled, .failed: return Self.stateCancelled
        default: return nil
        }
    }

    @objc private func onTap(_ rec: NsTaggedTapRecognizer) {
        host?.emitTapEvent(rec.nodeId)
    }

    @objc private func onDoubleTap(_ rec: NsTaggedTapRecognizer) {
        host?.emitValueEvent(rec.nodeId, eventName: "doubleTap", value: "{}")
    }

    @objc private func onLongPress(_ rec: NsTaggedLongPressRecognizer) {
        guard let s = stateNumber(rec.state) else { return }
        host?.emitValueEvent(rec.nodeId, eventName: "longPress", value: "{\"state\":\(s)}")
    }

    @objc private func onPan(_ rec: NsTaggedPanRecognizer) {
        guard let s = stateNumber(rec.state) else { return }
        let t = rec.translation(in: rec.view)
        let payload = "{\"state\":\(s),\"deltaX\":\(t.x),\"deltaY\":\(t.y)}"
        host?.emitValueEvent(rec.nodeId, eventName: "pan", value: payload)
    }

    @objc private func onSwipe(_ rec: NsTaggedSwipeRecognizer) {
        let dirCode: Int
        switch rec.direction {
        case .right: dirCode = 1
        case .left: dirCode = 2
        case .up: dirCode = 4
        case .down: dirCode = 8
        default: dirCode = 0
        }
        host?.emitValueEvent(rec.nodeId, eventName: "swipe", value: "{\"direction\":\(dirCode)}")
    }

    @objc private func onPinch(_ rec: NsTaggedPinchRecognizer) {
        guard let s = stateNumber(rec.state) else { return }
        host?.emitValueEvent(rec.nodeId, eventName: "pinch", value: "{\"state\":\(s),\"scale\":\(rec.scale)}")
    }

    @objc private func onRotation(_ rec: NsTaggedRotationRecognizer) {
        guard let s = stateNumber(rec.state) else { return }
        let deg = rec.rotation * 180.0 / .pi
        host?.emitValueEvent(rec.nodeId, eventName: "rotation", value: "{\"state\":\(s),\"rotation\":\(deg)}")
    }
}

private final class NsTaggedTapRecognizer: UITapGestureRecognizer {
    let nodeId: Int32
    init(nodeId: Int32, target: Any?, action: Selector?) { self.nodeId = nodeId; super.init(target: target, action: action) }
}
private final class NsTaggedLongPressRecognizer: UILongPressGestureRecognizer {
    let nodeId: Int32
    init(nodeId: Int32, target: Any?, action: Selector?) { self.nodeId = nodeId; super.init(target: target, action: action) }
}
private final class NsTaggedPanRecognizer: UIPanGestureRecognizer {
    let nodeId: Int32
    init(nodeId: Int32, target: Any?, action: Selector?) { self.nodeId = nodeId; super.init(target: target, action: action) }
}
private final class NsTaggedSwipeRecognizer: UISwipeGestureRecognizer {
    let nodeId: Int32
    init(nodeId: Int32, target: Any?, action: Selector?) { self.nodeId = nodeId; super.init(target: target, action: action) }
}
private final class NsTaggedPinchRecognizer: UIPinchGestureRecognizer {
    let nodeId: Int32
    init(nodeId: Int32, target: Any?, action: Selector?) { self.nodeId = nodeId; super.init(target: target, action: action) }
}
private final class NsTaggedRotationRecognizer: UIRotationGestureRecognizer {
    let nodeId: Int32
    init(nodeId: Int32, target: Any?, action: Selector?) { self.nodeId = nodeId; super.init(target: target, action: action) }
}
#endif
