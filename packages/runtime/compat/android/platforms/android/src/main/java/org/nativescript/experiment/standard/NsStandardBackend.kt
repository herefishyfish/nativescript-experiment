package org.nativescript.experiment.standard

import android.annotation.SuppressLint
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ScrollView
import org.nativescript.experiment.NodeTable
import org.nativescript.experiment.NsAndroidRuntime
import org.nativescript.experiment.NsBackendHost
import org.nativescript.experiment.NsBackendIds
import org.nativescript.experiment.NsBackendVerifyResult
import org.nativescript.experiment.NsDirectRectBackend
import org.nativescript.experiment.NsHostOpBackend
import org.nativescript.experiment.NsLayoutBackend
import org.nativescript.experiment.NsLayoutOpBackend
import org.nativescript.experiment.NsLegacyLayoutGroup
import org.nativescript.experiment.NsNodeSnapshot
import org.nativescript.experiment.NsRect
import org.nativescript.experiment.NsRootLayoutBackend
import org.nativescript.experiment.NsWidgetOpBackend
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.roundToInt

/**
 * Pure-Android legacy view & layout backend (`BACKEND_LEGACY = 1`) packaged inside
 * `@ns-experiment/compat` with ZERO MasonKit dependency.
 *
 * Drives all NativeScript legacy containers (`NsContentView`, `NsStackLayout`, `NsGridLayout`,
 * `NsFlexboxLayout`, `NsDockLayout`, `NsWrapLayout`, `NsAbsoluteLayout`, `NsVerticalScrollView`,
 * `NsHorizontalScrollView`) and native widgets (`TextView`, `Button`, `ImageView`, plus adopted
 * custom plugin `View`s via `HOST_ADOPT_VIEW 0x66`) through the 1-JNI-call SAB `executeBatch`
 * pipeline.
 *
 * Coalesces per-node `LayoutParams`, `setPadding`, background/border `Drawable`, typeface, and
 * text-transform updates at `onBatchEnd()` so setting 10+ props on a node creates at most ONE
 * `LayoutParams` / `Drawable` and triggers at most ONE `requestLayout()`.
 */
class NsStandardBackend :
    NsLayoutBackend,
    NsHostOpBackend,
    NsWidgetOpBackend,
    NsLayoutOpBackend,
    NsDirectRectBackend,
    NsRootLayoutBackend {

    companion object {
        // Standard widget opcodes (0xB0..0xC2)
        const val OP_CONTENT_VIEW = 0xB0
        const val OP_STACK_LAYOUT = 0xB1
        const val OP_GRID_LAYOUT = 0xB2
        const val OP_FLEXBOX_LAYOUT = 0xB3
        const val OP_DOCK_LAYOUT = 0xB4
        const val OP_WRAP_LAYOUT = 0xB5
        const val OP_ABSOLUTE_LAYOUT = 0xB6
        const val OP_SCROLL_VIEW = 0xB7
        const val OP_LABEL = 0xB8
        const val OP_BUTTON = 0xB9
        const val OP_IMAGE = 0xBA
        const val OP_VIEW_HOST = 0xBB
        const val OP_TEXT_FIELD = 0xBC
        const val OP_TEXT_VIEW = 0xBD
        const val OP_SWITCH = 0xBE
        const val OP_SLIDER = 0xBF
        const val OP_PROGRESS = 0xC0
        const val OP_ACTIVITY_INDICATOR = 0xC1
        const val OP_SEARCH_BAR = 0xC2

        // Canonical TRBL EdgeMask bits matching abi.ts, NsMasonKitBackend, and NsStandardUniversalAdapter
        const val EDGE_TOP = 1
        const val EDGE_RIGHT = 2
        const val EDGE_BOTTOM = 4
        const val EDGE_LEFT = 8

        // Layout F32 unit values (0=dip, 1=percent(0..1), 2=auto, 3=px)
        internal const val UNIT_DIP = 0
        internal const val UNIT_PERCENT = 1
        internal const val UNIT_AUTO = 2
        internal const val UNIT_PX = 3

        // Layout F32 prop IDs
        internal const val PROP_WIDTH = 1
        internal const val PROP_HEIGHT = 2
        internal const val PROP_MIN_WIDTH = 3
        internal const val PROP_MIN_HEIGHT = 4
        internal const val PROP_MARGIN_LEFT = 5
        internal const val PROP_MARGIN_TOP = 6
        internal const val PROP_MARGIN_RIGHT = 7
        internal const val PROP_MARGIN_BOTTOM = 8
        internal const val PROP_PADDING_LEFT = 9
        internal const val PROP_PADDING_TOP = 10
        internal const val PROP_PADDING_RIGHT = 11
        internal const val PROP_PADDING_BOTTOM = 12
        internal const val PROP_FLEX_GROW = 13
        internal const val PROP_FLEX_SHRINK = 14
        internal const val PROP_FLEX_BASIS = 15
        internal const val PROP_ABS_LEFT = 16
        internal const val PROP_ABS_TOP = 17
        internal const val PROP_WRAP_ITEM_WIDTH = 18
        internal const val PROP_WRAP_ITEM_HEIGHT = 19
        internal const val PROP_BORDER_WIDTH = 20
        internal const val PROP_BORDER_RADIUS = 21
        internal const val PROP_ROTATE = 22
        internal const val PROP_SCALE_X = 23
        internal const val PROP_SCALE_Y = 24
        internal const val PROP_TRANSLATE_X = 25
        internal const val PROP_TRANSLATE_Y = 26
        internal const val PROP_ELEVATION = 27
        internal const val PROP_MAX_WIDTH = 28
        internal const val PROP_MAX_HEIGHT = 29

        // Layout Edges F32 prop IDs (edgeMask canonical TRBL: bit0=T/TL, bit1=R/TR, bit2=B/BR, bit3=L/BL, 0x0F=all)
        internal const val EDGES_MARGIN = 5
        internal const val EDGES_PADDING = 9
        internal const val EDGES_BORDER_WIDTH = 20
        internal const val EDGES_BORDER_RADIUS = 21

        // Layout I32 prop IDs
        internal const val PROP_HORIZONTAL_ALIGNMENT = 30
        internal const val PROP_VERTICAL_ALIGNMENT = 31
        internal const val PROP_ORIENTATION = 32
        internal const val PROP_GRID_ROW = 33
        internal const val PROP_GRID_COL = 34
        internal const val PROP_GRID_ROW_SPAN = 35
        internal const val PROP_GRID_COL_SPAN = 36
        internal const val PROP_DOCK = 37
        internal const val PROP_STRETCH_LAST_CHILD = 38
        internal const val PROP_FLEX_DIRECTION = 39
        internal const val PROP_FLEX_WRAP = 40
        internal const val PROP_JUSTIFY_CONTENT = 41
        internal const val PROP_ALIGN_ITEMS = 42
        internal const val PROP_ALIGN_CONTENT = 43
        internal const val PROP_ALIGN_SELF = 44
        internal const val PROP_FLEX_ORDER = 45
        internal const val PROP_FLEX_WRAP_BEFORE = 46
        internal const val PROP_BORDER_COLOR = 47
        internal const val PROP_IS_ENABLED = 48
        internal const val PROP_CLIP_TO_OUTLINE = 49
        internal const val PROP_GRID_ROW_COL_PACKED = 50
        internal const val PROP_BORDER_COLOR_LEFT = 51
        internal const val PROP_BORDER_COLOR_TOP = 52
        internal const val PROP_BORDER_COLOR_RIGHT = 53
        internal const val PROP_BORDER_COLOR_BOTTOM = 54

        // Widget prop IDs (0xB0..0xC2)
        internal const val WPROP_TEXT = 1
        internal const val WPROP_TEXT_COLOR = 2
        internal const val WPROP_FONT_SIZE = 3
        internal const val WPROP_FONT_WEIGHT = 4
        internal const val WPROP_FONT_STYLE = 5
        internal const val WPROP_TEXT_ALIGNMENT = 6
        internal const val WPROP_TEXT_WRAP = 7
        internal const val WPROP_MAX_LINES = 8
        internal const val WPROP_GRID_ROWS_SPEC = 9
        internal const val WPROP_GRID_COLS_SPEC = 10
        internal const val WPROP_FONT_FAMILY = 11
        internal const val WPROP_TAP_ENABLED = 12
        internal const val WPROP_LETTER_SPACING = 14
        internal const val WPROP_LINE_HEIGHT = 15
        internal const val WPROP_TEXT_DECORATION = 16
        internal const val WPROP_TEXT_TRANSFORM = 17
        internal const val WPROP_SCROLL_ORIENTATION = 18
        internal const val WPROP_IMAGE_SRC = 19
        internal const val WPROP_IMAGE_STRETCH = 20
        internal const val WPROP_IMAGE_TINT_COLOR = 21
        internal const val WPROP_SCROLL_BAR_VISIBLE = 22
        internal const val WPROP_INCLUDE_FONT_PADDING = 23
        internal const val WPROP_LINE_SPACING_EXTRA = 24
        internal const val WPROP_ELLIPSIZE = 25
        internal const val WPROP_FORMATTED_TEXT = 26
        internal const val WPROP_HINT = 28
        internal const val WPROP_HINT_COLOR = 29
        internal const val WPROP_SECURE = 30
        internal const val WPROP_KEYBOARD_TYPE = 31
        internal const val WPROP_EDITABLE = 32
        internal const val WPROP_MAX_LENGTH = 33
        internal const val WPROP_RETURN_KEY_TYPE = 34
        internal const val WPROP_CHECKED = 35
        internal const val WPROP_OFF_BACKGROUND_COLOR = 36
        internal const val WPROP_SLIDER_VALUE = 37
        internal const val WPROP_SLIDER_MIN = 38
        internal const val WPROP_SLIDER_MAX = 39
        internal const val WPROP_BUSY = 40
        internal const val WPROP_SCROLL_LISTENER_ENABLED = 41
        internal const val WPROP_SCROLL_TO = 42
        internal const val WPROP_TEXT_FIELD_BG_COLOR = 43
        internal const val WPROP_FORMATTED_SPANS_JSON = 44
        internal const val WPROP_COLOR_TINT = 45

        // Shared `res://` -> Android resource ID cache across all Image nodes
        internal val resIdCache = ConcurrentHashMap<String, Int>()

        // Per-node coalesced dirty bitmask
        internal const val DIRTY_LP = 1 shl 0
        internal const val DIRTY_PADDING = 1 shl 1
        internal const val DIRTY_BG = 1 shl 2
        internal const val DIRTY_FONT = 1 shl 3
        internal const val DIRTY_TEXT = 1 shl 4
        internal const val DIRTY_IMAGE = 1 shl 5

        internal const val DEFAULT_BORDER_COLOR = 0xFF000000.toInt()
    }

    override val backendId: Int = NsBackendIds.BACKEND_STANDARD
    override val backendName: String = "standard"
    override val defaultPriority: Int = 100

    internal lateinit var host: NsBackendHost
    internal lateinit var universal: NsStandardUniversalAdapter
    internal val nodes = NodeTable<StandardNodeRecord>(1024)
    internal val dirtyNodes = ArrayList<StandardNodeRecord>(64)

    @Volatile
    internal var inBatch: Boolean = false

    @Volatile
    internal var layoutDirty: Boolean = false

    internal var cachedId: Int = 0
    internal var cachedRec: StandardNodeRecord? = null

    override fun initialize(host: NsBackendHost) {
        this.host = host
        this.universal = NsStandardUniversalAdapter(host, backendName)
    }

    internal fun lookup(id: Int): StandardNodeRecord? {
        if (id == cachedId && cachedRec != null) return cachedRec
        val rec = nodes[id]
        cachedId = id
        cachedRec = rec
        return rec
    }

    internal fun markDirty(rec: StandardNodeRecord, flag: Int, inBatch: Boolean) {
        if (inBatch || this.inBatch) {
            if (rec.dirtyFlags == 0) {
                dirtyNodes.add(rec)
            }
            rec.dirtyFlags = rec.dirtyFlags or flag
        } else {
            rec.dirtyFlags = rec.dirtyFlags or flag
            flushStandardRecord(rec)
        }
    }

    override fun onBatchBegin() {
        inBatch = true
        dirtyNodes.clear()
        cachedId = 0
        cachedRec = null
        universal.onBatchBegin()
    }

    override fun onBatchEnd(isUiRoot: Boolean, rootNodeId: Int) {
        val count = dirtyNodes.size
        for (i in 0 until count) {
            val rec = dirtyNodes[i]
            if (rec.dirtyFlags != 0) {
                flushStandardRecord(rec)
            }
        }
        dirtyNodes.clear()
        if (universal.hasNodes()) {
            universal.onBatchEnd()
        }
        inBatch = false
        cachedId = 0
        cachedRec = null
    }

    override fun isLayoutDirty(): Boolean =
        layoutDirty || (universal.hasNodes() && universal.isLayoutDirty())

    override fun markLayoutDirty() {
        layoutDirty = true
        if (universal.hasNodes()) {
            universal.markLayoutDirty()
        }
    }

    override fun onRootNodeAttached(rootNodeId: Int) {
        if (universal.hasNodes() && universal.containsNode(rootNodeId)) {
            universal.onRootNodeAttached(rootNodeId)
        }
    }

    override fun getNodeCount(): Int = nodes.size + universal.getNodeCount()

    override fun getNativeView(nodeId: Int): View? =
        nodes[nodeId]?.view ?: if (universal.hasNodes()) universal.getNativeView(nodeId) else null

    /* ============================================================================
     * View Creation / Destruction / Tree Parenting
     * ============================================================================ */

    override fun createView(nodeId: Int, widgetOpcode: Int, flags: Int, inBatch: Boolean): View? {
        if (nodeId == 0) return null
        val op = widgetOpcode and 0xFF
        if (op in NsStandardUniversalAdapter.UNIVERSAL_MIN..NsStandardUniversalAdapter.UNIVERSAL_MAX) {
            return universal.createView(nodeId, op, flags, inBatch)
        }
        nodes[nodeId]?.let { return it.view }
        return createStandardView(nodeId, op, flags)
    }

    override fun destroyView(nodeId: Int) {
        destroyStandardView(nodeId)
    }

    override fun attachChild(parentId: Int, childId: Int, index: Int) {
        val parentRec = lookup(parentId)
        val childRec = nodes[childId]
        if (parentRec != null && childRec != null) {
            val parentGroup = parentRec.view as? ViewGroup ?: return
            val childView = childRec.view
            if (parentGroup === childView) return

            attachStandardViewToGroup(parentGroup, childView, index)

            // Ensure child LayoutParams (and ScrollView cross-axis MATCH_PARENT) sync onto new parent.
            if (childRec.hasCustomLp ||
                childRec.hasGridCell ||
                childRec.hasDock ||
                childRec.hasAbsPos ||
                childRec.hasFlexItem ||
                parentGroup !is NsLegacyLayoutGroup
            ) {
                markDirty(childRec, DIRTY_LP, inBatch)
            }
            return
        }
        if (!universal.hasNodes()) return
        if (parentRec == null && childRec == null) {
            universal.attachChild(parentId, childId, index)
            return
        }
        // Mixed universal <-> compat parenting inside NsStandardBackend
        val parentGroup = (parentRec?.view as? ViewGroup) ?: universal.getContainerView(parentId) ?: return
        val childView = childRec?.view ?: universal.getNativeView(childId) ?: return
        if (parentGroup === childView) return
        attachStandardViewToGroup(parentGroup, childView, index)
        if (childRec != null) {
            markDirty(childRec, DIRTY_LP, inBatch)
        } else {
            universal.onChildAttachedToUniversalParent(childId)
        }
    }

    override fun detachChild(parentId: Int, childId: Int) {
        val parentRec = lookup(parentId)
        val childRec = nodes[childId]
        if (parentRec != null && childRec != null) {
            val parentGroup = parentRec.view as? ViewGroup ?: return
            parentGroup.removeView(childRec.view)
            return
        }
        if (!universal.hasNodes()) return
        if (parentRec == null && childRec == null) {
            universal.detachChild(parentId, childId)
            return
        }
        val parentGroup = (parentRec?.view as? ViewGroup) ?: universal.getContainerView(parentId) ?: return
        val childView = childRec?.view ?: universal.getNativeView(childId) ?: return
        parentGroup.removeView(childView)
    }

    override fun attachExternalChild(parentId: Int, childView: View, index: Int) {
        val parentRec = lookup(parentId)
        if (parentRec == null) {
            if (universal.hasNodes()) {
                universal.attachExternalChild(parentId, childView, index)
            }
            return
        }
        val parentGroup = parentRec.view as? ViewGroup ?: return
        if (parentGroup === childView) return
        attachStandardViewToGroup(parentGroup, childView, index)
        if (parentGroup is ScrollView || parentGroup is HorizontalScrollView) {
            val isHoriz = parentGroup is HorizontalScrollView
            val existing = childView.layoutParams
            val w = existing?.width
                ?: if (isHoriz) ViewGroup.LayoutParams.WRAP_CONTENT else ViewGroup.LayoutParams.MATCH_PARENT
            val h = existing?.height
                ?: if (isHoriz) ViewGroup.LayoutParams.MATCH_PARENT else ViewGroup.LayoutParams.WRAP_CONTENT
            childView.layoutParams = FrameLayout.LayoutParams(w, h)
        }
    }

    override fun detachExternalChild(parentId: Int, childView: View) {
        val parentRec = lookup(parentId)
        if (parentRec == null) {
            if (universal.hasNodes()) {
                universal.detachExternalChild(parentId, childView)
            }
            return
        }
        val parentGroup = parentRec.view as? ViewGroup ?: return
        parentGroup.removeView(childView)
    }

    override fun onNodeAttachedToExternalParent(nodeId: Int) {
        val rec = nodes[nodeId]
        if (rec != null) {
            syncStandardLayoutParamsToParent(rec, rec.view)
            return
        }
        if (universal.hasNodes()) {
            universal.onChildAttachedToUniversalParent(nodeId)
        }
    }

    override fun onAccessibilityServiceChanged(enabled: Boolean) {
        if (!enabled) return
        val delegate = host.getSharedAccessibilityDelegate()
        for (rec in nodes.values) {
            if (rec.view.accessibilityDelegate !== delegate) {
                host.attachA11yDelegateIfNeeded(rec.nodeId, rec.view)
            }
        }
        if (universal.hasNodes()) {
            universal.onAccessibilityServiceChanged(true)
        }
    }

    override fun onNodeA11yLabelChanged(nodeId: Int, label: String?) {
        if (universal.hasNodes()) {
            universal.onNodeA11yLabelChanged(nodeId, label)
        }
    }

    @SuppressLint("ClickableViewAccessibility")
    override fun onNodeClickableChanged(nodeId: Int, clickable: Boolean) {
        val rec = nodes[nodeId]
        if (rec == null) {
            if (universal.hasNodes()) {
                universal.onNodeClickableChanged(nodeId, clickable)
            }
            return
        }
        applyStandardTapEnabled(rec, clickable)
    }

    /* ============================================================================
     * NsHostOpBackend (0x60..0x66)
     * ============================================================================ */

    override fun dispatchHostOp(
        opcode: Int,
        propId: Int,
        nodeId: Int,
        arg0: Int,
        arg1: Int,
        inBatch: Boolean,
    ) {
        val rec = lookup(nodeId)
        val op = opcode and 0xFF
        if (rec == null) {
            if (universal.hasNodes() && universal.dispatchHostOp(op, propId, nodeId, arg0, arg1, inBatch)) {
                return
            }
            if (op == NsAndroidRuntime.OP_HOST_ADOPT_VIEW) {
                adoptStandardHostedView(null, arg0, inBatch)
            }
            return
        }
        if (op == NsAndroidRuntime.OP_HOST_ADOPT_VIEW) {
            adoptStandardHostedView(rec, arg0, inBatch)
            return
        }
        when (op) {
            NsAndroidRuntime.OP_HOST_SET_BG_COLOR -> {
                rec.bgColorArgb = arg0
                markDirty(rec, DIRTY_BG, inBatch)
            }
            NsAndroidRuntime.OP_HOST_SET_OPACITY -> {
                rec.view.alpha = Float.fromBits(arg0).coerceIn(0f, 1f)
            }
            NsAndroidRuntime.OP_HOST_SET_VISIBILITY -> {
                rec.view.visibility = when (arg0) {
                    1 -> View.INVISIBLE
                    2 -> View.GONE
                    else -> View.VISIBLE
                }
            }
            NsAndroidRuntime.OP_HOST_SET_CLIP -> {
                val clip = arg0 != 0
                val v = rec.view
                if (v is ViewGroup) {
                    v.clipChildren = clip
                    v.clipToPadding = clip
                }
            }
        }
    }

    /* ============================================================================
     * NsLayoutOpBackend (F32, Edges F32, I32, Reset, Compute, GetRect)
     * ============================================================================ */

    override fun setStyleF32(nodeId: Int, propId: Int, value: Float, unit: Int, inBatch: Boolean) {
        val rec = lookup(nodeId)
        if (rec == null) {
            if (universal.hasNodes()) {
                universal.setStyleF32(nodeId, propId, value, unit, inBatch)
            }
            return
        }
        applyStandardStyleF32(rec, propId, value, unit, inBatch)
    }

    override fun setStyleEdgesF32(
        nodeId: Int,
        propId: Int,
        value: Float,
        edgeMask: Int,
        inBatch: Boolean,
    ) {
        val rec = lookup(nodeId)
        if (rec == null) {
            if (universal.hasNodes()) {
                universal.setStyleEdgesF32(nodeId, propId, value, edgeMask, inBatch)
            }
            return
        }
        applyStandardStyleEdgesF32(rec, propId, value, edgeMask, inBatch)
    }

    override fun setStyleI32(nodeId: Int, propId: Int, value: Int, inBatch: Boolean) {
        val rec = lookup(nodeId)
        if (rec == null) {
            if (universal.hasNodes()) {
                universal.setStyleI32(nodeId, propId, value, inBatch)
            }
            return
        }
        applyStandardStyleI32(rec, propId, value, inBatch)
    }

    override fun resetStyle(nodeId: Int, inBatch: Boolean) {
        val rec = lookup(nodeId)
        if (rec == null) {
            if (universal.hasNodes()) {
                universal.resetStyle(nodeId, inBatch)
            }
            return
        }
        applyStandardResetStyle(rec, inBatch)
    }

    override fun computeLayout(rootId: Int, availableWidth: Float, availableHeight: Float) {
        val rec = lookup(rootId)
        if (rec == null) {
            if (universal.hasNodes()) {
                universal.computeLayout(rootId, availableWidth, availableHeight)
            }
            return
        }
        // Flush any pending coalesced props before measuring
        if (dirtyNodes.isNotEmpty()) {
            val count = dirtyNodes.size
            for (i in 0 until count) {
                val r = dirtyNodes[i]
                if (r.dirtyFlags != 0) flushStandardRecord(r)
            }
            dirtyNodes.clear()
        }
        val view = rec.view
        val d = host.getDensity()
        val wSpec = if (availableWidth.isFinite() && availableWidth > 0f) {
            View.MeasureSpec.makeMeasureSpec((availableWidth * d).roundToInt(), View.MeasureSpec.EXACTLY)
        } else {
            val pw = (view.parent as? ViewGroup)?.width ?: 0
            if (pw > 0) View.MeasureSpec.makeMeasureSpec(pw, View.MeasureSpec.EXACTLY)
            else View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
        }
        val hSpec = if (availableHeight.isFinite() && availableHeight > 0f) {
            View.MeasureSpec.makeMeasureSpec((availableHeight * d).roundToInt(), View.MeasureSpec.EXACTLY)
        } else {
            val ph = (view.parent as? ViewGroup)?.height ?: 0
            if (ph > 0) View.MeasureSpec.makeMeasureSpec(ph, View.MeasureSpec.EXACTLY)
            else View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
        }
        view.measure(wSpec, hSpec)
        val left = view.left
        val top = view.top
        view.layout(left, top, left + view.measuredWidth, top + view.measuredHeight)
        layoutDirty = false
    }

    override fun getRect(nodeId: Int): NsRect? {
        val rec = nodes[nodeId]
        if (rec == null) {
            return if (universal.hasNodes()) universal.getRect(nodeId) else null
        }
        val v = rec.view
        val d = host.getDensity()
        return NsRect(
            x = v.left / d,
            y = v.top / d,
            width = v.width / d,
            height = v.height / d,
        )
    }

    override fun writeRectDp(nodeId: Int, outRect: FloatArray): Boolean {
        val v = getNativeView(nodeId) ?: return false
        val d = host.getDensity()
        outRect[0] = v.left / d
        outRect[1] = v.top / d
        outRect[2] = v.width / d
        outRect[3] = v.height / d
        return true
    }

    override fun applyFrame(
        nodeId: Int,
        x: Float,
        y: Float,
        width: Float,
        height: Float,
        inBatch: Boolean,
    ) {
        if (nodes[nodeId] == null && universal.hasNodes()) {
            universal.applyFrame(nodeId, x, y, width, height, inBatch)
        }
    }

    /* ============================================================================
     * NsWidgetOpBackend (0xB0..0xC2 props & strings)
     * ============================================================================ */

    override fun dispatchWidgetProp(
        opcode: Int,
        nodeId: Int,
        propId: Int,
        arg0: Int,
        arg1: Int,
        inBatch: Boolean,
    ) {
        val rec = lookup(nodeId)
        if (rec == null) {
            if (universal.hasNodes()) {
                universal.dispatchWidgetProp(opcode, nodeId, propId, arg0, arg1, inBatch)
            }
            return
        }
        applyStandardWidgetProp(rec, propId, arg0, arg1, inBatch)
    }

    override fun dispatchWidgetStr(
        opcode: Int,
        nodeId: Int,
        propId: Int,
        value: String,
        inBatch: Boolean,
    ) {
        val rec = lookup(nodeId)
        if (rec == null) {
            if (universal.hasNodes()) {
                universal.dispatchWidgetStr(opcode, nodeId, propId, value, inBatch)
            }
            return
        }
        applyStandardWidgetStr(rec, propId, value, inBatch)
    }

    /* ============================================================================
     * Diagnostics & Verification
     * ============================================================================ */

    override fun verifyRenderedNodes(): NsBackendVerifyResult {
        val hasUniv = universal.hasNodes()
        if (nodes.size == 0 && hasUniv) {
            return universal.verifyRenderedNodes()
        }
        var hasView = false
        var hasText = false
        var anyImage = false
        var hasImage = false
        val d = host.getDensity()
        for (rec in nodes.values) {
            val v = rec.view
            val w = v.width / d
            val h = v.height / d
            if (w < 0f || h < 0f) return NsBackendVerifyResult(valid = false)
            if (v.visibility == View.GONE || (w <= 0f && h <= 0f)) continue
            when (rec.widgetOpcode) {
                OP_LABEL -> hasText = hasText || !rec.rawText.isNullOrEmpty()
                OP_BUTTON -> {
                    hasView = true
                    if (!rec.rawText.isNullOrEmpty()) hasText = true
                }
                OP_IMAGE -> {
                    anyImage = true
                    hasImage = hasImage || !rec.lastImageSrc.isNullOrEmpty()
                }
                else -> hasView = true
            }
        }
        if (hasUniv) {
            val u = universal.verifyRenderedNodes()
            if (!u.valid) return NsBackendVerifyResult(valid = false)
            hasView = hasView || u.hasView
            hasText = hasText || u.hasText
            anyImage = anyImage || u.anyImage
            hasImage = hasImage || u.hasImage
        }
        return NsBackendVerifyResult(
            valid = true,
            hasView = hasView,
            hasText = hasText,
            anyImage = anyImage,
            hasImage = hasImage,
        )
    }

    override fun collectNodeSnapshots(out: MutableList<NsNodeSnapshot>) {
        val d = host.getDensity()
        for (rec in nodes.values) {
            val v = rec.view
            out.add(
                NsNodeSnapshot(
                    nodeId = rec.nodeId,
                    backendName = backendName,
                    widgetOpcode = rec.widgetOpcode,
                    view = v,
                    rect = NsRect(v.left / d, v.top / d, v.width / d, v.height / d),
                    text = rec.rawText,
                    src = rec.lastImageSrc,
                ),
            )
        }
        if (universal.hasNodes()) {
            universal.collectNodeSnapshots(out)
        }
    }
}
