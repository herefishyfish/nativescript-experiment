package org.nativescript.experiment

import android.app.Activity
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.Choreographer
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.fragment.app.FragmentActivity
import java.lang.ref.WeakReference
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * Manages Activity/root container attachment, density & viewport tracking, AndroidX predictive
 * back-press dispatch, Fragment subtree root layout, and Choreographer frame probes.
 */
internal class NsRuntimeHostLifecycle(
    private val runtime: NsAndroidRuntime,
    private val appContext: Context,
    private val mainHandler: Handler,
) {
    @Volatile
    var rootContainer: FrameLayout? = null
        private set

    @Volatile
    var hostActivityRef: WeakReference<Activity>? = null
        private set

    @Volatile
    var legacyRootView: View? = null
        private set

    fun clearLegacyRootView() {
        legacyRootView = null
    }

    @Volatile
    private var backPressListener: Runnable? = null

    @Volatile
    private var activityBackCallback: OnBackPressedCallback? = null

    @Volatile
    private var viewportListener: NsViewportListener? = null

    @Volatile
    var rawViewportWidthDp: Float = 0f
        private set

    @Volatile
    var rawViewportHeightDp: Float = 0f
        private set

    @Volatile
    private var cachedDensity: Float = 0f

    @Volatile
    var lastFrameTraversalNs: Long = 0L
        private set

    fun getContext(): Context = rootContainer?.context ?: appContext
    fun getHostActivity(): Activity? = hostActivityRef?.get()
    fun getFragmentActivity(): FragmentActivity? = hostActivityRef?.get() as? FragmentActivity
    fun getHostContext(): Context = hostActivityRef?.get() ?: rootContainer?.context ?: appContext

    fun getFragmentBackStackCount(): Int {
        val fa = hostActivityRef?.get() as? FragmentActivity ?: return 0
        return try {
            fa.supportFragmentManager.backStackEntryCount
        } catch (_: Throwable) {
            0
        }
    }

    fun refreshCachedDensity(context: Context): Float {
        val d = context.resources.displayMetrics.density.coerceAtLeast(1f)
        cachedDensity = d
        return d
    }

    fun getDensity(): Float {
        val d = cachedDensity
        if (d > 0f) return d
        return refreshCachedDensity(rootContainer?.context ?: appContext)
    }

    fun getViewportWidthDp(): Float {
        val w = rawViewportWidthDp
        if (w > 0f) return w
        val dm = (rootContainer?.context ?: appContext).resources.displayMetrics
        return dm.widthPixels / dm.density.coerceAtLeast(1f)
    }

    fun getViewportHeightDp(): Float {
        val h = rawViewportHeightDp
        if (h > 0f) return h
        val dm = (rootContainer?.context ?: appContext).resources.displayMetrics
        return dm.heightPixels / dm.density.coerceAtLeast(1f)
    }

    fun attachRootContainer(activity: Activity): FrameLayout {
        hostActivityRef = WeakReference(activity)
        refreshCachedDensity(activity)
        runtime.a11yController.ensureServiceObserver(activity)
        for (backend in runtime.registry.activeBackends) {
            backend.onActivityAttached(activity)
        }
        val container = NsRootContainer(activity).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
            clipChildren = false
            clipToPadding = false
        }
        runtime.runOnUiThreadSync {
            activity.setContentView(container)
        }
        attachRootContainer(container)
        return container
    }

    fun attachRootContainer(container: FrameLayout) {
        rootContainer = container
        refreshCachedDensity(container.context)
        if (runtime.rootNodeId != 0) {
            attachRootNodeToContainer(runtime.rootNodeId)
        } else {
            legacyRootView?.let { attachViewToRootContainer(it) }
        }
    }

    fun setLegacyRootView(view: View?) {
        runtime.rootNodeId = 0
        legacyRootView = view
        if (view == null) {
            val container = rootContainer ?: return
            runtime.runOnUiThreadSync { container.removeAllViews() }
            return
        }
        attachViewToRootContainer(view)
    }

    fun setRootNodeId(nodeId: Int) {
        legacyRootView = null
        runtime.rootNodeId = nodeId
        val bid = runtime.nodeBackend[nodeId]
        if (bid != 0) {
            runtime.registry.rootBackends[bid]?.markLayoutDirty()
            runtime.registry.rootBackends[bid]?.onRootNodeAttached(nodeId)
        }
        attachRootNodeToContainer(nodeId)
    }

    fun attachRootNodeToContainer(nodeId: Int) {
        val view = runtime.getNativeView(nodeId) ?: return
        attachViewToRootContainer(view)
    }

    private fun attachViewToRootContainer(view: View) {
        val container = rootContainer ?: return
        runtime.runOnUiThreadSync {
            val existingParent = view.parent
            if (existingParent is ViewGroup && existingParent !== container) {
                existingParent.removeView(view)
            }
            if (view.parent !== container) {
                container.removeAllViews()
                view.layoutParams = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT,
                )
                container.addView(view)
            }
            view.requestLayout()
            view.invalidate()
        }
    }

    fun detachNativeViewFromParent(nodeId: Int): View? {
        if (nodeId == 0) return null
        var detached: View? = null
        runtime.runOnUiThreadSync {
            val view = runtime.getNativeView(nodeId) ?: return@runOnUiThreadSync
            val parent = view.parent
            if (parent is ViewGroup) {
                parent.removeView(view)
                (view.parent as? ViewGroup)?.removeView(view)
                (view.parent as? ViewGroup)?.removeViewInLayout(view)
            }
            detached = view
        }
        return detached
    }

    fun layoutSubtreeRoot(nodeId: Int, widthDp: Float, heightDp: Float) {
        if (nodeId == 0) return
        runtime.subtreeRootNodes.add(nodeId)
        val wDp = if (widthDp.isFinite() && widthDp > 0f) widthDp else getViewportWidthDp()
        val hDp = if (heightDp.isFinite() && heightDp > 0f) heightDp else getViewportHeightDp()
        if (!wDp.isFinite() || !hDp.isFinite() || wDp <= 0f || hDp <= 0f) return
        runtime.runOnUiThreadSync {
            val delegate = runtime.customLayoutDelegate
            val bid = runtime.nodeBackend[nodeId]
            val view = runtime.getNativeView(nodeId)
            if (delegate != null) {
                delegate.computeLayout(nodeId, wDp, hDp)
            } else if (bid != 0) {
                runtime.registry.rootBackends[bid]?.markLayoutDirty()
                val layoutBackend = runtime.registry.layoutBackends[bid]
                if (layoutBackend != null) {
                    layoutBackend.computeLayout(nodeId, wDp, hDp)
                } else if (view != null) {
                    val d = getDensity()
                    val wPx = (wDp * d).roundToInt().coerceAtLeast(0)
                    val hPx = (hDp * d).roundToInt().coerceAtLeast(0)
                    view.measure(
                        View.MeasureSpec.makeMeasureSpec(wPx, View.MeasureSpec.EXACTLY),
                        View.MeasureSpec.makeMeasureSpec(hPx, View.MeasureSpec.EXACTLY),
                    )
                    view.layout(
                        view.left,
                        view.top,
                        view.left + view.measuredWidth,
                        view.top + view.measuredHeight,
                    )
                }
            }
            view?.invalidate()
        }
    }

    fun setViewportListener(listener: NsViewportListener?) {
        viewportListener = listener
        val w = rawViewportWidthDp
        val h = rawViewportHeightDp
        if (listener != null && w > 0f && h > 0f) {
            mainHandler.post {
                if (viewportListener === listener) {
                    listener.onViewportChanged(w, h)
                }
            }
        }
    }

    fun updateViewportSizeDp(widthDp: Float, heightDp: Float) {
        if (widthDp <= 0f || heightDp <= 0f) return
        if (abs(rawViewportWidthDp - widthDp) < 0.5f && abs(rawViewportHeightDp - heightDp) < 0.5f) return
        rawViewportWidthDp = widthDp
        rawViewportHeightDp = heightDp
        val d = getDensity()
        for (backend in runtime.registry.activeBackends) {
            backend.onViewportChanged(widthDp, heightDp, d)
        }
        Log.i(NsAndroidRuntime.VERIFY_TAG, "[VIEWPORT] updated=${widthDp}x${heightDp}dp density=$d")
        viewportListener?.onViewportChanged(widthDp, heightDp)
    }

    fun attachBackPressedDispatcher(activity: Activity): Boolean {
        val componentActivity = activity as? ComponentActivity ?: return false
        val dispatcher = componentActivity.onBackPressedDispatcher
        val callback = object : OnBackPressedCallback(backPressListener != null) {
            override fun handleOnBackPressed() {
                if (!dispatchBackPressed()) {
                    isEnabled = false
                    try {
                        dispatcher.onBackPressed()
                    } finally {
                        isEnabled = backPressListener != null
                    }
                }
            }
        }
        activityBackCallback = callback
        runtime.runOnUiThreadSync { dispatcher.addCallback(componentActivity, callback) }
        return true
    }

    fun registerBackPressedHandler(activity: Activity, handler: NsBackPressedHandler): Boolean {
        val componentActivity = activity as? ComponentActivity ?: return false
        val dispatcher = componentActivity.onBackPressedDispatcher
        val callback = object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val handled = try {
                    handler.onBackPressed()
                } catch (_: Throwable) {
                    false
                }
                if (!handled) {
                    isEnabled = false
                    try {
                        dispatcher.onBackPressed()
                    } finally {
                        isEnabled = true
                    }
                }
            }
        }
        runtime.runOnUiThreadSync { dispatcher.addCallback(componentActivity, callback) }
        return true
    }

    fun setBackPressListener(listener: Runnable?) {
        backPressListener = listener
        val cb = activityBackCallback ?: return
        val shouldEnable = listener != null
        if (Looper.myLooper() === Looper.getMainLooper()) {
            cb.isEnabled = shouldEnable
        } else {
            mainHandler.post {
                if (activityBackCallback === cb) cb.isEnabled = backPressListener != null
            }
        }
    }

    fun dispatchBackPressed(): Boolean {
        val listener = backPressListener ?: return false
        listener.run()
        return true
    }

    fun isHostLaidOut(): Boolean {
        val container = rootContainer ?: return false
        return container.isLaidOut && container.width > 0 && container.height > 0
    }

    fun settleHostLayout() {
        runtime.runOnUiThreadSync {
            val container = rootContainer ?: return@runOnUiThreadSync
            if (container.width <= 0 || container.height <= 0) return@runOnUiThreadSync
            container.measure(
                View.MeasureSpec.makeMeasureSpec(container.width, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(container.height, View.MeasureSpec.EXACTLY),
            )
            container.layout(container.left, container.top, container.right, container.bottom)
        }
    }

    fun afterNextFrame(done: Runnable) {
        mainHandler.post {
            Choreographer.getInstance().postFrameCallback { mainHandler.post(done) }
        }
    }

    fun probeNextFrame(done: Runnable) {
        Choreographer.getInstance().postFrameCallback {
            val tA = System.nanoTime()
            mainHandler.post {
                lastFrameTraversalNs = System.nanoTime() - tA
                done.run()
            }
        }
    }

    fun reportFullyDrawn() {
        hostActivityRef?.get()?.let { activity -> mainHandler.post { activity.reportFullyDrawn() } }
    }
}
