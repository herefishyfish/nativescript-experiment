package org.nativescript.experiment.standard

import android.annotation.SuppressLint
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import org.nativescript.experiment.NodeTable
import org.nativescript.experiment.NsAndroidRuntime
import org.nativescript.experiment.NsBackendHost
import org.nativescript.experiment.NsBackendVerifyResult
import org.nativescript.experiment.NsLegacyLayoutGroup
import org.nativescript.experiment.NsNodeSnapshot
import org.nativescript.experiment.NsRect
import java.util.concurrent.ConcurrentHashMap

/**
 * Single-responsibility helper owned by [NsStandardBackend] that runs ALL universal
 * `@ns-experiment/kernel` widgets (`0xA0..0xAC`), `StyleProp` layout styles, and
 * `MASON_VIEW_STYLE_PROPS` on pure-Android native views (`NsFlexboxLayout`, `NsGridLayout`,
 * `NsVerticalScrollView`, `NsHorizontalScrollView`, `TextView`, `ImageView`, `EditText`,
 * `SwitchCompat`, `SeekBar`) with ZERO MasonKit dependency.
 *
 * Keeps `NsStandardBackend`'s `0xB0..0xBB` compat fast path completely isolated and
 * zero-overhead when no universal nodes are allocated.
 */
internal class NsStandardUniversalAdapter(
    internal val host: NsBackendHost,
    internal val backendName: String,
) {
    companion object {
        // Universal opcode range handled by this adapter
        const val UNIVERSAL_MIN = 0xA0
        const val UNIVERSAL_MAX = 0xAC

        // Input widget prop IDs (0xA4) matching packages/widgets/input/src/index.ts & NsMasonBackend
        internal const val INPUT_PROP_TEXT = 1
        internal const val INPUT_PROP_HINT = 2
        internal const val INPUT_PROP_KEYBOARD_TYPE = 3
        internal const val INPUT_PROP_SECURE = 4
        internal const val INPUT_PROP_EDITABLE = 5
        internal const val INPUT_PROP_MAX_LENGTH = 6
        internal const val INPUT_PROP_FOCUS = 7
        internal const val INPUT_PROP_FONT_SIZE = 8
        internal const val INPUT_PROP_COLOR = 9
        internal const val INPUT_PROP_HINT_COLOR = 10

        // Switch widget prop IDs (0xAB) matching NsMasonBackend
        internal const val SWITCH_PROP_CHECKED = 1
        internal const val SWITCH_PROP_ENABLED = 2
        internal const val SWITCH_PROP_COLOR = 3
        internal const val SWITCH_PROP_OFF_COLOR = 4

        // Slider widget prop IDs (0xAC) matching NsMasonBackend
        internal const val SLIDER_PROP_VALUE = 1
        internal const val SLIDER_PROP_MIN_VALUE = 2
        internal const val SLIDER_PROP_MAX_VALUE = 3
        internal const val SLIDER_PROP_STEP = 4
        internal const val SLIDER_PROP_ENABLED = 5
        internal const val SLIDER_PROP_COLOR = 6
        internal const val SLIDER_PROP_TRACK_COLOR = 7

        // Canonical StyleProp IDs matching packages/runtime/kernel/src/abi.ts
        internal const val STYLE_DISPLAY = 1
        internal const val STYLE_FLEX_DIRECTION = 2
        internal const val STYLE_FLEX_WRAP = 3
        internal const val STYLE_JUSTIFY_CONTENT = 4
        internal const val STYLE_ALIGN_ITEMS = 5
        internal const val STYLE_ALIGN_SELF = 6
        internal const val STYLE_POSITION_TYPE = 7

        internal const val STYLE_WIDTH = 10
        internal const val STYLE_HEIGHT = 11
        internal const val STYLE_MIN_WIDTH = 12
        internal const val STYLE_MIN_HEIGHT = 13
        internal const val STYLE_MAX_WIDTH = 14
        internal const val STYLE_MAX_HEIGHT = 15
        internal const val STYLE_FLEX_GROW = 16
        internal const val STYLE_FLEX_SHRINK = 17
        internal const val STYLE_FLEX_BASIS = 18
        internal const val STYLE_GAP = 19
        internal const val STYLE_ROW_GAP = 20
        internal const val STYLE_COLUMN_GAP = 21
        internal const val STYLE_ASPECT_RATIO = 22

        internal const val STYLE_MARGIN = 30
        internal const val STYLE_PADDING = 31
        internal const val STYLE_BORDER = 32
        internal const val STYLE_INSET = 33

        // StyleUnit values matching packages/runtime/kernel/src/abi.ts
        internal const val UNIT_AUTO = 0
        internal const val UNIT_POINTS = 1
        internal const val UNIT_PERCENT = 2

        // DisplayMode values matching packages/runtime/kernel/src/abi.ts
        internal const val DISPLAY_FLEX = 0
        internal const val DISPLAY_BLOCK = 1
        internal const val DISPLAY_NONE = 2
        internal const val DISPLAY_GRID = 3
        internal const val DISPLAY_INLINE_GRID = 7

        // Per-node coalesced dirty bitmask
        internal const val DIRTY_LP = 1 shl 0
        internal const val DIRTY_PADDING = 1 shl 1
        internal const val DIRTY_BG = 1 shl 2
        internal const val DIRTY_FONT = 1 shl 3

        internal const val DEFAULT_BORDER_COLOR = 0xFF000000.toInt()
        internal val resIdCache = ConcurrentHashMap<String, Int>()
    }

    internal val nodes = NodeTable<UniversalNodeRecord>(256)
    internal val dirtyNodes = ArrayList<UniversalNodeRecord>(64)

    @Volatile
    internal var inBatch: Boolean = false

    @Volatile
    internal var layoutDirty: Boolean = false

    @Volatile
    internal var rootNodeId: Int = 0

    internal var lastRootWidthSpec: Int = -1
    internal var lastRootHeightSpec: Int = -1

    internal var cachedId: Int = 0
    internal var cachedRec: UniversalNodeRecord? = null

    fun hasNodes(): Boolean = nodes.size > 0
    fun getNodeCount(): Int = nodes.size
    fun containsNode(nodeId: Int): Boolean = nodes.containsKey(nodeId)
    fun getNativeView(nodeId: Int): View? = lookup(nodeId)?.view
    fun getContainerView(nodeId: Int): ViewGroup? {
        val rec = lookup(nodeId) ?: return null
        return rec.scrollContent ?: (rec.view as? ViewGroup)
    }

    fun isLayoutDirty(): Boolean = layoutDirty
    fun markLayoutDirty() {
        layoutDirty = true
    }

    fun onRootNodeAttached(nodeId: Int) {
        rootNodeId = nodeId
        layoutDirty = true
    }

    internal fun lookup(id: Int): UniversalNodeRecord? {
        if (id == cachedId && cachedRec != null) return cachedRec
        val rec = nodes[id]
        cachedId = id
        cachedRec = rec
        return rec
    }

    internal fun markDirty(rec: UniversalNodeRecord, flag: Int, inBatch: Boolean) {
        if (inBatch || this.inBatch) {
            if (rec.dirtyFlags == 0) {
                dirtyNodes.add(rec)
            }
            rec.dirtyFlags = rec.dirtyFlags or flag
        } else {
            rec.dirtyFlags = rec.dirtyFlags or flag
            flushUniversalRecord(rec)
        }
    }

    fun onBatchBegin() {
        inBatch = true
        dirtyNodes.clear()
        cachedId = 0
        cachedRec = null
    }

    fun onBatchEnd() {
        flushAllDirty()
        inBatch = false
        cachedId = 0
        cachedRec = null
    }

    internal fun flushAllDirty() {
        val count = dirtyNodes.size
        if (count == 0) return
        for (i in 0 until count) {
            val rec = dirtyNodes[i]
            if (rec.dirtyFlags != 0) {
                flushUniversalRecord(rec)
            }
        }
        dirtyNodes.clear()
    }

    /* ============================================================================
     * View Creation / Destruction / Parenting (0xA0..0xAC)
     * ============================================================================ */

    fun createView(nodeId: Int, op: Int, @Suppress("UNUSED_PARAMETER") flags: Int, inBatch: Boolean): View? =
        createUniversalView(nodeId, op, inBatch)

    fun destroyView(nodeId: Int): Boolean = destroyUniversalView(nodeId)

    fun attachChild(parentId: Int, childId: Int, index: Int): Boolean {
        val parentRec = lookup(parentId) ?: return false
        val childRec = nodes[childId] ?: return false
        val parentGroup = parentRec.scrollContent ?: (parentRec.view as? ViewGroup) ?: return true
        val childView = childRec.view
        if (parentGroup === childView) return true

        layoutDirty = true
        attachUniversalViewToGroup(parentGroup, childView, index)
        if (childRec.hasCustomLp ||
            childRec.hasMaxSize ||
            childRec.hasGridCell ||
            childRec.hasFlexItem ||
            childRec.hasInsetOrPos ||
            parentGroup !is NsLegacyLayoutGroup
        ) {
            markDirty(childRec, DIRTY_LP, inBatch)
        }
        return true
    }

    fun detachChild(parentId: Int, childId: Int): Boolean {
        val parentRec = lookup(parentId) ?: return false
        val childRec = nodes[childId] ?: return false
        val parentGroup = parentRec.scrollContent ?: (parentRec.view as? ViewGroup) ?: return true
        layoutDirty = true
        parentGroup.removeView(childRec.view)
        return true
    }

    fun attachExternalChild(parentId: Int, childView: View, index: Int): Boolean {
        val parentRec = lookup(parentId) ?: return false
        val parentGroup = parentRec.scrollContent ?: (parentRec.view as? ViewGroup) ?: return true
        if (parentGroup === childView) return true
        layoutDirty = true
        attachUniversalViewToGroup(parentGroup, childView, index)
        return true
    }

    fun detachExternalChild(parentId: Int, childView: View): Boolean {
        val parentRec = lookup(parentId) ?: return false
        val parentGroup = parentRec.scrollContent ?: (parentRec.view as? ViewGroup) ?: return true
        layoutDirty = true
        parentGroup.removeView(childView)
        return true
    }

    fun onChildAttachedToUniversalParent(childId: Int) {
        val childRec = nodes[childId] ?: return
        if (childRec.hasCustomLp ||
            childRec.hasMaxSize ||
            childRec.hasGridCell ||
            childRec.hasFlexItem ||
            childRec.hasInsetOrPos
        ) {
            markDirty(childRec, DIRTY_LP, inBatch)
        }
    }

    /* ============================================================================
     * Accessibility & Clickability (shared lazy delegate + press feedback)
     * ============================================================================ */

    fun onAccessibilityServiceChanged(enabled: Boolean) {
        if (!enabled) return
        val delegate = host.getSharedAccessibilityDelegate()
        for (rec in nodes.values) {
            if (rec.view.accessibilityDelegate !== delegate) {
                host.attachA11yDelegateIfNeeded(rec.nodeId, rec.view)
            }
        }
    }

    fun onNodeA11yLabelChanged(nodeId: Int, label: String?): Boolean {
        val rec = nodes[nodeId] ?: return false
        rec.view.contentDescription = label
        return true
    }

    @SuppressLint("ClickableViewAccessibility")
    fun onNodeClickableChanged(nodeId: Int, clickable: Boolean): Boolean {
        val rec = nodes[nodeId] ?: return false
        applyTapEnabled(rec, clickable)
        return true
    }

    @SuppressLint("ClickableViewAccessibility")
    internal fun applyTapEnabled(rec: UniversalNodeRecord, clickable: Boolean) {
        val view = rec.view
        if (clickable) {
            view.isClickable = true
            view.isFocusable = true
            view.setOnClickListener {
                host.emitNodeEvent(rec.nodeId, "tap")
            }
            view.setOnTouchListener { v, event ->
                when (event.actionMasked) {
                    MotionEvent.ACTION_DOWN -> {
                        v.alpha = (rec.baseOpacity * 0.72f).coerceIn(0f, 1f)
                    }
                    MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                        v.alpha = rec.baseOpacity
                    }
                }
                false
            }
        } else {
            view.setOnClickListener(null)
            view.setOnTouchListener(null)
            if (rec.widgetOpcode != NsAndroidRuntime.OP_WIDGET_BUTTON) {
                view.isClickable = false
                view.isFocusable = false
            }
            view.alpha = rec.baseOpacity
        }
    }

    /* ============================================================================
     * Host Opcodes (0x60..0x66) — RGBA -> ARGB conversion for universal nodes!
     * ============================================================================ */

    fun dispatchHostOp(
        opcode: Int,
        @Suppress("UNUSED_PARAMETER") propId: Int,
        nodeId: Int,
        arg0: Int,
        @Suppress("UNUSED_PARAMETER") arg1: Int,
        inBatch: Boolean,
    ): Boolean {
        val rec = lookup(nodeId) ?: return false
        when (opcode and 0xFF) {
            NsAndroidRuntime.OP_HOST_ADOPT_VIEW -> {
                adoptUniversalHostedView(rec, arg0, inBatch)
                cachedId = 0
                cachedRec = null
            }
            NsAndroidRuntime.OP_HOST_SET_BG_COLOR -> {
                rec.bgGradientColors = null
                rec.bgColorArgb = NsAndroidRuntime.rgbaToAndroidColor(arg0)
                markDirty(rec, DIRTY_BG, inBatch)
            }
            NsAndroidRuntime.OP_HOST_SET_OPACITY -> {
                val opacity = Float.fromBits(arg0).coerceIn(0f, 1f)
                rec.baseOpacity = opacity
                rec.view.alpha = opacity
            }
            NsAndroidRuntime.OP_HOST_SET_VISIBILITY -> {
                layoutDirty = true
                rec.hostVisibility = when (arg0) {
                    1 -> View.INVISIBLE
                    2 -> View.GONE
                    else -> View.VISIBLE
                }
                rec.view.visibility = if (rec.displayMode == DISPLAY_NONE) View.GONE else rec.hostVisibility
                if (!inBatch) rec.view.requestLayout()
            }
            NsAndroidRuntime.OP_HOST_SET_CLIP -> {
                layoutDirty = true
                val clip = arg0 != 0
                val v = rec.view
                v.clipToOutline = clip
                if (v is ViewGroup) {
                    v.clipChildren = clip
                    v.clipToPadding = clip
                }
            }
        }
        return true
    }

    /* ============================================================================
     * Widget Props & String Props (0xA0..0xAC + MASON_VIEW_STYLE_PROPS 100..112)
     * ============================================================================ */

    fun dispatchWidgetProp(
        opcode: Int,
        nodeId: Int,
        propId: Int,
        arg0: Int,
        @Suppress("UNUSED_PARAMETER") arg1: Int,
        inBatch: Boolean,
    ): Boolean {
        val rec = lookup(nodeId) ?: return false
        applyUniversalWidgetProp(rec, opcode, propId, arg0, inBatch)
        return true
    }

    fun dispatchWidgetStr(
        opcode: Int,
        nodeId: Int,
        propId: Int,
        value: String,
        inBatch: Boolean,
    ): Boolean {
        val rec = lookup(nodeId) ?: return false
        applyUniversalWidgetStr(rec, opcode, nodeId, propId, value, inBatch)
        return true
    }

    /* ============================================================================
     * Layout Style Props (Canonical @ns-experiment/kernel StyleProp 1..33)
     * ============================================================================ */

    fun setStyleF32(nodeId: Int, propId: Int, value: Float, unit: Int, inBatch: Boolean): Boolean {
        val rec = lookup(nodeId) ?: return false
        applyUniversalStyleF32(rec, propId, value, unit, inBatch)
        return true
    }

    fun setStyleI32(nodeId: Int, propId: Int, value: Int, inBatch: Boolean): Boolean {
        val rec = lookup(nodeId) ?: return false
        applyUniversalStyleI32(rec, propId, value, inBatch)
        return true
    }

    fun setStyleEdgesF32(
        nodeId: Int,
        propId: Int,
        value: Float,
        edgeMask: Int,
        inBatch: Boolean,
    ): Boolean {
        val rec = lookup(nodeId) ?: return false
        applyUniversalStyleEdgesF32(rec, propId, value, edgeMask, inBatch)
        return true
    }

    fun resetStyle(nodeId: Int, inBatch: Boolean): Boolean {
        val rec = lookup(nodeId) ?: return false
        applyUniversalResetStyle(rec, inBatch)
        return true
    }

    /* ============================================================================
     * Root Layout, Measure, & Rect Queries (matching NsMasonBackend semantics)
     * ============================================================================ */

    fun computeLayout(rootId: Int, availableWidth: Float, availableHeight: Float): Boolean =
        computeUniversalLayout(rootId, availableWidth, availableHeight)

    fun getRect(nodeId: Int): NsRect? {
        val rec = nodes[nodeId] ?: return null
        val v = rec.view
        val d = host.getDensity()
        return NsRect(
            x = v.left / d,
            y = v.top / d,
            width = v.width / d,
            height = v.height / d,
        )
    }

    fun applyFrame(
        nodeId: Int,
        x: Float,
        y: Float,
        width: Float,
        height: Float,
        inBatch: Boolean,
    ): Boolean = applyUniversalFrame(nodeId, x, y, width, height, inBatch)

    /* ============================================================================
     * Diagnostics & Verification (matching NsMasonBackend contract)
     * ============================================================================ */

    fun verifyRenderedNodes(): NsBackendVerifyResult {
        var hasView = false
        var hasText = false
        var anyImage = false
        var hasImage = false
        val d = host.getDensity()
        for (rec in nodes.values) {
            val v = rec.view
            val w = v.width / d
            val h = v.height / d
            if (!w.isFinite() || !h.isFinite() || w < 0f || h < 0f) {
                return NsBackendVerifyResult(valid = false)
            }
            if (v.visibility == View.GONE || rec.displayMode == DISPLAY_NONE || (w <= 0f && h <= 0f)) {
                continue
            }
            when (rec.widgetOpcode) {
                NsAndroidRuntime.OP_WIDGET_VIEW,
                NsAndroidRuntime.OP_WIDGET_SCROLL,
                NsAndroidRuntime.OP_WIDGET_INPUT,
                NsAndroidRuntime.OP_WIDGET_SWITCH,
                NsAndroidRuntime.OP_WIDGET_SLIDER -> hasView = true
                NsAndroidRuntime.OP_WIDGET_BUTTON -> {
                    hasView = true
                    if (!rec.lastText.isNullOrEmpty()) hasText = true
                }
                NsAndroidRuntime.OP_WIDGET_TEXT -> hasText = hasText || !rec.lastText.isNullOrEmpty()
                NsAndroidRuntime.OP_WIDGET_IMAGE -> {
                    anyImage = true
                    hasImage = hasImage || !rec.lastImageSrc.isNullOrEmpty()
                }
            }
        }
        return NsBackendVerifyResult(
            valid = true,
            hasView = hasView,
            hasText = hasText,
            anyImage = anyImage,
            hasImage = hasImage,
        )
    }

    fun collectNodeSnapshots(out: MutableList<NsNodeSnapshot>) {
        val d = host.getDensity()
        for (rec in nodes.values) {
            val v = rec.view
            val contentH = rec.scrollContent?.height ?: 0
            val extraJson = if (rec.widgetOpcode == NsAndroidRuntime.OP_WIDGET_SCROLL) {
                "\"scroll\":{\"scrollY\":${v.scrollY},\"contentHeight\":$contentH," +
                    "\"enableScrollY\":${!rec.scrollHorizontal}," +
                    "\"overflowX\":\"${rec.overflowX}\"," +
                    "\"overflowY\":\"${rec.overflowY}\"}"
            } else {
                null
            }
            val extraLog = if (rec.widgetOpcode == NsAndroidRuntime.OP_WIDGET_SCROLL) {
                " scroll=(y=${v.scrollY},contentH=$contentH,enY=${!rec.scrollHorizontal},ovY=${rec.overflowY})"
            } else {
                null
            }
            out.add(
                NsNodeSnapshot(
                    nodeId = rec.nodeId,
                    backendName = backendName,
                    widgetOpcode = rec.widgetOpcode,
                    view = v,
                    rect = NsRect(v.left / d, v.top / d, v.width / d, v.height / d),
                    text = rec.lastText,
                    src = rec.lastImageSrc,
                    extraJson = extraJson,
                    extraLogInfo = extraLog,
                ),
            )
        }
    }
}
