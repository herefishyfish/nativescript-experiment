package org.nativescript.experiment.mason

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Path
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.widget.ScrollView
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Real native Android `ViewGroup` driven directly by headless Rust + Taffy `ns-mason-core`.
 *
 * - When acting as a root (or hybrid subtree root inside a non-Mason parent such as
 *   `NsStandardBackend`), `onMeasure` / `onLayout` invokes `nativeComputeAndCollect(...)` ONCE
 *   per Android traversal and directly calls `child.measure(EXACTLY)` + `child.layout(l,t,r,b)`
 *   on real native Android views.
 * - When nested inside an ancestor `NsMasonRootLayout` or `NsMasonScrollView`, the ancestor pass
 *   already computed and laid out this view and its descendants, so `onMeasure`/`onLayout` are O(1).
 * - Supports Mason v2.1 CSS `clip-path` (`inset round`, `circle`, `ellipse`, `polygon`),
 *   `z-index` child paint ordering (`getChildDrawingOrder`), `pointer-events: none`, and
 *   optional affine skew transform fallback cleanly on Canvas.
 */
class NsMasonRootLayout(
    context: Context,
    internal val backend: NsMasonBackend,
    internal val nodeId: Int,
) : ViewGroup(context) {

    private var ctorInitialized: Boolean = false
    private var clipPathSpec: NsCssVisualData.ClipPathSpec? = null
    private var clipPathDensity: Float = 1f
    private var clipPath: Path? = null
    private var clipPathW: Int = -1
    private var clipPathH: Int = -1
    private var clipPathDirty: Boolean = false

    private var orderedChildIndices: IntArray? = null
    private var skewMatrix: Matrix? = null

    internal var pointerEventsNone: Boolean = false

    init {
        ctorInitialized = true
        // Default clipChildren = true (Android ViewGroup standard) so HWUI RenderThread can
        // quick-reject off-screen RenderNodes in tall ScrollViews. Containers whose children
        // paint outer box-shadow or negative overflow automatically disable clipChildren.
        clipToPadding = false
    }

    internal fun disableClipChildrenForOverflow() {
        if (clipChildren) {
            clipChildren = false
        }
    }

    /**
     * Attaches [child] during layout without triggering per-child `requestLayout()` +
     * `invalidate()` cascades up to `ViewRootImpl`.
     */
    internal fun fastAddChild(child: View, index: Int = -1) {
        val lp = child.layoutParams ?: LayoutParams(
            LayoutParams.WRAP_CONTENT,
            LayoutParams.WRAP_CONTENT,
        )
        val clamped = if (index < 0 || index > childCount) -1 else index
        addViewInLayout(child, clamped, lp, true)
    }

    internal fun setClipPath(spec: NsCssVisualData.ClipPathSpec?, density: Float) {
        if (spec == null || spec.kind == NsMasonV2Native.CLIP_NONE) {
            if (clipPathSpec != null) {
                clipPathSpec = null
                clipPathDirty = false
                invalidate()
            }
            return
        }
        val target = clipPathSpec ?: NsCssVisualData.ClipPathSpec().also { clipPathSpec = it }
        target.copyFrom(spec)
        clipPathDensity = density.coerceAtLeast(1f)
        clipPathDirty = true
        setWillNotDraw(false)
        invalidate()
    }

    internal fun setSkewMatrix(matrix: Matrix?) {
        skewMatrix = matrix
        if (matrix != null) {
            setWillNotDraw(false)
        }
        invalidate()
    }

    internal fun updatePaintOrder(orderedNodeIds: IntArray?, count: Int) {
        val n = childCount
        if (orderedNodeIds == null || count <= 1 || n <= 1) {
            if (orderedChildIndices != null) {
                orderedChildIndices = null
                isChildrenDrawingOrderEnabled = false
                invalidate()
            }
            return
        }

        // Compute rank per Android child index based on Rust z-index paint order
        val ranks = IntArray(n)
        for (i in 0 until n) {
            val ch = getChildAt(i)
            val cid = when (ch) {
                is NsMasonRootLayout -> ch.nodeId
                is NsMasonScrollView -> ch.nodeId
                else -> if (ch.id != View.NO_ID) ch.id else backend.findNodeIdForView(nodeId, ch)
            }
            var found = count + i
            for (k in 0 until count) {
                if (orderedNodeIds[k] == cid) {
                    found = k
                    break
                }
            }
            ranks[i] = found
        }

        val indices = IntArray(n) { it }
        // Stable insertion sort (n is small; zero allocations)
        var nonIdentity = false
        for (i in 1 until n) {
            val idx = indices[i]
            val r = ranks[idx]
            var j = i - 1
            while (j >= 0 && ranks[indices[j]] > r) {
                indices[j + 1] = indices[j]
                j--
                nonIdentity = true
            }
            indices[j + 1] = idx
        }

        if (!nonIdentity) {
            if (orderedChildIndices != null) {
                orderedChildIndices = null
                isChildrenDrawingOrderEnabled = false
                invalidate()
            }
            return
        }
        orderedChildIndices = indices
        isChildrenDrawingOrderEnabled = true
        invalidate()
    }

    override fun getChildDrawingOrder(childCount: Int, drawingPosition: Int): Int {
        val order = orderedChildIndices ?: return drawingPosition
        if (order.size != childCount || drawingPosition !in 0 until childCount) {
            return drawingPosition
        }
        val mapped = order[drawingPosition]
        return if (mapped in 0 until childCount) mapped else drawingPosition
    }

    private fun ensureClipPath(): Path? {
        val spec = clipPathSpec ?: return null
        if (spec.kind == NsMasonV2Native.CLIP_NONE || width <= 0 || height <= 0) return null
        val path = clipPath ?: Path().also { clipPath = it }
        if (clipPathDirty || clipPathW != width || clipPathH != height) {
            clipPathW = width
            clipPathH = height
            clipPathDirty = false
            if (!NsClipPathHelper.buildClipPath(spec, width.toFloat(), height.toFloat(), clipPathDensity, path)) {
                return null
            }
        }
        return if (!path.isEmpty) path else null
    }

    override fun draw(canvas: Canvas) {
        val hasClip = clipPathSpec != null && clipPathSpec!!.kind != NsMasonV2Native.CLIP_NONE && width > 0 && height > 0
        val skew = skewMatrix
        if (!hasClip && skew == null) {
            super.draw(canvas)
            return
        }
        val save = canvas.save()
        if (skew != null) {
            canvas.concat(skew)
        }
        if (hasClip) {
            ensureClipPath()?.let { canvas.clipPath(it) }
        }
        super.draw(canvas)
        canvas.restoreToCount(save)
    }

    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (pointerEventsNone) return false
        return super.onTouchEvent(event)
    }

    internal fun isSubtreeRoot(): Boolean {
        val p = parent
        return p !is NsMasonRootLayout && p !is NsMasonScrollView
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        if (!isSubtreeRoot()) {
            setMeasuredDimension(
                MeasureSpec.getSize(widthMeasureSpec),
                MeasureSpec.getSize(heightMeasureSpec),
            )
            return
        }
        val packed = backend.computeAndApplyRootLayout(nodeId, widthMeasureSpec, heightMeasureSpec)
        val wPx = (packed ushr 32).toInt()
        val hPx = (packed and 0xFFFFFFFFL).toInt()
        setMeasuredDimension(
            resolveSize(wPx.coerceAtLeast(0), widthMeasureSpec),
            resolveSize(hPx.coerceAtLeast(0), heightMeasureSpec),
        )
    }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        if (!isSubtreeRoot()) return
        backend.ensureRootLaidOut(nodeId, (r - l).coerceAtLeast(0), (b - t).coerceAtLeast(0))
    }

    override fun requestLayout() {
        if (ctorInitialized && !backend.isApplyingLayout) {
            backend.markLayoutDirty()
        }
        super.requestLayout()
    }
}

/**
 * Real native Android `ScrollView` wrapping a single inner `NsMasonRootLayout` content host.
 *
 * Rust computes exact child positions inside [contentHost]; after each dirty-rect pass,
 * [updateContentBoundsPx] sizes [contentHost] to the computed scrollable extent so Android's
 * native `ScrollView` handles touch scrolling, fling, overscroll, and edge glow natively.
 */
class NsMasonScrollView(
    context: Context,
    internal val backend: NsMasonBackend,
    internal val nodeId: Int,
) : ScrollView(context) {

    val contentHost: NsMasonRootLayout = NsMasonRootLayout(context, backend, nodeId)

    var scrollContentWidthPx: Int = 0
        private set
    var scrollContentHeightPx: Int = 0
        private set
    var enableScrollX: Boolean = false
    var enableScrollY: Boolean = true
    var overflowX: String = "hidden"
    var overflowY: String = "scroll"

    init {
        isFillViewport = false
        clipToPadding = true
        clipChildren = true
        addView(
            contentHost,
            LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT),
        )
    }

    fun updateContentBoundsPx(contentWidthPx: Int, contentHeightPx: Int) {
        scrollContentWidthPx = contentWidthPx.coerceAtLeast(0)
        scrollContentHeightPx = contentHeightPx.coerceAtLeast(0)
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val w = MeasureSpec.getSize(widthMeasureSpec).coerceAtLeast(0)
        val h = MeasureSpec.getSize(heightMeasureSpec).coerceAtLeast(0)
        setMeasuredDimension(w, h)
        val innerW = max(w - paddingLeft - paddingRight, scrollContentWidthPx).coerceAtLeast(0)
        val innerH = max(h - paddingTop - paddingBottom, scrollContentHeightPx).coerceAtLeast(0)
        contentHost.measure(
            MeasureSpec.makeMeasureSpec(innerW, MeasureSpec.EXACTLY),
            MeasureSpec.makeMeasureSpec(innerH, MeasureSpec.EXACTLY),
        )
    }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        val w = (r - l - paddingLeft - paddingRight).coerceAtLeast(0)
        val h = (b - t - paddingTop - paddingBottom).coerceAtLeast(0)
        val innerW = max(w, scrollContentWidthPx)
        val innerH = max(h, scrollContentHeightPx)
        val pL = paddingLeft
        val pT = paddingTop
        if (contentHost.measuredWidth != innerW || contentHost.measuredHeight != innerH) {
            contentHost.measure(
                MeasureSpec.makeMeasureSpec(innerW, MeasureSpec.EXACTLY),
                MeasureSpec.makeMeasureSpec(innerH, MeasureSpec.EXACTLY),
            )
        }
        if (contentHost.left != pL || contentHost.top != pT ||
            contentHost.right != pL + innerW || contentHost.bottom != pT + innerH
        ) {
            contentHost.layout(pL, pT, pL + innerW, pT + innerH)
        }
    }

    fun syncContentSizeNow(viewportW: Float, viewportH: Float, density: Float) {
        val vpW = (viewportW * density).roundToInt().coerceAtLeast(0)
        val vpH = (viewportH * density).roundToInt().coerceAtLeast(0)
        val innerW = max(vpW - paddingLeft - paddingRight, scrollContentWidthPx).coerceAtLeast(0)
        val innerH = max(vpH - paddingTop - paddingBottom, scrollContentHeightPx).coerceAtLeast(0)
        val pL = paddingLeft
        val pT = paddingTop
        if (contentHost.measuredWidth != innerW || contentHost.measuredHeight != innerH) {
            contentHost.measure(
                MeasureSpec.makeMeasureSpec(innerW, MeasureSpec.EXACTLY),
                MeasureSpec.makeMeasureSpec(innerH, MeasureSpec.EXACTLY),
            )
        }
        if (contentHost.left != pL || contentHost.top != pT ||
            contentHost.right != pL + innerW || contentHost.bottom != pT + innerH
        ) {
            contentHost.layout(pL, pT, pL + innerW, pT + innerH)
        }
    }
}
