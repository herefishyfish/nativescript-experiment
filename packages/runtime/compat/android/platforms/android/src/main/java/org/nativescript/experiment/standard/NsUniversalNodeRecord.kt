package org.nativescript.experiment.standard

import android.content.res.ColorStateList
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.LayerDrawable
import android.os.Build
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.SeekBar
import android.widget.TextView
import androidx.appcompat.widget.SwitchCompat
import org.nativescript.experiment.NsAndroidRuntime
import org.nativescript.experiment.NsFlexboxLayout
import org.nativescript.experiment.NsGridLayout
import org.nativescript.experiment.NsLegacyLayoutParams
import org.nativescript.experiment.NsVerticalScrollView
import java.util.Locale
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * Per-node mutable state record owned by [NsStandardUniversalAdapter] for universal kernel
 * widgets (`0xA0..0xAC`), `StyleProp` layout properties, and `MASON_VIEW_STYLE_PROPS`.
 */
internal class UniversalNodeRecord(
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
    var displayMode: Int = NsStandardUniversalAdapter.DISPLAY_FLEX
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
    var borderColorArgb: Int = NsStandardUniversalAdapter.DEFAULT_BORDER_COLOR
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

internal fun NsStandardUniversalAdapter.createUniversalView(
    nodeId: Int,
    op: Int,
    inBatch: Boolean,
): View? {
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
                displayMode = NsStandardUniversalAdapter.DISPLAY_BLOCK
            }
        }
        NsAndroidRuntime.OP_WIDGET_IMAGE -> {
            val img = ImageView(ctx).apply {
                scaleType = ImageView.ScaleType.FIT_CENTER
                adjustViewBounds = true
            }
            UniversalNodeRecord(nodeId, op, img).apply {
                displayMode = NsStandardUniversalAdapter.DISPLAY_BLOCK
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
                displayMode = NsStandardUniversalAdapter.DISPLAY_BLOCK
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
                displayMode = NsStandardUniversalAdapter.DISPLAY_BLOCK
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
                displayMode = NsStandardUniversalAdapter.DISPLAY_BLOCK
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
    wireUniversalControlListeners(rec)
    nodes[nodeId] = rec
    cachedId = nodeId
    cachedRec = rec
    layoutDirty = true
    if (rec.hasCustomLp || rec.hasFlexItem) {
        markDirty(rec, NsStandardUniversalAdapter.DIRTY_LP, inBatch)
    }
    return rec.view
}

internal fun NsStandardUniversalAdapter.destroyUniversalView(nodeId: Int): Boolean {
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

internal fun attachUniversalViewToGroup(parentGroup: ViewGroup, childView: View, index: Int) {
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

internal fun NsStandardUniversalAdapter.adoptUniversalHostedView(
    rec: UniversalNodeRecord,
    handle: Int,
    inBatch: Boolean,
) {
    val hosted = if (handle == 0) null else host.takeHostedView(handle)
    if (hosted == null) {
        val oldAdopted = rec.adoptedView ?: return
        val placeholder = rec.placeholderView ?: NsFlexboxLayout(oldAdopted.context).apply {
            setFlexDirection(NsLegacyLayoutParams.FLEX_DIRECTION_COLUMN)
        }
        swapUniversalNodeView(rec, oldAdopted, placeholder, reparentChildren = false, inBatch = inBatch)
        rec.adoptedView = null
        return
    }
    if (rec.view === hosted) return
    if (rec.placeholderView == null) {
        rec.placeholderView = rec.view
    }
    val oldView = rec.view
    rec.adoptedView = hosted
    swapUniversalNodeView(rec, oldView, hosted, reparentChildren = false, inBatch = inBatch)
}

internal fun NsStandardUniversalAdapter.ensureUniversalGridContainer(
    rec: UniversalNodeRecord,
    inBatch: Boolean,
): NsGridLayout? {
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
    swapUniversalNodeView(rec, oldView, grid, reparentChildren = true, inBatch = inBatch)
    return grid
}

internal fun NsStandardUniversalAdapter.ensureUniversalFlexContainer(
    rec: UniversalNodeRecord,
    inBatch: Boolean,
): NsFlexboxLayout? {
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
    swapUniversalNodeView(rec, oldView, flex, reparentChildren = true, inBatch = inBatch)
    return flex
}

internal fun NsStandardUniversalAdapter.swapUniversalNodeView(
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
                markDirty(childRec, NsStandardUniversalAdapter.DIRTY_LP, inBatch)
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
    markDirty(
        rec,
        NsStandardUniversalAdapter.DIRTY_PADDING or
            NsStandardUniversalAdapter.DIRTY_BG or
            NsStandardUniversalAdapter.DIRTY_LP,
        inBatch,
    )
}

internal fun NsStandardUniversalAdapter.wireUniversalControlListeners(rec: UniversalNodeRecord) {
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
            applyUniversalSwitchColors(sw, rec.switchOnColor, rec.switchOffColor)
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
            syncUniversalSeekBarRangeAndValue(rec, sb)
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
