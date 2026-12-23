package org.nativescript.experiment

import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * Canonical `"NSA1"` binary animation protocol constants matching
 * `native/kernel/include/ns_kernel.h`.
 */
internal object NsAnimProtocol {
    const val MAGIC = 0x4E534131 // "NSA1"
    const val VERSION = 1
    const val HEADER_BYTES = 64
    const val TRACK_HEADER_BYTES = 8
    const val STOP_BYTES = 16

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

    // Stop flags and segment curve sentinel
    const val STOP_FLAG_FROM_CURRENT = 0x01
    const val SEG_CURVE_INHERIT = -1

    // Default spring convergence threshold when packed rest fields are 0
    const val DEFAULT_SPRING_REST = 0.001f
}

internal class DecodedAnimTrack(
    val propId: Int,
    val offsets: FloatArray,
    val values: FloatArray,
    val colorValues: IntArray,
    val segCurves: IntArray,
    val stopFlags: IntArray,
)

internal class DecodedAnimProgram(
    val animId: Int,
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
    val tracks: Array<DecodedAnimTrack>,
) {
    val isSpring: Boolean = kind == NsAnimProtocol.KIND_SPRING || curveKind == NsAnimProtocol.CURVE_SPRING
    val reverse: Boolean = (flags and NsAnimProtocol.FLAG_DIRECTION_REVERSE) != 0
    val alternate: Boolean = (flags and NsAnimProtocol.FLAG_DIRECTION_ALTERNATE) != 0
    val fillForwards: Boolean = (flags and NsAnimProtocol.FLAG_FILL_FORWARDS) != 0
    val fillBackwards: Boolean = (flags and NsAnimProtocol.FLAG_FILL_BACKWARDS) != 0
    val commitOnCancel: Boolean = (flags and NsAnimProtocol.FLAG_COMMIT_ON_CANCEL) != 0
    val interruptExisting: Boolean = (flags and NsAnimProtocol.FLAG_INTERRUPT_EXISTING) != 0
}

/**
 * Decodes raw little-endian `"NSA1"` binary animation programs directly from a [ByteBuffer]
 * without mutating the buffer's position or byte order.
 */
internal object NsAnimProgramDecoder {
    private val EMPTY_FLOAT_ARRAY = FloatArray(0)
    private val EMPTY_INT_ARRAY = IntArray(0)

    fun decode(slab: ByteBuffer, offset: Int, length: Int): DecodedAnimProgram? {
        val limit = slab.limit()
        if (offset < 0 || length < NsAnimProtocol.HEADER_BYTES || offset > limit - length) {
            return null
        }
        val end = offset + length
        val isLE = slab.order() == ByteOrder.LITTLE_ENDIAN

        if (readIntLE(slab, offset, isLE) != NsAnimProtocol.MAGIC) return null
        if (readIntLE(slab, offset + 4, isLE) != NsAnimProtocol.VERSION) return null

        val animId = readIntLE(slab, offset + 8, isLE)
        val kind = readIntLE(slab, offset + 12, isLE)
        if (kind !in NsAnimProtocol.KIND_TIMING..NsAnimProtocol.KIND_SHARED_ELEMENT) return null

        val flags = readIntLE(slab, offset + 16, isLE)
        val durationMs = nonNegativeFiniteOrZero(Float.fromBits(readIntLE(slab, offset + 20, isLE)))
        val delayMs = nonNegativeFiniteOrZero(Float.fromBits(readIntLE(slab, offset + 24, isLE)))
        val rawIterations = Float.fromBits(readIntLE(slab, offset + 28, isLE))
        val iterations = when {
            rawIterations.isNaN() || rawIterations <= 0f -> 1f
            rawIterations == Float.POSITIVE_INFINITY -> Float.POSITIVE_INFINITY
            else -> rawIterations
        }
        val curveKind = readIntLE(slab, offset + 32, isLE)
        val p0 = finiteOr(Float.fromBits(readIntLE(slab, offset + 36, isLE)), 0f)
        val p1 = finiteOr(Float.fromBits(readIntLE(slab, offset + 40, isLE)), 0f)
        val p2 = finiteOr(Float.fromBits(readIntLE(slab, offset + 44, isLE)), 0f)
        val p3 = finiteOr(Float.fromBits(readIntLE(slab, offset + 48, isLE)), 0f)
        val restPacked = readIntLE(slab, offset + 52, isLE)
        val restDeltaRaw = restPacked and 0xFFFF
        val restSpeedRaw = (restPacked ushr 16) and 0xFFFF
        val restDelta = if (restDeltaRaw == 0) NsAnimProtocol.DEFAULT_SPRING_REST else restDeltaRaw / 10000f
        val restSpeed = if (restSpeedRaw == 0) NsAnimProtocol.DEFAULT_SPRING_REST else restSpeedRaw / 10000f
        val trackCount = readIntLE(slab, offset + 56, isLE)
        val auxNodeId = readIntLE(slab, offset + 60, isLE)
        if (trackCount <= 0) return null

        // Pass 1: validate every track and stop span before allocating.
        var scan = offset + NsAnimProtocol.HEADER_BYTES
        for (t in 0 until trackCount) {
            if (scan > end - NsAnimProtocol.TRACK_HEADER_BYTES) return null
            val stopCount = readIntLE(slab, scan + 4, isLE)
            if (stopCount < 2) return null
            scan += NsAnimProtocol.TRACK_HEADER_BYTES
            if (stopCount > (end - scan) / NsAnimProtocol.STOP_BYTES) return null
            scan += stopCount * NsAnimProtocol.STOP_BYTES
        }

        // Pass 2: build immutable primitive-backed tracks directly from the slab.
        var pos = offset + NsAnimProtocol.HEADER_BYTES
        val tracks = Array(trackCount) {
            val propId = readIntLE(slab, pos, isLE)
            val stopCount = readIntLE(slab, pos + 4, isLE)
            pos += NsAnimProtocol.TRACK_HEADER_BYTES

            val isColor = propId == NsAnimProtocol.PROP_BACKGROUND_COLOR
            val offsets = FloatArray(stopCount)
            val values = if (isColor) EMPTY_FLOAT_ARRAY else FloatArray(stopCount)
            val colorValues = if (isColor) IntArray(stopCount) else EMPTY_INT_ARRAY
            val segCurves = IntArray(stopCount)
            val stopFlags = IntArray(stopCount)

            for (s in 0 until stopCount) {
                offsets[s] = finiteOr(Float.fromBits(readIntLE(slab, pos, isLE)), 0f).coerceIn(0f, 1f)
                val rawVal = readIntLE(slab, pos + 4, isLE)
                if (isColor) {
                    colorValues[s] = rawVal
                } else {
                    values[s] = finiteOr(Float.fromBits(rawVal), 0f)
                }
                segCurves[s] = readIntLE(slab, pos + 8, isLE)
                stopFlags[s] = readIntLE(slab, pos + 12, isLE)
                pos += NsAnimProtocol.STOP_BYTES
            }

            DecodedAnimTrack(propId, offsets, values, colorValues, segCurves, stopFlags)
        }

        return DecodedAnimProgram(
            animId = animId,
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
    }

    internal fun finiteOr(value: Float, fallback: Float): Float =
        if (value.isFinite()) value else fallback

    private fun nonNegativeFiniteOrZero(value: Float): Float =
        if (value.isFinite() && value >= 0f) value else 0f

    private fun readIntLE(buf: ByteBuffer, pos: Int, isLE: Boolean): Int {
        val raw = buf.getInt(pos)
        return if (isLE) raw else Integer.reverseBytes(raw)
    }
}
