package org.nativescript.experiment

import android.util.Log
import java.util.Locale

/**
 * Headless verification snapshot, tree validation, and opt-in batch phase profiling helpers
 * extracted from [NsAndroidRuntime].
 */
internal object NsRuntimeDiagnostics {
    fun escapeJson(s: String): String =
        s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n")

    fun logPhases(
        opCount: Int,
        totalNs: Long,
        phaseNs: LongArray,
        phaseCount: IntArray,
    ) {
        fun ms(i: Int) = String.format(Locale.US, "%.2f", phaseNs[i] / 1e6)
        Log.d(
            NsAndroidRuntime.PHASE_TAG,
            "ops=$opCount total=${String.format(Locale.US, "%.2f", totalNs / 1e6)} " +
                "create=${ms(NsAndroidRuntime.BATCH_CREATE_VIEW)}(${phaseCount[NsAndroidRuntime.BATCH_CREATE_VIEW]}) " +
                "dyn=${ms(NsAndroidRuntime.BATCH_CREATE_DYNAMIC)}(${phaseCount[NsAndroidRuntime.BATCH_CREATE_DYNAMIC]}) " +
                "destroy=${ms(NsAndroidRuntime.BATCH_DESTROY_VIEW)} attach=${ms(NsAndroidRuntime.BATCH_ATTACH_CHILD)} " +
                "host=${ms(NsAndroidRuntime.BATCH_HOST_OP)} wprop=${ms(NsAndroidRuntime.BATCH_WIDGET_PROP)} " +
                "wstr=${ms(NsAndroidRuntime.BATCH_WIDGET_STR)} " +
                "lf32=${ms(NsAndroidRuntime.BATCH_LAYOUT_F32)} li32=${ms(NsAndroidRuntime.BATCH_LAYOUT_I32)} " +
                "ledge=${ms(NsAndroidRuntime.BATCH_LAYOUT_EDGES_F32)} " +
                "computeOp=${ms(NsAndroidRuntime.BATCH_LAYOUT_COMPUTE)} tailFlush=${ms(18)}",
        )
    }

    fun verifyRenderedTree(nodeCount: Int, activeBackends: Array<NsNodeBackend>): Boolean {
        if (nodeCount == 0) return false
        var hasView = false
        var hasText = false
        var anyImage = false
        var hasImage = false
        for (backend in activeBackends) {
            if (backend.getNodeCount() == 0) continue
            val res = backend.verifyRenderedNodes()
            if (!res.valid) return false
            if (res.hasView) hasView = true
            if (res.hasText) hasText = true
            if (res.anyImage) anyImage = true
            if (res.hasImage) hasImage = true
        }
        return hasView && hasText && (!anyImage || hasImage)
    }

    fun snapshotStateJson(
        runtime: NsAndroidRuntime,
        activeBackends: Array<NsNodeBackend>,
        a11yController: NsAccessibilityController,
        rootNodeId: Int,
        nativeLoaded: Boolean,
        napiInstalled: Boolean,
    ): String {
        val snapshots = ArrayList<NsNodeSnapshot>(runtime.getNodeCount())
        for (backend in activeBackends) {
            backend.collectNodeSnapshots(snapshots)
        }
        snapshots.sortBy { it.nodeId }
        val sb = StringBuilder()
        sb.append("{\"rootNodeId\":").append(rootNodeId)
        sb.append(",\"defaultBackendId\":").append(runtime.getDefaultBackendId())
        sb.append(",\"masonNative\":").append(runtime.hasBackend(NsBackendIds.BACKEND_MASON))
        sb.append(",\"backends\":[")
        val names = runtime.getRegisteredBackendNames()
        for (i in names.indices) {
            if (i > 0) sb.append(',')
            sb.append('"').append(escapeJson(names[i])).append('"')
        }
        sb.append(']')
        sb.append(",\"nativeLibLoaded\":").append(nativeLoaded)
        sb.append(",\"napiInstalled\":").append(napiInstalled)
        sb.append(",\"density\":").append(runtime.getDensity())
        sb.append(",\"viewportWidthDp\":").append(runtime.getViewportWidthDp())
        sb.append(",\"viewportHeightDp\":").append(runtime.getViewportHeightDp())
        sb.append(",\"a11yServiceEnabled\":").append(a11yController.isServiceEnabled())
        sb.append(",\"a11yMetaCount\":").append(a11yController.getMetaCount())
        sb.append(",\"a11yDelegateCount\":").append(a11yController.getDelegateCount())
        sb.append(",\"fragmentBackStackCount\":").append(runtime.getFragmentBackStackCount())
        sb.append(",\"nodeCount\":").append(snapshots.size)
        sb.append(",\"nodes\":[")
        snapshots.forEachIndexed { idx, snap ->
            if (idx > 0) sb.append(',')
            val v = snap.view
            val r = snap.rect
            sb.append("{\"id\":").append(snap.nodeId)
            sb.append(",\"backend\":\"").append(escapeJson(snap.backendName)).append('"')
            sb.append(",\"opcode\":\"0x").append(snap.widgetOpcode.toString(16).uppercase()).append('"')
            sb.append(",\"viewClass\":\"").append(v.javaClass.name).append('"')
            sb.append(",\"rect\":{\"x\":").append(r.x)
            sb.append(",\"y\":").append(r.y)
            sb.append(",\"width\":").append(r.width)
            sb.append(",\"height\":").append(r.height).append('}')
            sb.append(",\"androidBounds\":{\"left\":").append(v.left)
            sb.append(",\"top\":").append(v.top)
            sb.append(",\"right\":").append(v.right)
            sb.append(",\"bottom\":").append(v.bottom).append('}')
            if (!snap.extraJson.isNullOrEmpty()) {
                sb.append(',').append(snap.extraJson)
            }
            if (snap.text != null) {
                sb.append(",\"text\":\"").append(escapeJson(snap.text)).append('"')
            }
            if (snap.src != null) {
                sb.append(",\"src\":\"").append(escapeJson(snap.src)).append('"')
            }
            val meta = a11yController.getMeta(snap.nodeId)
            if (meta != null) {
                sb.append(",\"a11y\":{\"role\":").append(meta.role)
                sb.append(",\"state\":").append(meta.state)
                sb.append(",\"delegate\":").append(a11yController.isDelegated(snap.nodeId))
                if (meta.label != null) sb.append(",\"label\":\"").append(escapeJson(meta.label!!)).append('"')
                if (meta.hint != null) sb.append(",\"hint\":\"").append(escapeJson(meta.hint!!)).append('"')
                if (meta.value != null) sb.append(",\"value\":\"").append(escapeJson(meta.value!!)).append('"')
                if (meta.identifier != null) sb.append(",\"id\":\"").append(escapeJson(meta.identifier!!)).append('"')
                sb.append('}')
            }
            sb.append('}')
        }
        sb.append("]}")
        return sb.toString()
    }

    fun emitVerificationLog(
        runtime: NsAndroidRuntime,
        activeBackends: Array<NsNodeBackend>,
        tag: String,
    ) {
        val ok = runtime.verifyRenderedTree()
        val snapshot = runtime.snapshotStateJson()
        Log.i(tag, "[NS_EXPERIMENT_ANDROID_VERIFY] SNAPSHOT $snapshot")
        val snapshots = ArrayList<NsNodeSnapshot>(runtime.getNodeCount())
        for (backend in activeBackends) {
            backend.collectNodeSnapshots(snapshots)
        }
        snapshots.sortBy { it.nodeId }
        for (snap in snapshots) {
            val r = snap.rect
            val v = snap.view
            val extra = snap.extraLogInfo ?: ""
            Log.i(
                tag,
                "[NS_EXPERIMENT_ANDROID_VERIFY] NODE id=${snap.nodeId} backend=${snap.backendName} " +
                    "op=0x${snap.widgetOpcode.toString(16).uppercase()} " +
                    "class=${v.javaClass.simpleName} rect=(${r.x},${r.y},${r.width}x${r.height}) " +
                    "bounds=(${v.left},${v.top},${v.right},${v.bottom})$extra " +
                    "text=${snap.text ?: "-"} src=${snap.src ?: "-"}",
            )
        }
        Log.i(
            tag,
            if (ok) "[NS_EXPERIMENT_ANDROID_VERIFY] PASS native_render_tree nodes=${runtime.getNodeCount()}"
            else "[NS_EXPERIMENT_ANDROID_VERIFY] FAIL native_render_tree nodes=${runtime.getNodeCount()}",
        )
    }
}
