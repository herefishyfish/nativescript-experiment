package org.nativescript.experiment

import android.content.Context
import android.util.Log
import android.widget.FrameLayout
import java.util.Locale

/**
 * Java/JS-callable listener invoked when a `@ns-experiment` node receives a UI event
 * (`"tap"`, `"textChange"`, `"returnPress"`, `"checkedChange"`, `"valueChange"`).
 */
interface NsUiEventListener {
    fun onNodeEvent(nodeId: Int, eventName: String)
    fun onNodeValueEvent(nodeId: Int, eventName: String, value: String) {}
}

/**
 * Java/JS-callable callback delivering a native Android `AlertDialog` result back to JS.
 */
interface NsDialogCallback {
    fun onResult(payload: String)
}

/**
 * Java/JS-callable handler invoked by AndroidX `OnBackPressedDispatcher` (Android 13–16
 * predictive back gestures and system back button). Return `true` when handled in JS
 * (e.g. `Frame.topmost().goBack()`), or `false` to fall through to default Activity finish.
 */
interface NsBackPressedHandler {
    fun onBackPressed(): Boolean
}

/**
 * Java/JS-callable listener invoked when the usable safe-area viewport size (in dp) changes.
 */
interface NsViewportListener {
    fun onViewportChanged(widthDp: Float, heightDp: Float)
}

/**
 * Swappable Kotlin layout engine interface matching `ns_layout_vtable_t`.
 * Kept for backwards compatibility alongside the pluggable [NsLayoutBackend] architecture.
 */
interface NsLayoutDelegate {
    fun createNode(nodeId: Int, widgetOpcode: Int)
    fun destroyNode(nodeId: Int)
    fun addChild(parentId: Int, childId: Int)
    fun insertChild(parentId: Int, childId: Int, index: Int)
    fun removeChild(parentId: Int, childId: Int)
    fun setStyleF32(nodeId: Int, propId: Int, value: Float, unit: Int)
    fun setStyleI32(nodeId: Int, propId: Int, value: Int)
    fun setStyleEdgesF32(nodeId: Int, propId: Int, value: Float, edgeMask: Int)
    fun resetStyle(nodeId: Int)
    fun setStyleStr(nodeId: Int, propId: Int, value: String) {}
    fun applyCssBlock(nodeId: Int, cssBlock: String) {}
    fun computeLayout(rootId: Int, availableWidth: Float, availableHeight: Float)
    fun getRect(nodeId: Int): NsRect?
}

/**
 * Optional zero-allocation rect reader capability (Interface Segregation).
 * Backends implementing this write `(x, y, width, height)` in dp directly into [outRect]
 * so `NsAndroidRuntime.layoutGetRect()` allocates zero `NsRect` objects on the hot path.
 */
interface NsDirectRectBackend {
    fun writeRectDp(nodeId: Int, outRect: FloatArray): Boolean
}

/**
 * Root host container. With `adb shell setprop log.tag.NS_BENCH_PHASE DEBUG` it logs what each
 * Android traversal spends measuring and laying out the view tree after a flush.
 */
internal class NsRootContainer(context: Context) : FrameLayout(context) {
    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        if (!Log.isLoggable(NsAndroidRuntime.PHASE_TAG, Log.DEBUG)) {
            super.onMeasure(widthMeasureSpec, heightMeasureSpec)
            return
        }
        val start = System.nanoTime()
        super.onMeasure(widthMeasureSpec, heightMeasureSpec)
        Log.d(
            NsAndroidRuntime.PHASE_TAG,
            "traversal measure=${String.format(Locale.US, "%.2f", (System.nanoTime() - start) / 1e6)}",
        )
    }

    override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
        if (!Log.isLoggable(NsAndroidRuntime.PHASE_TAG, Log.DEBUG)) {
            super.onLayout(changed, left, top, right, bottom)
            return
        }
        val start = System.nanoTime()
        super.onLayout(changed, left, top, right, bottom)
        Log.d(
            NsAndroidRuntime.PHASE_TAG,
            "traversal layout=${String.format(Locale.US, "%.2f", (System.nanoTime() - start) / 1e6)}",
        )
    }
}
