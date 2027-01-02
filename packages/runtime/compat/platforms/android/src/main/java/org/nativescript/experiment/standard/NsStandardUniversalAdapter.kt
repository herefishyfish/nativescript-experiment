package org.nativescript.experiment.standard

import android.annotation.SuppressLint
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.PorterDuff
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.LayerDrawable
import android.os.Build
import android.text.Editable
import android.text.InputFilter
import android.text.InputType
import android.text.Spanned
import android.text.TextUtils
import android.text.TextWatcher
import android.text.method.PasswordTransformationMethod
import android.util.Base64
import android.util.Log
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.ScrollView
import android.widget.SeekBar
import android.widget.TextView
import androidx.appcompat.content.res.AppCompatResources
import androidx.appcompat.widget.SwitchCompat
import org.nativescript.experiment.NodeTable
import org.nativescript.experiment.NsAndroidRuntime
import org.nativescript.experiment.NsBackendHost
import org.nativescript.experiment.NsBackendVerifyResult
import org.nativescript.experiment.NsFlexboxLayout
import org.nativescript.experiment.NsFormattedTextHelper
import org.nativescript.experiment.NsGridLayout
import org.nativescript.experiment.NsHorizontalScrollView
import org.nativescript.experiment.NsHttpBytesCallback
import org.nativescript.experiment.NsHttpHelper
import org.nativescript.experiment.NsLegacyLayoutGroup
import org.nativescript.experiment.NsLegacyLayoutParams
import org.nativescript.experiment.NsNodeSnapshot
import org.nativescript.experiment.NsRect
import org.nativescript.experiment.NsVerticalScrollView
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToInt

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
    private val host: NsBackendHost,
    private val backendName: String,
) {
    companion object {
        // Universal opcode range handled by this adapter
        const val UNIVERSAL_MIN = 0xA0
        const val UNIVERSAL_MAX = 0xAC

        // Input widget prop IDs (0xA4) matching packages/widgets/input/src/index.ts & NsMasonBackend
        private const val INPUT_PROP_TEXT = 1
        private const val INPUT_PROP_HINT = 2
        private const val INPUT_PROP_KEYBOARD_TYPE = 3
        private const val INPUT_PROP_SECURE = 4
        private const val INPUT_PROP_EDITABLE = 5
        private const val INPUT_PROP_MAX_LENGTH = 6
        private const val INPUT_PROP_FOCUS = 7
        private const val INPUT_PROP_FONT_SIZE = 8
        private const val INPUT_PROP_COLOR = 9
        private const val INPUT_PROP_HINT_COLOR = 10

        // Switch widget prop IDs (0xAB) matching NsMasonBackend
        private const val SWITCH_PROP_CHECKED = 1
        private const val SWITCH_PROP_ENABLED = 2
        private const val SWITCH_PROP_COLOR = 3
        private const val SWITCH_PROP_OFF_COLOR = 4

        // Slider widget prop IDs (0xAC) matching NsMasonBackend
        private const val SLIDER_PROP_VALUE = 1
        private const val SLIDER_PROP_MIN_VALUE = 2
        private const val SLIDER_PROP_MAX_VALUE = 3
        private const val SLIDER_PROP_STEP = 4
        private const val SLIDER_PROP_ENABLED = 5
        private const val SLIDER_PROP_COLOR = 6
        private const val SLIDER_PROP_TRACK_COLOR = 7

        // Canonical StyleProp IDs matching packages/runtime/kernel/src/abi.ts
        private const val STYLE_DISPLAY = 1
        private const val STYLE_FLEX_DIRECTION = 2
        private const val STYLE_FLEX_WRAP = 3
        private const val STYLE_JUSTIFY_CONTENT = 4
        private const val STYLE_ALIGN_ITEMS = 5
        private const val STYLE_ALIGN_SELF = 6
        private const val STYLE_POSITION_TYPE = 7

        private const val STYLE_WIDTH = 10
        private const val STYLE_HEIGHT = 11
        private const val STYLE_MIN_WIDTH = 12
        private const val STYLE_MIN_HEIGHT = 13
        private const val STYLE_MAX_WIDTH = 14
        private const val STYLE_MAX_HEIGHT = 15
        private const val STYLE_FLEX_GROW = 16
        private const val STYLE_FLEX_SHRINK = 17
        private const val STYLE_FLEX_BASIS = 18
        private const val STYLE_GAP = 19
        private const val STYLE_ROW_GAP = 20
        private const val STYLE_COLUMN_GAP = 21
        private const val STYLE_ASPECT_RATIO = 22

        private const val STYLE_MARGIN = 30
        private const val STYLE_PADDING = 31
        private const val STYLE_BORDER = 32
        private const val STYLE_INSET = 33

        // StyleUnit values matching packages/runtime/kernel/src/abi.ts
        private const val UNIT_AUTO = 0
        private const val UNIT_POINTS = 1
        private const val UNIT_PERCENT = 2

        // DisplayMode values matching packages/runtime/kernel/src/abi.ts
        private const val DISPLAY_FLEX = 0
        private const val DISPLAY_BLOCK = 1
        private const val DISPLAY_NONE = 2
        private const val DISPLAY_GRID = 3
        private const val DISPLAY_INLINE_GRID = 7

        // Per-node coalesced dirty bitmask
        private const val DIRTY_LP = 1 shl 0
        private const val DIRTY_PADDING = 1 shl 1
        private const val DIRTY_BG = 1 shl 2
        private const val DIRTY_FONT = 1 shl 3

        private const val DEFAULT_BORDER_COLOR = 0xFF000000.toInt()
        private val resIdCache = ConcurrentHashMap<String, Int>()
    }

    private class UniversalNodeRecord(
        val nodeId: Int,
        val widgetOpcode: Int,
        var view: View,
    ) {
        var dirtyFlags: Int = 0
        var hasCustomLp: Boolean = false
        var hasMaxSize: Boolean = false
        var hasGridCell: Boolean = false
        var hasFlexItem: Boolean = false
        var hasInsetOrPos: Boolean = false

        // Scroll internal content container (for 0xA3 OP_WIDGET_SCROLL)
        var scrollContent: NsFlexboxLayout? = null
        var scrollHorizontal: Boolean = false
        var overflowX: String = "visible"
        var overflowY: String = "visible"

        // Display & visibility state
        var displayMode: Int = DISPLAY_FLEX
        var hostVisibility: Int = View.VISIBLE
        var baseOpacity: Float = 1f

        // LayoutParams fields (px / fractional percentages 0..1)
        var widthPx: Int = ViewGroup.LayoutParams.WRAP_CONTENT
        var heightPx: Int = ViewGroup.LayoutParams.WRAP_CONTENT
        var widthPercent: Float = -1f
        var heightPercent: Float = -1f
        var minWidthPx: Int = 0
        var minHeightPx: Int = 0
        var maxWidthPx: Int = -1
        var maxHeightPx: Int = -1
        var maxWidthPercent: Float = -1f
        var maxHeightPercent: Float = -1f
        var marginLeftPx: Int = 0
        var marginTopPx: Int = 0
        var marginRightPx: Int = 0
        var marginBottomPx: Int = 0
        var aspectRatio: Float = -1f

        // Padding (px)
        var padLeftPx: Int = 0
        var padTopPx: Int = 0
        var padRightPx: Int = 0
        var padBottomPx: Int = 0

        // Flex container state (kept across View <-> Grid container swaps)
        var flexDirection: Int = NsLegacyLayoutParams.FLEX_DIRECTION_COLUMN
        var flexWrap: Int = NsLegacyLayoutParams.FLEX_WRAP_NOWRAP
        var justifyContent: Int = NsLegacyLayoutParams.JUSTIFY_FLEX_START
        var alignItems: Int = NsLegacyLayoutParams.ALIGN_ITEMS_STRETCH
        var rowGapPx: Int = 0
        var columnGapPx: Int = 0

        // Flex item state
        var flexGrow: Float = 0f
        var flexShrink: Float = 1f
        var flexBasisPx: Int = -1
        var flexBasisPercent: Float = -1f
        var flexAlignSelf: Int = NsLegacyLayoutParams.ALIGN_SELF_AUTO

        // CSS absolute positioning & inset
        var positionAbsolute: Boolean = false
        var insetLeftPx: Int = Int.MIN_VALUE
        var insetTopPx: Int = Int.MIN_VALUE
        var insetRightPx: Int = Int.MIN_VALUE
        var insetBottomPx: Int = Int.MIN_VALUE

        // CSS Grid container & item state
        var gridTemplateCols: String? = null
        var gridTemplateRows: String? = null
        var gridAutoFlowCol: Boolean = false
        var gridAutoRows: String? = null
        var gridAutoCols: String? = null
        var explicitGridRow: Int = -1
        var explicitGridCol: Int = -1
        var gridRowSpan: Int = 1
        var gridColSpan: Int = 1

        // Background & Border state (Android ARGB ColorInts!)
        var bgColorArgb: Int = 0
        var bgGradientColors: IntArray? = null
        var bgGradientOrientation: GradientDrawable.Orientation = GradientDrawable.Orientation.TOP_BOTTOM
        var hasBgApplied: Boolean = false
        var borderLeftPx: Int = 0
        var borderTopPx: Int = 0
        var borderRightPx: Int = 0
        var borderBottomPx: Int = 0
        var borderColorArgb: Int = DEFAULT_BORDER_COLOR
        var radiusTLPx: Float = 0f
        var radiusTRPx: Float = 0f
        var radiusBRPx: Float = 0f
        var radiusBLPx: Float = 0f
        var bgDrawable: GradientDrawable? = null
        var hasLayerBorder: Boolean = false
        var borderLayerDrawable: LayerDrawable? = null
        var borderOuterDrawable: GradientDrawable? = null
        var borderInnerDrawable: GradientDrawable? = null
        var borderHasGradient: Boolean = false

        // Text / Font / Image / Form Control state
        var lastText: String? = null
        var lastImageSrc: String? = null
        var fontWeight: Int = 400
        var suppressEvents: Boolean = false
        var inputKeyboardType: Int = 0
        var inputSecure: Boolean = false
        var switchOnColor: Int = 0xFF00B894.toInt()
        var switchOffColor: Int = 0xFF475569.toInt()
        var sliderMin: Float = 0f
        var sliderMax: Float = 100f
        var sliderStep: Float = 1f
        var sliderValue: Float = 0f

        // Adopted plugin view state
        var adoptedView: View? = null
        var placeholderView: View? = null

        // Layout tracking
        var hasNativeLayout: Boolean = false
    }

    private val nodes = NodeTable<UniversalNodeRecord>(256)
    private val dirtyNodes = ArrayList<UniversalNodeRecord>(64)

    @Volatile
    private var inBatch: Boolean = false

    @Volatile
    private var layoutDirty: Boolean = false

    @Volatile
    private var rootNodeId: Int = 0

    private var lastRootWidthSpec: Int = -1
    private var lastRootHeightSpec: Int = -1

    private var cachedId: Int = 0
    private var cachedRec: UniversalNodeRecord? = null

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

    private fun lookup(id: Int): UniversalNodeRecord? {
        if (id == cachedId && cachedRec != null) return cachedRec
        val rec = nodes[id]
        cachedId = id
        cachedRec = rec
        return rec
    }

    private fun markDirty(rec: UniversalNodeRecord, flag: Int, inBatch: Boolean) {
        if (inBatch || this.inBatch) {
            if (rec.dirtyFlags == 0) {
                dirtyNodes.add(rec)
            }
            rec.dirtyFlags = rec.dirtyFlags or flag
        } else {
            rec.dirtyFlags = rec.dirtyFlags or flag
            flushRecord(rec)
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

    private fun flushAllDirty() {
        val count = dirtyNodes.size
        if (count == 0) return
        for (i in 0 until count) {
            val rec = dirtyNodes[i]
            if (rec.dirtyFlags != 0) {
                flushRecord(rec)
            }
        }
        dirtyNodes.clear()
    }

    /* ============================================================================
     * View Creation / Destruction / Parenting (0xA0..0xAC)
     * ============================================================================ */

    fun createView(nodeId: Int, op: Int, @Suppress("UNUSED_PARAMETER") flags: Int, inBatch: Boolean): View? {
        if (nodeId == 0) return null
        nodes[nodeId]?.let { return it.view }
        val ctx = host.getContext()
        val d = host.getDensity()

        val rec: UniversalNodeRecord = when (op) {
            NsAndroidRuntime.OP_WIDGET_TEXT -> {
                val tv = TextView(ctx).apply {
                    isSingleLine = false
                    ellipsize = null
                    gravity = Gravity.START or Gravity.TOP
                    includeFontPadding = false
                    setTextSize(TypedValue.COMPLEX_UNIT_DIP, 14f)
                    setTextColor(0xFF000000.toInt())
                }
                UniversalNodeRecord(nodeId, op, tv).apply {
                    displayMode = DISPLAY_BLOCK
                }
            }
            NsAndroidRuntime.OP_WIDGET_IMAGE -> {
                val img = ImageView(ctx).apply {
                    scaleType = ImageView.ScaleType.FIT_CENTER
                    adjustViewBounds = true
                }
                UniversalNodeRecord(nodeId, op, img).apply {
                    displayMode = DISPLAY_BLOCK
                }
            }
            NsAndroidRuntime.OP_WIDGET_SCROLL -> {
                val content = NsFlexboxLayout(ctx).apply {
                    setFlexDirection(NsLegacyLayoutParams.FLEX_DIRECTION_COLUMN)
                    setAlignItems(NsLegacyLayoutParams.ALIGN_ITEMS_STRETCH)
                    layoutParams = FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                    )
                }
                val scroll = NsVerticalScrollView(ctx).apply {
                    isFillViewport = true
                    isVerticalScrollBarEnabled = true
                    addView(content)
                }
                UniversalNodeRecord(nodeId, op, scroll).apply {
                    scrollContent = content
                    overflowX = "hidden"
                    overflowY = "scroll"
                    flexShrink = 1f
                    minWidthPx = 0
                    minHeightPx = 0
                    hasFlexItem = true
                    hasCustomLp = true
                }
            }
            NsAndroidRuntime.OP_WIDGET_BUTTON -> {
                val btn = TextView(ctx).apply {
                    isSingleLine = false
                    gravity = Gravity.CENTER
                    includeFontPadding = false
                    isClickable = true
                    isFocusable = true
                    setTextSize(TypedValue.COMPLEX_UNIT_DIP, 14f)
                    setTextColor(0xFF000000.toInt())
                }
                UniversalNodeRecord(nodeId, op, btn)
            }
            NsAndroidRuntime.OP_WIDGET_INPUT -> {
                val padH = (12f * d).roundToInt()
                val padV = (4f * d).roundToInt()
                val et = EditText(ctx).apply {
                    background = null
                    setTextColor(0xFFF8FAFC.toInt())
                    setHintTextColor(0xFF94A3B8.toInt())
                    setTextSize(TypedValue.COMPLEX_UNIT_DIP, 15f)
                    isSingleLine = true
                    gravity = Gravity.CENTER_VERTICAL or Gravity.START
                    imeOptions = EditorInfo.IME_ACTION_DONE
                    inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
                    setPadding(padH, padV, padH, padV)
                }
                UniversalNodeRecord(nodeId, op, et).apply {
                    displayMode = DISPLAY_BLOCK
                    heightPx = (46f * d).roundToInt()
                    minHeightPx = (36f * d).roundToInt()
                    padLeftPx = padH
                    padTopPx = padV
                    padRightPx = padH
                    padBottomPx = padV
                    hasCustomLp = true
                }
            }
            NsAndroidRuntime.OP_WIDGET_SWITCH -> {
                val sw = SwitchCompat(ctx).apply {
                    showText = false
                    gravity = Gravity.CENTER
                }
                UniversalNodeRecord(nodeId, op, sw).apply {
                    displayMode = DISPLAY_BLOCK
                    widthPx = (56f * d).roundToInt()
                    heightPx = (34f * d).roundToInt()
                    hasCustomLp = true
                }
            }
            NsAndroidRuntime.OP_WIDGET_SLIDER -> {
                val sb = SeekBar(ctx).apply {
                    max = 100
                    progress = 0
                    val tint = ColorStateList.valueOf(0xFF00B894.toInt())
                    progressTintList = tint
                    thumbTintList = tint
                    progressBackgroundTintList = ColorStateList.valueOf(0xFF334155.toInt())
                }
                UniversalNodeRecord(nodeId, op, sb).apply {
                    displayMode = DISPLAY_BLOCK
                    flexShrink = 1f
                    heightPx = (36f * d).roundToInt()
                    minWidthPx = (80f * d).roundToInt()
                    hasFlexItem = true
                    hasCustomLp = true
                }
            }
            else -> {
                val flex = NsFlexboxLayout(ctx).apply {
                    setFlexDirection(NsLegacyLayoutParams.FLEX_DIRECTION_COLUMN)
                    setAlignItems(NsLegacyLayoutParams.ALIGN_ITEMS_STRETCH)
                }
                UniversalNodeRecord(nodeId, op, flex)
            }
        }

        rec.view.id = nodeId
        wireControlListeners(rec)
        nodes[nodeId] = rec
        cachedId = nodeId
        cachedRec = rec
        layoutDirty = true
        if (rec.hasCustomLp || rec.hasFlexItem) {
            markDirty(rec, DIRTY_LP, inBatch)
        }
        return rec.view
    }

    fun destroyView(nodeId: Int): Boolean {
        if (cachedId == nodeId) {
            cachedId = 0
            cachedRec = null
        }
        val rec = nodes.remove(nodeId) ?: return false
        rec.dirtyFlags = 0
        layoutDirty = true
        val parent = rec.view.parent
        if (parent is ViewGroup) {
            parent.removeView(rec.view)
        }
        rec.scrollContent?.removeAllViews()
        rec.scrollContent = null
        rec.lastImageSrc = null
        rec.adoptedView = null
        rec.placeholderView = null
        rec.borderLayerDrawable = null
        rec.borderOuterDrawable = null
        rec.borderInnerDrawable = null
        if (rootNodeId == nodeId) {
            rootNodeId = 0
        }
        return true
    }

    fun attachChild(parentId: Int, childId: Int, index: Int): Boolean {
        val parentRec = lookup(parentId) ?: return false
        val childRec = nodes[childId] ?: return false
        val parentGroup = parentRec.scrollContent ?: (parentRec.view as? ViewGroup) ?: return true
        val childView = childRec.view
        if (parentGroup === childView) return true

        layoutDirty = true
        attachViewToGroup(parentGroup, childView, index)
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
        attachViewToGroup(parentGroup, childView, index)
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

    private fun attachViewToGroup(parentGroup: ViewGroup, childView: View, index: Int) {
        val existingParent = childView.parent
        if (existingParent is ViewGroup) {
            existingParent.removeView(childView)
        }
        val count = parentGroup.childCount
        if (index < 0 || index >= count) {
            parentGroup.addView(childView)
        } else {
            parentGroup.addView(childView, index)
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
    private fun applyTapEnabled(rec: UniversalNodeRecord, clickable: Boolean) {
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
                adoptHostedView(rec, arg0, inBatch)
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

    private fun adoptHostedView(rec: UniversalNodeRecord, handle: Int, inBatch: Boolean) {
        val hosted = if (handle == 0) null else host.takeHostedView(handle)
        if (hosted == null) {
            val oldAdopted = rec.adoptedView ?: return
            val placeholder = rec.placeholderView ?: NsFlexboxLayout(oldAdopted.context).apply {
                setFlexDirection(NsLegacyLayoutParams.FLEX_DIRECTION_COLUMN)
            }
            swapNodeView(rec, oldAdopted, placeholder, reparentChildren = false, inBatch = inBatch)
            rec.adoptedView = null
            return
        }
        if (rec.view === hosted) return
        if (rec.placeholderView == null) {
            rec.placeholderView = rec.view
        }
        val oldView = rec.view
        rec.adoptedView = hosted
        swapNodeView(rec, oldView, hosted, reparentChildren = false, inBatch = inBatch)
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
        val d = host.getDensity()
        when (opcode and 0xFF) {
            NsAndroidRuntime.OP_WIDGET_VIEW -> {
                applyViewNumericStyleProp(rec, propId, arg0, d, inBatch)
            }
            NsAndroidRuntime.OP_WIDGET_SCROLL -> {
                // Legacy ScrollView orientation sends propId=1 with arg0=0|1|2;
                // borderRadius sends IEEE-754 float bits (0 or >= 0x38000000).
                if (propId == 1 && (arg0 == 1 || arg0 == 2)) {
                    applyScrollOrientation(rec, horizontal = true, inBatch = inBatch)
                } else if (propId == 1 && arg0 == 0 && rec.scrollHorizontal) {
                    applyScrollOrientation(rec, horizontal = false, inBatch = inBatch)
                } else {
                    applyViewNumericStyleProp(rec, propId, arg0, d, inBatch)
                }
            }
            NsAndroidRuntime.OP_WIDGET_TEXT, NsAndroidRuntime.OP_WIDGET_BUTTON -> {
                val tv = rec.view as? TextView ?: return true
                when (propId) {
                    2 -> { // FONT_SIZE (f32 dp)
                        layoutDirty = true
                        val sizeDip = Float.fromBits(arg0).coerceAtLeast(1f)
                        tv.setTextSize(TypedValue.COMPLEX_UNIT_DIP, sizeDip)
                    }
                    3 -> { // COLOR (0xRRGGBBAA)
                        tv.setTextColor(NsAndroidRuntime.rgbaToAndroidColor(arg0))
                    }
                    4 -> { // TEXT_ALIGN (0=left, 1=center, 2=right)
                        val vGravity = if (rec.widgetOpcode == NsAndroidRuntime.OP_WIDGET_BUTTON) {
                            Gravity.CENTER_VERTICAL
                        } else {
                            tv.gravity and Gravity.VERTICAL_GRAVITY_MASK
                        }
                        val hGravity = when (arg0) {
                            1 -> Gravity.CENTER_HORIZONTAL
                            2 -> Gravity.END
                            else -> Gravity.START
                        }
                        tv.gravity = vGravity or hGravity
                    }
                    5 -> { // MAX_LINES
                        layoutDirty = true
                        val lines = arg0.coerceAtLeast(0)
                        if (lines <= 0) {
                            tv.maxLines = Int.MAX_VALUE
                            tv.ellipsize = null
                        } else {
                            tv.maxLines = lines
                            tv.ellipsize = TextUtils.TruncateAt.END
                        }
                    }
                    6 -> { // BOLD / font-weight
                        layoutDirty = true
                        rec.fontWeight = when {
                            arg0 == 1 -> 700
                            arg0 >= 100 -> arg0.coerceIn(100, 900)
                            else -> 400
                        }
                        markDirty(rec, DIRTY_FONT, inBatch)
                    }
                    7 -> { // LINE_HEIGHT (optional f32 dp)
                        layoutDirty = true
                        val lh = Float.fromBits(arg0)
                        if (!lh.isFinite() || lh <= 0f) {
                            tv.setLineSpacing(0f, 1f)
                        } else {
                            val lhPx = (lh * d).roundToInt().coerceAtLeast(1)
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                                tv.lineHeight = lhPx
                            } else {
                                val fm = tv.paint.fontMetricsInt
                                val fontH = fm.descent - fm.ascent
                                tv.setLineSpacing((lhPx - fontH).toFloat(), 1f)
                            }
                        }
                    }
                }
            }
            NsAndroidRuntime.OP_WIDGET_IMAGE -> {
                val img = rec.view as? ImageView ?: return true
                when (propId) {
                    2 -> { // OBJECT_FIT / STRETCH
                        img.scaleType = when (arg0) {
                            0 -> ImageView.ScaleType.CENTER
                            2 -> ImageView.ScaleType.CENTER_CROP
                            3 -> ImageView.ScaleType.FIT_XY
                            4 -> ImageView.ScaleType.CENTER_INSIDE
                            else -> ImageView.ScaleType.FIT_CENTER
                        }
                    }
                    3 -> { // TINT_COLOR (0xRRGGBBAA)
                        if (arg0 == 0) {
                            img.clearColorFilter()
                        } else {
                            img.setColorFilter(
                                NsAndroidRuntime.rgbaToAndroidColor(arg0),
                                PorterDuff.Mode.SRC_IN,
                            )
                        }
                        img.invalidate()
                    }
                }
            }
            NsAndroidRuntime.OP_WIDGET_INPUT,
            NsAndroidRuntime.OP_WIDGET_SWITCH,
            NsAndroidRuntime.OP_WIDGET_SLIDER -> {
                applyControlWidgetProp(rec, opcode and 0xFF, propId, arg0)
            }
        }
        return true
    }

    private fun applyViewNumericStyleProp(
        rec: UniversalNodeRecord,
        propId: Int,
        arg0: Int,
        d: Float,
        inBatch: Boolean,
    ) {
        when (propId) {
            1 -> { // CORNER_RADIUS (f32 dp)
                val dp = Float.fromBits(arg0)
                val px = if (dp.isFinite() && dp > 0f) dp * d else 0f
                rec.radiusTLPx = px
                rec.radiusTRPx = px
                rec.radiusBRPx = px
                rec.radiusBLPx = px
                markDirty(rec, DIRTY_BG, inBatch)
            }
            2 -> { // BORDER_WIDTH (f32 dp)
                layoutDirty = true
                val px = toBorderPx(Float.fromBits(arg0), d)
                rec.borderLeftPx = px
                rec.borderTopPx = px
                rec.borderRightPx = px
                rec.borderBottomPx = px
                markDirty(rec, DIRTY_BG or DIRTY_PADDING, inBatch)
            }
            3 -> { // BORDER_COLOR (0xRRGGBBAA)
                rec.borderColorArgb = NsAndroidRuntime.rgbaToAndroidColor(arg0)
                markDirty(rec, DIRTY_BG, inBatch)
            }
        }
    }

    fun dispatchWidgetStr(
        opcode: Int,
        nodeId: Int,
        propId: Int,
        value: String,
        inBatch: Boolean,
    ): Boolean {
        val rec = lookup(nodeId) ?: return false
        val op = opcode and 0xFF
        if ((op == NsAndroidRuntime.OP_WIDGET_TEXT || op == NsAndroidRuntime.OP_WIDGET_BUTTON) &&
            propId == NsAndroidRuntime.TEXT_PROP_FORMATTED_SPANS
        ) {
            applyFormattedSpans(rec, value)
            return true
        }
        if (propId >= NsAndroidRuntime.STR_PROP_GRID_TEMPLATE_COLUMNS &&
            propId <= NsAndroidRuntime.STR_PROP_GRID_AUTO_COLUMNS
        ) {
            applyUniversalStringStyleProp(rec, propId, value, inBatch)
            return true
        }
        when (op) {
            NsAndroidRuntime.OP_WIDGET_TEXT, NsAndroidRuntime.OP_WIDGET_BUTTON -> {
                if (propId == 1) {
                    rec.lastText = value
                    val tv = rec.view as? TextView
                    if (tv != null) {
                        if (!host.isNodeClickable(nodeId)) {
                            tv.setOnTouchListener(null)
                        }
                        if (tv.text?.toString() != value || tv.text is Spanned) {
                            tv.text = value
                            if (rec.widthPx == ViewGroup.LayoutParams.WRAP_CONTENT ||
                                rec.heightPx == ViewGroup.LayoutParams.WRAP_CONTENT
                            ) {
                                layoutDirty = true
                            }
                        }
                    }
                }
            }
            NsAndroidRuntime.OP_WIDGET_IMAGE -> {
                if (propId == 1) {
                    rec.lastImageSrc = value
                    val img = rec.view as? ImageView
                    if (img != null) {
                        applyImageSrc(rec, img, value)
                    }
                }
            }
            NsAndroidRuntime.OP_WIDGET_INPUT -> {
                applyControlWidgetStr(rec, propId, value)
            }
        }
        return true
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun applyFormattedSpans(rec: UniversalNodeRecord, spansJson: String) {
        val tv = rec.view as? TextView ?: return
        val result = NsFormattedTextHelper.buildSpannable(spansJson, host.getDensity()) { link ->
            host.emitNodeValueEvent(rec.nodeId, "spanTap", link)
        } ?: return
        rec.lastText = result.plainText
        tv.text = result.spannable
        layoutDirty = true
        tv.requestLayout()
        tv.invalidate()

        if (result.hasLinks) {
            val slop = ViewConfiguration.get(tv.context).scaledTouchSlop.toFloat().coerceAtLeast(8f)
            var downX = 0f
            var downY = 0f
            tv.setOnTouchListener { v, event ->
                val spanned = tv.text as? Spanned ?: return@setOnTouchListener false
                when (event.actionMasked) {
                    MotionEvent.ACTION_DOWN -> {
                        downX = event.x
                        downY = event.y
                        !v.isClickable
                    }
                    MotionEvent.ACTION_UP -> {
                        if (abs(event.x - downX) <= slop && abs(event.y - downY) <= slop) {
                            val lx = event.x - tv.totalPaddingLeft + tv.scrollX
                            val ly = event.y - tv.totalPaddingTop + tv.scrollY
                            NsFormattedTextHelper.hitTestClickableSpan(tv.layout, spanned, lx, ly, v)
                        } else {
                            false
                        }
                    }
                    else -> false
                }
            }
        } else if (!host.isNodeClickable(rec.nodeId)) {
            tv.setOnTouchListener(null)
        }
    }

    private fun applyUniversalStringStyleProp(
        rec: UniversalNodeRecord,
        propId: Int,
        value: String,
        inBatch: Boolean,
    ) {
        val d = host.getDensity()
        when (propId) {
            NsAndroidRuntime.STR_PROP_GRID_TEMPLATE_COLUMNS -> {
                layoutDirty = true
                rec.gridTemplateCols = value
                val grid = ensureGridContainer(rec, inBatch)
                grid?.setCssColumns(value)
            }
            NsAndroidRuntime.STR_PROP_GRID_TEMPLATE_ROWS -> {
                layoutDirty = true
                rec.gridTemplateRows = value
                val grid = ensureGridContainer(rec, inBatch)
                grid?.setCssRows(value)
            }
            NsAndroidRuntime.STR_PROP_GRID_COLUMN -> {
                layoutDirty = true
                val (start, span) = parseCssGridPlacement(value)
                rec.hasGridCell = true
                rec.explicitGridCol = start
                rec.gridColSpan = span
                markDirty(rec, DIRTY_LP, inBatch)
            }
            NsAndroidRuntime.STR_PROP_GRID_ROW -> {
                layoutDirty = true
                val (start, span) = parseCssGridPlacement(value)
                rec.hasGridCell = true
                rec.explicitGridRow = start
                rec.gridRowSpan = span
                markDirty(rec, DIRTY_LP, inBatch)
            }
            NsAndroidRuntime.STR_PROP_GRID_AUTO_FLOW -> {
                layoutDirty = true
                val isCol = value.trim().lowercase(Locale.US).startsWith("column")
                rec.gridAutoFlowCol = isCol
                val grid = ensureGridContainer(rec, inBatch)
                grid?.setAutoFlowColumn(isCol)
            }
            NsAndroidRuntime.STR_PROP_GRID_AUTO_ROWS -> {
                layoutDirty = true
                rec.gridAutoRows = value
                val grid = ensureGridContainer(rec, inBatch)
                grid?.setAutoRows(value)
            }
            NsAndroidRuntime.STR_PROP_GRID_AUTO_COLUMNS -> {
                layoutDirty = true
                rec.gridAutoCols = value
                val grid = ensureGridContainer(rec, inBatch)
                grid?.setAutoColumns(value)
            }
            NsAndroidRuntime.STR_PROP_BOX_SHADOW -> {
                applyBoxShadowElevation(rec.view, value, d)
            }
            NsAndroidRuntime.STR_PROP_BACKGROUND -> {
                applyCssBackgroundString(rec, value, inBatch)
            }
            NsAndroidRuntime.STR_PROP_BORDER_RADIUS -> {
                applyCssBorderRadiusString(rec, value, d, inBatch)
            }
            NsAndroidRuntime.STR_PROP_BORDER -> {
                layoutDirty = true
                applyCssBorderString(rec, value, d, inBatch)
            }
            NsAndroidRuntime.STR_PROP_OVERFLOW_X -> {
                layoutDirty = true
                val norm = value.trim().lowercase(Locale.US)
                rec.overflowX = norm
                applyOverflow(rec, inBatch)
            }
            NsAndroidRuntime.STR_PROP_OVERFLOW_Y -> {
                layoutDirty = true
                val norm = value.trim().lowercase(Locale.US)
                rec.overflowY = norm
                applyOverflow(rec, inBatch)
            }
        }
    }

    private fun applyOverflow(rec: UniversalNodeRecord, inBatch: Boolean) {
        if (rec.widgetOpcode == NsAndroidRuntime.OP_WIDGET_SCROLL) {
            val scrollX = rec.overflowX == "scroll" || rec.overflowX == "auto"
            val scrollY = rec.overflowY == "scroll" || rec.overflowY == "auto"
            val wantHorizontal = scrollX && !scrollY
            applyScrollOrientation(rec, wantHorizontal, inBatch)
            return
        }
        val clip = rec.overflowX == "hidden" || rec.overflowX == "clip" ||
            rec.overflowY == "hidden" || rec.overflowY == "clip"
        val v = rec.view
        v.clipToOutline = clip
        if (v is ViewGroup) {
            v.clipChildren = clip
            v.clipToPadding = clip
        }
    }

    private fun applyScrollOrientation(rec: UniversalNodeRecord, horizontal: Boolean, inBatch: Boolean) {
        if (rec.widgetOpcode != NsAndroidRuntime.OP_WIDGET_SCROLL) return
        if (rec.scrollHorizontal == horizontal) return
        rec.scrollHorizontal = horizontal

        val oldScroll = rec.view as? ViewGroup ?: return
        val content = rec.scrollContent
        if (content != null) {
            oldScroll.removeView(content)
        }
        val ctx = oldScroll.context
        val newScroll: ViewGroup = if (horizontal) {
            NsHorizontalScrollView(ctx).apply {
                isFillViewport = true
                isHorizontalScrollBarEnabled = true
            }
        } else {
            NsVerticalScrollView(ctx).apply {
                isFillViewport = true
                isVerticalScrollBarEnabled = true
            }
        }
        if (content != null) {
            content.layoutParams = if (horizontal) {
                FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                    ViewGroup.LayoutParams.MATCH_PARENT,
                )
            } else {
                FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                )
            }
            newScroll.addView(content)
        }
        swapNodeView(rec, oldScroll, newScroll, reparentChildren = false, inBatch = inBatch)
        markDirty(rec, DIRTY_BG or DIRTY_LP, inBatch)
    }

    /* ============================================================================
     * Layout Style Props (Canonical @ns-experiment/kernel StyleProp 1..33)
     * ============================================================================ */

    private fun toNonNegPx(value: Float, d: Float): Int {
        if (!value.isFinite() || value <= 0f) return 0
        return (value * d).roundToInt().coerceAtLeast(0)
    }

    private fun toSignedPx(value: Float, d: Float): Int {
        if (!value.isFinite()) return 0
        return (value * d).roundToInt()
    }

    private fun toBorderPx(value: Float, d: Float): Int {
        if (!value.isFinite() || value <= 0f) return 0
        return max(1, (value * d).roundToInt())
    }

    fun setStyleF32(nodeId: Int, propId: Int, value: Float, unit: Int, inBatch: Boolean): Boolean {
        val rec = lookup(nodeId) ?: return false
        layoutDirty = true
        val d = host.getDensity()
        when (propId) {
            STYLE_WIDTH -> {
                rec.hasCustomLp = true
                when {
                    unit == UNIT_AUTO || !value.isFinite() -> {
                        rec.widthPx = ViewGroup.LayoutParams.WRAP_CONTENT
                        rec.widthPercent = -1f
                    }
                    unit == UNIT_PERCENT -> {
                        val frac = (value / 100f).coerceAtLeast(0f)
                        rec.widthPx = ViewGroup.LayoutParams.WRAP_CONTENT
                        rec.widthPercent = frac
                    }
                    else -> {
                        rec.widthPx = toNonNegPx(value, d)
                        rec.widthPercent = -1f
                    }
                }
                markDirty(rec, DIRTY_LP, inBatch)
            }
            STYLE_HEIGHT -> {
                rec.hasCustomLp = true
                when {
                    unit == UNIT_AUTO || !value.isFinite() -> {
                        rec.heightPx = ViewGroup.LayoutParams.WRAP_CONTENT
                        rec.heightPercent = -1f
                    }
                    unit == UNIT_PERCENT -> {
                        val frac = (value / 100f).coerceAtLeast(0f)
                        rec.heightPx = ViewGroup.LayoutParams.WRAP_CONTENT
                        rec.heightPercent = frac
                    }
                    else -> {
                        rec.heightPx = toNonNegPx(value, d)
                        rec.heightPercent = -1f
                    }
                }
                markDirty(rec, DIRTY_LP, inBatch)
            }
            STYLE_MIN_WIDTH -> {
                rec.hasCustomLp = true
                rec.minWidthPx = if (unit == UNIT_AUTO) 0 else toNonNegPx(value, d)
                markDirty(rec, DIRTY_LP, inBatch)
            }
            STYLE_MIN_HEIGHT -> {
                rec.hasCustomLp = true
                rec.minHeightPx = if (unit == UNIT_AUTO) 0 else toNonNegPx(value, d)
                markDirty(rec, DIRTY_LP, inBatch)
            }
            STYLE_MAX_WIDTH -> {
                rec.hasMaxSize = true
                rec.hasCustomLp = true
                when {
                    unit == UNIT_AUTO || !value.isFinite() || value < 0f -> {
                        rec.maxWidthPx = -1
                        rec.maxWidthPercent = -1f
                    }
                    unit == UNIT_PERCENT -> {
                        rec.maxWidthPx = -1
                        rec.maxWidthPercent = (value / 100f).coerceAtLeast(0f)
                    }
                    else -> {
                        rec.maxWidthPx = toNonNegPx(value, d)
                        rec.maxWidthPercent = -1f
                    }
                }
                markDirty(rec, DIRTY_LP, inBatch)
            }
            STYLE_MAX_HEIGHT -> {
                rec.hasMaxSize = true
                rec.hasCustomLp = true
                when {
                    unit == UNIT_AUTO || !value.isFinite() || value < 0f -> {
                        rec.maxHeightPx = -1
                        rec.maxHeightPercent = -1f
                    }
                    unit == UNIT_PERCENT -> {
                        rec.maxHeightPx = -1
                        rec.maxHeightPercent = (value / 100f).coerceAtLeast(0f)
                    }
                    else -> {
                        rec.maxHeightPx = toNonNegPx(value, d)
                        rec.maxHeightPercent = -1f
                    }
                }
                markDirty(rec, DIRTY_LP, inBatch)
            }
            STYLE_FLEX_GROW -> {
                rec.hasFlexItem = true
                rec.flexGrow = if (value.isFinite() && value >= 0f) value else 0f
                markDirty(rec, DIRTY_LP, inBatch)
            }
            STYLE_FLEX_SHRINK -> {
                rec.hasFlexItem = true
                rec.flexShrink = if (value.isFinite() && value >= 0f) value else 1f
                markDirty(rec, DIRTY_LP, inBatch)
            }
            STYLE_FLEX_BASIS -> {
                rec.hasFlexItem = true
                when {
                    unit == UNIT_AUTO || !value.isFinite() || value < 0f -> {
                        rec.flexBasisPx = -1
                        rec.flexBasisPercent = -1f
                    }
                    unit == UNIT_PERCENT -> {
                        rec.flexBasisPx = -1
                        rec.flexBasisPercent = (value / 100f).coerceAtLeast(0f)
                    }
                    else -> {
                        rec.flexBasisPx = toNonNegPx(value, d)
                        rec.flexBasisPercent = -1f
                    }
                }
                markDirty(rec, DIRTY_LP, inBatch)
            }
            STYLE_GAP -> {
                val px = toNonNegPx(value, d)
                rec.rowGapPx = px
                rec.columnGapPx = px
                applyContainerGap(rec)
            }
            STYLE_ROW_GAP -> {
                rec.rowGapPx = toNonNegPx(value, d)
                applyContainerGap(rec)
            }
            STYLE_COLUMN_GAP -> {
                rec.columnGapPx = toNonNegPx(value, d)
                applyContainerGap(rec)
            }
            STYLE_ASPECT_RATIO -> {
                rec.hasCustomLp = true
                rec.aspectRatio = if (value.isFinite() && value > 0f) value else -1f
                markDirty(rec, DIRTY_LP, inBatch)
            }
        }
        return true
    }

    fun setStyleI32(nodeId: Int, propId: Int, value: Int, inBatch: Boolean): Boolean {
        val rec = lookup(nodeId) ?: return false
        layoutDirty = true
        when (propId) {
            STYLE_DISPLAY -> {
                rec.displayMode = value
                if (value == DISPLAY_NONE) {
                    rec.view.visibility = View.GONE
                } else {
                    rec.view.visibility = rec.hostVisibility
                    if (value == DISPLAY_GRID || value == DISPLAY_INLINE_GRID) {
                        ensureGridContainer(rec, inBatch)
                    } else if (rec.widgetOpcode == NsAndroidRuntime.OP_WIDGET_VIEW && rec.view is NsGridLayout) {
                        ensureFlexContainer(rec, inBatch)
                    }
                }
            }
            STYLE_FLEX_DIRECTION -> {
                // StyleProp.FLEX_DIRECTION matches NsLegacyLayoutParams.FLEX_DIRECTION_* 1-to-1:
                // 0=ROW, 1=COLUMN, 2=ROW_REVERSE, 3=COLUMN_REVERSE
                val dir = value.coerceIn(0, 3)
                rec.flexDirection = dir
                (rec.scrollContent ?: (rec.view as? NsFlexboxLayout))?.setFlexDirection(dir)
            }
            STYLE_FLEX_WRAP -> {
                val wrap = value.coerceIn(0, 2)
                rec.flexWrap = wrap
                (rec.scrollContent ?: (rec.view as? NsFlexboxLayout))?.setFlexWrap(wrap)
            }
            STYLE_JUSTIFY_CONTENT -> {
                val jc = value.coerceIn(0, 5)
                rec.justifyContent = jc
                (rec.scrollContent ?: (rec.view as? NsFlexboxLayout))?.setJustifyContent(jc)
            }
            STYLE_ALIGN_ITEMS -> {
                val ai = value.coerceIn(0, 4)
                rec.alignItems = ai
                (rec.scrollContent ?: (rec.view as? NsFlexboxLayout))?.setAlignItems(ai)
            }
            STYLE_ALIGN_SELF -> {
                rec.hasFlexItem = true
                rec.flexAlignSelf = value.coerceIn(0, 5)
                markDirty(rec, DIRTY_LP, inBatch)
            }
            STYLE_POSITION_TYPE -> {
                rec.hasInsetOrPos = true
                rec.hasCustomLp = true
                rec.positionAbsolute = value == 1
                markDirty(rec, DIRTY_LP, inBatch)
            }
        }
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
        layoutDirty = true
        val d = host.getDensity()
        // Canonical @ns-experiment/kernel EdgeMask: bit0=TOP, bit1=RIGHT, bit2=BOTTOM, bit3=LEFT
        val mask = if (edgeMask == 0) 0x0F else edgeMask
        val top = (mask and 1) != 0
        val right = (mask and 2) != 0
        val bottom = (mask and 4) != 0
        val left = (mask and 8) != 0

        when (propId) {
            STYLE_MARGIN -> {
                rec.hasCustomLp = true
                val px = toSignedPx(value, d)
                if (top) rec.marginTopPx = px
                if (right) rec.marginRightPx = px
                if (bottom) rec.marginBottomPx = px
                if (left) rec.marginLeftPx = px
                markDirty(rec, DIRTY_LP, inBatch)
            }
            STYLE_PADDING -> {
                val px = toNonNegPx(value, d)
                if (top) rec.padTopPx = px
                if (right) rec.padRightPx = px
                if (bottom) rec.padBottomPx = px
                if (left) rec.padLeftPx = px
                markDirty(rec, DIRTY_PADDING, inBatch)
            }
            STYLE_BORDER -> {
                val px = toBorderPx(value, d)
                if (top) rec.borderTopPx = px
                if (right) rec.borderRightPx = px
                if (bottom) rec.borderBottomPx = px
                if (left) rec.borderLeftPx = px
                markDirty(rec, DIRTY_BG or DIRTY_PADDING, inBatch)
            }
            STYLE_INSET -> {
                rec.hasInsetOrPos = true
                rec.hasCustomLp = true
                val px = if (value.isNaN()) Int.MIN_VALUE else toSignedPx(value, d)
                if (top) rec.insetTopPx = px
                if (right) rec.insetRightPx = px
                if (bottom) rec.insetBottomPx = px
                if (left) rec.insetLeftPx = px
                markDirty(rec, DIRTY_LP, inBatch)
            }
        }
        return true
    }

    fun resetStyle(nodeId: Int, inBatch: Boolean): Boolean {
        val rec = lookup(nodeId) ?: return false
        layoutDirty = true
        rec.displayMode = if (rec.widgetOpcode == NsAndroidRuntime.OP_WIDGET_TEXT ||
            rec.widgetOpcode == NsAndroidRuntime.OP_WIDGET_IMAGE
        ) {
            DISPLAY_BLOCK
        } else {
            DISPLAY_FLEX
        }
        rec.view.visibility = rec.hostVisibility
        rec.flexDirection = NsLegacyLayoutParams.FLEX_DIRECTION_COLUMN
        rec.flexWrap = NsLegacyLayoutParams.FLEX_WRAP_NOWRAP
        rec.justifyContent = NsLegacyLayoutParams.JUSTIFY_FLEX_START
        rec.alignItems = NsLegacyLayoutParams.ALIGN_ITEMS_STRETCH
        rec.rowGapPx = 0
        rec.columnGapPx = 0
        rec.widthPx = ViewGroup.LayoutParams.WRAP_CONTENT
        rec.heightPx = ViewGroup.LayoutParams.WRAP_CONTENT
        rec.widthPercent = -1f
        rec.heightPercent = -1f
        rec.minWidthPx = 0
        rec.minHeightPx = 0
        rec.maxWidthPx = -1
        rec.maxHeightPx = -1
        rec.maxWidthPercent = -1f
        rec.maxHeightPercent = -1f
        rec.marginLeftPx = 0
        rec.marginTopPx = 0
        rec.marginRightPx = 0
        rec.marginBottomPx = 0
        rec.padLeftPx = 0
        rec.padTopPx = 0
        rec.padRightPx = 0
        rec.padBottomPx = 0
        rec.flexGrow = 0f
        rec.flexShrink = 1f
        rec.flexBasisPx = -1
        rec.flexBasisPercent = -1f
        rec.flexAlignSelf = NsLegacyLayoutParams.ALIGN_SELF_AUTO
        rec.positionAbsolute = false
        rec.insetLeftPx = Int.MIN_VALUE
        rec.insetTopPx = Int.MIN_VALUE
        rec.insetRightPx = Int.MIN_VALUE
        rec.insetBottomPx = Int.MIN_VALUE
        rec.aspectRatio = -1f
        rec.borderLeftPx = 0
        rec.borderTopPx = 0
        rec.borderRightPx = 0
        rec.borderBottomPx = 0
        rec.radiusTLPx = 0f
        rec.radiusTRPx = 0f
        rec.radiusBRPx = 0f
        rec.radiusBLPx = 0f
        (rec.scrollContent ?: (rec.view as? NsFlexboxLayout))?.let { flex ->
            flex.setFlexDirection(rec.flexDirection)
            flex.setFlexWrap(rec.flexWrap)
            flex.setJustifyContent(rec.justifyContent)
            flex.setAlignItems(rec.alignItems)
            flex.setGap(0, 0)
        }
        (rec.view as? NsGridLayout)?.setGap(0, 0)
        markDirty(rec, DIRTY_LP or DIRTY_PADDING or DIRTY_BG, inBatch)
        return true
    }

    private fun applyContainerGap(rec: UniversalNodeRecord) {
        val target = rec.scrollContent ?: rec.view
        when (target) {
            is NsFlexboxLayout -> target.setGap(rec.rowGapPx, rec.columnGapPx)
            is NsGridLayout -> target.setGap(rec.rowGapPx, rec.columnGapPx)
        }
    }

    /* ============================================================================
     * Seamless Flex <-> Grid Container Upgrade / Downgrade for 0xA0 VIEW
     * ============================================================================ */

    private fun ensureGridContainer(rec: UniversalNodeRecord, inBatch: Boolean): NsGridLayout? {
        if (rec.widgetOpcode != NsAndroidRuntime.OP_WIDGET_VIEW) return null
        (rec.view as? NsGridLayout)?.let { return it }
        val oldView = rec.view
        val grid = NsGridLayout(oldView.context).apply {
            setAutoPlacement(true)
            setGap(rec.rowGapPx, rec.columnGapPx)
            rec.gridTemplateCols?.let { setCssColumns(it) }
            rec.gridTemplateRows?.let { setCssRows(it) }
            setAutoFlowColumn(rec.gridAutoFlowCol)
            rec.gridAutoRows?.let { setAutoRows(it) }
            rec.gridAutoCols?.let { setAutoColumns(it) }
        }
        swapNodeView(rec, oldView, grid, reparentChildren = true, inBatch = inBatch)
        return grid
    }

    private fun ensureFlexContainer(rec: UniversalNodeRecord, inBatch: Boolean): NsFlexboxLayout? {
        if (rec.widgetOpcode != NsAndroidRuntime.OP_WIDGET_VIEW) return null
        (rec.view as? NsFlexboxLayout)?.let { return it }
        val oldView = rec.view
        val flex = NsFlexboxLayout(oldView.context).apply {
            setFlexDirection(rec.flexDirection)
            setFlexWrap(rec.flexWrap)
            setJustifyContent(rec.justifyContent)
            setAlignItems(rec.alignItems)
            setGap(rec.rowGapPx, rec.columnGapPx)
        }
        swapNodeView(rec, oldView, flex, reparentChildren = true, inBatch = inBatch)
        return flex
    }

    private fun swapNodeView(
        rec: UniversalNodeRecord,
        oldView: View,
        newView: View,
        reparentChildren: Boolean,
        inBatch: Boolean,
    ) {
        val parent = oldView.parent as? ViewGroup
        val index = parent?.indexOfChild(oldView) ?: -1
        val existingLp = oldView.layoutParams

        val movedChildren = if (reparentChildren && oldView is ViewGroup && newView is ViewGroup) {
            val count = oldView.childCount
            val list = ArrayList<View>(count)
            for (i in 0 until count) {
                list.add(oldView.getChildAt(i))
            }
            oldView.removeAllViews()
            list
        } else {
            emptyList()
        }

        parent?.removeView(oldView)
        (newView.parent as? ViewGroup)?.removeView(newView)

        newView.id = rec.nodeId
        newView.visibility = oldView.visibility
        newView.alpha = oldView.alpha
        newView.elevation = oldView.elevation
        newView.clipToOutline = oldView.clipToOutline
        newView.contentDescription = oldView.contentDescription
        newView.importantForAccessibility = oldView.importantForAccessibility
        newView.accessibilityLiveRegion = oldView.accessibilityLiveRegion
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            newView.isAccessibilityHeading = oldView.isAccessibilityHeading
        }
        if (oldView.accessibilityDelegate != null) {
            newView.accessibilityDelegate = oldView.accessibilityDelegate
        }
        if (oldView is ViewGroup && newView is ViewGroup) {
            newView.clipChildren = oldView.clipChildren
            newView.clipToPadding = oldView.clipToPadding
        }

        rec.view = newView
        rec.bgDrawable = null
        rec.hasLayerBorder = false
        rec.hasBgApplied = false

        if (existingLp != null && newView.layoutParams == null) {
            newView.layoutParams = existingLp
        }

        if (newView is ViewGroup && movedChildren.isNotEmpty()) {
            for (child in movedChildren) {
                newView.addView(child)
                nodes[child.id]?.let { childRec ->
                    markDirty(childRec, DIRTY_LP, inBatch)
                }
            }
        }

        if (parent != null) {
            if (index >= 0 && index <= parent.childCount) {
                parent.addView(newView, index)
            } else {
                parent.addView(newView)
            }
        }

        if (host.isNodeClickable(rec.nodeId)) {
            applyTapEnabled(rec, true)
        }
        host.onNodeViewReplaced(rec.nodeId, newView)
        markDirty(rec, DIRTY_PADDING or DIRTY_BG or DIRTY_LP, inBatch)
    }

    /* ============================================================================
     * Root Layout, Measure, & Rect Queries (matching NsMasonBackend semantics)
     * ============================================================================ */

    fun computeLayout(rootId: Int, availableWidth: Float, availableHeight: Float): Boolean {
        val rec = lookup(rootId) ?: return false
        flushAllDirty()
        val rootView = rec.view
        val d = host.getDensity()
        val wSpec = rootMeasureSpec(rootView, rec, horizontal = true, availableWidth, d)
        val hSpec = rootMeasureSpec(rootView, rec, horizontal = false, availableHeight, d)
        val specsChanged = wSpec != lastRootWidthSpec || hSpec != lastRootHeightSpec
        if (!layoutDirty && !specsChanged && rec.hasNativeLayout && !rootView.isLayoutRequested) {
            return true
        }
        rootView.measure(wSpec, hSpec)
        val left = rootView.left
        val top = rootView.top
        rootView.layout(left, top, left + rootView.measuredWidth, top + rootView.measuredHeight)
        lastRootWidthSpec = wSpec
        lastRootHeightSpec = hSpec
        layoutDirty = false
        rec.hasNativeLayout = true
        return true
    }

    private fun rootMeasureSpec(
        rootView: View,
        rec: UniversalNodeRecord,
        horizontal: Boolean,
        availDp: Float,
        d: Float,
    ): Int {
        val parent = rootView.parent as? ViewGroup
        val parentSize = if (horizontal) parent?.width ?: 0 else parent?.height ?: 0
        if (parent != null && parentSize > 0) {
            val lp = rootView.layoutParams
            val mlp = lp as? ViewGroup.MarginLayoutParams
            val used = if (horizontal) {
                parent.paddingLeft + parent.paddingRight + (mlp?.leftMargin ?: 0) + (mlp?.rightMargin ?: 0)
            } else {
                parent.paddingTop + parent.paddingBottom + (mlp?.topMargin ?: 0) + (mlp?.bottomMargin ?: 0)
            }
            val childDim = if (horizontal) {
                lp?.width ?: ViewGroup.LayoutParams.MATCH_PARENT
            } else {
                lp?.height ?: ViewGroup.LayoutParams.MATCH_PARENT
            }
            return ViewGroup.getChildMeasureSpec(
                View.MeasureSpec.makeMeasureSpec(parentSize, View.MeasureSpec.EXACTLY),
                used,
                childDim,
            )
        }
        if (availDp.isFinite() && availDp > 0f) {
            return View.MeasureSpec.makeMeasureSpec((availDp * d).roundToInt(), View.MeasureSpec.EXACTLY)
        }
        val explicitPx = if (horizontal) rec.widthPx else rec.heightPx
        return if (explicitPx >= 0) {
            View.MeasureSpec.makeMeasureSpec(explicitPx, View.MeasureSpec.EXACTLY)
        } else {
            View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
        }
    }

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
    ): Boolean {
        val rec = nodes[nodeId] ?: return false
        val d = host.getDensity()
        val leftPx = (x * d).roundToInt()
        val topPx = (y * d).roundToInt()
        val widthPx = (width.coerceAtLeast(0f) * d).roundToInt()
        val heightPx = (height.coerceAtLeast(0f) * d).roundToInt()
        rec.widthPx = widthPx
        rec.heightPx = heightPx
        rec.hasCustomLp = true
        if (!inBatch) {
            val v = rec.view
            v.measure(
                View.MeasureSpec.makeMeasureSpec(widthPx, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(heightPx, View.MeasureSpec.EXACTLY),
            )
            v.layout(leftPx, topPx, leftPx + widthPx, topPx + heightPx)
        }
        return true
    }

    /* ============================================================================
     * Native Form Controls (0xA4 EditText, 0xAB SwitchCompat, 0xAC SeekBar)
     * ============================================================================ */

    private fun wireControlListeners(rec: UniversalNodeRecord) {
        when (rec.widgetOpcode) {
            NsAndroidRuntime.OP_WIDGET_INPUT -> {
                val et = rec.view as? EditText ?: return
                et.addTextChangedListener(object : TextWatcher {
                    override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
                    override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
                    override fun afterTextChanged(s: Editable?) {
                        if (rec.suppressEvents) return
                        val next = s?.toString() ?: ""
                        rec.lastText = next
                        host.emitNodeValueEvent(rec.nodeId, "textChange", next)
                    }
                })
                et.setOnEditorActionListener { _, actionId, event ->
                    val isDone = actionId == EditorInfo.IME_ACTION_DONE ||
                        actionId == EditorInfo.IME_ACTION_GO ||
                        actionId == EditorInfo.IME_ACTION_SEARCH ||
                        actionId == EditorInfo.IME_ACTION_SEND ||
                        (event != null && event.keyCode == KeyEvent.KEYCODE_ENTER && event.action == KeyEvent.ACTION_DOWN)
                    if (isDone) {
                        val current = et.text?.toString() ?: ""
                        host.emitNodeValueEvent(rec.nodeId, "returnPress", current)
                    }
                    false
                }
            }
            NsAndroidRuntime.OP_WIDGET_SWITCH -> {
                val sw = rec.view as? SwitchCompat ?: return
                applySwitchColors(sw, rec.switchOnColor, rec.switchOffColor)
                sw.setOnCheckedChangeListener { _, isChecked ->
                    if (rec.suppressEvents) return@setOnCheckedChangeListener
                    host.emitNodeValueEvent(
                        rec.nodeId,
                        "checkedChange",
                        if (isChecked) "true" else "false",
                    )
                }
            }
            NsAndroidRuntime.OP_WIDGET_SLIDER -> {
                val sb = rec.view as? SeekBar ?: return
                syncSeekBarRangeAndValue(rec, sb)
                sb.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                    override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
                        if (!fromUser || rec.suppressEvents) return
                        val steps = sb.max.coerceAtLeast(1)
                        val span = (rec.sliderMax - rec.sliderMin).coerceAtLeast(0.0001f)
                        val raw = rec.sliderMin + (progress.toFloat() / steps.toFloat()) * span
                        val value = if (rec.sliderStep > 0f) {
                            val snapped = rec.sliderMin +
                                ((raw - rec.sliderMin) / rec.sliderStep).roundToInt() * rec.sliderStep
                            snapped.coerceIn(rec.sliderMin, rec.sliderMax)
                        } else {
                            raw.coerceIn(rec.sliderMin, rec.sliderMax)
                        }
                        rec.sliderValue = value
                        val formatted = if (abs(value - value.roundToInt().toFloat()) < 0.0001f) {
                            value.roundToInt().toString()
                        } else {
                            String.format(Locale.US, "%.2f", value)
                        }
                        host.emitNodeValueEvent(rec.nodeId, "valueChange", formatted)
                    }

                    override fun onStartTrackingTouch(seekBar: SeekBar?) {}
                    override fun onStopTrackingTouch(seekBar: SeekBar?) {}
                })
            }
        }
    }

    private fun applyInputType(rec: UniversalNodeRecord, et: EditText, keyboardType: Int, secure: Boolean) {
        val selStart = et.selectionStart.coerceAtLeast(0)
        val selEnd = et.selectionEnd.coerceAtLeast(selStart)
        val baseType = when (keyboardType) {
            1 -> InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS
            2 -> InputType.TYPE_CLASS_NUMBER
            3 -> InputType.TYPE_CLASS_PHONE
            4 -> InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            5 -> InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
            else -> InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
        }
        val prevSuppress = rec.suppressEvents
        rec.suppressEvents = true
        try {
            et.inputType = if (secure) {
                if (keyboardType == 2 || keyboardType == 5) {
                    InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD
                } else {
                    InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
                }
            } else {
                baseType
            }
            et.transformationMethod = if (secure) PasswordTransformationMethod.getInstance() else null
            val len = et.text?.length ?: 0
            et.setSelection(selStart.coerceAtMost(len), selEnd.coerceAtMost(len))
        } finally {
            rec.suppressEvents = prevSuppress
        }
    }

    private fun applySwitchColors(sw: SwitchCompat, onColor: Int, offColor: Int) {
        val states = arrayOf(
            intArrayOf(android.R.attr.state_checked),
            intArrayOf(-android.R.attr.state_checked),
        )
        val trackOn = Color.argb(128, Color.red(onColor), Color.green(onColor), Color.blue(onColor))
        val trackOff = Color.argb(150, Color.red(offColor), Color.green(offColor), Color.blue(offColor))
        sw.thumbTintList = ColorStateList(states, intArrayOf(onColor, 0xFFE2E8F0.toInt()))
        sw.trackTintList = ColorStateList(states, intArrayOf(trackOn, trackOff))
    }

    private fun syncSeekBarRangeAndValue(rec: UniversalNodeRecord, sb: SeekBar) {
        val minVal = rec.sliderMin
        val maxVal = rec.sliderMax.coerceAtLeast(minVal + 0.0001f)
        val span = maxVal - minVal
        val steps = if (rec.sliderStep > 0f) {
            (span / rec.sliderStep).roundToInt().coerceIn(1, 10000)
        } else {
            1000
        }
        val clamped = rec.sliderValue.coerceIn(minVal, maxVal)
        val progress = (((clamped - minVal) / span) * steps).roundToInt().coerceIn(0, steps)
        rec.suppressEvents = true
        try {
            if (sb.max != steps) sb.max = steps
            if (sb.progress != progress) sb.progress = progress
        } finally {
            rec.suppressEvents = false
        }
    }

    private fun applyControlWidgetProp(rec: UniversalNodeRecord, op: Int, propId: Int, arg0: Int) {
        when (op) {
            NsAndroidRuntime.OP_WIDGET_INPUT -> {
                val et = rec.view as? EditText ?: return
                when (propId) {
                    INPUT_PROP_KEYBOARD_TYPE -> {
                        rec.inputKeyboardType = arg0
                        applyInputType(rec, et, rec.inputKeyboardType, rec.inputSecure)
                    }
                    INPUT_PROP_SECURE -> {
                        rec.inputSecure = arg0 != 0
                        applyInputType(rec, et, rec.inputKeyboardType, rec.inputSecure)
                    }
                    INPUT_PROP_EDITABLE -> {
                        val editable = arg0 != 0
                        et.isEnabled = editable
                        et.isFocusable = editable
                        et.isFocusableInTouchMode = editable
                        et.alpha = if (editable) rec.baseOpacity else (rec.baseOpacity * 0.55f)
                    }
                    INPUT_PROP_MAX_LENGTH -> {
                        et.filters = if (arg0 > 0) arrayOf(InputFilter.LengthFilter(arg0)) else emptyArray()
                    }
                    INPUT_PROP_FOCUS -> {
                        val imm = et.context.getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager
                        if (arg0 != 0) {
                            et.requestFocus()
                            imm?.showSoftInput(et, InputMethodManager.SHOW_IMPLICIT)
                        } else {
                            et.clearFocus()
                            imm?.hideSoftInputFromWindow(et.windowToken, 0)
                        }
                    }
                    INPUT_PROP_FONT_SIZE -> {
                        et.setTextSize(TypedValue.COMPLEX_UNIT_DIP, Float.fromBits(arg0).coerceAtLeast(1f))
                    }
                    INPUT_PROP_COLOR -> et.setTextColor(NsAndroidRuntime.rgbaToAndroidColor(arg0))
                    INPUT_PROP_HINT_COLOR -> et.setHintTextColor(NsAndroidRuntime.rgbaToAndroidColor(arg0))
                }
            }
            NsAndroidRuntime.OP_WIDGET_SWITCH -> {
                val sw = rec.view as? SwitchCompat ?: return
                when (propId) {
                    SWITCH_PROP_CHECKED -> {
                        val checked = arg0 != 0
                        if (sw.isChecked != checked) {
                            rec.suppressEvents = true
                            try {
                                sw.isChecked = checked
                            } finally {
                                rec.suppressEvents = false
                            }
                        }
                    }
                    SWITCH_PROP_ENABLED -> {
                        val enabled = arg0 != 0
                        sw.isEnabled = enabled
                        sw.alpha = if (enabled) rec.baseOpacity else (rec.baseOpacity * 0.45f)
                    }
                    SWITCH_PROP_COLOR -> {
                        rec.switchOnColor = NsAndroidRuntime.rgbaToAndroidColor(arg0)
                        applySwitchColors(sw, rec.switchOnColor, rec.switchOffColor)
                    }
                    SWITCH_PROP_OFF_COLOR -> {
                        rec.switchOffColor = NsAndroidRuntime.rgbaToAndroidColor(arg0)
                        applySwitchColors(sw, rec.switchOnColor, rec.switchOffColor)
                    }
                }
            }
            NsAndroidRuntime.OP_WIDGET_SLIDER -> {
                val sb = rec.view as? SeekBar ?: return
                when (propId) {
                    SLIDER_PROP_VALUE -> {
                        val v = Float.fromBits(arg0)
                        if (v.isFinite()) {
                            rec.sliderValue = v
                            syncSeekBarRangeAndValue(rec, sb)
                        }
                    }
                    SLIDER_PROP_MIN_VALUE -> {
                        val v = Float.fromBits(arg0)
                        if (v.isFinite()) {
                            rec.sliderMin = v
                            syncSeekBarRangeAndValue(rec, sb)
                        }
                    }
                    SLIDER_PROP_MAX_VALUE -> {
                        val v = Float.fromBits(arg0)
                        if (v.isFinite()) {
                            rec.sliderMax = v
                            syncSeekBarRangeAndValue(rec, sb)
                        }
                    }
                    SLIDER_PROP_STEP -> {
                        val v = Float.fromBits(arg0)
                        if (v.isFinite()) {
                            rec.sliderStep = v.coerceAtLeast(0f)
                            syncSeekBarRangeAndValue(rec, sb)
                        }
                    }
                    SLIDER_PROP_ENABLED -> {
                        val enabled = arg0 != 0
                        sb.isEnabled = enabled
                        sb.alpha = if (enabled) rec.baseOpacity else (rec.baseOpacity * 0.45f)
                    }
                    SLIDER_PROP_COLOR -> {
                        val tint = ColorStateList.valueOf(NsAndroidRuntime.rgbaToAndroidColor(arg0))
                        sb.progressTintList = tint
                        sb.thumbTintList = tint
                    }
                    SLIDER_PROP_TRACK_COLOR -> {
                        sb.progressBackgroundTintList = ColorStateList.valueOf(NsAndroidRuntime.rgbaToAndroidColor(arg0))
                    }
                }
            }
        }
    }

    private fun applyControlWidgetStr(rec: UniversalNodeRecord, propId: Int, value: String) {
        val et = rec.view as? EditText ?: return
        when (propId) {
            INPUT_PROP_TEXT -> {
                rec.lastText = value
                val current = et.text?.toString() ?: ""
                if (current != value) {
                    rec.suppressEvents = true
                    try {
                        et.setText(value)
                        et.setSelection(value.length)
                    } finally {
                        rec.suppressEvents = false
                    }
                }
            }
            INPUT_PROP_HINT -> et.hint = value
        }
    }

    /* ============================================================================
     * Image Source Loading (res://, data:, http(s):// via NsHttpHelper, file://)
     * ============================================================================ */

    private fun applyImageSrc(rec: UniversalNodeRecord, img: ImageView, src: String) {
        val trimmed = src.trim()
        if (trimmed.isEmpty()) {
            img.setImageDrawable(null)
            return
        }
        if (trimmed.startsWith("res://")) {
            val resName = trimmed.removePrefix("res://")
            val ctx = img.context
            val cacheKey = "${ctx.packageName}:$resName"
            val resId = resIdCache.getOrPut(cacheKey) {
                val res = ctx.resources
                val dId = res.getIdentifier(resName, "drawable", ctx.packageName)
                if (dId != 0) dId else res.getIdentifier(resName, "mipmap", ctx.packageName)
            }
            if (resId != 0) {
                val drawable = AppCompatResources.getDrawable(ctx, resId)
                if (drawable != null) {
                    img.setImageDrawable(drawable)
                } else {
                    img.setImageResource(resId)
                }
            } else {
                img.setImageDrawable(null)
            }
            return
        }
        if (trimmed.startsWith("data:")) {
            val comma = trimmed.indexOf(',')
            if (comma > 0) {
                try {
                    val b64 = trimmed.substring(comma + 1)
                    val bytes = Base64.decode(b64, Base64.DEFAULT)
                    val bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
                    if (bmp != null) {
                        img.setImageBitmap(bmp)
                    }
                } catch (err: Throwable) {
                    Log.w(NsAndroidRuntime.VERIFY_TAG, "[STD_UNIVERSAL] Failed decoding data URI image: ${err.message}")
                }
            }
            return
        }
        if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
            NsHttpHelper.fetchBytes(
                trimmed,
                15000,
                object : NsHttpBytesCallback {
                    override fun onResponse(statusCode: Int, body: ByteArray?, error: String?) {
                        if (nodes[rec.nodeId] !== rec || rec.lastImageSrc != src || body == null || body.isEmpty() || statusCode !in 200..299) {
                            return
                        }
                        try {
                            val bmp = BitmapFactory.decodeByteArray(body, 0, body.size)
                            if (bmp != null && nodes[rec.nodeId] === rec && rec.lastImageSrc == src) {
                                (rec.view as? ImageView)?.setImageBitmap(bmp)
                            }
                        } catch (_: Throwable) {
                            // Keep placeholder box cleanly
                        }
                    }
                },
            )
            return
        }
        if (trimmed.startsWith("file://") || trimmed.startsWith("/")) {
            val filePath = trimmed.removePrefix("file://")
            try {
                val bmp = BitmapFactory.decodeFile(filePath)
                if (bmp != null) {
                    img.setImageBitmap(bmp)
                }
            } catch (_: Throwable) {
                // Keep placeholder box cleanly
            }
        }
    }

    /* ============================================================================
     * Coalesced Per-Node Property Flush
     * ============================================================================ */

    private fun flushRecord(rec: UniversalNodeRecord) {
        val flags = rec.dirtyFlags
        rec.dirtyFlags = 0
        val view = rec.view

        if ((flags and DIRTY_PADDING) != 0) {
            val target = rec.scrollContent ?: view
            if (rec.scrollContent != null) {
                target.setPadding(rec.padLeftPx, rec.padTopPx, rec.padRightPx, rec.padBottomPx)
                view.setPadding(rec.borderLeftPx, rec.borderTopPx, rec.borderRightPx, rec.borderBottomPx)
            } else {
                view.setPadding(
                    rec.padLeftPx + rec.borderLeftPx,
                    rec.padTopPx + rec.borderTopPx,
                    rec.padRightPx + rec.borderRightPx,
                    rec.padBottomPx + rec.borderBottomPx,
                )
            }
        }

        if ((flags and DIRTY_BG) != 0) {
            applyBackgroundAndBorder(rec, view)
        }

        if ((flags and DIRTY_FONT) != 0) {
            val tv = view as? TextView
            if (tv != null) {
                val tf = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    Typeface.create(Typeface.DEFAULT, rec.fontWeight, false)
                } else if (rec.fontWeight >= 600) {
                    Typeface.DEFAULT_BOLD
                } else {
                    Typeface.DEFAULT
                }
                tv.typeface = tf
            }
        }

        if ((flags and DIRTY_LP) != 0) {
            syncLayoutParamsToParent(rec, view)
        }
    }

    private fun applyBackgroundAndBorder(rec: UniversalNodeRecord, view: View) {
        val bL = rec.borderLeftPx
        val bT = rec.borderTopPx
        val bR = rec.borderRightPx
        val bB = rec.borderBottomPx
        val hasBorder = bL > 0 || bT > 0 || bR > 0 || bB > 0
        val hasRadius = rec.radiusTLPx > 0f || rec.radiusTRPx > 0f || rec.radiusBRPx > 0f || rec.radiusBLPx > 0f
        val gradColors = rec.bgGradientColors

        if (!hasBorder && !hasRadius && gradColors == null) {
            rec.bgDrawable = null
            rec.hasLayerBorder = false
            rec.borderLayerDrawable = null
            rec.borderOuterDrawable = null
            rec.borderInnerDrawable = null
            rec.borderHasGradient = false
            if (rec.bgColorArgb != 0) {
                view.setBackgroundColor(rec.bgColorArgb)
                rec.hasBgApplied = true
            } else if (rec.hasBgApplied) {
                view.background = null
                rec.hasBgApplied = false
            }
            return
        }

        val uniformBorder = bL == bT && bT == bR && bR == bB
        if (!hasBorder || uniformBorder) {
            rec.borderLayerDrawable = null
            rec.borderOuterDrawable = null
            rec.borderInnerDrawable = null
            rec.borderHasGradient = false
            val gd = if (gradColors != null) {
                GradientDrawable(rec.bgGradientOrientation, gradColors).also { rec.bgDrawable = it }
            } else {
                (rec.bgDrawable ?: GradientDrawable().also { rec.bgDrawable = it }).also {
                    it.setColor(rec.bgColorArgb)
                }
            }
            applyCornerRadii(gd, rec)
            if (hasBorder) {
                gd.setStroke(bL, rec.borderColorArgb)
            } else {
                gd.setStroke(0, 0)
            }
            if (rec.hasLayerBorder || view.background !== gd) {
                rec.hasLayerBorder = false
                view.background = gd
            }
            if (hasRadius && view is ImageView) {
                view.clipToOutline = true
            }
            rec.hasBgApplied = true
            return
        }

        // Asymmetric per-edge borders: reuse cached LayerDrawable + GradientDrawables in place
        // when solid-color topology hasn't changed.
        val cachedLayer = rec.borderLayerDrawable
        val cachedOuter = rec.borderOuterDrawable
        val cachedInner = rec.borderInnerDrawable
        if (gradColors == null && !rec.borderHasGradient && cachedLayer != null && cachedOuter != null && cachedInner != null) {
            cachedOuter.setColor(rec.borderColorArgb)
            applyCornerRadii(cachedOuter, rec)
            cachedInner.setColor(rec.bgColorArgb)
            if (hasRadius) {
                val rTL = (rec.radiusTLPx - max(bL, bT)).coerceAtLeast(0f)
                val rTR = (rec.radiusTRPx - max(bR, bT)).coerceAtLeast(0f)
                val rBR = (rec.radiusBRPx - max(bR, bB)).coerceAtLeast(0f)
                val rBL = (rec.radiusBLPx - max(bL, bB)).coerceAtLeast(0f)
                cachedInner.cornerRadii = floatArrayOf(rTL, rTL, rTR, rTR, rBR, rBR, rBL, rBL)
            } else {
                cachedInner.cornerRadius = 0f
            }
            cachedLayer.setLayerInset(1, bL, bT, bR, bB)
            if (view.background !== cachedLayer) {
                view.background = cachedLayer
            } else {
                cachedLayer.invalidateSelf()
            }
            rec.hasLayerBorder = true
            rec.hasBgApplied = true
            return
        }

        val borderFill = GradientDrawable().apply {
            setColor(rec.borderColorArgb)
            applyCornerRadii(this, rec)
        }
        val innerFill = if (gradColors != null) {
            GradientDrawable(rec.bgGradientOrientation, gradColors)
        } else {
            GradientDrawable().apply { setColor(rec.bgColorArgb) }
        }
        if (hasRadius) {
            val rTL = (rec.radiusTLPx - max(bL, bT)).coerceAtLeast(0f)
            val rTR = (rec.radiusTRPx - max(bR, bT)).coerceAtLeast(0f)
            val rBR = (rec.radiusBRPx - max(bR, bB)).coerceAtLeast(0f)
            val rBL = (rec.radiusBLPx - max(bL, bB)).coerceAtLeast(0f)
            innerFill.cornerRadii = floatArrayOf(rTL, rTL, rTR, rTR, rBR, rBR, rBL, rBL)
        }
        val layerDrawable = LayerDrawable(arrayOf<Drawable>(borderFill, innerFill))
        layerDrawable.setLayerInset(1, bL, bT, bR, bB)
        rec.bgDrawable = null
        rec.borderLayerDrawable = layerDrawable
        rec.borderOuterDrawable = borderFill
        rec.borderInnerDrawable = innerFill
        rec.borderHasGradient = gradColors != null
        rec.hasLayerBorder = true
        rec.hasBgApplied = true
        view.background = layerDrawable
    }

    private fun applyCornerRadii(gd: GradientDrawable, rec: UniversalNodeRecord) {
        val tl = rec.radiusTLPx
        val tr = rec.radiusTRPx
        val br = rec.radiusBRPx
        val bl = rec.radiusBLPx
        if (tl == tr && tr == br && br == bl) {
            gd.cornerRadius = tl
        } else {
            gd.cornerRadii = floatArrayOf(tl, tl, tr, tr, br, br, bl, bl)
        }
    }

    private fun syncLayoutParamsToParent(rec: UniversalNodeRecord, view: View) {
        val parent = view.parent
        if (parent is NsLegacyLayoutGroup) {
            parent.applyUniversalChildParams(
                child = view,
                widthPx = rec.widthPx,
                heightPx = rec.heightPx,
                widthPercent = rec.widthPercent,
                heightPercent = rec.heightPercent,
                marginLeftPx = rec.marginLeftPx,
                marginTopPx = rec.marginTopPx,
                marginRightPx = rec.marginRightPx,
                marginBottomPx = rec.marginBottomPx,
                minWidthPx = rec.minWidthPx,
                minHeightPx = rec.minHeightPx,
                aspectRatio = rec.aspectRatio,
                positionAbsolute = rec.positionAbsolute,
                insetLeftPx = rec.insetLeftPx,
                insetTopPx = rec.insetTopPx,
                insetRightPx = rec.insetRightPx,
                insetBottomPx = rec.insetBottomPx,
                hasMaxSize = rec.hasMaxSize,
                maxWidthPx = rec.maxWidthPx,
                maxHeightPx = rec.maxHeightPx,
                maxWidthPercent = rec.maxWidthPercent,
                maxHeightPercent = rec.maxHeightPercent,
                hasGridCell = rec.hasGridCell && parent is NsGridLayout,
                explicitGridRow = rec.explicitGridRow,
                explicitGridCol = rec.explicitGridCol,
                gridRowSpan = rec.gridRowSpan,
                gridColSpan = rec.gridColSpan,
                hasFlexItem = rec.hasFlexItem && parent is NsFlexboxLayout,
                flexGrow = rec.flexGrow,
                flexShrink = rec.flexShrink,
                flexAlignSelf = rec.flexAlignSelf,
                flexBasisPx = rec.flexBasisPx,
                flexBasisPercent = rec.flexBasisPercent,
            )
            return
        }

        if (parent is ViewGroup) {
            // Preserve MATCH_PARENT on the Activity root node AND Fragment-hosted subtree roots
            // inside FrameLayout containers (NsRootContainer / NsFragmentRootView) so pages always
            // fill their host viewport cleanly (matching NsMasonBackend).
            if ((rec.nodeId == rootNodeId || host.isSubtreeRoot(rec.nodeId)) &&
                parent is FrameLayout &&
                parent !is ScrollView &&
                parent !is HorizontalScrollView
            ) {
                val existing = view.layoutParams
                if (existing !is FrameLayout.LayoutParams ||
                    existing.width != ViewGroup.LayoutParams.MATCH_PARENT ||
                    existing.height != ViewGroup.LayoutParams.MATCH_PARENT
                ) {
                    view.layoutParams = FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT,
                    )
                }
                return
            }

            val targetW = when {
                rec.widthPercent >= 0.999f -> ViewGroup.LayoutParams.MATCH_PARENT
                rec.positionAbsolute &&
                    rec.insetLeftPx != Int.MIN_VALUE &&
                    rec.insetRightPx != Int.MIN_VALUE &&
                    rec.widthPx == ViewGroup.LayoutParams.WRAP_CONTENT -> ViewGroup.LayoutParams.MATCH_PARENT
                else -> rec.widthPx
            }
            val targetH = when {
                rec.heightPercent >= 0.999f -> ViewGroup.LayoutParams.MATCH_PARENT
                rec.positionAbsolute &&
                    rec.insetTopPx != Int.MIN_VALUE &&
                    rec.insetBottomPx != Int.MIN_VALUE &&
                    rec.heightPx == ViewGroup.LayoutParams.WRAP_CONTENT -> ViewGroup.LayoutParams.MATCH_PARENT
                else -> rec.heightPx
            }

            val existing = view.layoutParams
            val lp = if (existing is ViewGroup.MarginLayoutParams) {
                existing
            } else {
                FrameLayout.LayoutParams(targetW, targetH)
            }
            val changed = lp.width != targetW ||
                lp.height != targetH ||
                lp.leftMargin != rec.marginLeftPx ||
                lp.topMargin != rec.marginTopPx ||
                lp.rightMargin != rec.marginRightPx ||
                lp.bottomMargin != rec.marginBottomPx ||
                existing !== lp
            if (changed) {
                lp.width = targetW
                lp.height = targetH
                lp.setMargins(rec.marginLeftPx, rec.marginTopPx, rec.marginRightPx, rec.marginBottomPx)
                view.layoutParams = lp
            }
            if (rec.minWidthPx > 0) view.minimumWidth = rec.minWidthPx
            if (rec.minHeightPx > 0) view.minimumHeight = rec.minHeightPx
        }
    }

    /* ============================================================================
     * CSS Parsing Helpers (grid-column/row, border, border-radius, background, shadow)
     * ============================================================================ */

    /**
     * Parses CSS `grid-column` / `grid-row` values into `(explicit0BasedStartOrNeg1, span)`:
     * - `"1 / 3"` -> `(0, 2)`
     * - `"2 / 4"` -> `(1, 2)`
     * - `"1 / span 2"` -> `(0, 2)`
     * - `"span 2"` -> `(-1, 2)`
     * - `"2"` -> `(1, 1)`
     * - `"1 / -1"` -> `(0, 64)` (clamped by `NsGridLayout` to track count)
     */
    private fun parseCssGridPlacement(raw: String): Pair<Int, Int> {
        val s = raw.trim().lowercase(Locale.US)
        if (s.isEmpty() || s == "auto") return -1 to 1
        val slash = s.indexOf('/')
        if (slash >= 0) {
            val left = s.substring(0, slash).trim()
            val right = s.substring(slash + 1).trim()
            val startLine = left.toIntOrNull()
            val start0 = if (startLine != null && startLine >= 1) startLine - 1 else -1
            val span = when {
                right.startsWith("span") -> {
                    right.removePrefix("span").trim().toIntOrNull()?.coerceAtLeast(1) ?: 1
                }
                else -> {
                    val endLine = right.toIntOrNull()
                    when {
                        endLine == null -> 1
                        endLine < 0 -> 64 // e.g. 1 / -1 spans to end of grid
                        startLine != null && endLine > startLine -> endLine - startLine
                        else -> 1
                    }
                }
            }
            return start0 to span
        }
        if (s.startsWith("span")) {
            val span = s.removePrefix("span").trim().toIntOrNull()?.coerceAtLeast(1) ?: 1
            return -1 to span
        }
        val line = s.toIntOrNull()
        return if (line != null && line >= 1) (line - 1) to 1 else -1 to 1
    }

    private fun applyBoxShadowElevation(view: View, raw: String, d: Float) {
        val s = raw.trim().lowercase(Locale.US)
        if (s.isEmpty() || s == "none") {
            view.elevation = 0f
            return
        }
        // Extract first numeric tokens: offsetX offsetY [blurRadius]
        val nums = ArrayList<Float>(4)
        for (tok in s.split(Regex("\\s+"))) {
            if (tok.startsWith("rgb") || tok.startsWith("#") || tok == "inset") break
            val v = tok.removeSuffix("px").removeSuffix("dp").removeSuffix("dip").toFloatOrNull()
            if (v != null) nums.add(abs(v))
        }
        val blur = nums.getOrNull(2) ?: nums.getOrNull(1) ?: 4f
        val elevDp = (blur * 0.25f).coerceIn(0f, 10f)
        view.elevation = elevDp * d
    }

    private fun applyCssBorderRadiusString(rec: UniversalNodeRecord, raw: String, d: Float, inBatch: Boolean) {
        val vals = raw.trim().split(Regex("\\s+")).mapNotNull { tok ->
            tok.removeSuffix("px").removeSuffix("dp").removeSuffix("dip").toFloatOrNull()
        }
        if (vals.isEmpty()) return
        when (vals.size) {
            1 -> {
                val px = vals[0].coerceAtLeast(0f) * d
                rec.radiusTLPx = px; rec.radiusTRPx = px; rec.radiusBRPx = px; rec.radiusBLPx = px
            }
            2 -> {
                val a = vals[0].coerceAtLeast(0f) * d
                val b = vals[1].coerceAtLeast(0f) * d
                rec.radiusTLPx = a; rec.radiusTRPx = b; rec.radiusBRPx = a; rec.radiusBLPx = b
            }
            3 -> {
                val a = vals[0].coerceAtLeast(0f) * d
                val b = vals[1].coerceAtLeast(0f) * d
                val c = vals[2].coerceAtLeast(0f) * d
                rec.radiusTLPx = a; rec.radiusTRPx = b; rec.radiusBRPx = c; rec.radiusBLPx = b
            }
            else -> {
                rec.radiusTLPx = vals[0].coerceAtLeast(0f) * d
                rec.radiusTRPx = vals[1].coerceAtLeast(0f) * d
                rec.radiusBRPx = vals[2].coerceAtLeast(0f) * d
                rec.radiusBLPx = vals[3].coerceAtLeast(0f) * d
            }
        }
        markDirty(rec, DIRTY_BG, inBatch)
    }

    private fun applyCssBorderString(rec: UniversalNodeRecord, raw: String, d: Float, inBatch: Boolean) {
        val s = raw.trim()
        if (s.equals("none", ignoreCase = true)) {
            rec.borderLeftPx = 0; rec.borderTopPx = 0; rec.borderRightPx = 0; rec.borderBottomPx = 0
            markDirty(rec, DIRTY_BG or DIRTY_PADDING, inBatch)
            return
        }
        for (part in splitTopLevelSpaces(s)) {
            val col = parseCssColorArgb(part)
            if (col != null) {
                rec.borderColorArgb = col
                continue
            }
            val w = part.removeSuffix("px").removeSuffix("dp").removeSuffix("dip").toFloatOrNull()
            if (w != null && w >= 0f) {
                val px = toBorderPx(w, d)
                rec.borderLeftPx = px; rec.borderTopPx = px; rec.borderRightPx = px; rec.borderBottomPx = px
            }
        }
        markDirty(rec, DIRTY_BG or DIRTY_PADDING, inBatch)
    }

    private fun applyCssBackgroundString(rec: UniversalNodeRecord, raw: String, inBatch: Boolean) {
        val s = raw.trim()
        if (s.isEmpty() || s.equals("none", ignoreCase = true) || s.equals("transparent", ignoreCase = true)) {
            rec.bgGradientColors = null
            rec.bgColorArgb = 0
            markDirty(rec, DIRTY_BG, inBatch)
            return
        }
        val solid = parseCssColorArgb(s)
        if (solid != null) {
            rec.bgGradientColors = null
            rec.bgColorArgb = solid
            markDirty(rec, DIRTY_BG, inBatch)
            return
        }
        if (s.startsWith("linear-gradient(", ignoreCase = true) && s.endsWith(")")) {
            val inner = s.substring(16, s.length - 1)
            val parts = splitTopLevelCommas(inner)
            if (parts.size >= 2) {
                var orientation = GradientDrawable.Orientation.TOP_BOTTOM
                var colorStartIdx = 0
                val first = parts[0].trim().lowercase(Locale.US)
                if (first.startsWith("to ") || first.endsWith("deg")) {
                    orientation = parseGradientOrientation(first)
                    colorStartIdx = 1
                }
                val colors = ArrayList<Int>(parts.size)
                for (i in colorStartIdx until parts.size) {
                    val stopTok = splitTopLevelSpaces(parts[i].trim()).firstOrNull() ?: continue
                    parseCssColorArgb(stopTok)?.let { colors.add(it) }
                }
                if (colors.size >= 2) {
                    rec.bgGradientOrientation = orientation
                    rec.bgGradientColors = colors.toIntArray()
                    markDirty(rec, DIRTY_BG, inBatch)
                }
            }
        }
    }

    private fun splitTopLevelCommas(input: String): List<String> {
        val out = ArrayList<String>()
        val cur = StringBuilder()
        var depth = 0
        for (ch in input) {
            if (ch == '(') {
                depth++
                cur.append(ch)
            } else if (ch == ')') {
                if (depth > 0) depth--
                cur.append(ch)
            } else if (ch == ',' && depth == 0) {
                out.add(cur.toString())
                cur.setLength(0)
            } else {
                cur.append(ch)
            }
        }
        if (cur.isNotEmpty()) out.add(cur.toString())
        return out
    }

    private fun splitTopLevelSpaces(input: String): List<String> {
        val out = ArrayList<String>()
        val cur = StringBuilder()
        var depth = 0
        for (ch in input) {
            if (ch == '(') {
                depth++
                cur.append(ch)
            } else if (ch == ')') {
                if (depth > 0) depth--
                cur.append(ch)
            } else if (ch.isWhitespace() && depth == 0) {
                if (cur.isNotEmpty()) {
                    out.add(cur.toString())
                    cur.setLength(0)
                }
            } else {
                cur.append(ch)
            }
        }
        if (cur.isNotEmpty()) out.add(cur.toString())
        return out
    }

    private fun parseGradientOrientation(dir: String): GradientDrawable.Orientation = when {
        dir == "to right" || dir == "90deg" -> GradientDrawable.Orientation.LEFT_RIGHT
        dir == "to left" || dir == "270deg" -> GradientDrawable.Orientation.RIGHT_LEFT
        dir == "to top" || dir == "0deg" -> GradientDrawable.Orientation.BOTTOM_TOP
        dir == "to bottom right" || dir == "135deg" -> GradientDrawable.Orientation.TL_BR
        dir == "to bottom left" || dir == "225deg" -> GradientDrawable.Orientation.TR_BL
        dir == "to top right" || dir == "45deg" -> GradientDrawable.Orientation.BL_TR
        dir == "to top left" || dir == "315deg" -> GradientDrawable.Orientation.BR_TL
        else -> GradientDrawable.Orientation.TOP_BOTTOM
    }

    private fun parseCssColorArgb(raw: String): Int? {
        val s = raw.trim().lowercase(Locale.US)
        if (s.isEmpty()) return null
        if (s == "transparent") return 0
        if (s.startsWith("#")) {
            val hex = s.substring(1)
            return when (hex.length) {
                3 -> {
                    val r = hex[0].digitToIntOrNull(16) ?: return null
                    val g = hex[1].digitToIntOrNull(16) ?: return null
                    val b = hex[2].digitToIntOrNull(16) ?: return null
                    Color.rgb(r * 17, g * 17, b * 17)
                }
                6 -> {
                    val rgb = hex.toIntOrNull(16) ?: return null
                    (0xFF shl 24) or rgb
                }
                8 -> {
                    val rgba = hex.toLongOrNull(16)?.toInt() ?: return null
                    NsAndroidRuntime.rgbaToAndroidColor(rgba)
                }
                else -> null
            }
        }
        if (s.startsWith("rgb(") || s.startsWith("rgba(")) {
            val open = s.indexOf('(')
            val close = s.lastIndexOf(')')
            if (open > 0 && close > open) {
                val nums = s.substring(open + 1, close).split(',').map { it.trim() }
                if (nums.size >= 3) {
                    val r = nums[0].toIntOrNull()?.coerceIn(0, 255) ?: return null
                    val g = nums[1].toIntOrNull()?.coerceIn(0, 255) ?: return null
                    val b = nums[2].toIntOrNull()?.coerceIn(0, 255) ?: return null
                    val a = if (nums.size >= 4) {
                        ((nums[3].toFloatOrNull() ?: 1f) * 255f).roundToInt().coerceIn(0, 255)
                    } else {
                        255
                    }
                    return Color.argb(a, r, g, b)
                }
            }
        }
        return when (s) {
            "black" -> Color.BLACK
            "white" -> Color.WHITE
            "red" -> Color.RED
            "green" -> 0xFF008000.toInt()
            "blue" -> Color.BLUE
            "gray", "grey" -> Color.GRAY
            "yellow" -> Color.YELLOW
            "cyan", "aqua" -> Color.CYAN
            "magenta", "fuchsia" -> Color.MAGENTA
            else -> null
        }
    }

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
