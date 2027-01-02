package org.nativescript.experiment

import android.view.Choreographer
import android.view.View
import java.nio.ByteBuffer
import kotlin.math.abs

/** Minimal host surface required by [NsAnimationEngine] (ISP / DIP). */
internal interface NsAnimationHost {
    fun getNativeView(nodeId: Int): View?
    fun getDisplayDensity(): Float
    fun emitAnimationEvent(nodeId: Int, eventName: String, animId: String)
    /** System animator duration scale (`0f` = Remove animations / Accessibility reduced motion). */
    fun getAnimatorDurationScale(): Float = 1f
}

/**
 * UI-thread Choreographer animation engine driven by decoded `"NSA1"` programs
 * (`OP_HOST_ANIM_SUBMIT = 0x68` / `OP_HOST_ANIM_CONTROL = 0x69`) and immediate transforms
 * (`OP_HOST_SET_TRANSFORM = 0x67`). Uses one shared [Choreographer.FrameCallback] that stops
 * automatically when the active set drains or pauses (zero idle CPU).
 */
internal class NsAnimationEngine(
    private val host: NsAnimationHost,
    private val applier: NsViewPropertyApplier = NsAndroidViewPropertyApplier(),
) {
    companion object {
        private const val EVENT_START = "anim:start"
        private const val EVENT_FINISH = "anim:finish"
        private const val EVENT_CANCEL = "anim:cancel"
        private const val MAX_FRAME_DT_SEC = 0.064f
        private const val DEFAULT_SEEK_SPRING_SPAN_SEC = 2.0f
    }

    private class ActiveTrack(val spec: DecodedAnimTrack) {
        val propId: Int = spec.propId
        val isColor: Boolean = propId == NsAnimProtocol.PROP_BACKGROUND_COLOR
        val fromCurrent: Boolean = (spec.stopFlags[0] and NsAnimProtocol.STOP_FLAG_FROM_CURRENT) != 0
        var initialFloat: Float = 0f
        var initialColor: Int = 0
        var hasInitial: Boolean = false
        var springPos: Float = 0f
        var springVel: Float = 0f
        var settled: Boolean = false

        fun valueAt(index: Int): Float = if (index == 0 && fromCurrent) initialFloat else spec.values[index]
        fun colorAt(index: Int): Int = if (index == 0 && fromCurrent) initialColor else spec.colorValues[index]
    }

    private class ActiveAnim(val nodeId: Int, val program: DecodedAnimProgram, val tracks: ArrayList<ActiveTrack>) {
        val animId: Int get() = program.animId
        val isSpring: Boolean get() = program.isSpring
        var elapsedMs: Float = 0f
        var playbackRate: Float = 1f
        var paused: Boolean = false
    }

    private val active = ArrayList<ActiveAnim>(16)
    private val byNode = HashMap<Int, ArrayList<ActiveAnim>>(16)
    private val pendingEventNodeIds = ArrayList<Int>(8)
    private val pendingEventNames = ArrayList<String>(8)
    private val pendingEventValues = ArrayList<String>(8)
    private var pendingEventHead = 0
    private var flushingEvents = false
    private var batchDepth = 0
    private val springScratch = FloatArray(2)
    private var choreographer: Choreographer? = null
    private var callbackScheduled = false
    private var lastFrameNanos = 0L
    private val frameCallback = Choreographer.FrameCallback { frameTimeNanos -> onFrame(frameTimeNanos) }

    /** Defers frame callback sync and event flushes until the matching [endBatch] call. */
    fun beginBatch() {
        batchDepth++
    }

    /** Completes a batch started with [beginBatch], syncing Choreographer and flushing events once. */
    fun endBatch() {
        if (batchDepth > 0) batchDepth--
        if (batchDepth == 0) {
            syncFrameCallback()
            flushPendingEvents()
        }
    }

    private fun addActive(anim: ActiveAnim) {
        active.add(anim)
        var list = byNode[anim.nodeId]
        if (list == null) {
            list = ArrayList(2)
            byNode[anim.nodeId] = list
        }
        list.add(anim)
    }

    private fun removeFromNodeIndex(anim: ActiveAnim) {
        val list = byNode[anim.nodeId] ?: return
        for (k in list.size - 1 downTo 0) {
            if (list[k] === anim) {
                list.removeAt(k)
                break
            }
        }
        if (list.isEmpty()) byNode.remove(anim.nodeId)
    }

    private fun removeActiveAt(index: Int): ActiveAnim {
        val anim = active.removeAt(index)
        removeFromNodeIndex(anim)
        return anim
    }

    private fun removeActiveRef(anim: ActiveAnim) {
        for (i in active.size - 1 downTo 0) {
            if (active[i] === anim) {
                active.removeAt(i)
                break
            }
        }
        removeFromNodeIndex(anim)
    }

    /** Applies an immediate transform property (`OP_HOST_SET_TRANSFORM = 0x67`) to [view]. */
    fun applyTransform(view: View, propId: Int, value: Float, unit: Int) {
        applier.applyTransform(view, propId, value, unit, host.getDisplayDensity())
    }

    /** Decodes and schedules a raw little-endian `"NSA1"` program from `[offset, offset + length)`. */
    fun submitBinary(nodeId: Int, slab: ByteBuffer, offset: Int, length: Int): Boolean {
        if (nodeId == 0) return false
        val program = NsAnimProgramDecoder.decode(slab, offset, length) ?: return false
        val view = host.getNativeView(nodeId) ?: return false
        val density = host.getDisplayDensity().coerceAtLeast(1f)
        val existingForNode = if (program.interruptExisting) byNode[nodeId] else null
        val tracks = ArrayList<ActiveTrack>(program.tracks.size)
        for (t in 0 until program.tracks.size) {
            val track = ActiveTrack(program.tracks[t])
            var inheritedSpringVel = false
            var priorSpringVel = 0f
            if (existingForNode != null && existingForNode.isNotEmpty()) {
                for (i in existingForNode.size - 1 downTo 0) {
                    val existing = existingForNode[i]
                    for (j in existing.tracks.size - 1 downTo 0) {
                        val et = existing.tracks[j]
                        if (et.propId != track.propId) continue
                        if (existing.isSpring && !inheritedSpringVel) {
                            priorSpringVel = et.springVel
                            inheritedSpringVel = true
                        }
                        existing.tracks.removeAt(j)
                    }
                    if (existing.tracks.isEmpty()) {
                        removeActiveRef(existing)
                        queueEvent(existing.nodeId, EVENT_CANCEL, existing.animId.toString())
                    }
                }
            }
            captureInitialState(view, track, density)
            if (program.isSpring) {
                track.springPos = if (track.isColor) 0f else track.valueAt(0)
                track.springVel = if (inheritedSpringVel && program.p3 == 0f) priorSpringVel else program.p3
            }
            tracks.add(track)
        }

        val scale = resolveDurationScale()
        val anim = ActiveAnim(nodeId, program, tracks)
        addActive(anim)
        if (scale <= 0f) {
            if (isInfiniteAnim(anim)) {
                // Park infinite loops at rest while system animations are disabled;
                // onAnimatorDurationScaleChanged() resumes them automatically if re-enabled.
                if (program.delayMs <= 0f || program.fillBackwards) {
                    applyTimedTracks(view, anim, if (program.reverse) 1f else 0f, density)
                }
            } else {
                // Snap finite springs/timed animations directly to their end state and emit
                // anim:finish so NavigationStack transitions and JS callers never hang.
                removeActiveAt(active.size - 1)
                finalizeAnim(view, anim, density)
            }
        } else if (program.delayMs <= 0f) {
            when {
                program.isSpring -> applySpringFrame(view, anim, 0f, density)
                program.durationMs <= 0f -> {
                    removeActiveAt(active.size - 1)
                    finalizeAnim(view, anim, density)
                }
                else -> applyTimedTracks(view, anim, if (program.reverse) 1f else 0f, density)
            }
        } else {
            queueEvent(nodeId, EVENT_START, program.animId.toString())
            if (program.fillBackwards) {
                applyTimedTracks(view, anim, if (program.reverse) 1f else 0f, density)
            }
        }
        if (batchDepth == 0) {
            syncFrameCallback()
            flushPendingEvents()
        }
        return true
    }

    /** Handles `OP_HOST_ANIM_CONTROL = 0x69`. */
    fun control(nodeId: Int, controlOp: Int, animId: Int, arg1: Int) {
        val density = host.getDisplayDensity().coerceAtLeast(1f)
        when (controlOp) {
            NsAnimProtocol.CTRL_CANCEL -> cancelMatching(arg1, density) { matchesControl(it, nodeId, animId) }
            NsAnimProtocol.CTRL_CANCEL_NODE -> cancelMatching(arg1, density) { it.nodeId == nodeId }
            NsAnimProtocol.CTRL_PAUSE -> forEachMatching(nodeId, animId) { it.paused = true }
            NsAnimProtocol.CTRL_RESUME -> forEachMatching(nodeId, animId) { it.paused = false }
            NsAnimProtocol.CTRL_FINISH -> {
                for (i in active.size - 1 downTo 0) {
                    val anim = active[i]
                    if (!matchesControl(anim, nodeId, animId)) continue
                    removeActiveAt(i)
                    finalizeAnim(host.getNativeView(anim.nodeId), anim, density)
                }
            }
            NsAnimProtocol.CTRL_SEEK -> {
                val progress = NsAnimProgramDecoder.finiteOr(Float.fromBits(arg1), 0f).coerceIn(0f, 1f)
                forEachMatching(nodeId, animId) { anim ->
                    val view = host.getNativeView(anim.nodeId) ?: return@forEachMatching
                    val program = anim.program
                    if (anim.isSpring) {
                        val spanSec = if (program.durationMs > 0f) program.durationMs / 1000f else DEFAULT_SEEK_SPRING_SPAN_SEC
                        resetSpringTracks(anim)
                        anim.elapsedMs = program.delayMs + progress * spanSec * 1000f
                        applySpringFrame(view, anim, progress * spanSec, density)
                    } else {
                        anim.elapsedMs = program.delayMs + progress * program.durationMs
                        applyTimedTracks(view, anim, if (program.reverse) 1f - progress else progress, density)
                    }
                }
            }
            NsAnimProtocol.CTRL_SET_PLAYBACK_RATE -> {
                val rate = Float.fromBits(arg1)
                if (rate.isFinite() && rate >= 0f) forEachMatching(nodeId, animId) { it.playbackRate = rate }
            }
        }
        if (batchDepth == 0) {
            syncFrameCallback()
            flushPendingEvents()
        }
    }

    /** Cancels and drops all animations targeting a destroyed node without touching its View. */
    fun onNodeDestroyed(nodeId: Int) {
        val list = byNode.remove(nodeId) ?: return
        for (i in list.size - 1 downTo 0) {
            val anim = list[i]
            for (j in active.size - 1 downTo 0) {
                if (active[j] === anim) {
                    active.removeAt(j)
                    break
                }
            }
            queueEvent(nodeId, EVENT_CANCEL, anim.animId.toString())
        }
        if (batchDepth == 0) {
            syncFrameCallback()
            flushPendingEvents()
        }
    }

    fun getActiveCount(): Int = active.size

    /**
     * Reacts live to changes in Android `Settings.Global.ANIMATOR_DURATION_SCALE`:
     * - When scaled to `0f` ("Remove animations"), immediately settles finite animations
     *   and parks infinite animations without scheduling Choreographer frames.
     * - When restored above `0f`, resets frame timing and resumes parked animations.
     */
    fun onAnimatorDurationScaleChanged(scale: Float) {
        val resolved = if (scale.isFinite() && scale >= 0f) scale else 1f
        if (resolved <= 0f) {
            val density = host.getDisplayDensity().coerceAtLeast(1f)
            for (i in active.size - 1 downTo 0) {
                val anim = active[i]
                if (isInfiniteAnim(anim)) continue
                removeActiveAt(i)
                finalizeAnim(host.getNativeView(anim.nodeId), anim, density)
            }
            syncFrameCallback()
            flushPendingEvents()
        } else {
            lastFrameNanos = 0L
            syncFrameCallback()
        }
    }

    private fun resolveDurationScale(): Float {
        val raw = host.getAnimatorDurationScale()
        return if (raw.isFinite() && raw >= 0f) raw else 1f
    }

    private fun isInfiniteAnim(anim: ActiveAnim): Boolean =
        !anim.isSpring && anim.program.iterations == Float.POSITIVE_INFINITY

    private fun matchesControl(anim: ActiveAnim, nodeId: Int, animId: Int): Boolean =
        anim.animId == animId && (nodeId == 0 || anim.nodeId == nodeId)

    private inline fun forEachMatching(nodeId: Int, animId: Int, action: (ActiveAnim) -> Unit) {
        if (nodeId != 0) {
            val list = byNode[nodeId] ?: return
            for (i in 0 until list.size) {
                val anim = list[i]
                if (anim.animId == animId) action(anim)
            }
            return
        }
        for (i in 0 until active.size) {
            val anim = active[i]
            if (matchesControl(anim, nodeId, animId)) action(anim)
        }
    }

    private inline fun cancelMatching(arg1: Int, density: Float, predicate: (ActiveAnim) -> Boolean) {
        for (i in active.size - 1 downTo 0) {
            val anim = active[i]
            if (!predicate(anim)) continue
            removeActiveAt(i)
            val commit = (arg1 and 1) != 0 || anim.program.commitOnCancel
            if (!commit) host.getNativeView(anim.nodeId)?.let { revertAnim(it, anim, density) }
            queueEvent(anim.nodeId, EVENT_CANCEL, anim.animId.toString())
        }
    }

    private fun finalizeAnim(view: View?, anim: ActiveAnim, density: Float) {
        if (view != null) {
            val program = anim.program
            if (!program.fillForwards) {
                revertAnim(view, anim, density)
            } else if (program.isSpring) {
                applySpringTargets(view, anim, density)
            } else {
                val finalT = NsAnimMath.computeFinalDirectedT(program.iterations, program.reverse, program.alternate)
                applyTimedTracks(view, anim, finalT, density)
            }
        }
        queueEvent(anim.nodeId, EVENT_FINISH, anim.animId.toString())
    }

    private fun hasRunnableAnimation(): Boolean {
        if (resolveDurationScale() <= 0f) return false
        for (i in 0 until active.size) {
            val anim = active[i]
            if (!anim.paused && anim.playbackRate > 0f) return true
        }
        return false
    }

    private fun syncFrameCallback() {
        val shouldRun = hasRunnableAnimation()
        if (shouldRun && !callbackScheduled) {
            val ch = choreographer ?: Choreographer.getInstance().also { choreographer = it }
            callbackScheduled = true
            ch.postFrameCallback(frameCallback)
        } else if (!shouldRun) {
            if (callbackScheduled) {
                choreographer?.removeFrameCallback(frameCallback)
                callbackScheduled = false
            }
            lastFrameNanos = 0L
        }
    }

    private fun onFrame(frameTimeNanos: Long) {
        callbackScheduled = false
        val scale = resolveDurationScale()
        if (scale <= 0f) {
            onAnimatorDurationScaleChanged(0f)
            return
        }
        val effectiveScale = scale.coerceAtLeast(0.05f)
        val dtSec = NsAnimMath.computeFrameDtSec(lastFrameNanos, frameTimeNanos, MAX_FRAME_DT_SEC) / effectiveScale
        lastFrameNanos = frameTimeNanos
        val dtMs = dtSec * 1000f
        val density = host.getDisplayDensity().coerceAtLeast(1f)
        for (i in active.size - 1 downTo 0) {
            val anim = active[i]
            if (anim.paused) continue
            val view = host.getNativeView(anim.nodeId)
            if (view == null) {
                removeActiveAt(i)
                queueEvent(anim.nodeId, EVENT_CANCEL, anim.animId.toString())
                continue
            }
            if (anim.playbackRate <= 0f) continue
            val program = anim.program
            anim.elapsedMs += dtMs * anim.playbackRate
            val activeElapsed = anim.elapsedMs - program.delayMs
            if (activeElapsed < 0f) {
                if (program.fillBackwards) {
                    applyTimedTracks(view, anim, if (program.reverse) 1f else 0f, density)
                }
                continue
            }
            if (anim.isSpring) {
                if (applySpringFrame(view, anim, dtSec * anim.playbackRate, density)) {
                    removeActiveAt(i)
                    finalizeAnim(view, anim, density)
                }
            } else {
                val total = if (program.iterations == Float.POSITIVE_INFINITY) Float.POSITIVE_INFINITY else program.durationMs * program.iterations
                if (program.durationMs <= 0f || activeElapsed >= total) {
                    removeActiveAt(i)
                    finalizeAnim(view, anim, density)
                } else {
                    val directedT = NsAnimMath.computeDirectedT(activeElapsed, program.durationMs, program.reverse, program.alternate)
                    applyTimedTracks(view, anim, directedT, density)
                }
            }
        }
        syncFrameCallback()
        flushPendingEvents()
    }

    private fun applyTimedTracks(view: View, anim: ActiveAnim, directedT: Float, density: Float) {
        val program = anim.program
        val tClamped = directedT.coerceIn(0f, 1f)
        for (k in 0 until anim.tracks.size) {
            val track = anim.tracks[k]
            val offsets = track.spec.offsets
            val seg = NsAnimMath.resolveSegmentIndex(offsets, tClamped)
            val eased = NsAnimMath.evaluateSegmentEased(
                offsets, seg, track.spec.segCurves[seg], program.curveKind,
                program.p0, program.p1, program.p2, program.p3, tClamped,
            )
            if (track.isColor) {
                applier.applyColorRgba(view, NsAnimMath.lerpRgba(track.colorAt(seg), track.colorAt(seg + 1), eased))
            } else {
                val v0 = track.valueAt(seg)
                applier.applyScalar(view, track.propId, v0 + (track.valueAt(seg + 1) - v0) * eased, density)
            }
        }
    }

    private fun resetSpringTracks(anim: ActiveAnim) {
        for (k in 0 until anim.tracks.size) {
            val track = anim.tracks[k]
            track.springPos = if (track.isColor) 0f else track.valueAt(0)
            track.springVel = anim.program.p3
            track.settled = false
        }
    }

    private fun applySpringFrame(view: View, anim: ActiveAnim, stepSec: Float, density: Float): Boolean {
        val program = anim.program
        val stiffness = if (program.p0 > 0f) program.p0 else 100f
        val damping = if (program.p1 >= 0f) program.p1 else 10f
        val mass = if (program.p2 > 0f) program.p2 else 1f
        var allSettled = true
        for (k in 0 until anim.tracks.size) {
            val track = anim.tracks[k]
            val last = track.spec.offsets.size - 1
            val target = if (track.isColor) 1f else track.valueAt(last)
            var pos = track.springPos
            var vel = track.springVel
            if (!track.settled) {
                NsAnimMath.stepSpringSubstepped(pos, vel, target, stiffness, damping, mass, stepSec, springScratch)
                pos = springScratch[0]
                vel = springScratch[1]
                if (abs(pos - target) <= program.restDelta && abs(vel) <= program.restSpeed) {
                    pos = target
                    vel = 0f
                    track.settled = true
                }
                track.springPos = pos
                track.springVel = vel
            }
            if (track.isColor) {
                applier.applyColorRgba(view, NsAnimMath.lerpRgba(track.colorAt(0), track.colorAt(last), pos))
            } else {
                applier.applyScalar(view, track.propId, pos, density)
            }
            if (!track.settled) allSettled = false
        }
        return allSettled
    }

    private fun applySpringTargets(view: View, anim: ActiveAnim, density: Float) {
        for (k in 0 until anim.tracks.size) {
            val track = anim.tracks[k]
            val last = track.spec.offsets.size - 1
            track.settled = true
            track.springVel = 0f
            if (track.isColor) {
                track.springPos = 1f
                applier.applyColorRgba(view, track.colorAt(last))
            } else {
                val target = track.valueAt(last)
                track.springPos = target
                applier.applyScalar(view, track.propId, target, density)
            }
        }
    }

    private fun captureInitialState(view: View, track: ActiveTrack, density: Float) {
        if (track.hasInitial) return
        track.hasInitial = true
        if (track.isColor) track.initialColor = applier.readColorRgba(view)
        else track.initialFloat = applier.readScalar(view, track.propId, density)
    }

    private fun revertAnim(view: View, anim: ActiveAnim, density: Float) {
        for (k in 0 until anim.tracks.size) {
            val track = anim.tracks[k]
            if (!track.hasInitial) continue
            if (track.isColor) applier.applyColorRgba(view, track.initialColor)
            else applier.applyScalar(view, track.propId, track.initialFloat, density)
        }
    }

    private fun queueEvent(nodeId: Int, eventName: String, value: String) {
        pendingEventNodeIds.add(nodeId)
        pendingEventNames.add(eventName)
        pendingEventValues.add(value)
    }

    private fun flushPendingEvents() {
        if (flushingEvents || pendingEventHead >= pendingEventNodeIds.size) return
        flushingEvents = true
        try {
            while (pendingEventHead < pendingEventNodeIds.size) {
                val idx = pendingEventHead++
                val nodeId = pendingEventNodeIds[idx]
                val eventName = pendingEventNames[idx]
                val value = pendingEventValues[idx]
                host.emitAnimationEvent(nodeId, eventName, value)
            }
        } finally {
            if (pendingEventHead >= pendingEventNodeIds.size) {
                pendingEventNodeIds.clear()
                pendingEventNames.clear()
                pendingEventValues.clear()
                pendingEventHead = 0
            }
            flushingEvents = false
        }
    }
}
