package org.nativescript.experiment

import android.util.Log
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.charset.StandardCharsets

/**
 * DirectByteBuffer batch execution, slab UTF-8 slicing with bounds validation,
 * exception-safe flush lifecycle, and dirty root invalidation extracted from [NsAndroidRuntime].
 */
internal class NsRuntimeBatchRunner(
    private val runtime: NsAndroidRuntime,
) {
    private var slabScratch = ByteArray(1024)

    // Opt-in per-phase batch profiling: `adb shell setprop log.tag.NS_BENCH_PHASE DEBUG`.
    private val phaseNs = LongArray(20)
    private val phaseCount = IntArray(20)

    internal fun decodeSlabSlice(slabBuf: ByteBuffer, offset: Int, len: Int): String {
        if (len == 0) return ""
        if (offset < 0 || len < 0 || offset.toLong() + len.toLong() > slabBuf.limit().toLong()) {
            throw IndexOutOfBoundsException(
                "decodeSlabSlice out of bounds: offset=$offset len=$len limit=${slabBuf.limit()}",
            )
        }
        var buf = slabScratch
        if (buf.size < len) {
            var nextSize = buf.size
            while (nextSize < len) nextSize = nextSize shl 1
            buf = ByteArray(nextSize)
            slabScratch = buf
        }
        slabBuf.position(offset)
        slabBuf.get(buf, 0, len)
        return String(buf, 0, len, StandardCharsets.UTF_8)
    }

    internal fun invalidateDirtyRoots(isUiRoot: Boolean) {
        if (!isUiRoot) return
        val reg = runtime.registry
        val rootId = runtime.rootNodeId
        if (rootId != 0) {
            val rootBid = runtime.nodeBackend[rootId]
            val rootLayout = if (rootBid != 0) reg.rootBackends[rootBid] else null
            if (rootLayout != null && rootLayout.isLayoutDirty()) {
                val rootView = reg.backends[rootBid]?.getNativeView(rootId)
                if (rootView != null) {
                    rootView.requestLayout()
                    rootView.invalidate()
                }
            }
        }
        if (runtime.subtreeRootNodes.isNotEmpty()) {
            for (subId in runtime.subtreeRootNodes) {
                if (subId == rootId) continue
                val subBid = runtime.nodeBackend[subId]
                val subLayout = if (subBid != 0) reg.rootBackends[subBid] else null
                if (subLayout != null && !subLayout.isLayoutDirty()) continue
                val subView = runtime.getNativeView(subId)
                if (subView != null && subView.parent != null) {
                    subView.requestLayout()
                    subView.invalidate()
                }
            }
        }
    }

    fun executeBatch(
        opsBuf: ByteBuffer,
        opCount: Int,
        slabBuf: ByteBuffer,
        slabLen: Int,
        isUiRoot: Boolean,
    ) {
        if (opCount <= 0) return
        val requiredBytes = opCount.toLong() * 24L
        if (requiredBytes > opsBuf.limit().toLong()) {
            throw IndexOutOfBoundsException(
                "executeBatch out of bounds: opCount=$opCount ($requiredBytes bytes) exceeds opsBuf limit=${opsBuf.limit()}",
            )
        }
        opsBuf.order(ByteOrder.nativeOrder())
        val slabView = slabBuf.duplicate()
        val boundedSlabLen = slabLen.coerceIn(0, slabView.limit())
        if (boundedSlabLen < slabView.limit()) {
            slabView.limit(boundedSlabLen)
        }

        runtime.runOnUiThreadSync {
            runtime.inFlushBatch = true
            val prof = Log.isLoggable(NsAndroidRuntime.PHASE_TAG, Log.DEBUG)
            if (prof) {
                phaseNs.fill(0L)
                phaseCount.fill(0)
            }
            val batchStart = if (prof) System.nanoTime() else 0L
            val reg = runtime.registry
            val active = reg.activeBackends
            var startedBackends = 0
            var animBatchStarted = false
            try {
                for (k in active.indices) {
                    active[k].onBatchBegin()
                    startedBackends = k + 1
                }
                runtime.animationEngine.beginBatch()
                animBatchStarted = true

                val delegate = runtime.customLayoutDelegate
                val drainBackend = if (delegate == null) reg.batchDrainBackend else null
                val drainedBid = if (drainBackend != null && drainBackend.drainAndroidBatch(
                        opsBuf,
                        opCount,
                        slabView,
                        boundedSlabLen,
                        reg.resolveBackendIdForCreate(0),
                    )
                ) {
                    drainBackend.backendId
                } else {
                    0
                }
                var cachedId = 0
                var cachedBid = 0

                fun lookupBid(id: Int): Int {
                    if (id == cachedId && cachedBid != 0) return cachedBid
                    val bid = runtime.nodeBackend[id]
                    cachedId = id
                    cachedBid = bid
                    return bid
                }

                fun isHandledByDrain(bid: Int, opcode: Int, propId: Int): Boolean =
                    bid == drainedBid && drainBackend != null && drainBackend.handlesBatchProp(opcode, propId)

                var off = 0
                for (i in 0 until opCount) {
                    val tag = opsBuf.getInt(off)
                    val a0 = opsBuf.getInt(off + 4)
                    val a1 = opsBuf.getInt(off + 8)
                    val a2 = opsBuf.getInt(off + 12)
                    val a3 = opsBuf.getInt(off + 16)
                    val a4 = opsBuf.getInt(off + 20)
                    off += 24
                    val opStart = if (prof) System.nanoTime() else 0L

                    when (tag) {
                        NsAndroidRuntime.BATCH_CREATE_VIEW -> {
                            val nodeId = a0
                            if (nodeId != 0 && !runtime.nodeBackend.containsKey(nodeId)) {
                                val bid = reg.resolveBackendIdForCreate(a2)
                                val backend = if (bid != 0) reg.backends[bid] else null
                                if (backend != null) {
                                    val view = backend.createView(nodeId, a1 and 0xFF, a2, inBatch = true)
                                    if (view != null) {
                                        runtime.nodeBackend[nodeId] = bid
                                        cachedId = nodeId
                                        cachedBid = bid
                                        runtime.onViewCreatedInternal(nodeId, bid, backend, view)
                                    }
                                }
                            }
                        }

                        NsAndroidRuntime.BATCH_DESTROY_VIEW -> {
                            val nodeId = a0
                            if (cachedId == nodeId) {
                                cachedId = 0
                                cachedBid = 0
                            }
                            runtime.animationEngine.onNodeDestroyed(nodeId)
                            if (runtime.clickableNodes.isNotEmpty()) runtime.clickableNodes.remove(nodeId)
                            runtime.a11yController.onNodeDestroyed(nodeId)
                            if (runtime.subtreeRootNodes.isNotEmpty()) runtime.subtreeRootNodes.remove(nodeId)
                            runtime.gestureController.onNodeDestroyed(nodeId)
                            val bid = runtime.nodeBackend.remove(nodeId)
                            if (bid != 0) {
                                reg.backends[bid]?.destroyView(nodeId)
                            }
                            if (runtime.rootNodeId == nodeId) {
                                runtime.rootNodeId = 0
                            }
                        }

                        NsAndroidRuntime.BATCH_ATTACH_CHILD -> {
                            val parentBid = lookupBid(a0)
                            val childBid = if (parentBid != 0) runtime.nodeBackend[a1] else 0
                            if (parentBid != 0 && childBid != 0) {
                                if (parentBid == childBid) {
                                    reg.backends[parentBid]?.attachChild(a0, a1, a2)
                                } else {
                                    val childView = reg.backends[childBid]?.getNativeView(a1)
                                    if (childView != null) {
                                        reg.backends[parentBid]?.attachExternalChild(a0, childView, a2)
                                        reg.backends[childBid]?.onNodeAttachedToExternalParent(a1)
                                        if (reg.rootBackends[childBid] != null) {
                                            runtime.subtreeRootNodes.add(a1)
                                        }
                                    }
                                }
                            }
                        }

                        NsAndroidRuntime.BATCH_DETACH_CHILD -> {
                            val parentBid = lookupBid(a0)
                            val childBid = if (parentBid != 0) runtime.nodeBackend[a1] else 0
                            if (parentBid != 0 && childBid != 0) {
                                if (parentBid == childBid) {
                                    reg.backends[parentBid]?.detachChild(a0, a1)
                                } else {
                                    runtime.subtreeRootNodes.remove(a1)
                                    val childView = reg.backends[childBid]?.getNativeView(a1)
                                    if (childView != null) {
                                        reg.backends[parentBid]?.detachExternalChild(a0, childView)
                                    }
                                }
                            }
                        }

                        NsAndroidRuntime.BATCH_HOST_OP -> {
                            val opcode = a0 and 0xFF
                            val nodeId = a2
                            val bid = lookupBid(nodeId)
                            when (opcode) {
                                NsAndroidRuntime.OP_HOST_SET_A11Y_I32 -> {
                                    if (bid != 0) runtime.applyA11yI32Internal(nodeId, bid, a1, a3)
                                }
                                NsAndroidRuntime.OP_HOST_SET_TRANSFORM -> {
                                    val view = runtime.getNativeView(nodeId)
                                    if (view != null) {
                                        runtime.animationEngine.applyTransform(view, a1, Float.fromBits(a3), a4)
                                    }
                                }
                                NsAndroidRuntime.OP_HOST_ANIM_CONTROL -> {
                                    runtime.animationEngine.control(nodeId, a1, a3, a4)
                                }
                                else -> if (bid != 0) {
                                    reg.hostBackends[bid]?.dispatchHostOp(opcode, a1, nodeId, a3, a4, inBatch = true)
                                    if (opcode == NsAndroidRuntime.OP_HOST_ADOPT_VIEW) {
                                        cachedId = 0
                                        cachedBid = 0
                                    }
                                } else if (opcode == NsAndroidRuntime.OP_HOST_ADOPT_VIEW && a3 != 0) {
                                    runtime.unregisterHostedView(a3)
                                }
                            }
                        }

                        NsAndroidRuntime.BATCH_HOST_OP_SLAB -> {
                            val opcode = a0 and 0xFF
                            val nodeId = a2
                            val bid = lookupBid(nodeId)
                            if (opcode == NsAndroidRuntime.OP_HOST_ANIM_SUBMIT) {
                                if (bid != 0) {
                                    if (a3 < 0 || a4 < 0 || a3.toLong() + a4.toLong() > slabView.limit().toLong()) {
                                        throw IndexOutOfBoundsException(
                                            "OP_HOST_ANIM_SUBMIT out of bounds: offset=$a3 len=$a4 limit=${slabView.limit()}",
                                        )
                                    }
                                    runtime.animationEngine.submitBinary(nodeId, slabView, a3, a4)
                                }
                            } else if (bid != 0) {
                                val str = decodeSlabSlice(slabView, a3, a4)
                                if (opcode == NsAndroidRuntime.OP_HOST_SET_A11Y_STR) {
                                    runtime.applyA11yStrInternal(nodeId, bid, a1, str)
                                } else {
                                    reg.hostBackends[bid]?.dispatchHostOpStr(opcode, a1, nodeId, str)
                                }
                            }
                        }

                        NsAndroidRuntime.BATCH_WIDGET_PROP -> {
                            val op = a0 and 0xFF
                            if (op == NsAndroidRuntime.OP_WIDGET_GESTURES) {
                                runtime.gestureController.handleWidgetProp(a1, a2, a3, a4)
                            } else {
                                val bid = lookupBid(a1)
                                if (bid != 0) {
                                    reg.widgetBackends[bid]?.dispatchWidgetProp(op, a1, a2, a3, a4, inBatch = true)
                                }
                            }
                        }

                        NsAndroidRuntime.BATCH_WIDGET_STR -> {
                            val bid = lookupBid(a1)
                            if (bid != 0) {
                                val str = decodeSlabSlice(slabView, a3, a4)
                                reg.widgetBackends[bid]?.dispatchWidgetStr(a0 and 0xFF, a1, a2, str, inBatch = true)
                            }
                        }

                        NsAndroidRuntime.BATCH_LAYOUT_F32 -> {
                            if (delegate != null) {
                                delegate.setStyleF32(a0, a1, Float.fromBits(a2), a3)
                            } else {
                                val bid = lookupBid(a0)
                                if (bid != 0 && !isHandledByDrain(bid, NsAndroidRuntime.OP_LAYOUT_SET_F32, a1)) {
                                    reg.layoutBackends[bid]?.setStyleF32(a0, a1, Float.fromBits(a2), a3, inBatch = true)
                                }
                            }
                        }

                        NsAndroidRuntime.BATCH_LAYOUT_I32 -> {
                            if (delegate != null) {
                                delegate.setStyleI32(a0, a1, a2)
                            } else {
                                val bid = lookupBid(a0)
                                if (bid != 0 && !isHandledByDrain(bid, NsAndroidRuntime.OP_LAYOUT_SET_I32, a1)) {
                                    reg.layoutBackends[bid]?.setStyleI32(a0, a1, a2, inBatch = true)
                                }
                            }
                        }

                        NsAndroidRuntime.BATCH_LAYOUT_EDGES_F32 -> {
                            if (delegate != null) {
                                delegate.setStyleEdgesF32(a0, a1, Float.fromBits(a2), a3)
                            } else {
                                val bid = lookupBid(a0)
                                if (bid != 0 && !isHandledByDrain(bid, NsAndroidRuntime.OP_LAYOUT_SET_EDGES_F32, a1)) {
                                    reg.layoutBackends[bid]?.setStyleEdgesF32(a0, a1, Float.fromBits(a2), a3, inBatch = true)
                                }
                            }
                        }

                        NsAndroidRuntime.BATCH_LAYOUT_RESET -> {
                            if (delegate != null) {
                                delegate.resetStyle(a0)
                            } else {
                                val bid = lookupBid(a0)
                                if (bid != 0) reg.layoutBackends[bid]?.resetStyle(a0, inBatch = true)
                            }
                        }

                        NsAndroidRuntime.BATCH_LAYOUT_COMPUTE -> {
                            val availW = Float.fromBits(a1)
                            val availH = Float.fromBits(a2)
                            if (delegate != null) {
                                delegate.computeLayout(a0, availW, availH)
                            } else {
                                val bid = lookupBid(a0)
                                if (bid != 0) reg.layoutBackends[bid]?.computeLayout(a0, availW, availH)
                            }
                        }

                        NsAndroidRuntime.BATCH_LAYOUT_STR -> {
                            if (delegate != null) {
                                delegate.setStyleStr(a0, a1, decodeSlabSlice(slabView, a2, a3))
                            } else {
                                val bid = lookupBid(a0)
                                if (bid != 0 && !isHandledByDrain(bid, NsAndroidRuntime.OP_LAYOUT_SET_STR, a1)) {
                                    val str = decodeSlabSlice(slabView, a2, a3)
                                    reg.layoutBackends[bid]?.setStyleStr(a0, a1, str, inBatch = true)
                                }
                            }
                        }

                        NsAndroidRuntime.BATCH_APPLY_CSS_BLOCK -> {
                            if (delegate != null) {
                                delegate.applyCssBlock(a0, decodeSlabSlice(slabView, a1, a2))
                            } else {
                                val bid = lookupBid(a0)
                                if (bid != 0 && !isHandledByDrain(bid, NsAndroidRuntime.OP_APPLY_CSS_BLOCK, 0)) {
                                    val css = decodeSlabSlice(slabView, a1, a2)
                                    reg.layoutBackends[bid]?.applyCssBlockOp(a0, css, inBatch = true)
                                }
                            }
                        }

                        NsAndroidRuntime.BATCH_SET_ROOT -> {
                            runtime.lifecycle.clearLegacyRootView()
                            runtime.rootNodeId = a0
                            val bid = lookupBid(a0)
                            if (bid != 0) {
                                reg.rootBackends[bid]?.markLayoutDirty()
                                reg.rootBackends[bid]?.onRootNodeAttached(a0)
                            }
                            runtime.lifecycle.attachRootNodeToContainer(a0)
                        }

                        NsAndroidRuntime.BATCH_CREATE_DYNAMIC -> {
                            val nodeId = a0
                            if (nodeId != 0 && !runtime.nodeBackend.containsKey(nodeId)) {
                                val widgetTypeId = a1 and 0xFFFF
                                val targetBid = if (a2 == NsBackendIds.BACKEND_DEFAULT) {
                                    NsAndroidRuntime.BACKEND_DYNAMIC
                                } else {
                                    a2
                                }
                                if (targetBid in 1 until NsBackendIds.MAX_BACKENDS) {
                                    val view = if (targetBid == NsAndroidRuntime.BACKEND_DYNAMIC) {
                                        reg.dynamicBackend.createDynamicView(nodeId, widgetTypeId, a3, inBatch = true)
                                    } else {
                                        val packedFlags = (widgetTypeId shl 16) or (a3 and 0xFFFF)
                                        reg.backends[targetBid]?.createView(
                                            nodeId,
                                            NsAndroidRuntime.OP_WIDGET_DYNAMIC,
                                            packedFlags,
                                            inBatch = true,
                                        )
                                    }
                                    if (view != null) {
                                        runtime.nodeBackend[nodeId] = targetBid
                                        cachedId = nodeId
                                        cachedBid = targetBid
                                        runtime.onViewCreatedInternal(nodeId, targetBid, reg.backends[targetBid], view)
                                    }
                                }
                            }
                        }
                    }

                    if (prof && tag in 0..17) {
                        phaseNs[tag] += System.nanoTime() - opStart
                        phaseCount[tag]++
                    }
                }
            } finally {
                try {
                    val tTailFlush = if (prof) System.nanoTime() else 0L
                    for (k in 0 until startedBackends) {
                        try {
                            active[k].onBatchEnd(isUiRoot, runtime.rootNodeId)
                        } catch (err: Throwable) {
                            Log.e(
                                NsAndroidRuntime.VERIFY_TAG,
                                "[BATCH] onBatchEnd failed for ${active[k].backendName}: ${err.message}",
                                err,
                            )
                        }
                    }
                    if (animBatchStarted) {
                        try {
                            runtime.animationEngine.endBatch()
                        } catch (err: Throwable) {
                            Log.e(
                                NsAndroidRuntime.VERIFY_TAG,
                                "[BATCH] animationEngine.endBatch failed: ${err.message}",
                                err,
                            )
                        }
                    }
                    if (prof && animBatchStarted) {
                        val end = System.nanoTime()
                        phaseNs[18] += end - tTailFlush
                        if (opCount >= 100) {
                            NsRuntimeDiagnostics.logPhases(opCount, end - batchStart, phaseNs, phaseCount)
                        }
                    }
                } finally {
                    runtime.inFlushBatch = false
                }
            }
            invalidateDirtyRoots(isUiRoot)
        }
    }

    fun beginFlush() {
        val active = runtime.registry.activeBackends
        runtime.inFlushBatch = true
        var startedCount = 0
        try {
            for (i in active.indices) {
                active[i].onBatchBegin()
                startedCount = i + 1
            }
        } catch (err: Throwable) {
            for (j in startedCount - 1 downTo 0) {
                try {
                    active[j].onBatchEnd(false, runtime.rootNodeId)
                } catch (unwindErr: Throwable) {
                    Log.e(
                        NsAndroidRuntime.VERIFY_TAG,
                        "[FLUSH] unwind onBatchEnd failed for ${active[j].backendName}: ${unwindErr.message}",
                        unwindErr,
                    )
                }
            }
            runtime.inFlushBatch = false
            throw err
        }
    }

    fun endFlush(isUiRoot: Boolean) {
        runtime.runOnUiThreadSync {
            try {
                for (backend in runtime.registry.activeBackends) {
                    try {
                        backend.onBatchEnd(isUiRoot, runtime.rootNodeId)
                    } catch (err: Throwable) {
                        Log.e(
                            NsAndroidRuntime.VERIFY_TAG,
                            "[FLUSH] onBatchEnd failed for ${backend.backendName}: ${err.message}",
                            err,
                        )
                    }
                }
            } finally {
                runtime.inFlushBatch = false
            }
            invalidateDirtyRoots(isUiRoot)
        }
    }
}
