import Foundation
#if canImport(UIKit)
import QuartzCore
import UIKit
#endif

/// Decoded track inside an `"NSA1"` binary animation program.
public final class NsDecodedAnimTrack {
  public let propId: Int32
  public let offsets: [Float]
  public let values: [Float]
  public let colorValues: [Int32]
  public let segCurves: [Int32]
  public let stopFlags: [Int32]

  public init(
    propId: Int32,
    offsets: [Float],
    values: [Float],
    colorValues: [Int32],
    segCurves: [Int32],
    stopFlags: [Int32]
  ) {
    self.propId = propId
    self.offsets = offsets
    self.values = values
    self.colorValues = colorValues
    self.segCurves = segCurves
    self.stopFlags = stopFlags
  }
}

/// Decoded immutable `"NSA1"` animation program matching `NsAnimProtocol.kt`.
public final class NsDecodedAnimProgram {
  public let animId: Int32
  public let auxNodeId: Int32
  public let kind: Int32
  public let flags: Int32
  public let durationMs: Float
  public let delayMs: Float
  public let iterations: Float
  public let curveKind: Int32
  public let p0: Float
  public let p1: Float
  public let p2: Float
  public let p3: Float
  public let restDelta: Float
  public let restSpeed: Float
  public let tracks: [NsDecodedAnimTrack]

  public var isSpring: Bool {
    kind == NsAnimProtocol.kindSpring || curveKind == NsAnimProtocol.curveSpring
  }
  public var reverse: Bool { (flags & NsAnimProtocol.flagDirectionReverse) != 0 }
  public var alternate: Bool { (flags & NsAnimProtocol.flagDirectionAlternate) != 0 }
  public var fillForwards: Bool { (flags & NsAnimProtocol.flagFillForwards) != 0 }
  public var fillBackwards: Bool { (flags & NsAnimProtocol.flagFillBackwards) != 0 }
  public var commitOnCancel: Bool { (flags & NsAnimProtocol.flagCommitOnCancel) != 0 }
  public var interruptExisting: Bool { (flags & NsAnimProtocol.flagInterruptExisting) != 0 }

  public init(
    animId: Int32,
    auxNodeId: Int32,
    kind: Int32,
    flags: Int32,
    durationMs: Float,
    delayMs: Float,
    iterations: Float,
    curveKind: Int32,
    p0: Float,
    p1: Float,
    p2: Float,
    p3: Float,
    restDelta: Float,
    restSpeed: Float,
    tracks: [NsDecodedAnimTrack]
  ) {
    self.animId = animId
    self.auxNodeId = auxNodeId
    self.kind = kind
    self.flags = flags
    self.durationMs = durationMs
    self.delayMs = delayMs
    self.iterations = iterations
    self.curveKind = curveKind
    self.p0 = p0
    self.p1 = p1
    self.p2 = p2
    self.p3 = p3
    self.restDelta = restDelta
    self.restSpeed = restSpeed
    self.tracks = tracks
  }
}

/// Zero-copy little-endian `"NSA1"` binary decoder matching `NsAnimProgramDecoder` in `NsAnimProtocol.kt`.
public enum NsAnimProgramDecoder {
  public static func decode(bytes: UnsafePointer<UInt8>, offset: Int, length: Int) -> NsDecodedAnimProgram? {
    guard offset >= 0, length >= NsAnimProtocol.headerBytes else { return nil }
    let end = offset + length

    func readI32LE(_ pos: Int) -> Int32 {
      let b0 = UInt32(bytes[pos])
      let b1 = UInt32(bytes[pos + 1]) << 8
      let b2 = UInt32(bytes[pos + 2]) << 16
      let b3 = UInt32(bytes[pos + 3]) << 24
      return Int32(bitPattern: b0 | b1 | b2 | b3)
    }

    func readF32LE(_ pos: Int) -> Float {
      Float(bitPattern: UInt32(bitPattern: readI32LE(pos)))
    }

    func finiteOr(_ value: Float, _ fallback: Float) -> Float {
      value.isFinite ? value : fallback
    }

    func nonNegFinite(_ value: Float) -> Float {
      (value.isFinite && value >= 0) ? value : 0
    }

    guard readI32LE(offset) == NsAnimProtocol.magic else { return nil }
    guard readI32LE(offset + 4) == NsAnimProtocol.version else { return nil }

    let animId = readI32LE(offset + 8)
    let kind = readI32LE(offset + 12)
    guard kind >= NsAnimProtocol.kindTiming && kind <= NsAnimProtocol.kindSharedElement else { return nil }

    let flags = readI32LE(offset + 16)
    let durationMs = nonNegFinite(readF32LE(offset + 20))
    let delayMs = nonNegFinite(readF32LE(offset + 24))
    let rawIter = readF32LE(offset + 28)
    let iterations: Float
    if rawIter.isNaN || rawIter <= 0 {
      iterations = 1
    } else if rawIter == .infinity {
      iterations = .infinity
    } else {
      iterations = rawIter
    }

    let curveKind = readI32LE(offset + 32)
    let p0 = finiteOr(readF32LE(offset + 36), 0)
    let p1 = finiteOr(readF32LE(offset + 40), 0)
    let p2 = finiteOr(readF32LE(offset + 44), 0)
    let p3 = finiteOr(readF32LE(offset + 48), 0)
    let restPacked = UInt32(bitPattern: readI32LE(offset + 52))
    let restDeltaRaw = restPacked & 0xFFFF
    let restSpeedRaw = (restPacked >> 16) & 0xFFFF
    let restDelta = restDeltaRaw == 0 ? NsAnimProtocol.defaultSpringRest : Float(restDeltaRaw) / 10000.0
    let restSpeed = restSpeedRaw == 0 ? NsAnimProtocol.defaultSpringRest : Float(restSpeedRaw) / 10000.0
    let trackCount = Int(readI32LE(offset + 56))
    let auxNodeId = readI32LE(offset + 60)
    guard trackCount > 0 else { return nil }

    var scan = offset + NsAnimProtocol.headerBytes
    for _ in 0..<trackCount {
      guard scan <= end - NsAnimProtocol.trackHeaderBytes else { return nil }
      let stopCount = Int(readI32LE(scan + 4))
      guard stopCount >= 2 else { return nil }
      scan += NsAnimProtocol.trackHeaderBytes
      guard stopCount <= (end - scan) / NsAnimProtocol.stopBytes else { return nil }
      scan += stopCount * NsAnimProtocol.stopBytes
    }

    var pos = offset + NsAnimProtocol.headerBytes
    var tracks: [NsDecodedAnimTrack] = []
    tracks.reserveCapacity(trackCount)

    for _ in 0..<trackCount {
      let propId = readI32LE(pos)
      let stopCount = Int(readI32LE(pos + 4))
      pos += NsAnimProtocol.trackHeaderBytes

      let isColor = propId == NsAnimProtocol.propBackgroundColor
      var offsets = [Float]()
      offsets.reserveCapacity(stopCount)
      var values = [Float]()
      var colorValues = [Int32]()
      if isColor {
        colorValues.reserveCapacity(stopCount)
      } else {
        values.reserveCapacity(stopCount)
      }
      var segCurves = [Int32]()
      segCurves.reserveCapacity(stopCount)
      var stopFlags = [Int32]()
      stopFlags.reserveCapacity(stopCount)

      for _ in 0..<stopCount {
        let off = max(0, min(1, finiteOr(readF32LE(pos), 0)))
        offsets.append(off)
        let rawVal = readI32LE(pos + 4)
        if isColor {
          colorValues.append(rawVal)
        } else {
          values.append(finiteOr(Float(bitPattern: UInt32(bitPattern: rawVal)), 0))
        }
        segCurves.append(readI32LE(pos + 8))
        stopFlags.append(readI32LE(pos + 12))
        pos += NsAnimProtocol.stopBytes
      }

      tracks.append(
        NsDecodedAnimTrack(
          propId: propId,
          offsets: offsets,
          values: values,
          colorValues: colorValues,
          segCurves: segCurves,
          stopFlags: stopFlags
        )
      )
    }

    return NsDecodedAnimProgram(
      animId: animId,
      auxNodeId: auxNodeId,
      kind: kind,
      flags: flags,
      durationMs: durationMs,
      delayMs: delayMs,
      iterations: iterations,
      curveKind: curveKind,
      p0: p0,
      p1: p1,
      p2: p2,
      p3: p3,
      restDelta: restDelta,
      restSpeed: restSpeed,
      tracks: tracks
    )
  }

  public static func decode(data: [UInt8]) -> NsDecodedAnimProgram? {
    data.withUnsafeBufferPointer { ptr in
      guard let base = ptr.baseAddress else { return nil }
      return decode(bytes: base, offset: 0, length: data.count)
    }
  }
}

/// Pure stateless math helpers matching `NsAnimMath.kt`.
public enum NsAnimMath {
  private static let springFixedDtSec: Float = 1.0 / 240.0

  public static func rgbaToArgb(_ rgba: Int32) -> Int32 {
    let bits = UInt32(bitPattern: rgba)
    let r = (bits >> 24) & 0xFF
    let g = (bits >> 16) & 0xFF
    let b = (bits >> 8) & 0xFF
    let a = bits & 0xFF
    return Int32(bitPattern: (a << 24) | (r << 16) | (g << 8) | b)
  }

  public static func argbToRgba(_ argb: Int32) -> Int32 {
    let bits = UInt32(bitPattern: argb)
    let a = (bits >> 24) & 0xFF
    let r = (bits >> 16) & 0xFF
    let g = (bits >> 8) & 0xFF
    let b = bits & 0xFF
    return Int32(bitPattern: (r << 24) | (g << 16) | (b << 8) | a)
  }

  public static func lerpRgba(from fromRgba: Int32, to toRgba: Int32, t: Float) -> Int32 {
    let fBits = UInt32(bitPattern: fromRgba)
    let tBits = UInt32(bitPattern: toRgba)
    let fr = Float((fBits >> 24) & 0xFF)
    let fg = Float((fBits >> 16) & 0xFF)
    let fb = Float((fBits >> 8) & 0xFF)
    let fa = Float(fBits & 0xFF)

    let tr = Float((tBits >> 24) & 0xFF)
    let tg = Float((tBits >> 16) & 0xFF)
    let tb = Float((tBits >> 8) & 0xFF)
    let ta = Float(tBits & 0xFF)

    func clampByte(_ v: Float) -> UInt32 {
      UInt32(max(0, min(255, v.rounded())))
    }

    let r = clampByte(fr + (tr - fr) * t)
    let g = clampByte(fg + (tg - fg) * t)
    let b = clampByte(fb + (tb - fb) * t)
    let a = clampByte(fa + (ta - fa) * t)
    return Int32(bitPattern: (r << 24) | (g << 16) | (b << 8) | a)
  }

  public static func cubicBezier(x1 x1Raw: Float, y1 y1Raw: Float, x2 x2Raw: Float, y2 y2Raw: Float, t: Float) -> Float {
    if t <= 0 { return 0 }
    if t >= 1 { return 1 }
    let x1 = max(0.0, min(1.0, Double(x1Raw)))
    let y1 = Double(y1Raw)
    let x2 = max(0.0, min(1.0, Double(x2Raw)))
    let y2 = Double(y2Raw)
    if x1 == y1 && x2 == y2 { return t }

    let cx = 3.0 * x1
    let bx = 3.0 * (x2 - x1) - cx
    let ax = 1.0 - cx - bx

    let cy = 3.0 * y1
    let by = 3.0 * (y2 - y1) - cy
    let ay = 1.0 - cy - by

    let target = Double(t)
    var u = target
    for _ in 0..<8 {
      let x = ((ax * u + bx) * u + cx) * u
      let err = x - target
      if abs(err) < 1e-6 {
        return Float(((ay * u + by) * u + cy) * u)
      }
      let dx = (3.0 * ax * u + 2.0 * bx) * u + cx
      if abs(dx) < 1e-6 { break }
      u -= err / dx
      if u < 0.0 || u > 1.0 { break }
    }

    var lo = 0.0
    var hi = 1.0
    u = target
    for _ in 0..<16 {
      let x = ((ax * u + bx) * u + cx) * u
      if abs(x - target) < 1e-6 || (hi - lo) < 1e-6 { break }
      if x < target { lo = u } else { hi = u }
      u = (lo + hi) * 0.5
    }
    return Float(((ay * u + by) * u + cy) * u)
  }

  public static func steps(count countRaw: Float, jumpEnd: Bool, t: Float) -> Float {
    if t <= 0 { return 0 }
    if t >= 1 { return 1 }
    let count = max(1, Int(countRaw.rounded()))
    let scaled = t * Float(count)
    let step = jumpEnd ? floor(scaled) : ceil(scaled)
    return max(0, min(1, step / Float(count)))
  }

  public static func evaluatePresetOrBezier(
    curveKind: Int32,
    p0: Float,
    p1: Float,
    p2: Float,
    p3: Float,
    t: Float
  ) -> Float {
    switch curveKind {
    case NsAnimProtocol.curveLinear: return t
    case NsAnimProtocol.curveEase: return cubicBezier(x1: 0.25, y1: 0.1, x2: 0.25, y2: 1.0, t: t)
    case NsAnimProtocol.curveEaseIn: return cubicBezier(x1: 0.42, y1: 0.0, x2: 1.0, y2: 1.0, t: t)
    case NsAnimProtocol.curveEaseOut: return cubicBezier(x1: 0.0, y1: 0.0, x2: 0.58, y2: 1.0, t: t)
    case NsAnimProtocol.curveEaseInOut: return cubicBezier(x1: 0.42, y1: 0.0, x2: 0.58, y2: 1.0, t: t)
    case NsAnimProtocol.curveCubicBezier: return cubicBezier(x1: p0, y1: p1, x2: p2, y2: p3, t: t)
    case NsAnimProtocol.curveSteps: return steps(count: p0, jumpEnd: p1 != 0, t: t)
    default: return t
    }
  }

  public static func stepSpringSubstepped(
    pos: Float,
    vel: Float,
    target: Float,
    stiffness: Float,
    damping: Float,
    mass: Float,
    stepSec: Float
  ) -> (pos: Float, vel: Float) {
    var curPos = pos
    var curVel = vel
    var remaining = max(0, stepSec)
    let safeMass = mass > 0.0001 ? mass : 1.0
    while remaining > 0 {
      let h = min(remaining, springFixedDtSec)
      let accel = (-stiffness * (curPos - target) - damping * curVel) / safeMass
      curVel += accel * h
      curPos += curVel * h
      remaining -= h
    }
    return (curPos, curVel)
  }

  public static func computeDirectedT(
    activeElapsedMs: Float,
    durationMs: Float,
    reverse: Bool,
    alternate: Bool
  ) -> Float {
    guard durationMs > 0 else { return reverse ? 0 : 1 }
    let rawIter = activeElapsedMs / durationMs
    let iterIndex = Int(floor(rawIter))
    let localT = max(0, min(1, rawIter - Float(iterIndex)))
    let isRev = reverse != (alternate && (iterIndex & 1) == 1)
    return isRev ? (1 - localT) : localT
  }

  public static func computeFinalDirectedT(iterations: Float, reverse: Bool, alternate: Bool) -> Float {
    if iterations == .infinity { return reverse ? 0 : 1 }
    let iterIndex = max(0, Int(ceil(iterations)) - 1)
    let frac = iterations - floor(iterations)
    let rawEnd: Float = frac > 0 ? frac : 1
    let isRev = reverse != (alternate && (iterIndex & 1) == 1)
    return isRev ? (1 - rawEnd) : rawEnd
  }

  public static func resolveSegmentIndex(offsets: [Float], tClamped: Float) -> Int {
    let last = offsets.count - 1
    guard last > 0 else { return 0 }
    for s in 0..<last where tClamped <= offsets[s + 1] {
      return s
    }
    return last - 1
  }

  public static func evaluateSegmentEased(
    offsets: [Float],
    seg: Int,
    segCurve: Int32,
    defaultCurve: Int32,
    p0: Float,
    p1: Float,
    p2: Float,
    p3: Float,
    tClamped: Float
  ) -> Float {
    let off0 = offsets[seg]
    let off1 = offsets[seg + 1]
    let span = off1 - off0
    let localT: Float
    if span <= 0 {
      localT = tClamped >= off1 ? 1 : 0
    } else {
      localT = max(0, min(1, (tClamped - off0) / span))
    }
    let curve = (segCurve == NsAnimProtocol.segCurveInherit || segCurve < 0) ? defaultCurve : segCurve
    return evaluatePresetOrBezier(curveKind: curve, p0: p0, p1: p1, p2: p2, p3: p3, t: localT)
  }
}

/// UIKit `CADisplayLink`-backed `"NSA1"` animation engine matching `NsAnimationEngine.kt`.
public final class NsIosAnimationEngine: NSObject {
  private let viewLookup: (Int32) -> NsPlatformView?
  private let emitEvent: (Int32, String, String) -> Void

  #if canImport(UIKit)
  private final class TransformState {
    var translateX: CGFloat = 0
    var translateY: CGFloat = 0
    var scaleX: CGFloat = 1
    var scaleY: CGFloat = 1
    var rotateDeg: CGFloat = 0
    var rotateXDeg: CGFloat = 0
    var rotateYDeg: CGFloat = 0

    func apply(to view: UIView) {
      var t = CATransform3DIdentity
      t = CATransform3DTranslate(t, translateX, translateY, 0)
      if rotateXDeg != 0 || rotateYDeg != 0 {
        t.m34 = -1.0 / 1000.0
      }
      if rotateDeg != 0 {
        t = CATransform3DRotate(t, rotateDeg * .pi / 180.0, 0, 0, 1)
      }
      if rotateXDeg != 0 {
        t = CATransform3DRotate(t, rotateXDeg * .pi / 180.0, 1, 0, 0)
      }
      if rotateYDeg != 0 {
        t = CATransform3DRotate(t, rotateYDeg * .pi / 180.0, 0, 1, 0)
      }
      if scaleX != 1 || scaleY != 1 {
        t = CATransform3DScale(t, scaleX, scaleY, 1)
      }
      view.layer.transform = t
    }
  }

  private final class ActiveTrack {
    let spec: NsDecodedAnimTrack
    var values: [Float]
    var colorValues: [Int32]
    var springPos: Float
    var springVel: Float

    init(spec: NsDecodedAnimTrack, values: [Float], colorValues: [Int32], springPos: Float, springVel: Float) {
      self.spec = spec
      self.values = values
      self.colorValues = colorValues
      self.springPos = springPos
      self.springVel = springVel
    }
  }

  private final class ActiveAnimation {
    let nodeId: Int32
    let program: NsDecodedAnimProgram
    let tracks: [ActiveTrack]
    var elapsedMs: Float = 0
    var paused: Bool = false
    var playbackRate: Float = 1.0
    var startedEmitted: Bool = false

    init(nodeId: Int32, program: NsDecodedAnimProgram, tracks: [ActiveTrack]) {
      self.nodeId = nodeId
      self.program = program
      self.tracks = tracks
    }
  }

  private var transformStates: [ObjectIdentifier: TransformState] = [:]
  private var activeById: [Int32: ActiveAnimation] = [:]
  private var activeOrder: [Int32] = []
  private var displayLink: CADisplayLink?
  private var lastTimestamp: CFTimeInterval = 0
  #endif

  public init(
    viewLookup: @escaping (Int32) -> NsPlatformView?,
    emitEvent: @escaping (Int32, String, String) -> Void
  ) {
    self.viewLookup = viewLookup
    self.emitEvent = emitEvent
    super.init()
  }

  public var activeCount: Int {
    #if canImport(UIKit)
    return activeById.count
    #else
    return 0
    #endif
  }

  public func applyTransform(view: NsPlatformView, propId: Int32, value: Float, unit: Int32) {
    #if canImport(UIKit)
    if propId != NsAnimProtocol.transformReset && !value.isFinite { return }
    let key = ObjectIdentifier(view)
    let state = transformStates[key] ?? {
      let s = TransformState()
      transformStates[key] = s
      return s
    }()

    switch propId {
    case NsAnimProtocol.transformTranslateX:
      state.translateX = CGFloat(value)
    case NsAnimProtocol.transformTranslateY:
      state.translateY = CGFloat(value)
    case NsAnimProtocol.transformScaleX:
      state.scaleX = CGFloat(value)
    case NsAnimProtocol.transformScaleY:
      state.scaleY = CGFloat(value)
    case NsAnimProtocol.transformRotate:
      state.rotateDeg = CGFloat(value)
    case NsAnimProtocol.transformRotateX:
      state.rotateXDeg = CGFloat(value)
    case NsAnimProtocol.transformRotateY:
      state.rotateYDeg = CGFloat(value)
    case NsAnimProtocol.transformOriginX:
      view.layer.anchorPoint = CGPoint(x: CGFloat(value), y: view.layer.anchorPoint.y)
      return
    case NsAnimProtocol.transformOriginY:
      view.layer.anchorPoint = CGPoint(x: view.layer.anchorPoint.x, y: CGFloat(value))
      return
    case NsAnimProtocol.transformReset:
      state.translateX = 0
      state.translateY = 0
      state.scaleX = 1
      state.scaleY = 1
      state.rotateDeg = 0
      state.rotateXDeg = 0
      state.rotateYDeg = 0
      view.layer.anchorPoint = CGPoint(x: 0.5, y: 0.5)
    default:
      return
    }
    state.apply(to: view)
    #endif
  }

  public func submitBinary(nodeId: Int32, bytes: UnsafePointer<UInt8>, offset: Int, length: Int) {
    guard let program = NsAnimProgramDecoder.decode(bytes: bytes, offset: offset, length: length) else {
      return
    }
    #if canImport(UIKit)
    guard let view = viewLookup(nodeId) else { return }
    if program.interruptExisting {
      cancelForNode(nodeId, commit: false)
    } else if let prev = activeById[program.animId] {
      finishOrCancel(prev, finished: false, commit: prev.program.commitOnCancel)
    }

    var builtTracks: [ActiveTrack] = []
    builtTracks.reserveCapacity(program.tracks.count)
    for spec in program.tracks {
      var vals = spec.values
      var cols = spec.colorValues
      let isColor = spec.propId == NsAnimProtocol.propBackgroundColor
      if let firstFlag = spec.stopFlags.first, (firstFlag & NsAnimProtocol.stopFlagFromCurrent) != 0 {
        if isColor {
          if !cols.isEmpty { cols[0] = readColorRgba(view) }
        } else if !vals.isEmpty {
          vals[0] = readScalar(view, propId: spec.propId)
        }
      }
      let startVal = isColor ? 0 : (vals.first ?? 0)
      let startVel: Float = program.isSpring ? program.p3 : 0
      builtTracks.append(ActiveTrack(spec: spec, values: vals, colorValues: cols, springPos: startVal, springVel: startVel))
    }

    let anim = ActiveAnimation(nodeId: nodeId, program: program, tracks: builtTracks)
    activeById[program.animId] = anim
    activeOrder.append(program.animId)

    if program.fillBackwards && program.delayMs > 0 {
      applyProgram(anim, view: view, t: program.reverse ? 1 : 0)
    }
    if program.delayMs <= 0 && !program.isSpring && program.durationMs <= 0 {
      emitStartIfNeeded(anim)
      let finalT = NsAnimMath.computeFinalDirectedT(iterations: program.iterations, reverse: program.reverse, alternate: program.alternate)
      applyProgram(anim, view: view, t: finalT)
      removeAnimation(program.animId)
      emitEvent(nodeId, "anim:finish", String(program.animId))
      return
    }
    ensureDisplayLinkRunning()
    #else
    emitEvent(nodeId, "anim:start", String(program.animId))
    emitEvent(nodeId, "anim:finish", String(program.animId))
    #endif
  }

  public func control(nodeId: Int32, controlOp: Int32, animId: Int32, arg1: Int32) {
    #if canImport(UIKit)
    switch controlOp {
    case NsAnimProtocol.ctrlCancel:
      if let anim = activeById[animId] {
        finishOrCancel(anim, finished: false, commit: anim.program.commitOnCancel)
      }
    case NsAnimProtocol.ctrlPause:
      activeById[animId]?.paused = true
    case NsAnimProtocol.ctrlResume:
      activeById[animId]?.paused = false
      ensureDisplayLinkRunning()
    case NsAnimProtocol.ctrlFinish:
      if let anim = activeById[animId] {
        finishOrCancel(anim, finished: true, commit: true)
      }
    case NsAnimProtocol.ctrlSeek:
      if let anim = activeById[animId], let view = viewLookup(anim.nodeId) {
        let seekMs = max(0, Float(bitPattern: UInt32(bitPattern: arg1)))
        anim.elapsedMs = anim.program.delayMs + seekMs
        if !anim.program.isSpring && anim.program.durationMs > 0 {
          let t = NsAnimMath.computeDirectedT(
            activeElapsedMs: seekMs,
            durationMs: anim.program.durationMs,
            reverse: anim.program.reverse,
            alternate: anim.program.alternate
          )
          applyProgram(anim, view: view, t: t)
        }
      }
    case NsAnimProtocol.ctrlCancelNode:
      cancelForNode(nodeId, commit: false)
    case NsAnimProtocol.ctrlSetPlaybackRate:
      let rate = Float(bitPattern: UInt32(bitPattern: arg1))
      if rate.isFinite, rate >= 0 {
        activeById[animId]?.playbackRate = rate
      }
    default:
      break
    }
    #endif
  }

  public func onNodeDestroyed(_ nodeId: Int32) {
    #if canImport(UIKit)
    if let view = viewLookup(nodeId) {
      transformStates.removeValue(forKey: ObjectIdentifier(view))
    }
    cancelForNode(nodeId, commit: false)
    #endif
  }

  public func reset() {
    #if canImport(UIKit)
    displayLink?.invalidate()
    displayLink = nil
    lastTimestamp = 0
    activeById.removeAll()
    activeOrder.removeAll()
    transformStates.removeAll()
    #endif
  }

  #if canImport(UIKit)
  private func cancelForNode(_ nodeId: Int32, commit: Bool) {
    let ids = activeOrder.filter { activeById[$0]?.nodeId == nodeId }
    for id in ids {
      if let anim = activeById[id] {
        finishOrCancel(anim, finished: false, commit: commit)
      }
    }
  }

  private func emitStartIfNeeded(_ anim: ActiveAnimation) {
    if !anim.startedEmitted {
      anim.startedEmitted = true
      emitEvent(anim.nodeId, "anim:start", String(anim.program.animId))
    }
  }

  private func removeAnimation(_ animId: Int32) {
    activeById.removeValue(forKey: animId)
    activeOrder.removeAll { $0 == animId }
    if activeById.isEmpty {
      displayLink?.invalidate()
      displayLink = nil
      lastTimestamp = 0
    }
  }

  private func finishOrCancel(_ anim: ActiveAnimation, finished: Bool, commit: Bool) {
    if commit, let view = viewLookup(anim.nodeId) {
      if anim.program.isSpring {
        for track in anim.tracks where track.spec.propId != NsAnimProtocol.propBackgroundColor {
          if let target = track.values.last {
            applyScalar(view, propId: track.spec.propId, value: target)
          }
        }
      } else {
        let finalT = NsAnimMath.computeFinalDirectedT(
          iterations: anim.program.iterations,
          reverse: anim.program.reverse,
          alternate: anim.program.alternate
        )
        applyProgram(anim, view: view, t: finalT)
      }
    }
    removeAnimation(anim.program.animId)
    emitEvent(anim.nodeId, finished ? "anim:finish" : "anim:cancel", String(anim.program.animId))
  }

  private func ensureDisplayLinkRunning() {
    guard displayLink == nil, !activeById.isEmpty else { return }
    lastTimestamp = 0
    let link = CADisplayLink(target: self, selector: #selector(handleDisplayLink(_:)))
    link.add(to: .main, forMode: .common)
    displayLink = link
  }

  @objc private func handleDisplayLink(_ link: CADisplayLink) {
    let dtSec: Float
    if lastTimestamp == 0 {
      dtSec = 1.0 / 60.0
    } else {
      dtSec = Float(max(0, min(0.05, link.timestamp - lastTimestamp)))
    }
    lastTimestamp = link.timestamp

    let ids = activeOrder
    for id in ids {
      guard let anim = activeById[id] else { continue }
      if anim.paused { continue }
      guard let view = viewLookup(anim.nodeId) else {
        removeAnimation(id)
        emitEvent(anim.nodeId, "anim:cancel", String(id))
        continue
      }

      let stepMs = dtSec * 1000.0 * anim.playbackRate
      anim.elapsedMs += stepMs
      if anim.elapsedMs < anim.program.delayMs {
        continue
      }
      emitStartIfNeeded(anim)
      let activeElapsedMs = anim.elapsedMs - anim.program.delayMs

      if anim.program.isSpring {
        let stiffness = anim.program.p0 > 0 ? anim.program.p0 : 180.0
        let damping = anim.program.p1 > 0 ? anim.program.p1 : 18.0
        let mass = anim.program.p2 > 0 ? anim.program.p2 : 1.0
        var allSettled = true
        for track in anim.tracks {
          let spec = track.spec
          if spec.propId == NsAnimProtocol.propBackgroundColor { continue }
          guard let target = track.values.last else { continue }
          let next = NsAnimMath.stepSpringSubstepped(
            pos: track.springPos,
            vel: track.springVel,
            target: target,
            stiffness: stiffness,
            damping: damping,
            mass: mass,
            stepSec: dtSec * anim.playbackRate
          )
          track.springPos = next.pos
          track.springVel = next.vel
          applyScalar(view, propId: spec.propId, value: next.pos)
          if abs(next.pos - target) > anim.program.restDelta || abs(next.vel) > anim.program.restSpeed {
            allSettled = false
          }
        }
        if allSettled {
          finishOrCancel(anim, finished: true, commit: true)
        }
      } else {
        let totalDurMs = anim.program.iterations == .infinity
          ? Float.infinity
          : anim.program.durationMs * anim.program.iterations
        if activeElapsedMs >= totalDurMs {
          finishOrCancel(anim, finished: true, commit: true)
        } else {
          let t = NsAnimMath.computeDirectedT(
            activeElapsedMs: activeElapsedMs,
            durationMs: anim.program.durationMs,
            reverse: anim.program.reverse,
            alternate: anim.program.alternate
          )
          applyProgram(anim, view: view, t: t)
        }
      }
    }
  }

  private func applyProgram(_ anim: ActiveAnimation, view: UIView, t: Float) {
    let p = anim.program
    let tClamped = max(0, min(1, t))
    for track in anim.tracks {
      let spec = track.spec
      let seg = NsAnimMath.resolveSegmentIndex(offsets: spec.offsets, tClamped: tClamped)
      let eased = NsAnimMath.evaluateSegmentEased(
        offsets: spec.offsets,
        seg: seg,
        segCurve: spec.segCurves[seg],
        defaultCurve: p.curveKind,
        p0: p.p0,
        p1: p.p1,
        p2: p.p2,
        p3: p.p3,
        tClamped: tClamped
      )
      if spec.propId == NsAnimProtocol.propBackgroundColor {
        let c0 = track.colorValues[seg]
        let c1 = track.colorValues[min(seg + 1, track.colorValues.count - 1)]
        applyColorRgba(view, rgba: NsAnimMath.lerpRgba(from: c0, to: c1, t: eased))
      } else {
        let v0 = track.values[seg]
        let v1 = track.values[min(seg + 1, track.values.count - 1)]
        applyScalar(view, propId: spec.propId, value: v0 + (v1 - v0) * eased)
      }
    }
  }

  private func readScalar(_ view: UIView, propId: Int32) -> Float {
    let state = transformStates[ObjectIdentifier(view)]
    switch propId {
    case NsAnimProtocol.propTranslateX: return Float(state?.translateX ?? 0)
    case NsAnimProtocol.propTranslateY: return Float(state?.translateY ?? 0)
    case NsAnimProtocol.propScaleX: return Float(state?.scaleX ?? 1)
    case NsAnimProtocol.propScaleY: return Float(state?.scaleY ?? 1)
    case NsAnimProtocol.propRotate: return Float(state?.rotateDeg ?? 0)
    case NsAnimProtocol.propRotateX: return Float(state?.rotateXDeg ?? 0)
    case NsAnimProtocol.propRotateY: return Float(state?.rotateYDeg ?? 0)
    case NsAnimProtocol.propOpacity: return Float(view.alpha)
    case NsAnimProtocol.propWidth: return Float(view.bounds.size.width)
    case NsAnimProtocol.propHeight: return Float(view.bounds.size.height)
    case NsAnimProtocol.propBorderRadius: return Float(view.layer.cornerRadius)
    case NsAnimProtocol.propElevation: return Float(view.layer.shadowRadius)
    default: return 0
    }
  }

  private func readColorRgba(_ view: UIView) -> Int32 {
    guard let bg = view.backgroundColor else { return 0 }
    var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
    bg.getRed(&r, green: &g, blue: &b, alpha: &a)
    let ri = UInt32(max(0, min(255, (r * 255).rounded())))
    let gi = UInt32(max(0, min(255, (g * 255).rounded())))
    let bi = UInt32(max(0, min(255, (b * 255).rounded())))
    let ai = UInt32(max(0, min(255, (a * 255).rounded())))
    return Int32(bitPattern: (ri << 24) | (gi << 16) | (bi << 8) | ai)
  }

  private func applyScalar(_ view: UIView, propId: Int32, value: Float) {
    guard value.isFinite else { return }
    switch propId {
    case NsAnimProtocol.propTranslateX:
      applyTransform(view: view, propId: NsAnimProtocol.transformTranslateX, value: value, unit: 0)
    case NsAnimProtocol.propTranslateY:
      applyTransform(view: view, propId: NsAnimProtocol.transformTranslateY, value: value, unit: 0)
    case NsAnimProtocol.propScaleX:
      applyTransform(view: view, propId: NsAnimProtocol.transformScaleX, value: value, unit: 0)
    case NsAnimProtocol.propScaleY:
      applyTransform(view: view, propId: NsAnimProtocol.transformScaleY, value: value, unit: 0)
    case NsAnimProtocol.propRotate:
      applyTransform(view: view, propId: NsAnimProtocol.transformRotate, value: value, unit: 0)
    case NsAnimProtocol.propRotateX:
      applyTransform(view: view, propId: NsAnimProtocol.transformRotateX, value: value, unit: 0)
    case NsAnimProtocol.propRotateY:
      applyTransform(view: view, propId: NsAnimProtocol.transformRotateY, value: value, unit: 0)
    case NsAnimProtocol.propOpacity:
      view.alpha = CGFloat(max(0, min(1, value)))
    case NsAnimProtocol.propWidth:
      var frame = view.frame
      frame.size.width = CGFloat(max(0, value))
      view.frame = frame
    case NsAnimProtocol.propHeight:
      var frame = view.frame
      frame.size.height = CGFloat(max(0, value))
      view.frame = frame
    case NsAnimProtocol.propBorderRadius:
      view.layer.cornerRadius = CGFloat(max(0, value))
    case NsAnimProtocol.propElevation:
      let el = CGFloat(max(0, value))
      view.layer.shadowColor = UIColor.black.cgColor
      view.layer.shadowOffset = CGSize(width: 0, height: el * 0.5)
      view.layer.shadowRadius = el
      view.layer.shadowOpacity = el > 0 ? 0.22 : 0
    default:
      break
    }
  }

  private func applyColorRgba(_ view: UIView, rgba: Int32) {
    view.backgroundColor = NsIosColor.fromRgba(rgba)
  }
  #endif
}
