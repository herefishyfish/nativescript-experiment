package org.nativescript.experiment

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.PorterDuff
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.text.Editable
import android.text.InputFilter
import android.text.InputType
import android.text.TextWatcher
import android.text.method.PasswordTransformationMethod
import android.util.Log
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityManager
import android.view.accessibility.AccessibilityNodeInfo
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.SeekBar
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.widget.SwitchCompat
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
import java.lang.ref.WeakReference
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.charset.StandardCharsets
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * Computed layout rectangle matching `ns_rect_t` in `native/kernel/include/ns_kernel.h`.
 */
data class NsRect(
    val x: Float = 0f,
    val y: Float = 0f,
    val width: Float = 0f,
    val height: Float = 0f,
)

/**
 * Java/JS-callable listener invoked when a `@ns-experiment` node receives a UI event
 * (`"tap"`, `"textChange"`, `"returnPress"`, `"checkedChange"`, `"valueChange"`).
 */
interface NsUiEventListener {
    fun onNodeEvent(nodeId: Int, eventName: String)
    fun onNodeValueEvent(nodeId: Int, eventName: String, value: String) {}
}

/**
 * Java/JS-callable callback delivering a native Android `AlertDialog` result back to JS.
 */
interface NsDialogCallback {
    fun onResult(payload: String)
}

/**
 * Root host container. With `adb shell setprop log.tag.NS_BENCH_PHASE DEBUG` it logs what each
 * Android traversal spends measuring and laying out the Mason tree after a flush (work that
 * happens after `executeBatch` returns, so batch timings alone never show it).
 */
internal class NsRootContainer(context: Context) : FrameLayout(context) {
    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        if (!Log.isLoggable(NsAndroidRuntime.PHASE_TAG, Log.DEBUG)) {
            super.onMeasure(widthMeasureSpec, heightMeasureSpec)
            return
        }
        val start = System.nanoTime()
        super.onMeasure(widthMeasureSpec, heightMeasureSpec)
        Log.d(NsAndroidRuntime.PHASE_TAG, "traversal measure=${String.format(Locale.US, "%.2f", (System.nanoTime() - start) / 1e6)}")
    }

    override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
        if (!Log.isLoggable(NsAndroidRuntime.PHASE_TAG, Log.DEBUG)) {
            super.onLayout(changed, left, top, right, bottom)
            return
        }
        val start = System.nanoTime()
        super.onLayout(changed, left, top, right, bottom)
        Log.d(NsAndroidRuntime.PHASE_TAG, "traversal layout=${String.format(Locale.US, "%.2f", (System.nanoTime() - start) / 1e6)}")
    }
}

/**
 * Node element hosting a view created outside the kernel (legacy plugin `createNativeView()`).
 * The hosted view fills the node's content box; it is not a Mason node itself.
 */
private class NsHostedViewBox(context: Context, mason: Mason) : MasonView(context, mason) {
    var hosted: View? = null
        private set

    fun setHosted(view: View?) {
        if (hosted === view) return
        hosted?.let { removeViewInLayout(it) }
        hosted = view
        if (view != null) {
            (view.parent as? ViewGroup)?.removeView(view)
            addViewInLayout(view, -1, generateDefaultLayoutParams(), true)
        }
        requestLayout()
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
        addViewInLayout(
            control,
            -1,
            generateDefaultLayoutParams(),
            true,
        )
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
 * Java/JS-callable listener invoked when the usable safe-area viewport size (in dp) changes.
 */
interface NsViewportListener {
    fun onViewportChanged(widthDp: Float, heightDp: Float)
}

/**
 * Swappable Kotlin layout engine interface matching `ns_layout_vtable_t`.
 * Kept for backwards compatibility; by default `NsAndroidRuntime` drives real Rust MasonKit
 * (`org.nativescript.mason.masonkit.*` + `libmasonnative.so`) directly on every `Element`.
 */
interface NsLayoutDelegate {
    fun createNode(nodeId: Int, widgetOpcode: Int)
    fun destroyNode(nodeId: Int)
    fun addChild(parentId: Int, childId: Int)
    fun insertChild(parentId: Int, childId: Int, index: Int)
    fun removeChild(parentId: Int, childId: Int)
    fun setStyleF32(nodeId: Int, propId: Int, value: Float, unit: Int)
    fun setStyleI32(nodeId: Int, propId: Int, value: Int)
    fun setStyleEdgesF32(nodeId: Int, propId: Int, value: Float, edgeMask: Int)
    fun resetStyle(nodeId: Int)
    fun computeLayout(rootId: Int, availableWidth: Float, availableHeight: Float)
    fun getRect(nodeId: Int): NsRect?
}

/**
 * Android View host runtime bridging the C11 `@ns-experiment` micro-kernel (via N-API/JNI)
 * directly to real native Rust MasonKit Android views (`org.nativescript.mason.masonkit.*` +
 * `libmasonnative.so`) in a single `ns_kernel_flush()` call per frame.
 *
 * Exposes structured `[NS_EXPERIMENT_ANDROID_VERIFY]` logcat output and JSON state snapshots
 * for automated device verification (`adb logcat -s NS_EXPERIMENT_ANDROID_VERIFY`).
 */
class NsAndroidRuntime(private val appContext: Context) {
    companion object {
        const val VERIFY_TAG = "NS_EXPERIMENT_ANDROID_VERIFY"
        const val PHASE_TAG = "NS_BENCH_PHASE"

        // Host opcodes (0x60..0x9F) matching native/kernel/include/ns_kernel.h
        const val OP_HOST_SET_BG_COLOR = 0x60
        const val OP_HOST_SET_OPACITY = 0x61
        const val OP_HOST_SET_VISIBILITY = 0x62
        const val OP_HOST_SET_CLIP = 0x63
        const val OP_HOST_SET_A11Y_I32 = 0x64
        const val OP_HOST_SET_A11Y_STR = 0x65
        const val OP_HOST_ADOPT_VIEW = 0x66

        // Lazy native a11y property IDs matching ns_a11y_prop_t / A11yProp
        private const val A11Y_PROP_ENABLED = 1
        private const val A11Y_PROP_HIDDEN = 2
        private const val A11Y_PROP_ROLE = 3
        private const val A11Y_PROP_STATE = 4
        private const val A11Y_PROP_LIVE_REGION = 5
        private const val A11Y_PROP_HEADING = 6
        private const val A11Y_PROP_LABEL = 10
        private const val A11Y_PROP_HINT = 11
        private const val A11Y_PROP_VALUE = 12
        private const val A11Y_PROP_IDENTIFIER = 13

        // Semantic roles matching A11yRole
        private const val A11Y_ROLE_NONE = 0
        private const val A11Y_ROLE_BUTTON = 1
        private const val A11Y_ROLE_LINK = 2
        private const val A11Y_ROLE_HEADER = 3
        private const val A11Y_ROLE_IMAGE = 4
        private const val A11Y_ROLE_IMAGE_BUTTON = 5
        private const val A11Y_ROLE_SEARCH = 6
        private const val A11Y_ROLE_SUMMARY = 7
        private const val A11Y_ROLE_STATIC_TEXT = 8
        private const val A11Y_ROLE_ADJUSTABLE = 9
        private const val A11Y_ROLE_CHECKBOX = 10
        private const val A11Y_ROLE_SWITCH = 11
        private const val A11Y_ROLE_RADIO_BUTTON = 12
        private const val A11Y_ROLE_TAB = 13
        private const val A11Y_ROLE_PROGRESS_BAR = 14
        private const val A11Y_ROLE_SPIN_BUTTON = 15
        private const val A11Y_ROLE_PLAYS_SOUND = 16
        private const val A11Y_ROLE_KEYBOARD_KEY = 17

        // Semantic states matching A11yState
        private const val A11Y_STATE_NORMAL = 0
        private const val A11Y_STATE_SELECTED = 1
        private const val A11Y_STATE_CHECKED = 2
        private const val A11Y_STATE_UNCHECKED = 3
        private const val A11Y_STATE_DISABLED = 4

        // Live region modes matching A11yLiveRegion
        private const val A11Y_LIVE_NONE = 0
        private const val A11Y_LIVE_POLITE = 1
        private const val A11Y_LIVE_ASSERTIVE = 2

        // Packed 24-byte (6 x int32) batch opcodes matching ns_android_napi_bridge.c
        private const val BATCH_CREATE_VIEW = 1
        private const val BATCH_DESTROY_VIEW = 2
        private const val BATCH_ATTACH_CHILD = 3
        private const val BATCH_DETACH_CHILD = 4
        private const val BATCH_HOST_OP = 5
        private const val BATCH_HOST_OP_SLAB = 6
        private const val BATCH_WIDGET_PROP = 7
        private const val BATCH_WIDGET_STR = 8
        private const val BATCH_LAYOUT_F32 = 9
        private const val BATCH_LAYOUT_I32 = 10
        private const val BATCH_LAYOUT_EDGES_F32 = 11
        private const val BATCH_LAYOUT_RESET = 12
        private const val BATCH_LAYOUT_COMPUTE = 13
        private const val BATCH_SET_ROOT = 14

        // Widget opcodes (0xA0..0xFF)
        const val OP_WIDGET_VIEW = 0xA0
        const val OP_WIDGET_TEXT = 0xA1
        const val OP_WIDGET_IMAGE = 0xA2
        const val OP_WIDGET_SCROLL = 0xA3
        const val OP_WIDGET_INPUT = 0xA4
        const val OP_WIDGET_BUTTON = 0xAA
        const val OP_WIDGET_SWITCH = 0xAB
        const val OP_WIDGET_SLIDER = 0xAC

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

        // Universal MasonKit CSS string style prop IDs (accepted on any widget opcode)
        const val STR_PROP_GRID_TEMPLATE_COLUMNS = 100
        const val STR_PROP_GRID_TEMPLATE_ROWS = 101
        const val STR_PROP_GRID_COLUMN = 102
        const val STR_PROP_GRID_ROW = 103
        const val STR_PROP_BOX_SHADOW = 104
        const val STR_PROP_BACKGROUND = 105
        const val STR_PROP_BORDER_RADIUS = 106
        const val STR_PROP_BORDER = 107
        const val STR_PROP_OVERFLOW_X = 108
        const val STR_PROP_OVERFLOW_Y = 109
        const val STR_PROP_GRID_AUTO_FLOW = 110
        const val STR_PROP_GRID_AUTO_ROWS = 111
        const val STR_PROP_GRID_AUTO_COLUMNS = 112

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

        @Volatile
        private var sharedInstance: NsAndroidRuntime? = null

        @JvmStatic
        fun getInstance(context: Context): NsAndroidRuntime {
            return sharedInstance ?: synchronized(this) {
                sharedInstance ?: NsAndroidRuntime(context.applicationContext).also {
                    sharedInstance = it
                }
            }
        }

        @JvmStatic
        fun getInstanceOrNull(): NsAndroidRuntime? = sharedInstance

        /** Converts packed 0xRRGGBBAA into Android 0xAARRGGBB ColorInt. */
        fun rgbaToAndroidColor(rgba: Int): Int {
            val r = (rgba ushr 24) and 0xFF
            val g = (rgba ushr 16) and 0xFF
            val b = (rgba ushr 8) and 0xFF
            val a = rgba and 0xFF
            return Color.argb(a, r, g, b)
        }

        /** Converts packed 0xRRGGBBAA into CSS hex string accepted by MasonKit's Rust color parser. */
        fun rgbaToCssHex(rgba: Int): String {
            val r = (rgba ushr 24) and 0xFF
            val g = (rgba ushr 16) and 0xFF
            val b = (rgba ushr 8) and 0xFF
            val a = rgba and 0xFF
            return when (a) {
                0 -> "transparent"
                0xFF -> String.format(Locale.US, "#%02X%02X%02X", r, g, b)
                else -> String.format(Locale.US, "#%02X%02X%02X%02X", r, g, b, a)
            }
        }
    }

    private data class NsA11yMeta(
        var enabled: Boolean? = null,
        var hidden: Boolean = false,
        var role: Int = A11Y_ROLE_NONE,
        var state: Int = A11Y_STATE_NORMAL,
        var liveRegion: Int = A11Y_LIVE_NONE,
        var heading: Boolean = false,
        var label: String? = null,
        var hint: String? = null,
        var value: String? = null,
        var identifier: String? = null,
        var delegateAttached: Boolean = false,
    )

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
        var a11yDelegateAttached: Boolean = false,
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
    )

    private val mainHandler = Handler(Looper.getMainLooper())
    private val nodes = NodeTable<NodeRecord>()
    private val clickableNodes = ConcurrentHashMap.newKeySet<Int>()
    private val a11yMeta = ConcurrentHashMap<Int, NsA11yMeta>()
    private val dirtyStyleElements = ArrayList<Element>(64)
    private val destroyedDirtyElements = HashSet<Element>()

    /** Plugin-created views parked by [registerHostedView] until their `HOST_ADOPT_VIEW` command runs. */
    private val parkedHostedViews = NodeTable<View>()
    private var nextHostedViewHandle = 1
    private var slabScratch = ByteArray(1024)

    // Opt-in per-phase batch profiling: `adb shell setprop log.tag.NS_BENCH_PHASE DEBUG`.
    private val phaseNs = LongArray(20)
    private val phaseCount = IntArray(20)

    @Volatile
    private var a11yServiceEnabled: Boolean = false

    @Volatile
    private var a11yListenerInstalled: Boolean = false

    private val a11yTouchExplorationListener =
        AccessibilityManager.TouchExplorationStateChangeListener { enabled ->
            setAccessibilityServiceEnabledInternal(enabled)
        }

    /**
     * Single stateless native AccessibilityDelegate shared across all views that
     * actually need accessibility metadata. Reads [a11yMeta] directly in Kotlin with
     * ZERO JS/V8 callbacks during TalkBack tree traversal.
     */
    private val sharedA11yDelegate = object : View.AccessibilityDelegate() {
        override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfo) {
            super.onInitializeAccessibilityNodeInfo(host, info)
            val meta = a11yMeta[host.id] ?: return

            val roleClass = roleToAndroidClassName(meta.role)
            if (roleClass != null) {
                info.className = roleClass
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                info.isHeading = meta.heading || meta.role == A11Y_ROLE_HEADER
            }

            when (meta.state) {
                A11Y_STATE_SELECTED -> info.isSelected = true
                A11Y_STATE_CHECKED -> {
                    info.isCheckable = true
                    info.isChecked = true
                }
                A11Y_STATE_UNCHECKED -> {
                    info.isCheckable = true
                    info.isChecked = false
                }
                A11Y_STATE_DISABLED -> info.isEnabled = false
            }

            meta.label?.let { lbl ->
                if (lbl.isNotEmpty()) {
                    info.contentDescription = lbl
                }
            }

            meta.hint?.let { h ->
                if (h.isNotEmpty() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    info.hintText = h
                }
            }

            meta.value?.let { v ->
                if (v.isNotEmpty() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    info.stateDescription = v
                }
            }

            meta.identifier?.let { idStr ->
                if (idStr.isNotEmpty()) {
                    info.viewIdResourceName = idStr
                }
            }
        }
    }

    @Volatile
    private var inFlushBatch: Boolean = false

    @Volatile
    private var layoutDirty: Boolean = true

    // MeasureSpecs of the last synchronous root layout (see layoutRoot).
    private var lastRootWidthSpec: Int = -1
    private var lastRootHeightSpec: Int = -1

    @Volatile
    private var masonInitialized: Boolean = false

    @Volatile
    private var rootContainer: FrameLayout? = null

    @Volatile
    private var hostActivityRef: WeakReference<Activity>? = null

    @Volatile
    private var rootNodeId: Int = 0

    @Volatile
    private var legacyRootView: View? = null

    @Volatile
    private var nativeLoaded: Boolean = false

    @Volatile
    private var napiInstalled: Boolean = false

    @Volatile
    private var uiEventListener: NsUiEventListener? = null

    @Volatile
    private var backPressListener: Runnable? = null

    @Volatile
    private var viewportListener: NsViewportListener? = null

    @Volatile
    private var viewportWidthDp: Float = 0f

    @Volatile
    private var viewportHeightDp: Float = 0f

    @Volatile
    private var customLayoutDelegate: NsLayoutDelegate? = null

    private fun ensureMasonInitialized() {
        if (masonInitialized) return
        synchronized(this) {
            if (masonInitialized) return
            val mason = Mason.shared
            mason.preflight = true
            val d = getDensity()
            mason.setDeviceScale(d)
            mason.setViewport(getViewportWidthDp(), getViewportHeightDp(), false)
            hostActivityRef?.get()?.let { activity ->
                mason.watchViewport(activity)
            }
            masonInitialized = true
            Log.i(VERIFY_TAG, "[MASON_NATIVE] Initialized Mason.shared (preflight=true, scale=$d)")
        }
    }

    /** Loads `libns_experiment_android.so` (C11 kernel + Node-API/JNI bridge). */
    fun loadNativeLibrary(): Boolean {
        if (nativeLoaded) return true
        return try {
            System.loadLibrary("ns_experiment_android")
            nativeLoaded = true
            Log.i(VERIFY_TAG, "[NATIVE_LIB] Loaded libns_experiment_android.so")
            true
        } catch (err: UnsatisfiedLinkError) {
            Log.w(VERIFY_TAG, "[NATIVE_LIB] libns_experiment_android.so unavailable: ${err.message}")
            false
        }
    }

    /**
     * Installs `globalThis.__nsExperimentNativeKernel` onto `@nativescript/android@9.1.3`'s
     * active thread-local `napi_env` via `NativeScriptNapiEnv()` from `<NapiRuntime.h>`.
     */
    fun installNapiBindings(): Boolean {
        if (napiInstalled) return true
        ensureMasonInitialized()
        if (!loadNativeLibrary()) return false
        return try {
            val ok = nativeInstallNapiBindings()
            napiInstalled = ok
            Log.i(VERIFY_TAG, "[NAPI_BRIDGE] nativeInstallNapiBindings() -> $ok (mason=native)")
            ok
        } catch (err: Throwable) {
            Log.e(VERIFY_TAG, "[NAPI_BRIDGE] Failed installing N-API bindings: ${err.message}", err)
            false
        }
    }

    private external fun nativeInstallNapiBindings(): Boolean

    /** Optional override for custom Kotlin layout delegates (null uses native Rust MasonKit). */
    fun setLayoutDelegate(delegate: NsLayoutDelegate?) {
        customLayoutDelegate = delegate
    }

    /** Binds a newly created full-screen `FrameLayout` as the Activity content view. */
    fun attachRootContainer(activity: Activity): FrameLayout {
        hostActivityRef = WeakReference(activity)
        ensureA11yServiceObserver(activity)
        if (masonInitialized) {
            Mason.shared.watchViewport(activity)
        }
        val container = NsRootContainer(activity).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
            clipChildren = false
            clipToPadding = false
        }
        runOnUiThreadSync {
            activity.setContentView(container)
        }
        attachRootContainer(container)
        return container
    }

    /** Binds an existing `FrameLayout` as the root native host container. */
    fun attachRootContainer(container: FrameLayout) {
        rootContainer = container
        if (rootNodeId != 0) {
            attachRootNodeToContainer(rootNodeId)
        } else {
            val legacy = legacyRootView
            if (legacy != null) {
                attachLegacyRootToContainer(legacy)
            }
        }
    }

    /**
     * Attaches a pure-Android root `View` (e.g. `NsStackLayout`, `NsGridLayout`, `NsContentView`)
     * directly to the Activity's root container with ZERO MasonKit initialization or kernel nodes.
     */
    fun setLegacyRootView(view: View?) {
        rootNodeId = 0
        legacyRootView = view
        if (view == null) {
            val container = rootContainer ?: return
            runOnUiThreadSync {
                container.removeAllViews()
            }
            return
        }
        attachLegacyRootToContainer(view)
    }

    private fun attachLegacyRootToContainer(view: View) {
        val container = rootContainer ?: return
        runOnUiThreadSync {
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

    /** Marks `nodeId` as the root node hosted inside the Android `FrameLayout`. */
    fun setRootNodeId(nodeId: Int) {
        legacyRootView = null
        rootNodeId = nodeId
        layoutDirty = true
        attachRootNodeToContainer(nodeId)
    }

    private fun attachRootNodeToContainer(nodeId: Int) {
        val container = rootContainer ?: return
        val record = nodes[nodeId] ?: return
        runOnUiThreadSync {
            val view = record.view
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

    /* ============================================================================
     * 1-JNI-Call DirectByteBuffer Batch Execution (C11 -> Kotlin, zero per-op JNI)
     * ============================================================================ */

    private fun decodeSlabSlice(slabBuf: ByteBuffer, offset: Int, len: Int): String {
        if (len <= 0) return ""
        var buf = slabScratch
        if (buf.size < len) {
            var nextSize = buf.size
            while (nextSize < len) nextSize = nextSize shl 1
            buf = ByteArray(nextSize)
            slabScratch = buf
        }
        // slabBuf is the per-batch duplicate owned by executeBatch; repositioning it is safe.
        slabBuf.position(offset)
        slabBuf.get(buf, 0, len)
        return String(buf, 0, len, StandardCharsets.UTF_8)
    }

    /**
     * Executes an entire frame's drained C11 kernel commands from a zero-copy
     * `DirectByteBuffer` in ONE single JNI crossing (no per-op JNI or per-op UI-thread hop).
     */
    fun executeBatch(
        opsBuf: ByteBuffer,
        opCount: Int,
        slabBuf: ByteBuffer,
        @Suppress("UNUSED_PARAMETER") slabLen: Int,
        isUiRoot: Boolean,
    ) {
        if (opCount <= 0) return
        ensureMasonInitialized()
        opsBuf.order(ByteOrder.nativeOrder())
        // One duplicate per batch instead of one per string op.
        val slabView = slabBuf.duplicate()

        runOnUiThreadSync {
            inFlushBatch = true
            dirtyStyleElements.clear()
            val prof = Log.isLoggable(PHASE_TAG, Log.DEBUG)
            if (prof) { phaseNs.fill(0L); phaseCount.fill(0) }
            val batchStart = if (prof) System.nanoTime() else 0L
            destroyedDirtyElements.clear()

            val mason = Mason.shared
            val ctx = rootContainer?.context ?: appContext
            val d = getDensity()
            val delegate = customLayoutDelegate

            var cachedId = 0
            var cachedRec: NodeRecord? = null

            fun lookup(id: Int): NodeRecord? {
                if (id == cachedId && cachedRec != null) return cachedRec
                val rec = nodes[id]
                cachedId = id
                cachedRec = rec
                return rec
            }

            var off = 0
            for (i in 0 until opCount) {
                val tag = opsBuf.getInt(off)
                val a0 = opsBuf.getInt(off + 4)
                val a1 = opsBuf.getInt(off + 8)
                val a2 = opsBuf.getInt(off + 12)
                val a3 = opsBuf.getInt(off + 16)
                val a4 = opsBuf.getInt(off + 20)
                off += 24
                val opStart = if (prof) System.nanoTime() else 0L

                when (tag) {
                    BATCH_CREATE_VIEW -> {
                        val nodeId = a0
                        if (nodeId != 0 && !nodes.containsKey(nodeId)) {
                            val op = a1 and 0xFF
                            val element: Element = when (op) {
                                OP_WIDGET_TEXT -> {
                                    MasonTextView(ctx, mason).also { tv ->
                                        markStyleDirty(tv)
                                        tv.style.display = Display.Block
                                        tv.style.boxSizing = BoxSizing.BorderBox
                                    }
                                }
                                OP_WIDGET_IMAGE -> {
                                    MasonImg(ctx, mason).also { img ->
                                        markStyleDirty(img)
                                        img.style.display = Display.Block
                                        img.style.boxSizing = BoxSizing.BorderBox
                                        img.objectFit = ObjectFit.Contain
                                    }
                                }
                                OP_WIDGET_SCROLL -> {
                                    MasonScroll(ctx, mason).also { scroll ->
                                        markStyleDirty(scroll)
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
                                OP_WIDGET_BUTTON -> {
                                    MasonButton(ctx, mason).also { btn ->
                                        markStyleDirty(btn)
                                        btn.style.display = Display.Flex
                                        btn.style.alignItems = AlignItems.Center
                                        btn.style.justifyContent = JustifyContent.Center
                                        btn.style.textAlign = TextAlign.Center
                                        btn.style.boxSizing = BoxSizing.BorderBox
                                    }
                                }
                                OP_WIDGET_INPUT, OP_WIDGET_SWITCH, OP_WIDGET_SLIDER -> {
                                    createNativeControlElement(ctx, mason, op, d)
                                }
                                else -> {
                                    MasonView(ctx, mason).also { v ->
                                        markStyleDirty(v)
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
                            if (a11yServiceEnabled) {
                                attachSharedA11yDelegate(record)
                            }
                            if (clickableNodes.contains(nodeId)) {
                                applyNodeClickable(record, true)
                            }
                            if (rootNodeId == nodeId) {
                                attachRootNodeToContainer(nodeId)
                            }
                        }
                    }

                    BATCH_DESTROY_VIEW -> {
                        val nodeId = a0
                        if (cachedId == nodeId) {
                            cachedId = 0
                            cachedRec = null
                        }
                        clickableNodes.remove(nodeId)
                        a11yMeta.remove(nodeId)
                        val record = nodes.remove(nodeId)
                        if (record != null) {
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
                            if (rootNodeId == nodeId) {
                                rootNodeId = 0
                            }
                        }
                    }

                    BATCH_ATTACH_CHILD -> {
                        val parentRec = lookup(a0)
                        val childRec = if (parentRec != null) nodes[a1] else null
                        val parentGroup = parentRec?.view as? ViewGroup
                        val childView = childRec?.view
                        if (parentGroup != null && childView != null && parentGroup !== childView) {
                            layoutDirty = true
                            val existingParent = childView.parent
                            if (existingParent is ViewGroup) {
                                existingParent.removeView(childView)
                            } else {
                                childRec.element.node.parent?.removeChild(childRec.element.node)
                            }
                            val currentCount = parentRec.element.node.getChildCount()
                            val index = a2
                            if (index < 0 || index >= currentCount) {
                                parentGroup.addView(childView)
                            } else {
                                parentGroup.addView(childView, index)
                            }
                        }
                    }

                    BATCH_DETACH_CHILD -> {
                        val parentRec = lookup(a0)
                        val childRec = if (parentRec != null) nodes[a1] else null
                        val parentGroup = parentRec?.view as? ViewGroup
                        val childView = childRec?.view
                        if (parentGroup != null && childView != null) {
                            layoutDirty = true
                            parentGroup.removeView(childView)
                        }
                    }

                    BATCH_HOST_OP -> {
                        val record = lookup(a2)
                        if ((a0 and 0xFF) == OP_HOST_ADOPT_VIEW) {
                            adoptHostedView(record, a3)
                            cachedId = 0
                            cachedRec = null
                        } else if (record != null) {
                            val view = record.view
                            val element = record.element
                            when (a0 and 0xFF) {
                                OP_HOST_SET_BG_COLOR -> {
                                    record.bgColorRgba = a3
                                    markStyleDirty(element)
                                    element.style.backgroundColor = rgbaToAndroidColor(a3)
                                }
                                OP_HOST_SET_OPACITY -> {
                                    val opacity = Float.fromBits(a3).coerceIn(0f, 1f)
                                    record.baseOpacity = opacity
                                    view.alpha = opacity
                                }
                                OP_HOST_SET_VISIBILITY -> {
                                    layoutDirty = true
                                    view.visibility = when (a3) {
                                        1 -> View.INVISIBLE
                                        2 -> View.GONE
                                        else -> View.VISIBLE
                                    }
                                }
                                OP_HOST_SET_CLIP -> {
                                    layoutDirty = true
                                    val clip = a3 != 0
                                    markStyleDirty(element)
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
                                }
                                OP_HOST_SET_A11Y_I32 -> {
                                    applyA11yI32(record, a1, a3)
                                }
                            }
                        }
                    }

                    BATCH_HOST_OP_SLAB -> {
                        if ((a0 and 0xFF) == OP_HOST_SET_A11Y_STR) {
                            val record = lookup(a2)
                            if (record != null) {
                                val str = decodeSlabSlice(slabView, a3, a4)
                                applyA11yStr(record, a1, str)
                            }
                        }
                    }

                    BATCH_WIDGET_PROP -> {
                        val record = lookup(a1)
                        if (record != null) {
                            val element = record.element
                            val style = element.style
                            val propId = a2
                            val arg0 = a3
                            when (a0 and 0xFF) {
                                OP_WIDGET_VIEW, OP_WIDGET_SCROLL -> {
                                    when (propId) {
                                        1 -> { // CORNER_RADIUS (f32 dp)
                                            val px = Float.fromBits(arg0).coerceAtLeast(0f) * d
                                            val lp = if (px > 0f) LengthPercentage.Points(px) else LengthPercentage.Zero
                                            val pt = Point(lp, lp)
                                            markStyleDirty(element)
                                            style.borderTopLeftRadius = pt
                                            style.borderTopRightRadius = pt
                                            style.borderBottomRightRadius = pt
                                            style.borderBottomLeftRadius = pt
                                        }
                                        2 -> { // BORDER_WIDTH (f32 dp)
                                            layoutDirty = true
                                            val px = Float.fromBits(arg0).coerceAtLeast(0f) * d
                                            val lp = if (px > 0f) LengthPercentage.Points(px) else LengthPercentage.Zero
                                            markStyleDirty(element)
                                            style.borderWidth = MasonRect.uniform(lp)
                                            style.setBorderStyle(if (px > 0f) BorderStyle.Solid else BorderStyle.None)
                                        }
                                        3 -> { // BORDER_COLOR
                                            markStyleDirty(element)
                                            style.setBorderColor(rgbaToAndroidColor(arg0))
                                        }
                                    }
                                }
                                OP_WIDGET_TEXT, OP_WIDGET_BUTTON -> {
                                    when (propId) {
                                        2 -> { // FONT_SIZE
                                            layoutDirty = true
                                            markStyleDirty(element)
                                            style.fontSize = Float.fromBits(arg0).coerceAtLeast(1f)
                                        }
                                        3 -> { // COLOR
                                            markStyleDirty(element)
                                            style.color = rgbaToAndroidColor(arg0)
                                        }
                                        4 -> { // TEXT_ALIGN
                                            markStyleDirty(element)
                                            style.textAlign = when (arg0) {
                                                1 -> TextAlign.Center
                                                2 -> TextAlign.Right
                                                else -> TextAlign.Left
                                            }
                                        }
                                        5 -> { // MAX_LINES
                                            layoutDirty = true
                                            markStyleDirty(element)
                                            style.lineClamp = arg0.coerceAtLeast(0)
                                        }
                                        6 -> { // BOLD / font-weight
                                            layoutDirty = true
                                            markStyleDirty(element)
                                            style.fontWeight = when {
                                                arg0 == 0 -> FontWeight.Normal
                                                arg0 == 1 -> FontWeight.Bold
                                                arg0 >= 100 -> FontWeight.from(arg0)
                                                else -> FontWeight.Normal
                                            }
                                        }
                                    }
                                }
                                OP_WIDGET_IMAGE -> {
                                    val img = record.view as? MasonImg
                                    if (img != null) {
                                        when (propId) {
                                            2 -> {
                                                markStyleDirty(element)
                                                img.objectFit = when (arg0) {
                                                    0 -> ObjectFit.None
                                                    2 -> ObjectFit.Cover
                                                    3 -> ObjectFit.Fill
                                                    4 -> ObjectFit.ScaleDown
                                                    else -> ObjectFit.Contain
                                                }
                                            }
                                            3 -> {
                                                if (arg0 == 0) {
                                                    img.clearColorFilter()
                                                } else {
                                                    img.setColorFilter(rgbaToAndroidColor(arg0), PorterDuff.Mode.SRC_IN)
                                                }
                                                img.invalidate()
                                            }
                                        }
                                    }
                                }
                                OP_WIDGET_INPUT, OP_WIDGET_SWITCH, OP_WIDGET_SLIDER -> {
                                    applyControlWidgetProp(record, a0 and 0xFF, propId, arg0)
                                }
                            }
                        }
                    }

                    BATCH_WIDGET_STR -> {
                        val record = lookup(a1)
                        if (record != null) {
                            val propId = a2
                            val str = decodeSlabSlice(slabView, a3, a4)
                            if (propId >= STR_PROP_GRID_TEMPLATE_COLUMNS) {
                                applyMasonStringStyleProp(record.element, propId, str)
                            } else {
                                when (a0 and 0xFF) {
                                    OP_WIDGET_TEXT, OP_WIDGET_BUTTON -> {
                                        if (propId == 1) {
                                            record.lastText = str
                                            val tv = record.view as? MasonTextView
                                            if (tv != null) {
                                                tv.textContent = str
                                                val sz = tv.style.size
                                                if (sz.width == Dimension.Auto || sz.height == Dimension.Auto) {
                                                    layoutDirty = true
                                                } else {
                                                    tv.invalidate()
                                                }
                                            }
                                        }
                                    }
                                    OP_WIDGET_IMAGE -> {
                                        if (propId == 1) {
                                            record.lastImageSrc = str
                                            val img = record.view as? MasonImg
                                            if (img != null) {
                                                applyImageSrc(img, str)
                                            }
                                        }
                                    }
                                    OP_WIDGET_INPUT -> {
                                        applyControlWidgetStr(record, OP_WIDGET_INPUT, propId, str)
                                    }
                                }
                            }
                        }
                    }

                    BATCH_LAYOUT_F32 -> {
                        val fVal = Float.fromBits(a2)
                        if (delegate != null) {
                            delegate.setStyleF32(a0, a1, fVal, a3)
                        } else {
                            val record = lookup(a0)
                            if (record != null) {
                                layoutDirty = true
                                val element = record.element
                                val style = element.style
                                markStyleDirty(element)
                                when (a1) {
                                    STYLE_WIDTH -> style.setSizeWidth(toDimension(fVal, a3, d))
                                    STYLE_HEIGHT -> style.setSizeHeight(toDimension(fVal, a3, d))
                                    STYLE_MIN_WIDTH -> style.setMinSizeWidth(toDimension(fVal, a3, d))
                                    STYLE_MIN_HEIGHT -> style.setMinSizeHeight(toDimension(fVal, a3, d))
                                    STYLE_MAX_WIDTH -> style.setMaxSizeWidth(toDimension(fVal, a3, d))
                                    STYLE_MAX_HEIGHT -> style.setMaxSizeHeight(toDimension(fVal, a3, d))
                                    STYLE_FLEX_GROW -> style.flexGrow = if (fVal.isNaN()) 0f else fVal
                                    STYLE_FLEX_SHRINK -> style.flexShrink = if (fVal.isNaN()) 1f else fVal
                                    STYLE_FLEX_BASIS -> style.flexBasis = toDimension(fVal, a3, d)
                                    STYLE_GAP -> {
                                        val gapType = if (a3 == UNIT_PERCENT) LengthPercentage.Kind.Percent.value else LengthPercentage.Kind.Points.value
                                        val gapVal = if (a3 == UNIT_PERCENT) fVal / 100f else if (fVal.isNaN()) 0f else fVal * d
                                        style.setGap(gapVal, gapType, gapVal, gapType)
                                    }
                                    STYLE_ROW_GAP -> {
                                        val gapType = if (a3 == UNIT_PERCENT) LengthPercentage.Kind.Percent.value else LengthPercentage.Kind.Points.value
                                        val gapVal = if (a3 == UNIT_PERCENT) fVal / 100f else if (fVal.isNaN()) 0f else fVal * d
                                        style.setGapRow(gapVal, gapType)
                                    }
                                    STYLE_COLUMN_GAP -> {
                                        val gapType = if (a3 == UNIT_PERCENT) LengthPercentage.Kind.Percent.value else LengthPercentage.Kind.Points.value
                                        val gapVal = if (a3 == UNIT_PERCENT) fVal / 100f else if (fVal.isNaN()) 0f else fVal * d
                                        style.setGapColumn(gapVal, gapType)
                                    }
                                    STYLE_ASPECT_RATIO -> style.aspectRatio = if (fVal.isNaN() || fVal <= 0f) null else fVal
                                }
                            }
                        }
                    }

                    BATCH_LAYOUT_I32 -> {
                        if (delegate != null) {
                            delegate.setStyleI32(a0, a1, a2)
                        } else {
                            val record = lookup(a0)
                            if (record != null) {
                                layoutDirty = true
                                val element = record.element
                                val style = element.style
                                markStyleDirty(element)
                                when (a1) {
                                    STYLE_DISPLAY -> {
                                        val display = when (a2) {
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
                                        style.flexDirection = when (a2) {
                                            0 -> FlexDirection.Row
                                            2 -> FlexDirection.RowReverse
                                            3 -> FlexDirection.ColumnReverse
                                            else -> FlexDirection.Column
                                        }
                                    }
                                    STYLE_FLEX_WRAP -> {
                                        style.flexWrap = when (a2) {
                                            1 -> FlexWrap.Wrap
                                            2 -> FlexWrap.WrapReverse
                                            else -> FlexWrap.NoWrap
                                        }
                                    }
                                    STYLE_JUSTIFY_CONTENT -> {
                                        style.justifyContent = when (a2) {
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
                                        style.alignItems = when (a2) {
                                            0 -> AlignItems.Stretch
                                            1 -> AlignItems.FlexStart
                                            2 -> AlignItems.FlexEnd
                                            3 -> AlignItems.Center
                                            4 -> AlignItems.Baseline
                                            else -> AlignItems.Stretch
                                        }
                                    }
                                    STYLE_ALIGN_SELF -> {
                                        style.alignSelf = when (a2) {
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
                                        style.position = when (a2) {
                                            1 -> Position.Absolute
                                            else -> Position.Relative
                                        }
                                    }
                                }
                            }
                        }
                    }

                    BATCH_LAYOUT_EDGES_F32 -> {
                        val fVal = Float.fromBits(a2)
                        val edgeMask = a3
                        if (delegate != null) {
                            delegate.setStyleEdgesF32(a0, a1, fVal, edgeMask)
                        } else {
                            val record = lookup(a0)
                            if (record != null) {
                                layoutDirty = true
                                val element = record.element
                                val style = element.style
                                val px = if (fVal.isNaN()) 0f else fVal * d
                                val top = (edgeMask and 1) != 0
                                val right = (edgeMask and 2) != 0
                                val bottom = (edgeMask and 4) != 0
                                val left = (edgeMask and 8) != 0
                                val all = top && right && bottom && left
                                markStyleDirty(element)
                                when (a1) {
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
                                        val t = if (fVal.isNaN()) LengthPercentageAuto.Kind.Auto.value else LengthPercentageAuto.Kind.Points.value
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
                            }
                        }
                    }

                    BATCH_LAYOUT_RESET -> {
                        layoutResetStyle(a0)
                    }

                    BATCH_LAYOUT_COMPUTE -> {
                        val availW = Float.fromBits(a1)
                        val availH = Float.fromBits(a2)
                        if (delegate != null) {
                            delegate.computeLayout(a0, availW, availH)
                        } else {
                            val record = lookup(a0)
                            if (record != null) {
                                val tFlush = if (prof) System.nanoTime() else 0L
                                flushDirtyStyles()
                                if (prof) phaseNs[15] += System.nanoTime() - tFlush
                                val tLayout = if (prof) System.nanoTime() else 0L
                                layoutRoot(record, availW, availH, d)
                                if (prof) phaseNs[16] += System.nanoTime() - tLayout
                            }
                        }
                    }

                    BATCH_SET_ROOT -> {
                        legacyRootView = null
                        rootNodeId = a0
                        layoutDirty = true
                        attachRootNodeToContainer(a0)
                    }
                }
                if (prof && tag in 0..14) {
                    phaseNs[tag] += System.nanoTime() - opStart
                    phaseCount[tag]++
                }
            }

            val tTailFlush = if (prof) System.nanoTime() else 0L
            flushDirtyStyles()
            if (prof) {
                val end = System.nanoTime()
                phaseNs[18] += end - tTailFlush
                if (opCount >= 100) logPhases(opCount, end - batchStart)
            }
            inFlushBatch = false
            if (isUiRoot && rootNodeId != 0 && layoutDirty) {
                val rootRec = nodes[rootNodeId]
                if (rootRec != null) {
                    rootRec.view.requestLayout()
                    rootRec.view.invalidate()
                }
            }
        }
    }

    /* ============================================================================
     * Flush batching lifecycle (retained for JS-fallback callers)
     * ============================================================================ */

    fun beginFlush() {
        ensureMasonInitialized()
        inFlushBatch = true
        dirtyStyleElements.clear()
        destroyedDirtyElements.clear()
    }

    fun endFlush(isUiRoot: Boolean) {
        runOnUiThreadSync {
            flushDirtyStyles()
            inFlushBatch = false
            if (isUiRoot && rootNodeId != 0 && layoutDirty) {
                val rootRec = nodes[rootNodeId]
                if (rootRec != null) {
                    rootRec.view.requestLayout()
                    rootRec.view.invalidate()
                }
            }
        }
    }

    private fun logPhases(opCount: Int, totalNs: Long) {
        fun ms(i: Int) = String.format(Locale.US, "%.2f", phaseNs[i] / 1e6)
        Log.d(
            PHASE_TAG,
            "ops=$opCount total=${String.format(Locale.US, "%.2f", totalNs / 1e6)} " +
                "create=${ms(BATCH_CREATE_VIEW)}(${phaseCount[BATCH_CREATE_VIEW]}) " +
                "destroy=${ms(BATCH_DESTROY_VIEW)} attach=${ms(BATCH_ATTACH_CHILD)} " +
                "host=${ms(BATCH_HOST_OP)} wprop=${ms(BATCH_WIDGET_PROP)} wstr=${ms(BATCH_WIDGET_STR)} " +
                "lf32=${ms(9)} li32=${ms(10)} ledge=${ms(11)} " +
                "computeOp=${ms(BATCH_LAYOUT_COMPUTE)} [flush=${ms(15)} layout=${ms(16)}] tailFlush=${ms(18)}",
        )
    }

    /**
     * Parks a view created outside the kernel (a legacy plugin's `createNativeView()`) and returns
     * the handle JS sends through the ring as `HOST_ADOPT_VIEW`, so hosting stays ordered against
     * create/destroy of the same node id. Handles are never reused while still parked.
     */
    fun registerHostedView(view: View): Int = synchronized(parkedHostedViews) {
        var handle = nextHostedViewHandle
        while (parkedHostedViews.containsKey(handle)) {
            handle = if (handle == Int.MAX_VALUE) 1 else handle + 1
        }
        nextHostedViewHandle = if (handle == Int.MAX_VALUE) 1 else handle + 1
        parkedHostedViews[handle] = view
        handle
    }

    /** Context exposed to plugins as `view._context`; the activity, so themed widgets inflate correctly. */
    fun getHostContext(): Context = hostActivityRef?.get() ?: rootContainer?.context ?: appContext

    private fun adoptHostedView(record: NodeRecord?, handle: Int) {
        val view = if (handle == 0) null else synchronized(parkedHostedViews) { parkedHostedViews.remove(handle) }
        if (record == null) return
        val existing = record.hostedBox
        if (existing != null) {
            existing.setHosted(view)
            layoutDirty = true
            return
        }
        if (view == null) return
        // Compat sends HOST_ADOPT_VIEW right after CREATE and before ATTACH/styles, so the node is
        // normally a fresh, childless MasonView: swap it for a box whose element *is* the node, the
        // same layout path the built-in Input/Switch/Slider controls use.
        if (record.element.node.getChildCount() > 0) {
            Log.w(VERIFY_TAG, "[HOSTED_VIEW] node ${record.nodeId} already has children; plugin view not hosted")
            return
        }
        val parent = record.view.parent as? ViewGroup
        val index = parent?.indexOfChild(record.view) ?: -1
        parent?.removeView(record.view)
        val box = NsHostedViewBox(record.view.context, Mason.shared)
        markStyleDirty(box)
        box.style.display = Display.Block
        box.style.boxSizing = BoxSizing.BorderBox
        box.setHosted(view)
        box.id = record.nodeId
        val swapped = record.copy(view = box, element = box, hostedBox = box)
        nodes[record.nodeId] = swapped
        if (a11yServiceEnabled) {
            attachSharedA11yDelegate(swapped)
        }
        if (clickableNodes.contains(record.nodeId)) {
            applyNodeClickable(swapped, true)
        }
        if (parent != null) {
            if (index >= 0) parent.addView(box, index) else parent.addView(box)
        } else if (rootNodeId == record.nodeId) {
            attachRootNodeToContainer(record.nodeId)
        }
        layoutDirty = true
    }

    /** Detaches the plugin's view so the plugin can reuse it after the node is destroyed. */
    private fun releaseHostedView(record: NodeRecord) {
        record.hostedBox?.setHosted(null)
    }

    private fun markStyleDirty(element: Element) {
        if (inFlushBatch) {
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
                // Transitioning inBatch true -> false invokes style.updateNativeStyle() once.
                style.inBatch = false
            }
        }
        dirtyStyleElements.clear()
        if (hasDestroyed) {
            destroyedDirtyElements.clear()
        }
    }

    private fun commitIfImmediate(element: Element) {
        if (!inFlushBatch) {
            Mason.shared.requestLayout(element.view)
            element.view.invalidate()
        }
    }

    /* ============================================================================
     * Viewport, Density, Touch Events, and Android Back Navigation
     * ============================================================================ */

    /** Returns the active display density scale factor (e.g. 2.625f on Pixel 7). */
    fun getDensity(): Float {
        val ctx = rootContainer?.context ?: appContext
        return ctx.resources.displayMetrics.density.coerceAtLeast(1f)
    }

    /** Returns the usable container width in dp (falling back to screen width / density). */
    fun getViewportWidthDp(): Float {
        val w = viewportWidthDp
        if (w > 0f) return w
        val dm = (rootContainer?.context ?: appContext).resources.displayMetrics
        val d = dm.density.coerceAtLeast(1f)
        return dm.widthPixels / d
    }

    /** Returns the usable container height in dp (falling back to screen height / density). */
    fun getViewportHeightDp(): Float {
        val h = viewportHeightDp
        if (h > 0f) return h
        val dm = (rootContainer?.context ?: appContext).resources.displayMetrics
        val d = dm.density.coerceAtLeast(1f)
        return dm.heightPixels / d
    }

    /** Registers a listener notified whenever the safe-area viewport size (in dp) changes. */
    fun setViewportListener(listener: NsViewportListener?) {
        viewportListener = listener
        val w = viewportWidthDp
        val h = viewportHeightDp
        if (listener != null && w > 0f && h > 0f) {
            mainHandler.post {
                if (viewportListener === listener) {
                    listener.onViewportChanged(w, h)
                }
            }
        }
    }

    /** Updates the cached safe-area viewport size in dp and notifies [viewportListener] on change. */
    fun updateViewportSizeDp(widthDp: Float, heightDp: Float) {
        if (widthDp <= 0f || heightDp <= 0f) return
        val prevW = viewportWidthDp
        val prevH = viewportHeightDp
        if (abs(prevW - widthDp) < 0.5f && abs(prevH - heightDp) < 0.5f) {
            return
        }
        viewportWidthDp = widthDp
        viewportHeightDp = heightDp
        if (masonInitialized) {
            val d = getDensity()
            Mason.shared.setDeviceScale(d)
            Mason.shared.setViewport(widthDp, heightDp, false)
        }
        Log.i(VERIFY_TAG, "[VIEWPORT] updated=${widthDp}x${heightDp}dp density=${getDensity()}")
        viewportListener?.onViewportChanged(widthDp, heightDp)
    }

    /** Registers the global UI event listener for node tap callbacks. */
    fun setUiEventListener(listener: NsUiEventListener?) {
        uiEventListener = listener
    }

    /** Enables or disables tap handling + press alpha feedback on a node. */
    fun setNodeClickable(nodeId: Int, clickable: Boolean) {
        if (nodeId == 0) return
        if (clickable) {
            clickableNodes.add(nodeId)
        } else {
            clickableNodes.remove(nodeId)
        }
        val record = nodes[nodeId] ?: return
        runOnUiThreadSync {
            applyNodeClickable(record, clickable)
        }
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun applyNodeClickable(record: NodeRecord, clickable: Boolean) {
        val view = record.view
        if (clickable) {
            view.isClickable = true
            view.isFocusable = true
            view.setOnClickListener {
                uiEventListener?.onNodeEvent(record.nodeId, "tap")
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

    /** Registers a callback invoked on Android hardware/gesture Back press; pass null to allow default exit. */
    fun setBackPressListener(listener: Runnable?) {
        backPressListener = listener
    }

    /** Dispatches a Back press to [backPressListener], returning true if consumed. */
    fun dispatchBackPressed(): Boolean {
        val listener = backPressListener ?: return false
        listener.run()
        return true
    }

    /* ============================================================================
     * Host vtable methods (C11 kernel via JNI or JS fallback) -> Real MasonKit Views
     * ============================================================================ */

    fun createView(nodeId: Int, widgetOpcode: Int, @Suppress("UNUSED_PARAMETER") flags: Int) {
        if (nodeId == 0 || nodes.containsKey(nodeId)) return
        ensureMasonInitialized()
        val ctx = rootContainer?.context ?: appContext
        val op = widgetOpcode and 0xFF
        runOnUiThreadSync {
            val mason = Mason.shared
            val element: Element = when (op) {
                OP_WIDGET_TEXT -> {
                    MasonTextView(ctx, mason).also { tv ->
                        markStyleDirty(tv)
                        tv.style.display = Display.Block
                        tv.style.boxSizing = BoxSizing.BorderBox
                    }
                }
                OP_WIDGET_IMAGE -> {
                    MasonImg(ctx, mason).also { img ->
                        markStyleDirty(img)
                        img.style.display = Display.Block
                        img.style.boxSizing = BoxSizing.BorderBox
                        img.objectFit = ObjectFit.Contain
                    }
                }
                OP_WIDGET_SCROLL -> {
                    MasonScroll(ctx, mason).also { scroll ->
                        markStyleDirty(scroll)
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
                OP_WIDGET_BUTTON -> {
                    MasonButton(ctx, mason).also { btn ->
                        markStyleDirty(btn)
                        btn.style.display = Display.Flex
                        btn.style.alignItems = AlignItems.Center
                        btn.style.justifyContent = JustifyContent.Center
                        btn.style.textAlign = TextAlign.Center
                        btn.style.boxSizing = BoxSizing.BorderBox
                    }
                }
                OP_WIDGET_INPUT, OP_WIDGET_SWITCH, OP_WIDGET_SLIDER -> {
                    createNativeControlElement(ctx, mason, op, getDensity())
                }
                OP_WIDGET_VIEW -> {
                    MasonView(ctx, mason).also { v ->
                        markStyleDirty(v)
                        v.style.display = Display.Flex
                        v.style.flexDirection = FlexDirection.Column
                        v.style.alignItems = AlignItems.Stretch
                        v.style.boxSizing = BoxSizing.BorderBox
                    }
                }
                else -> {
                    MasonView(ctx, mason).also { v ->
                        markStyleDirty(v)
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
            layoutDirty = true
            if (a11yServiceEnabled) {
                attachSharedA11yDelegate(record)
            }
            if (clickableNodes.contains(nodeId)) {
                applyNodeClickable(record, true)
            }
            if (rootNodeId == nodeId) {
                attachRootNodeToContainer(nodeId)
            }
            commitIfImmediate(element)
        }
    }

    fun destroyView(nodeId: Int) {
        clickableNodes.remove(nodeId)
        a11yMeta.remove(nodeId)
        val record = nodes.remove(nodeId) ?: return
        runOnUiThreadSync {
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
        if (rootNodeId == nodeId) {
            rootNodeId = 0
        }
    }

    fun attachChild(parentId: Int, childId: Int, index: Int) {
        val parentRec = nodes[parentId] ?: return
        val childRec = nodes[childId] ?: return
        val parentGroup = parentRec.view as? ViewGroup ?: return
        val childView = childRec.view
        if (parentGroup === childView) return

        runOnUiThreadSync {
            layoutDirty = true
            val existingParent = childView.parent
            if (existingParent is ViewGroup) {
                existingParent.removeView(childView)
            } else {
                childRec.element.node.parent?.removeChild(childRec.element.node)
            }

            // MasonView.addView / MasonScroll.addView synchronizes BOTH the Android ViewGroup
            // AND the Rust Mason Node tree in one step.
            val currentCount = parentRec.element.node.getChildCount()
            if (index < 0 || index >= currentCount) {
                parentGroup.addView(childView)
            } else {
                parentGroup.addView(childView, index)
            }
        }
    }

    fun detachChild(parentId: Int, childId: Int) {
        val parentRec = nodes[parentId] ?: return
        val childRec = nodes[childId] ?: return
        val parentGroup = parentRec.view as? ViewGroup ?: return
        val childView = childRec.view
        runOnUiThreadSync {
            layoutDirty = true
            // MasonView.removeView / MasonScroll.removeView detaches both Rust node and Android view.
            parentGroup.removeView(childView)
        }
    }

    /**
     * Backwards-compatible frame setter used by JS-side `JsKernelBackend` callers (e.g. `apps/demo`).
     * The native C11 N-API path leaves `apply_frame = NULL` and relies directly on Rust MasonKit's
     * `computeAndLayout()` + `attachAndApply()`.
     */
    fun applyFrame(nodeId: Int, x: Float, y: Float, width: Float, height: Float) {
        val record = nodes[nodeId] ?: return
        record.lastRect = NsRect(x, y, width, height)
        runOnUiThreadSync {
            val d = getDensity()
            val xPx = x * d
            val yPx = y * d
            val wPx = width.coerceAtLeast(0f) * d
            val hPx = height.coerceAtLeast(0f) * d
            val style = record.element.style
            markStyleDirty(record.element)
            if (nodeId != rootNodeId) {
                style.position = Position.Absolute
                style.setInsetLeft(xPx, LengthPercentageAuto.Kind.Points.value)
                style.setInsetTop(yPx, LengthPercentageAuto.Kind.Points.value)
            }
            style.setSizeWidth(Dimension.Points(wPx))
            style.setSizeHeight(Dimension.Points(hPx))
            commitIfImmediate(record.element)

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
    }

    fun dispatchHostOp(
        opcode: Int,
        @Suppress("UNUSED_PARAMETER") propId: Int,
        nodeId: Int,
        arg0: Int,
        @Suppress("UNUSED_PARAMETER") arg1: Int,
    ) {
        val record = nodes[nodeId] ?: return
        runOnUiThreadSync {
            val view = record.view
            val element = record.element
            when (opcode and 0xFF) {
                OP_HOST_SET_BG_COLOR -> {
                    record.bgColorRgba = arg0
                    markStyleDirty(element)
                    element.style.backgroundColor = rgbaToAndroidColor(arg0)
                    commitIfImmediate(element)
                }
                OP_HOST_SET_OPACITY -> {
                    val opacity = Float.fromBits(arg0).coerceIn(0f, 1f)
                    record.baseOpacity = opacity
                    view.alpha = opacity
                }
                OP_HOST_SET_VISIBILITY -> {
                    layoutDirty = true
                    view.visibility = when (arg0) {
                        1 -> View.INVISIBLE
                        2 -> View.GONE
                        else -> View.VISIBLE
                    }
                    if (!inFlushBatch) view.requestLayout()
                }
                OP_HOST_SET_CLIP -> {
                    layoutDirty = true
                    val clip = arg0 != 0
                    markStyleDirty(element)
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
                    commitIfImmediate(element)
                }
                OP_HOST_SET_A11Y_I32 -> {
                    applyA11yI32(record, propId, arg0)
                }
            }
        }
    }

    /** Called from C11 JNI with zero-copy UTF-8 bytes from the SAB slab for host ops (e.g. a11y strings). */
    fun dispatchHostOpSlab(opcode: Int, propId: Int, nodeId: Int, utf8Bytes: ByteArray) {
        val decoded = String(utf8Bytes, StandardCharsets.UTF_8)
        dispatchHostOpStr(opcode, propId, nodeId, decoded)
    }

    /** Called from JS or JNI after UTF-8 decoding for string-valued host ops. */
    fun dispatchHostOpStr(opcode: Int, propId: Int, nodeId: Int, value: String) {
        if ((opcode and 0xFF) != OP_HOST_SET_A11Y_STR) return
        val record = nodes[nodeId] ?: return
        runOnUiThreadSync {
            applyA11yStr(record, propId, value)
        }
    }

    /* ============================================================================
     * Lazy Native Accessibility (0 per-view cost when TalkBack off & unannotated)
     * ============================================================================ */

    private fun ensureA11yServiceObserver(context: Context) {
        if (a11yListenerInstalled) return
        synchronized(this) {
            if (a11yListenerInstalled) return
            val am = context.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager
            if (am != null) {
                a11yServiceEnabled = am.isTouchExplorationEnabled
                am.addTouchExplorationStateChangeListener(a11yTouchExplorationListener)
                if (a11yServiceEnabled) {
                    attachDelegateToAllLiveViews()
                }
            }
            a11yListenerInstalled = true
        }
    }

    /** Returns true when TalkBack / touch exploration is currently active. */
    fun isAccessibilityServiceEnabled(): Boolean = a11yServiceEnabled

    /** Test/verification hook simulating mid-session TalkBack toggle on live views. */
    fun setAccessibilityServiceEnabledForTest(enabled: Boolean) {
        setAccessibilityServiceEnabledInternal(enabled)
    }

    private fun setAccessibilityServiceEnabledInternal(enabled: Boolean) {
        if (a11yServiceEnabled == enabled) return
        a11yServiceEnabled = enabled
        if (enabled) {
            attachDelegateToAllLiveViews()
        }
    }

    private fun attachDelegateToAllLiveViews() {
        runOnUiThreadSync {
            for (rec in nodes.values) {
                attachSharedA11yDelegate(rec)
            }
        }
    }

    private fun attachSharedA11yDelegate(record: NodeRecord) {
        if (record.a11yDelegateAttached) return
        record.view.accessibilityDelegate = sharedA11yDelegate
        record.a11yDelegateAttached = true
        a11yMeta[record.nodeId]?.delegateAttached = true
    }

    private fun applyA11yI32(record: NodeRecord, propId: Int, value: Int) {
        val meta = a11yMeta.computeIfAbsent(record.nodeId) { NsA11yMeta() }
        val view = record.view
        when (propId) {
            A11Y_PROP_ENABLED -> {
                val enabled = value != 0
                meta.enabled = enabled
                if (!meta.hidden) {
                    view.importantForAccessibility = if (enabled) {
                        View.IMPORTANT_FOR_ACCESSIBILITY_YES
                    } else {
                        View.IMPORTANT_FOR_ACCESSIBILITY_NO
                    }
                }
            }
            A11Y_PROP_HIDDEN -> {
                val hidden = value != 0
                meta.hidden = hidden
                view.importantForAccessibility = if (hidden) {
                    View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
                } else if (meta.enabled == true) {
                    View.IMPORTANT_FOR_ACCESSIBILITY_YES
                } else {
                    View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
                }
            }
            A11Y_PROP_ROLE -> {
                meta.role = value
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    view.isAccessibilityHeading = meta.heading || value == A11Y_ROLE_HEADER
                }
                if (value != A11Y_ROLE_NONE) {
                    attachSharedA11yDelegate(record)
                }
            }
            A11Y_PROP_STATE -> {
                meta.state = value
                if (value != A11Y_STATE_NORMAL) {
                    attachSharedA11yDelegate(record)
                }
            }
            A11Y_PROP_LIVE_REGION -> {
                meta.liveRegion = value
                view.accessibilityLiveRegion = when (value) {
                    A11Y_LIVE_POLITE -> View.ACCESSIBILITY_LIVE_REGION_POLITE
                    A11Y_LIVE_ASSERTIVE -> View.ACCESSIBILITY_LIVE_REGION_ASSERTIVE
                    else -> View.ACCESSIBILITY_LIVE_REGION_NONE
                }
            }
            A11Y_PROP_HEADING -> {
                val isHeading = value != 0
                meta.heading = isHeading
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    view.isAccessibilityHeading = isHeading || meta.role == A11Y_ROLE_HEADER
                }
                if (isHeading) {
                    attachSharedA11yDelegate(record)
                }
            }
        }
    }

    private fun applyA11yStr(record: NodeRecord, propId: Int, value: String) {
        val meta = a11yMeta.computeIfAbsent(record.nodeId) { NsA11yMeta() }
        val view = record.view
        val nonEmpty = value.ifEmpty { null }
        when (propId) {
            A11Y_PROP_LABEL -> {
                meta.label = nonEmpty
                view.contentDescription = nonEmpty
                if (view is NsNativeControlBox) {
                    view.control.contentDescription = nonEmpty
                }
                if (nonEmpty != null && a11yServiceEnabled) {
                    attachSharedA11yDelegate(record)
                }
            }
            A11Y_PROP_HINT -> {
                meta.hint = nonEmpty
                if (nonEmpty != null) {
                    attachSharedA11yDelegate(record)
                }
            }
            A11Y_PROP_VALUE -> {
                meta.value = nonEmpty
                if (nonEmpty != null) {
                    attachSharedA11yDelegate(record)
                }
            }
            A11Y_PROP_IDENTIFIER -> {
                meta.identifier = nonEmpty
                if (nonEmpty != null) {
                    attachSharedA11yDelegate(record)
                }
            }
        }
    }

    private fun roleToAndroidClassName(role: Int): String? = when (role) {
        A11Y_ROLE_BUTTON, A11Y_ROLE_LINK, A11Y_ROLE_TAB, A11Y_ROLE_KEYBOARD_KEY -> "android.widget.Button"
        A11Y_ROLE_IMAGE -> "android.widget.ImageView"
        A11Y_ROLE_IMAGE_BUTTON -> "android.widget.ImageButton"
        A11Y_ROLE_SEARCH -> "android.widget.EditText"
        A11Y_ROLE_STATIC_TEXT, A11Y_ROLE_HEADER, A11Y_ROLE_SUMMARY -> "android.widget.TextView"
        A11Y_ROLE_ADJUSTABLE -> "android.widget.SeekBar"
        A11Y_ROLE_CHECKBOX -> "android.widget.CheckBox"
        A11Y_ROLE_SWITCH -> "android.widget.Switch"
        A11Y_ROLE_RADIO_BUTTON -> "android.widget.RadioButton"
        A11Y_ROLE_PROGRESS_BAR -> "android.widget.ProgressBar"
        A11Y_ROLE_SPIN_BUTTON -> "android.widget.Spinner"
        else -> null
    }

    fun getA11yMetaCount(): Int = a11yMeta.size

    fun getA11yDelegateCount(): Int {
        var count = 0
        for (rec in nodes.values) {
            if (rec.a11yDelegateAttached) count++
        }
        return count
    }

    /* ============================================================================
     * Widget dispatch methods (0xA0 View, 0xA1 Text, 0xA2 Image, 0xA3 Scroll, 0xAA Button)
     * ============================================================================ */

    fun onWidgetProp(opcode: Int, nodeId: Int, propId: Int, arg0: Int, @Suppress("UNUSED_PARAMETER") arg1: Int) {
        val record = nodes[nodeId] ?: return
        runOnUiThreadSync {
            val element = record.element
            val style = element.style
            val d = getDensity()
            when (opcode and 0xFF) {
                OP_WIDGET_VIEW, OP_WIDGET_SCROLL -> {
                    when (propId) {
                        1 -> { // CORNER_RADIUS (f32 dp)
                            val px = Float.fromBits(arg0).coerceAtLeast(0f) * d
                            val lp = if (px > 0f) LengthPercentage.Points(px) else LengthPercentage.Zero
                            val pt = Point(lp, lp)
                            markStyleDirty(element)
                            style.borderTopLeftRadius = pt
                            style.borderTopRightRadius = pt
                            style.borderBottomRightRadius = pt
                            style.borderBottomLeftRadius = pt
                            commitIfImmediate(element)
                        }
                        2 -> { // BORDER_WIDTH (f32 dp)
                            layoutDirty = true
                            val px = Float.fromBits(arg0).coerceAtLeast(0f) * d
                            val lp = if (px > 0f) LengthPercentage.Points(px) else LengthPercentage.Zero
                            markStyleDirty(element)
                            style.borderWidth = MasonRect.uniform(lp)
                            style.setBorderStyle(if (px > 0f) BorderStyle.Solid else BorderStyle.None)
                            commitIfImmediate(element)
                        }
                        3 -> { // BORDER_COLOR (0xRRGGBBAA)
                            markStyleDirty(element)
                            style.setBorderColor(rgbaToAndroidColor(arg0))
                            commitIfImmediate(element)
                        }
                    }
                }
                OP_WIDGET_TEXT, OP_WIDGET_BUTTON -> {
                    when (propId) {
                        2 -> { // FONT_SIZE (f32 sp/dp)
                            layoutDirty = true
                            val sizeSp = Float.fromBits(arg0).coerceAtLeast(1f)
                            markStyleDirty(element)
                            style.fontSize = sizeSp
                            commitIfImmediate(element)
                        }
                        3 -> { // COLOR (0xRRGGBBAA)
                            markStyleDirty(element)
                            style.color = rgbaToAndroidColor(arg0)
                            commitIfImmediate(element)
                        }
                        4 -> { // TEXT_ALIGN (0=LEFT, 1=CENTER, 2=RIGHT)
                            markStyleDirty(element)
                            style.textAlign = when (arg0) {
                                1 -> TextAlign.Center
                                2 -> TextAlign.Right
                                else -> TextAlign.Left
                            }
                            commitIfImmediate(element)
                        }
                        5 -> { // MAX_LINES (i32)
                            layoutDirty = true
                            markStyleDirty(element)
                            style.lineClamp = arg0.coerceAtLeast(0)
                            commitIfImmediate(element)
                        }
                        6 -> { // BOLD (0/1) or CSS font-weight (100..900)
                            layoutDirty = true
                            markStyleDirty(element)
                            style.fontWeight = when {
                                arg0 == 0 -> FontWeight.Normal
                                arg0 == 1 -> FontWeight.Bold
                                arg0 >= 100 -> FontWeight.from(arg0)
                                else -> FontWeight.Normal
                            }
                            commitIfImmediate(element)
                        }
                    }
                }
                OP_WIDGET_IMAGE -> {
                    val img = record.view as? MasonImg ?: return@runOnUiThreadSync
                    when (propId) {
                        2 -> { // STRETCH / OBJECT_FIT
                            markStyleDirty(element)
                            img.objectFit = when (arg0) {
                                0 -> ObjectFit.None
                                2 -> ObjectFit.Cover
                                3 -> ObjectFit.Fill
                                4 -> ObjectFit.ScaleDown
                                else -> ObjectFit.Contain
                            }
                            commitIfImmediate(element)
                        }
                        3 -> { // TINT_COLOR (0xRRGGBBAA; 0 clears)
                            if (arg0 == 0) {
                                img.clearColorFilter()
                            } else {
                                img.setColorFilter(rgbaToAndroidColor(arg0), PorterDuff.Mode.SRC_IN)
                            }
                            img.invalidate()
                        }
                    }
                }
                OP_WIDGET_INPUT, OP_WIDGET_SWITCH, OP_WIDGET_SLIDER -> {
                    applyControlWidgetProp(record, opcode and 0xFF, propId, arg0)
                }
            }
        }
    }

    /** Called from C11 JNI with raw UTF-8 bytes sliced zero-copy from the SAB slab. */
    fun onWidgetStringProp(opcode: Int, nodeId: Int, propId: Int, utf8Bytes: ByteArray) {
        val decoded = String(utf8Bytes, StandardCharsets.UTF_8)
        onWidgetStringPropStr(opcode, nodeId, propId, decoded)
    }

    /** Called directly from JS or JNI after UTF-8 decoding. */
    fun onWidgetStringPropStr(opcode: Int, nodeId: Int, propId: Int, value: String) {
        val record = nodes[nodeId] ?: return
        runOnUiThreadSync {
            if (propId >= STR_PROP_GRID_TEMPLATE_COLUMNS) {
                applyMasonStringStyleProp(record.element, propId, value)
                return@runOnUiThreadSync
            }
            when (opcode and 0xFF) {
                OP_WIDGET_TEXT, OP_WIDGET_BUTTON -> {
                    if (propId == 1) {
                        record.lastText = value
                        val tv = record.view as? MasonTextView
                        if (tv != null) {
                            tv.textContent = value
                            // Fixed-size text nodes don't alter ancestor geometry; only
                            // auto-sized text requires a layout pass.
                            val sz = tv.style.size
                            if (sz.width == Dimension.Auto || sz.height == Dimension.Auto) {
                                layoutDirty = true
                            } else {
                                tv.invalidate()
                            }
                        }
                    }
                }
                OP_WIDGET_IMAGE -> {
                    if (propId == 1) {
                        record.lastImageSrc = value
                        val img = record.view as? MasonImg
                        if (img != null) {
                            applyImageSrc(img, value)
                        }
                    }
                }
                OP_WIDGET_INPUT -> {
                    applyControlWidgetStr(record, OP_WIDGET_INPUT, propId, value)
                }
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

    /* ============================================================================
     * Native Form Controls (0xA4 Input, 0xAB Switch, 0xAC Slider)
     * ============================================================================ */

    private fun createNativeControlElement(
        ctx: Context,
        mason: Mason,
        op: Int,
        density: Float,
    ): Element {
        val d = density.coerceAtLeast(1f)
        return when (op) {
            OP_WIDGET_INPUT -> {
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
                    markStyleDirty(box)
                    box.style.display = Display.Block
                    box.style.boxSizing = BoxSizing.BorderBox
                    box.style.setSizeHeight(Dimension.Points(46f * d))
                    box.style.setMinSizeHeight(Dimension.Points(36f * d))
                }
            }
            OP_WIDGET_SWITCH -> {
                val sw = SwitchCompat(ctx).apply {
                    showText = false
                }
                NsNativeControlBox(ctx, mason, sw, centerControl = true).also { box ->
                    markStyleDirty(box)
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
                    markStyleDirty(box)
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
            OP_WIDGET_INPUT -> {
                val et = box.control as? EditText ?: return
                et.addTextChangedListener(object : TextWatcher {
                    override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
                    override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
                    override fun afterTextChanged(s: Editable?) {
                        if (record.suppressEvents) return
                        val next = s?.toString() ?: ""
                        record.lastText = next
                        uiEventListener?.onNodeValueEvent(record.nodeId, "textChange", next)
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
                        uiEventListener?.onNodeValueEvent(record.nodeId, "returnPress", current)
                    }
                    false
                }
            }
            OP_WIDGET_SWITCH -> {
                val sw = box.control as? SwitchCompat ?: return
                applySwitchColors(sw, record.switchOnColor, record.switchOffColor)
                sw.setOnCheckedChangeListener { _, isChecked ->
                    if (record.suppressEvents) return@setOnCheckedChangeListener
                    uiEventListener?.onNodeValueEvent(
                        record.nodeId,
                        "checkedChange",
                        if (isChecked) "true" else "false",
                    )
                }
            }
            OP_WIDGET_SLIDER -> {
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
                        uiEventListener?.onNodeValueEvent(record.nodeId, "valueChange", formatted)
                    }

                    override fun onStartTrackingTouch(seekBar: SeekBar?) {}
                    override fun onStopTrackingTouch(seekBar: SeekBar?) {}
                })
            }
        }
    }

    private fun applyInputType(et: EditText, keyboardType: Int, secure: Boolean) {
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
            OP_WIDGET_INPUT -> {
                val et = box.control as? EditText ?: return
                when (propId) {
                    INPUT_PROP_KEYBOARD_TYPE -> {
                        record.inputKeyboardType = arg0
                        applyInputType(et, record.inputKeyboardType, record.inputSecure)
                    }
                    INPUT_PROP_SECURE -> {
                        record.inputSecure = arg0 != 0
                        applyInputType(et, record.inputKeyboardType, record.inputSecure)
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
                    INPUT_PROP_FONT_SIZE -> {
                        et.textSize = Float.fromBits(arg0).coerceAtLeast(1f)
                    }
                    INPUT_PROP_COLOR -> {
                        et.setTextColor(rgbaToAndroidColor(arg0))
                    }
                    INPUT_PROP_HINT_COLOR -> {
                        et.setHintTextColor(rgbaToAndroidColor(arg0))
                    }
                }
            }
            OP_WIDGET_SWITCH -> {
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
                        record.switchOnColor = rgbaToAndroidColor(arg0)
                        applySwitchColors(sw, record.switchOnColor, record.switchOffColor)
                    }
                    SWITCH_PROP_OFF_COLOR -> {
                        record.switchOffColor = rgbaToAndroidColor(arg0)
                        applySwitchColors(sw, record.switchOnColor, record.switchOffColor)
                    }
                }
            }
            OP_WIDGET_SLIDER -> {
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
                        val tint = ColorStateList.valueOf(rgbaToAndroidColor(arg0))
                        sb.progressTintList = tint
                        sb.thumbTintList = tint
                    }
                }
            }
        }
    }

    private fun applyControlWidgetStr(record: NodeRecord, op: Int, propId: Int, value: String) {
        if (op != OP_WIDGET_INPUT) return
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
            INPUT_PROP_HINT -> {
                et.hint = value
            }
        }
    }

    /* ============================================================================
     * Native Android Dialogs (Alert, Confirm, Prompt, Action via AlertDialog)
     * ============================================================================ */

    private fun resolveDialogActivity(): Activity? {
        val act = hostActivityRef?.get() ?: return null
        if (act.isFinishing || act.isDestroyed) return null
        return act
    }

    fun showAlertDialog(
        title: String,
        message: String,
        okButtonText: String,
        callback: NsDialogCallback,
    ) {
        val delivered = AtomicBoolean(false)
        fun deliver(payload: String) {
            if (delivered.compareAndSet(false, true)) {
                callback.onResult(payload)
            }
        }
        mainHandler.post {
            val activity = resolveDialogActivity()
            if (activity == null) {
                deliver("ok")
                return@post
            }
            val builder = AlertDialog.Builder(activity)
            if (title.isNotEmpty()) builder.setTitle(title)
            if (message.isNotEmpty()) builder.setMessage(message)
            builder.setPositiveButton(okButtonText.ifEmpty { "OK" }) { dialog, _ ->
                deliver("ok")
                dialog.dismiss()
            }
            builder.setOnCancelListener { deliver("ok") }
            builder.setOnDismissListener { deliver("ok") }
            builder.show()
        }
    }

    fun showConfirmDialog(
        title: String,
        message: String,
        okButtonText: String,
        cancelButtonText: String,
        callback: NsDialogCallback,
    ) {
        val delivered = AtomicBoolean(false)
        fun deliver(payload: String) {
            if (delivered.compareAndSet(false, true)) {
                callback.onResult(payload)
            }
        }
        mainHandler.post {
            val activity = resolveDialogActivity()
            if (activity == null) {
                deliver("false")
                return@post
            }
            val builder = AlertDialog.Builder(activity)
            if (title.isNotEmpty()) builder.setTitle(title)
            if (message.isNotEmpty()) builder.setMessage(message)
            builder.setPositiveButton(okButtonText.ifEmpty { "OK" }) { dialog, _ ->
                deliver("true")
                dialog.dismiss()
            }
            builder.setNegativeButton(cancelButtonText.ifEmpty { "Cancel" }) { dialog, _ ->
                deliver("false")
                dialog.dismiss()
            }
            builder.setOnCancelListener { deliver("false") }
            builder.setOnDismissListener { deliver("false") }
            builder.show()
        }
    }

    fun showPromptDialog(
        title: String,
        message: String,
        defaultText: String,
        okButtonText: String,
        cancelButtonText: String,
        callback: NsDialogCallback,
    ) {
        val delivered = AtomicBoolean(false)
        fun deliver(payload: String) {
            if (delivered.compareAndSet(false, true)) {
                callback.onResult(payload)
            }
        }
        mainHandler.post {
            val activity = resolveDialogActivity()
            if (activity == null) {
                deliver("0:")
                return@post
            }
            val d = getDensity()
            val padH = (20f * d).roundToInt()
            val padV = (8f * d).roundToInt()
            val input = EditText(activity).apply {
                setText(defaultText)
                setSelection(defaultText.length)
                isSingleLine = true
            }
            val wrapper = FrameLayout(activity).apply {
                setPadding(padH, padV, padH, padV)
                addView(
                    input,
                    FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.WRAP_CONTENT,
                    ),
                )
            }
            val builder = AlertDialog.Builder(activity)
            if (title.isNotEmpty()) builder.setTitle(title)
            if (message.isNotEmpty()) builder.setMessage(message)
            builder.setView(wrapper)
            builder.setPositiveButton(okButtonText.ifEmpty { "OK" }) { dialog, _ ->
                val text = input.text?.toString() ?: ""
                deliver("1:$text")
                dialog.dismiss()
            }
            builder.setNegativeButton(cancelButtonText.ifEmpty { "Cancel" }) { dialog, _ ->
                deliver("0:")
                dialog.dismiss()
            }
            builder.setOnCancelListener { deliver("0:") }
            builder.setOnDismissListener { deliver("0:") }
            builder.show()
        }
    }

    fun showActionDialog(
        title: String,
        message: String,
        cancelButtonText: String,
        actionsEncoded: String,
        callback: NsDialogCallback,
    ) {
        val delivered = AtomicBoolean(false)
        val cancelText = cancelButtonText.ifEmpty { "Cancel" }
        fun deliver(payload: String) {
            if (delivered.compareAndSet(false, true)) {
                callback.onResult(payload)
            }
        }
        mainHandler.post {
            val activity = resolveDialogActivity()
            if (activity == null) {
                deliver(cancelText)
                return@post
            }
            val items = if (actionsEncoded.isEmpty()) {
                emptyArray()
            } else {
                actionsEncoded.split('\u001F').toTypedArray()
            }
            val builder = AlertDialog.Builder(activity)
            val heading = title.ifEmpty { message }
            if (heading.isNotEmpty()) builder.setTitle(heading)
            if (items.isNotEmpty()) {
                builder.setItems(items) { dialog, which ->
                    val chosen = items.getOrNull(which) ?: cancelText
                    deliver(chosen)
                    dialog.dismiss()
                }
            } else if (message.isNotEmpty() && title.isNotEmpty()) {
                builder.setMessage(message)
            }
            builder.setNegativeButton(cancelText) { dialog, _ ->
                deliver(cancelText)
                dialog.dismiss()
            }
            builder.setOnCancelListener { deliver(cancelText) }
            builder.setOnDismissListener { deliver(cancelText) }
            builder.show()
        }
    }

    private fun applyMasonStringStyleProp(element: Element, propId: Int, value: String) {
        val style = element.style
        markStyleDirty(element)
        when (propId) {
            STR_PROP_GRID_TEMPLATE_COLUMNS -> { layoutDirty = true; style.gridTemplateColumns = value }
            STR_PROP_GRID_TEMPLATE_ROWS -> { layoutDirty = true; style.gridTemplateRows = value }
            STR_PROP_GRID_COLUMN -> { layoutDirty = true; style.gridColumn = value }
            STR_PROP_GRID_ROW -> { layoutDirty = true; style.gridRow = value }
            STR_PROP_BOX_SHADOW -> style.boxShadow = value
            STR_PROP_BACKGROUND -> style.background = value
            STR_PROP_BORDER_RADIUS -> style.borderRadius = value
            STR_PROP_BORDER -> { layoutDirty = true; style.border = value }
            STR_PROP_OVERFLOW_X -> {
                layoutDirty = true
                val ov = parseOverflow(value)
                style.overflowX = ov
                if (element is MasonScroll) {
                    element.enableScrollX = (ov == Overflow.Scroll || ov == Overflow.Auto)
                }
            }
            STR_PROP_OVERFLOW_Y -> {
                layoutDirty = true
                val ov = parseOverflow(value)
                style.overflowY = ov
                if (element is MasonScroll) {
                    element.enableScrollY = (ov == Overflow.Scroll || ov == Overflow.Auto)
                }
            }
            STR_PROP_GRID_AUTO_FLOW -> { layoutDirty = true; style.gridAutoFlow = parseGridAutoFlow(value) }
            STR_PROP_GRID_AUTO_ROWS -> { layoutDirty = true; style.gridAutoRows = value }
            STR_PROP_GRID_AUTO_COLUMNS -> { layoutDirty = true; style.gridAutoColumns = value }
        }
        commitIfImmediate(element)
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
     * Layout vtable JNI callbacks (C11 kernel -> Real Rust MasonKit Style & Compute)
     * ============================================================================ */

    private fun toDimension(value: Float, unit: Int, density: Float): Dimension = when (unit) {
        UNIT_AUTO -> Dimension.Auto
        UNIT_PERCENT -> Dimension.Percent(value / 100f)
        UNIT_POINTS -> if (value.isNaN()) Dimension.Auto else Dimension.Points(value * density)
        else -> if (value.isNaN()) Dimension.Auto else Dimension.Points(value * density)
    }

    fun layoutCreateNode(nodeId: Int, widgetOpcode: Int) {
        customLayoutDelegate?.createNode(nodeId, widgetOpcode)
    }

    fun layoutDestroyNode(nodeId: Int) {
        customLayoutDelegate?.destroyNode(nodeId)
    }

    fun layoutAddChild(parentId: Int, childId: Int) {
        customLayoutDelegate?.addChild(parentId, childId)
    }

    fun layoutInsertChild(parentId: Int, childId: Int, index: Int) {
        customLayoutDelegate?.insertChild(parentId, childId, index)
    }

    fun layoutRemoveChild(parentId: Int, childId: Int) {
        customLayoutDelegate?.removeChild(parentId, childId)
    }

    fun layoutSetStyleF32(nodeId: Int, propId: Int, value: Float, unit: Int) {
        val delegate = customLayoutDelegate
        if (delegate != null) {
            delegate.setStyleF32(nodeId, propId, value, unit)
            return
        }
        val record = nodes[nodeId] ?: return
        runOnUiThreadSync {
            layoutDirty = true
            val element = record.element
            val style = element.style
            val d = getDensity()
            markStyleDirty(element)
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
            commitIfImmediate(element)
        }
    }

    fun layoutSetStyleI32(nodeId: Int, propId: Int, value: Int) {
        val delegate = customLayoutDelegate
        if (delegate != null) {
            delegate.setStyleI32(nodeId, propId, value)
            return
        }
        val record = nodes[nodeId] ?: return
        runOnUiThreadSync {
            layoutDirty = true
            val element = record.element
            val style = element.style
            markStyleDirty(element)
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
            commitIfImmediate(element)
        }
    }

    fun layoutSetStyleEdgesF32(nodeId: Int, propId: Int, value: Float, edgeMask: Int) {
        val delegate = customLayoutDelegate
        if (delegate != null) {
            delegate.setStyleEdgesF32(nodeId, propId, value, edgeMask)
            return
        }
        val record = nodes[nodeId] ?: return
        runOnUiThreadSync {
            layoutDirty = true
            val element = record.element
            val style = element.style
            val d = getDensity()
            val px = if (value.isNaN()) 0f else value * d
            val top = (edgeMask and 1) != 0
            val right = (edgeMask and 2) != 0
            val bottom = (edgeMask and 4) != 0
            val left = (edgeMask and 8) != 0
            val all = top && right && bottom && left
            markStyleDirty(element)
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
                        if (top) {
                            style.borderTopWidth = lp
                            style.borderTopStyle = bs
                        }
                        if (right) {
                            style.borderRightWidth = lp
                            style.borderRightStyle = bs
                        }
                        if (bottom) {
                            style.borderBottomWidth = lp
                            style.borderBottomStyle = bs
                        }
                        if (left) {
                            style.borderLeftWidth = lp
                            style.borderLeftStyle = bs
                        }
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
            commitIfImmediate(element)
        }
    }

    fun layoutResetStyle(nodeId: Int) {
        val delegate = customLayoutDelegate
        if (delegate != null) {
            delegate.resetStyle(nodeId)
            return
        }
        val record = nodes[nodeId] ?: return
        runOnUiThreadSync {
            layoutDirty = true
            val element = record.element
            val style = element.style
            markStyleDirty(element)
            style.display = if (record.widgetOpcode == OP_WIDGET_TEXT || record.widgetOpcode == OP_WIDGET_IMAGE) {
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
            commitIfImmediate(element)
        }
    }

    fun layoutCompute(rootId: Int, availableWidth: Float, availableHeight: Float) {
        val delegate = customLayoutDelegate
        if (delegate != null) {
            delegate.computeLayout(rootId, availableWidth, availableHeight)
            return
        }
        val record = nodes[rootId] ?: return
        runOnUiThreadSync {
            // Commit all pending batched styles to Rust BEFORE computing layout!
            flushDirtyStyles()
            layoutRoot(record, availableWidth, availableHeight, getDensity())
        }
    }

    /**
     * Lays out the Mason tree rooted at [record] synchronously.
     *
     * A Mason root (its Android parent is not a Mason `Element`) is laid out through Android's own
     * measure/layout pass: MasonKit's `View.onMeasure` runs `computeAndLayout` once and
     * `View.onLayout` runs `applyLayoutFlat` once. The specs are the ones the host container hands
     * the root in the next traversal, so that traversal hits the measure cache instead of
     * computing and applying the whole tree a second time (which is what calling
     * `computeAndLayout()` + `attachAndApply()` by hand and then `requestLayout()` did).
     */
    private fun layoutRoot(record: NodeRecord, availW: Float, availH: Float, d: Float) {
        val rootView = record.view
        if (rootView.parent is Element) {
            // A subtree of another Mason tree: compute it in place.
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

    /**
     * The spec the root's parent will measure it with: the parent's laid-out size through
     * `ViewGroup.getChildMeasureSpec` (padding, margins, layout params), the same as
     * `FrameLayout.measureChildWithMargins`. Before the parent has a size, falls back to the
     * available size the caller passed (dp), or UNSPECIFIED.
     */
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
        val d = getDensity().toDouble()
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

    fun layoutGetRect(nodeId: Int, outRect: FloatArray): Boolean {
        val delegate = customLayoutDelegate
        if (delegate != null) {
            val rect = delegate.getRect(nodeId) ?: return false
            if (outRect.size < 4) return false
            outRect[0] = rect.x
            outRect[1] = rect.y
            outRect[2] = rect.width
            outRect[3] = rect.height
            return true
        }
        val record = nodes[nodeId] ?: return false
        if (outRect.size < 4) return false
        val rect = readNodeRectDp(record)
        outRect[0] = rect.x
        outRect[1] = rect.y
        outRect[2] = rect.width
        outRect[3] = rect.height
        return true
    }

    /* ============================================================================
     * Headless / Instrumentation verification hooks (adb logcat)
     * ============================================================================ */

    fun getNodeCount(): Int = nodes.size

    /** True once the Android host container has been through its first layout pass. */
    fun isHostLaidOut(): Boolean {
        val container = rootContainer ?: return false
        return container.isLaidOut && container.width > 0 && container.height > 0
    }

    /**
     * Runs the host container's measure/layout pass now, exactly as the next Android traversal
     * would (View.measure skips views whose specs are unchanged and that have no pending layout
     * request). Benchmarks call this inside their timed region so layout work MasonKit deferred to
     * the next frame is counted, matching a pure-Android baseline that measures and lays out
     * synchronously.
     */
    fun settleHostLayout() {
        runOnUiThreadSync {
            val container = rootContainer ?: return@runOnUiThreadSync
            if (container.width <= 0 || container.height <= 0) return@runOnUiThreadSync
            container.measure(
                View.MeasureSpec.makeMeasureSpec(container.width, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(container.height, View.MeasureSpec.EXACTLY),
            )
            container.layout(container.left, container.top, container.right, container.bottom)
        }
    }


    fun verifyRenderedTree(): Boolean {
        if (nodes.isEmpty()) return false
        var hasView = false
        var hasText = false
        var anyImage = false
        var hasImage = false
        for (rec in nodes.values) {
            val r = readNodeRectDp(rec)
            if (!r.x.isFinite() || !r.y.isFinite() || !r.width.isFinite() || !r.height.isFinite()) {
                return false
            }
            if (r.width < 0f || r.height < 0f) {
                return false
            }
            // Ignore hidden / display:none collapsed nodes (0x0)
            if (rec.view.visibility == View.GONE ||
                rec.element.style.display == Display.None ||
                (r.width <= 0f && r.height <= 0f)
            ) {
                continue
            }
            if (r.width <= 0f || r.height <= 0f) {
                return false
            }
            when (rec.widgetOpcode) {
                OP_WIDGET_VIEW, OP_WIDGET_SCROLL, OP_WIDGET_INPUT, OP_WIDGET_SWITCH, OP_WIDGET_SLIDER -> hasView = true
                OP_WIDGET_BUTTON -> {
                    hasView = true
                    if (!rec.lastText.isNullOrEmpty()) hasText = true
                }
                OP_WIDGET_TEXT -> hasText = hasText || !rec.lastText.isNullOrEmpty()
                OP_WIDGET_IMAGE -> {
                    anyImage = true
                    hasImage = hasImage || !rec.lastImageSrc.isNullOrEmpty()
                }
            }
        }
        return hasView && hasText && (!anyImage || hasImage)
    }

    fun snapshotStateJson(): String {
        val sorted = nodes.values.sortedBy { it.nodeId }
        val sb = StringBuilder()
        sb.append("{\"rootNodeId\":").append(rootNodeId)
        sb.append(",\"masonNative\":true")
        sb.append(",\"nativeLibLoaded\":").append(nativeLoaded)
        sb.append(",\"napiInstalled\":").append(napiInstalled)
        sb.append(",\"density\":").append(getDensity())
        sb.append(",\"viewportWidthDp\":").append(getViewportWidthDp())
        sb.append(",\"viewportHeightDp\":").append(getViewportHeightDp())
        sb.append(",\"a11yServiceEnabled\":").append(a11yServiceEnabled)
        sb.append(",\"a11yMetaCount\":").append(a11yMeta.size)
        sb.append(",\"a11yDelegateCount\":").append(getA11yDelegateCount())
        sb.append(",\"nodeCount\":").append(sorted.size)
        sb.append(",\"nodes\":[")
        sorted.forEachIndexed { idx, rec ->
            if (idx > 0) sb.append(',')
            val v = rec.view
            val r = readNodeRectDp(rec)
            sb.append("{\"id\":").append(rec.nodeId)
            sb.append(",\"opcode\":\"0x").append(rec.widgetOpcode.toString(16).uppercase()).append('"')
            sb.append(",\"viewClass\":\"").append(v.javaClass.name).append('"')
            sb.append(",\"rect\":{\"x\":").append(r.x)
            sb.append(",\"y\":").append(r.y)
            sb.append(",\"width\":").append(r.width)
            sb.append(",\"height\":").append(r.height).append('}')
            sb.append(",\"androidBounds\":{\"left\":").append(v.left)
            sb.append(",\"top\":").append(v.top)
            sb.append(",\"right\":").append(v.right)
            sb.append(",\"bottom\":").append(v.bottom).append('}')
            if (v is MasonScroll) {
                sb.append(",\"scroll\":{\"scrollY\":").append(v.scrollY)
                sb.append(",\"contentHeight\":").append(v.scrollContentHeight)
                sb.append(",\"enableScrollY\":").append(v.enableScrollY)
                sb.append(",\"overflowX\":\"").append(v.style.overflowX.cssValue).append('"')
                sb.append(",\"overflowY\":\"").append(v.style.overflowY.cssValue).append('"')
                sb.append('}')
            }
            if (rec.lastText != null) {
                sb.append(",\"text\":\"").append(escapeJson(rec.lastText!!)).append('"')
            }
            if (rec.lastImageSrc != null) {
                sb.append(",\"src\":\"").append(escapeJson(rec.lastImageSrc!!)).append('"')
            }
            val meta = a11yMeta[rec.nodeId]
            if (meta != null) {
                sb.append(",\"a11y\":{\"role\":").append(meta.role)
                sb.append(",\"state\":").append(meta.state)
                sb.append(",\"delegate\":").append(rec.a11yDelegateAttached)
                if (meta.label != null) sb.append(",\"label\":\"").append(escapeJson(meta.label!!)).append('"')
                if (meta.hint != null) sb.append(",\"hint\":\"").append(escapeJson(meta.hint!!)).append('"')
                if (meta.value != null) sb.append(",\"value\":\"").append(escapeJson(meta.value!!)).append('"')
                if (meta.identifier != null) sb.append(",\"id\":\"").append(escapeJson(meta.identifier!!)).append('"')
                sb.append('}')
            }
            sb.append('}')
        }
        sb.append("]}")
        return sb.toString()
    }

    fun emitVerificationLog(tag: String = VERIFY_TAG) {
        val ok = verifyRenderedTree()
        val snapshot = snapshotStateJson()
        Log.i(tag, "[NS_EXPERIMENT_ANDROID_VERIFY] SNAPSHOT $snapshot")
        for (rec in nodes.values.sortedBy { it.nodeId }) {
            val r = readNodeRectDp(rec)
            val v = rec.view
            val scrollInfo = if (v is MasonScroll) {
                " scroll=(y=${v.scrollY},contentH=${v.scrollContentHeight},enY=${v.enableScrollY},ovY=${v.style.overflowY.cssValue})"
            } else {
                ""
            }
            Log.i(
                tag,
                "[NS_EXPERIMENT_ANDROID_VERIFY] NODE id=${rec.nodeId} op=0x${rec.widgetOpcode.toString(16).uppercase()} " +
                    "class=${v.javaClass.simpleName} rect=(${r.x},${r.y},${r.width}x${r.height}) " +
                    "bounds=(${v.left},${v.top},${v.right},${v.bottom})$scrollInfo " +
                    "text=${rec.lastText ?: "-"} src=${rec.lastImageSrc ?: "-"}",
            )
        }
        Log.i(
            tag,
            if (ok) "[NS_EXPERIMENT_ANDROID_VERIFY] PASS native_render_tree nodes=${nodes.size}"
            else "[NS_EXPERIMENT_ANDROID_VERIFY] FAIL native_render_tree nodes=${nodes.size}",
        )
    }

    /* ============================================================================
     * Benchmark frame probes (benchmarks/SPEC.md)
     * ============================================================================ */

    @Volatile
    private var lastFrameTraversalNs: Long = 0L

    /** Runs [done] after the next frame's doFrame (measure, layout, draw recording) finishes. */
    fun afterNextFrame(done: Runnable) {
        mainHandler.post {
            android.view.Choreographer.getInstance().postFrameCallback { mainHandler.post(done) }
        }
    }

    /**
     * Measures UI-thread time of the next frame: from a Choreographer frame callback (before
     * traversal) to a message posted from it (after doFrame). Vsync idle time is excluded.
     * Read the result with [getLastFrameTraversalNs] inside [done].
     */
    fun probeNextFrame(done: Runnable) {
        android.view.Choreographer.getInstance().postFrameCallback {
            val tA = System.nanoTime()
            mainHandler.post {
                lastFrameTraversalNs = System.nanoTime() - tA
                done.run()
            }
        }
    }

    fun getLastFrameTraversalNs(): Long = lastFrameTraversalNs

    /** Reports time-to-content to ActivityTaskManager ("Fully drawn" in logcat). */
    fun reportFullyDrawn() {
        hostActivityRef?.get()?.let { activity -> mainHandler.post { activity.reportFullyDrawn() } }
    }

    private fun escapeJson(s: String): String =
        s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n")

    /**
     * `ElementKt.applyLayoutFlat` is `internal` in MasonKit, so it is resolved once by reflection.
     * Applying the tree `computeAndLayout()` already returned avoids `attachAndApply()`, which calls
     * `layoutFlat()` and re-exports the whole layout tree from Rust a second time per frame.
     * Falls back to `attachAndApply()` if the method is missing (e.g. renamed by R8).
     */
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

    private inline fun runOnUiThreadSync(crossinline block: () -> Unit) {
        if (Looper.myLooper() === Looper.getMainLooper()) {
            block()
            return
        }
        val latch = java.util.concurrent.CountDownLatch(1)
        mainHandler.post {
            try {
                block()
            } finally {
                latch.countDown()
            }
        }
        latch.await()
    }
}
