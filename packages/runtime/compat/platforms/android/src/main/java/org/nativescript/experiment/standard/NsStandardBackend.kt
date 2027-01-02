package org.nativescript.experiment.standard

import android.annotation.SuppressLint
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.LayerDrawable
import android.os.Build
import android.text.Editable
import android.text.InputFilter
import android.text.InputType
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.TextUtils
import android.text.TextWatcher
import android.text.method.KeyListener
import android.text.method.PasswordTransformationMethod
import android.text.style.AbsoluteSizeSpan
import android.text.style.ForegroundColorSpan
import android.text.style.StyleSpan
import android.util.Base64
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.ViewOutlineProvider
import android.view.inputmethod.EditorInfo
import org.json.JSONArray
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.SeekBar
import android.widget.TextView
import androidx.appcompat.content.res.AppCompatResources
import androidx.appcompat.widget.SearchView
import androidx.appcompat.widget.SwitchCompat
import org.nativescript.experiment.NodeTable
import org.nativescript.experiment.NsAbsoluteLayout
import org.nativescript.experiment.NsAndroidRuntime
import org.nativescript.experiment.NsBackendHost
import org.nativescript.experiment.NsBackendIds
import org.nativescript.experiment.NsBackendVerifyResult
import org.nativescript.experiment.NsContentView
import org.nativescript.experiment.NsDirectRectBackend
import org.nativescript.experiment.NsDockLayout
import org.nativescript.experiment.NsFlexboxLayout
import org.nativescript.experiment.NsGridLayout
import org.nativescript.experiment.NsHostOpBackend
import org.nativescript.experiment.NsHorizontalScrollView
import org.nativescript.experiment.NsHttpHelper
import org.nativescript.experiment.NsLayoutBackend
import org.nativescript.experiment.NsLayoutOpBackend
import org.nativescript.experiment.NsLegacyLayoutGroup
import org.nativescript.experiment.NsLegacyLayoutParams
import org.nativescript.experiment.NsNodeSnapshot
import org.nativescript.experiment.NsRect
import org.nativescript.experiment.NsRootLayoutBackend
import org.nativescript.experiment.NsStackLayout
import org.nativescript.experiment.NsVerticalScrollView
import org.nativescript.experiment.NsWidgetOpBackend
import org.nativescript.experiment.NsWrapLayout
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.abs
import kotlin.math.max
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

        // Layout F32 unit values (0=dip, 1=percent(0..1), 2=auto, 3=px)
        private const val UNIT_DIP = 0
        private const val UNIT_PERCENT = 1
        private const val UNIT_AUTO = 2
        private const val UNIT_PX = 3

        // Layout F32 prop IDs
        private const val PROP_WIDTH = 1
        private const val PROP_HEIGHT = 2
        private const val PROP_MIN_WIDTH = 3
        private const val PROP_MIN_HEIGHT = 4
        private const val PROP_MARGIN_LEFT = 5
        private const val PROP_MARGIN_TOP = 6
        private const val PROP_MARGIN_RIGHT = 7
        private const val PROP_MARGIN_BOTTOM = 8
        private const val PROP_PADDING_LEFT = 9
        private const val PROP_PADDING_TOP = 10
        private const val PROP_PADDING_RIGHT = 11
        private const val PROP_PADDING_BOTTOM = 12
        private const val PROP_FLEX_GROW = 13
        private const val PROP_FLEX_SHRINK = 14
        private const val PROP_FLEX_BASIS = 15
        private const val PROP_ABS_LEFT = 16
        private const val PROP_ABS_TOP = 17
        private const val PROP_WRAP_ITEM_WIDTH = 18
        private const val PROP_WRAP_ITEM_HEIGHT = 19
        private const val PROP_BORDER_WIDTH = 20
        private const val PROP_BORDER_RADIUS = 21
        private const val PROP_ROTATE = 22
        private const val PROP_SCALE_X = 23
        private const val PROP_SCALE_Y = 24
        private const val PROP_TRANSLATE_X = 25
        private const val PROP_TRANSLATE_Y = 26
        private const val PROP_ELEVATION = 27
        private const val PROP_MAX_WIDTH = 28
        private const val PROP_MAX_HEIGHT = 29

        // Layout Edges F32 prop IDs (edgeMask bit0=L/TL, bit1=T/TR, bit2=R/BR, bit3=B/BL, 0x0F=all)
        private const val EDGES_MARGIN = 5
        private const val EDGES_PADDING = 9
        private const val EDGES_BORDER_WIDTH = 20
        private const val EDGES_BORDER_RADIUS = 21

        // Layout I32 prop IDs
        private const val PROP_HORIZONTAL_ALIGNMENT = 30
        private const val PROP_VERTICAL_ALIGNMENT = 31
        private const val PROP_ORIENTATION = 32
        private const val PROP_GRID_ROW = 33
        private const val PROP_GRID_COL = 34
        private const val PROP_GRID_ROW_SPAN = 35
        private const val PROP_GRID_COL_SPAN = 36
        private const val PROP_DOCK = 37
        private const val PROP_STRETCH_LAST_CHILD = 38
        private const val PROP_FLEX_DIRECTION = 39
        private const val PROP_FLEX_WRAP = 40
        private const val PROP_JUSTIFY_CONTENT = 41
        private const val PROP_ALIGN_ITEMS = 42
        private const val PROP_ALIGN_CONTENT = 43
        private const val PROP_ALIGN_SELF = 44
        private const val PROP_FLEX_ORDER = 45
        private const val PROP_FLEX_WRAP_BEFORE = 46
        private const val PROP_BORDER_COLOR = 47
        private const val PROP_IS_ENABLED = 48
        private const val PROP_CLIP_TO_OUTLINE = 49
        private const val PROP_GRID_ROW_COL_PACKED = 50
        private const val PROP_BORDER_COLOR_LEFT = 51
        private const val PROP_BORDER_COLOR_TOP = 52
        private const val PROP_BORDER_COLOR_RIGHT = 53
        private const val PROP_BORDER_COLOR_BOTTOM = 54

        // Widget prop IDs (0xB0..0xC2)
        private const val WPROP_TEXT = 1
        private const val WPROP_TEXT_COLOR = 2
        private const val WPROP_FONT_SIZE = 3
        private const val WPROP_FONT_WEIGHT = 4
        private const val WPROP_FONT_STYLE = 5
        private const val WPROP_TEXT_ALIGNMENT = 6
        private const val WPROP_TEXT_WRAP = 7
        private const val WPROP_MAX_LINES = 8
        private const val WPROP_GRID_ROWS_SPEC = 9
        private const val WPROP_GRID_COLS_SPEC = 10
        private const val WPROP_FONT_FAMILY = 11
        private const val WPROP_TAP_ENABLED = 12
        private const val WPROP_LETTER_SPACING = 14
        private const val WPROP_LINE_HEIGHT = 15
        private const val WPROP_TEXT_DECORATION = 16
        private const val WPROP_TEXT_TRANSFORM = 17
        private const val WPROP_SCROLL_ORIENTATION = 18
        private const val WPROP_IMAGE_SRC = 19
        private const val WPROP_IMAGE_STRETCH = 20
        private const val WPROP_IMAGE_TINT_COLOR = 21
        private const val WPROP_SCROLL_BAR_VISIBLE = 22
        private const val WPROP_INCLUDE_FONT_PADDING = 23
        private const val WPROP_LINE_SPACING_EXTRA = 24
        private const val WPROP_ELLIPSIZE = 25
        private const val WPROP_FORMATTED_TEXT = 26
        private const val WPROP_HINT = 28
        private const val WPROP_HINT_COLOR = 29
        private const val WPROP_SECURE = 30
        private const val WPROP_KEYBOARD_TYPE = 31
        private const val WPROP_EDITABLE = 32
        private const val WPROP_MAX_LENGTH = 33
        private const val WPROP_RETURN_KEY_TYPE = 34
        private const val WPROP_CHECKED = 35
        private const val WPROP_OFF_BACKGROUND_COLOR = 36
        private const val WPROP_SLIDER_VALUE = 37
        private const val WPROP_SLIDER_MIN = 38
        private const val WPROP_SLIDER_MAX = 39
        private const val WPROP_BUSY = 40
        private const val WPROP_SCROLL_LISTENER_ENABLED = 41
        private const val WPROP_SCROLL_TO = 42
        private const val WPROP_TEXT_FIELD_BG_COLOR = 43
        private const val WPROP_FORMATTED_SPANS_JSON = 44
        private const val WPROP_COLOR_TINT = 45

        // Shared `res://` -> Android resource ID cache across all Image nodes
        private val resIdCache = ConcurrentHashMap<String, Int>()

        // Per-node coalesced dirty bitmask
        private const val DIRTY_LP = 1 shl 0
        private const val DIRTY_PADDING = 1 shl 1
        private const val DIRTY_BG = 1 shl 2
        private const val DIRTY_FONT = 1 shl 3
        private const val DIRTY_TEXT = 1 shl 4
        private const val DIRTY_IMAGE = 1 shl 5

        private const val DEFAULT_BORDER_COLOR = 0xFF000000.toInt()
    }

    private class StandardNodeRecord(
        val nodeId: Int,
        val widgetOpcode: Int,
        var view: View,
    ) {
        var dirtyFlags: Int = 0
        var hasCustomLp: Boolean = false
        var hasMaxSize: Boolean = false
        var hasGridCell: Boolean = false
        var hasDock: Boolean = false
        var hasAbsPos: Boolean = false
        var hasFlexItem: Boolean = false

        // LayoutParams fields (pixels / fractions)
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
        var horizontalAlignment: Int = NsLegacyLayoutParams.ALIGN_STRETCH
        var verticalAlignment: Int = NsLegacyLayoutParams.ALIGN_STRETCH

        // Padding (px)
        var padLeftPx: Int = 0
        var padTopPx: Int = 0
        var padRightPx: Int = 0
        var padBottomPx: Int = 0

        // Container child-attached params
        var gridRow: Int = 0
        var gridCol: Int = 0
        var gridRowSpan: Int = 1
        var gridColSpan: Int = 1
        var dock: Int = NsLegacyLayoutParams.DOCK_LEFT
        var absLeftPx: Int = 0
        var absTopPx: Int = 0
        var flexGrow: Float = 0f
        var flexShrink: Float = 1f
        var flexBasisPx: Int = -1
        var flexBasisPercent: Float = -1f
        var flexAlignSelf: Int = NsLegacyLayoutParams.ALIGN_SELF_AUTO
        var flexOrder: Int = 1
        var flexWrapBefore: Boolean = false

        // Background & Border state
        var bgColorArgb: Int = 0
        var hasBgApplied: Boolean = false
        var borderLeftPx: Int = 0
        var borderTopPx: Int = 0
        var borderRightPx: Int = 0
        var borderBottomPx: Int = 0
        var borderColorLeft: Int = DEFAULT_BORDER_COLOR
        var borderColorTop: Int = DEFAULT_BORDER_COLOR
        var borderColorRight: Int = DEFAULT_BORDER_COLOR
        var borderColorBottom: Int = DEFAULT_BORDER_COLOR
        var radiusTLPx: Float = 0f
        var radiusTRPx: Float = 0f
        var radiusBRPx: Float = 0f
        var radiusBLPx: Float = 0f
        var bgDrawable: GradientDrawable? = null
        var hasLayerBorder: Boolean = false
        var borderLayerDrawable: LayerDrawable? = null
        var borderEdgeDrawables: Array<GradientDrawable>? = null
        var borderInnerDrawable: GradientDrawable? = null
        var borderTopologyKey: Int = 0

        // Text / Font / Image / Scroll / Form Control / Hosting state
        var rawText: String? = null
        var textTransform: Int = 0
        var fontBold: Boolean = false
        var fontItalic: Boolean = false
        var fontFamily: String? = null
        var maxLines: Int = 0
        var ellipsize: TextUtils.TruncateAt? = null
        var lastImageSrc: String? = null
        var scrollOrientation: Int = NsLegacyLayoutParams.ORIENTATION_VERTICAL
        var scrollBarIndicatorVisible: Boolean = true
        var scrollListenerEnabled: Boolean = false
        var tapEnabled: Boolean = false
        var suppressEvents: Boolean = false
        var inputKeyboardType: Int = 0
        var inputSecure: Boolean = false
        var savedKeyListener: KeyListener? = null
        var textWatcher: TextWatcher? = null
        var switchOnColor: Int = 0xFF009688.toInt()
        var switchOffColor: Int = 0xFF9E9E9E.toInt()
        var hasSwitchOnColor: Boolean = false
        var hasSwitchOffColor: Boolean = false
        var sliderMin: Float = 0f
        var sliderMax: Float = 100f
        var sliderValue: Float = 0f
        var cachedSearchTextView: TextView? = null
        var searchedTextViewLookupDone: Boolean = false
        var adoptedView: View? = null
        var placeholderView: View? = null
    }

    override val backendId: Int = NsBackendIds.BACKEND_STANDARD
    override val backendName: String = "standard"
    override val defaultPriority: Int = 100

    private lateinit var host: NsBackendHost
    private lateinit var universal: NsStandardUniversalAdapter
    private val nodes = NodeTable<StandardNodeRecord>(1024)
    private val dirtyNodes = ArrayList<StandardNodeRecord>(64)

    @Volatile
    private var inBatch: Boolean = false

    @Volatile
    private var layoutDirty: Boolean = false

    private var cachedId: Int = 0
    private var cachedRec: StandardNodeRecord? = null

    override fun initialize(host: NsBackendHost) {
        this.host = host
        this.universal = NsStandardUniversalAdapter(host, backendName)
    }

    private fun lookup(id: Int): StandardNodeRecord? {
        if (id == cachedId && cachedRec != null) return cachedRec
        val rec = nodes[id]
        cachedId = id
        cachedRec = rec
        return rec
    }

    private fun markDirty(rec: StandardNodeRecord, flag: Int, inBatch: Boolean) {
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
                flushRecord(rec)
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
        val ctx = host.getContext()
        val subtype = flags ushr 8

        val view: View = when (op) {
            OP_CONTENT_VIEW -> NsContentView(ctx)
            OP_STACK_LAYOUT -> NsStackLayout(ctx).also { stack ->
                if (subtype == NsLegacyLayoutParams.ORIENTATION_HORIZONTAL) {
                    stack.setOrientation(NsLegacyLayoutParams.ORIENTATION_HORIZONTAL)
                }
            }
            OP_GRID_LAYOUT -> NsGridLayout(ctx)
            OP_FLEXBOX_LAYOUT -> NsFlexboxLayout(ctx)
            OP_DOCK_LAYOUT -> NsDockLayout(ctx)
            OP_WRAP_LAYOUT -> NsWrapLayout(ctx)
            OP_ABSOLUTE_LAYOUT -> NsAbsoluteLayout(ctx)
            OP_SCROLL_VIEW -> {
                if (subtype == NsLegacyLayoutParams.ORIENTATION_HORIZONTAL) {
                    NsHorizontalScrollView(ctx)
                } else {
                    NsVerticalScrollView(ctx)
                }
            }
            OP_LABEL -> TextView(ctx).apply {
                isSingleLine = true
                ellipsize = null
                gravity = Gravity.START or Gravity.CENTER_VERTICAL
                includeFontPadding = true
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            }
            OP_BUTTON -> Button(ctx)
            OP_IMAGE -> ImageView(ctx).apply {
                scaleType = ImageView.ScaleType.FIT_CENTER
            }
            OP_VIEW_HOST -> NsContentView(ctx)
            OP_TEXT_FIELD -> EditText(ctx).apply {
                isSingleLine = true
                gravity = Gravity.CENTER_VERTICAL or Gravity.START
                imeOptions = EditorInfo.IME_ACTION_DONE
            }
            OP_TEXT_VIEW -> EditText(ctx).apply {
                isSingleLine = false
                gravity = Gravity.TOP or Gravity.START
            }
            OP_SWITCH -> SwitchCompat(ctx).apply {
                showText = false
            }
            OP_SLIDER -> SeekBar(ctx).apply {
                max = 100
                progress = 0
            }
            OP_PROGRESS -> ProgressBar(ctx, null, android.R.attr.progressBarStyleHorizontal).apply {
                max = 100
                progress = 0
            }
            OP_ACTIVITY_INDICATOR -> ProgressBar(ctx).apply {
                isIndeterminate = true
                visibility = View.INVISIBLE
            }
            OP_SEARCH_BAR -> SearchView(ctx).apply {
                setIconifiedByDefault(false)
                isIconified = false
            }
            else -> NsContentView(ctx)
        }

        view.id = nodeId
        val rec = StandardNodeRecord(nodeId = nodeId, widgetOpcode = op, view = view)
        if (op == OP_SCROLL_VIEW) {
            rec.scrollOrientation = if (subtype == NsLegacyLayoutParams.ORIENTATION_HORIZONTAL) {
                NsLegacyLayoutParams.ORIENTATION_HORIZONTAL
            } else {
                NsLegacyLayoutParams.ORIENTATION_VERTICAL
            }
        }
        wireStandardControlListeners(rec)
        nodes[nodeId] = rec
        cachedId = nodeId
        cachedRec = rec
        return view
    }

    override fun destroyView(nodeId: Int) {
        if (cachedId == nodeId) {
            cachedId = 0
            cachedRec = null
        }
        val rec = nodes.remove(nodeId)
        if (rec == null) {
            if (universal.hasNodes()) {
                universal.destroyView(nodeId)
            }
            return
        }
        rec.dirtyFlags = 0
        rec.suppressEvents = true
        val view = rec.view
        if (rec.tapEnabled && view !is android.widget.AdapterView<*>) {
            view.setOnClickListener(null)
            rec.tapEnabled = false
        }
        if (rec.scrollListenerEnabled && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            view.setOnScrollChangeListener(null)
            rec.scrollListenerEnabled = false
        }
        when (view) {
            is EditText -> {
                rec.textWatcher?.let { view.removeTextChangedListener(it) }
                view.setOnEditorActionListener(null)
            }
            is SwitchCompat -> view.setOnCheckedChangeListener(null)
            is SeekBar -> view.setOnSeekBarChangeListener(null)
            is SearchView -> view.setOnQueryTextListener(null)
            is ImageView -> {
                NsHttpHelper.cancelImageLoad(view)
                tryClearOptionalGlide(view)
            }
        }
        val parent = view.parent
        if (parent is ViewGroup) {
            parent.removeView(view)
        }
        rec.textWatcher = null
        rec.adoptedView = null
        rec.placeholderView = null
        rec.cachedSearchTextView = null
        rec.savedKeyListener = null
        rec.borderLayerDrawable = null
        rec.borderEdgeDrawables = null
        rec.borderInnerDrawable = null
    }

    override fun attachChild(parentId: Int, childId: Int, index: Int) {
        val parentRec = lookup(parentId)
        val childRec = nodes[childId]
        if (parentRec != null && childRec != null) {
            val parentGroup = parentRec.view as? ViewGroup ?: return
            val childView = childRec.view
            if (parentGroup === childView) return

            attachViewToGroup(parentGroup, childView, index)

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
        attachViewToGroup(parentGroup, childView, index)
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
        attachViewToGroup(parentGroup, childView, index)
        if (parentGroup is ScrollView || parentGroup is HorizontalScrollView) {
            val isHoriz = parentGroup is HorizontalScrollView
            val existing = childView.layoutParams
            val w = existing?.width ?: if (isHoriz) ViewGroup.LayoutParams.WRAP_CONTENT else ViewGroup.LayoutParams.MATCH_PARENT
            val h = existing?.height ?: if (isHoriz) ViewGroup.LayoutParams.MATCH_PARENT else ViewGroup.LayoutParams.WRAP_CONTENT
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
            syncLayoutParamsToParent(rec, rec.view)
            return
        }
        if (universal.hasNodes()) {
            universal.onChildAttachedToUniversalParent(nodeId)
        }
    }

    private fun attachViewToGroup(parentGroup: ViewGroup, childView: View, index: Int) {
        val existingParent = childView.parent
        if (existingParent is ViewGroup) {
            existingParent.removeView(childView)
        }
        // ScrollView / HorizontalScrollView only allow a single direct child.
        if ((parentGroup is ScrollView || parentGroup is HorizontalScrollView) && parentGroup.childCount > 0) {
            parentGroup.removeAllViews()
        }
        val count = parentGroup.childCount
        if (index < 0 || index >= count) {
            parentGroup.addView(childView)
        } else {
            parentGroup.addView(childView, index)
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
        applyTapEnabled(rec, clickable)
    }

    private fun applyTapEnabled(rec: StandardNodeRecord, enabled: Boolean) {
        if (rec.tapEnabled == enabled) return
        rec.tapEnabled = enabled
        val view = rec.view
        if (enabled) {
            view.setOnClickListener {
                host.emitNodeEvent(rec.nodeId, "tap")
            }
        } else {
            view.setOnClickListener(null)
            if (rec.widgetOpcode != OP_BUTTON) {
                view.isClickable = false
            }
        }
    }

    private fun wireStandardControlListeners(rec: StandardNodeRecord) {
        when (rec.widgetOpcode) {
            OP_TEXT_FIELD -> {
                val et = rec.view as? EditText ?: return
                rec.savedKeyListener = et.keyListener
                val watcher = object : TextWatcher {
                    override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
                    override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
                    override fun afterTextChanged(s: Editable?) {
                        if (rec.suppressEvents) return
                        val next = s?.toString() ?: ""
                        if (rec.rawText != next) {
                            rec.rawText = next
                            host.emitNodeValueEvent(rec.nodeId, "textChange", next)
                        }
                    }
                }
                rec.textWatcher = watcher
                et.addTextChangedListener(watcher)
                et.setOnEditorActionListener { _, actionId, event ->
                    if (rec.suppressEvents) return@setOnEditorActionListener false
                    val isImeAction = actionId == EditorInfo.IME_ACTION_DONE ||
                        actionId == EditorInfo.IME_ACTION_NEXT ||
                        actionId == EditorInfo.IME_ACTION_PREVIOUS ||
                        actionId == EditorInfo.IME_ACTION_GO ||
                        actionId == EditorInfo.IME_ACTION_SEARCH ||
                        actionId == EditorInfo.IME_ACTION_SEND ||
                        actionId == EditorInfo.IME_NULL ||
                        (event != null && event.keyCode == KeyEvent.KEYCODE_ENTER && event.action == KeyEvent.ACTION_DOWN)
                    if (isImeAction) {
                        val current = et.text?.toString() ?: ""
                        host.emitNodeValueEvent(rec.nodeId, "returnPress", current)
                    }
                    false
                }
            }
            OP_TEXT_VIEW -> {
                val et = rec.view as? EditText ?: return
                rec.savedKeyListener = et.keyListener
                val watcher = object : TextWatcher {
                    override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
                    override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
                    override fun afterTextChanged(s: Editable?) {
                        if (rec.suppressEvents) return
                        val next = s?.toString() ?: ""
                        if (rec.rawText != next) {
                            rec.rawText = next
                            host.emitNodeValueEvent(rec.nodeId, "textChange", next)
                        }
                    }
                }
                rec.textWatcher = watcher
                et.addTextChangedListener(watcher)
            }
            OP_SWITCH -> {
                val sw = rec.view as? SwitchCompat ?: return
                sw.setOnCheckedChangeListener { _, isChecked ->
                    if (rec.suppressEvents) return@setOnCheckedChangeListener
                    host.emitNodeValueEvent(
                        rec.nodeId,
                        "checkedChange",
                        if (isChecked) "true" else "false",
                    )
                }
            }
            OP_SLIDER -> {
                val sb = rec.view as? SeekBar ?: return
                sb.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                    override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
                        if (rec.suppressEvents) return
                        val steps = sb.max.coerceAtLeast(1)
                        val span = (rec.sliderMax - rec.sliderMin).coerceAtLeast(0f)
                        val value = if (span <= 0f) {
                            rec.sliderMin
                        } else {
                            (rec.sliderMin + (progress.toFloat() / steps.toFloat()) * span)
                                .coerceIn(rec.sliderMin, rec.sliderMax)
                        }
                        rec.sliderValue = value
                        val rounded = value.roundToInt()
                        val formatted = if (abs(value - rounded.toFloat()) < 0.0001f) {
                            rounded.toString()
                        } else {
                            value.toString()
                        }
                        host.emitNodeValueEvent(rec.nodeId, "valueChange", formatted)
                    }

                    override fun onStartTrackingTouch(seekBar: SeekBar?) {}
                    override fun onStopTrackingTouch(seekBar: SeekBar?) {}
                })
            }
            OP_SEARCH_BAR -> {
                val sv = rec.view as? SearchView ?: return
                sv.setOnQueryTextListener(object : SearchView.OnQueryTextListener {
                    override fun onQueryTextSubmit(query: String?): Boolean {
                        if (rec.suppressEvents) return true
                        host.emitNodeValueEvent(rec.nodeId, "submit", query ?: "")
                        return true
                    }

                    override fun onQueryTextChange(newText: String?): Boolean {
                        if (rec.suppressEvents) return true
                        val next = newText ?: ""
                        if (rec.rawText != next) {
                            rec.rawText = next
                            host.emitNodeValueEvent(rec.nodeId, "textChange", next)
                        }
                        return true
                    }
                })
            }
        }
    }

    private fun applyInputType(rec: StandardNodeRecord, et: EditText) {
        val selStart = et.selectionStart.coerceAtLeast(0)
        val selEnd = et.selectionEnd.coerceAtLeast(selStart)
        val isMultiLine = rec.widgetOpcode == OP_TEXT_VIEW
        val baseType = when (rec.inputKeyboardType) {
            1 -> InputType.TYPE_CLASS_DATETIME or InputType.TYPE_DATETIME_VARIATION_NORMAL
            2 -> InputType.TYPE_CLASS_PHONE
            3 -> InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_NORMAL or
                InputType.TYPE_NUMBER_FLAG_SIGNED or InputType.TYPE_NUMBER_FLAG_DECIMAL
            4 -> InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            5 -> InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS
            6 -> InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_SIGNED
            7 -> InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
            else -> InputType.TYPE_CLASS_TEXT
        }
        var finalType = if (rec.inputSecure) {
            if (rec.inputKeyboardType == 3 || rec.inputKeyboardType == 6 || rec.inputKeyboardType == 7) {
                InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD
            } else {
                InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            }
        } else {
            baseType
        }
        if (isMultiLine && (finalType and InputType.TYPE_MASK_CLASS) == InputType.TYPE_CLASS_TEXT) {
            finalType = finalType or InputType.TYPE_TEXT_FLAG_MULTI_LINE
        }
        et.inputType = finalType
        if (rec.inputSecure) {
            et.transformationMethod = PasswordTransformationMethod.getInstance()
        } else {
            NsCompatHelpers.applyTextTransform(et, rec.textTransform)
        }
        val len = et.text?.length ?: 0
        et.setSelection(selStart.coerceAtMost(len), selEnd.coerceAtMost(len))
    }

    private fun applySwitchColors(rec: StandardNodeRecord, sw: SwitchCompat) {
        val onColor = rec.switchOnColor
        val offColor = rec.switchOffColor
        val states = arrayOf(
            intArrayOf(android.R.attr.state_checked),
            intArrayOf(-android.R.attr.state_checked),
        )
        val trackOn = Color.argb(128, Color.red(onColor), Color.green(onColor), Color.blue(onColor))
        val trackOff = Color.argb(150, Color.red(offColor), Color.green(offColor), Color.blue(offColor))
        if (rec.hasSwitchOnColor) {
            sw.thumbTintList = ColorStateList(states, intArrayOf(onColor, 0xFFECECEC.toInt()))
        }
        if (rec.hasSwitchOnColor || rec.hasSwitchOffColor) {
            sw.trackTintList = ColorStateList(states, intArrayOf(trackOn, trackOff))
        }
    }

    private fun syncSeekBar(rec: StandardNodeRecord, sb: SeekBar) {
        val minVal = rec.sliderMin
        val maxVal = rec.sliderMax.coerceAtLeast(minVal)
        val span = maxVal - minVal
        val steps = when {
            span <= 0f -> 0
            span >= 10f && abs(span - span.roundToInt()) < 0.0001f && abs(minVal - minVal.roundToInt()) < 0.0001f ->
                span.roundToInt()
            else -> 1000
        }
        val clamped = rec.sliderValue.coerceIn(minVal, maxVal)
        val progress = if (span <= 0f || steps <= 0) {
            0
        } else {
            (((clamped - minVal) / span) * steps).roundToInt().coerceIn(0, steps)
        }
        rec.suppressEvents = true
        try {
            if (sb.max != steps) sb.max = steps
            if (sb.progress != progress) sb.progress = progress
        } finally {
            rec.suppressEvents = false
        }
    }

    private fun getSearchTextView(rec: StandardNodeRecord): TextView? {
        if (rec.searchedTextViewLookupDone) return rec.cachedSearchTextView
        rec.searchedTextViewLookupDone = true
        val sv = rec.view as? SearchView ?: return null
        val ctx = sv.context
        val res = ctx.resources
        var id = res.getIdentifier("search_src_text", "id", ctx.packageName)
        if (id == 0) {
            id = res.getIdentifier("search_src_text", "id", "android")
        }
        val found = if (id != 0) sv.findViewById<TextView>(id) else findFirstTextView(sv)
        rec.cachedSearchTextView = found
        return found
    }

    private fun findFirstTextView(group: ViewGroup): TextView? {
        for (i in 0 until group.childCount) {
            val child = group.getChildAt(i)
            if (child is EditText) return child
            if (child is ViewGroup) {
                val found = findFirstTextView(child)
                if (found != null) return found
            }
        }
        return null
    }

    private fun attachScrollListener(rec: StandardNodeRecord, view: View) {
        if (rec.scrollListenerEnabled) {
            view.setOnScrollChangeListener { _, scrollX, scrollY, _, _ ->
                host.emitNodeValueEvent(rec.nodeId, "scroll", "$scrollX,$scrollY")
            }
        } else {
            view.setOnScrollChangeListener(null)
        }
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
                adoptHostedView(null, arg0, inBatch)
            }
            return
        }
        if (op == NsAndroidRuntime.OP_HOST_ADOPT_VIEW) {
            adoptHostedView(rec, arg0, inBatch)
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

    private fun adoptHostedView(rec: StandardNodeRecord?, handle: Int, inBatch: Boolean) {
        val hosted = if (handle == 0) null else host.takeHostedView(handle)
        if (rec == null) return
        if (hosted == null) {
            // Release adopted view and restore placeholder if present
            val oldAdopted = rec.adoptedView ?: return
            val placeholder = rec.placeholderView ?: NsContentView(oldAdopted.context)
            swapNodeView(rec, oldAdopted, placeholder, inBatch)
            rec.adoptedView = null
            return
        }
        if (rec.view === hosted) return
        if (rec.placeholderView == null) {
            rec.placeholderView = rec.view
        }
        val oldView = rec.view
        rec.adoptedView = hosted
        swapNodeView(rec, oldView, hosted, inBatch)
    }

    private fun swapNodeView(rec: StandardNodeRecord, oldView: View, newView: View, inBatch: Boolean) {
        val parent = oldView.parent as? ViewGroup
        val index = parent?.indexOfChild(oldView) ?: -1
        val existingLp = oldView.layoutParams
        parent?.removeView(oldView)
        (newView.parent as? ViewGroup)?.removeView(newView)

        if (newView.id == View.NO_ID) {
            newView.id = rec.nodeId
        }
        rec.view = newView
        if (existingLp != null && newView.layoutParams == null) {
            newView.layoutParams = existingLp
        }
        if (parent != null) {
            if (index >= 0 && index <= parent.childCount) {
                parent.addView(newView, index)
            } else {
                parent.addView(newView)
            }
        }
        if (host.isNodeClickable(rec.nodeId) || rec.tapEnabled) {
            rec.tapEnabled = false
            applyTapEnabled(rec, true)
        }
        host.onNodeViewReplaced(rec.nodeId, newView)
        if (rec.hasCustomLp || rec.hasGridCell || rec.hasDock || rec.hasAbsPos || rec.hasFlexItem) {
            markDirty(rec, DIRTY_LP, inBatch)
        }
    }

    /* ============================================================================
     * NsLayoutOpBackend (F32, Edges F32, I32, Reset, Compute, GetRect)
     * ============================================================================ */

    private fun toPx(value: Float, unit: Int, d: Float): Int {
        if (!value.isFinite()) return 0
        return if (unit == UNIT_PX) value.roundToInt() else (value * d).roundToInt()
    }

    private fun toNonNegPx(value: Float, unit: Int, d: Float): Int {
        if (!value.isFinite() || value <= 0f) return 0
        return if (unit == UNIT_PX) value.roundToInt().coerceAtLeast(0) else (value * d).roundToInt().coerceAtLeast(0)
    }

    override fun setStyleF32(nodeId: Int, propId: Int, value: Float, unit: Int, inBatch: Boolean) {
        val rec = lookup(nodeId)
        if (rec == null) {
            if (universal.hasNodes()) {
                universal.setStyleF32(nodeId, propId, value, unit, inBatch)
            }
            return
        }
        val d = host.getDensity()
        when (propId) {
            PROP_WIDTH -> {
                rec.hasCustomLp = true
                when {
                    unit == UNIT_AUTO || !value.isFinite() -> {
                        rec.widthPx = ViewGroup.LayoutParams.WRAP_CONTENT
                        rec.widthPercent = -1f
                    }
                    unit == UNIT_PERCENT -> {
                        if (value == 1f) {
                            rec.widthPx = ViewGroup.LayoutParams.MATCH_PARENT
                            rec.widthPercent = -1f
                        } else if (value >= 0f) {
                            rec.widthPx = ViewGroup.LayoutParams.WRAP_CONTENT
                            rec.widthPercent = value
                        } else {
                            rec.widthPx = ViewGroup.LayoutParams.WRAP_CONTENT
                            rec.widthPercent = -1f
                        }
                    }
                    else -> {
                        rec.widthPx = toNonNegPx(value, unit, d)
                        rec.widthPercent = -1f
                    }
                }
                markDirty(rec, DIRTY_LP, inBatch)
            }
            PROP_HEIGHT -> {
                rec.hasCustomLp = true
                when {
                    unit == UNIT_AUTO || !value.isFinite() -> {
                        rec.heightPx = ViewGroup.LayoutParams.WRAP_CONTENT
                        rec.heightPercent = -1f
                    }
                    unit == UNIT_PERCENT -> {
                        if (value == 1f) {
                            rec.heightPx = ViewGroup.LayoutParams.MATCH_PARENT
                            rec.heightPercent = -1f
                        } else if (value >= 0f) {
                            rec.heightPx = ViewGroup.LayoutParams.WRAP_CONTENT
                            rec.heightPercent = value
                        } else {
                            rec.heightPx = ViewGroup.LayoutParams.WRAP_CONTENT
                            rec.heightPercent = -1f
                        }
                    }
                    else -> {
                        rec.heightPx = toNonNegPx(value, unit, d)
                        rec.heightPercent = -1f
                    }
                }
                markDirty(rec, DIRTY_LP, inBatch)
            }
            PROP_MIN_WIDTH -> {
                rec.hasCustomLp = true
                rec.minWidthPx = if (unit == UNIT_AUTO) 0 else toNonNegPx(value, unit, d)
                markDirty(rec, DIRTY_LP, inBatch)
            }
            PROP_MIN_HEIGHT -> {
                rec.hasCustomLp = true
                rec.minHeightPx = if (unit == UNIT_AUTO) 0 else toNonNegPx(value, unit, d)
                markDirty(rec, DIRTY_LP, inBatch)
            }
            PROP_MAX_WIDTH -> {
                rec.hasMaxSize = true
                rec.hasCustomLp = true
                when {
                    unit == UNIT_AUTO || !value.isFinite() || value < 0f -> {
                        rec.maxWidthPx = -1
                        rec.maxWidthPercent = -1f
                    }
                    unit == UNIT_PERCENT -> {
                        rec.maxWidthPx = -1
                        rec.maxWidthPercent = value
                    }
                    else -> {
                        rec.maxWidthPx = toNonNegPx(value, unit, d)
                        rec.maxWidthPercent = -1f
                    }
                }
                markDirty(rec, DIRTY_LP, inBatch)
            }
            PROP_MAX_HEIGHT -> {
                rec.hasMaxSize = true
                rec.hasCustomLp = true
                when {
                    unit == UNIT_AUTO || !value.isFinite() || value < 0f -> {
                        rec.maxHeightPx = -1
                        rec.maxHeightPercent = -1f
                    }
                    unit == UNIT_PERCENT -> {
                        rec.maxHeightPx = -1
                        rec.maxHeightPercent = value
                    }
                    else -> {
                        rec.maxHeightPx = toNonNegPx(value, unit, d)
                        rec.maxHeightPercent = -1f
                    }
                }
                markDirty(rec, DIRTY_LP, inBatch)
            }
            PROP_MARGIN_LEFT -> {
                rec.hasCustomLp = true
                rec.marginLeftPx = toPx(value, unit, d)
                markDirty(rec, DIRTY_LP, inBatch)
            }
            PROP_MARGIN_TOP -> {
                rec.hasCustomLp = true
                rec.marginTopPx = toPx(value, unit, d)
                markDirty(rec, DIRTY_LP, inBatch)
            }
            PROP_MARGIN_RIGHT -> {
                rec.hasCustomLp = true
                rec.marginRightPx = toPx(value, unit, d)
                markDirty(rec, DIRTY_LP, inBatch)
            }
            PROP_MARGIN_BOTTOM -> {
                rec.hasCustomLp = true
                rec.marginBottomPx = toPx(value, unit, d)
                markDirty(rec, DIRTY_LP, inBatch)
            }
            PROP_PADDING_LEFT -> {
                rec.padLeftPx = toNonNegPx(value, unit, d)
                markDirty(rec, DIRTY_PADDING, inBatch)
            }
            PROP_PADDING_TOP -> {
                rec.padTopPx = toNonNegPx(value, unit, d)
                markDirty(rec, DIRTY_PADDING, inBatch)
            }
            PROP_PADDING_RIGHT -> {
                rec.padRightPx = toNonNegPx(value, unit, d)
                markDirty(rec, DIRTY_PADDING, inBatch)
            }
            PROP_PADDING_BOTTOM -> {
                rec.padBottomPx = toNonNegPx(value, unit, d)
                markDirty(rec, DIRTY_PADDING, inBatch)
            }
            PROP_FLEX_GROW -> {
                rec.hasFlexItem = true
                rec.flexGrow = if (value.isFinite() && value >= 0f) value else 0f
                markDirty(rec, DIRTY_LP, inBatch)
            }
            PROP_FLEX_SHRINK -> {
                rec.hasFlexItem = true
                rec.flexShrink = if (value.isFinite() && value >= 0f) value else 1f
                markDirty(rec, DIRTY_LP, inBatch)
            }
            PROP_FLEX_BASIS -> {
                rec.hasFlexItem = true
                when {
                    unit == UNIT_AUTO || !value.isFinite() || value < 0f -> {
                        rec.flexBasisPx = -1
                        rec.flexBasisPercent = -1f
                    }
                    unit == UNIT_PERCENT -> {
                        rec.flexBasisPx = -1
                        rec.flexBasisPercent = value
                    }
                    else -> {
                        rec.flexBasisPx = toNonNegPx(value, unit, d)
                        rec.flexBasisPercent = -1f
                    }
                }
                markDirty(rec, DIRTY_LP, inBatch)
            }
            PROP_ABS_LEFT -> {
                rec.hasAbsPos = true
                rec.absLeftPx = toPx(value, unit, d)
                markDirty(rec, DIRTY_LP, inBatch)
            }
            PROP_ABS_TOP -> {
                rec.hasAbsPos = true
                rec.absTopPx = toPx(value, unit, d)
                markDirty(rec, DIRTY_LP, inBatch)
            }
            PROP_WRAP_ITEM_WIDTH -> {
                val wrap = rec.view as? NsWrapLayout ?: return
                wrap.setItemWidth(if (value.isFinite() && value > 0f) toNonNegPx(value, unit, d) else 0)
            }
            PROP_WRAP_ITEM_HEIGHT -> {
                val wrap = rec.view as? NsWrapLayout ?: return
                wrap.setItemHeight(if (value.isFinite() && value > 0f) toNonNegPx(value, unit, d) else 0)
            }
            PROP_BORDER_WIDTH -> {
                val px = toBorderPx(value, unit, d)
                rec.borderLeftPx = px
                rec.borderTopPx = px
                rec.borderRightPx = px
                rec.borderBottomPx = px
                markDirty(rec, DIRTY_BG, inBatch)
            }
            PROP_BORDER_RADIUS -> {
                val px = if (value.isFinite() && value > 0f) {
                    if (unit == UNIT_PX) value else value * d
                } else {
                    0f
                }
                rec.radiusTLPx = px
                rec.radiusTRPx = px
                rec.radiusBRPx = px
                rec.radiusBLPx = px
                markDirty(rec, DIRTY_BG, inBatch)
            }
            PROP_ROTATE -> {
                rec.view.rotation = if (value.isFinite()) value else 0f
            }
            PROP_SCALE_X -> {
                rec.view.scaleX = if (value.isFinite()) value else 1f
            }
            PROP_SCALE_Y -> {
                rec.view.scaleY = if (value.isFinite()) value else 1f
            }
            PROP_TRANSLATE_X -> {
                rec.view.translationX = if (value.isFinite()) (if (unit == UNIT_PX) value else value * d) else 0f
            }
            PROP_TRANSLATE_Y -> {
                rec.view.translationY = if (value.isFinite()) (if (unit == UNIT_PX) value else value * d) else 0f
            }
            PROP_ELEVATION -> {
                rec.view.elevation = if (value.isFinite() && value > 0f) {
                    if (unit == UNIT_PX) value else value * d
                } else {
                    0f
                }
            }
        }
    }

    private fun toBorderPx(value: Float, unit: Int, d: Float): Int {
        if (!value.isFinite() || value <= 0f) return 0
        val raw = if (unit == UNIT_PX) value.roundToInt() else (value * d).roundToInt()
        return max(1, raw)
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
        val d = host.getDensity()
        val mask = if (edgeMask == 0) 0x0F else edgeMask
        when (propId) {
            EDGES_MARGIN -> {
                rec.hasCustomLp = true
                val px = if (value.isFinite()) (value * d).roundToInt() else 0
                if ((mask and 1) != 0) rec.marginLeftPx = px
                if ((mask and 2) != 0) rec.marginTopPx = px
                if ((mask and 4) != 0) rec.marginRightPx = px
                if ((mask and 8) != 0) rec.marginBottomPx = px
                markDirty(rec, DIRTY_LP, inBatch)
            }
            EDGES_PADDING -> {
                val px = if (value.isFinite() && value > 0f) (value * d).roundToInt().coerceAtLeast(0) else 0
                if ((mask and 1) != 0) rec.padLeftPx = px
                if ((mask and 2) != 0) rec.padTopPx = px
                if ((mask and 4) != 0) rec.padRightPx = px
                if ((mask and 8) != 0) rec.padBottomPx = px
                markDirty(rec, DIRTY_PADDING, inBatch)
            }
            EDGES_BORDER_WIDTH -> {
                val px = toBorderPx(value, UNIT_DIP, d)
                if ((mask and 1) != 0) rec.borderLeftPx = px
                if ((mask and 2) != 0) rec.borderTopPx = px
                if ((mask and 4) != 0) rec.borderRightPx = px
                if ((mask and 8) != 0) rec.borderBottomPx = px
                markDirty(rec, DIRTY_BG, inBatch)
            }
            EDGES_BORDER_RADIUS -> {
                val px = if (value.isFinite() && value > 0f) value * d else 0f
                if ((mask and 1) != 0) rec.radiusTLPx = px
                if ((mask and 2) != 0) rec.radiusTRPx = px
                if ((mask and 4) != 0) rec.radiusBRPx = px
                if ((mask and 8) != 0) rec.radiusBLPx = px
                markDirty(rec, DIRTY_BG, inBatch)
            }
        }
    }

    override fun setStyleI32(nodeId: Int, propId: Int, value: Int, inBatch: Boolean) {
        val rec = lookup(nodeId)
        if (rec == null) {
            if (universal.hasNodes()) {
                universal.setStyleI32(nodeId, propId, value, inBatch)
            }
            return
        }
        when (propId) {
            PROP_HORIZONTAL_ALIGNMENT -> {
                rec.hasCustomLp = true
                rec.horizontalAlignment = value.coerceIn(0, 3)
                markDirty(rec, DIRTY_LP, inBatch)
            }
            PROP_VERTICAL_ALIGNMENT -> {
                rec.hasCustomLp = true
                rec.verticalAlignment = value.coerceIn(0, 3)
                markDirty(rec, DIRTY_LP, inBatch)
            }
            PROP_ORIENTATION -> {
                when (val v = rec.view) {
                    is NsStackLayout -> v.setOrientation(value)
                    is NsWrapLayout -> v.setOrientation(value)
                }
            }
            PROP_GRID_ROW -> {
                rec.hasGridCell = true
                rec.gridRow = value.coerceAtLeast(0)
                markDirty(rec, DIRTY_LP, inBatch)
            }
            PROP_GRID_COL -> {
                rec.hasGridCell = true
                rec.gridCol = value.coerceAtLeast(0)
                markDirty(rec, DIRTY_LP, inBatch)
            }
            PROP_GRID_ROW_SPAN -> {
                rec.hasGridCell = true
                rec.gridRowSpan = value.coerceAtLeast(1)
                markDirty(rec, DIRTY_LP, inBatch)
            }
            PROP_GRID_COL_SPAN -> {
                rec.hasGridCell = true
                rec.gridColSpan = value.coerceAtLeast(1)
                markDirty(rec, DIRTY_LP, inBatch)
            }
            PROP_GRID_ROW_COL_PACKED -> {
                rec.hasGridCell = true
                rec.gridRow = value and 0xFFFF
                rec.gridCol = (value ushr 16) and 0xFFFF
                markDirty(rec, DIRTY_LP, inBatch)
            }
            PROP_DOCK -> {
                rec.hasDock = true
                rec.dock = value.coerceIn(NsLegacyLayoutParams.DOCK_LEFT, NsLegacyLayoutParams.DOCK_BOTTOM)
                markDirty(rec, DIRTY_LP, inBatch)
            }
            PROP_STRETCH_LAST_CHILD -> {
                (rec.view as? NsDockLayout)?.setStretchLastChild(value != 0)
            }
            PROP_FLEX_DIRECTION -> {
                // Wire: 0=row, 1=row-reverse, 2=column, 3=column-reverse
                // NsLegacyLayoutParams: 0=ROW, 1=COLUMN, 2=ROW_REVERSE, 3=COLUMN_REVERSE
                val mapped = when (value) {
                    1 -> NsLegacyLayoutParams.FLEX_DIRECTION_ROW_REVERSE
                    2 -> NsLegacyLayoutParams.FLEX_DIRECTION_COLUMN
                    3 -> NsLegacyLayoutParams.FLEX_DIRECTION_COLUMN_REVERSE
                    else -> NsLegacyLayoutParams.FLEX_DIRECTION_ROW
                }
                (rec.view as? NsFlexboxLayout)?.setFlexDirection(mapped)
            }
            PROP_FLEX_WRAP -> {
                (rec.view as? NsFlexboxLayout)?.setFlexWrap(value)
            }
            PROP_JUSTIFY_CONTENT -> {
                (rec.view as? NsFlexboxLayout)?.setJustifyContent(value)
            }
            PROP_ALIGN_ITEMS -> {
                (rec.view as? NsFlexboxLayout)?.setAlignItems(value)
            }
            PROP_ALIGN_CONTENT -> {
                (rec.view as? NsFlexboxLayout)?.setAlignContent(value)
            }
            PROP_ALIGN_SELF -> {
                rec.hasFlexItem = true
                rec.flexAlignSelf = value
                markDirty(rec, DIRTY_LP, inBatch)
            }
            PROP_FLEX_ORDER -> {
                rec.hasFlexItem = true
                rec.flexOrder = value
                markDirty(rec, DIRTY_LP, inBatch)
            }
            PROP_FLEX_WRAP_BEFORE -> {
                rec.hasFlexItem = true
                rec.flexWrapBefore = value != 0
                markDirty(rec, DIRTY_LP, inBatch)
            }
            PROP_BORDER_COLOR -> {
                applyBorderColor(rec, value, 0x0F, inBatch)
            }
            PROP_BORDER_COLOR_LEFT -> applyBorderColor(rec, value, 1, inBatch)
            PROP_BORDER_COLOR_TOP -> applyBorderColor(rec, value, 2, inBatch)
            PROP_BORDER_COLOR_RIGHT -> applyBorderColor(rec, value, 4, inBatch)
            PROP_BORDER_COLOR_BOTTOM -> applyBorderColor(rec, value, 8, inBatch)
            PROP_IS_ENABLED -> {
                rec.view.isEnabled = value != 0
            }
            PROP_CLIP_TO_OUTLINE -> {
                rec.view.clipToOutline = value != 0
            }
        }
    }

    private fun applyBorderColor(rec: StandardNodeRecord, argb: Int, edgeMask: Int, inBatch: Boolean) {
        val mask = if (edgeMask == 0) 0x0F else edgeMask
        if ((mask and 1) != 0) rec.borderColorLeft = argb
        if ((mask and 2) != 0) rec.borderColorTop = argb
        if ((mask and 4) != 0) rec.borderColorRight = argb
        if ((mask and 8) != 0) rec.borderColorBottom = argb
        markDirty(rec, DIRTY_BG, inBatch)
    }

    override fun resetStyle(nodeId: Int, inBatch: Boolean) {
        val rec = lookup(nodeId)
        if (rec == null) {
            if (universal.hasNodes()) {
                universal.resetStyle(nodeId, inBatch)
            }
            return
        }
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
        rec.horizontalAlignment = NsLegacyLayoutParams.ALIGN_STRETCH
        rec.verticalAlignment = NsLegacyLayoutParams.ALIGN_STRETCH
        rec.gridRow = 0
        rec.gridCol = 0
        rec.gridRowSpan = 1
        rec.gridColSpan = 1
        rec.dock = NsLegacyLayoutParams.DOCK_LEFT
        rec.absLeftPx = 0
        rec.absTopPx = 0
        rec.flexGrow = 0f
        rec.flexShrink = 1f
        rec.flexBasisPx = -1
        rec.flexBasisPercent = -1f
        rec.flexAlignSelf = NsLegacyLayoutParams.ALIGN_SELF_AUTO
        rec.flexOrder = 1
        rec.flexWrapBefore = false
        rec.bgColorArgb = 0
        rec.borderLeftPx = 0
        rec.borderTopPx = 0
        rec.borderRightPx = 0
        rec.borderBottomPx = 0
        rec.borderColorLeft = DEFAULT_BORDER_COLOR
        rec.borderColorTop = DEFAULT_BORDER_COLOR
        rec.borderColorRight = DEFAULT_BORDER_COLOR
        rec.borderColorBottom = DEFAULT_BORDER_COLOR
        rec.radiusTLPx = 0f
        rec.radiusTRPx = 0f
        rec.radiusBRPx = 0f
        rec.radiusBLPx = 0f
        rec.view.rotation = 0f
        rec.view.scaleX = 1f
        rec.view.scaleY = 1f
        rec.view.translationX = 0f
        rec.view.translationY = 0f
        rec.view.elevation = 0f
        markDirty(rec, DIRTY_LP or DIRTY_PADDING or DIRTY_BG, inBatch)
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
                if (r.dirtyFlags != 0) flushRecord(r)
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
     * NsWidgetOpBackend (0xB0..0xBB props & strings)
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
        when (propId) {
            WPROP_TEXT_COLOR -> {
                val tv = (rec.view as? TextView) ?: if (rec.widgetOpcode == OP_SEARCH_BAR) getSearchTextView(rec) else null
                tv?.setTextColor(arg0)
            }
            WPROP_FONT_SIZE -> {
                val sizeDip = Float.fromBits(arg0)
                if (sizeDip.isFinite() && sizeDip > 0f) {
                    val tv = (rec.view as? TextView) ?: if (rec.widgetOpcode == OP_SEARCH_BAR) getSearchTextView(rec) else null
                    tv?.setTextSize(TypedValue.COMPLEX_UNIT_DIP, sizeDip)
                }
            }
            WPROP_FONT_WEIGHT -> {
                rec.fontBold = arg0 == 1 || arg0 >= 600
                markDirty(rec, DIRTY_FONT, inBatch)
            }
            WPROP_FONT_STYLE -> {
                rec.fontItalic = arg0 == 1
                markDirty(rec, DIRTY_FONT, inBatch)
            }
            WPROP_TEXT_ALIGNMENT -> {
                val tv = rec.view as? TextView ?: return
                NsCompatHelpers.applyTextAlignment(tv, arg0)
            }
            WPROP_TEXT_WRAP -> {
                val tv = rec.view as? TextView ?: return
                val wrap = arg0 != 0
                if (wrap) {
                    tv.isSingleLine = false
                    tv.ellipsize = rec.ellipsize
                    if (rec.maxLines > 0) {
                        tv.maxLines = rec.maxLines
                    }
                } else {
                    tv.isSingleLine = true
                    tv.ellipsize = rec.ellipsize ?: TextUtils.TruncateAt.END
                }
            }
            WPROP_MAX_LINES -> {
                val tv = rec.view as? TextView ?: return
                rec.maxLines = arg0
                if (arg0 <= 0) {
                    tv.maxLines = Int.MAX_VALUE
                } else {
                    if (arg0 > 1) {
                        tv.isSingleLine = false
                    }
                    tv.maxLines = arg0
                }
            }
            WPROP_TAP_ENABLED -> {
                applyTapEnabled(rec, arg0 != 0)
            }
            WPROP_LETTER_SPACING -> {
                val tv = rec.view as? TextView ?: return
                val ls = Float.fromBits(arg0)
                if (ls.isFinite()) {
                    tv.letterSpacing = ls
                }
            }
            WPROP_LINE_HEIGHT -> {
                val tv = rec.view as? TextView ?: return
                val lh = Float.fromBits(arg0)
                if (!lh.isFinite() || lh < 0f) {
                    tv.setLineSpacing(0f, 1f)
                } else {
                    val lhPx = (lh * host.getDensity()).roundToInt().coerceAtLeast(1)
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                        tv.lineHeight = lhPx
                    } else {
                        val fm = tv.paint.fontMetricsInt
                        val fontH = fm.descent - fm.ascent
                        tv.setLineSpacing((lhPx - fontH).toFloat(), 1f)
                    }
                }
            }
            WPROP_TEXT_DECORATION -> {
                val tv = rec.view as? TextView ?: return
                var flags = tv.paintFlags and (Paint.UNDERLINE_TEXT_FLAG or Paint.STRIKE_THRU_TEXT_FLAG).inv()
                if ((arg0 and 1) != 0) flags = flags or Paint.UNDERLINE_TEXT_FLAG
                if ((arg0 and 2) != 0) flags = flags or Paint.STRIKE_THRU_TEXT_FLAG
                tv.paintFlags = flags
            }
            WPROP_TEXT_TRANSFORM -> {
                rec.textTransform = arg0
                val tv = rec.view as? TextView ?: return
                if (!rec.inputSecure) {
                    NsCompatHelpers.applyTextTransform(tv, arg0)
                }
            }
            WPROP_SCROLL_ORIENTATION -> {
                applyScrollOrientation(rec, arg0, inBatch)
            }
            WPROP_IMAGE_STRETCH -> {
                val img = rec.view as? ImageView ?: return
                img.scaleType = when (arg0) {
                    0 -> ImageView.ScaleType.MATRIX
                    2 -> ImageView.ScaleType.CENTER_CROP
                    3 -> ImageView.ScaleType.FIT_XY
                    else -> ImageView.ScaleType.FIT_CENTER
                }
            }
            WPROP_IMAGE_TINT_COLOR -> {
                val img = rec.view as? ImageView ?: return
                if (arg0 == 0) {
                    img.clearColorFilter()
                } else {
                    img.setColorFilter(arg0, PorterDuff.Mode.SRC_IN)
                }
            }
            WPROP_SCROLL_BAR_VISIBLE -> {
                val show = arg0 != 0
                rec.scrollBarIndicatorVisible = show
                rec.view.isVerticalScrollBarEnabled = show
                rec.view.isHorizontalScrollBarEnabled = show
            }
            WPROP_INCLUDE_FONT_PADDING -> {
                (rec.view as? TextView)?.includeFontPadding = arg0 != 0
            }
            WPROP_LINE_SPACING_EXTRA -> {
                val tv = rec.view as? TextView ?: return
                val extraDp = Float.fromBits(arg0)
                if (extraDp.isFinite() && extraDp > 0f) {
                    tv.setLineSpacing(extraDp * host.getDensity(), 1.0f)
                } else {
                    tv.setLineSpacing(0f, 1.0f)
                }
            }
            WPROP_ELLIPSIZE -> {
                val tv = rec.view as? TextView ?: return
                val where = when (arg0) {
                    1 -> TextUtils.TruncateAt.START
                    2 -> TextUtils.TruncateAt.MIDDLE
                    3 -> TextUtils.TruncateAt.END
                    4 -> TextUtils.TruncateAt.MARQUEE
                    else -> null
                }
                rec.ellipsize = where
                tv.ellipsize = where
            }
            WPROP_HINT_COLOR -> {
                val tv = (rec.view as? TextView) ?: if (rec.widgetOpcode == OP_SEARCH_BAR) getSearchTextView(rec) else null
                tv?.setHintTextColor(arg0)
            }
            WPROP_SECURE -> {
                rec.inputSecure = arg0 != 0
                val et = rec.view as? EditText ?: return
                applyInputType(rec, et)
            }
            WPROP_KEYBOARD_TYPE -> {
                rec.inputKeyboardType = arg0
                val et = rec.view as? EditText ?: return
                applyInputType(rec, et)
            }
            WPROP_EDITABLE -> {
                val et = rec.view as? EditText ?: return
                val editable = arg0 != 0
                if (editable) {
                    if (rec.savedKeyListener != null) {
                        et.keyListener = rec.savedKeyListener
                    }
                } else {
                    if (rec.savedKeyListener == null) {
                        rec.savedKeyListener = et.keyListener
                    }
                    et.keyListener = null
                }
                et.isFocusable = editable
                et.isFocusableInTouchMode = editable
            }
            WPROP_MAX_LENGTH -> {
                val et = rec.view as? EditText ?: return
                et.filters = if (arg0 > 0) arrayOf(InputFilter.LengthFilter(arg0)) else emptyArray()
            }
            WPROP_RETURN_KEY_TYPE -> {
                val et = rec.view as? EditText ?: return
                et.imeOptions = when (arg0) {
                    1 -> EditorInfo.IME_ACTION_NEXT
                    2 -> EditorInfo.IME_ACTION_GO
                    3 -> EditorInfo.IME_ACTION_SEARCH
                    4 -> EditorInfo.IME_ACTION_SEND
                    else -> EditorInfo.IME_ACTION_DONE
                }
            }
            WPROP_CHECKED -> {
                val sw = rec.view as? SwitchCompat ?: return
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
            WPROP_OFF_BACKGROUND_COLOR -> {
                val sw = rec.view as? SwitchCompat ?: return
                rec.switchOffColor = arg0
                rec.hasSwitchOffColor = true
                applySwitchColors(rec, sw)
            }
            WPROP_SLIDER_VALUE -> {
                val v = Float.fromBits(arg0)
                if (!v.isFinite()) return
                when (val view = rec.view) {
                    is SeekBar -> {
                        rec.sliderValue = v
                        syncSeekBar(rec, view)
                    }
                    is ProgressBar -> {
                        val next = v.roundToInt().coerceIn(0, view.max)
                        if (view.progress != next) view.progress = next
                    }
                }
            }
            WPROP_SLIDER_MIN -> {
                val v = Float.fromBits(arg0)
                if (!v.isFinite()) return
                val sb = rec.view as? SeekBar ?: return
                rec.sliderMin = v
                syncSeekBar(rec, sb)
            }
            WPROP_SLIDER_MAX -> {
                val v = Float.fromBits(arg0)
                if (!v.isFinite()) return
                when (val view = rec.view) {
                    is SeekBar -> {
                        rec.sliderMax = v
                        syncSeekBar(rec, view)
                    }
                    is ProgressBar -> {
                        val nextMax = v.roundToInt().coerceAtLeast(0)
                        if (view.max != nextMax) view.max = nextMax
                    }
                }
            }
            WPROP_BUSY -> {
                val busy = arg0 != 0
                rec.view.visibility = if (busy) View.VISIBLE else View.INVISIBLE
            }
            WPROP_SCROLL_LISTENER_ENABLED -> {
                val enabled = arg0 != 0
                if (rec.scrollListenerEnabled != enabled) {
                    rec.scrollListenerEnabled = enabled
                    attachScrollListener(rec, rec.view)
                }
            }
            WPROP_SCROLL_TO -> {
                val isHorizontal = (arg1 and 2) != 0
                val animated = (arg1 and 1) != 0
                when (val sv = rec.view) {
                    is HorizontalScrollView -> {
                        val xPx = if (isHorizontal) arg0 else sv.scrollX
                        val yPx = if (isHorizontal) sv.scrollY else arg0
                        if (animated) sv.smoothScrollTo(xPx, yPx) else sv.scrollTo(xPx, yPx)
                    }
                    is ScrollView -> {
                        val xPx = if (isHorizontal) arg0 else sv.scrollX
                        val yPx = if (isHorizontal) sv.scrollY else arg0
                        if (animated) sv.smoothScrollTo(xPx, yPx) else sv.scrollTo(xPx, yPx)
                    }
                }
            }
            WPROP_TEXT_FIELD_BG_COLOR -> {
                if (rec.widgetOpcode == OP_SEARCH_BAR) {
                    getSearchTextView(rec)?.setBackgroundColor(arg0)
                }
            }
            WPROP_COLOR_TINT -> {
                when (val view = rec.view) {
                    is SwitchCompat -> {
                        rec.switchOnColor = arg0
                        rec.hasSwitchOnColor = true
                        applySwitchColors(rec, view)
                    }
                    is SeekBar -> {
                        val csl = ColorStateList.valueOf(arg0)
                        view.progressTintList = csl
                        view.thumbTintList = csl
                    }
                    is ProgressBar -> {
                        val csl = ColorStateList.valueOf(arg0)
                        if (rec.widgetOpcode == OP_ACTIVITY_INDICATOR) {
                            view.indeterminateTintList = csl
                        } else {
                            view.progressTintList = csl
                        }
                    }
                }
            }
            // 2-arg layout props routed via WIDGET_PROP so arg1 is preserved through ns_kernel.c
            PROP_BORDER_COLOR -> {
                applyBorderColor(rec, arg0, arg1, inBatch)
            }
            PROP_GRID_ROW_COL_PACKED -> {
                rec.hasGridCell = true
                rec.gridRow = arg0 and 0xFFFF
                rec.gridCol = (arg0 ushr 16) and 0xFFFF
                val rSpan = arg1 and 0xFFFF
                val cSpan = (arg1 ushr 16) and 0xFFFF
                rec.gridRowSpan = if (rSpan > 0) rSpan else 1
                rec.gridColSpan = if (cSpan > 0) cSpan else 1
                markDirty(rec, DIRTY_LP, inBatch)
            }
        }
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
        when (propId) {
            WPROP_TEXT -> {
                when (val v = rec.view) {
                    is EditText -> {
                        rec.rawText = value
                        val current = v.text?.toString() ?: ""
                        if (current != value) {
                            rec.suppressEvents = true
                            try {
                                v.setText(value)
                                v.setSelection(v.text?.length ?: 0)
                            } finally {
                                rec.suppressEvents = false
                            }
                        }
                    }
                    is TextView -> {
                        if (rec.rawText == value) return
                        rec.rawText = value
                        v.text = value
                    }
                    is SearchView -> {
                        rec.rawText = value
                        val current = v.query?.toString() ?: ""
                        if (current != value) {
                            rec.suppressEvents = true
                            try {
                                v.setQuery(value, false)
                            } finally {
                                rec.suppressEvents = false
                            }
                        }
                    }
                }
            }
            WPROP_FORMATTED_TEXT -> {
                if (rec.rawText == value) return
                rec.rawText = value
                val tv = rec.view as? TextView
                if (tv != null) {
                    rec.suppressEvents = true
                    try {
                        tv.text = buildFormattedText(value)
                        tv.transformationMethod = NsCompatHelpers.IDENTITY_TRANSFORMATION_METHOD
                    } finally {
                        rec.suppressEvents = false
                    }
                }
            }
            WPROP_FORMATTED_SPANS_JSON -> {
                val tv = rec.view as? TextView
                if (tv != null) {
                    rec.suppressEvents = true
                    try {
                        NsCompatHelpers.applyFormattedSpans(tv, value)
                        rec.rawText = tv.text?.toString()
                    } finally {
                        rec.suppressEvents = false
                    }
                }
            }
            WPROP_HINT -> {
                when (val v = rec.view) {
                    is TextView -> v.hint = value
                    is SearchView -> v.queryHint = value
                }
            }
            WPROP_GRID_ROWS_SPEC -> {
                (rec.view as? NsGridLayout)?.setRows(value)
            }
            WPROP_GRID_COLS_SPEC -> {
                (rec.view as? NsGridLayout)?.setColumns(value)
            }
            WPROP_FONT_FAMILY -> {
                rec.fontFamily = value.ifEmpty { null }
                markDirty(rec, DIRTY_FONT, inBatch)
            }
            WPROP_IMAGE_SRC -> {
                if (rec.lastImageSrc == value) return
                rec.lastImageSrc = value
                markDirty(rec, DIRTY_IMAGE, inBatch)
            }
        }
    }

    private fun buildFormattedText(value: String): CharSequence {
        if (!value.startsWith("\u0001")) {
            return value
        }
        return try {
            val arr = JSONArray(value.substring(1))
            val ssb = SpannableStringBuilder()
            for (i in 0 until arr.length()) {
                val entry = arr.getJSONArray(i)
                val text = entry.optString(0, "")
                if (text.isEmpty()) continue
                val start = ssb.length
                ssb.append(text)
                val end = ssb.length
                if (!entry.isNull(1)) {
                    val argb = entry.optInt(1, 0)
                    ssb.setSpan(ForegroundColorSpan(argb), start, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                }
                val bold = entry.optInt(2, 0) != 0
                val italic = entry.optInt(3, 0) != 0
                if (bold || italic) {
                    val style = (if (bold) Typeface.BOLD else 0) or (if (italic) Typeface.ITALIC else 0)
                    ssb.setSpan(StyleSpan(style), start, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                }
                val fontSizeSp = entry.optDouble(4, 0.0)
                if (fontSizeSp > 0.0) {
                    ssb.setSpan(
                        AbsoluteSizeSpan(Math.round(fontSizeSp).toInt(), true),
                        start,
                        end,
                        Spanned.SPAN_EXCLUSIVE_EXCLUSIVE,
                    )
                }
            }
            ssb
        } catch (_: Throwable) {
            value.removePrefix("\u0001")
        }
    }

    @Volatile
    private var glideLookupDone = false
    private var glideWithViewMethod: java.lang.reflect.Method? = null
    private var glideClearViewMethod: java.lang.reflect.Method? = null

    /**
     * Reflection-only Glide clear for drop-in hosts where third-party plugins may have
     * scheduled a Glide request on a recycled `ImageView`, keeping zero compile/runtime
     * Glide dependency in `--backend=standard` builds.
     */
    private fun tryClearOptionalGlide(img: ImageView) {
        if (!glideLookupDone) {
            glideLookupDone = true
            try {
                val glideCls = Class.forName("com.bumptech.glide.Glide")
                val withMethod = glideCls.getMethod("with", View::class.java)
                val rmCls = withMethod.returnType
                val clearMethod = rmCls.getMethod("clear", View::class.java)
                glideWithViewMethod = withMethod
                glideClearViewMethod = clearMethod
            } catch (_: Throwable) {
                // Glide not on classpath (expected for pure --backend=standard).
            }
        }
        val withMethod = glideWithViewMethod ?: return
        val clearMethod = glideClearViewMethod ?: return
        try {
            val requestManager = withMethod.invoke(null, img) ?: return
            clearMethod.invoke(requestManager, img)
        } catch (_: Throwable) {
            // Ignore if Activity/Context is already destroyed during recycle.
        }
    }

    private fun applyImageSrc(img: ImageView, src: String, hintWidthPx: Int = 0, hintHeightPx: Int = 0) {
        val trimmed = src.trim()
        if (trimmed.isEmpty()) {
            NsHttpHelper.cancelImageLoad(img)
            tryClearOptionalGlide(img)
            img.setImageDrawable(null)
            return
        }
        if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
            NsHttpHelper.loadImageInto(img, trimmed, hintWidthPx, hintHeightPx)
            return
        }
        NsHttpHelper.cancelImageLoad(img)
        tryClearOptionalGlide(img)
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
                    val bytes = Base64.decode(trimmed.substring(comma + 1), Base64.DEFAULT)
                    val bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
                    if (bmp != null) {
                        img.setImageBitmap(bmp)
                    }
                } catch (_: Throwable) {
                    // ignore invalid base64 image payload
                }
            }
            return
        }
        if (trimmed.startsWith("file://") || trimmed.startsWith("/")) {
            try {
                val bmp = BitmapFactory.decodeFile(trimmed.removePrefix("file://"))
                if (bmp != null) {
                    img.setImageBitmap(bmp)
                }
            } catch (_: Throwable) {
                // ignore unreadable local file
            }
            return
        }
    }

    private fun applyScrollOrientation(rec: StandardNodeRecord, orientation: Int, inBatch: Boolean) {
        if (rec.widgetOpcode != OP_SCROLL_VIEW) return
        val normalized = if (orientation == NsLegacyLayoutParams.ORIENTATION_HORIZONTAL) {
            NsLegacyLayoutParams.ORIENTATION_HORIZONTAL
        } else {
            NsLegacyLayoutParams.ORIENTATION_VERTICAL
        }
        if (rec.scrollOrientation == normalized) return
        rec.scrollOrientation = normalized

        val oldGroup = rec.view as? ViewGroup ?: return
        val child = if (oldGroup.childCount > 0) oldGroup.getChildAt(0) else null
        if (child != null) {
            oldGroup.removeView(child)
        }
        val ctx = oldGroup.context
        val newGroup: ViewGroup = if (normalized == NsLegacyLayoutParams.ORIENTATION_HORIZONTAL) {
            NsHorizontalScrollView(ctx)
        } else {
            NsVerticalScrollView(ctx)
        }
        newGroup.isVerticalScrollBarEnabled = rec.scrollBarIndicatorVisible
        newGroup.isHorizontalScrollBarEnabled = rec.scrollBarIndicatorVisible
        if (rec.scrollListenerEnabled) {
            oldGroup.setOnScrollChangeListener(null)
            attachScrollListener(rec, newGroup)
        }
        swapNodeView(rec, oldGroup, newGroup, inBatch)
        if (child != null) {
            newGroup.addView(child)
            val childRec = nodes[child.id]
            if (childRec != null) {
                markDirty(childRec, DIRTY_LP, inBatch)
            }
        }
        markDirty(rec, DIRTY_PADDING or DIRTY_BG, inBatch)
    }

    /* ============================================================================
     * Coalesced Per-Node Property Flush (runs ONCE per dirty node at onBatchEnd)
     * ============================================================================ */

    private fun flushRecord(rec: StandardNodeRecord) {
        val flags = rec.dirtyFlags
        rec.dirtyFlags = 0
        val view = rec.view

        if ((flags and DIRTY_PADDING) != 0) {
            view.setPadding(rec.padLeftPx, rec.padTopPx, rec.padRightPx, rec.padBottomPx)
        }

        if ((flags and DIRTY_BG) != 0) {
            applyBackgroundAndBorder(rec, view)
        }

        if ((flags and DIRTY_FONT) != 0) {
            val tv = view as? TextView
            if (tv != null) {
                val style = (if (rec.fontBold) Typeface.BOLD else 0) or
                    (if (rec.fontItalic) Typeface.ITALIC else 0)
                val family = rec.fontFamily
                val tf = when {
                    !family.isNullOrEmpty() -> Typeface.create(family, style)
                    style == Typeface.BOLD -> Typeface.DEFAULT_BOLD
                    style == Typeface.NORMAL -> Typeface.DEFAULT
                    else -> Typeface.create(Typeface.DEFAULT, style)
                }
                tv.setTypeface(tf)
            }
        }

        if ((flags and DIRTY_TEXT) != 0) {
            val tv = view as? TextView
            if (tv != null && !rec.inputSecure) {
                NsCompatHelpers.applyTextTransform(tv, rec.textTransform)
            }
        }

        if ((flags and DIRTY_LP) != 0) {
            syncLayoutParamsToParent(rec, view)
        }

        if ((flags and DIRTY_IMAGE) != 0) {
            val img = view as? ImageView
            val src = rec.lastImageSrc
            if (img != null && src != null) {
                applyImageSrc(img, src, rec.widthPx, rec.heightPx)
            }
        }
    }

    private fun applyBackgroundAndBorder(rec: StandardNodeRecord, view: View) {
        val bL = rec.borderLeftPx
        val bT = rec.borderTopPx
        val bR = rec.borderRightPx
        val bB = rec.borderBottomPx
        val hasBorder = bL > 0 || bT > 0 || bR > 0 || bB > 0
        val hasRadius = rec.radiusTLPx > 0f || rec.radiusTRPx > 0f || rec.radiusBRPx > 0f || rec.radiusBLPx > 0f

        if (!hasBorder && !hasRadius) {
            rec.bgDrawable = null
            rec.hasLayerBorder = false
            rec.borderLayerDrawable = null
            rec.borderEdgeDrawables = null
            rec.borderInnerDrawable = null
            rec.borderTopologyKey = 0
            if (rec.bgColorArgb != 0) {
                view.setBackgroundColor(rec.bgColorArgb)
                rec.hasBgApplied = true
            } else if (rec.hasBgApplied) {
                view.background = null
                rec.hasBgApplied = false
            }
            return
        }

        val uniformBorder = bL == bT && bT == bR && bR == bB &&
            rec.borderColorLeft == rec.borderColorTop &&
            rec.borderColorTop == rec.borderColorRight &&
            rec.borderColorRight == rec.borderColorBottom

        if (!hasBorder || uniformBorder) {
            rec.borderLayerDrawable = null
            rec.borderEdgeDrawables = null
            rec.borderInnerDrawable = null
            rec.borderTopologyKey = 0
            val gd = rec.bgDrawable ?: GradientDrawable().also { rec.bgDrawable = it }
            gd.setColor(rec.bgColorArgb)
            applyCornerRadii(gd, rec)
            if (hasBorder) {
                gd.setStroke(bL, rec.borderColorLeft)
            } else {
                gd.setStroke(0, 0)
            }
            if (rec.hasLayerBorder || view.background !== gd) {
                rec.hasLayerBorder = false
                view.background = gd
            }
            if (hasRadius) {
                view.outlineProvider = ViewOutlineProvider.BACKGROUND
                if (view is ImageView) {
                    view.clipToOutline = true
                }
            }
            rec.hasBgApplied = true
            return
        }

        // Asymmetric borders: draw background fill first, then exact per-edge strips using
        // LayerDrawable gravity + width/height so transparent backgrounds never bleed border color.
        // Cache and mutate LayerDrawable + inner/edge GradientDrawables in place whenever edge
        // topology hasn't changed.
        val topologyKey =
            (if (bL > 0) 1 else 0) or
                (if (bT > 0) 2 else 0) or
                (if (bR > 0) 4 else 0) or
                (if (bB > 0) 8 else 0)

        val cachedLayer = rec.borderLayerDrawable
        val cachedEdges = rec.borderEdgeDrawables
        val cachedInner = rec.borderInnerDrawable

        if (cachedLayer != null && cachedEdges != null && cachedInner != null && rec.borderTopologyKey == topologyKey) {
            applyInnerBorderFill(cachedInner, rec, hasRadius, bL, bT, bR, bB)
            cachedLayer.setLayerInset(0, bL, bT, bR, bB)
            var edgeIdx = 0
            if (bL > 0) {
                cachedEdges[edgeIdx].setColor(rec.borderColorLeft)
                cachedLayer.setLayerWidth(edgeIdx + 1, bL)
                edgeIdx++
            }
            if (bT > 0) {
                cachedEdges[edgeIdx].setColor(rec.borderColorTop)
                cachedLayer.setLayerHeight(edgeIdx + 1, bT)
                edgeIdx++
            }
            if (bR > 0) {
                cachedEdges[edgeIdx].setColor(rec.borderColorRight)
                cachedLayer.setLayerWidth(edgeIdx + 1, bR)
                edgeIdx++
            }
            if (bB > 0) {
                cachedEdges[edgeIdx].setColor(rec.borderColorBottom)
                cachedLayer.setLayerHeight(edgeIdx + 1, bB)
                edgeIdx++
            }
            if (view.background !== cachedLayer) {
                view.background = cachedLayer
            } else {
                cachedLayer.invalidateSelf()
            }
            if (hasRadius) {
                view.outlineProvider = ViewOutlineProvider.BACKGROUND
                if (view is ImageView) {
                    view.clipToOutline = true
                }
            }
            rec.hasLayerBorder = true
            rec.hasBgApplied = true
            return
        }

        val edgeList = ArrayList<GradientDrawable>(4)
        val layers = ArrayList<Drawable>(5)
        val layerSpecs = ArrayList<IntArray>(5) // [gravity, width, height, insL, insT, insR, insB]

        val innerFill = GradientDrawable()
        applyInnerBorderFill(innerFill, rec, hasRadius, bL, bT, bR, bB)
        layers.add(innerFill)
        layerSpecs.add(intArrayOf(Gravity.FILL, -1, -1, bL, bT, bR, bB))

        if (bL > 0) {
            val d = GradientDrawable()
            d.setColor(rec.borderColorLeft)
            edgeList.add(d)
            layers.add(d)
            layerSpecs.add(intArrayOf(Gravity.LEFT or Gravity.FILL_VERTICAL, bL, -1, 0, 0, 0, 0))
        }
        if (bT > 0) {
            val d = GradientDrawable()
            d.setColor(rec.borderColorTop)
            edgeList.add(d)
            layers.add(d)
            layerSpecs.add(intArrayOf(Gravity.TOP or Gravity.FILL_HORIZONTAL, -1, bT, 0, 0, 0, 0))
        }
        if (bR > 0) {
            val d = GradientDrawable()
            d.setColor(rec.borderColorRight)
            edgeList.add(d)
            layers.add(d)
            layerSpecs.add(intArrayOf(Gravity.RIGHT or Gravity.FILL_VERTICAL, bR, -1, 0, 0, 0, 0))
        }
        if (bB > 0) {
            val d = GradientDrawable()
            d.setColor(rec.borderColorBottom)
            edgeList.add(d)
            layers.add(d)
            layerSpecs.add(intArrayOf(Gravity.BOTTOM or Gravity.FILL_HORIZONTAL, -1, bB, 0, 0, 0, 0))
        }

        val layerDrawable = LayerDrawable(layers.toTypedArray())
        for (i in layerSpecs.indices) {
            val s = layerSpecs[i]
            layerDrawable.setLayerGravity(i, s[0])
            if (s[1] > 0) layerDrawable.setLayerWidth(i, s[1])
            if (s[2] > 0) layerDrawable.setLayerHeight(i, s[2])
            if (s[3] != 0 || s[4] != 0 || s[5] != 0 || s[6] != 0) {
                layerDrawable.setLayerInset(i, s[3], s[4], s[5], s[6])
            }
        }
        rec.bgDrawable = null
        rec.borderLayerDrawable = layerDrawable
        rec.borderEdgeDrawables = edgeList.toTypedArray()
        rec.borderInnerDrawable = innerFill
        rec.borderTopologyKey = topologyKey
        rec.hasLayerBorder = true
        rec.hasBgApplied = true
        view.background = layerDrawable
        if (hasRadius) {
            view.outlineProvider = ViewOutlineProvider.BACKGROUND
            if (view is ImageView) {
                view.clipToOutline = true
            }
        }
    }

    private fun applyInnerBorderFill(
        innerFill: GradientDrawable,
        rec: StandardNodeRecord,
        hasRadius: Boolean,
        bL: Int,
        bT: Int,
        bR: Int,
        bB: Int,
    ) {
        innerFill.setColor(rec.bgColorArgb)
        if (hasRadius) {
            val rTL = (rec.radiusTLPx - max(bL, bT)).coerceAtLeast(0f)
            val rTR = (rec.radiusTRPx - max(bR, bT)).coerceAtLeast(0f)
            val rBR = (rec.radiusBRPx - max(bR, bB)).coerceAtLeast(0f)
            val rBL = (rec.radiusBLPx - max(bL, bB)).coerceAtLeast(0f)
            innerFill.cornerRadii = floatArrayOf(rTL, rTL, rTR, rTR, rBR, rBR, rBL, rBL)
        } else {
            innerFill.cornerRadius = 0f
        }
    }

    private fun applyCornerRadii(gd: GradientDrawable, rec: StandardNodeRecord) {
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

    private fun syncLayoutParamsToParent(rec: StandardNodeRecord, view: View) {
        val parent = view.parent
        if (parent is NsLegacyLayoutGroup) {
            parent.applyAllChildParams(
                child = view,
                widthPx = rec.widthPx,
                heightPx = rec.heightPx,
                widthPercent = rec.widthPercent,
                heightPercent = rec.heightPercent,
                marginLeftPx = rec.marginLeftPx,
                marginTopPx = rec.marginTopPx,
                marginRightPx = rec.marginRightPx,
                marginBottomPx = rec.marginBottomPx,
                horizontalAlignment = rec.horizontalAlignment,
                verticalAlignment = rec.verticalAlignment,
                minWidthPx = rec.minWidthPx,
                minHeightPx = rec.minHeightPx,
                hasMaxSize = rec.hasMaxSize,
                maxWidthPx = rec.maxWidthPx,
                maxHeightPx = rec.maxHeightPx,
                maxWidthPercent = rec.maxWidthPercent,
                maxHeightPercent = rec.maxHeightPercent,
                hasGridCell = rec.hasGridCell && parent is NsGridLayout,
                gridRow = rec.gridRow,
                gridCol = rec.gridCol,
                gridRowSpan = rec.gridRowSpan,
                gridColSpan = rec.gridColSpan,
                hasDock = rec.hasDock && parent is NsDockLayout,
                dock = rec.dock,
                hasAbsPos = rec.hasAbsPos && parent is NsAbsoluteLayout,
                absLeftPx = rec.absLeftPx,
                absTopPx = rec.absTopPx,
                hasFlexItem = rec.hasFlexItem && parent is NsFlexboxLayout,
                flexGrow = rec.flexGrow,
                flexShrink = rec.flexShrink,
                flexAlignSelf = rec.flexAlignSelf,
                flexOrder = rec.flexOrder,
                flexBasisPx = rec.flexBasisPx,
                flexBasisPercent = rec.flexBasisPercent,
                flexWrapBefore = rec.flexWrapBefore,
            )
            return
        }

        if (parent is ViewGroup) {
            // Standard Android ViewGroup parent (e.g. NsVerticalScrollView, NsHorizontalScrollView,
            // NsRootContainer / FrameLayout). Preserve Wave 7 ScrollView cross-axis MATCH_PARENT
            // stretch so auto-sized stretched children fill their viewport cleanly.
            val isHorizScroll = parent is HorizontalScrollView
            val isVertScroll = parent is ScrollView
            val wPx = rec.widthPx
            val hPx = rec.heightPx
            val effectiveW = if (wPx == ViewGroup.LayoutParams.WRAP_CONTENT &&
                rec.widthPercent < 0f &&
                !isHorizScroll &&
                rec.horizontalAlignment == NsLegacyLayoutParams.ALIGN_STRETCH
            ) {
                ViewGroup.LayoutParams.MATCH_PARENT
            } else {
                wPx
            }
            val effectiveH = if (hPx == ViewGroup.LayoutParams.WRAP_CONTENT &&
                rec.heightPercent < 0f &&
                !isVertScroll &&
                rec.verticalAlignment == NsLegacyLayoutParams.ALIGN_STRETCH
            ) {
                ViewGroup.LayoutParams.MATCH_PARENT
            } else {
                hPx
            }

            val existing = view.layoutParams
            val lp = if (existing is ViewGroup.MarginLayoutParams) {
                existing
            } else {
                FrameLayout.LayoutParams(effectiveW, effectiveH)
            }
            val changed = lp.width != effectiveW ||
                lp.height != effectiveH ||
                lp.leftMargin != rec.marginLeftPx ||
                lp.topMargin != rec.marginTopPx ||
                lp.rightMargin != rec.marginRightPx ||
                lp.bottomMargin != rec.marginBottomPx ||
                existing !== lp
            if (changed) {
                lp.width = effectiveW
                lp.height = effectiveH
                lp.setMargins(rec.marginLeftPx, rec.marginTopPx, rec.marginRightPx, rec.marginBottomPx)
                view.layoutParams = lp
            }
            if (rec.minWidthPx > 0) view.minimumWidth = rec.minWidthPx
            if (rec.minHeightPx > 0) view.minimumHeight = rec.minHeightPx
        }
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
