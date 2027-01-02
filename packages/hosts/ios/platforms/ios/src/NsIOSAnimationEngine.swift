//
//  NsIOSAnimationEngine.swift
//  @ns-experiment/host-ios
//
//  UIKit `CADisplayLink` animation engine for NativeScript Next `"NSA1"` binary programs
//  (`OP_HOST_ANIM_SUBMIT = 0x68` / `OP_HOST_ANIM_CONTROL = 0x69`).
//  Mirrors Android's `NsAnimationEngine.kt`:
//    - Single shared `CADisplayLink` that pauses automatically when no animations run (zero idle CPU).
//    - Respects `UIAccessibility.isReduceMotionEnabled`: snaps finite springs/timed animations
//      immediately to their end state with `anim:finish`, and parks infinite loops cleanly.
//

import Foundation
#if canImport(UIKit)
import UIKit

public protocol NsIOSAnimationHost: AnyObject {
    func getNativeView(_ nodeId: Int32) -> UIView?
    var reduceMotionEnabled: Bool { get }
    func emitAnimationEvent(_ nodeId: Int32, eventName: String, animId: String)
}

public final class NsIOSAnimationEngine: NSObject {
    public static let eventStart = "anim:start"
    public static let eventFinish = "anim:finish"
    public static let eventCancel = "anim:cancel"

    public static let ctrlCancel: Int32 = 1
    public static let ctrlPause: Int32 = 2
    public static let ctrlResume: Int32 = 3
    public static let ctrlFinish: Int32 = 4
    public static let ctrlSeek: Int32 = 5
    public static let ctrlSetPlaybackRate: Int32 = 6
    public static let ctrlCancelNode: Int32 = 7

    public struct KeyframeSpec {
        public var animId: Int32
        public var nodeId: Int32
        public var durationMs: Float
        public var delayMs: Float
        public var iterations: Float
        public var fillForwards: Bool
        public var reverse: Bool
        public var alternate: Bool
        public var isSpring: Bool
        public var stiffness: Float
        public var damping: Float
        public var mass: Float
        public var fromOpacity: Float?
        public var toOpacity: Float?
        public var fromTranslateX: Float?
        public var toTranslateX: Float?
        public var fromTranslateY: Float?
        public var toTranslateY: Float?
        public var fromScaleX: Float?
        public var toScaleX: Float?
        public var fromScaleY: Float?
        public var toScaleY: Float?
        public var fromRotateDeg: Float?
        public var toRotateDeg: Float?
    }

    private final class ActiveAnim {
        let spec: KeyframeSpec
        var elapsedMs: Float = 0
        var playbackRate: Float = 1
        var paused: Bool = false
        var springPos: Float = 0
        var springVel: Float = 0

        var isInfinite: Bool { !spec.isSpring && spec.iterations.isInfinite }

        init(spec: KeyframeSpec) {
            self.spec = spec
        }
    }

    private weak var host: NsIOSAnimationHost?
    private var active: [ActiveAnim] = []
    private var displayLink: CADisplayLink?
    private var lastTimestamp: CFTimeInterval = 0

    public init(host: NsIOSAnimationHost) {
        self.host = host
        super.init()
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleReduceMotionChanged),
            name: UIAccessibility.reduceMotionStatusDidChangeNotification,
            object: nil
        )
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
        stopDisplayLink()
    }

    public var activeCount: Int { active.count }

    public func submit(_ spec: KeyframeSpec) {
        guard let view = host?.getNativeView(spec.nodeId) else { return }
        let anim = ActiveAnim(spec: spec)
        active.append(anim)

        let reduced = host?.reduceMotionEnabled ?? false
        if reduced {
            if anim.isInfinite {
                applyProgress(view, spec: spec, t: spec.reverse ? 1 : 0)
            } else {
                active.removeLast()
                finalize(view, anim: anim)
            }
            syncDisplayLink()
            return
        }

        if spec.delayMs <= 0 && !spec.isSpring && spec.durationMs <= 0 {
            active.removeLast()
            finalize(view, anim: anim)
            syncDisplayLink()
            return
        }

        host?.emitAnimationEvent(spec.nodeId, eventName: Self.eventStart, animId: String(spec.animId))
        if spec.delayMs <= 0 {
            applyProgress(view, spec: spec, t: spec.reverse ? 1 : 0)
        }
        syncDisplayLink()
    }

    public func control(nodeId: Int32, controlOp: Int32, animId: Int32, arg1: Int32) {
        switch controlOp {
        case Self.ctrlCancel:
            cancelWhere { $0.spec.animId == animId && (nodeId == 0 || $0.spec.nodeId == nodeId) }
        case Self.ctrlCancelNode:
            cancelWhere { $0.spec.nodeId == nodeId }
        case Self.ctrlPause:
            for a in active where a.spec.animId == animId && (nodeId == 0 || a.spec.nodeId == nodeId) {
                a.paused = true
            }
        case Self.ctrlResume:
            for a in active where a.spec.animId == animId && (nodeId == 0 || a.spec.nodeId == nodeId) {
                a.paused = false
            }
        case Self.ctrlFinish:
            for idx in stride(from: active.count - 1, through: 0, by: -1) {
                let a = active[idx]
                if a.spec.animId == animId && (nodeId == 0 || a.spec.nodeId == nodeId) {
                    active.remove(at: idx)
                    if let v = host?.getNativeView(a.spec.nodeId) {
                        finalize(v, anim: a)
                    }
                }
            }
        case Self.ctrlSeek:
            let p = max(0, min(1, Float(bitPattern: UInt32(bitPattern: arg1))))
            for a in active where a.spec.animId == animId && (nodeId == 0 || a.spec.nodeId == nodeId) {
                a.elapsedMs = a.spec.delayMs + p * a.spec.durationMs
                if let v = host?.getNativeView(a.spec.nodeId) {
                    applyProgress(v, spec: a.spec, t: a.spec.reverse ? (1 - p) : p)
                }
            }
        case Self.ctrlSetPlaybackRate:
            let rate = Float(bitPattern: UInt32(bitPattern: arg1))
            if rate.isFinite && rate >= 0 {
                for a in active where a.spec.animId == animId && (nodeId == 0 || a.spec.nodeId == nodeId) {
                    a.playbackRate = rate
                }
            }
        default:
            break
        }
        syncDisplayLink()
    }

    public func onNodeDestroyed(_ nodeId: Int32) {
        cancelWhere { $0.spec.nodeId == nodeId }
        syncDisplayLink()
    }

    @objc public func handleReduceMotionChanged() {
        let reduced = host?.reduceMotionEnabled ?? false
        if reduced {
            for idx in stride(from: active.count - 1, through: 0, by: -1) {
                let anim = active[idx]
                if anim.isInfinite { continue }
                active.remove(at: idx)
                if let view = host?.getNativeView(anim.spec.nodeId) {
                    finalize(view, anim: anim)
                }
            }
        } else {
            lastTimestamp = 0
        }
        syncDisplayLink()
    }

    private func cancelWhere(_ predicate: (ActiveAnim) -> Bool) {
        for idx in stride(from: active.count - 1, through: 0, by: -1) {
            if predicate(active[idx]) {
                let removed = active.remove(at: idx)
                host?.emitAnimationEvent(removed.spec.nodeId, eventName: Self.eventCancel, animId: String(removed.spec.animId))
            }
        }
    }

    private func finalize(_ view: UIView, anim: ActiveAnim) {
        if anim.spec.fillForwards {
            let finalT: Float = anim.spec.reverse ? 0 : 1
            applyProgress(view, spec: anim.spec, t: finalT)
        }
        host?.emitAnimationEvent(anim.spec.nodeId, eventName: Self.eventFinish, animId: String(anim.spec.animId))
    }

    private func hasRunnableAnimation() -> Bool {
        if host?.reduceMotionEnabled == true { return false }
        return active.contains { !$0.paused }
    }

    private func syncDisplayLink() {
        if hasRunnableAnimation() {
            if displayLink == nil {
                let link = CADisplayLink(target: self, selector: #selector(onDisplayLink(_:)))
                link.add(to: .main, forMode: .common)
                displayLink = link
                lastTimestamp = 0
            }
        } else {
            stopDisplayLink()
        }
    }

    private func stopDisplayLink() {
        displayLink?.invalidate()
        displayLink = nil
        lastTimestamp = 0
    }

    @objc private func onDisplayLink(_ link: CADisplayLink) {
        if host?.reduceMotionEnabled == true {
            handleReduceMotionChanged()
            return
        }
        let dtSec: Float
        if lastTimestamp == 0 {
            dtSec = 1.0 / 60.0
        } else {
            dtSec = min(0.064, max(0.001, Float(link.timestamp - lastTimestamp)))
        }
        lastTimestamp = link.timestamp
        let dtMs = dtSec * 1000.0

        for idx in stride(from: active.count - 1, through: 0, by: -1) {
            let anim = active[idx]
            if anim.paused || anim.playbackRate <= 0 { continue }
            guard let view = host?.getNativeView(anim.spec.nodeId) else {
                active.remove(at: idx)
                continue
            }

            anim.elapsedMs += dtMs * anim.playbackRate
            let activeElapsed = anim.elapsedMs - anim.spec.delayMs
            if activeElapsed < 0 { continue }

            if anim.spec.isSpring {
                let k = max(1, anim.spec.stiffness)
                let c = max(0, anim.spec.damping)
                let m = max(0.01, anim.spec.mass)
                let step = dtSec * anim.playbackRate
                let force = -k * (anim.springPos - 1.0) - c * anim.springVel
                anim.springVel += (force / m) * step
                anim.springPos += anim.springVel * step
                applyProgress(view, spec: anim.spec, t: anim.springPos)
                if abs(anim.springPos - 1.0) < 0.001 && abs(anim.springVel) < 0.001 {
                    active.remove(at: idx)
                    finalize(view, anim: anim)
                }
            } else {
                let total = anim.isInfinite ? Float.infinity : anim.spec.durationMs * max(1, anim.spec.iterations)
                if anim.spec.durationMs <= 0 || activeElapsed >= total {
                    active.remove(at: idx)
                    finalize(view, anim: anim)
                } else {
                    let iterIndex = Int(activeElapsed / anim.spec.durationMs)
                    var localT = (activeElapsed.truncatingRemainder(dividingBy: anim.spec.durationMs)) / anim.spec.durationMs
                    let flip = anim.spec.reverse != (anim.spec.alternate && (iterIndex % 2 == 1))
                    if flip { localT = 1.0 - localT }
                    applyProgress(view, spec: anim.spec, t: localT)
                }
            }
        }
        syncDisplayLink()
    }

    private func applyProgress(_ view: UIView, spec: KeyframeSpec, t: Float) {
        if let f = spec.fromOpacity, let to = spec.toOpacity {
            view.alpha = CGFloat(max(0, min(1, f + (to - f) * t)))
        }
        let hasTransform =
            spec.fromTranslateX != nil || spec.fromTranslateY != nil ||
            spec.fromScaleX != nil || spec.fromScaleY != nil || spec.fromRotateDeg != nil
        if hasTransform {
            let tx = CGFloat((spec.fromTranslateX ?? 0) + ((spec.toTranslateX ?? 0) - (spec.fromTranslateX ?? 0)) * t)
            let ty = CGFloat((spec.fromTranslateY ?? 0) + ((spec.toTranslateY ?? 0) - (spec.fromTranslateY ?? 0)) * t)
            let sx = CGFloat((spec.fromScaleX ?? 1) + ((spec.toScaleX ?? 1) - (spec.fromScaleX ?? 1)) * t)
            let sy = CGFloat((spec.fromScaleY ?? 1) + ((spec.toScaleY ?? 1) - (spec.fromScaleY ?? 1)) * t)
            let deg = CGFloat((spec.fromRotateDeg ?? 0) + ((spec.toRotateDeg ?? 0) - (spec.fromRotateDeg ?? 0)) * t)
            var tr = CGAffineTransform.identity
            tr = tr.translatedBy(x: tx, y: ty)
            if deg != 0 { tr = tr.rotated(by: deg * .pi / 180.0) }
            if sx != 1 || sy != 1 { tr = tr.scaledBy(x: sx, y: sy) }
            view.transform = tr
        }
    }
}
#endif
