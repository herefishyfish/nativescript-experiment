package org.nativescript.experiment

import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.roundToInt

/**
 * Pure stateless math helpers for `"NSA1"` easing, spring integration, iteration direction,
 * and RGBA/ARGB color conversion.
 */
internal object NsAnimMath {
    private const val SPRING_FIXED_DT_SEC = 1f / 240f

    fun rgbaToArgb(rgba: Int): Int {
        val r = (rgba ushr 24) and 0xFF
        val g = (rgba ushr 16) and 0xFF
        val b = (rgba ushr 8) and 0xFF
        val a = rgba and 0xFF
        return (a shl 24) or (r shl 16) or (g shl 8) or b
    }

    fun argbToRgba(argb: Int): Int {
        val a = (argb ushr 24) and 0xFF
        val r = (argb ushr 16) and 0xFF
        val g = (argb ushr 8) and 0xFF
        val b = argb and 0xFF
        return (r shl 24) or (g shl 16) or (b shl 8) or a
    }

    fun lerpRgba(fromRgba: Int, toRgba: Int, t: Float): Int {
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

    fun cubicBezier(x1Raw: Float, y1Raw: Float, x2Raw: Float, y2Raw: Float, t: Float): Float {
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

    fun steps(countRaw: Float, jumpEnd: Boolean, t: Float): Float {
        if (t <= 0f) return 0f
        if (t >= 1f) return 1f
        val count = countRaw.roundToInt().coerceAtLeast(1)
        val scaled = t * count
        val step = if (jumpEnd) floor(scaled) else ceil(scaled)
        return (step / count).coerceIn(0f, 1f)
    }

    fun evaluatePresetOrBezier(
        curveKind: Int,
        p0: Float,
        p1: Float,
        p2: Float,
        p3: Float,
        t: Float,
    ): Float = when (curveKind) {
        NsAnimProtocol.CURVE_LINEAR -> t
        NsAnimProtocol.CURVE_EASE -> cubicBezier(0.25f, 0.1f, 0.25f, 1.0f, t)
        NsAnimProtocol.CURVE_EASE_IN -> cubicBezier(0.42f, 0.0f, 1.0f, 1.0f, t)
        NsAnimProtocol.CURVE_EASE_OUT -> cubicBezier(0.0f, 0.0f, 0.58f, 1.0f, t)
        NsAnimProtocol.CURVE_EASE_IN_OUT -> cubicBezier(0.42f, 0.0f, 0.58f, 1.0f, t)
        NsAnimProtocol.CURVE_CUBIC_BEZIER -> cubicBezier(p0, p1, p2, p3, t)
        NsAnimProtocol.CURVE_STEPS -> steps(p0, p1 != 0f, t)
        else -> t
    }

    /** Sub-stepped semi-implicit Euler spring integration writing `(pos, vel)` to [outPosVel]. */
    fun stepSpringSubstepped(
        pos: Float,
        vel: Float,
        target: Float,
        stiffness: Float,
        damping: Float,
        mass: Float,
        stepSec: Float,
        outPosVel: FloatArray,
    ) {
        var curPos = pos
        var curVel = vel
        var remaining = stepSec.coerceAtLeast(0f)
        while (remaining > 0f) {
            val h = if (remaining > SPRING_FIXED_DT_SEC) SPRING_FIXED_DT_SEC else remaining
            val accel = (-stiffness * (curPos - target) - damping * curVel) / mass
            curVel += accel * h
            curPos += curVel * h
            remaining -= h
        }
        outPosVel[0] = curPos
        outPosVel[1] = curVel
    }

    fun computeDirectedT(
        activeElapsedMs: Float,
        durationMs: Float,
        reverse: Boolean,
        alternate: Boolean,
    ): Float {
        val rawIter = activeElapsedMs / durationMs
        val iterIndex = floor(rawIter).toInt()
        val localT = (rawIter - iterIndex).coerceIn(0f, 1f)
        val isRev = reverse xor (alternate && (iterIndex and 1) == 1)
        return if (isRev) 1f - localT else localT
    }

    fun computeFinalDirectedT(
        iterations: Float,
        reverse: Boolean,
        alternate: Boolean,
    ): Float {
        if (iterations == Float.POSITIVE_INFINITY) {
            return if (reverse) 0f else 1f
        }
        val iterIndex = maxOf(0, ceil(iterations).toInt() - 1)
        val frac = iterations - floor(iterations)
        val rawEnd = if (frac > 0f) frac else 1f
        val isRev = reverse xor (alternate && (iterIndex and 1) == 1)
        return if (isRev) 1f - rawEnd else rawEnd
    }

    fun resolveSegmentIndex(offsets: FloatArray, tClamped: Float): Int {
        val last = offsets.size - 1
        for (s in 0 until last) {
            if (tClamped <= offsets[s + 1]) return s
        }
        return last - 1
    }

    fun evaluateSegmentEased(
        offsets: FloatArray,
        seg: Int,
        segCurve: Int,
        defaultCurve: Int,
        p0: Float,
        p1: Float,
        p2: Float,
        p3: Float,
        tClamped: Float,
    ): Float {
        val off0 = offsets[seg]
        val off1 = offsets[seg + 1]
        val span = off1 - off0
        val localT = if (span <= 0f) {
            if (tClamped >= off1) 1f else 0f
        } else {
            ((tClamped - off0) / span).coerceIn(0f, 1f)
        }
        val curve = if (segCurve == NsAnimProtocol.SEG_CURVE_INHERIT || segCurve < 0) {
            defaultCurve
        } else {
            segCurve
        }
        return evaluatePresetOrBezier(curve, p0, p1, p2, p3, localT)
    }

    fun computeFrameDtSec(lastFrameNanos: Long, frameTimeNanos: Long, maxDtSec: Float): Float {
        if (lastFrameNanos == 0L || frameTimeNanos <= lastFrameNanos) return 0f
        return ((frameTimeNanos - lastFrameNanos) / 1_000_000_000.0).toFloat().coerceIn(0f, maxDtSec)
    }
}
