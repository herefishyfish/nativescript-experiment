package org.nativescript.experiment.mason

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Outline
import android.graphics.PorterDuff
import android.text.Editable
import android.text.InputFilter
import android.text.InputType
import android.text.Layout
import android.text.Spanned
import android.text.StaticLayout
import android.text.TextWatcher
import android.text.method.PasswordTransformationMethod
import android.util.Log
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.ViewOutlineProvider
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.SeekBar
import androidx.appcompat.widget.SwitchCompat
import org.nativescript.experiment.NodeTable
import org.nativescript.experiment.NsAndroidRuntime
import org.nativescript.experiment.NsBackendHost
import org.nativescript.experiment.NsBackendIds
import org.nativescript.experiment.NsBackendVerifyResult
import org.nativescript.experiment.NsDynamicLayoutMeta
import org.nativescript.experiment.NsDynamicWidgetBackend
import org.nativescript.experiment.NsFormattedTextHelper
import org.nativescript.experiment.NsHostOpBackend
import org.nativescript.experiment.NsLayoutBackend
import org.nativescript.experiment.NsLayoutOpBackend
import org.nativescript.experiment.NsNodeSnapshot
import org.nativescript.experiment.NsRect
import org.nativescript.experiment.NsRootLayoutBackend
import org.nativescript.experiment.NsWidgetOpBackend
import org.nativescript.fontmanager.FontWeight
import org.nativescript.mason.masonkit.Dimension
import org.nativescript.mason.masonkit.Element
import org.nativescript.mason.masonkit.LengthPercentage
import org.nativescript.mason.masonkit.LengthPercentageAuto
import org.nativescript.mason.masonkit.Mason
import org.nativescript.mason.masonkit.MasonLayoutTree
import org.nativescript.mason.masonkit.Node
import org.nativescript.mason.masonkit.Point
import org.nativescript.mason.masonkit.Rect as MasonRect
import org.nativescript.mason.masonkit.enums.AlignItems
import org.nativescript.mason.masonkit.enums.AlignSelf
import org.nativescript.mason.masonkit.enums.BorderStyle
import org.nativescript.mason.masonkit.enums.BoxSizing
import org.nativescript.mason.masonkit.enums.Display
import org.nativescript.mason.masonkit.enums.FlexDirection
import org.nativescript.mason.masonkit.enums.FlexWrap
import org.nativescript.mason.masonkit.enums.GridAutoFlow
import org.nativescript.mason.masonkit.enums.JustifyContent
import org.nativescript.mason.masonkit.enums.ObjectFit
import org.nativescript.mason.masonkit.enums.Overflow
import org.nativescript.mason.masonkit.enums.Position
import org.nativescript.mason.masonkit.enums.TextAlign
import org.nativescript.mason.masonkit.Button as MasonButton
import org.nativescript.mason.masonkit.Img as MasonImg
import org.nativescript.mason.masonkit.Scroll as MasonScroll
import org.nativescript.mason.masonkit.TextView as MasonTextView
import org.nativescript.mason.masonkit.View as MasonView
import java.util.IdentityHashMap
import java.util.Locale
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * Synchronously detaches [view] from its current Android [ViewGroup] parent, working around
 * `MasonView.removeView()` queuing Android child removal asynchronously on the first call.
 */
private fun forceRemoveFromParent(view: View) {
    val firstParent = view.parent
    if (firstParent is ViewGroup) {
        firstParent.removeView(view)
        val secondParent = view.parent
        if (secondParent is ViewGroup) {
            secondParent.removeView(view)
        }
        val finalParent = view.parent
        if (finalParent is ViewGroup) {
            finalParent.removeViewInLayout(view)
        }
    }
}

/**
 * Node element hosting a view created outside MasonKit (legacy plugin `createNativeView()` or
 * cross-backend child from another [NsLayoutBackend], such as `BACKEND_DYNAMIC` widgets like
 * `"ns/FragmentHost"` and `"ns/ActionBar"`). Synchronizes the hosted view's `LayoutParams`,
 * `minimumWidth`/`minimumHeight`, margins, and visibility onto its own Mason `style` so Rust
 * MasonKit allocates the exact intended box instead of collapsing to 0x0.
 */
private class NsHostedViewBox(
    context: Context,
    mason: Mason,
    private val syncFromHostedLayoutParams: Boolean = false,
) : MasonView(context, mason) {
    var hosted: View? = null
        private set

    var onStyleMutated: (() -> Unit)? = null
    var onMarkStyleDirty: ((Element, Boolean) -> Unit)? = null

    private var syncingHostedStyle = false
    private var hasSyncedStyle = false
    private var lastLpWidth = Int.MIN_VALUE
    private var lastLpHeight = Int.MIN_VALUE
    private var lastMinWidth = Int.MIN_VALUE
    private var lastMinHeight = Int.MIN_VALUE
    private var lastMarginLeft = Int.MIN_VALUE
    private var lastMarginTop = Int.MIN_VALUE
    private var lastMarginRight = Int.MIN_VALUE
    private var lastMarginBottom = Int.MIN_VALUE
    private var lastVisibility = Int.MIN_VALUE
    private var lastMetaVersion = Int.MIN_VALUE

    fun setHosted(view: View?, inBatch: Boolean = false) {
        if (hosted === view) {
            if (view != null && syncFromHostedLayoutParams) {
                syncHostedStyle(inBatch = inBatch)
            }
            return
        }
        hosted?.let { removeViewInLayout(it) }
        hosted = view
        hasSyncedStyle = false
        if (view != null) {
            forceRemoveFromParent(view)
            val preservedLp = view.layoutParams ?: generateDefaultLayoutParams()
            addViewInLayout(view, -1, preservedLp, true)
            if (syncFromHostedLayoutParams) {
                syncHostedStyle(inBatch = inBatch)
            }
        }
        super.requestLayout()
    }

    fun syncHostedStyle(inBatch: Boolean = false) {
        val view = hosted ?: return
        if (syncingHostedStyle) return
        val lp = view.layoutParams
        val w = lp?.width ?: ViewGroup.LayoutParams.WRAP_CONTENT
        val h = lp?.height ?: ViewGroup.LayoutParams.WRAP_CONTENT
        val minW = view.minimumWidth.coerceAtLeast(0)
        val minH = view.minimumHeight.coerceAtLeast(0)
        val mlp = lp as? ViewGroup.MarginLayoutParams
        val ml = mlp?.leftMargin ?: 0
        val mt = mlp?.topMargin ?: 0
        val mr = mlp?.rightMargin ?: 0
        val mb = mlp?.bottomMargin ?: 0
        val vis = view.visibility
        val dynMeta = view.getTag(NsDynamicWidgetBackend.TAG_KEY_DYNAMIC_LAYOUT_META) as? NsDynamicLayoutMeta
        val metaVer = dynMeta?.version ?: -1

        if (hasSyncedStyle &&
            w == lastLpWidth &&
            h == lastLpHeight &&
            minW == lastMinWidth &&
            minH == lastMinHeight &&
            ml == lastMarginLeft &&
            mt == lastMarginTop &&
            mr == lastMarginRight &&
            mb == lastMarginBottom &&
            vis == lastVisibility &&
            metaVer == lastMetaVersion
        ) {
            return
        }

        hasSyncedStyle = true
        lastLpWidth = w
        lastLpHeight = h
        lastMinWidth = minW
        lastMinHeight = minH
        lastMarginLeft = ml
        lastMarginTop = mt
        lastMarginRight = mr
        lastMarginBottom = mb
        lastVisibility = vis
        lastMetaVersion = metaVer

        syncingHostedStyle = true
        try {
            onMarkStyleDirty?.invoke(this, inBatch)
            val s = this.style
            s.display = if (vis == View.GONE) Display.None else Display.Block
            s.boxSizing = BoxSizing.BorderBox

            var wrapMeasured = false
            fun ensureWrapMeasured() {
                if (wrapMeasured) return
                wrapMeasured = true
                val parentW = (parent as? View)?.width ?: 0
                val wSpec = when {
                    w > 0 -> MeasureSpec.makeMeasureSpec(w, MeasureSpec.EXACTLY)
                    w == ViewGroup.LayoutParams.MATCH_PARENT && parentW > 0 ->
                        MeasureSpec.makeMeasureSpec(parentW, MeasureSpec.EXACTLY)
                    parentW > 0 -> MeasureSpec.makeMeasureSpec(parentW, MeasureSpec.AT_MOST)
                    else -> MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
                }
                val hSpec = when {
                    h > 0 -> MeasureSpec.makeMeasureSpec(h, MeasureSpec.EXACTLY)
                    else -> MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
                }
                view.measure(wSpec, hSpec)
            }

            when {
                w == ViewGroup.LayoutParams.MATCH_PARENT -> {
                    s.setSizeWidth(Dimension.Percent(1f))
                    s.setMinSizeWidth(if (minW > 0) Dimension.Points(minW.toFloat()) else Dimension.Points(0f))
                }
                w > 0 -> {
                    s.setSizeWidth(Dimension.Points(w.toFloat()))
                    s.setMinSizeWidth(if (minW > 0) Dimension.Points(minW.toFloat()) else Dimension.Auto)
                }
                else -> {
                    ensureWrapMeasured()
                    val mw = maxOf(view.measuredWidth, minW)
                    if (mw > 0) {
                        s.setSizeWidth(Dimension.Points(mw.toFloat()))
                    } else {
                        s.setSizeWidth(Dimension.Percent(1f))
                    }
                    s.setMinSizeWidth(if (minW > 0) Dimension.Points(minW.toFloat()) else Dimension.Auto)
                }
            }

            when {
                h == ViewGroup.LayoutParams.MATCH_PARENT -> {
                    s.setSizeHeight(Dimension.Percent(1f))
                    s.flexGrow = 1f
                    s.flexShrink = 1f
                    s.setMinSizeHeight(if (minH > 0) Dimension.Points(minH.toFloat()) else Dimension.Points(0f))
                }
                h > 0 -> {
                    s.setSizeHeight(Dimension.Points(h.toFloat()))
                    s.flexGrow = 0f
                    s.flexShrink = 0f
                    s.setMinSizeHeight(if (minH > 0) Dimension.Points(minH.toFloat()) else Dimension.Auto)
                }
                else -> {
                    ensureWrapMeasured()
                    val mh = maxOf(view.measuredHeight, minH)
                    if (mh > 0) {
                        s.setSizeHeight(Dimension.Points(mh.toFloat()))
                        s.flexGrow = 0f
                        s.flexShrink = 0f
                    } else {
                        s.setSizeHeight(Dimension.Auto)
                        s.flexGrow = 0f
                        s.flexShrink = 1f
                    }
                    s.setMinSizeHeight(if (minH > 0) Dimension.Points(minH.toFloat()) else Dimension.Auto)
                }
            }

            s.setMarginLeft(ml.toFloat(), LengthPercentageAuto.Kind.Points.value)
            s.setMarginTop(mt.toFloat(), LengthPercentageAuto.Kind.Points.value)
            s.setMarginRight(mr.toFloat(), LengthPercentageAuto.Kind.Points.value)
            s.setMarginBottom(mb.toFloat(), LengthPercentageAuto.Kind.Points.value)

            if (dynMeta != null) {
                s.position = if (dynMeta.positionAbsolute) Position.Absolute else Position.Relative
                if (dynMeta.insetLeftPx != Int.MIN_VALUE) {
                    s.setInsetLeft(dynMeta.insetLeftPx.toFloat(), LengthPercentageAuto.Kind.Points.value)
                } else {
                    s.setInsetLeft(0f, LengthPercentageAuto.Kind.Auto.value)
                }
                if (dynMeta.insetTopPx != Int.MIN_VALUE) {
                    s.setInsetTop(dynMeta.insetTopPx.toFloat(), LengthPercentageAuto.Kind.Points.value)
                } else {
                    s.setInsetTop(0f, LengthPercentageAuto.Kind.Auto.value)
                }
                if (dynMeta.insetRightPx != Int.MIN_VALUE) {
                    s.setInsetRight(dynMeta.insetRightPx.toFloat(), LengthPercentageAuto.Kind.Points.value)
                } else {
                    s.setInsetRight(0f, LengthPercentageAuto.Kind.Auto.value)
                }
                if (dynMeta.insetBottomPx != Int.MIN_VALUE) {
                    s.setInsetBottom(dynMeta.insetBottomPx.toFloat(), LengthPercentageAuto.Kind.Points.value)
                } else {
                    s.setInsetBottom(0f, LengthPercentageAuto.Kind.Auto.value)
                }
                if (dynMeta.hasFlexItem) {
                    s.flexGrow = dynMeta.flexGrow
                    s.flexShrink = dynMeta.flexShrink
                }
            }
            onStyleMutated?.invoke()
        } finally {
            syncingHostedStyle = false
        }
    }

    override fun requestLayout() {
        if (hosted != null && !syncingHostedStyle) {
            if (syncFromHostedLayoutParams) {
                syncHostedStyle(inBatch = false)
            }
            onStyleMutated?.invoke()
        }
        super.requestLayout()
    }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        super.onLayout(changed, l, t, r, b)
        val view = hosted ?: return
        val innerW = (r - l - paddingLeft - paddingRight).coerceAtLeast(0)
        val innerH = (b - t - paddingTop - paddingBottom).coerceAtLeast(0)
        view.measure(
            MeasureSpec.makeMeasureSpec(innerW, MeasureSpec.EXACTLY),
            MeasureSpec.makeMeasureSpec(innerH, MeasureSpec.EXACTLY),
        )
        view.layout(paddingLeft, paddingTop, paddingLeft + innerW, paddingTop + innerH)
    }
}

/**
 * Leaf `MasonView` box hosting a standard Android form control (`EditText`, `SwitchCompat`,
 * `SeekBar`) as a pure Android child via `addViewInLayout` so Rust MasonKit computes box
 * layout, background, borders, radius, and shadows without creating an extra Mason child node.
 */
private class NsNativeControlBox(
    context: Context,
    mason: Mason,
    val control: View,
    private val centerControl: Boolean = false,
) : MasonView(context, mason) {
    init {
        addViewInLayout(control, -1, generateDefaultLayoutParams(), true)
    }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        super.onLayout(changed, l, t, r, b)
        val w = (r - l).coerceAtLeast(0)
        val h = (b - t).coerceAtLeast(0)
        val padL = paddingLeft
        val padT = paddingTop
        val padR = paddingRight
        val padB = paddingBottom
        val innerW = (w - padL - padR).coerceAtLeast(0)
        val innerH = (h - padT - padB).coerceAtLeast(0)
        if (centerControl) {
            control.measure(
                MeasureSpec.makeMeasureSpec(innerW, MeasureSpec.AT_MOST),
                MeasureSpec.makeMeasureSpec(innerH, MeasureSpec.AT_MOST),
            )
            val cw = control.measuredWidth.coerceAtMost(innerW)
            val ch = control.measuredHeight.coerceAtMost(innerH)
            val left = padL + ((innerW - cw) / 2)
            val top = padT + ((innerH - ch) / 2)
            control.layout(left, top, left + cw, top + ch)
        } else {
            control.measure(
                MeasureSpec.makeMeasureSpec(innerW, MeasureSpec.EXACTLY),
                MeasureSpec.makeMeasureSpec(innerH, MeasureSpec.EXACTLY),
            )
            control.layout(padL, padT, padL + innerW, padT + innerH)
        }
    }
}

/**
 * Native Rust MasonKit backend (`org.nativescript.mason.masonkit.*` + `libmasonnative.so`)
 * packaged cleanly inside `@ns-experiment/layout-mason`.
 *
 * Auto-discovered via `META-INF/services/org.nativescript.experiment.NsLayoutBackend` ONLY when
 * `@ns-experiment/layout-mason` is in the app's dependency graph. Defers `Mason.shared`
 * initialization until the first Mason node is actually created, so hybrid apps stay zero-Mason
 * on legacy-only screens.
 */
class NsMasonBackend :
    NsLayoutBackend,
    NsHostOpBackend,
    NsWidgetOpBackend,
    NsLayoutOpBackend,
    NsRootLayoutBackend {

    companion object {
        // Input widget prop IDs (0xA4) matching packages/widget-input/src/index.ts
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

        // Switch widget prop IDs (0xAB)
        private const val SWITCH_PROP_CHECKED = 1
        private const val SWITCH_PROP_ENABLED = 2
        private const val SWITCH_PROP_COLOR = 3
        private const val SWITCH_PROP_OFF_COLOR = 4

        // Slider widget prop IDs (0xAC)
        private const val SLIDER_PROP_VALUE = 1
        private const val SLIDER_PROP_MIN_VALUE = 2
        private const val SLIDER_PROP_MAX_VALUE = 3
        private const val SLIDER_PROP_STEP = 4
        private const val SLIDER_PROP_ENABLED = 5
        private const val SLIDER_PROP_COLOR = 6

        // Canonical StyleProp IDs matching packages/kernel/src/abi.ts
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

        // StyleUnit values matching packages/kernel/src/abi.ts
        private const val UNIT_AUTO = 0
        private const val UNIT_POINTS = 1
        private const val UNIT_PERCENT = 2
    }

    private data class NodeRecord(
        val nodeId: Int,
        val widgetOpcode: Int,
        val view: View,
        val element: Element,
        var lastRect: NsRect = NsRect(),
        var hasNativeLayout: Boolean = false,
        var lastText: String? = null,
        var lastImageSrc: String? = null,
        var bgColorRgba: Int = 0,
        var baseOpacity: Float = 1f,
        var suppressEvents: Boolean = false,
        var inputKeyboardType: Int = 0,
        var inputSecure: Boolean = false,
        var switchOnColor: Int = 0xFF00B894.toInt(),
        var switchOffColor: Int = 0xFF475569.toInt(),
        var sliderMin: Float = 0f,
        var sliderMax: Float = 100f,
        var sliderStep: Float = 1f,
        var sliderValue: Float = 0f,
        var hostedBox: NsHostedViewBox? = null,
        var cornerRadiusPx: Float = 0f,
        var hasShadowOutline: Boolean = false,
        var formattedSpannable: Spanned? = null,
        var hasSpanLinks: Boolean = false,
        var cachedLinkLayout: StaticLayout? = null,
        var cachedLinkLayoutWidth: Int = -1,
    )

    override val backendId: Int = NsBackendIds.BACKEND_MASON
    override val backendName: String = "mason"
    override val defaultPriority: Int = 200

    private lateinit var host: NsBackendHost
    private val nodes = NodeTable<NodeRecord>()
    private val dirtyStyleElements = ArrayList<Element>(64)
    private val destroyedDirtyElements = HashSet<Element>()
    private val externalChildWrappers = IdentityHashMap<View, NsHostedViewBox>()

    @Volatile
    private var masonInitialized: Boolean = false

    @Volatile
    private var inBatch: Boolean = false

    @Volatile
    private var layoutDirty: Boolean = true

    private var lastRootWidthSpec: Int = -1
    private var lastRootHeightSpec: Int = -1

    // Single-entry lookup cache for hot batch replay
    private var cachedId: Int = 0
    private var cachedRec: NodeRecord? = null

    override fun initialize(host: NsBackendHost) {
        this.host = host
    }

    private fun lookup(id: Int): NodeRecord? {
        if (id == cachedId && cachedRec != null) return cachedRec
        val rec = nodes[id]
        cachedId = id
        cachedRec = rec
        return rec
    }

    private fun ensureMasonInitialized() {
        if (masonInitialized) return
        synchronized(this) {
            if (masonInitialized) return
            val mason = Mason.shared
            mason.preflight = true
            val d = host.getDensity()
            mason.setDeviceScale(d)
            mason.setViewport(host.getViewportWidthDp(), host.getViewportHeightDp(), false)
            host.getHostActivity()?.let { activity ->
                mason.watchViewport(activity)
            }
            masonInitialized = true
            Log.i(
                NsAndroidRuntime.VERIFY_TAG,
                "[MASON_NATIVE] Initialized Mason.shared (preflight=true, scale=$d)",
            )
        }
    }

    override fun onActivityAttached(activity: Activity) {
        if (masonInitialized) {
            Mason.shared.watchViewport(activity)
        }
    }

    override fun onViewportChanged(widthDp: Float, heightDp: Float, density: Float) {
        if (masonInitialized) {
            Mason.shared.setDeviceScale(density)
            Mason.shared.setViewport(widthDp, heightDp, false)
        }
    }

    override fun onBatchBegin() {
        inBatch = true
        dirtyStyleElements.clear()
        destroyedDirtyElements.clear()
        cachedId = 0
        cachedRec = null
    }

    override fun onBatchEnd(isUiRoot: Boolean, rootNodeId: Int) {
        flushDirtyStyles()
        inBatch = false
        cachedId = 0
        cachedRec = null
    }

    override fun isLayoutDirty(): Boolean = layoutDirty

    override fun markLayoutDirty() {
        layoutDirty = true
    }

    override fun getNodeCount(): Int = nodes.size

    override fun getNativeView(nodeId: Int): View? = nodes[nodeId]?.view

    override fun createView(nodeId: Int, widgetOpcode: Int, flags: Int, inBatch: Boolean): View? {
        if (nodeId == 0 || nodes.containsKey(nodeId)) return nodes[nodeId]?.view
        ensureMasonInitialized()
        val mason = Mason.shared
        val ctx = host.getContext()
        val d = host.getDensity()
        val op = widgetOpcode and 0xFF

        val element: Element = when (op) {
            NsAndroidRuntime.OP_WIDGET_TEXT -> {
                MasonTextView(ctx, mason).also { tv ->
                    markStyleDirty(tv, inBatch)
                    tv.style.display = Display.Block
                    tv.style.boxSizing = BoxSizing.BorderBox
                }
            }
            NsAndroidRuntime.OP_WIDGET_IMAGE -> {
                MasonImg(ctx, mason).also { img ->
                    markStyleDirty(img, inBatch)
                    img.style.display = Display.Block
                    img.style.boxSizing = BoxSizing.BorderBox
                    img.objectFit = ObjectFit.Contain
                }
            }
            NsAndroidRuntime.OP_WIDGET_SCROLL -> {
                MasonScroll(ctx, mason).also { scroll ->
                    markStyleDirty(scroll, inBatch)
                    scroll.style.display = Display.Flex
                    scroll.style.flexDirection = FlexDirection.Column
                    scroll.style.alignItems = AlignItems.Stretch
                    scroll.style.flexShrink = 1f
                    scroll.style.setMinSizeWidth(Dimension.Points(0f))
                    scroll.style.setMinSizeHeight(Dimension.Points(0f))
                    scroll.style.overflowX = Overflow.Hidden
                    scroll.style.overflowY = Overflow.Scroll
                    scroll.style.boxSizing = BoxSizing.BorderBox
                    scroll.visibleOverflowScrolls = true
                    scroll.enableScrollX = false
                    scroll.enableScrollY = true
                }
            }
            NsAndroidRuntime.OP_WIDGET_BUTTON -> {
                MasonButton(ctx, mason).also { btn ->
                    markStyleDirty(btn, inBatch)
                    btn.style.display = Display.Flex
                    btn.style.alignItems = AlignItems.Center
                    btn.style.justifyContent = JustifyContent.Center
                    btn.style.textAlign = TextAlign.Center
                    btn.style.boxSizing = BoxSizing.BorderBox
                }
            }
            NsAndroidRuntime.OP_WIDGET_INPUT,
            NsAndroidRuntime.OP_WIDGET_SWITCH,
            NsAndroidRuntime.OP_WIDGET_SLIDER -> {
                createNativeControlElement(ctx, mason, op, d, inBatch)
            }
            else -> {
                MasonView(ctx, mason).also { v ->
                    markStyleDirty(v, inBatch)
                    v.style.display = Display.Flex
                    v.style.flexDirection = FlexDirection.Column
                    v.style.alignItems = AlignItems.Stretch
                    v.style.boxSizing = BoxSizing.BorderBox
                }
            }
        }

        val view = element.view
        view.id = nodeId
        val record = NodeRecord(
            nodeId = nodeId,
            widgetOpcode = op,
            view = view,
            element = element,
        )
        wireNativeControlListeners(record)
        nodes[nodeId] = record
        cachedId = nodeId
        cachedRec = record
        layoutDirty = true
        commitIfImmediate(element, inBatch)
        return view
    }

    override fun destroyView(nodeId: Int) {
        if (cachedId == nodeId) {
            cachedId = 0
            cachedRec = null
        }
        val record = nodes.remove(nodeId) ?: return
        layoutDirty = true
        releaseHostedView(record)
        if (record.element.style.inBatch) {
            destroyedDirtyElements.add(record.element)
        }
        val parent = record.view.parent
        if (parent is ViewGroup) {
            parent.removeView(record.view)
        } else {
            record.element.node.parent?.removeChild(record.element.node)
        }
    }

    override fun attachChild(parentId: Int, childId: Int, index: Int) {
        val parentRec = lookup(parentId) ?: return
        val childRec = nodes[childId] ?: return
        val parentGroup = parentRec.view as? ViewGroup ?: return
        val childView = childRec.view
        if (parentGroup === childView) return

        layoutDirty = true
        val existingParent = childView.parent
        if (existingParent is ViewGroup) {
            existingParent.removeView(childView)
        } else {
            childRec.element.node.parent?.removeChild(childRec.element.node)
        }
        val currentCount = parentRec.element.node.getChildCount()
        if (index < 0 || index >= currentCount) {
            parentGroup.addView(childView)
        } else {
            parentGroup.addView(childView, index)
        }
    }

    override fun detachChild(parentId: Int, childId: Int) {
        val parentRec = lookup(parentId) ?: return
        val childRec = nodes[childId] ?: return
        val parentGroup = parentRec.view as? ViewGroup ?: return
        layoutDirty = true
        parentGroup.removeView(childRec.view)
    }

    override fun attachExternalChild(parentId: Int, childView: View, index: Int) {
        val parentRec = lookup(parentId) ?: return
        val parentGroup = parentRec.view as? ViewGroup ?: return
        if (parentGroup === childView) return
        ensureMasonInitialized()

        layoutDirty = true
        val wrapper = externalChildWrappers[childView] ?: NsHostedViewBox(
            parentGroup.context,
            Mason.shared,
            syncFromHostedLayoutParams = true,
        ).also { box ->
            box.onStyleMutated = { layoutDirty = true }
            box.onMarkStyleDirty = { el, batch -> markStyleDirty(el, batch) }
            markStyleDirty(box, inBatch)
            box.style.display = Display.Block
            box.style.boxSizing = BoxSizing.BorderBox
            externalChildWrappers[childView] = box
        }
        wrapper.setHosted(childView, inBatch)
        forceRemoveFromParent(wrapper)

        val currentCount = parentRec.element.node.getChildCount()
        if (index < 0 || index >= currentCount) {
            parentGroup.addView(wrapper)
        } else {
            parentGroup.addView(wrapper, index)
        }
    }

    override fun detachExternalChild(parentId: Int, childView: View) {
        val parentRec = lookup(parentId) ?: return
        val parentGroup = parentRec.view as? ViewGroup ?: return
        val wrapper = externalChildWrappers.remove(childView)
        layoutDirty = true
        if (wrapper != null) {
            wrapper.setHosted(null)
            parentGroup.removeView(wrapper)
        } else {
            parentGroup.removeView(childView)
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
    }

    override fun onNodeA11yLabelChanged(nodeId: Int, label: String?) {
        val rec = nodes[nodeId] ?: return
        val box = rec.view as? NsNativeControlBox ?: return
        box.control.contentDescription = label
    }

    @SuppressLint("ClickableViewAccessibility")
    override fun onNodeClickableChanged(nodeId: Int, clickable: Boolean) {
        val record = nodes[nodeId] ?: return
        val view = record.view
        if (clickable) {
            view.isClickable = true
            view.isFocusable = true
            view.setOnClickListener {
                host.emitNodeEvent(record.nodeId, "tap")
            }
            view.setOnTouchListener { v, event ->
                when (event.actionMasked) {
                    MotionEvent.ACTION_DOWN -> {
                        v.alpha = (record.baseOpacity * 0.72f).coerceIn(0f, 1f)
                    }
                    MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                        v.alpha = record.baseOpacity
                    }
                }
                false
            }
        } else {
            view.setOnClickListener(null)
            view.setOnTouchListener(null)
            view.isClickable = false
            view.isFocusable = false
            view.alpha = record.baseOpacity
        }
    }

    /* ============================================================================
     * NsHostOpBackend
     * ============================================================================ */

    override fun dispatchHostOp(
        opcode: Int,
        propId: Int,
        nodeId: Int,
        arg0: Int,
        arg1: Int,
        inBatch: Boolean,
    ) {
        val record = lookup(nodeId)
        if ((opcode and 0xFF) == NsAndroidRuntime.OP_HOST_ADOPT_VIEW) {
            adoptHostedView(record, arg0, inBatch)
            cachedId = 0
            cachedRec = null
            return
        }
        if (record == null) return
        val view = record.view
        val element = record.element
        when (opcode and 0xFF) {
            NsAndroidRuntime.OP_HOST_SET_BG_COLOR -> {
                record.bgColorRgba = arg0
                markStyleDirty(element, inBatch)
                element.style.backgroundColor = NsAndroidRuntime.rgbaToAndroidColor(arg0)
                commitIfImmediate(element, inBatch)
            }
            NsAndroidRuntime.OP_HOST_SET_OPACITY -> {
                val opacity = Float.fromBits(arg0).coerceIn(0f, 1f)
                record.baseOpacity = opacity
                view.alpha = opacity
            }
            NsAndroidRuntime.OP_HOST_SET_VISIBILITY -> {
                layoutDirty = true
                view.visibility = when (arg0) {
                    1 -> View.INVISIBLE
                    2 -> View.GONE
                    else -> View.VISIBLE
                }
                if (!inBatch) view.requestLayout()
            }
            NsAndroidRuntime.OP_HOST_SET_CLIP -> {
                layoutDirty = true
                val clip = arg0 != 0
                markStyleDirty(element, inBatch)
                if (clip) {
                    if (element !is MasonScroll) {
                        element.style.overflowX = Overflow.Hidden
                        element.style.overflowY = Overflow.Hidden
                    }
                } else if (element !is MasonScroll) {
                    element.style.overflowX = Overflow.Visible
                    element.style.overflowY = Overflow.Visible
                }
                view.clipToOutline = clip
                if (view is ViewGroup) {
                    view.clipChildren = clip
                    view.clipToPadding = clip
                }
                commitIfImmediate(element, inBatch)
            }
        }
    }

    private fun adoptHostedView(record: NodeRecord?, handle: Int, inBatch: Boolean) {
        val view = if (handle == 0) null else host.takeHostedView(handle)
        if (record == null) return
        val existing = record.hostedBox
        if (existing != null) {
            existing.setHosted(view)
            layoutDirty = true
            return
        }
        if (view == null) return
        if (record.element.node.getChildCount() > 0) {
            Log.w(
                NsAndroidRuntime.VERIFY_TAG,
                "[HOSTED_VIEW] node ${record.nodeId} already has children; plugin view not hosted",
            )
            return
        }
        ensureMasonInitialized()
        val parent = record.view.parent as? ViewGroup
        val index = parent?.indexOfChild(record.view) ?: -1
        parent?.removeView(record.view)
        val box = NsHostedViewBox(record.view.context, Mason.shared)
        markStyleDirty(box, inBatch)
        box.style.display = Display.Block
        box.style.boxSizing = BoxSizing.BorderBox
        box.setHosted(view)
        box.id = record.nodeId
        val swapped = record.copy(view = box, element = box, hostedBox = box)
        nodes[record.nodeId] = swapped
        if (host.isNodeClickable(record.nodeId)) {
            onNodeClickableChanged(record.nodeId, true)
        }
        if (parent != null) {
            if (index >= 0) parent.addView(box, index) else parent.addView(box)
        }
        host.onNodeViewReplaced(record.nodeId, box)
        layoutDirty = true
    }

    private fun releaseHostedView(record: NodeRecord) {
        record.hostedBox?.setHosted(null)
    }

    /* ============================================================================
     * NsWidgetOpBackend
     * ============================================================================ */

    override fun dispatchWidgetProp(
        opcode: Int,
        nodeId: Int,
        propId: Int,
        arg0: Int,
        arg1: Int,
        inBatch: Boolean,
    ) {
        val record = lookup(nodeId) ?: return
        val element = record.element
        val style = element.style
        val d = host.getDensity()
        when (opcode and 0xFF) {
            NsAndroidRuntime.OP_WIDGET_VIEW, NsAndroidRuntime.OP_WIDGET_SCROLL -> {
                when (propId) {
                    1 -> { // CORNER_RADIUS (f32 dp)
                        val px = Float.fromBits(arg0).coerceAtLeast(0f) * d
                        record.cornerRadiusPx = px
                        val lp = if (px > 0f) LengthPercentage.Points(px) else LengthPercentage.Zero
                        val pt = Point(lp, lp)
                        markStyleDirty(element, inBatch)
                        style.borderTopLeftRadius = pt
                        style.borderTopRightRadius = pt
                        style.borderBottomRightRadius = pt
                        style.borderBottomLeftRadius = pt
                        commitIfImmediate(element, inBatch)
                        if (record.hasShadowOutline) {
                            record.view.invalidateOutline()
                        }
                    }
                    2 -> { // BORDER_WIDTH (f32 dp)
                        layoutDirty = true
                        val px = Float.fromBits(arg0).coerceAtLeast(0f) * d
                        val lp = if (px > 0f) LengthPercentage.Points(px) else LengthPercentage.Zero
                        markStyleDirty(element, inBatch)
                        style.borderWidth = MasonRect.uniform(lp)
                        style.setBorderStyle(if (px > 0f) BorderStyle.Solid else BorderStyle.None)
                        commitIfImmediate(element, inBatch)
                    }
                    3 -> { // BORDER_COLOR (0xRRGGBBAA)
                        markStyleDirty(element, inBatch)
                        style.setBorderColor(NsAndroidRuntime.rgbaToAndroidColor(arg0))
                        commitIfImmediate(element, inBatch)
                    }
                }
            }
            NsAndroidRuntime.OP_WIDGET_TEXT, NsAndroidRuntime.OP_WIDGET_BUTTON -> {
                when (propId) {
                    2 -> { // FONT_SIZE
                        layoutDirty = true
                        markStyleDirty(element, inBatch)
                        style.fontSize = Float.fromBits(arg0).coerceAtLeast(1f)
                        commitIfImmediate(element, inBatch)
                    }
                    3 -> { // COLOR (0xRRGGBBAA)
                        markStyleDirty(element, inBatch)
                        style.color = NsAndroidRuntime.rgbaToAndroidColor(arg0)
                        commitIfImmediate(element, inBatch)
                    }
                    4 -> { // TEXT_ALIGN
                        markStyleDirty(element, inBatch)
                        style.textAlign = when (arg0) {
                            1 -> TextAlign.Center
                            2 -> TextAlign.Right
                            else -> TextAlign.Left
                        }
                        commitIfImmediate(element, inBatch)
                    }
                    5 -> { // MAX_LINES
                        layoutDirty = true
                        markStyleDirty(element, inBatch)
                        style.lineClamp = arg0.coerceAtLeast(0)
                        commitIfImmediate(element, inBatch)
                    }
                    6 -> { // BOLD / font-weight
                        layoutDirty = true
                        markStyleDirty(element, inBatch)
                        style.fontWeight = when {
                            arg0 == 0 -> FontWeight.Normal
                            arg0 == 1 -> FontWeight.Bold
                            arg0 >= 100 -> FontWeight.from(arg0)
                            else -> FontWeight.Normal
                        }
                        commitIfImmediate(element, inBatch)
                    }
                }
            }
            NsAndroidRuntime.OP_WIDGET_IMAGE -> {
                val img = record.view as? MasonImg ?: return
                when (propId) {
                    2 -> {
                        markStyleDirty(element, inBatch)
                        img.objectFit = when (arg0) {
                            0 -> ObjectFit.None
                            2 -> ObjectFit.Cover
                            3 -> ObjectFit.Fill
                            4 -> ObjectFit.ScaleDown
                            else -> ObjectFit.Contain
                        }
                        commitIfImmediate(element, inBatch)
                    }
                    3 -> {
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
                applyControlWidgetProp(record, opcode and 0xFF, propId, arg0)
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
        val record = lookup(nodeId) ?: return
        val op = opcode and 0xFF
        if ((op == NsAndroidRuntime.OP_WIDGET_TEXT || op == NsAndroidRuntime.OP_WIDGET_BUTTON) &&
            propId == NsAndroidRuntime.TEXT_PROP_FORMATTED_SPANS
        ) {
            applyFormattedSpans(record, value)
            return
        }
        if (propId >= NsAndroidRuntime.STR_PROP_GRID_TEMPLATE_COLUMNS &&
            propId <= NsAndroidRuntime.STR_PROP_GRID_AUTO_COLUMNS
        ) {
            applyMasonStringStyleProp(record, propId, value, inBatch)
            return
        }
        when (op) {
            NsAndroidRuntime.OP_WIDGET_TEXT, NsAndroidRuntime.OP_WIDGET_BUTTON -> {
                if (propId == 1) {
                    record.lastText = value
                    record.formattedSpannable = null
                    record.hasSpanLinks = false
                    record.cachedLinkLayout = null
                    val tv = record.view as? MasonTextView
                    if (tv != null) {
                        if (!host.isNodeClickable(nodeId)) {
                            tv.setOnTouchListener(null)
                        }
                        tv.textContent = value
                        val sz = tv.style.size
                        if (sz.width == Dimension.Auto || sz.height == Dimension.Auto) {
                            layoutDirty = true
                        } else {
                            tv.invalidate()
                        }
                    }
                }
            }
            NsAndroidRuntime.OP_WIDGET_IMAGE -> {
                if (propId == 1) {
                    record.lastImageSrc = value
                    val img = record.view as? MasonImg
                    if (img != null) {
                        applyImageSrc(img, value)
                    }
                }
            }
            NsAndroidRuntime.OP_WIDGET_INPUT -> {
                applyControlWidgetStr(record, NsAndroidRuntime.OP_WIDGET_INPUT, propId, value)
            }
        }
    }

    private fun applyImageSrc(img: MasonImg, src: String) {
        if (src.isEmpty()) {
            img.setImageDrawable(null)
            return
        }
        if (src.startsWith("res://")) {
            val resName = src.removePrefix("res://")
            val ctx = img.context
            val resId = ctx.resources.getIdentifier(resName, "drawable", ctx.packageName)
            if (resId != 0) {
                img.setImageResource(resId)
                return
            }
        }
        img.src = src
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun applyFormattedSpans(record: NodeRecord, spansJson: String) {
        val tv = record.view as? MasonTextView ?: return
        val result = NsFormattedTextHelper.buildSpannable(spansJson, host.getDensity()) { link ->
            host.emitNodeValueEvent(record.nodeId, "spanTap", link)
        } ?: return
        record.lastText = result.plainText
        record.formattedSpannable = result.spannable
        record.hasSpanLinks = result.hasLinks
        record.cachedLinkLayout = null
        record.cachedLinkLayoutWidth = -1
        tv.text = result.spannable
        layoutDirty = true
        tv.requestLayout()
        tv.invalidate()

        if (result.hasLinks) {
            val slop = ViewConfiguration.get(tv.context).scaledTouchSlop.toFloat().coerceAtLeast(8f)
            var downX = 0f
            var downY = 0f
            tv.setOnTouchListener { v, event ->
                val spanned = record.formattedSpannable ?: return@setOnTouchListener false
                when (event.actionMasked) {
                    MotionEvent.ACTION_DOWN -> {
                        downX = event.x
                        downY = event.y
                        // Only claim DOWN if view isn't clickable so ACTION_UP arrives; if clickable,
                        // Android already delivers ACTION_UP to this listener.
                        !v.isClickable
                    }
                    MotionEvent.ACTION_UP -> {
                        if (abs(event.x - downX) <= slop && abs(event.y - downY) <= slop) {
                            val innerW = (tv.width - tv.paddingLeft - tv.paddingRight).coerceAtLeast(1)
                            val layout = if (record.cachedLinkLayout != null && record.cachedLinkLayoutWidth == innerW) {
                                record.cachedLinkLayout
                            } else {
                                StaticLayout.Builder
                                    .obtain(spanned, 0, spanned.length, tv.paint, innerW)
                                    .setAlignment(Layout.Alignment.ALIGN_NORMAL)
                                    .build()
                                    .also {
                                        record.cachedLinkLayout = it
                                        record.cachedLinkLayoutWidth = innerW
                                    }
                            }
                            val lx = event.x - tv.paddingLeft
                            val ly = event.y - tv.paddingTop
                            NsFormattedTextHelper.hitTestClickableSpan(layout, spanned, lx, ly, v)
                        } else {
                            false
                        }
                    }
                    else -> false
                }
            }
        } else if (!host.isNodeClickable(record.nodeId)) {
            tv.setOnTouchListener(null)
        }
    }

    private fun applyBoxShadowElevation(record: NodeRecord, raw: String, d: Float) {
        val view = record.view
        val s = raw.trim().lowercase(Locale.US)
        if (s.isEmpty() || s == "none") {
            view.elevation = 0f
            if (record.hasShadowOutline) {
                record.hasShadowOutline = false
                view.outlineProvider = ViewOutlineProvider.BACKGROUND
                view.invalidateOutline()
            }
            return
        }
        val nums = ArrayList<Float>(4)
        for (tok in s.split(Regex("\\s+"))) {
            if (tok.startsWith("rgb") || tok.startsWith("#") || tok == "inset") break
            val v = tok.removeSuffix("px").removeSuffix("dp").removeSuffix("dip").toFloatOrNull()
            if (v != null) nums.add(abs(v))
        }
        val blur = nums.getOrNull(2) ?: nums.getOrNull(1) ?: 4f
        val elevDp = (blur * 0.25f).coerceIn(0f, 10f)
        view.elevation = elevDp * d
        if (elevDp > 0f) {
            if (!record.hasShadowOutline) {
                record.hasShadowOutline = true
                view.outlineProvider = object : ViewOutlineProvider() {
                    override fun getOutline(v: View, outline: Outline) {
                        val w = v.width
                        val h = v.height
                        if (w <= 0 || h <= 0) {
                            outline.setEmpty()
                            return
                        }
                        val maxR = minOf(w, h) * 0.5f
                        val r = record.cornerRadiusPx.coerceIn(0f, maxR)
                        outline.setRoundRect(0, 0, w, h, r)
                        outline.alpha = 1f
                    }
                }
            }
            view.invalidateOutline()
        } else if (record.hasShadowOutline) {
            record.hasShadowOutline = false
            view.outlineProvider = ViewOutlineProvider.BACKGROUND
            view.invalidateOutline()
        }
    }

    private fun applyMasonStringStyleProp(
        record: NodeRecord,
        propId: Int,
        value: String,
        inBatch: Boolean,
    ) {
        val element = record.element
        val style = element.style
        val d = host.getDensity()
        if (propId == NsAndroidRuntime.STR_PROP_BOX_SHADOW) {
            // Use Android RenderThread elevation + rounded outline instead of MasonKit's
            // style.boxShadow, which suppresses MasonView backgroundColor fill on Android.
            applyBoxShadowElevation(record, value, d)
            return
        }
        markStyleDirty(element, inBatch)
        when (propId) {
            NsAndroidRuntime.STR_PROP_GRID_TEMPLATE_COLUMNS -> { layoutDirty = true; style.gridTemplateColumns = value }
            NsAndroidRuntime.STR_PROP_GRID_TEMPLATE_ROWS -> { layoutDirty = true; style.gridTemplateRows = value }
            NsAndroidRuntime.STR_PROP_GRID_COLUMN -> { layoutDirty = true; style.gridColumn = value }
            NsAndroidRuntime.STR_PROP_GRID_ROW -> { layoutDirty = true; style.gridRow = value }
            NsAndroidRuntime.STR_PROP_BACKGROUND -> style.background = value
            NsAndroidRuntime.STR_PROP_BORDER_RADIUS -> {
                style.borderRadius = value
                val firstRadiusDp = value.trim().split(Regex("\\s+")).firstOrNull()
                    ?.removeSuffix("px")?.removeSuffix("dp")?.removeSuffix("dip")?.toFloatOrNull()
                if (firstRadiusDp != null && firstRadiusDp.isFinite()) {
                    record.cornerRadiusPx = firstRadiusDp.coerceAtLeast(0f) * d
                    if (record.hasShadowOutline) {
                        record.view.invalidateOutline()
                    }
                }
            }
            NsAndroidRuntime.STR_PROP_BORDER -> { layoutDirty = true; style.border = value }
            NsAndroidRuntime.STR_PROP_OVERFLOW_X -> {
                layoutDirty = true
                val ov = parseOverflow(value)
                style.overflowX = ov
                if (element is MasonScroll) {
                    element.enableScrollX = (ov == Overflow.Scroll || ov == Overflow.Auto)
                }
            }
            NsAndroidRuntime.STR_PROP_OVERFLOW_Y -> {
                layoutDirty = true
                val ov = parseOverflow(value)
                style.overflowY = ov
                if (element is MasonScroll) {
                    element.enableScrollY = (ov == Overflow.Scroll || ov == Overflow.Auto)
                }
            }
            NsAndroidRuntime.STR_PROP_GRID_AUTO_FLOW -> { layoutDirty = true; style.gridAutoFlow = parseGridAutoFlow(value) }
            NsAndroidRuntime.STR_PROP_GRID_AUTO_ROWS -> { layoutDirty = true; style.gridAutoRows = value }
            NsAndroidRuntime.STR_PROP_GRID_AUTO_COLUMNS -> { layoutDirty = true; style.gridAutoColumns = value }
        }
        commitIfImmediate(element, inBatch)
    }

    private fun parseOverflow(raw: String): Overflow = when (raw.trim().lowercase(Locale.US)) {
        "hidden" -> Overflow.Hidden
        "scroll" -> Overflow.Scroll
        "clip" -> Overflow.Clip
        "auto" -> Overflow.Auto
        else -> Overflow.Visible
    }

    private fun parseGridAutoFlow(raw: String): GridAutoFlow = when (raw.trim().lowercase(Locale.US)) {
        "column" -> GridAutoFlow.Column
        "row dense", "row-dense" -> GridAutoFlow.RowDense
        "column dense", "column-dense" -> GridAutoFlow.ColumnDense
        else -> GridAutoFlow.Row
    }

    /* ============================================================================
     * NsLayoutOpBackend (Rust MasonKit Style & Compute)
     * ============================================================================ */

    private fun toDimension(value: Float, unit: Int, density: Float): Dimension = when (unit) {
        UNIT_AUTO -> Dimension.Auto
        UNIT_PERCENT -> Dimension.Percent(value / 100f)
        UNIT_POINTS -> if (value.isNaN()) Dimension.Auto else Dimension.Points(value * density)
        else -> if (value.isNaN()) Dimension.Auto else Dimension.Points(value * density)
    }

    override fun setStyleF32(nodeId: Int, propId: Int, value: Float, unit: Int, inBatch: Boolean) {
        val record = lookup(nodeId) ?: return
        layoutDirty = true
        val element = record.element
        val style = element.style
        val d = host.getDensity()
        markStyleDirty(element, inBatch)
        when (propId) {
            STYLE_WIDTH -> style.setSizeWidth(toDimension(value, unit, d))
            STYLE_HEIGHT -> style.setSizeHeight(toDimension(value, unit, d))
            STYLE_MIN_WIDTH -> style.setMinSizeWidth(toDimension(value, unit, d))
            STYLE_MIN_HEIGHT -> style.setMinSizeHeight(toDimension(value, unit, d))
            STYLE_MAX_WIDTH -> style.setMaxSizeWidth(toDimension(value, unit, d))
            STYLE_MAX_HEIGHT -> style.setMaxSizeHeight(toDimension(value, unit, d))
            STYLE_FLEX_GROW -> style.flexGrow = if (value.isNaN()) 0f else value
            STYLE_FLEX_SHRINK -> style.flexShrink = if (value.isNaN()) 1f else value
            STYLE_FLEX_BASIS -> style.flexBasis = toDimension(value, unit, d)
            STYLE_GAP -> {
                val gapType = if (unit == UNIT_PERCENT) LengthPercentage.Kind.Percent.value else LengthPercentage.Kind.Points.value
                val gapVal = if (unit == UNIT_PERCENT) value / 100f else if (value.isNaN()) 0f else value * d
                style.setGap(gapVal, gapType, gapVal, gapType)
            }
            STYLE_ROW_GAP -> {
                val gapType = if (unit == UNIT_PERCENT) LengthPercentage.Kind.Percent.value else LengthPercentage.Kind.Points.value
                val gapVal = if (unit == UNIT_PERCENT) value / 100f else if (value.isNaN()) 0f else value * d
                style.setGapRow(gapVal, gapType)
            }
            STYLE_COLUMN_GAP -> {
                val gapType = if (unit == UNIT_PERCENT) LengthPercentage.Kind.Percent.value else LengthPercentage.Kind.Points.value
                val gapVal = if (unit == UNIT_PERCENT) value / 100f else if (value.isNaN()) 0f else value * d
                style.setGapColumn(gapVal, gapType)
            }
            STYLE_ASPECT_RATIO -> style.aspectRatio = if (value.isNaN() || value <= 0f) null else value
        }
        commitIfImmediate(element, inBatch)
    }

    override fun setStyleI32(nodeId: Int, propId: Int, value: Int, inBatch: Boolean) {
        val record = lookup(nodeId) ?: return
        layoutDirty = true
        val element = record.element
        val style = element.style
        markStyleDirty(element, inBatch)
        when (propId) {
            STYLE_DISPLAY -> {
                val display = when (value) {
                    0 -> Display.Flex
                    1 -> Display.Block
                    2 -> Display.None
                    3 -> Display.Grid
                    4 -> Display.Inline
                    5 -> Display.InlineBlock
                    6 -> Display.InlineFlex
                    7 -> Display.InlineGrid
                    else -> Display.Flex
                }
                style.display = display
                record.view.visibility = if (display == Display.None) View.GONE else View.VISIBLE
            }
            STYLE_FLEX_DIRECTION -> {
                style.flexDirection = when (value) {
                    0 -> FlexDirection.Row
                    2 -> FlexDirection.RowReverse
                    3 -> FlexDirection.ColumnReverse
                    else -> FlexDirection.Column
                }
            }
            STYLE_FLEX_WRAP -> {
                style.flexWrap = when (value) {
                    1 -> FlexWrap.Wrap
                    2 -> FlexWrap.WrapReverse
                    else -> FlexWrap.NoWrap
                }
            }
            STYLE_JUSTIFY_CONTENT -> {
                style.justifyContent = when (value) {
                    0 -> JustifyContent.FlexStart
                    1 -> JustifyContent.FlexEnd
                    2 -> JustifyContent.Center
                    3 -> JustifyContent.SpaceBetween
                    4 -> JustifyContent.SpaceAround
                    5 -> JustifyContent.SpaceEvenly
                    else -> JustifyContent.FlexStart
                }
            }
            STYLE_ALIGN_ITEMS -> {
                style.alignItems = when (value) {
                    0 -> AlignItems.Stretch
                    1 -> AlignItems.FlexStart
                    2 -> AlignItems.FlexEnd
                    3 -> AlignItems.Center
                    4 -> AlignItems.Baseline
                    else -> AlignItems.Stretch
                }
            }
            STYLE_ALIGN_SELF -> {
                style.alignSelf = when (value) {
                    0 -> AlignSelf.Normal
                    1 -> AlignSelf.Stretch
                    2 -> AlignSelf.FlexStart
                    3 -> AlignSelf.FlexEnd
                    4 -> AlignSelf.Center
                    5 -> AlignSelf.Baseline
                    else -> AlignSelf.Normal
                }
            }
            STYLE_POSITION_TYPE -> {
                style.position = when (value) {
                    1 -> Position.Absolute
                    else -> Position.Relative
                }
            }
        }
        commitIfImmediate(element, inBatch)
    }

    override fun setStyleEdgesF32(
        nodeId: Int,
        propId: Int,
        value: Float,
        edgeMask: Int,
        inBatch: Boolean,
    ) {
        val record = lookup(nodeId) ?: return
        layoutDirty = true
        val element = record.element
        val style = element.style
        val d = host.getDensity()
        val px = if (value.isNaN()) 0f else value * d
        val top = (edgeMask and 1) != 0
        val right = (edgeMask and 2) != 0
        val bottom = (edgeMask and 4) != 0
        val left = (edgeMask and 8) != 0
        val all = top && right && bottom && left
        markStyleDirty(element, inBatch)
        when (propId) {
            STYLE_MARGIN -> {
                val t = LengthPercentageAuto.Kind.Points.value
                if (all) {
                    style.setMarginWithValueType(px, t)
                } else {
                    if (top) style.setMarginTop(px, t)
                    if (right) style.setMarginRight(px, t)
                    if (bottom) style.setMarginBottom(px, t)
                    if (left) style.setMarginLeft(px, t)
                }
            }
            STYLE_PADDING -> {
                val t = LengthPercentage.Kind.Points.value
                if (all) {
                    style.setPaddingWithValueType(px, t)
                } else {
                    if (top) style.setPaddingTop(px, t)
                    if (right) style.setPaddingRight(px, t)
                    if (bottom) style.setPaddingBottom(px, t)
                    if (left) style.setPaddingLeft(px, t)
                }
            }
            STYLE_BORDER -> {
                val lp = if (px > 0f) LengthPercentage.Points(px) else LengthPercentage.Zero
                val bs = if (px > 0f) BorderStyle.Solid else BorderStyle.None
                if (all) {
                    style.borderWidth = MasonRect.uniform(lp)
                    style.setBorderStyle(bs)
                } else {
                    if (top) { style.borderTopWidth = lp; style.borderTopStyle = bs }
                    if (right) { style.borderRightWidth = lp; style.borderRightStyle = bs }
                    if (bottom) { style.borderBottomWidth = lp; style.borderBottomStyle = bs }
                    if (left) { style.borderLeftWidth = lp; style.borderLeftStyle = bs }
                }
            }
            STYLE_INSET -> {
                val t = if (value.isNaN()) LengthPercentageAuto.Kind.Auto.value else LengthPercentageAuto.Kind.Points.value
                if (all) {
                    style.setInsetWithValueType(px, t)
                } else {
                    if (top) style.setInsetTop(px, t)
                    if (right) style.setInsetRight(px, t)
                    if (bottom) style.setInsetBottom(px, t)
                    if (left) style.setInsetLeft(px, t)
                }
            }
        }
        commitIfImmediate(element, inBatch)
    }

    override fun resetStyle(nodeId: Int, inBatch: Boolean) {
        val record = lookup(nodeId) ?: return
        layoutDirty = true
        val element = record.element
        val style = element.style
        markStyleDirty(element, inBatch)
        style.display = if (record.widgetOpcode == NsAndroidRuntime.OP_WIDGET_TEXT ||
            record.widgetOpcode == NsAndroidRuntime.OP_WIDGET_IMAGE
        ) {
            Display.Block
        } else {
            Display.Flex
        }
        style.flexDirection = FlexDirection.Column
        style.flexWrap = FlexWrap.NoWrap
        style.justifyContent = JustifyContent.FlexStart
        style.alignItems = AlignItems.Stretch
        style.alignSelf = AlignSelf.Normal
        style.position = Position.Relative
        style.setSizeWidth(Dimension.Auto)
        style.setSizeHeight(Dimension.Auto)
        if (element is MasonScroll) {
            style.setMinSizeWidth(Dimension.Points(0f))
            style.setMinSizeHeight(Dimension.Points(0f))
            style.overflowX = Overflow.Hidden
            style.overflowY = Overflow.Scroll
            element.enableScrollX = false
            element.enableScrollY = true
        } else {
            style.setMinSizeWidth(Dimension.Auto)
            style.setMinSizeHeight(Dimension.Auto)
        }
        style.setMaxSizeWidth(Dimension.Auto)
        style.setMaxSizeHeight(Dimension.Auto)
        style.flexGrow = 0f
        style.flexShrink = 1f
        style.flexBasis = Dimension.Auto
        val zeroPt = LengthPercentage.Kind.Points.value
        style.setGap(0f, zeroPt, 0f, zeroPt)
        style.aspectRatio = null
        style.setMarginWithValueType(0f, LengthPercentageAuto.Kind.Points.value)
        style.setPaddingWithValueType(0f, zeroPt)
        style.borderWidth = MasonRect.zero
        style.setBorderStyle(BorderStyle.None)
        style.setInsetWithValueType(0f, LengthPercentageAuto.Kind.Auto.value)
        commitIfImmediate(element, inBatch)
    }

    override fun computeLayout(rootId: Int, availableWidth: Float, availableHeight: Float) {
        val record = lookup(rootId) ?: return
        flushDirtyStyles()
        layoutRoot(record, availableWidth, availableHeight, host.getDensity())
    }

    override fun getRect(nodeId: Int): NsRect? {
        val record = nodes[nodeId] ?: return null
        return readNodeRectDp(record)
    }

    override fun applyFrame(
        nodeId: Int,
        x: Float,
        y: Float,
        width: Float,
        height: Float,
        inBatch: Boolean,
    ) {
        val record = nodes[nodeId] ?: return
        record.lastRect = NsRect(x, y, width, height)
        val d = host.getDensity()
        val xPx = x * d
        val yPx = y * d
        val wPx = width.coerceAtLeast(0f) * d
        val hPx = height.coerceAtLeast(0f) * d
        val style = record.element.style
        markStyleDirty(record.element, inBatch)
        if (record.view.parent is Element) {
            style.position = Position.Absolute
            style.setInsetLeft(xPx, LengthPercentageAuto.Kind.Points.value)
            style.setInsetTop(yPx, LengthPercentageAuto.Kind.Points.value)
        }
        style.setSizeWidth(Dimension.Points(wPx))
        style.setSizeHeight(Dimension.Points(hPx))
        commitIfImmediate(record.element, inBatch)

        val leftPx = xPx.roundToInt()
        val topPx = yPx.roundToInt()
        val widthInt = wPx.roundToInt()
        val heightInt = hPx.roundToInt()
        val v = record.view
        v.measure(
            View.MeasureSpec.makeMeasureSpec(widthInt, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(heightInt, View.MeasureSpec.EXACTLY),
        )
        v.layout(leftPx, topPx, leftPx + widthInt, topPx + heightInt)
    }

    private fun layoutRoot(record: NodeRecord, availW: Float, availH: Float, d: Float) {
        val rootView = record.view
        if (rootView.parent is Element) {
            if (!layoutDirty && record.hasNativeLayout) return
            val wPx = if (availW.isFinite() && availW > 0f) availW * d else -2f
            val hPx = if (availH.isFinite() && availH > 0f) availH * d else -2f
            applyComputedLayout(record.element, record.element.computeAndLayout(wPx, hPx))
            layoutDirty = false
            record.hasNativeLayout = true
            return
        }
        val wSpec = rootMeasureSpec(rootView, horizontal = true, availW, d)
        val hSpec = rootMeasureSpec(rootView, horizontal = false, availH, d)
        val specsChanged = wSpec != lastRootWidthSpec || hSpec != lastRootHeightSpec
        if (!layoutDirty && !specsChanged && record.hasNativeLayout && !rootView.isLayoutRequested) return
        rootView.measure(wSpec, hSpec)
        val left = rootView.left
        val top = rootView.top
        rootView.layout(left, top, left + rootView.measuredWidth, top + rootView.measuredHeight)
        lastRootWidthSpec = wSpec
        lastRootHeightSpec = hSpec
        layoutDirty = false
        record.hasNativeLayout = true
    }

    private fun rootMeasureSpec(rootView: View, horizontal: Boolean, availDp: Float, d: Float): Int {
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
            val childDimension = if (horizontal) {
                lp?.width ?: ViewGroup.LayoutParams.MATCH_PARENT
            } else {
                lp?.height ?: ViewGroup.LayoutParams.MATCH_PARENT
            }
            return ViewGroup.getChildMeasureSpec(
                View.MeasureSpec.makeMeasureSpec(parentSize, View.MeasureSpec.EXACTLY),
                used,
                childDimension,
            )
        }
        return if (availDp.isFinite() && availDp > 0f) {
            View.MeasureSpec.makeMeasureSpec((availDp * d).roundToInt(), View.MeasureSpec.EXACTLY)
        } else {
            View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
        }
    }

    private fun readNodeRectDp(record: NodeRecord): NsRect {
        val node = record.element.node
        val d = host.getDensity().toDouble()
        val computedW = node.computedWidth
        val computedH = node.computedHeight
        val computedX = node.computedX
        val computedY = node.computedY
        val hasMasonTree = record.hasNativeLayout ||
            node.computedWidth > 0f ||
            node.computedHeight > 0f ||
            node.computedX != 0f ||
            node.computedY != 0f
        if (hasMasonTree && computedW.isFinite() && computedH.isFinite()) {
            return NsRect(
                x = (computedX.toDouble() / d).toFloat(),
                y = (computedY.toDouble() / d).toFloat(),
                width = (computedW.toDouble() / d).toFloat(),
                height = (computedH.toDouble() / d).toFloat(),
            )
        }
        return record.lastRect
    }

    /* ============================================================================
     * Native Form Controls hosted in MasonView boxes (0xA4 Input, 0xAB Switch, 0xAC Slider)
     * ============================================================================ */

    private fun createNativeControlElement(
        ctx: Context,
        mason: Mason,
        op: Int,
        density: Float,
        inBatch: Boolean,
    ): Element {
        val d = density.coerceAtLeast(1f)
        return when (op) {
            NsAndroidRuntime.OP_WIDGET_INPUT -> {
                val et = EditText(ctx).apply {
                    background = null
                    setTextColor(0xFFF8FAFC.toInt())
                    setHintTextColor(0xFF94A3B8.toInt())
                    textSize = 15f
                    isSingleLine = true
                    gravity = Gravity.CENTER_VERTICAL or Gravity.START
                    imeOptions = EditorInfo.IME_ACTION_DONE
                    inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
                    val padH = (12f * d).roundToInt()
                    val padV = (4f * d).roundToInt()
                    setPadding(padH, padV, padH, padV)
                }
                NsNativeControlBox(ctx, mason, et, centerControl = false).also { box ->
                    markStyleDirty(box, inBatch)
                    box.style.display = Display.Block
                    box.style.boxSizing = BoxSizing.BorderBox
                    box.style.setSizeHeight(Dimension.Points(46f * d))
                    box.style.setMinSizeHeight(Dimension.Points(36f * d))
                }
            }
            NsAndroidRuntime.OP_WIDGET_SWITCH -> {
                val sw = SwitchCompat(ctx).apply {
                    showText = false
                }
                NsNativeControlBox(ctx, mason, sw, centerControl = true).also { box ->
                    markStyleDirty(box, inBatch)
                    box.style.display = Display.Block
                    box.style.boxSizing = BoxSizing.BorderBox
                    box.style.setSizeWidth(Dimension.Points(56f * d))
                    box.style.setSizeHeight(Dimension.Points(34f * d))
                }
            }
            else -> { // OP_WIDGET_SLIDER
                val sb = SeekBar(ctx).apply {
                    max = 100
                    progress = 0
                    val tint = ColorStateList.valueOf(0xFF00B894.toInt())
                    progressTintList = tint
                    thumbTintList = tint
                    progressBackgroundTintList = ColorStateList.valueOf(0xFF334155.toInt())
                }
                NsNativeControlBox(ctx, mason, sb, centerControl = false).also { box ->
                    markStyleDirty(box, inBatch)
                    box.style.display = Display.Block
                    box.style.boxSizing = BoxSizing.BorderBox
                    box.style.flexShrink = 1f
                    box.style.setSizeHeight(Dimension.Points(36f * d))
                    box.style.setMinSizeWidth(Dimension.Points(80f * d))
                }
            }
        }
    }

    private fun wireNativeControlListeners(record: NodeRecord) {
        val box = record.view as? NsNativeControlBox ?: return
        when (record.widgetOpcode) {
            NsAndroidRuntime.OP_WIDGET_INPUT -> {
                val et = box.control as? EditText ?: return
                et.addTextChangedListener(object : TextWatcher {
                    override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
                    override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
                    override fun afterTextChanged(s: Editable?) {
                        if (record.suppressEvents) return
                        val next = s?.toString() ?: ""
                        record.lastText = next
                        host.emitNodeValueEvent(record.nodeId, "textChange", next)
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
                        host.emitNodeValueEvent(record.nodeId, "returnPress", current)
                    }
                    false
                }
            }
            NsAndroidRuntime.OP_WIDGET_SWITCH -> {
                val sw = box.control as? SwitchCompat ?: return
                applySwitchColors(sw, record.switchOnColor, record.switchOffColor)
                sw.setOnCheckedChangeListener { _, isChecked ->
                    if (record.suppressEvents) return@setOnCheckedChangeListener
                    host.emitNodeValueEvent(
                        record.nodeId,
                        "checkedChange",
                        if (isChecked) "true" else "false",
                    )
                }
            }
            NsAndroidRuntime.OP_WIDGET_SLIDER -> {
                val sb = box.control as? SeekBar ?: return
                syncSeekBarRangeAndValue(record, sb)
                sb.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                    override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
                        if (!fromUser || record.suppressEvents) return
                        val steps = sb.max.coerceAtLeast(1)
                        val span = (record.sliderMax - record.sliderMin).coerceAtLeast(0.0001f)
                        val raw = record.sliderMin + (progress.toFloat() / steps.toFloat()) * span
                        val value = if (record.sliderStep > 0f) {
                            val snapped = record.sliderMin +
                                ((raw - record.sliderMin) / record.sliderStep).roundToInt() * record.sliderStep
                            snapped.coerceIn(record.sliderMin, record.sliderMax)
                        } else {
                            raw.coerceIn(record.sliderMin, record.sliderMax)
                        }
                        record.sliderValue = value
                        val formatted = if (abs(value - value.roundToInt().toFloat()) < 0.0001f) {
                            value.roundToInt().toString()
                        } else {
                            String.format(Locale.US, "%.2f", value)
                        }
                        host.emitNodeValueEvent(record.nodeId, "valueChange", formatted)
                    }

                    override fun onStartTrackingTouch(seekBar: SeekBar?) {}
                    override fun onStopTrackingTouch(seekBar: SeekBar?) {}
                })
            }
        }
    }

    private fun applyInputType(record: NodeRecord, et: EditText, keyboardType: Int, secure: Boolean) {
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
        val prevSuppress = record.suppressEvents
        record.suppressEvents = true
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
            record.suppressEvents = prevSuppress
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

    private fun syncSeekBarRangeAndValue(record: NodeRecord, sb: SeekBar) {
        val minVal = record.sliderMin
        val maxVal = record.sliderMax.coerceAtLeast(minVal + 0.0001f)
        val span = maxVal - minVal
        val steps = if (record.sliderStep > 0f) {
            (span / record.sliderStep).roundToInt().coerceIn(1, 10000)
        } else {
            1000
        }
        val clamped = record.sliderValue.coerceIn(minVal, maxVal)
        val progress = (((clamped - minVal) / span) * steps).roundToInt().coerceIn(0, steps)
        record.suppressEvents = true
        try {
            if (sb.max != steps) sb.max = steps
            if (sb.progress != progress) sb.progress = progress
        } finally {
            record.suppressEvents = false
        }
    }

    private fun applyControlWidgetProp(record: NodeRecord, op: Int, propId: Int, arg0: Int) {
        val box = record.view as? NsNativeControlBox ?: return
        when (op) {
            NsAndroidRuntime.OP_WIDGET_INPUT -> {
                val et = box.control as? EditText ?: return
                when (propId) {
                    INPUT_PROP_KEYBOARD_TYPE -> {
                        record.inputKeyboardType = arg0
                        applyInputType(record, et, record.inputKeyboardType, record.inputSecure)
                    }
                    INPUT_PROP_SECURE -> {
                        record.inputSecure = arg0 != 0
                        applyInputType(record, et, record.inputKeyboardType, record.inputSecure)
                    }
                    INPUT_PROP_EDITABLE -> {
                        val editable = arg0 != 0
                        et.isEnabled = editable
                        et.isFocusable = editable
                        et.isFocusableInTouchMode = editable
                        et.alpha = if (editable) 1f else 0.55f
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
                    INPUT_PROP_FONT_SIZE -> et.textSize = Float.fromBits(arg0).coerceAtLeast(1f)
                    INPUT_PROP_COLOR -> et.setTextColor(NsAndroidRuntime.rgbaToAndroidColor(arg0))
                    INPUT_PROP_HINT_COLOR -> et.setHintTextColor(NsAndroidRuntime.rgbaToAndroidColor(arg0))
                }
            }
            NsAndroidRuntime.OP_WIDGET_SWITCH -> {
                val sw = box.control as? SwitchCompat ?: return
                when (propId) {
                    SWITCH_PROP_CHECKED -> {
                        val checked = arg0 != 0
                        if (sw.isChecked != checked) {
                            record.suppressEvents = true
                            try {
                                sw.isChecked = checked
                            } finally {
                                record.suppressEvents = false
                            }
                        }
                    }
                    SWITCH_PROP_ENABLED -> {
                        val enabled = arg0 != 0
                        sw.isEnabled = enabled
                        sw.alpha = if (enabled) 1f else 0.45f
                    }
                    SWITCH_PROP_COLOR -> {
                        record.switchOnColor = NsAndroidRuntime.rgbaToAndroidColor(arg0)
                        applySwitchColors(sw, record.switchOnColor, record.switchOffColor)
                    }
                    SWITCH_PROP_OFF_COLOR -> {
                        record.switchOffColor = NsAndroidRuntime.rgbaToAndroidColor(arg0)
                        applySwitchColors(sw, record.switchOnColor, record.switchOffColor)
                    }
                }
            }
            NsAndroidRuntime.OP_WIDGET_SLIDER -> {
                val sb = box.control as? SeekBar ?: return
                when (propId) {
                    SLIDER_PROP_VALUE -> {
                        val v = Float.fromBits(arg0)
                        if (v.isFinite()) {
                            record.sliderValue = v
                            syncSeekBarRangeAndValue(record, sb)
                        }
                    }
                    SLIDER_PROP_MIN_VALUE -> {
                        val v = Float.fromBits(arg0)
                        if (v.isFinite()) {
                            record.sliderMin = v
                            syncSeekBarRangeAndValue(record, sb)
                        }
                    }
                    SLIDER_PROP_MAX_VALUE -> {
                        val v = Float.fromBits(arg0)
                        if (v.isFinite()) {
                            record.sliderMax = v
                            syncSeekBarRangeAndValue(record, sb)
                        }
                    }
                    SLIDER_PROP_STEP -> {
                        val v = Float.fromBits(arg0)
                        if (v.isFinite()) {
                            record.sliderStep = v.coerceAtLeast(0f)
                            syncSeekBarRangeAndValue(record, sb)
                        }
                    }
                    SLIDER_PROP_ENABLED -> {
                        val enabled = arg0 != 0
                        sb.isEnabled = enabled
                        sb.alpha = if (enabled) 1f else 0.45f
                    }
                    SLIDER_PROP_COLOR -> {
                        val tint = ColorStateList.valueOf(NsAndroidRuntime.rgbaToAndroidColor(arg0))
                        sb.progressTintList = tint
                        sb.thumbTintList = tint
                    }
                }
            }
        }
    }

    private fun applyControlWidgetStr(record: NodeRecord, op: Int, propId: Int, value: String) {
        if (op != NsAndroidRuntime.OP_WIDGET_INPUT) return
        val box = record.view as? NsNativeControlBox ?: return
        val et = box.control as? EditText ?: return
        when (propId) {
            INPUT_PROP_TEXT -> {
                record.lastText = value
                val current = et.text?.toString() ?: ""
                if (current != value) {
                    record.suppressEvents = true
                    try {
                        et.setText(value)
                        et.setSelection(value.length)
                    } finally {
                        record.suppressEvents = false
                    }
                }
            }
            INPUT_PROP_HINT -> et.hint = value
        }
    }

    /* ============================================================================
     * Style batching & diagnostics
     * ============================================================================ */

    private fun markStyleDirty(element: Element, inBatch: Boolean) {
        if (inBatch || this.inBatch) {
            val style = element.style
            if (!style.inBatch) {
                style.inBatch = true
                dirtyStyleElements.add(element)
            }
        }
    }

    private fun flushDirtyStyles() {
        val count = dirtyStyleElements.size
        if (count == 0) return
        val hasDestroyed = destroyedDirtyElements.isNotEmpty()
        for (i in 0 until count) {
            val el = dirtyStyleElements[i]
            if (hasDestroyed && destroyedDirtyElements.contains(el)) continue
            val style = el.style
            if (style.inBatch) {
                style.inBatch = false
            }
        }
        dirtyStyleElements.clear()
        if (hasDestroyed) {
            destroyedDirtyElements.clear()
        }
    }

    private fun commitIfImmediate(element: Element, inBatch: Boolean) {
        if (!inBatch && !this.inBatch) {
            Mason.shared.requestLayout(element.view)
            element.view.invalidate()
        }
    }

    override fun verifyRenderedNodes(): NsBackendVerifyResult {
        var hasView = false
        var hasText = false
        var anyImage = false
        var hasImage = false
        for (rec in nodes.values) {
            val r = readNodeRectDp(rec)
            if (!r.x.isFinite() || !r.y.isFinite() || !r.width.isFinite() || !r.height.isFinite()) {
                return NsBackendVerifyResult(valid = false)
            }
            if (r.width < 0f || r.height < 0f) {
                return NsBackendVerifyResult(valid = false)
            }
            if (rec.view.visibility == View.GONE ||
                rec.element.style.display == Display.None ||
                (r.width <= 0f && r.height <= 0f)
            ) {
                continue
            }
            if (r.width <= 0f || r.height <= 0f) {
                return NsBackendVerifyResult(valid = false)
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

    override fun collectNodeSnapshots(out: MutableList<NsNodeSnapshot>) {
        for (rec in nodes.values) {
            val v = rec.view
            val extraJson = if (v is MasonScroll) {
                "\"scroll\":{\"scrollY\":${v.scrollY},\"contentHeight\":${v.scrollContentHeight}," +
                    "\"enableScrollY\":${v.enableScrollY}," +
                    "\"overflowX\":\"${v.style.overflowX.cssValue}\"," +
                    "\"overflowY\":\"${v.style.overflowY.cssValue}\"}"
            } else {
                null
            }
            val extraLog = if (v is MasonScroll) {
                " scroll=(y=${v.scrollY},contentH=${v.scrollContentHeight},enY=${v.enableScrollY},ovY=${v.style.overflowY.cssValue})"
            } else {
                null
            }
            out.add(
                NsNodeSnapshot(
                    nodeId = rec.nodeId,
                    backendName = backendName,
                    widgetOpcode = rec.widgetOpcode,
                    view = v,
                    rect = readNodeRectDp(rec),
                    text = rec.lastText,
                    src = rec.lastImageSrc,
                    extraJson = extraJson,
                    extraLogInfo = extraLog,
                ),
            )
        }
    }

    private val applyLayoutFlatMethod: java.lang.reflect.Method? by lazy {
        try {
            Class.forName("org.nativescript.mason.masonkit.ElementKt").getMethod(
                "applyLayoutFlat",
                Element::class.java,
                Node::class.java,
                MasonLayoutTree::class.java,
            )
        } catch (_: Throwable) {
            null
        }
    }

    private fun applyComputedLayout(rootEl: Element, tree: MasonLayoutTree) {
        val m = applyLayoutFlatMethod
        if (m != null && tree.nodeCount > 0) {
            m.invoke(null, rootEl, rootEl.node, tree)
        } else {
            rootEl.attachAndApply()
        }
    }
}
