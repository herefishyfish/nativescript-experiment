package org.nativescript.experiment.navigation

import android.content.Context
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.annotation.Keep
import androidx.fragment.app.Fragment
import org.json.JSONObject
import org.nativescript.experiment.NsAndroidRuntime

/**
 * Full-bleed container view for [NsPageFragment] exposing `@Keep` [xFraction] and
 * [yFraction] properties so Android `res/animator/ns_frag_*.xml` `<objectAnimator>`
 * transitions work across any screen size AND support live AndroidX Fragment 1.8+
 * Predictive Back scrubbing on Android 14-16.
 */
internal class NsFragmentRootView(context: Context) : FrameLayout(context) {
    private var pendingXFraction: Float = 0f
    private var pendingYFraction: Float = 0f
    internal var onMeasuredSize: ((widthPx: Int, heightPx: Int) -> Unit)? = null

    private fun refWidth(): Int {
        if (width > 0) return width
        val parentWidth = (parent as? View)?.width ?: 0
        if (parentWidth > 0) return parentWidth
        return resources.displayMetrics.widthPixels
    }

    private fun refHeight(): Int {
        if (height > 0) return height
        val parentHeight = (parent as? View)?.height ?: 0
        if (parentHeight > 0) return parentHeight
        return resources.displayMetrics.heightPixels
    }

    @get:Keep
    @set:Keep
    @Suppress("unused")
    var xFraction: Float
        get() {
            val w = refWidth()
            return if (w > 0) translationX / w else pendingXFraction
        }
        set(value) {
            pendingXFraction = value
            val w = refWidth()
            translationX = if (w > 0) value * w else 0f
        }

    @get:Keep
    @set:Keep
    @Suppress("unused")
    var yFraction: Float
        get() {
            val h = refHeight()
            return if (h > 0) translationY / h else pendingYFraction
        }
        set(value) {
            pendingYFraction = value
            val h = refHeight()
            translationY = if (h > 0) value * h else 0f
        }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        if (w > 0 && pendingXFraction != 0f) {
            translationX = pendingXFraction * w
        }
        if (h > 0 && pendingYFraction != 0f) {
            translationY = pendingYFraction * h
        }
        if (w > 0 && h > 0) {
            onMeasuredSize?.invoke(w, h)
        }
    }
}

/**
 * Real AndroidX [Fragment] hosting a kernel-managed `NodeId`'s native Android [View],
 * just like classic `@nativescript/core`'s Android `FragmentImplementation`.
 *
 * Preserves underlying scroll and view state across back-stack transitions by detaching
 * the hosted [View] cleanly in [onDestroyView] without destroying the kernel node, and
 * emits `"fragmentDestroyed"` in [onDestroy] once the Fragment is permanently popped.
 */
class NsPageFragment : Fragment() {
    companion object {
        private const val ARG_ENTRY_KEY = "ns_entry_key"
        private const val ARG_NODE_ID = "ns_node_id"
        private const val ARG_HOST_NODE_ID = "ns_host_node_id"

        fun newInstance(entryKey: String, nodeId: Int, hostNodeId: Int): NsPageFragment {
            return NsPageFragment().apply {
                arguments = Bundle(3).apply {
                    putString(ARG_ENTRY_KEY, entryKey)
                    putInt(ARG_NODE_ID, nodeId)
                    putInt(ARG_HOST_NODE_ID, hostNodeId)
                }
            }
        }
    }

    val entryKey: String
        get() = arguments?.getString(ARG_ENTRY_KEY) ?: ""

    val pageNodeId: Int
        get() = arguments?.getInt(ARG_NODE_ID, 0) ?: 0

    private val hostNodeId: Int
        get() = arguments?.getInt(ARG_HOST_NODE_ID, 0) ?: 0

    private var rootView: NsFragmentRootView? = null
    private var lastLayoutWidthPx: Int = 0
    private var lastLayoutHeightPx: Int = 0

    override fun onCreateView(
        inflater: LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?,
    ): View {
        val ctx = requireContext()
        val root = NsFragmentRootView(ctx).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
            // Intercept touch events on the active page so underlying views cannot receive stray taps.
            isClickable = true
            isFocusable = true
        }
        rootView = root
        lastLayoutWidthPx = 0
        lastLayoutHeightPx = 0

        val nodeId = pageNodeId
        val runtime = NsAndroidRuntime.getInstanceOrNull()
        if (nodeId > 0 && runtime != null) {
            val pageView = runtime.detachNativeViewFromParent(nodeId)
            if (pageView != null) {
                forceDetachFromParent(pageView)
                if (pageView.parent == null) {
                    root.addView(
                        pageView,
                        FrameLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT,
                        ),
                    )
                }
                runtime.registerSubtreeRoot(nodeId)

                val applyLayout = { widthPx: Int, heightPx: Int ->
                    if (widthPx > 0 && heightPx > 0 &&
                        (widthPx != lastLayoutWidthPx || heightPx != lastLayoutHeightPx)
                    ) {
                        lastLayoutWidthPx = widthPx
                        lastLayoutHeightPx = heightPx
                        val density = ctx.resources.displayMetrics.density.coerceAtLeast(1f)
                        runtime.layoutSubtreeRoot(nodeId, widthPx / density, heightPx / density)
                        pageView.requestLayout()
                    }
                }

                root.onMeasuredSize = applyLayout
                if (container != null && container.width > 0 && container.height > 0) {
                    applyLayout(container.width, container.height)
                }
            }
        }

        return root
    }

    /**
     * Synchronously guarantees [view] has no Android [ViewGroup] parent before `addView()`.
     * MasonKit's `View.removeView` defers detachment via `NodeUtils.queueRemoval` on the first
     * call (while clearing `child.node.parent`), so a second `removeView` / `removeViewInLayout`
     * falls through synchronously into `ViewGroup.removeView`.
     */
    private fun forceDetachFromParent(view: View) {
        var attempts = 0
        while (view.parent is ViewGroup && attempts < 3) {
            val parent = view.parent as ViewGroup
            parent.removeView(view)
            if (view.parent === parent) {
                parent.removeView(view)
            }
            if (view.parent === parent) {
                parent.removeViewInLayout(view)
            }
            attempts += 1
        }
    }

    override fun onResume() {
        super.onResume()
        val hostId = hostNodeId
        if (hostId > 0) {
            val runtime = NsAndroidRuntime.getInstanceOrNull()
            val payload = JSONObject().apply {
                put("key", entryKey)
                put("nodeId", pageNodeId)
                put("backStackCount", parentFragmentManager.backStackEntryCount)
            }
            runtime?.emitNodeValueEvent(hostId, "fragmentActive", payload.toString())
        }
    }

    override fun onDestroyView() {
        rootView?.onMeasuredSize = null
        // Detach the hosted page View without destroying the kernel node so back-stacked
        // fragments preserve scroll offsets & native view state and can re-attach on popEnter.
        rootView?.removeAllViews()
        rootView = null
        lastLayoutWidthPx = 0
        lastLayoutHeightPx = 0
        super.onDestroyView()
    }

    override fun onDestroy() {
        val nodeId = pageNodeId
        val hostId = hostNodeId
        val runtime = NsAndroidRuntime.getInstanceOrNull()
        if (nodeId > 0) {
            runtime?.unregisterSubtreeRoot(nodeId)
        }
        if (hostId > 0) {
            val payload = JSONObject().apply {
                put("key", entryKey)
                put("nodeId", nodeId)
            }
            runtime?.emitNodeValueEvent(hostId, "fragmentDestroyed", payload.toString())
        }
        super.onDestroy()
    }
}
