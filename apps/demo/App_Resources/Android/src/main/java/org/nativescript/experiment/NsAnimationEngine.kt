package org.nativescript.experiment

import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.view.Choreographer
import android.view.View
import java.nio.ByteBuffer
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.roundToInt

/**
 * UI-thread Choreographer animation engine driven by raw little-endian `"NSA1"` binary programs
 * from the SAB command ring (`OP_HOST_ANIM_SUBMIT = 0x68` / `OP_HOST_ANIM_CONTROL = 0x69`) and
 * immediate transforms (`OP_HOST_SET_TRANSFORM = 0x67`).
 *
 * Uses one shared [Choreographer.FrameCallback] that starts on the first unpaused animation and
 * stops automatically when the active set drains or pauses (zero idle CPU).
 */
internal class NsAnimationEngine(
    private val viewLookup: (Int) -> View?,
    private val densityProvider: () -> Float,
    private val eventEmitter: (nodeId: Int, eventName: String, value: String) -> Unit,
) {
    companion object {
        const val NSA1_MAGIC = 0x4E534131 // "NSA1"
        const val NSA1_VERSION = 1
        private const val HEADER_BYTES = 64
        private const val TRACK_HEADER_BYTES = 8
        private const val STOP_BYTES = 16

        // ns_transform_prop_t (OP_HOST_SET_TRANSFORM = 0x67)
        const val TRANSFORM_TRANSLATE_X = 1
        const val TRANSFORM_TRANSLATE_Y = 2
        const val TRANSFORM_SCALE_X = 3
        const val TRANSFORM_SCALE_Y = 4
        const val TRANSFORM_ROTATE = 5
        const val TRANSFORM_ROTATE_X = 6
        const val TRANSFORM_ROTATE_Y = 7
        const val TRANSFORM_ORIGIN_X = 8
        const val TRANSFORM_ORIGIN_Y = 9
        const val TRANSFORM_RESET = 10

        // ns_anim_kind_t
        const val KIND_TIMING = 1
        const val KIND_SPRING = 2
        const val KIND_KEYFRAMES = 3
        const val KIND_SHARED_ELEMENT = 4

        // ns_anim_control_t (OP_HOST_ANIM_CONTROL = 0x69)
        const val CTRL_CANCEL = 1
        const val CTRL_PAUSE = 2
        const val CTRL_RESUME = 3
        const val CTRL_FINISH = 4
        const val CTRL_SEEK = 5
        const val CTRL_CANCEL_NODE = 6
        const val CTRL_SET_PLAYBACK_RATE = 7

        // ns_anim_track_prop_t
        const val PROP_TRANSLATE_X = 1
        const val PROP_TRANSLATE_Y = 2
        const val PROP_SCALE_X = 3
        const val PROP_SCALE_Y = 4
        const val PROP_ROTATE = 5
        const val PROP_ROTATE_X = 6
        const val PROP_ROTATE_Y = 7
        const val PROP_OPACITY = 8
        const val PROP_BACKGROUND_COLOR = 9
        const val PROP_WIDTH = 10
        const val PROP_HEIGHT = 11
        const val PROP_BORDER_RADIUS = 12
        const val PROP_ELEVATION = 13

        // ns_anim_curve_kind_t
        const val CURVE_LINEAR = 0
        const val CURVE_EASE = 1
        const val CURVE_EASE_IN = 2
        const val CURVE_EASE_OUT = 3
        const val CURVE_EASE_IN_OUT = 4
        const val CURVE_CUBIC_BEZIER = 5
        const val CURVE_SPRING = 6
        const val CURVE_STEPS = 7

        // ns_anim_flag_t
        const val FLAG_FILL_FORWARDS = 0x01
        const val FLAG_FILL_BACKWARDS = 0x02
        const val FLAG_DIRECTION_REVERSE = 0x04
        const val FLAG_DIRECTION_ALTERNATE = 0x08
        const val FLAG_COMMIT_ON_CANCEL = 0x10
        const val FLAG_INTERRUPT_EXISTING = 0x20

        // Stop flags
        private const val STOP_FLAG_FROM_CURRENT = 0x01

        // Event names
        private const val EVENT_START = "anim:start"
        private const val EVENT_FINISH = "anim:finish"
        private const val EVENT_CANCEL = "anim:cancel"

        // Spring integration constants (semi-implicit Euler, sub-stepped)
        private const val MAX_FRAME_DT_SEC = 0.064f
        private const val SPRING_FIXED_DT_SEC = 1f / 240f
        private const val DEFAULT_SPRING_REST = 0.001f
        private const val DEFAULT_SEEK_SPRING_SPAN_SEC = 2.0f

        private fun readIntLE(buf: ByteBuffer, pos: Int): Int {
            val b0 = buf.get(pos).toInt() and 0xFF
            val b1 = buf.get(pos + 1).toInt() and 0xFF
            val b2 = buf.get(pos + 2).toInt() and 0xFF
            val b3 = buf.get(pos + 3).toInt() and 0xFF
            return b0 or (b1 shl 8) or (b2 shl 16) or (b3 shl 24)
        }

        private fun finiteOr(value: Float, fallback: Float): Float =
            if (value.isFinite()) value else fallback

        private fun rgbaToArgb(rgba: Int): Int {
            val r = (rgba ushr 24) and 0xFF
            val g = (rgba ushr 16) and 0xFF
            val b = (rgba ushr 8) and 0xFF
            val a = rgba and 0xFF
            return Color.argb(a, r, g, b)
        }

        private fun argbToRgba(argb: Int): Int {
            val a = (argb ushr 24) and 0xFF
            val r = (argb ushr 16) and 0xFF
            val g = (argb ushr 8) and 0xFF
            val b = argb and 0xFF
            return (r shl 24) or (g shl 16) or (b shl 8) or a
        }

        private fun lerpRgba(fromRgba: Int, toRgba: Int, t: Float): Int {
            val fr = (fromRgba ushr 24) and 0xFF
            val fg = (fromRgba ushr 16) and 0xFF
            val fb = (fromRgba ushr 8) and 0xFF
            val fa = fromRgba and 0xFF

            val tr = (toRgba ushr 24) and 0xFF
            val tg = (toRgba ushr 16) and 0xFF
            val tb = (toRgba ushr 8) and 0xFF
            val ta = toRgba and 0xFF

            val r = (fr + (tr - fr) * t).roundToInt().coerceIn(0, 255)
            val g = (fg + (tg - fg) * t).roundToInt().coerceIn(0, 255)
            val b = (fb + (tb - fb) * t).roundToInt().coerceIn(0, 255)
            val a = (fa + (ta - fa) * t).roundToInt().coerceIn(0, 255)
            return (r shl 24) or (g shl 16) or (b shl 8) or a
        }

        private fun evalCubicBezier(x1Raw: Float, y1Raw: Float, x2Raw: Float, y2Raw: Float, t: Float): Float {
            if (t <= 0f) return 0f
            if (t >= 1f) return 1f
            val x1 = x1Raw.toDouble().coerceIn(0.0, 1.0)
            val y1 = y1Raw.toDouble()
            val x2 = x2Raw.toDouble().coerceIn(0.0, 1.0)
            val y2 = y2Raw.toDouble()
            if (x1 == y1 && x2 == y2) return t

            val cx = 3.0 * x1
            val bx = 3.0 * (x2 - x1) - cx
            val ax = 1.0 - cx - bx

            val cy = 3.0 * y1
            val by = 3.0 * (y2 - y1) - cy
            val ay = 1.0 - cy - by

            val target = t.toDouble()
            var u = target
            for (i in 0 until 8) {
                val x = ((ax * u + bx) * u + cx) * u
                val err = x - target
                if (abs(err) < 1e-6) {
                    return (((ay * u + by) * u + cy) * u).toFloat()
                }
                val dx = (3.0 * ax * u + 2.0 * bx) * u + cx
                if (abs(dx) < 1e-6) break
                u -= err / dx
                if (u < 0.0 || u > 1.0) break
            }

            var lo = 0.0
            var hi = 1.0
            u = target
            for (i in 0 until 16) {
                val x = ((ax * u + bx) * u + cx) * u
                if (abs(x - target) < 1e-6 || (hi - lo) < 1e-6) break
                if (x < target) lo = u else hi = u
                u = (lo + hi) * 0.5
            }
            return (((ay * u + by) * u + cy) * u).toFloat()
        }

        private fun evalSteps(countRaw: Float, jumpEnd: Boolean, t: Float): Float {
            if (t <= 0f) return 0f
            if (t >= 1f) return 1f
            val count = countRaw.roundToInt().coerceAtLeast(1)
            val scaled = t * count
            val step = if (jumpEnd) floor(scaled) else ceil(scaled)
            return (step / count).coerceIn(0f, 1f)
        }

        private fun evalCurve(
            curveKind: Int,
            p0: Float,
            p1: Float,
            p2: Float,
            p3: Float,
            t: Float,
        ): Float = when (curveKind) {
            CURVE_LINEAR -> t
            CURVE_EASE -> evalCubicBezier(0.25f, 0.1f, 0.25f, 1.0f, t)
            CURVE_EASE_IN -> evalCubicBezier(0.42f, 0.0f, 1.0f, 1.0f, t)
            CURVE_EASE_OUT -> evalCubicBezier(0.0f, 0.0f, 0.58f, 1.0f, t)
            CURVE_EASE_IN_OUT -> evalCubicBezier(0.42f, 0.0f, 0.58f, 1.0f, t)
            CURVE_CUBIC_BEZIER -> evalCubicBezier(p0, p1, p2, p3, t)
            CURVE_STEPS -> evalSteps(p0, p1 != 0f, t)
            else -> t
        }
    }

    private class ActiveTrack(
        val propId: Int,
        val offsets: FloatArray,
        val values: FloatArray,
        val colorValues: IntArray,
        val segCurves: IntArray,
        val stopFlags: IntArray,
    ) {
        var initialFloat: Float = 0f
        var initialColor: Int = 0
        var hasInitial: Boolean = false
        var currentFloat: Float = 0f
        var currentColor: Int = 0
        var springPos: Float = 0f
        var springVel: Float = 0f
        var settled: Boolean = false
    }

    private class ActiveAnim(
        val animId: Int,
        val nodeId: Int,
        val auxNodeId: Int,
        val kind: Int,
        val flags: Int,
        val durationMs: Float,
        val delayMs: Float,
        val iterations: Float,
        val curveKind: Int,
        val p0: Float,
        val p1: Float,
        val p2: Float,
        val p3: Float,
        val restDelta: Float,
        val restSpeed: Float,
        val tracks: ArrayList<ActiveTrack>,
    ) {
        val isSpring: Boolean = kind == KIND_SPRING || curveKind == CURVE_SPRING
        val reverse: Boolean = (flags and FLAG_DIRECTION_REVERSE) != 0
        val alternate: Boolean = (flags and FLAG_DIRECTION_ALTERNATE) != 0
        val fillForwards: Boolean = (flags and FLAG_FILL_FORWARDS) != 0
        val fillBackwards: Boolean = (flags and FLAG_FILL_BACKWARDS) != 0
        val commitOnCancel: Boolean = (flags and FLAG_COMMIT_ON_CANCEL) != 0

        var elapsedMs: Float = 0f
        var playbackRate: Float = 1f
        var paused: Boolean = false
        var startedEmitted: Boolean = false
    }

    private val active = ArrayList<ActiveAnim>(8)
    private val pendingEventNodeIds = ArrayList<Int>(4)
    private val pendingEventNames = ArrayList<String>(4)
    private val pendingEventValues = ArrayList<String>(4)

    private var choreographer: Choreographer? = null
    private var callbackScheduled = false
    private var lastFrameNanos = 0L

    private val frameCallback = Choreographer.FrameCallback { frameTimeNanos ->
        onFrame(frameTimeNanos)
    }

    /** Applies an immediate transform property (`OP_HOST_SET_TRANSFORM = 0x67`) to [view]. */
    fun applyTransform(view: View, propId: Int, value: Float, unit: Int, density: Float) {
        if (propId != TRANSFORM_RESET && !value.isFinite()) return
        val scale = if (unit == 0) density else 1f
        when (propId) {
            TRANSFORM_TRANSLATE_X -> view.translationX = value * scale
            TRANSFORM_TRANSLATE_Y -> view.translationY = value * scale
            TRANSFORM_SCALE_X -> view.scaleX = value
            TRANSFORM_SCALE_Y -> view.scaleY = value
            TRANSFORM_ROTATE -> view.rotation = value
            TRANSFORM_ROTATE_X -> view.rotationX = value
            TRANSFORM_ROTATE_Y -> view.rotationY = value
            TRANSFORM_ORIGIN_X -> view.pivotX = view.width * value
            TRANSFORM_ORIGIN_Y -> view.pivotY = view.height * value
            TRANSFORM_RESET -> {
                view.translationX = 0f
                view.translationY = 0f
                view.scaleX = 1f
                view.scaleY = 1f
                view.rotation = 0f
                view.rotationX = 0f
                view.rotationY = 0f
                view.pivotX = view.width * 0.5f
                view.pivotY = view.height * 0.5f
            }
        }
    }

    /**
     * Parses and schedules a raw little-endian `"NSA1"` binary animation program directly from
     * [slab] in `[offset, offset + length)`. Never mutates [slab]'s position or byte order.
     */
    fun submitBinary(nodeId: Int, slab: ByteBuffer, offset: Int, length: Int): Boolean {
        if (nodeId == 0) return false
        val limit = slab.limit()
        if (offset < 0 || length < HEADER_BYTES || offset > limit - length) return false
        val end = offset + length

        if (readIntLE(slab, offset) != NSA1_MAGIC) return false
        if (readIntLE(slab, offset + 4) != NSA1_VERSION) return false

        val animId = readIntLE(slab, offset + 8)
        val kind = readIntLE(slab, offset + 12)
        if (kind !in KIND_TIMING..KIND_SHARED_ELEMENT) return false

        val flags = readIntLE(slab, offset + 16)
        val durationMs = Float.fromBits(readIntLE(slab, offset + 20)).let {
            if (it.isFinite() && it >= 0f) it else 0f
        }
        val delayMs = Float.fromBits(readIntLE(slab, offset + 24)).let {
            if (it.isFinite() && it >= 0f) it else 0f
        }
        val rawIterations = Float.fromBits(readIntLE(slab, offset + 28))
        val iterations = when {
            rawIterations.isNaN() || rawIterations <= 0f -> 1f
            rawIterations == Float.POSITIVE_INFINITY -> Float.POSITIVE_INFINITY
            else -> rawIterations
        }
        val curveKind = readIntLE(slab, offset + 32)
        val p0 = finiteOr(Float.fromBits(readIntLE(slab, offset + 36)), 0f)
        val p1 = finiteOr(Float.fromBits(readIntLE(slab, offset + 40)), 0f)
        val p2 = finiteOr(Float.fromBits(readIntLE(slab, offset + 44)), 0f)
        val p3 = finiteOr(Float.fromBits(readIntLE(slab, offset + 48)), 0f)
        val restPacked = readIntLE(slab, offset + 52)
        val restDeltaRaw = restPacked and 0xFFFF
        val restSpeedRaw = (restPacked ushr 16) and 0xFFFF
        val restDelta = if (restDeltaRaw == 0) DEFAULT_SPRING_REST else restDeltaRaw / 10000f
        val restSpeed = if (restSpeedRaw == 0) DEFAULT_SPRING_REST else restSpeedRaw / 10000f
        val trackCount = readIntLE(slab, offset + 56)
        val auxNodeId = readIntLE(slab, offset + 60)
        if (trackCount <= 0) return false

        // Pass 1: validate every track and stop span before touching live state.
        var scan = offset + HEADER_BYTES
        for (t in 0 until trackCount) {
            if (scan > end - TRACK_HEADER_BYTES) return false
            val stopCount = readIntLE(slab, scan + 4)
            if (stopCount < 2) return false
            scan += TRACK_HEADER_BYTES
            if (stopCount > (end - scan) / STOP_BYTES) return false
            scan += stopCount * STOP_BYTES
        }

        val view = viewLookup(nodeId) ?: return false
        val density = densityProvider().coerceAtLeast(1f)
        val interruptExisting = (flags and FLAG_INTERRUPT_EXISTING) != 0

        // Pass 2: build primitive-backed tracks directly from the slab.
        val tracks = ArrayList<ActiveTrack>(trackCount)
        var pos = offset + HEADER_BYTES
        for (t in 0 until trackCount) {
            val propId = readIntLE(slab, pos)
            val stopCount = readIntLE(slab, pos + 4)
            pos += TRACK_HEADER_BYTES

            val isColor = propId == PROP_BACKGROUND_COLOR
            val offsets = FloatArray(stopCount)
            val values = FloatArray(if (isColor) 0 else stopCount)
            val colorValues = IntArray(if (isColor) stopCount else 0)
            val segCurves = IntArray(stopCount)
            val stopFlags = IntArray(stopCount)

            for (s in 0 until stopCount) {
                offsets[s] = finiteOr(Float.fromBits(readIntLE(slab, pos)), 0f).coerceIn(0f, 1f)
                val rawVal = readIntLE(slab, pos + 4)
                if (isColor) {
                    colorValues[s] = rawVal
                } else {
                    values[s] = finiteOr(Float.fromBits(rawVal), 0f)
                }
                segCurves[s] = readIntLE(slab, pos + 8)
                stopFlags[s] = readIntLE(slab, pos + 12)
                pos += STOP_BYTES
            }

            val track = ActiveTrack(propId, offsets, values, colorValues, segCurves, stopFlags)
            var inheritedSpringVel = false
            var priorSpringVel = 0f

            if (interruptExisting) {
                var i = active.size - 1
                while (i >= 0) {
                    val existing = active[i]
                    if (existing.nodeId == nodeId) {
                        var j = existing.tracks.size - 1
                        while (j >= 0) {
                            val et = existing.tracks[j]
                            if (et.propId == propId) {
                                if (existing.isSpring && !inheritedSpringVel) {
                                    priorSpringVel = et.springVel
                                    inheritedSpringVel = true
                                }
                                existing.tracks.removeAt(j)
                            }
                            j--
                        }
                        if (existing.tracks.isEmpty()) {
                            active.removeAt(i)
                            queueEvent(existing.nodeId, EVENT_CANCEL, existing.animId.toString())
                        }
                    }
                    i--
                }
            }

            captureInitialState(view, track, density)
            if ((track.stopFlags[0] and STOP_FLAG_FROM_CURRENT) != 0) {
                if (isColor) {
                    track.colorValues[0] = track.initialColor
                } else {
                    track.values[0] = track.initialFloat
                }
            }

            if (kind == KIND_SPRING || curveKind == CURVE_SPRING) {
                if (isColor) {
                    track.springPos = 0f
                    track.currentColor = track.colorValues[0]
                } else {
                    track.springPos = track.values[0]
                    track.currentFloat = track.values[0]
                }
                track.springVel = if (inheritedSpringVel && p3 == 0f) priorSpringVel else p3
            }

            tracks.add(track)
        }

        val anim = ActiveAnim(
            animId = animId,
            nodeId = nodeId,
            auxNodeId = auxNodeId,
            kind = kind,
            flags = flags,
            durationMs = durationMs,
            delayMs = delayMs,
            iterations = iterations,
            curveKind = curveKind,
            p0 = p0,
            p1 = p1,
            p2 = p2,
            p3 = p3,
            restDelta = restDelta,
            restSpeed = restSpeed,
            tracks = tracks,
        )

        active.add(anim)
        anim.startedEmitted = true
        queueEvent(nodeId, EVENT_START, animId.toString())

        if (anim.delayMs <= 0f) {
            if (anim.isSpring) {
                applySpringFrame(view, anim, 0f, density)
            } else if (anim.durationMs <= 0f) {
                val finalT = computeFinalDirectedT(anim)
                if (anim.fillForwards) {
                    applyTimedTracks(view, anim, finalT, density)
                } else {
                    revertAnim(view, anim, density)
                }
                active.removeAt(active.size - 1)
                queueEvent(nodeId, EVENT_FINISH, animId.toString())
            } else {
                val startT = if (anim.reverse) 1f else 0f
                applyTimedTracks(view, anim, startT, density)
            }
        } else if (anim.fillBackwards) {
            val startT = if (anim.reverse) 1f else 0f
            applyTimedTracks(view, anim, startT, density)
        }

        syncFrameCallback()
        flushPendingEvents()
        return true
    }

    /** Handles `OP_HOST_ANIM_CONTROL = 0x69`. */
    fun control(nodeId: Int, controlOp: Int, animId: Int, arg1: Int) {
        val density = densityProvider().coerceAtLeast(1f)
        when (controlOp) {
            CTRL_CANCEL -> {
                var i = active.size - 1
                while (i >= 0) {
                    val anim = active[i]
                    if (anim.animId == animId && (nodeId == 0 || anim.nodeId == nodeId)) {
                        active.removeAt(i)
                        val commit = (arg1 and 1) != 0 || anim.commitOnCancel
                        if (!commit) {
                            viewLookup(anim.nodeId)?.let { revertAnim(it, anim, density) }
                        }
                        queueEvent(anim.nodeId, EVENT_CANCEL, anim.animId.toString())
                    }
                    i--
                }
            }

            CTRL_CANCEL_NODE -> {
                var i = active.size - 1
                while (i >= 0) {
                    val anim = active[i]
                    if (anim.nodeId == nodeId) {
                        active.removeAt(i)
                        val commit = (arg1 and 1) != 0 || anim.commitOnCancel
                        if (!commit) {
                            viewLookup(anim.nodeId)?.let { revertAnim(it, anim, density) }
                        }
                        queueEvent(anim.nodeId, EVENT_CANCEL, anim.animId.toString())
                    }
                    i--
                }
            }

            CTRL_PAUSE -> {
                for (i in 0 until active.size) {
                    val anim = active[i]
                    if (anim.animId == animId && (nodeId == 0 || anim.nodeId == nodeId)) {
                        anim.paused = true
                    }
                }
            }

            CTRL_RESUME -> {
                for (i in 0 until active.size) {
                    val anim = active[i]
                    if (anim.animId == animId && (nodeId == 0 || anim.nodeId == nodeId)) {
                        anim.paused = false
                    }
                }
            }

            CTRL_FINISH -> {
                var i = active.size - 1
                while (i >= 0) {
                    val anim = active[i]
                    if (anim.animId == animId && (nodeId == 0 || anim.nodeId == nodeId)) {
                        active.removeAt(i)
                        val view = viewLookup(anim.nodeId)
                        if (view != null) {
                            if (anim.fillForwards) {
                                if (anim.isSpring) {
                                    applySpringTargets(view, anim, density)
                                } else {
                                    val finalT = computeFinalDirectedT(anim)
                                    applyTimedTracks(view, anim, finalT, density)
                                }
                            } else {
                                revertAnim(view, anim, density)
                            }
                        }
                        queueEvent(anim.nodeId, EVENT_FINISH, anim.animId.toString())
                    }
                    i--
                }
            }

            CTRL_SEEK -> {
                val progress = finiteOr(Float.fromBits(arg1), 0f).coerceIn(0f, 1f)
                for (i in 0 until active.size) {
                    val anim = active[i]
                    if (anim.animId == animId && (nodeId == 0 || anim.nodeId == nodeId)) {
                        val view = viewLookup(anim.nodeId) ?: continue
                        if (anim.isSpring) {
                            val spanSec = if (anim.durationMs > 0f) {
                                anim.durationMs / 1000f
                            } else {
                                DEFAULT_SEEK_SPRING_SPAN_SEC
                            }
                            resetSpringTracks(anim)
                            anim.elapsedMs = anim.delayMs + progress * spanSec * 1000f
                            applySpringFrame(view, anim, progress * spanSec, density)
                        } else {
                            anim.elapsedMs = anim.delayMs + progress * anim.durationMs
                            val directedT = if (anim.reverse) 1f - progress else progress
                            applyTimedTracks(view, anim, directedT, density)
                        }
                    }
                }
            }

            CTRL_SET_PLAYBACK_RATE -> {
                val rate = Float.fromBits(arg1)
                if (rate.isFinite() && rate >= 0f) {
                    for (i in 0 until active.size) {
                        val anim = active[i]
                        if (anim.animId == animId && (nodeId == 0 || anim.nodeId == nodeId)) {
                            anim.playbackRate = rate
                        }
                    }
                }
            }
        }

        syncFrameCallback()
        flushPendingEvents()
    }

    /** Cancels and drops all animations targeting a destroyed node without touching its View. */
    fun onNodeDestroyed(nodeId: Int) {
        var i = active.size - 1
        while (i >= 0) {
            val anim = active[i]
            if (anim.nodeId == nodeId) {
                active.removeAt(i)
                queueEvent(nodeId, EVENT_CANCEL, anim.animId.toString())
            }
            i--
        }
        syncFrameCallback()
        flushPendingEvents()
    }

    fun getActiveCount(): Int = active.size

    private fun hasRunnableAnimation(): Boolean {
        for (i in 0 until active.size) {
            if (!active[i].paused) return true
        }
        return false
    }

    private fun syncFrameCallback() {
        val shouldRun = hasRunnableAnimation()
        if (shouldRun && !callbackScheduled) {
            val ch = choreographer ?: Choreographer.getInstance().also { choreographer = it }
            lastFrameNanos = 0L
            callbackScheduled = true
            ch.postFrameCallback(frameCallback)
        } else if (!shouldRun && callbackScheduled) {
            choreographer?.removeFrameCallback(frameCallback)
            callbackScheduled = false
            lastFrameNanos = 0L
        }
    }

    private fun onFrame(frameTimeNanos: Long) {
        callbackScheduled = false
        val dtSec = if (lastFrameNanos == 0L || frameTimeNanos <= lastFrameNanos) {
            0f
        } else {
            ((frameTimeNanos - lastFrameNanos) / 1_000_000_000.0).toFloat().coerceIn(0f, MAX_FRAME_DT_SEC)
        }
        lastFrameNanos = frameTimeNanos
        val dtMs = dtSec * 1000f
        val density = densityProvider().coerceAtLeast(1f)

        var i = active.size - 1
        while (i >= 0) {
            val anim = active[i]
            if (anim.paused) {
                i--
                continue
            }
            val view = viewLookup(anim.nodeId)
            if (view == null) {
                active.removeAt(i)
                queueEvent(anim.nodeId, EVENT_CANCEL, anim.animId.toString())
                i--
                continue
            }

            if (anim.playbackRate <= 0f) {
                i--
                continue
            }

            anim.elapsedMs += dtMs * anim.playbackRate
            val activeElapsed = anim.elapsedMs - anim.delayMs
            if (activeElapsed < 0f) {
                if (anim.fillBackwards) {
                    val startT = if (anim.reverse) 1f else 0f
                    applyTimedTracks(view, anim, startT, density)
                }
                i--
                continue
            }

            if (anim.isSpring) {
                val allSettled = applySpringFrame(view, anim, dtSec * anim.playbackRate, density)
                if (allSettled) {
                    if (!anim.fillForwards) {
                        revertAnim(view, anim, density)
                    } else {
                        applySpringTargets(view, anim, density)
                    }
                    active.removeAt(i)
                    queueEvent(anim.nodeId, EVENT_FINISH, anim.animId.toString())
                }
            } else {
                val totalDuration = if (anim.iterations == Float.POSITIVE_INFINITY) {
                    Float.POSITIVE_INFINITY
                } else {
                    anim.durationMs * anim.iterations
                }
                if (anim.durationMs <= 0f || activeElapsed >= totalDuration) {
                    val finalT = computeFinalDirectedT(anim)
                    if (anim.fillForwards) {
                        applyTimedTracks(view, anim, finalT, density)
                    } else {
                        revertAnim(view, anim, density)
                    }
                    active.removeAt(i)
                    queueEvent(anim.nodeId, EVENT_FINISH, anim.animId.toString())
                } else {
                    val rawIter = activeElapsed / anim.durationMs
                    val iterIndex = floor(rawIter).toInt()
                    val localT = (rawIter - iterIndex).coerceIn(0f, 1f)
                    val isRev = anim.reverse xor (anim.alternate && (iterIndex and 1) == 1)
                    val directedT = if (isRev) 1f - localT else localT
                    applyTimedTracks(view, anim, directedT, density)
                }
            }
            i--
        }

        syncFrameCallback()
        flushPendingEvents()
    }

    private fun computeFinalDirectedT(anim: ActiveAnim): Float {
        if (anim.iterations == Float.POSITIVE_INFINITY) {
            return if (anim.reverse) 0f else 1f
        }
        val iterIndex = maxOf(0, ceil(anim.iterations).toInt() - 1)
        val frac = anim.iterations - floor(anim.iterations)
        val rawEnd = if (frac > 0f) frac else 1f
        val isRev = anim.reverse xor (anim.alternate && (iterIndex and 1) == 1)
        return if (isRev) 1f - rawEnd else rawEnd
    }

    private fun applyTimedTracks(view: View, anim: ActiveAnim, directedT: Float, density: Float) {
        val tClamped = directedT.coerceIn(0f, 1f)
        for (k in 0 until anim.tracks.size) {
            val track = anim.tracks[k]
            val last = track.offsets.size - 1
            var seg = last - 1
            for (s in 0 until last) {
                if (tClamped <= track.offsets[s + 1]) {
                    seg = s
                    break
                }
            }
            val off0 = track.offsets[seg]
            val off1 = track.offsets[seg + 1]
            val span = off1 - off0
            val localT = if (span <= 0f) {
                if (tClamped >= off1) 1f else 0f
            } else {
                ((tClamped - off0) / span).coerceIn(0f, 1f)
            }
            val segCurve = track.segCurves[seg]
            val curve = if (segCurve >= 0) segCurve else anim.curveKind
            val eased = evalCurve(curve, anim.p0, anim.p1, anim.p2, anim.p3, localT)

            if (track.propId == PROP_BACKGROUND_COLOR) {
                val rgba = lerpRgba(track.colorValues[seg], track.colorValues[seg + 1], eased)
                track.currentColor = rgba
                applyColorProp(view, rgba)
            } else {
                val v0 = track.values[seg]
                val v1 = track.values[seg + 1]
                val value = v0 + (v1 - v0) * eased
                track.currentFloat = value
                applyNumericProp(view, track.propId, value, density)
            }
        }
    }

    private fun resetSpringTracks(anim: ActiveAnim) {
        for (k in 0 until anim.tracks.size) {
            val track = anim.tracks[k]
            track.springPos = if (track.propId == PROP_BACKGROUND_COLOR) 0f else track.values[0]
            track.springVel = anim.p3
            track.settled = false
        }
    }

    private fun applySpringFrame(view: View, anim: ActiveAnim, stepSec: Float, density: Float): Boolean {
        val stiffness = if (anim.p0 > 0f) anim.p0 else 100f
        val damping = if (anim.p1 >= 0f) anim.p1 else 10f
        val mass = if (anim.p2 > 0f) anim.p2 else 1f
        var allSettled = true

        for (k in 0 until anim.tracks.size) {
            val track = anim.tracks[k]
            val isColor = track.propId == PROP_BACKGROUND_COLOR
            val target = if (isColor) 1f else track.values[track.values.size - 1]
            var pos = track.springPos
            var vel = track.springVel

            if (!track.settled) {
                var remaining = stepSec.coerceAtLeast(0f)
                while (remaining > 0f) {
                    val h = if (remaining > SPRING_FIXED_DT_SEC) SPRING_FIXED_DT_SEC else remaining
                    val accel = (-stiffness * (pos - target) - damping * vel) / mass
                    vel += accel * h
                    pos += vel * h
                    remaining -= h
                }
                if (abs(pos - target) <= anim.restDelta && abs(vel) <= anim.restSpeed) {
                    pos = target
                    vel = 0f
                    track.settled = true
                }
                track.springPos = pos
                track.springVel = vel
            }

            if (isColor) {
                val rgba = lerpRgba(
                    track.colorValues[0],
                    track.colorValues[track.colorValues.size - 1],
                    pos,
                )
                track.currentColor = rgba
                applyColorProp(view, rgba)
            } else {
                track.currentFloat = pos
                applyNumericProp(view, track.propId, pos, density)
            }
            if (!track.settled) allSettled = false
        }
        return allSettled
    }

    private fun applySpringTargets(view: View, anim: ActiveAnim, density: Float) {
        for (k in 0 until anim.tracks.size) {
            val track = anim.tracks[k]
            track.settled = true
            track.springVel = 0f
            if (track.propId == PROP_BACKGROUND_COLOR) {
                val target = track.colorValues[track.colorValues.size - 1]
                track.springPos = 1f
                track.currentColor = target
                applyColorProp(view, target)
            } else {
                val target = track.values[track.values.size - 1]
                track.springPos = target
                track.currentFloat = target
                applyNumericProp(view, track.propId, target, density)
            }
        }
    }

    private fun captureInitialState(view: View, track: ActiveTrack, density: Float) {
        if (track.hasInitial) return
        track.hasInitial = true
        if (track.propId == PROP_BACKGROUND_COLOR) {
            val bg = view.background
            val argb = when {
                bg is ColorDrawable -> bg.color
                bg is GradientDrawable && bg.color != null -> bg.color!!.defaultColor
                else -> 0
            }
            track.initialColor = argbToRgba(argb)
            track.currentColor = track.initialColor
        } else {
            val value = readViewNumericProp(view, track.propId, density)
            track.initialFloat = value
            track.currentFloat = value
        }
    }

    private fun readViewNumericProp(view: View, propId: Int, density: Float): Float = when (propId) {
        PROP_TRANSLATE_X -> view.translationX / density
        PROP_TRANSLATE_Y -> view.translationY / density
        PROP_SCALE_X -> view.scaleX
        PROP_SCALE_Y -> view.scaleY
        PROP_ROTATE -> view.rotation
        PROP_ROTATE_X -> view.rotationX
        PROP_ROTATE_Y -> view.rotationY
        PROP_OPACITY -> view.alpha
        PROP_WIDTH -> {
            val lpW = view.layoutParams?.width ?: -1
            (if (lpW >= 0) lpW else view.width) / density
        }
        PROP_HEIGHT -> {
            val lpH = view.layoutParams?.height ?: -1
            (if (lpH >= 0) lpH else view.height) / density
        }
        PROP_BORDER_RADIUS -> {
            val bg = view.background
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && bg is GradientDrawable) {
                bg.cornerRadius / density
            } else {
                0f
            }
        }
        PROP_ELEVATION -> view.elevation / density
        else -> 0f
    }

    private fun applyNumericProp(view: View, propId: Int, value: Float, density: Float) {
        if (!value.isFinite()) return
        when (propId) {
            PROP_TRANSLATE_X -> view.translationX = value * density
            PROP_TRANSLATE_Y -> view.translationY = value * density
            PROP_SCALE_X -> view.scaleX = value
            PROP_SCALE_Y -> view.scaleY = value
            PROP_ROTATE -> view.rotation = value
            PROP_ROTATE_X -> view.rotationX = value
            PROP_ROTATE_Y -> view.rotationY = value
            PROP_OPACITY -> view.alpha = value.coerceIn(0f, 1f)
            PROP_WIDTH -> {
                val lp = view.layoutParams
                if (lp != null) {
                    lp.width = (value * density).roundToInt().coerceAtLeast(0)
                    view.layoutParams = lp
                }
            }
            PROP_HEIGHT -> {
                val lp = view.layoutParams
                if (lp != null) {
                    lp.height = (value * density).roundToInt().coerceAtLeast(0)
                    view.layoutParams = lp
                }
            }
            PROP_BORDER_RADIUS -> {
                val bg = view.background
                if (bg is GradientDrawable) {
                    bg.cornerRadius = (value * density).coerceAtLeast(0f)
                    view.invalidateOutline()
                }
            }
            PROP_ELEVATION -> view.elevation = (value * density).coerceAtLeast(0f)
        }
    }

    private fun applyColorProp(view: View, rgba: Int) {
        val argb = rgbaToArgb(rgba)
        when (val bg = view.background) {
            is GradientDrawable -> bg.setColor(argb)
            is ColorDrawable -> bg.color = argb
            else -> view.setBackgroundColor(argb)
        }
    }

    private fun revertAnim(view: View, anim: ActiveAnim, density: Float) {
        for (k in 0 until anim.tracks.size) {
            val track = anim.tracks[k]
            if (!track.hasInitial) continue
            if (track.propId == PROP_BACKGROUND_COLOR) {
                applyColorProp(view, track.initialColor)
            } else {
                applyNumericProp(view, track.propId, track.initialFloat, density)
            }
        }
    }

    private fun queueEvent(nodeId: Int, eventName: String, value: String) {
        pendingEventNodeIds.add(nodeId)
        pendingEventNames.add(eventName)
        pendingEventValues.add(value)
    }

    private fun flushPendingEvents() {
        if (pendingEventNodeIds.isEmpty()) return
        val count = pendingEventNodeIds.size
        var idx = 0
        while (idx < count) {
            val nid = pendingEventNodeIds[idx]
            val name = pendingEventNames[idx]
            val value = pendingEventValues[idx]
            idx++
            eventEmitter(nid, name, value)
        }
        // Clear only the drained prefix in case a callback queued more events.
        if (pendingEventNodeIds.size == count) {
            pendingEventNodeIds.clear()
            pendingEventNames.clear()
            pendingEventValues.clear()
        } else {
            pendingEventNodeIds.subList(0, count).clear()
            pendingEventNames.subList(0, count).clear()
            pendingEventValues.subList(0, count).clear()
        }
    }
}
