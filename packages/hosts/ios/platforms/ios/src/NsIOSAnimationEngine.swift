//
//  NsIOSAnimationEngine.swift
//  @ns-experiment/host-ios
//
//  UIKit `CADisplayLink` animation engine for NativeScript Next `"NSA1"` binary programs
//  (`OP_HOST_ANIM_SUBMIT = 0x68` / `OP_HOST_ANIM_CONTROL = 0x69`) and immediate transforms
//  (`OP_HOST_SET_TRANSFORM = 0x67`).
//  Mirrors Android's `NsAnimationEngine.kt` / `NsAnimMath.kt`:
//    - Single shared `CADisplayLink` that pauses automatically when no animations run (zero idle CPU).
//    - Substepped semi-implicit Euler spring integration (`1/240s` fixed substep) with non-finite guards.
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

private final class NsIOSTransformState {
    var translateX: CGFloat = 0
    var translateY: CGFloat = 0
    var scaleX: CGFloat = 1
    var scaleY: CGFloat = 1
    var rotateDeg: CGFloat = 0
    var rotateXDeg: CGFloat = 0
    var rotateYDeg: CGFloat = 0
}

private var nsTransformStateKey: UInt8 = 0

public final class NsIOSAnimationEngine: NSObject {
    public static let eventStart = "anim:start"
    public static let eventFinish = "anim:finish"
    public static let eventCancel = "anim:cancel"

    // Canonical `AnimControlOp` matching `packages/runtime/kernel/src/abi.ts`
    public static let ctrlCancel: Int32 = 1
    public static let ctrlPause: Int32 = 2
    public static let ctrlResume: Int32 = 3
    public static let ctrlFinish: Int32 = 4
    public static let ctrlSeek: Int32 = 5
    public static let ctrlCancelNode: Int32 = 6
    public static let ctrlSetPlaybackRate: Int32 = 7

    // Canonical `TransformProp` matching `packages/runtime/kernel/src/abi.ts`
    public static let transformTranslateX: Int32 = 1
    public static let transformTranslateY: Int32 = 2
    public static let transformScaleX: Int32 = 3
    public static let transformScaleY: Int32 = 4
    public static let transformRotate: Int32 = 5
    public static let transformRotateX: Int32 = 6
    public static let transformRotateY: Int32 = 7
    public static let transformOriginX: Int32 = 8
    public static let transformOriginY: Int32 = 9
    public static let transformReset: Int32 = 10

    // Canonical `"NSA1"` binary animation header constants
    private static let animProgramMagic: UInt32 = 0x4E534131
    private static let animProgramVersion: UInt32 = 1
    private static let animHeaderBytes = 64
    private static let animTrackHeaderBytes = 8
    private static let animStopBytes = 16
    private static let animKindSpring: Int32 = 2
    private static let animCurveSpring: Int32 = 6
    private static let animFlagFillForwards: Int32 = 0x01
    private static let animFlagDirectionReverse: Int32 = 0x04
    private static let animFlagDirectionAlternate: Int32 = 0x08
    private static let animFlagInterruptExisting: Int32 = 0x20
    private static let stopFlagFromCurrent: Int32 = 0x01

    private static let springFixedDtSec: Float = 1.0 / 240.0
    private static let maxFrameDtSec: Float = 0.064
    private static let defaultSeekSpringSpanSec: Float = 2.0
    private static let maxSeekSpringSpanSec: Float = 10.0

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
        public var initialVelocity: Float = 0
        public var restDelta: Float = 0.001
        public var restSpeed: Float = 0.001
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

        public init(
            animId: Int32,
            nodeId: Int32,
            durationMs: Float,
            delayMs: Float,
            iterations: Float,
            fillForwards: Bool,
            reverse: Bool,
            alternate: Bool,
            isSpring: Bool,
            stiffness: Float,
            damping: Float,
            mass: Float,
            initialVelocity: Float = 0,
            restDelta: Float = 0.001,
            restSpeed: Float = 0.001,
            fromOpacity: Float? = nil,
            toOpacity: Float? = nil,
            fromTranslateX: Float? = nil,
            toTranslateX: Float? = nil,
            fromTranslateY: Float? = nil,
            toTranslateY: Float? = nil,
            fromScaleX: Float? = nil,
            toScaleX: Float? = nil,
            fromScaleY: Float? = nil,
            toScaleY: Float? = nil,
            fromRotateDeg: Float? = nil,
            toRotateDeg: Float? = nil
        ) {
            self.animId = animId
            self.nodeId = nodeId
            self.durationMs = durationMs
            self.delayMs = delayMs
            self.iterations = iterations
            self.fillForwards = fillForwards
            self.reverse = reverse
            self.alternate = alternate
            self.isSpring = isSpring
            self.stiffness = stiffness
            self.damping = damping
            self.mass = mass
            self.initialVelocity = initialVelocity
            self.restDelta = restDelta
            self.restSpeed = restSpeed
            self.fromOpacity = fromOpacity
            self.toOpacity = toOpacity
            self.fromTranslateX = fromTranslateX
            self.toTranslateX = toTranslateX
            self.fromTranslateY = fromTranslateY
            self.toTranslateY = toTranslateY
            self.fromScaleX = fromScaleX
            self.toScaleX = toScaleX
            self.fromScaleY = fromScaleY
            self.toScaleY = toScaleY
            self.fromRotateDeg = fromRotateDeg
            self.toRotateDeg = toRotateDeg
        }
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
            self.springVel = spec.initialVelocity.isFinite ? spec.initialVelocity : 0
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

    /// Applies an immediate transform property (`OP_HOST_SET_TRANSFORM = 0x67`) to `view`
    /// using the shared per-view `NsIOSTransformState` so layout and animation transforms compose.
    public static func applyTransform(_ view: UIView, propId: Int32, value: Float, unit: Int32) {
        if propId != Self.transformReset && !value.isFinite {
            return
        }
        let state = transformState(for: view)
        let scale: CGFloat = (unit == 3) ? (1.0 / max(1.0, UIScreen.main.scale)) : 1.0
        let v = CGFloat(value)

        switch propId {
        case Self.transformTranslateX:
            state.translateX = v * scale
        case Self.transformTranslateY:
            state.translateY = v * scale
        case Self.transformScaleX:
            state.scaleX = v
        case Self.transformScaleY:
            state.scaleY = v
        case Self.transformRotate:
            state.rotateDeg = v
        case Self.transformRotateX:
            state.rotateXDeg = v
        case Self.transformRotateY:
            state.rotateYDeg = v
        case Self.transformOriginX:
            updateAnchorPoint(view: view, x: max(0, min(1, v)), y: view.layer.anchorPoint.y)
            return
        case Self.transformOriginY:
            updateAnchorPoint(view: view, x: view.layer.anchorPoint.x, y: max(0, min(1, v)))
            return
        case Self.transformReset:
            state.translateX = 0
            state.translateY = 0
            state.scaleX = 1
            state.scaleY = 1
            state.rotateDeg = 0
            state.rotateXDeg = 0
            state.rotateYDeg = 0
            updateAnchorPoint(view: view, x: 0.5, y: 0.5)
        default:
            return
        }
        applyTransformState(view, state: state)
    }

    public static func resetTransform(_ view: UIView) {
        applyTransform(view, propId: Self.transformReset, value: 0, unit: 0)
    }

    /// Instance convenience forwarding to the shared `NsIOSTransformState` mutator.
    public func applyTransform(_ view: UIView, propId: Int32, value: Float, unit: Int32) {
        Self.applyTransform(view, propId: propId, value: value, unit: unit)
    }

    /// Decodes and submits a little-endian `"NSA1"` binary animation program (`0x68`).
    @discardableResult
    public func submitBinary(nodeId: Int32, slab: Data, offset: Int32, length: Int32) -> Bool {
        guard nodeId != 0, offset >= 0, length >= Int32(Self.animHeaderBytes) else { return false }
        let start = Int(offset)
        let len = Int(length)
        guard start <= slab.count - len else { return false }
        guard let view = host?.getNativeView(nodeId) else { return false }

        var decodedSpec: KeyframeSpec?
        var interruptExisting = false

        slab.withUnsafeBytes { raw in
            func readU32(_ pos: Int) -> UInt32 {
                UInt32(littleEndian: raw.loadUnaligned(fromByteOffset: pos, as: UInt32.self))
            }
            func readI32(_ pos: Int) -> Int32 {
                Int32(bitPattern: readU32(pos))
            }
            func readF32(_ pos: Int, fallback: Float = 0) -> Float {
                let f = Float(bitPattern: readU32(pos))
                return f.isFinite ? f : fallback
            }

            guard readU32(start) == Self.animProgramMagic,
                  readU32(start + 4) == Self.animProgramVersion else { return }

            let animId = readI32(start + 8)
            let kind = readI32(start + 12)
            guard kind >= 1 && kind <= 4 else { return }

            let flags = readI32(start + 16)
            let durationMs = max(0, readF32(start + 20, fallback: 0))
            let delayMs = max(0, readF32(start + 24, fallback: 0))
            let rawIter = Float(bitPattern: readU32(start + 28))
            let iterations: Float
            if rawIter.isNaN || rawIter <= 0 {
                iterations = 1
            } else if rawIter.isInfinite {
                iterations = .infinity
            } else {
                iterations = rawIter
            }
            let curveKind = readI32(start + 32)
            let p0 = readF32(start + 36, fallback: 100)
            let p1 = readF32(start + 40, fallback: 10)
            let p2 = readF32(start + 44, fallback: 1)
            let p3 = readF32(start + 48, fallback: 0)
            let restPacked = readU32(start + 52)
            let restDeltaRaw = restPacked & 0xFFFF
            let restSpeedRaw = (restPacked >> 16) & 0xFFFF
            let restDelta: Float = restDeltaRaw == 0 ? 0.001 : Float(restDeltaRaw) / 10000.0
            let restSpeed: Float = restSpeedRaw == 0 ? 0.001 : Float(restSpeedRaw) / 10000.0
            let trackCount = Int(readI32(start + 56))
            guard trackCount > 0 else { return }

            let isSpring = (kind == Self.animKindSpring || curveKind == Self.animCurveSpring)
            interruptExisting = (flags & Self.animFlagInterruptExisting) != 0

            var spec = KeyframeSpec(
                animId: animId,
                nodeId: nodeId,
                durationMs: durationMs,
                delayMs: delayMs,
                iterations: iterations,
                fillForwards: (flags & Self.animFlagFillForwards) != 0,
                reverse: (flags & Self.animFlagDirectionReverse) != 0,
                alternate: (flags & Self.animFlagDirectionAlternate) != 0,
                isSpring: isSpring,
                stiffness: p0 > 0 ? p0 : 100,
                damping: p1 >= 0 ? p1 : 10,
                mass: p2 > 0 ? p2 : 1,
                initialVelocity: isSpring ? p3 : 0,
                restDelta: restDelta,
                restSpeed: restSpeed
            )

            let end = start + len
            let state = Self.transformState(for: view)
            var cursor = start + Self.animHeaderBytes
            for _ in 0..<trackCount {
                guard cursor <= end - Self.animTrackHeaderBytes else { return }
                let propId = readI32(cursor)
                let stopCount = Int(readI32(cursor + 4))
                cursor += Self.animTrackHeaderBytes
                guard stopCount >= 2, stopCount <= (end - cursor) / Self.animStopBytes else { return }

                let firstPos = cursor
                let lastPos = cursor + (stopCount - 1) * Self.animStopBytes
                let firstFlags = readI32(firstPos + 12)
                let fromCurrent = (firstFlags & Self.stopFlagFromCurrent) != 0
                let rawFrom = readF32(firstPos + 4, fallback: 0)
                let rawTo = readF32(lastPos + 4, fallback: 0)
                cursor += stopCount * Self.animStopBytes

                switch propId {
                case 1: // TRANSLATE_X
                    spec.fromTranslateX = fromCurrent ? Float(state.translateX) : rawFrom
                    spec.toTranslateX = rawTo
                case 2: // TRANSLATE_Y
                    spec.fromTranslateY = fromCurrent ? Float(state.translateY) : rawFrom
                    spec.toTranslateY = rawTo
                case 3: // SCALE_X
                    spec.fromScaleX = fromCurrent ? Float(state.scaleX) : rawFrom
                    spec.toScaleX = rawTo
                case 4: // SCALE_Y
                    spec.fromScaleY = fromCurrent ? Float(state.scaleY) : rawFrom
                    spec.toScaleY = rawTo
                case 5: // ROTATE
                    spec.fromRotateDeg = fromCurrent ? Float(state.rotateDeg) : rawFrom
                    spec.toRotateDeg = rawTo
                case 8: // OPACITY
                    spec.fromOpacity = fromCurrent ? Float(view.alpha) : rawFrom
                    spec.toOpacity = rawTo
                default:
                    break
                }
            }
            decodedSpec = spec
        }

        guard let spec = decodedSpec else { return false }
        if interruptExisting {
            cancelWhere { $0.spec.nodeId == nodeId }
        }
        submit(spec)
        return true
    }

    public func submit(_ spec: KeyframeSpec) {
        guard let view = host?.getNativeView(spec.nodeId) else { return }
        // Snapshot any omitted `from*` values once at animation start so direct Swift callers
        // interpolate from the initial state instead of compounding mutated values each frame.
        var resolvedSpec = spec
        if resolvedSpec.fromOpacity == nil && resolvedSpec.toOpacity != nil {
            resolvedSpec.fromOpacity = Float(view.alpha)
        }
        let needsTransformSnapshot =
            (resolvedSpec.fromTranslateX == nil && resolvedSpec.toTranslateX != nil) ||
            (resolvedSpec.fromTranslateY == nil && resolvedSpec.toTranslateY != nil) ||
            (resolvedSpec.fromScaleX == nil && resolvedSpec.toScaleX != nil) ||
            (resolvedSpec.fromScaleY == nil && resolvedSpec.toScaleY != nil) ||
            (resolvedSpec.fromRotateDeg == nil && resolvedSpec.toRotateDeg != nil)
        if needsTransformSnapshot {
            let state = Self.transformState(for: view)
            if resolvedSpec.fromTranslateX == nil && resolvedSpec.toTranslateX != nil {
                resolvedSpec.fromTranslateX = Float(state.translateX)
            }
            if resolvedSpec.fromTranslateY == nil && resolvedSpec.toTranslateY != nil {
                resolvedSpec.fromTranslateY = Float(state.translateY)
            }
            if resolvedSpec.fromScaleX == nil && resolvedSpec.toScaleX != nil {
                resolvedSpec.fromScaleX = Float(state.scaleX)
            }
            if resolvedSpec.fromScaleY == nil && resolvedSpec.toScaleY != nil {
                resolvedSpec.fromScaleY = Float(state.scaleY)
            }
            if resolvedSpec.fromRotateDeg == nil && resolvedSpec.toRotateDeg != nil {
                resolvedSpec.fromRotateDeg = Float(state.rotateDeg)
            }
        }
        let anim = ActiveAnim(spec: resolvedSpec)
        active.append(anim)

        let reduced = host?.reduceMotionEnabled ?? false
        if reduced {
            if anim.isInfinite {
                applyProgress(view, spec: resolvedSpec, t: resolvedSpec.reverse ? 1 : 0)
            } else {
                active.removeLast()
                finalize(view, anim: anim)
            }
            syncDisplayLink()
            return
        }

        if resolvedSpec.delayMs <= 0 && !resolvedSpec.isSpring && resolvedSpec.durationMs <= 0 {
            active.removeLast()
            finalize(view, anim: anim)
            syncDisplayLink()
            return
        }

        host?.emitAnimationEvent(resolvedSpec.nodeId, eventName: Self.eventStart, animId: String(resolvedSpec.animId))
        if resolvedSpec.delayMs <= 0 {
            applyProgress(view, spec: resolvedSpec, t: resolvedSpec.reverse ? 1 : 0)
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
            let rawP = Float(bitPattern: UInt32(bitPattern: arg1))
            let p: Float = rawP.isFinite ? max(0, min(1, rawP)) : 0
            for a in active where a.spec.animId == animId && (nodeId == 0 || a.spec.nodeId == nodeId) {
                if a.spec.isSpring {
                    let rawSpan: Float = a.spec.durationMs > 0 ? a.spec.durationMs / 1000.0 : Self.defaultSeekSpringSpanSec
                    let spanSec = min(Self.maxSeekSpringSpanSec, max(0, rawSpan))
                    a.springPos = 0
                    a.springVel = a.spec.initialVelocity.isFinite ? a.spec.initialVelocity : 0
                    a.elapsedMs = a.spec.delayMs + p * spanSec * 1000.0
                    let stepped = Self.stepSpringSubstepped(
                        pos: a.springPos,
                        vel: a.springVel,
                        target: 1.0,
                        stiffness: a.spec.stiffness,
                        damping: a.spec.damping,
                        mass: a.spec.mass,
                        stepSec: p * spanSec
                    )
                    a.springPos = stepped.pos
                    a.springVel = stepped.vel
                    if let v = host?.getNativeView(a.spec.nodeId) {
                        applyProgress(v, spec: a.spec, t: a.springPos)
                    }
                } else {
                    a.elapsedMs = a.spec.delayMs + p * a.spec.durationMs
                    if let v = host?.getNativeView(a.spec.nodeId) {
                        applyProgress(v, spec: a.spec, t: a.spec.reverse ? (1 - p) : p)
                    }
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

    public func cancelAll() {
        active.removeAll()
        stopDisplayLink()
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

    /// Substepped semi-implicit Euler spring integration matching `NsAnimMath.stepSpringSubstepped`.
    /// Clamps any non-finite intermediate state directly to `target` so the spring never diverges.
    internal static func stepSpringSubstepped(
        pos: Float,
        vel: Float,
        target: Float,
        stiffness: Float,
        damping: Float,
        mass: Float,
        stepSec: Float
    ) -> (pos: Float, vel: Float, diverged: Bool) {
        var curPos = pos.isFinite ? pos : target
        var curVel = vel.isFinite ? vel : 0
        let k = (stiffness.isFinite && stiffness > 0) ? stiffness : 100.0
        let c = (damping.isFinite && damping >= 0) ? damping : 10.0
        let m = (mass.isFinite && mass > 0.01) ? mass : 1.0
        var remaining = stepSec.isFinite ? max(0, stepSec) : 0

        while remaining > 0 {
            let h = remaining > springFixedDtSec ? springFixedDtSec : remaining
            let accel = (-k * (curPos - target) - c * curVel) / m
            curVel += accel * h
            curPos += curVel * h
            if !curPos.isFinite || !curVel.isFinite {
                return (target, 0, true)
            }
            remaining -= h
        }
        return (curPos, curVel, false)
    }

    private func cancelWhere(_ predicate: (ActiveAnim) -> Bool) {
        for idx in stride(from: active.count - 1, through: 0, by: -1) {
            if predicate(active[idx]) {
                let removed = active.remove(at: idx)
                host?.emitAnimationEvent(removed.spec.nodeId, eventName: Self.eventCancel, animId: String(removed.spec.animId))
            }
        }
    }

    /// Computes final directed progress matching Android's `NsAnimMath.computeFinalDirectedT`.
    internal static func computeFinalDirectedT(iterations: Float, reverse: Bool, alternate: Bool) -> Float {
        if iterations.isInfinite {
            return reverse ? 0 : 1
        }
        let clampedIter: Float = (iterations.isFinite && iterations > 0) ? iterations : 1
        let iterIndex = max(0, Int(ceil(clampedIter)) - 1)
        let frac = clampedIter - floor(clampedIter)
        let rawEnd: Float = frac > 0 ? frac : 1
        let isRev = reverse != (alternate && (iterIndex & 1) == 1)
        return isRev ? (1 - rawEnd) : rawEnd
    }

    private func finalize(_ view: UIView, anim: ActiveAnim) {
        if anim.spec.fillForwards {
            let finalT: Float = anim.spec.isSpring
                ? 1.0
                : Self.computeFinalDirectedT(
                    iterations: anim.spec.iterations,
                    reverse: anim.spec.reverse,
                    alternate: anim.spec.alternate
                )
            applyProgress(view, spec: anim.spec, t: finalT)
        }
        host?.emitAnimationEvent(anim.spec.nodeId, eventName: Self.eventFinish, animId: String(anim.spec.animId))
    }

    private func hasRunnableAnimation() -> Bool {
        if host?.reduceMotionEnabled == true { return false }
        return active.contains { !$0.paused && $0.playbackRate > 0 }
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
            dtSec = min(Self.maxFrameDtSec, max(0.001, Float(link.timestamp - lastTimestamp)))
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
                let step = min(Self.maxSeekSpringSpanSec, dtSec * anim.playbackRate)
                let stepped = Self.stepSpringSubstepped(
                    pos: anim.springPos,
                    vel: anim.springVel,
                    target: 1.0,
                    stiffness: anim.spec.stiffness,
                    damping: anim.spec.damping,
                    mass: anim.spec.mass,
                    stepSec: step
                )
                anim.springPos = stepped.pos
                anim.springVel = stepped.vel
                let restDelta = anim.spec.restDelta > 0 ? anim.spec.restDelta : 0.001
                let restSpeed = anim.spec.restSpeed > 0 ? anim.spec.restSpeed : 0.001
                let settled = stepped.diverged ||
                    !anim.springPos.isFinite ||
                    !anim.springVel.isFinite ||
                    (abs(anim.springPos - 1.0) <= restDelta && abs(anim.springVel) <= restSpeed)
                if settled {
                    anim.springPos = 1.0
                    anim.springVel = 0
                    active.remove(at: idx)
                    finalize(view, anim: anim)
                } else {
                    applyProgress(view, spec: anim.spec, t: anim.springPos)
                }
            } else {
                let iterCount: Float = (anim.spec.iterations.isFinite && anim.spec.iterations > 0) ? anim.spec.iterations : 1
                let total = anim.isInfinite ? Float.infinity : anim.spec.durationMs * iterCount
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

    private func applyProgress(_ view: UIView, spec: KeyframeSpec, t rawT: Float) {
        let t: Float = rawT.isFinite ? rawT : 1.0
        if spec.fromOpacity != nil || spec.toOpacity != nil {
            let from = spec.fromOpacity ?? 1.0
            let to = spec.toOpacity ?? from
            let alpha = from + (to - from) * t
            view.alpha = CGFloat(max(0, min(1, alpha.isFinite ? alpha : to)))
        }
        let hasTransform =
            spec.fromTranslateX != nil || spec.toTranslateX != nil ||
            spec.fromTranslateY != nil || spec.toTranslateY != nil ||
            spec.fromScaleX != nil || spec.toScaleX != nil ||
            spec.fromScaleY != nil || spec.toScaleY != nil ||
            spec.fromRotateDeg != nil || spec.toRotateDeg != nil
        if hasTransform {
            let state = Self.transformState(for: view)
            if spec.fromTranslateX != nil || spec.toTranslateX != nil {
                let fromTx = spec.fromTranslateX ?? Float(state.translateX)
                let toTx = spec.toTranslateX ?? fromTx
                let tx = CGFloat(fromTx + (toTx - fromTx) * t)
                state.translateX = tx.isFinite ? tx : 0
            }
            if spec.fromTranslateY != nil || spec.toTranslateY != nil {
                let fromTy = spec.fromTranslateY ?? Float(state.translateY)
                let toTy = spec.toTranslateY ?? fromTy
                let ty = CGFloat(fromTy + (toTy - fromTy) * t)
                state.translateY = ty.isFinite ? ty : 0
            }
            if spec.fromScaleX != nil || spec.toScaleX != nil {
                let fromSx = spec.fromScaleX ?? Float(state.scaleX)
                let toSx = spec.toScaleX ?? fromSx
                let sx = CGFloat(fromSx + (toSx - fromSx) * t)
                state.scaleX = sx.isFinite ? sx : 1
            }
            if spec.fromScaleY != nil || spec.toScaleY != nil {
                let fromSy = spec.fromScaleY ?? Float(state.scaleY)
                let toSy = spec.toScaleY ?? fromSy
                let sy = CGFloat(fromSy + (toSy - fromSy) * t)
                state.scaleY = sy.isFinite ? sy : 1
            }
            if spec.fromRotateDeg != nil || spec.toRotateDeg != nil {
                let fromDeg = spec.fromRotateDeg ?? Float(state.rotateDeg)
                let toDeg = spec.toRotateDeg ?? fromDeg
                let deg = CGFloat(fromDeg + (toDeg - fromDeg) * t)
                state.rotateDeg = deg.isFinite ? deg : 0
            }
            Self.applyTransformState(view, state: state)
        }
    }

    private static func transformState(for view: UIView) -> NsIOSTransformState {
        if let existing = objc_getAssociatedObject(view, &nsTransformStateKey) as? NsIOSTransformState {
            return existing
        }
        let created = NsIOSTransformState()
        objc_setAssociatedObject(view, &nsTransformStateKey, created, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
        return created
    }

    private static func applyTransformState(_ view: UIView, state: NsIOSTransformState) {
        if state.rotateXDeg == 0 && state.rotateYDeg == 0 {
            var tr = CGAffineTransform.identity
            if state.translateX != 0 || state.translateY != 0 {
                tr = tr.translatedBy(x: state.translateX, y: state.translateY)
            }
            if state.rotateDeg != 0 {
                tr = tr.rotated(by: state.rotateDeg * .pi / 180.0)
            }
            if state.scaleX != 1 || state.scaleY != 1 {
                tr = tr.scaledBy(x: state.scaleX, y: state.scaleY)
            }
            view.transform = tr
        } else {
            var t3d = CATransform3DIdentity
            t3d.m34 = -1.0 / 500.0
            t3d = CATransform3DTranslate(t3d, state.translateX, state.translateY, 0)
            if state.rotateDeg != 0 {
                t3d = CATransform3DRotate(t3d, state.rotateDeg * .pi / 180.0, 0, 0, 1)
            }
            if state.rotateXDeg != 0 {
                t3d = CATransform3DRotate(t3d, state.rotateXDeg * .pi / 180.0, 1, 0, 0)
            }
            if state.rotateYDeg != 0 {
                t3d = CATransform3DRotate(t3d, state.rotateYDeg * .pi / 180.0, 0, 1, 0)
            }
            if state.scaleX != 1 || state.scaleY != 1 {
                t3d = CATransform3DScale(t3d, state.scaleX, state.scaleY, 1)
            }
            view.layer.transform = t3d
        }
    }

    private static func updateAnchorPoint(view: UIView, x: CGFloat, y: CGFloat) {
        let newPoint = CGPoint(x: x, y: y)
        let oldPoint = view.layer.anchorPoint
        guard newPoint != oldPoint else { return }
        let bounds = view.bounds
        let oldPosition = view.layer.position
        let dx = (newPoint.x - oldPoint.x) * bounds.size.width
        let dy = (newPoint.y - oldPoint.y) * bounds.size.height
        view.layer.anchorPoint = newPoint
        view.layer.position = CGPoint(x: oldPosition.x + dx, y: oldPosition.y + dy)
    }
}
#endif
