package org.nativescript.experiment

import java.nio.ByteBuffer
import java.nio.charset.StandardCharsets

/**
 * Single-operation JS-fallback & compatibility dispatcher extracted from [NsAndroidRuntime].
 * All hot-path frames execute through [NsRuntimeBatchRunner.executeBatch].
 */
internal class NsRuntimeOpDispatcher(
    private val runtime: NsAndroidRuntime,
) {
    fun createView(nodeId: Int, widgetOpcode: Int, flags: Int) {
        if (nodeId == 0 || runtime.nodeBackend.containsKey(nodeId)) return
        val bid = runtime.registry.resolveBackendIdForCreate(flags)
        val backend = if (bid != 0) runtime.registry.backends[bid] else null
        if (backend == null) return
        runtime.runOnUiThreadSync {
            val view = backend.createView(nodeId, widgetOpcode and 0xFF, flags, inBatch = runtime.inFlushBatch)
            if (view != null) {
                runtime.nodeBackend[nodeId] = bid
                runtime.onViewCreatedInternal(nodeId, bid, backend, view)
            }
        }
    }

    fun createDynamicView(nodeId: Int, widgetTypeId: Int, backendId: Int, createFlags: Int) {
        if (nodeId == 0 || runtime.nodeBackend.containsKey(nodeId)) return
        val typeId = widgetTypeId and 0xFFFF
        val targetBid = if (backendId == NsBackendIds.BACKEND_DEFAULT) NsAndroidRuntime.BACKEND_DYNAMIC else backendId
        if (targetBid !in 1 until NsBackendIds.MAX_BACKENDS) return
        runtime.runOnUiThreadSync {
            val view = if (targetBid == NsAndroidRuntime.BACKEND_DYNAMIC) {
                runtime.registry.dynamicBackend.createDynamicView(
                    nodeId,
                    typeId,
                    createFlags,
                    inBatch = runtime.inFlushBatch,
                )
            } else {
                val packedFlags = (typeId shl 16) or (createFlags and 0xFFFF)
                runtime.registry.backends[targetBid]?.createView(
                    nodeId,
                    NsAndroidRuntime.OP_WIDGET_DYNAMIC,
                    packedFlags,
                    inBatch = runtime.inFlushBatch,
                )
            }
            if (view != null) {
                runtime.nodeBackend[nodeId] = targetBid
                runtime.onViewCreatedInternal(nodeId, targetBid, runtime.registry.backends[targetBid], view)
            }
        }
    }

    fun destroyView(nodeId: Int) {
        runtime.clickableNodes.remove(nodeId)
        runtime.a11yController.onNodeDestroyed(nodeId)
        runtime.subtreeRootNodes.remove(nodeId)
        runtime.gestureController.onNodeDestroyed(nodeId)
        val bid = runtime.nodeBackend.remove(nodeId)
        val backend = if (bid != 0) runtime.registry.backends[bid] else null
        runtime.runOnUiThreadSync {
            runtime.animationEngine.onNodeDestroyed(nodeId)
            backend?.destroyView(nodeId)
        }
        if (runtime.rootNodeId == nodeId) runtime.rootNodeId = 0
    }

    fun attachChild(parentId: Int, childId: Int, index: Int) {
        val parentBid = runtime.nodeBackend[parentId]
        val childBid = runtime.nodeBackend[childId]
        if (parentBid == 0 || childBid == 0) return
        runtime.runOnUiThreadSync {
            if (parentBid == childBid) {
                runtime.registry.backends[parentBid]?.attachChild(parentId, childId, index)
            } else {
                val childView = runtime.registry.backends[childBid]?.getNativeView(childId)
                if (childView != null) {
                    runtime.registry.backends[parentBid]?.attachExternalChild(parentId, childView, index)
                    runtime.registry.backends[childBid]?.onNodeAttachedToExternalParent(childId)
                    if (runtime.registry.rootBackends[childBid] != null) runtime.subtreeRootNodes.add(childId)
                }
            }
        }
    }

    fun detachChild(parentId: Int, childId: Int) {
        val parentBid = runtime.nodeBackend[parentId]
        val childBid = runtime.nodeBackend[childId]
        if (parentBid == 0 || childBid == 0) return
        runtime.runOnUiThreadSync {
            if (parentBid == childBid) {
                runtime.registry.backends[parentBid]?.detachChild(parentId, childId)
            } else {
                runtime.subtreeRootNodes.remove(childId)
                val childView = runtime.registry.backends[childBid]?.getNativeView(childId)
                if (childView != null) {
                    runtime.registry.backends[parentBid]?.detachExternalChild(parentId, childView)
                }
            }
        }
    }

    fun applyFrame(nodeId: Int, x: Float, y: Float, width: Float, height: Float) {
        val bid = runtime.nodeBackend[nodeId]
        val backend = (if (bid != 0) runtime.registry.layoutBackends[bid] else null) ?: return
        runtime.runOnUiThreadSync { backend.applyFrame(nodeId, x, y, width, height, inBatch = runtime.inFlushBatch) }
    }

    fun dispatchHostOp(opcode: Int, propId: Int, nodeId: Int, arg0: Int, arg1: Int) {
        val op = opcode and 0xFF
        if (op == NsAndroidRuntime.OP_HOST_ANIM_CONTROL) {
            runtime.runOnUiThreadSync { runtime.animationEngine.control(nodeId, propId, arg0, arg1) }
            return
        }
        val bid = runtime.nodeBackend[nodeId]
        if (bid == 0) {
            if (op == NsAndroidRuntime.OP_HOST_ADOPT_VIEW && arg0 != 0) runtime.unregisterHostedView(arg0)
            return
        }
        runtime.runOnUiThreadSync {
            when (op) {
                NsAndroidRuntime.OP_HOST_SET_A11Y_I32 -> runtime.applyA11yI32Internal(nodeId, bid, propId, arg0)
                NsAndroidRuntime.OP_HOST_SET_TRANSFORM -> runtime.getNativeView(nodeId)?.let {
                    runtime.animationEngine.applyTransform(it, propId, Float.fromBits(arg0), arg1)
                }
                else -> runtime.registry.hostBackends[bid]?.dispatchHostOp(
                    op,
                    propId,
                    nodeId,
                    arg0,
                    arg1,
                    inBatch = runtime.inFlushBatch,
                )
            }
        }
    }

    fun dispatchHostOpSlab(opcode: Int, propId: Int, nodeId: Int, utf8Bytes: ByteArray) {
        if ((opcode and 0xFF) == NsAndroidRuntime.OP_HOST_ANIM_SUBMIT) {
            if (runtime.nodeBackend[nodeId] == 0) return
            val buf = ByteBuffer.wrap(utf8Bytes)
            runtime.runOnUiThreadSync { runtime.animationEngine.submitBinary(nodeId, buf, 0, utf8Bytes.size) }
            return
        }
        dispatchHostOpStr(opcode, propId, nodeId, String(utf8Bytes, StandardCharsets.UTF_8))
    }

    fun dispatchHostOpStr(opcode: Int, propId: Int, nodeId: Int, value: String) {
        val bid = runtime.nodeBackend[nodeId]
        if (bid == 0) return
        val op = opcode and 0xFF
        runtime.runOnUiThreadSync {
            if (op == NsAndroidRuntime.OP_HOST_SET_A11Y_STR) {
                runtime.applyA11yStrInternal(nodeId, bid, propId, value)
            } else {
                runtime.registry.hostBackends[bid]?.dispatchHostOpStr(op, propId, nodeId, value)
            }
        }
    }

    fun onWidgetProp(opcode: Int, nodeId: Int, propId: Int, arg0: Int, arg1: Int) {
        val op = opcode and 0xFF
        if (op == NsAndroidRuntime.OP_WIDGET_GESTURES) {
            runtime.runOnUiThreadSync { runtime.gestureController.handleWidgetProp(nodeId, propId, arg0, arg1) }
            return
        }
        val bid = runtime.nodeBackend[nodeId]
        val backend = (if (bid != 0) runtime.registry.widgetBackends[bid] else null) ?: return
        runtime.runOnUiThreadSync {
            backend.dispatchWidgetProp(op, nodeId, propId, arg0, arg1, inBatch = runtime.inFlushBatch)
        }
    }

    fun onWidgetStringPropStr(opcode: Int, nodeId: Int, propId: Int, value: String) {
        val bid = runtime.nodeBackend[nodeId]
        val backend = (if (bid != 0) runtime.registry.widgetBackends[bid] else null) ?: return
        runtime.runOnUiThreadSync {
            backend.dispatchWidgetStr(opcode and 0xFF, nodeId, propId, value, inBatch = runtime.inFlushBatch)
        }
    }

    fun layoutSetStyleF32(nodeId: Int, propId: Int, value: Float, unit: Int) {
        runtime.customLayoutDelegate?.let { it.setStyleF32(nodeId, propId, value, unit); return }
        val bid = runtime.nodeBackend[nodeId]
        val backend = (if (bid != 0) runtime.registry.layoutBackends[bid] else null) ?: return
        runtime.runOnUiThreadSync { backend.setStyleF32(nodeId, propId, value, unit, inBatch = runtime.inFlushBatch) }
    }

    fun layoutSetStyleI32(nodeId: Int, propId: Int, value: Int) {
        runtime.customLayoutDelegate?.let { it.setStyleI32(nodeId, propId, value); return }
        val bid = runtime.nodeBackend[nodeId]
        val backend = (if (bid != 0) runtime.registry.layoutBackends[bid] else null) ?: return
        runtime.runOnUiThreadSync { backend.setStyleI32(nodeId, propId, value, inBatch = runtime.inFlushBatch) }
    }

    fun layoutSetStyleEdgesF32(nodeId: Int, propId: Int, value: Float, edgeMask: Int) {
        runtime.customLayoutDelegate?.let { it.setStyleEdgesF32(nodeId, propId, value, edgeMask); return }
        val bid = runtime.nodeBackend[nodeId]
        val backend = (if (bid != 0) runtime.registry.layoutBackends[bid] else null) ?: return
        runtime.runOnUiThreadSync {
            backend.setStyleEdgesF32(nodeId, propId, value, edgeMask, inBatch = runtime.inFlushBatch)
        }
    }

    fun layoutResetStyle(nodeId: Int) {
        runtime.customLayoutDelegate?.let { it.resetStyle(nodeId); return }
        val bid = runtime.nodeBackend[nodeId]
        val backend = (if (bid != 0) runtime.registry.layoutBackends[bid] else null) ?: return
        runtime.runOnUiThreadSync { backend.resetStyle(nodeId, inBatch = runtime.inFlushBatch) }
    }

    fun layoutSetStyleStr(nodeId: Int, propId: Int, value: String) {
        runtime.customLayoutDelegate?.let { it.setStyleStr(nodeId, propId, value); return }
        val bid = runtime.nodeBackend[nodeId]
        val backend = (if (bid != 0) runtime.registry.layoutBackends[bid] else null) ?: return
        runtime.runOnUiThreadSync { backend.setStyleStr(nodeId, propId, value, inBatch = runtime.inFlushBatch) }
    }

    fun layoutApplyCssBlock(nodeId: Int, cssBlock: String) {
        runtime.customLayoutDelegate?.let { it.applyCssBlock(nodeId, cssBlock); return }
        val bid = runtime.nodeBackend[nodeId]
        val backend = (if (bid != 0) runtime.registry.layoutBackends[bid] else null) ?: return
        runtime.runOnUiThreadSync { backend.applyCssBlockOp(nodeId, cssBlock, inBatch = runtime.inFlushBatch) }
    }

    fun layoutCompute(rootId: Int, availableWidth: Float, availableHeight: Float) {
        runtime.customLayoutDelegate?.let { it.computeLayout(rootId, availableWidth, availableHeight); return }
        val bid = runtime.nodeBackend[rootId]
        val backend = (if (bid != 0) runtime.registry.layoutBackends[bid] else null) ?: return
        runtime.runOnUiThreadSync { backend.computeLayout(rootId, availableWidth, availableHeight) }
    }

    fun layoutGetRect(nodeId: Int, outRect: FloatArray): Boolean {
        if (outRect.size < 4) return false
        runtime.customLayoutDelegate?.let { delegate ->
            val rect = delegate.getRect(nodeId) ?: return false
            outRect[0] = rect.x; outRect[1] = rect.y; outRect[2] = rect.width; outRect[3] = rect.height
            return true
        }
        val bid = runtime.nodeBackend[nodeId]
        if (bid == 0) return false
        runtime.registry.directRectBackends[bid]?.let { return it.writeRectDp(nodeId, outRect) }
        runtime.registry.layoutBackends[bid]?.getRect(nodeId)?.let { rect ->
            outRect[0] = rect.x; outRect[1] = rect.y; outRect[2] = rect.width; outRect[3] = rect.height
            return true
        }
        val view = runtime.registry.backends[bid]?.getNativeView(nodeId) ?: return false
        val d = runtime.getDensity()
        outRect[0] = view.left / d; outRect[1] = view.top / d
        outRect[2] = view.width / d; outRect[3] = view.height / d
        return true
    }
}
