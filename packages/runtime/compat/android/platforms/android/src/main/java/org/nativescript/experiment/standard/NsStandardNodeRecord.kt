package org.nativescript.experiment.standard

import android.annotation.SuppressLint
import android.os.Build
import android.text.Editable
import android.text.TextUtils
import android.text.TextWatcher
import android.text.method.KeyListener
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.widget.Button
import android.widget.EditText
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.SeekBar
import android.widget.TextView
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.LayerDrawable
import androidx.appcompat.widget.SearchView
import androidx.appcompat.widget.SwitchCompat
import org.nativescript.experiment.NsAbsoluteLayout
import org.nativescript.experiment.NsContentView
import org.nativescript.experiment.NsDockLayout
import org.nativescript.experiment.NsFlexboxLayout
import org.nativescript.experiment.NsGridLayout
import org.nativescript.experiment.NsHorizontalScrollView
import org.nativescript.experiment.NsHttpHelper
import org.nativescript.experiment.NsLegacyLayoutParams
import org.nativescript.experiment.NsStackLayout
import org.nativescript.experiment.NsVerticalScrollView
import org.nativescript.experiment.NsWrapLayout
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * Per-node mutable state record owned by [NsStandardBackend] for legacy/standard widgets
 * (`0xB0..0xC2`), coalescing LayoutParams, padding, background/border drawables, typography,
 * and control listeners across batched SAB operations.
 */
internal class StandardNodeRecord(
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
    var borderColorLeft: Int = NsStandardBackend.DEFAULT_BORDER_COLOR
    var borderColorTop: Int = NsStandardBackend.DEFAULT_BORDER_COLOR
    var borderColorRight: Int = NsStandardBackend.DEFAULT_BORDER_COLOR
    var borderColorBottom: Int = NsStandardBackend.DEFAULT_BORDER_COLOR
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

internal fun NsStandardBackend.createStandardView(nodeId: Int, op: Int, flags: Int): View {
    val ctx = host.getContext()
    val subtype = flags ushr 8

    val view: View = when (op) {
        NsStandardBackend.OP_CONTENT_VIEW -> NsContentView(ctx)
        NsStandardBackend.OP_STACK_LAYOUT -> NsStackLayout(ctx).also { stack ->
            if (subtype == NsLegacyLayoutParams.ORIENTATION_HORIZONTAL) {
                stack.setOrientation(NsLegacyLayoutParams.ORIENTATION_HORIZONTAL)
            }
        }
        NsStandardBackend.OP_GRID_LAYOUT -> NsGridLayout(ctx)
        NsStandardBackend.OP_FLEXBOX_LAYOUT -> NsFlexboxLayout(ctx)
        NsStandardBackend.OP_DOCK_LAYOUT -> NsDockLayout(ctx)
        NsStandardBackend.OP_WRAP_LAYOUT -> NsWrapLayout(ctx)
        NsStandardBackend.OP_ABSOLUTE_LAYOUT -> NsAbsoluteLayout(ctx)
        NsStandardBackend.OP_SCROLL_VIEW -> {
            if (subtype == NsLegacyLayoutParams.ORIENTATION_HORIZONTAL) {
                NsHorizontalScrollView(ctx)
            } else {
                NsVerticalScrollView(ctx)
            }
        }
        NsStandardBackend.OP_LABEL -> TextView(ctx).apply {
            isSingleLine = true
            ellipsize = null
            gravity = Gravity.START or Gravity.CENTER_VERTICAL
            includeFontPadding = true
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
        }
        NsStandardBackend.OP_BUTTON -> Button(ctx)
        NsStandardBackend.OP_IMAGE -> ImageView(ctx).apply {
            scaleType = ImageView.ScaleType.FIT_CENTER
        }
        NsStandardBackend.OP_VIEW_HOST -> NsContentView(ctx)
        NsStandardBackend.OP_TEXT_FIELD -> EditText(ctx).apply {
            isSingleLine = true
            gravity = Gravity.CENTER_VERTICAL or Gravity.START
            imeOptions = EditorInfo.IME_ACTION_DONE
        }
        NsStandardBackend.OP_TEXT_VIEW -> EditText(ctx).apply {
            isSingleLine = false
            gravity = Gravity.TOP or Gravity.START
        }
        NsStandardBackend.OP_SWITCH -> SwitchCompat(ctx).apply {
            showText = false
        }
        NsStandardBackend.OP_SLIDER -> SeekBar(ctx).apply {
            max = 100
            progress = 0
        }
        NsStandardBackend.OP_PROGRESS -> ProgressBar(ctx, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100
            progress = 0
        }
        NsStandardBackend.OP_ACTIVITY_INDICATOR -> ProgressBar(ctx).apply {
            isIndeterminate = true
            visibility = View.INVISIBLE
        }
        NsStandardBackend.OP_SEARCH_BAR -> SearchView(ctx).apply {
            setIconifiedByDefault(false)
            isIconified = false
        }
        else -> NsContentView(ctx)
    }

    view.id = nodeId
    val rec = StandardNodeRecord(nodeId = nodeId, widgetOpcode = op, view = view)
    if (op == NsStandardBackend.OP_SCROLL_VIEW) {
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

internal fun NsStandardBackend.destroyStandardView(nodeId: Int) {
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
            tryClearStandardOptionalGlide(view)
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

internal fun attachStandardViewToGroup(parentGroup: ViewGroup, childView: View, index: Int) {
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

@SuppressLint("ClickableViewAccessibility")
internal fun NsStandardBackend.applyStandardTapEnabled(rec: StandardNodeRecord, enabled: Boolean) {
    if (rec.tapEnabled == enabled) return
    rec.tapEnabled = enabled
    val view = rec.view
    if (enabled) {
        view.setOnClickListener {
            host.emitNodeEvent(rec.nodeId, "tap")
        }
    } else {
        view.setOnClickListener(null)
        if (rec.widgetOpcode != NsStandardBackend.OP_BUTTON) {
            view.isClickable = false
        }
    }
}

internal fun NsStandardBackend.wireStandardControlListeners(rec: StandardNodeRecord) {
    when (rec.widgetOpcode) {
        NsStandardBackend.OP_TEXT_FIELD -> {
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
        NsStandardBackend.OP_TEXT_VIEW -> {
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
        NsStandardBackend.OP_SWITCH -> {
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
        NsStandardBackend.OP_SLIDER -> {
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
        NsStandardBackend.OP_SEARCH_BAR -> {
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

internal fun NsStandardBackend.adoptStandardHostedView(
    rec: StandardNodeRecord?,
    handle: Int,
    inBatch: Boolean,
) {
    val hosted = if (handle == 0) null else host.takeHostedView(handle)
    if (rec == null) return
    if (hosted == null) {
        // Release adopted view and restore placeholder if present
        val oldAdopted = rec.adoptedView ?: return
        val placeholder = rec.placeholderView ?: NsContentView(oldAdopted.context)
        swapStandardNodeView(rec, oldAdopted, placeholder, inBatch)
        rec.adoptedView = null
        return
    }
    if (rec.view === hosted) return
    if (rec.placeholderView == null) {
        rec.placeholderView = rec.view
    }
    val oldView = rec.view
    rec.adoptedView = hosted
    swapStandardNodeView(rec, oldView, hosted, inBatch)
}

internal fun NsStandardBackend.swapStandardNodeView(
    rec: StandardNodeRecord,
    oldView: View,
    newView: View,
    inBatch: Boolean,
) {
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
        applyStandardTapEnabled(rec, true)
    }
    host.onNodeViewReplaced(rec.nodeId, newView)
    if (rec.hasCustomLp || rec.hasGridCell || rec.hasDock || rec.hasAbsPos || rec.hasFlexItem) {
        markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
    }
}
