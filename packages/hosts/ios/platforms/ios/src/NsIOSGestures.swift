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
    private weak var host: NsIOSHostContext?
    private var recognizersByNode: [Int32: [UIGestureRecognizer]] = [:]

    public init(host: NsIOSHostContext) {
        self.host = host
        super.init()
    }

    public func setGestureMask(_ mask: NsIOSGestureMask, forNode nodeId: Int32, on view: UIView) {
        removeGestures(forNode: nodeId)
        guard !mask.isEmpty else { return }
        view.isUserInteractionEnabled = true

        var attached: [UIGestureRecognizer] = []
        var tapRec: UITapGestureRecognizer?
        var doubleTapRec: UITapGestureRecognizer?

        if mask.contains(.doubleTap) {
            let rec = NsTaggedTapRecognizer(nodeId: nodeId, target: self, action: #selector(onDoubleTap(_:)))
            rec.numberOfTapsRequired = 2
            view.addGestureRecognizer(rec)
            attached.append(rec)
            doubleTapRec = rec
        }

        if mask.contains(.tap) {
            let rec = NsTaggedTapRecognizer(nodeId: nodeId, target: self, action: #selector(onTap(_:)))
            rec.numberOfTapsRequired = 1
            if let dt = doubleTapRec { rec.require(toFail: dt) }
            view.addGestureRecognizer(rec)
            attached.append(rec)
            tapRec = rec
        }

        if mask.contains(.longPress) {
            let rec = NsTaggedLongPressRecognizer(nodeId: nodeId, target: self, action: #selector(onLongPress(_:)))
            view.addGestureRecognizer(rec)
            attached.append(rec)
        }

        if mask.contains(.pan) {
            let rec = NsTaggedPanRecognizer(nodeId: nodeId, target: self, action: #selector(onPan(_:)))
            if let t = tapRec { t.require(toFail: rec) }
            view.addGestureRecognizer(rec)
            attached.append(rec)
        }

        if mask.contains(.swipe) {
            for dir: UISwipeGestureRecognizer.Direction in [.left, .right, .up, .down] {
                let rec = NsTaggedSwipeRecognizer(nodeId: nodeId, target: self, action: #selector(onSwipe(_:)))
                rec.direction = dir
                if let t = tapRec { t.require(toFail: rec) }
                view.addGestureRecognizer(rec)
                attached.append(rec)
            }
        }

        if mask.contains(.pinch) {
            let rec = NsTaggedPinchRecognizer(nodeId: nodeId, target: self, action: #selector(onPinch(_:)))
            view.addGestureRecognizer(rec)
            attached.append(rec)
        }

        if mask.contains(.rotation) {
            let rec = NsTaggedRotationRecognizer(nodeId: nodeId, target: self, action: #selector(onRotation(_:)))
            view.addGestureRecognizer(rec)
            attached.append(rec)
        }

        recognizersByNode[nodeId] = attached
    }

    public func removeGestures(forNode nodeId: Int32) {
        guard let list = recognizersByNode.removeValue(forKey: nodeId) else { return }
        for rec in list {
            rec.view?.removeGestureRecognizer(rec)
        }
    }

    private func stateNumber(_ state: UIGestureRecognizer.State) -> Int {
        switch state {
        case .began: return 1
        case .changed: return 2
        case .ended: return 3
        default: return 0
        }
    }

    @objc private func onTap(_ rec: NsTaggedTapRecognizer) {
        host?.emitTapEvent(rec.nodeId)
    }

    @objc private func onDoubleTap(_ rec: NsTaggedTapRecognizer) {
        host?.emitValueEvent(rec.nodeId, eventName: "doubleTap", value: "{}")
    }

    @objc private func onLongPress(_ rec: NsTaggedLongPressRecognizer) {
        let s = stateNumber(rec.state)
        guard s > 0 else { return }
        host?.emitValueEvent(rec.nodeId, eventName: "longPress", value: "{\"state\":\(s)}")
    }

    @objc private func onPan(_ rec: NsTaggedPanRecognizer) {
        let s = stateNumber(rec.state)
        guard s > 0 else { return }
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
        let s = stateNumber(rec.state)
        guard s > 0 else { return }
        host?.emitValueEvent(rec.nodeId, eventName: "pinch", value: "{\"state\":\(s),\"scale\":\(rec.scale)}")
    }

    @objc private func onRotation(_ rec: NsTaggedRotationRecognizer) {
        let s = stateNumber(rec.state)
        guard s > 0 else { return }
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
