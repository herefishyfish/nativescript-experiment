package org.nativescript.experiment

import android.app.Activity
import android.content.Context
import android.database.ContentObserver
import android.graphics.Color
import android.graphics.Typeface
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.text.Layout
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.TextPaint
import android.text.style.AbsoluteSizeSpan
import android.text.style.BackgroundColorSpan
import android.text.style.ClickableSpan
import android.text.style.ForegroundColorSpan
import android.text.style.StrikethroughSpan
import android.text.style.StyleSpan
import android.text.style.TypefaceSpan
import android.text.style.UnderlineSpan
import android.util.Log
import android.view.GestureDetector
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.accessibility.AccessibilityManager
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.EditText
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AlertDialog
import androidx.core.view.GestureDetectorCompat
import androidx.fragment.app.FragmentActivity
import org.json.JSONArray
import org.json.JSONObject
import java.lang.ref.WeakReference
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.charset.StandardCharsets
import java.util.Locale
import java.util.ServiceLoader
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.hypot
import kotlin.math.roundToInt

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
 * Java/JS-callable handler invoked by AndroidX `OnBackPressedDispatcher` (Android 13–16
 * predictive back gestures and system back button). Return `true` when handled in JS
 * (e.g. `Frame.topmost().goBack()`), or `false` to fall through to default Activity finish.
 */
interface NsBackPressedHandler {
    fun onBackPressed(): Boolean
}

/**
 * Java/JS-callable listener invoked when the usable safe-area viewport size (in dp) changes.
 */
interface NsViewportListener {
    fun onViewportChanged(widthDp: Float, heightDp: Float)
}

/**
 * Swappable Kotlin layout engine interface matching `ns_layout_vtable_t`.
 * Kept for backwards compatibility alongside the pluggable [NsLayoutBackend] architecture.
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
    fun setStyleStr(nodeId: Int, propId: Int, value: String) {}
    fun applyCssBlock(nodeId: Int, cssBlock: String) {}
    fun computeLayout(rootId: Int, availableWidth: Float, availableHeight: Float)
    fun getRect(nodeId: Int): NsRect?
}

/**
 * Optional zero-allocation rect reader capability (Interface Segregation).
 * Backends implementing this write `(x, y, width, height)` in dp directly into [outRect]
 * so `NsAndroidRuntime.layoutGetRect()` allocates zero `NsRect` objects on the hot path.
 */
interface NsDirectRectBackend {
    fun writeRectDp(nodeId: Int, outRect: FloatArray): Boolean
}

/**
 * Decoded result of `FormattedString` JSON spans (`OP_WIDGET_TEXT` `propId = 120`).
 */
data class NsFormattedTextResult(
    val spannable: SpannableStringBuilder,
    val plainText: String,
    val hasLinks: Boolean,
)

/**
 * Shared native rich-text (`FormattedString` / `Span`) builder and `ClickableSpan` hit-tester
 * used identically by both `NsMasonBackend` and `NsStandardUniversalAdapter`.
 */
object NsFormattedTextHelper {
    fun parseCssColorArgb(raw: String?): Int? {
        if (raw.isNullOrBlank()) return null
        val s = raw.trim().lowercase(Locale.US)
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

    /**
     * Parses a compact JSON array of span objects:
     * `[{"t":"text","c":"#58A6FF","b":true,"i":false,"u":false,"s":14,"bg":"#1F2937","mono":false,"link":"id"}]`
     * into an Android [SpannableStringBuilder].
     */
    fun buildSpannable(
        json: String,
        density: Float,
        onLinkTap: (String) -> Unit,
    ): NsFormattedTextResult? {
        val trimmed = json.trim()
        if (trimmed.isEmpty()) {
            return NsFormattedTextResult(SpannableStringBuilder(""), "", false)
        }
        val arr = try {
            JSONArray(trimmed)
        } catch (_: Throwable) {
            return null
        }
        val sb = SpannableStringBuilder()
        var hasLinks = false
        val d = density.coerceAtLeast(1f)
        for (idx in 0 until arr.length()) {
            val obj = arr.optJSONObject(idx) ?: continue
            val text = when {
                obj.has("t") -> obj.optString("t", "")
                obj.has("text") -> obj.optString("text", "")
                else -> ""
            }
            if (text.isEmpty()) continue
            val start = sb.length
            sb.append(text)
            val end = sb.length
            val flags = Spanned.SPAN_EXCLUSIVE_EXCLUSIVE

            val colorRaw = if (obj.has("c")) obj.optString("c", "") else obj.optString("color", "")
            val fgColor = parseCssColorArgb(colorRaw)
            if (fgColor != null) {
                sb.setSpan(ForegroundColorSpan(fgColor), start, end, flags)
            }

            val bgRaw = if (obj.has("bg")) obj.optString("bg", "") else obj.optString("backgroundColor", "")
            val bgColor = parseCssColorArgb(bgRaw)
            if (bgColor != null && bgColor != 0) {
                sb.setSpan(BackgroundColorSpan(bgColor), start, end, flags)
            }

            val bold = obj.optBoolean("b", false) || obj.optBoolean("bold", false)
            val italic = obj.optBoolean("i", false) || obj.optBoolean("italic", false)
            val style = when {
                bold && italic -> Typeface.BOLD_ITALIC
                bold -> Typeface.BOLD
                italic -> Typeface.ITALIC
                else -> Typeface.NORMAL
            }
            if (style != Typeface.NORMAL) {
                sb.setSpan(StyleSpan(style), start, end, flags)
            }

            val underline = obj.optBoolean("u", false) || obj.optBoolean("underline", false)
            if (underline) {
                sb.setSpan(UnderlineSpan(), start, end, flags)
            }

            val strike = obj.optBoolean("strike", false) || obj.optBoolean("strikethrough", false)
            if (strike) {
                sb.setSpan(StrikethroughSpan(), start, end, flags)
            }

            val sizeDp = when {
                obj.has("s") -> obj.optDouble("s", Double.NaN)
                obj.has("fontSize") -> obj.optDouble("fontSize", Double.NaN)
                else -> Double.NaN
            }
            if (!sizeDp.isNaN() && sizeDp > 0.0) {
                val px = (sizeDp * d).roundToInt().coerceAtLeast(1)
                sb.setSpan(AbsoluteSizeSpan(px, false), start, end, flags)
            }

            val mono = obj.optBoolean("mono", false) || obj.optBoolean("monospace", false)
            if (mono) {
                sb.setSpan(TypefaceSpan("monospace"), start, end, flags)
            }

            val link = obj.optString("link", "").trim()
            if (link.isNotEmpty()) {
                hasLinks = true
                val explicitFg = fgColor
                val explicitUnderline = underline
                sb.setSpan(
                    object : ClickableSpan() {
                        override fun onClick(widget: View) {
                            onLinkTap(link)
                        }

                        override fun updateDrawState(ds: TextPaint) {
                            if (explicitFg != null) {
                                ds.color = explicitFg
                            } else {
                                ds.color = 0xFF58A6FF.toInt()
                            }
                            ds.isUnderlineText = explicitUnderline
                        }
                    },
                    start,
                    end,
                    flags,
                )
            }
        }
        return NsFormattedTextResult(sb, sb.toString(), hasLinks)
    }

    /**
     * Hit-tests `(x, y)` (in layout coordinates, already adjusted for view padding and scroll)
     * against [layout] and invokes the first matching [ClickableSpan].
     */
    fun hitTestClickableSpan(
        layout: Layout?,
        spanned: Spanned?,
        x: Float,
        y: Float,
        view: View,
    ): Boolean {
        if (layout == null || spanned == null || spanned.isEmpty()) return false
        val lineCount = layout.lineCount
        if (lineCount <= 0) return false
        val yInt = y.toInt()
        if (yInt < 0 || yInt > layout.height) return false
        val line = layout.getLineForVertical(yInt)
        if (x < layout.getLineLeft(line) || x > layout.getLineRight(line)) return false
        val offset = layout.getOffsetForHorizontal(line, x)
        val spans = spanned.getSpans(offset, offset, ClickableSpan::class.java)
        if (spans != null && spans.isNotEmpty()) {
            spans[0].onClick(view)
            return true
        }
        return false
    }
}

/**
 * Root host container. With `adb shell setprop log.tag.NS_BENCH_PHASE DEBUG` it logs what each
 * Android traversal spends measuring and laying out the view tree after a flush.
 */
internal class NsRootContainer(context: Context) : FrameLayout(context) {
    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        if (!Log.isLoggable(NsAndroidRuntime.PHASE_TAG, Log.DEBUG)) {
            super.onMeasure(widthMeasureSpec, heightMeasureSpec)
            return
        }
        val start = System.nanoTime()
        super.onMeasure(widthMeasureSpec, heightMeasureSpec)
        Log.d(
            NsAndroidRuntime.PHASE_TAG,
            "traversal measure=${String.format(Locale.US, "%.2f", (System.nanoTime() - start) / 1e6)}",
        )
    }

    override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
        if (!Log.isLoggable(NsAndroidRuntime.PHASE_TAG, Log.DEBUG)) {
            super.onLayout(changed, left, top, right, bottom)
            return
        }
        val start = System.nanoTime()
        super.onLayout(changed, left, top, right, bottom)
        Log.d(
            NsAndroidRuntime.PHASE_TAG,
            "traversal layout=${String.format(Locale.US, "%.2f", (System.nanoTime() - start) / 1e6)}",
        )
    }
}

/**
 * Backend-agnostic Android View host runtime bridging the C11 `@ns-experiment` micro-kernel
 * (via N-API/JNI) to any number of independently bundled [NsLayoutBackend] implementations
 * (e.g. Legacy Android Views, MasonKit, Yoga, or custom plugins) in a single `executeBatch`
 * JNI call per frame.
 *
 * Strictly zero layout-engine imports and zero hardcoded backend class names: backends are
 * discovered via standard JVM `META-INF/services/org.nativescript.experiment.NsLayoutBackend`
 * and/or registered programmatically via [registerBackend].
 */
class NsAndroidRuntime(private val appContext: Context) : NsBackendHost {
    companion object {
        const val VERIFY_TAG = "NS_EXPERIMENT_ANDROID_VERIFY"
        const val PHASE_TAG = "NS_BENCH_PHASE"

        // Backend IDs re-exported on Companion for JS/Kotlin convenience
        const val BACKEND_DEFAULT = NsBackendIds.BACKEND_DEFAULT
        const val BACKEND_STANDARD = NsBackendIds.BACKEND_STANDARD
        const val BACKEND_LEGACY = NsBackendIds.BACKEND_LEGACY
        const val BACKEND_MASON = NsBackendIds.BACKEND_MASON
        const val BACKEND_YOGA = NsBackendIds.BACKEND_YOGA
        const val BACKEND_DYNAMIC = NsDynamicWidgetBackend.BACKEND_ID

        // Host opcodes (0x60..0x9F) matching native/kernel/include/ns_kernel.h
        const val OP_HOST_SET_BG_COLOR = 0x60
        const val OP_HOST_SET_OPACITY = 0x61
        const val OP_HOST_SET_VISIBILITY = 0x62
        const val OP_HOST_SET_CLIP = 0x63
        const val OP_HOST_SET_A11Y_I32 = 0x64
        const val OP_HOST_SET_A11Y_STR = 0x65
        const val OP_HOST_ADOPT_VIEW = 0x66
        const val OP_HOST_SET_TRANSFORM = 0x67
        const val OP_HOST_ANIM_SUBMIT = 0x68
        const val OP_HOST_ANIM_CONTROL = 0x69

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

        // Canonical Layout opcodes (0x20..0x5F) matching native/kernel/include/ns_kernel.h
        const val OP_LAYOUT_SET_F32 = 0x20
        const val OP_LAYOUT_SET_I32 = 0x21
        const val OP_LAYOUT_SET_EDGES_F32 = 0x22
        const val OP_LAYOUT_RESET_STYLE = 0x23
        const val OP_LAYOUT_SET_STR = 0x24
        const val OP_APPLY_CSS_BLOCK = 0x25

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
        private const val BATCH_CREATE_DYNAMIC = 15
        private const val BATCH_LAYOUT_STR = 16
        private const val BATCH_APPLY_CSS_BLOCK = 17

        // Widget opcodes (0xA0..0xFF)
        const val OP_WIDGET_VIEW = 0xA0
        const val OP_WIDGET_TEXT = 0xA1
        const val OP_WIDGET_IMAGE = 0xA2
        const val OP_WIDGET_SCROLL = 0xA3
        const val OP_WIDGET_INPUT = 0xA4
        const val OP_WIDGET_GESTURES = 0xA8
        const val OP_WIDGET_BUTTON = 0xAA
        const val OP_WIDGET_SWITCH = 0xAB
        const val OP_WIDGET_SLIDER = 0xAC
        const val OP_WIDGET_PROGRESS = 0xAD
        const val OP_WIDGET_ACTIVITY_INDICATOR = 0xAE
        const val OP_WIDGET_DYNAMIC = NsDynamicWidgetBackend.OP_WIDGET_DYNAMIC

        // Rich FormattedString JSON spans prop ID on OP_WIDGET_TEXT (0xA1)
        const val TEXT_PROP_FORMATTED_SPANS = 120

        // Gesture widget prop IDs & recognizer types matching packages/widgets/gestures/src/index.ts
        private const val GESTURE_PROP_ENABLE = 1
        private const val GESTURE_PROP_DISABLE = 2
        private const val GESTURE_TAP = 1
        private const val GESTURE_DOUBLE_TAP = 2
        private const val GESTURE_LONG_PRESS = 3
        private const val GESTURE_PAN = 4
        private const val GESTURE_PINCH = 5
        private const val GESTURE_SWIPE = 6
        private const val GESTURE_ROTATION = 7
        private const val GESTURE_STATE_BEGAN = 0
        private const val GESTURE_STATE_CHANGED = 1
        private const val GESTURE_STATE_ENDED = 2
        private const val GESTURE_STATE_CANCELLED = 3
        private const val SWIPE_DIR_RIGHT = 1 shl 0
        private const val SWIPE_DIR_LEFT = 1 shl 1
        private const val SWIPE_DIR_UP = 1 shl 2
        private const val SWIPE_DIR_DOWN = 1 shl 3

        // Universal CSS string style prop IDs (kept on Companion for callers)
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

        @Volatile
        private var sharedInstance: NsAndroidRuntime? = null

        // Positive app-namespace tag key (top byte 0x7F >= 0x02) for per-View a11y metadata
        private const val TAG_KEY_A11Y_META = 0x7F0A117E

        private class NsViewA11yTag(
            var roleClassName: String?,
            var isHeading: Boolean,
            var testID: String?,
        )

        private fun mapA11yRoleStringToClassName(role: String): String? =
            when (role.lowercase(Locale.US)) {
                "button", "link", "tab", "keyboardkey" -> "android.widget.Button"
                "image" -> "android.widget.ImageView"
                "imagebutton" -> "android.widget.ImageButton"
                "checkbox" -> "android.widget.CheckBox"
                "switch" -> "android.widget.Switch"
                "radiobutton" -> "android.widget.RadioButton"
                "progressbar" -> "android.widget.ProgressBar"
                "search" -> "android.widget.EditText"
                "text", "statictext", "header", "heading", "summary" -> "android.widget.TextView"
                "adjustable" -> "android.widget.SeekBar"
                "spinbutton" -> "android.widget.Spinner"
                else -> null
            }

        private fun isA11yHeadingRole(role: String): Boolean {
            val lower = role.lowercase(Locale.US)
            return lower == "header" || lower == "heading"
        }

        private fun applyTagA11yToInfo(host: View, info: AccessibilityNodeInfo) {
            val tag = host.getTag(TAG_KEY_A11Y_META) as? NsViewA11yTag ?: return
            tag.roleClassName?.let { info.className = it }
            if (tag.isHeading && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                info.isHeading = true
            }
            tag.testID?.let { info.viewIdResourceName = it }
        }

        private val staticTagA11yDelegate = object : View.AccessibilityDelegate() {
            override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfo) {
                super.onInitializeAccessibilityNodeInfo(host, info)
                applyTagA11yToInfo(host, info)
            }
        }

        /**
         * Single-call accessibility role & testID binder reusing `NsAndroidRuntime`'s stateless
         * shared `AccessibilityDelegate` + View tag metadata (zero dynamic subclass generation).
         */
        @JvmStatic
        fun applyAccessibilityRole(view: View, role: String?, testID: String?) {
            val roleStr = role?.trim()?.takeIf { it.isNotEmpty() }
            val tidStr = testID?.trim()?.takeIf { it.isNotEmpty() }
            val roleClass = roleStr?.let { mapA11yRoleStringToClassName(it) }
            val heading = roleStr?.let { isA11yHeadingRole(it) } ?: false

            if (roleClass == null && !heading && tidStr == null) {
                val hadTag = view.getTag(TAG_KEY_A11Y_META) != null
                if (hadTag) {
                    view.setTag(TAG_KEY_A11Y_META, null)
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                        view.isAccessibilityHeading = false
                    }
                    if (view.accessibilityDelegate === staticTagA11yDelegate) {
                        view.accessibilityDelegate = null
                    }
                }
                return
            }

            val existing = view.getTag(TAG_KEY_A11Y_META) as? NsViewA11yTag
            if (existing != null) {
                existing.roleClassName = roleClass
                existing.isHeading = heading
                existing.testID = tidStr
            } else {
                view.setTag(TAG_KEY_A11Y_META, NsViewA11yTag(roleClass, heading, tidStr))
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                view.isAccessibilityHeading = heading
            }
            val delegate = sharedInstance?.sharedA11yDelegate ?: staticTagA11yDelegate
            if (view.accessibilityDelegate !== delegate) {
                view.accessibilityDelegate = delegate
            }
        }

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

        /** Converts packed 0xRRGGBBAA into CSS hex string. */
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

    private val mainHandler = Handler(Looper.getMainLooper())

    // O(1) 256-slot backend & segregated capability dispatch tables (zero per-op `is` casts!)
    private val backends = arrayOfNulls<NsNodeBackend>(NsBackendIds.MAX_BACKENDS)
    private val hostBackends = arrayOfNulls<NsHostOpBackend>(NsBackendIds.MAX_BACKENDS)
    private val widgetBackends = arrayOfNulls<NsWidgetOpBackend>(NsBackendIds.MAX_BACKENDS)
    private val layoutBackends = arrayOfNulls<NsLayoutOpBackend>(NsBackendIds.MAX_BACKENDS)
    private val directRectBackends = arrayOfNulls<NsDirectRectBackend>(NsBackendIds.MAX_BACKENDS)
    private val rootBackends = arrayOfNulls<NsRootLayoutBackend>(NsBackendIds.MAX_BACKENDS)
    @Volatile
    private var batchDrainBackend: NsBatchDrainBackend? = null
    @Volatile
    private var activeBackends: Array<NsNodeBackend> = emptyArray()
    @Volatile
    private var defaultBackendId: Int = 0
    @Volatile
    private var explicitDefaultBackendId: Int = 0

    // Primitive nodeId -> backendId lookup table (zero boxing!)
    private val nodeBackend = IntIntTable(1024)

    private val clickableNodes = ConcurrentHashMap.newKeySet<Int>()
    private val a11yMeta = ConcurrentHashMap<Int, NsA11yMeta>()
    private val a11yDelegatedNodes = ConcurrentHashMap.newKeySet<Int>()
    private val subtreeRootNodes = ConcurrentHashMap.newKeySet<Int>()
    private val gestureStates = ConcurrentHashMap<Int, NodeGestureState>()

    private class NodeGestureState(val nodeId: Int) {
        var enabledMask: Int = 0
        var swipeDirectionMask: Int = SWIPE_DIR_RIGHT or SWIPE_DIR_LEFT or SWIPE_DIR_UP or SWIPE_DIR_DOWN
        var touchListener: View.OnTouchListener? = null
        var attachedViewRef: WeakReference<View>? = null
    }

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
    private var a11yAnyServiceEnabled: Boolean = false

    @Volatile
    private var a11yListenerInstalled: Boolean = false

    private val a11yTouchExplorationListener =
        AccessibilityManager.TouchExplorationStateChangeListener { enabled ->
            setAccessibilityServiceEnabledInternal(enabled)
        }

    private val a11yStateChangeListener =
        AccessibilityManager.AccessibilityStateChangeListener { enabled ->
            setAnyAccessibilityServiceEnabledInternal(enabled)
        }

    /**
     * Single stateless native AccessibilityDelegate shared across all views that
     * actually need accessibility metadata. Reads [a11yMeta] directly in Kotlin with
     * ZERO JS/V8 callbacks during TalkBack tree traversal.
     */
    private val sharedA11yDelegate = object : View.AccessibilityDelegate() {
        override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfo) {
            super.onInitializeAccessibilityNodeInfo(host, info)
            val meta = a11yMeta[host.id]
            if (meta != null) {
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
            applyTagA11yToInfo(host, info)
        }
    }

    @Volatile
    private var inFlushBatch: Boolean = false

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
    private var cachedAnimatorDurationScale: Float = readSystemAnimatorDurationScale()

    private val animationEngine = NsAnimationEngine(
        host = object : NsAnimationHost {
            override fun getNativeView(nodeId: Int): View? = this@NsAndroidRuntime.getNativeView(nodeId)
            override fun getDisplayDensity(): Float = this@NsAndroidRuntime.getDensity()
            override fun emitAnimationEvent(nodeId: Int, eventName: String, animId: String) {
                uiEventListener?.onNodeValueEvent(nodeId, eventName, animId)
            }
            override fun getAnimatorDurationScale(): Float = cachedAnimatorDurationScale
        },
    )

    @Volatile
    private var backPressListener: Runnable? = null

    @Volatile
    private var activityBackCallback: OnBackPressedCallback? = null

    @Volatile
    private var viewportListener: NsViewportListener? = null

    @Volatile
    private var viewportWidthDp: Float = 0f

    @Volatile
    private var viewportHeightDp: Float = 0f

    @Volatile
    private var cachedDensity: Float = 0f

    @Volatile
    private var customLayoutDelegate: NsLayoutDelegate? = null

    private val wireRegistry = NsWireRegistry(
        hostProvider = { this },
        onChanged = { invalidateWireRegistryJson() },
    )
    private val dynamicBackend = NsDynamicWidgetBackend(wireRegistry)

    @Volatile
    private var cachedWireRegistryJson: String? = null

    init {
        registerAnimatorScaleObserver()
        discoverCompiledBackends()
        registerBackend(dynamicBackend)
        discoverCompiledWidgetPlugins()
    }

    private fun readSystemAnimatorDurationScale(): Float {
        return try {
            val raw = Settings.Global.getFloat(
                appContext.contentResolver,
                Settings.Global.ANIMATOR_DURATION_SCALE,
                1f,
            )
            if (raw.isFinite() && raw >= 0f) raw else 1f
        } catch (_: Throwable) {
            1f
        }
    }

    private fun registerAnimatorScaleObserver() {
        try {
            val uri = Settings.Global.getUriFor(Settings.Global.ANIMATOR_DURATION_SCALE) ?: return
            appContext.contentResolver.registerContentObserver(
                uri,
                false,
                object : ContentObserver(mainHandler) {
                    override fun onChange(selfChange: Boolean) {
                        val next = readSystemAnimatorDurationScale()
                        cachedAnimatorDurationScale = next
                        animationEngine.onAnimatorDurationScaleChanged(next)
                    }
                },
            )
        } catch (_: Throwable) {
            // Ignore on environments without a Settings ContentProvider.
        }
    }

    /* ============================================================================
     * Backend Registry (ServiceLoader + programmatic registerBackend)
     * ============================================================================ */

    private fun discoverCompiledBackends() {
        try {
            val loader = ServiceLoader.load(
                NsLayoutBackend::class.java,
                NsAndroidRuntime::class.java.classLoader,
            )
            val iter = loader.iterator()
            while (iter.hasNext()) {
                try {
                    val backend = iter.next()
                    registerBackend(backend)
                } catch (err: Throwable) {
                    Log.w(VERIFY_TAG, "[BACKEND_SPI] Failed instantiating service backend: ${err.message}")
                }
            }
        } catch (err: Throwable) {
            Log.w(VERIFY_TAG, "[BACKEND_SPI] ServiceLoader scan failed: ${err.message}")
        }
    }

    /**
     * Registers a layout/view backend into its `backendId` slot (`1..255`).
     * Supports coexisting backends (e.g. Legacy + Mason + Yoga + custom plugins) in one runtime.
     */
    @Synchronized
    fun registerBackend(backend: NsNodeBackend) {
        val bid = backend.backendId
        require(bid in 1 until NsBackendIds.MAX_BACKENDS) {
            "Backend ID must be in 1..${NsBackendIds.MAX_BACKENDS - 1}, got $bid (${backend.backendName})"
        }
        backend.initialize(this)
        backends[bid] = backend
        hostBackends[bid] = backend as? NsHostOpBackend
        widgetBackends[bid] = backend as? NsWidgetOpBackend
        layoutBackends[bid] = backend as? NsLayoutOpBackend
        directRectBackends[bid] = backend as? NsDirectRectBackend
        rootBackends[bid] = backend as? NsRootLayoutBackend
        if (backend is NsBatchDrainBackend) {
            batchDrainBackend = backend
        }

        val list = ArrayList<NsNodeBackend>(4)
        var bestId = 0
        var bestPriority = Int.MIN_VALUE
        for (i in 1 until NsBackendIds.MAX_BACKENDS) {
            val b = backends[i] ?: continue
            list.add(b)
            if (b.defaultPriority > bestPriority) {
                bestPriority = b.defaultPriority
                bestId = i
            }
        }
        activeBackends = list.toTypedArray()
        val pinned = explicitDefaultBackendId
        defaultBackendId = if (pinned != 0 && backends[pinned] != null) pinned else bestId

        hostActivityRef?.get()?.let { act ->
            backend.onActivityAttached(act)
        }
        val vw = viewportWidthDp
        val vh = viewportHeightDp
        if (vw > 0f && vh > 0f) {
            backend.onViewportChanged(vw, vh, getDensity())
        }
        invalidateWireRegistryJson()
        Log.i(
            VERIFY_TAG,
            "[BACKEND] Registered id=$bid name=${backend.backendName} priority=${backend.defaultPriority} default=$defaultBackendId",
        )
    }

    /* ============================================================================
     * Dynamic Wire Registry & Widget Plugin SPI (ServiceLoader + programmatic)
     * ============================================================================ */

    private fun discoverCompiledWidgetPlugins() {
        try {
            val loader = ServiceLoader.load(
                NsWidgetPlugin::class.java,
                NsAndroidRuntime::class.java.classLoader,
            )
            val iter = loader.iterator()
            while (iter.hasNext()) {
                try {
                    val plugin = iter.next()
                    registerWidgetPlugin(plugin)
                } catch (err: Throwable) {
                    Log.w(VERIFY_TAG, "[WIDGET_SPI] Failed instantiating service widget plugin: ${err.message}")
                }
            }
        } catch (err: Throwable) {
            Log.w(VERIFY_TAG, "[WIDGET_SPI] ServiceLoader scan failed: ${err.message}")
        }
    }

    /** Returns the runtime's dynamic wire registry for programmatic widget registration. */
    fun getWireRegistry(): NsWireRegistry = wireRegistry

    /** Registers a zero-opcode [NsWidgetPlugin] and invalidates the cached boot handshake JSON. */
    @Synchronized
    fun registerWidgetPlugin(plugin: NsWidgetPlugin) {
        plugin.register(wireRegistry)
        invalidateWireRegistryJson()
        Log.i(
            VERIFY_TAG,
            "[WIDGET_PLUGIN] Registered name=${plugin.pluginName} totalWidgets=${wireRegistry.getWidgetCount()}",
        )
    }

    private fun invalidateWireRegistryJson() {
        cachedWireRegistryJson = null
    }

    /**
     * 1-call boot handshake JSON consumed by `@ns-experiment/kernel`'s `syncWireRegistry()`.
     * Cached after first serialization and automatically invalidated when a backend or plugin
     * is registered later.
     */
    fun getWireRegistryJson(): String {
        cachedWireRegistryJson?.let { return it }
        synchronized(this) {
            cachedWireRegistryJson?.let { return it }
            val root = JSONObject()
            root.put("version", 1)

            val backendsObj = JSONObject()
            for (i in 1 until NsBackendIds.MAX_BACKENDS) {
                val b = backends[i] ?: continue
                backendsObj.put(b.backendName, b.backendId)
            }
            root.put("backends", backendsObj)
            root.put("widgets", wireRegistry.toWidgetsJsonObject())

            val json = root.toString()
            cachedWireRegistryJson = json
            return json
        }
    }

    /**
     * Overrides the default backend selected when `CREATE_NODE` passes `BACKEND_DEFAULT (0)`.
     * Pass `BACKEND_DEFAULT (0)` to clear any explicit override and revert to highest-priority
     * registered backend selection. Returns `true` when applied, `false` if [backendId] is not
     * registered.
     */
    @Synchronized
    fun setDefaultBackend(backendId: Int): Boolean {
        if (backendId == NsBackendIds.BACKEND_DEFAULT) {
            explicitDefaultBackendId = 0
            var bestId = 0
            var bestPriority = Int.MIN_VALUE
            for (i in 1 until NsBackendIds.MAX_BACKENDS) {
                val b = backends[i] ?: continue
                if (b.defaultPriority > bestPriority) {
                    bestPriority = b.defaultPriority
                    bestId = i
                }
            }
            defaultBackendId = bestId
            Log.i(VERIFY_TAG, "[BACKEND] Default backend reset to auto (active=$defaultBackendId)")
            return true
        }
        if (backendId !in 1 until NsBackendIds.MAX_BACKENDS || backends[backendId] == null) {
            Log.w(VERIFY_TAG, "[BACKEND] Cannot set default backend to unregistered id=$backendId")
            return false
        }
        explicitDefaultBackendId = backendId
        defaultBackendId = backendId
        Log.i(
            VERIFY_TAG,
            "[BACKEND] Default backend set to id=$backendId name=${backends[backendId]?.backendName}",
        )
        return true
    }

    /** Returns the active default backend ID used when `CREATE_NODE` passes `BACKEND_DEFAULT (0)`. */
    fun getDefaultBackendId(): Int = defaultBackendId

    /** Returns true when a backend is registered for [backendId]. */
    fun hasBackend(backendId: Int): Boolean {
        if (backendId !in 1 until NsBackendIds.MAX_BACKENDS) return false
        return backends[backendId] != null
    }

    /** Returns the sorted names of all currently registered backends. */
    fun getRegisteredBackendNames(): Array<String> {
        val list = activeBackends
        return Array(list.size) { idx -> list[idx].backendName }
    }

    /** Returns the backend ID currently owning [nodeId], or `0` if unknown. */
    fun getNodeBackendId(nodeId: Int): Int = nodeBackend[nodeId]

    /**
     * Returns the underlying Android [View] for [nodeId] across any registered backend.
     * Used by JS for lazy `nativeView` / `android` proxy materialization and by AndroidX
     * `Fragment` navigation (`NsPageFragment`).
     */
    fun getNativeView(nodeId: Int): View? {
        val bid = nodeBackend[nodeId]
        if (bid == 0) return null
        return backends[bid]?.getNativeView(nodeId)
    }

    /** Returns the currently attached host [Activity], or `null` before Activity attachment. */
    fun getActivity(): Activity? = hostActivityRef?.get()

    /** Returns the currently attached host [FragmentActivity] (`AppCompatActivity`), or `null`. */
    fun getFragmentActivity(): FragmentActivity? = hostActivityRef?.get() as? FragmentActivity

    /**
     * Returns `true` when the `"ns/FragmentHost"` widget plugin is registered in this runtime,
     * enabling real AndroidX `Fragment` + `FragmentTransaction` navigation (safe to query even
     * during `Application.onCreate()` before Activity attachment).
     */
    fun hasFragmentHostSupport(): Boolean = wireRegistry.getWidgetTypeId("ns/FragmentHost") > 0

    /** Returns `supportFragmentManager.backStackEntryCount` on the attached [FragmentActivity], or `0`. */
    fun getFragmentBackStackCount(): Int {
        val fa = hostActivityRef?.get() as? FragmentActivity ?: return 0
        return try {
            fa.supportFragmentManager.backStackEntryCount
        } catch (_: Throwable) {
            0
        }
    }

    /**
     * Safely detaches the native Android [View] for [nodeId] from its current [ViewGroup] parent
     * without destroying the kernel node, so an `androidx.fragment.app.Fragment` (`NsPageFragment`)
     * can host or re-host it cleanly inside `onCreateView()`.
     */
    fun detachNativeViewFromParent(nodeId: Int): View? {
        if (nodeId == 0) return null
        var detached: View? = null
        runOnUiThreadSync {
            val view = getNativeView(nodeId) ?: return@runOnUiThreadSync
            val parent = view.parent
            if (parent is ViewGroup) {
                parent.removeView(view)
                // MasonView.removeView() detaches the Rust Mason Node synchronously but queues
                // Android ViewGroup removal asynchronously on the first call. Calling removeView()
                // a second time once node.parent is cleared falls straight through to
                // ViewGroup.removeView() synchronously; removeViewInLayout() is the final guard.
                val stillParent = view.parent
                if (stillParent is ViewGroup) {
                    stillParent.removeView(view)
                }
                val finalParent = view.parent
                if (finalParent is ViewGroup) {
                    finalParent.removeViewInLayout(view)
                }
            }
            detached = view
        }
        return detached
    }

    /**
     * Registers [nodeId] as an externally-hosted subtree root (e.g. a page mounted inside an
     * AndroidX `Fragment`) so subsequent `executeBatch` frames propagate layout invalidation
     * into the Fragment subtree.
     */
    fun registerSubtreeRoot(nodeId: Int) {
        if (nodeId != 0) subtreeRootNodes.add(nodeId)
    }

    /** Unregisters an externally-hosted subtree root previously added by [registerSubtreeRoot] or [layoutSubtreeRoot]. */
    fun unregisterSubtreeRoot(nodeId: Int) {
        if (nodeId != 0) subtreeRootNodes.remove(nodeId)
    }

    /**
     * Computes and applies layout for a Fragment-hosted page root [nodeId] at `(widthDp, heightDp)`
     * so MasonKit and Standard children inside the Fragment measure and render full-size.
     * Automatically tracks [nodeId] as an active subtree root until destroyed or unregistered.
     */
    fun layoutSubtreeRoot(nodeId: Int, widthDp: Float, heightDp: Float) {
        if (nodeId == 0) return
        subtreeRootNodes.add(nodeId)
        val wDp = if (widthDp.isFinite() && widthDp > 0f) widthDp else getViewportWidthDp()
        val hDp = if (heightDp.isFinite() && heightDp > 0f) heightDp else getViewportHeightDp()
        if (!wDp.isFinite() || !hDp.isFinite() || wDp <= 0f || hDp <= 0f) return
        runOnUiThreadSync {
            val delegate = customLayoutDelegate
            val bid = nodeBackend[nodeId]
            val view = getNativeView(nodeId)
            if (delegate != null) {
                delegate.computeLayout(nodeId, wDp, hDp)
            } else if (bid != 0) {
                rootBackends[bid]?.markLayoutDirty()
                val layoutBackend = layoutBackends[bid]
                if (layoutBackend != null) {
                    layoutBackend.computeLayout(nodeId, wDp, hDp)
                } else if (view != null) {
                    val d = getDensity()
                    val wPx = (wDp * d).roundToInt().coerceAtLeast(0)
                    val hPx = (hDp * d).roundToInt().coerceAtLeast(0)
                    view.measure(
                        View.MeasureSpec.makeMeasureSpec(wPx, View.MeasureSpec.EXACTLY),
                        View.MeasureSpec.makeMeasureSpec(hPx, View.MeasureSpec.EXACTLY),
                    )
                    view.layout(
                        view.left,
                        view.top,
                        view.left + view.measuredWidth,
                        view.top + view.measuredHeight,
                    )
                }
            }
            view?.invalidate()
        }
    }

    private fun resolveBackendIdForCreate(flags: Int): Int {
        val requested = flags and 0xFF
        if (requested != NsBackendIds.BACKEND_DEFAULT) {
            return if (requested in 1 until NsBackendIds.MAX_BACKENDS && backends[requested] != null) {
                requested
            } else {
                0
            }
        }
        return defaultBackendId
    }

    /* ============================================================================
     * NsBackendHost implementation (injected into every backend)
     * ============================================================================ */

    override fun getContext(): Context = rootContainer?.context ?: appContext

    override fun getHostActivity(): Activity? = hostActivityRef?.get()

    override fun takeHostedView(handle: Int): View? = unregisterHostedView(handle)

    override fun emitNodeEvent(nodeId: Int, eventName: String) {
        if (inFlushBatch) {
            mainHandler.post { uiEventListener?.onNodeEvent(nodeId, eventName) }
        } else {
            uiEventListener?.onNodeEvent(nodeId, eventName)
        }
    }

    override fun emitNodeValueEvent(nodeId: Int, eventName: String, value: String) {
        if (inFlushBatch) {
            mainHandler.post { uiEventListener?.onNodeValueEvent(nodeId, eventName, value) }
        } else {
            uiEventListener?.onNodeValueEvent(nodeId, eventName, value)
        }
    }

    override fun getSharedAccessibilityDelegate(): View.AccessibilityDelegate = sharedA11yDelegate

    override fun isNodeClickable(nodeId: Int): Boolean =
        clickableNodes.isNotEmpty() && clickableNodes.contains(nodeId)

    override fun attachA11yDelegateIfNeeded(nodeId: Int, view: View) {
        if (a11yServiceEnabled || (a11yAnyServiceEnabled && a11yDelegatedNodes.contains(nodeId))) {
            attachSharedA11yDelegate(nodeId, view)
        }
    }

    override fun onNodeViewReplaced(nodeId: Int, newView: View) {
        if (a11yServiceEnabled || (a11yAnyServiceEnabled && a11yDelegatedNodes.contains(nodeId))) {
            attachSharedA11yDelegate(nodeId, newView)
        }
        if (rootNodeId == nodeId) {
            attachRootNodeToContainer(nodeId)
        }
    }

    override fun onRootViewReady(nodeId: Int) {
        if (rootNodeId == nodeId) {
            attachRootNodeToContainer(nodeId)
        }
    }

    override fun isSubtreeRoot(nodeId: Int): Boolean = subtreeRootNodes.contains(nodeId)

    /* ============================================================================
     * Native library & N-API bridge bootstrap (100% backend-agnostic)
     * ============================================================================ */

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
        if (!loadNativeLibrary()) return false
        return try {
            val ok = nativeInstallNapiBindings()
            napiInstalled = ok
            Log.i(
                VERIFY_TAG,
                "[NAPI_BRIDGE] nativeInstallNapiBindings() -> $ok (backends=${getRegisteredBackendNames().joinToString(",")})",
            )
            ok
        } catch (err: Throwable) {
            Log.e(VERIFY_TAG, "[NAPI_BRIDGE] Failed installing N-API bindings: ${err.message}", err)
            false
        }
    }

    private external fun nativeInstallNapiBindings(): Boolean

    /** Optional override for custom Kotlin layout delegates (null uses registered backends). */
    fun setLayoutDelegate(delegate: NsLayoutDelegate?) {
        customLayoutDelegate = delegate
    }

    /** Alias for [attachRootContainer] preserving compatibility with callers expecting `attachActivity`. */
    fun attachActivity(activity: Activity): FrameLayout = attachRootContainer(activity)

    /** Binds a newly created full-screen `FrameLayout` as the Activity content view. */
    fun attachRootContainer(activity: Activity): FrameLayout {
        hostActivityRef = WeakReference(activity)
        refreshCachedDensity(activity)
        ensureA11yServiceObserver(activity)
        for (backend in activeBackends) {
            backend.onActivityAttached(activity)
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
        refreshCachedDensity(container.context)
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
     * Attaches a pure-Android standard root `View` (e.g. `NsStackLayout`, `NsGridLayout`, `NsContentView`)
     * directly to the Activity's root container.
     */
    fun setStandardRootView(view: View?) = setLegacyRootView(view)

    /**
     * Backward-compatible alias for [setStandardRootView].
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
        val bid = nodeBackend[nodeId]
        if (bid != 0) {
            rootBackends[bid]?.markLayoutDirty()
            rootBackends[bid]?.onRootNodeAttached(nodeId)
        }
        attachRootNodeToContainer(nodeId)
    }

    private fun attachRootNodeToContainer(nodeId: Int) {
        val container = rootContainer ?: return
        val view = getNativeView(nodeId) ?: return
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
        opsBuf.order(ByteOrder.nativeOrder())
        val slabView = slabBuf.duplicate()

        runOnUiThreadSync {
            inFlushBatch = true
            val prof = Log.isLoggable(PHASE_TAG, Log.DEBUG)
            if (prof) {
                phaseNs.fill(0L)
                phaseCount.fill(0)
            }
            val batchStart = if (prof) System.nanoTime() else 0L

            val active = activeBackends
            for (k in active.indices) {
                active[k].onBatchBegin()
            }
            animationEngine.beginBatch()

            val delegate = customLayoutDelegate
            val drainBackend = if (delegate == null) batchDrainBackend else null
            val drainedBid = if (drainBackend != null && drainBackend.drainAndroidBatch(
                    opsBuf,
                    opCount,
                    slabBuf,
                    slabLen,
                    resolveBackendIdForCreate(0),
                )
            ) {
                drainBackend.backendId
            } else {
                0
            }
            var cachedId = 0
            var cachedBid = 0

            fun lookupBid(id: Int): Int {
                if (id == cachedId && cachedBid != 0) return cachedBid
                val bid = nodeBackend[id]
                cachedId = id
                cachedBid = bid
                return bid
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
                        if (nodeId != 0 && !nodeBackend.containsKey(nodeId)) {
                            val bid = resolveBackendIdForCreate(a2)
                            val backend = if (bid != 0) backends[bid] else null
                            if (backend != null) {
                                val view = backend.createView(nodeId, a1 and 0xFF, a2, inBatch = true)
                                if (view != null) {
                                    nodeBackend[nodeId] = bid
                                    cachedId = nodeId
                                    cachedBid = bid
                                    if (a11yServiceEnabled) {
                                        attachSharedA11yDelegate(nodeId, view)
                                    }
                                    if (clickableNodes.isNotEmpty() && clickableNodes.contains(nodeId)) {
                                        backend.onNodeClickableChanged(nodeId, true)
                                    }
                                    if (gestureStates.isNotEmpty() && gestureStates.containsKey(nodeId)) {
                                        attachGestureListenerToView(nodeId, view)
                                    }
                                    if (rootNodeId == nodeId) {
                                        attachRootNodeToContainer(nodeId)
                                    }
                                }
                            }
                        }
                    }

                    BATCH_DESTROY_VIEW -> {
                        val nodeId = a0
                        if (cachedId == nodeId) {
                            cachedId = 0
                            cachedBid = 0
                        }
                        animationEngine.onNodeDestroyed(nodeId)
                        if (clickableNodes.isNotEmpty()) clickableNodes.remove(nodeId)
                        if (a11yMeta.isNotEmpty()) a11yMeta.remove(nodeId)
                        if (a11yDelegatedNodes.isNotEmpty()) a11yDelegatedNodes.remove(nodeId)
                        if (subtreeRootNodes.isNotEmpty()) subtreeRootNodes.remove(nodeId)
                        if (gestureStates.isNotEmpty()) gestureStates.remove(nodeId)
                        val bid = nodeBackend.remove(nodeId)
                        if (bid != 0) {
                            backends[bid]?.destroyView(nodeId)
                        }
                        if (rootNodeId == nodeId) {
                            rootNodeId = 0
                        }
                    }

                    BATCH_ATTACH_CHILD -> {
                        val parentBid = lookupBid(a0)
                        val childBid = if (parentBid != 0) nodeBackend[a1] else 0
                        if (parentBid != 0 && childBid != 0) {
                            if (parentBid == childBid) {
                                backends[parentBid]?.attachChild(a0, a1, a2)
                            } else {
                                val childView = backends[childBid]?.getNativeView(a1)
                                if (childView != null) {
                                    backends[parentBid]?.attachExternalChild(a0, childView, a2)
                                    backends[childBid]?.onNodeAttachedToExternalParent(a1)
                                    if (rootBackends[childBid] != null) {
                                        subtreeRootNodes.add(a1)
                                    }
                                }
                            }
                        }
                    }

                    BATCH_DETACH_CHILD -> {
                        val parentBid = lookupBid(a0)
                        val childBid = if (parentBid != 0) nodeBackend[a1] else 0
                        if (parentBid != 0 && childBid != 0) {
                            if (parentBid == childBid) {
                                backends[parentBid]?.detachChild(a0, a1)
                            } else {
                                subtreeRootNodes.remove(a1)
                                val childView = backends[childBid]?.getNativeView(a1)
                                if (childView != null) {
                                    backends[parentBid]?.detachExternalChild(a0, childView)
                                }
                            }
                        }
                    }

                    BATCH_HOST_OP -> {
                        val opcode = a0 and 0xFF
                        val nodeId = a2
                        val bid = lookupBid(nodeId)
                        when (opcode) {
                            OP_HOST_SET_A11Y_I32 -> {
                                if (bid != 0) {
                                    applyA11yI32Internal(nodeId, bid, a1, a3)
                                }
                            }
                            OP_HOST_SET_TRANSFORM -> {
                                val view = getNativeView(nodeId)
                                if (view != null) {
                                    animationEngine.applyTransform(view, a1, Float.fromBits(a3), a4)
                                }
                            }
                            OP_HOST_ANIM_CONTROL -> {
                                animationEngine.control(nodeId, a1, a3, a4)
                            }
                            else -> if (bid != 0) {
                                hostBackends[bid]?.dispatchHostOp(opcode, a1, nodeId, a3, a4, inBatch = true)
                                if (opcode == OP_HOST_ADOPT_VIEW) {
                                    cachedId = 0
                                    cachedBid = 0
                                }
                            } else if (opcode == OP_HOST_ADOPT_VIEW && a3 != 0) {
                                unregisterHostedView(a3)
                            }
                        }
                    }

                    BATCH_HOST_OP_SLAB -> {
                        val opcode = a0 and 0xFF
                        val nodeId = a2
                        val bid = lookupBid(nodeId)
                        if (opcode == OP_HOST_ANIM_SUBMIT) {
                            if (bid != 0) {
                                animationEngine.submitBinary(nodeId, slabView, a3, a4)
                            }
                        } else if (bid != 0) {
                            val str = decodeSlabSlice(slabView, a3, a4)
                            if (opcode == OP_HOST_SET_A11Y_STR) {
                                applyA11yStrInternal(nodeId, bid, a1, str)
                            } else {
                                hostBackends[bid]?.dispatchHostOpStr(opcode, a1, nodeId, str)
                            }
                        }
                    }

                    BATCH_WIDGET_PROP -> {
                        val op = a0 and 0xFF
                        if (op == OP_WIDGET_GESTURES) {
                            handleGestureWidgetProp(a1, a2, a3, a4)
                        } else {
                            val bid = lookupBid(a1)
                            if (bid != 0) {
                                widgetBackends[bid]?.dispatchWidgetProp(
                                    op,
                                    a1,
                                    a2,
                                    a3,
                                    a4,
                                    inBatch = true,
                                )
                            }
                        }
                    }

                    BATCH_WIDGET_STR -> {
                        val bid = lookupBid(a1)
                        if (bid != 0) {
                            val str = decodeSlabSlice(slabView, a3, a4)
                            widgetBackends[bid]?.dispatchWidgetStr(
                                a0 and 0xFF,
                                a1,
                                a2,
                                str,
                                inBatch = true,
                            )
                        }
                    }

                    BATCH_LAYOUT_F32 -> {
                        if (delegate != null) {
                            delegate.setStyleF32(a0, a1, Float.fromBits(a2), a3)
                        } else {
                            val bid = lookupBid(a0)
                            if (bid != 0 && bid != drainedBid) {
                                layoutBackends[bid]?.setStyleF32(a0, a1, Float.fromBits(a2), a3, inBatch = true)
                            }
                        }
                    }

                    BATCH_LAYOUT_I32 -> {
                        if (delegate != null) {
                            delegate.setStyleI32(a0, a1, a2)
                        } else {
                            val bid = lookupBid(a0)
                            if (bid != 0 && (bid != drainedBid || a1 == 1)) {
                                layoutBackends[bid]?.setStyleI32(a0, a1, a2, inBatch = true)
                            }
                        }
                    }

                    BATCH_LAYOUT_EDGES_F32 -> {
                        if (delegate != null) {
                            delegate.setStyleEdgesF32(a0, a1, Float.fromBits(a2), a3)
                        } else {
                            val bid = lookupBid(a0)
                            if (bid != 0 && (bid != drainedBid || a1 == 31)) {
                                layoutBackends[bid]?.setStyleEdgesF32(a0, a1, Float.fromBits(a2), a3, inBatch = true)
                            }
                        }
                    }

                    BATCH_LAYOUT_RESET -> {
                        if (delegate != null) {
                            delegate.resetStyle(a0)
                        } else {
                            val bid = lookupBid(a0)
                            if (bid != 0) {
                                layoutBackends[bid]?.resetStyle(a0, inBatch = true)
                            }
                        }
                    }

                    BATCH_LAYOUT_COMPUTE -> {
                        val availW = Float.fromBits(a1)
                        val availH = Float.fromBits(a2)
                        if (delegate != null) {
                            delegate.computeLayout(a0, availW, availH)
                        } else {
                            val bid = lookupBid(a0)
                            if (bid != 0) {
                                layoutBackends[bid]?.computeLayout(a0, availW, availH)
                            }
                        }
                    }

                    BATCH_LAYOUT_STR -> {
                        if (delegate != null) {
                            val str = decodeSlabSlice(slabView, a2, a3)
                            delegate.setStyleStr(a0, a1, str)
                        } else {
                            val bid = lookupBid(a0)
                            if (bid != 0 && (bid != drainedBid || a1 >= 100 || a1 == 74 || a1 == 75)) {
                                val str = decodeSlabSlice(slabView, a2, a3)
                                layoutBackends[bid]?.setStyleStr(a0, a1, str, inBatch = true)
                            }
                        }
                    }

                    BATCH_APPLY_CSS_BLOCK -> {
                        if (delegate != null) {
                            val css = decodeSlabSlice(slabView, a1, a2)
                            delegate.applyCssBlock(a0, css)
                        } else {
                            val bid = lookupBid(a0)
                            if (bid != 0 && bid != drainedBid) {
                                val css = decodeSlabSlice(slabView, a1, a2)
                                layoutBackends[bid]?.applyCssBlockOp(a0, css, inBatch = true)
                            }
                        }
                    }

                    BATCH_SET_ROOT -> {
                        legacyRootView = null
                        rootNodeId = a0
                        val bid = lookupBid(a0)
                        if (bid != 0) {
                            rootBackends[bid]?.markLayoutDirty()
                            rootBackends[bid]?.onRootNodeAttached(a0)
                        }
                        attachRootNodeToContainer(a0)
                    }

                    BATCH_CREATE_DYNAMIC -> {
                        val nodeId = a0
                        if (nodeId != 0 && !nodeBackend.containsKey(nodeId)) {
                            val widgetTypeId = a1 and 0xFFFF
                            val targetBid = if (a2 == NsBackendIds.BACKEND_DEFAULT) {
                                BACKEND_DYNAMIC
                            } else {
                                a2
                            }
                            if (targetBid in 1 until NsBackendIds.MAX_BACKENDS) {
                                val view = if (targetBid == BACKEND_DYNAMIC) {
                                    dynamicBackend.createDynamicView(nodeId, widgetTypeId, a3, inBatch = true)
                                } else {
                                    val packedFlags = (widgetTypeId shl 16) or (a3 and 0xFFFF)
                                    backends[targetBid]?.createView(nodeId, OP_WIDGET_DYNAMIC, packedFlags, inBatch = true)
                                }
                                if (view != null) {
                                    nodeBackend[nodeId] = targetBid
                                    cachedId = nodeId
                                    cachedBid = targetBid
                                    if (a11yServiceEnabled) {
                                        attachSharedA11yDelegate(nodeId, view)
                                    }
                                    if (clickableNodes.contains(nodeId)) {
                                        backends[targetBid]?.onNodeClickableChanged(nodeId, true)
                                    }
                                    if (gestureStates.containsKey(nodeId)) {
                                        attachGestureListenerToView(nodeId, view)
                                    }
                                    if (rootNodeId == nodeId) {
                                        attachRootNodeToContainer(nodeId)
                                    }
                                }
                            }
                        }
                    }
                }

                if (prof && tag in 0..15) {
                    phaseNs[tag] += System.nanoTime() - opStart
                    phaseCount[tag]++
                }
            }

            val tTailFlush = if (prof) System.nanoTime() else 0L
            for (k in active.indices) {
                active[k].onBatchEnd(isUiRoot, rootNodeId)
            }
            animationEngine.endBatch()
            if (prof) {
                val end = System.nanoTime()
                phaseNs[18] += end - tTailFlush
                if (opCount >= 100) logPhases(opCount, end - batchStart)
            }
            inFlushBatch = false
            if (isUiRoot && rootNodeId != 0) {
                val rootBid = nodeBackend[rootNodeId]
                val rootLayout = if (rootBid != 0) rootBackends[rootBid] else null
                if (rootLayout != null && rootLayout.isLayoutDirty()) {
                    val rootView = backends[rootBid]?.getNativeView(rootNodeId)
                    if (rootView != null) {
                        rootView.requestLayout()
                        rootView.invalidate()
                    }
                }
            }
            if (isUiRoot && subtreeRootNodes.isNotEmpty()) {
                for (subId in subtreeRootNodes) {
                    if (subId == rootNodeId) continue
                    val subBid = nodeBackend[subId]
                    val subLayout = if (subBid != 0) rootBackends[subBid] else null
                    if (subLayout != null && !subLayout.isLayoutDirty()) continue
                    val subView = getNativeView(subId)
                    if (subView != null && subView.parent != null) {
                        subView.requestLayout()
                        subView.invalidate()
                    }
                }
            }
        }
    }

    /* ============================================================================
     * Flush batching lifecycle (retained for JS-fallback callers)
     * ============================================================================ */

    fun beginFlush() {
        inFlushBatch = true
        for (backend in activeBackends) {
            backend.onBatchBegin()
        }
    }

    fun endFlush(isUiRoot: Boolean) {
        runOnUiThreadSync {
            for (backend in activeBackends) {
                backend.onBatchEnd(isUiRoot, rootNodeId)
            }
            inFlushBatch = false
            if (isUiRoot && rootNodeId != 0) {
                val rootBid = nodeBackend[rootNodeId]
                val rootLayout = if (rootBid != 0) rootBackends[rootBid] else null
                if (rootLayout != null && rootLayout.isLayoutDirty()) {
                    val rootView = backends[rootBid]?.getNativeView(rootNodeId)
                    if (rootView != null) {
                        rootView.requestLayout()
                        rootView.invalidate()
                    }
                }
            }
            if (isUiRoot && subtreeRootNodes.isNotEmpty()) {
                for (subId in subtreeRootNodes) {
                    if (subId == rootNodeId) continue
                    val subBid = nodeBackend[subId]
                    val subLayout = if (subBid != 0) rootBackends[subBid] else null
                    if (subLayout != null && !subLayout.isLayoutDirty()) continue
                    val subView = getNativeView(subId)
                    if (subView != null && subView.parent != null) {
                        subView.requestLayout()
                        subView.invalidate()
                    }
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
                "dyn=${ms(BATCH_CREATE_DYNAMIC)}(${phaseCount[BATCH_CREATE_DYNAMIC]}) " +
                "destroy=${ms(BATCH_DESTROY_VIEW)} attach=${ms(BATCH_ATTACH_CHILD)} " +
                "host=${ms(BATCH_HOST_OP)} wprop=${ms(BATCH_WIDGET_PROP)} wstr=${ms(BATCH_WIDGET_STR)} " +
                "lf32=${ms(9)} li32=${ms(10)} ledge=${ms(11)} " +
                "computeOp=${ms(BATCH_LAYOUT_COMPUTE)} tailFlush=${ms(18)}",
        )
    }

    /* ============================================================================
     * Hosted Plugin View Parking (shared by all backends via HOST_ADOPT_VIEW 0x66)
     * ============================================================================ */

    /**
     * Parks a view created outside the kernel (a legacy plugin's `createNativeView()`) and returns
     * the handle JS sends through the ring as `HOST_ADOPT_VIEW`.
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

    /** Removes and returns a parked hosted view handle (or null if unknown / already taken). */
    fun unregisterHostedView(handle: Int): View? {
        if (handle == 0) return null
        return synchronized(parkedHostedViews) {
            parkedHostedViews.remove(handle)
        }
    }

    /** Context exposed to plugins as `view._context`; the activity, so themed widgets inflate correctly. */
    fun getHostContext(): Context = hostActivityRef?.get() ?: rootContainer?.context ?: appContext

    /* ============================================================================
     * Viewport, Density, Touch Events, and Android Back Navigation
     * ============================================================================ */

    private fun refreshCachedDensity(context: Context): Float {
        val d = context.resources.displayMetrics.density.coerceAtLeast(1f)
        cachedDensity = d
        return d
    }

    /** Returns the cached display density scale factor (e.g. 2.625f on Pixel 7). */
    override fun getDensity(): Float {
        val d = cachedDensity
        if (d > 0f) return d
        return refreshCachedDensity(rootContainer?.context ?: appContext)
    }

    /** Returns the usable container width in dp (falling back to screen width / density). */
    override fun getViewportWidthDp(): Float {
        val w = viewportWidthDp
        if (w > 0f) return w
        val dm = (rootContainer?.context ?: appContext).resources.displayMetrics
        val d = dm.density.coerceAtLeast(1f)
        return dm.widthPixels / d
    }

    /** Returns the usable container height in dp (falling back to screen height / density). */
    override fun getViewportHeightDp(): Float {
        val h = viewportHeightDp
        if (h > 0f) return h
        val dm = (rootContainer?.context ?: appContext).resources.displayMetrics
        val d = dm.density.coerceAtLeast(1f)
        return dm.heightPixels / d
    }

    override fun resolveNodeView(nodeId: Int): View? = getNativeView(nodeId)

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

    /** Updates the cached safe-area viewport size in dp and notifies backends + [viewportListener]. */
    fun updateViewportSizeDp(widthDp: Float, heightDp: Float) {
        if (widthDp <= 0f || heightDp <= 0f) return
        val prevW = viewportWidthDp
        val prevH = viewportHeightDp
        if (abs(prevW - widthDp) < 0.5f && abs(prevH - heightDp) < 0.5f) {
            return
        }
        viewportWidthDp = widthDp
        viewportHeightDp = heightDp
        val d = getDensity()
        for (backend in activeBackends) {
            backend.onViewportChanged(widthDp, heightDp, d)
        }
        Log.i(VERIFY_TAG, "[VIEWPORT] updated=${widthDp}x${heightDp}dp density=$d")
        viewportListener?.onViewportChanged(widthDp, heightDp)
    }

    /**
     * Attaches the Activity's default [OnBackPressedCallback] to [activity]'s `OnBackPressedDispatcher`.
     *
     * The callback is ONLY enabled while a JS [backPressListener] is explicitly installed (e.g. an open
     * sheet/modal, `canDeactivate` guard, or legacy non-Fragment stack). When `backPressListener == null`,
     * the callback stays disabled so AndroidX `FragmentManager` 1.8+ intercepts hardware Back and
     * Android 14–16 Predictive Back gestures natively (scrubbing `res/animator` XML transitions live)
     * and falls through to OS Back-to-Home when the Fragment back stack is empty.
     */
    fun attachBackPressedDispatcher(activity: Activity): Boolean {
        val componentActivity = activity as? ComponentActivity ?: return false
        val dispatcher = componentActivity.onBackPressedDispatcher
        val callback = object : OnBackPressedCallback(backPressListener != null) {
            override fun handleOnBackPressed() {
                if (!dispatchBackPressed()) {
                    isEnabled = false
                    try {
                        dispatcher.onBackPressed()
                    } finally {
                        isEnabled = backPressListener != null
                    }
                }
            }
        }
        activityBackCallback = callback
        runOnUiThreadSync {
            dispatcher.addCallback(componentActivity, callback)
        }
        return true
    }

    /**
     * Registers an AndroidX [OnBackPressedCallback] on [activity]'s `OnBackPressedDispatcher`
     * so Android 13–16 predictive back gestures and system back route cleanly into JS navigation.
     *
     * When [handler] returns `false` (or when `FragmentManager` owns the back stack and no higher-priority
     * JS interceptor consumes the event), this temporarily disables itself and delegates to
     * `OnBackPressedDispatcher` so `FragmentActivity.supportFragmentManager` pops natively.
     */
    fun registerBackPressedHandler(activity: Activity, handler: NsBackPressedHandler): Boolean {
        val componentActivity = activity as? ComponentActivity ?: return false
        val dispatcher = componentActivity.onBackPressedDispatcher
        val callback = object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val handled = try {
                    handler.onBackPressed()
                } catch (_: Throwable) {
                    false
                }
                if (!handled) {
                    isEnabled = false
                    try {
                        dispatcher.onBackPressed()
                    } finally {
                        isEnabled = true
                    }
                }
            }
        }
        runOnUiThreadSync {
            dispatcher.addCallback(componentActivity, callback)
        }
        return true
    }

    /** Registers the global UI event listener for node tap/value callbacks. */
    fun setUiEventListener(listener: NsUiEventListener?) {
        uiEventListener = listener
    }

    /** Enables or disables tap handling on a node in its owning backend. */
    fun setNodeClickable(nodeId: Int, clickable: Boolean) {
        if (nodeId == 0) return
        if (clickable) {
            clickableNodes.add(nodeId)
        } else {
            clickableNodes.remove(nodeId)
        }
        val bid = nodeBackend[nodeId]
        val backend = if (bid != 0) backends[bid] else null
        if (backend != null) {
            runOnUiThreadSync {
                backend.onNodeClickableChanged(nodeId, clickable)
                if (gestureStates.containsKey(nodeId)) {
                    getNativeView(nodeId)?.let { attachGestureListenerToView(nodeId, it) }
                }
            }
        }
    }

    /* ============================================================================
     * Native 0xA8 Gesture Recognizers (tap, doubleTap, longPress, pan, pinch, swipe, rotation)
     * ============================================================================ */

    private fun gestureNameForType(type: Int): String = when (type) {
        GESTURE_TAP -> "tap"
        GESTURE_DOUBLE_TAP -> "doubleTap"
        GESTURE_LONG_PRESS -> "longPress"
        GESTURE_PAN -> "pan"
        GESTURE_PINCH -> "pinch"
        GESTURE_SWIPE -> "swipe"
        GESTURE_ROTATION -> "rotation"
        else -> "unknown"
    }

    private fun roundDp2(value: Float): Double = (value * 100.0).roundToInt() / 100.0

    private fun emitGestureJson(
        nodeId: Int,
        type: Int,
        state: Int,
        xDp: Float,
        yDp: Float,
        deltaXDp: Float? = null,
        deltaYDp: Float? = null,
        scale: Float? = null,
        rotationDeg: Float? = null,
        direction: Int? = null,
    ) {
        val obj = JSONObject()
        obj.put("type", type)
        obj.put("name", gestureNameForType(type))
        obj.put("state", state)
        obj.put("x", roundDp2(xDp))
        obj.put("y", roundDp2(yDp))
        if (deltaXDp != null) obj.put("deltaX", roundDp2(deltaXDp))
        if (deltaYDp != null) obj.put("deltaY", roundDp2(deltaYDp))
        if (scale != null) obj.put("scale", (scale * 1000.0).roundToInt() / 1000.0)
        if (rotationDeg != null) obj.put("rotation", roundDp2(rotationDeg))
        if (direction != null) obj.put("direction", direction)
        obj.put("timestamp", System.currentTimeMillis())
        emitNodeValueEvent(nodeId, "gesture", obj.toString())
    }

    private fun handleGestureWidgetProp(nodeId: Int, propId: Int, arg0: Int, arg1: Int) {
        if (nodeId == 0) return
        val gType = arg0
        if (gType !in GESTURE_TAP..GESTURE_ROTATION) return
        val bit = 1 shl gType
        when (propId) {
            GESTURE_PROP_ENABLE -> {
                val state = gestureStates.computeIfAbsent(nodeId) { NodeGestureState(nodeId) }
                state.enabledMask = state.enabledMask or bit
                if (gType == GESTURE_SWIPE && arg1 != 0) {
                    state.swipeDirectionMask = arg1
                }
                val view = getNativeView(nodeId)
                if (view != null) {
                    attachGestureListenerToView(nodeId, view)
                }
            }
            GESTURE_PROP_DISABLE -> {
                val state = gestureStates[nodeId] ?: return
                state.enabledMask = state.enabledMask and bit.inv()
                if (state.enabledMask == 0) {
                    gestureStates.remove(nodeId)
                    val view = state.attachedViewRef?.get() ?: getNativeView(nodeId)
                    state.touchListener = null
                    state.attachedViewRef = null
                    if (view != null) {
                        view.setOnTouchListener(null)
                        if (clickableNodes.contains(nodeId)) {
                            val bid = nodeBackend[nodeId]
                            if (bid != 0) backends[bid]?.onNodeClickableChanged(nodeId, true)
                        }
                    }
                }
            }
        }
    }

    private fun attachGestureListenerToView(nodeId: Int, view: View) {
        val state = gestureStates[nodeId] ?: return
        if (state.attachedViewRef?.get() === view && state.touchListener != null) {
            view.setOnTouchListener(state.touchListener)
            return
        }
        val ctx = view.context
        val touchSlop = ViewConfiguration.get(ctx).scaledTouchSlop.toFloat().coerceAtLeast(8f)
        val swipeMinDistPx = 36f * getDensity()
        val swipeMinVelPx = 120f * getDensity()

        var panActive = false
        var panDownX = 0f
        var panDownY = 0f
        var panLastX = 0f
        var panLastY = 0f
        var rotActive = false
        var rotStartAngleDeg = 0f
        var rotLastAngleDeg = 0f
        var pinchActive = false

        val gestureDetector = GestureDetectorCompat(
            ctx,
            object : GestureDetector.SimpleOnGestureListener() {
                override fun onDown(e: MotionEvent): Boolean = true

                override fun onSingleTapUp(e: MotionEvent): Boolean {
                    val hasTap = (state.enabledMask and (1 shl GESTURE_TAP)) != 0
                    val hasDouble = (state.enabledMask and (1 shl GESTURE_DOUBLE_TAP)) != 0
                    if (hasTap && !hasDouble) {
                        val d = getDensity()
                        emitGestureJson(nodeId, GESTURE_TAP, GESTURE_STATE_ENDED, e.x / d, e.y / d)
                    }
                    return false
                }

                override fun onSingleTapConfirmed(e: MotionEvent): Boolean {
                    if ((state.enabledMask and (1 shl GESTURE_TAP)) != 0) {
                        val d = getDensity()
                        emitGestureJson(nodeId, GESTURE_TAP, GESTURE_STATE_ENDED, e.x / d, e.y / d)
                    }
                    return false
                }

                override fun onDoubleTap(e: MotionEvent): Boolean {
                    if ((state.enabledMask and (1 shl GESTURE_DOUBLE_TAP)) != 0) {
                        val d = getDensity()
                        emitGestureJson(nodeId, GESTURE_DOUBLE_TAP, GESTURE_STATE_ENDED, e.x / d, e.y / d)
                        return true
                    }
                    return false
                }

                override fun onLongPress(e: MotionEvent) {
                    if ((state.enabledMask and (1 shl GESTURE_LONG_PRESS)) != 0) {
                        val d = getDensity()
                        emitGestureJson(nodeId, GESTURE_LONG_PRESS, GESTURE_STATE_ENDED, e.x / d, e.y / d)
                    }
                }

                override fun onFling(
                    e1: MotionEvent?,
                    e2: MotionEvent,
                    velocityX: Float,
                    velocityY: Float,
                ): Boolean {
                    if ((state.enabledMask and (1 shl GESTURE_SWIPE)) == 0 || e1 == null) return false
                    val dx = e2.x - e1.x
                    val dy = e2.y - e1.y
                    val absDx = abs(dx)
                    val absDy = abs(dy)
                    val dir = if (absDx >= absDy) {
                        if (absDx >= swipeMinDistPx && abs(velocityX) >= swipeMinVelPx) {
                            if (dx > 0f) SWIPE_DIR_RIGHT else SWIPE_DIR_LEFT
                        } else {
                            0
                        }
                    } else {
                        if (absDy >= swipeMinDistPx && abs(velocityY) >= swipeMinVelPx) {
                            if (dy > 0f) SWIPE_DIR_DOWN else SWIPE_DIR_UP
                        } else {
                            0
                        }
                    }
                    if (dir != 0 && (state.swipeDirectionMask and dir) != 0) {
                        val d = getDensity()
                        emitGestureJson(
                            nodeId = nodeId,
                            type = GESTURE_SWIPE,
                            state = GESTURE_STATE_ENDED,
                            xDp = e2.x / d,
                            yDp = e2.y / d,
                            deltaXDp = dx / d,
                            deltaYDp = dy / d,
                            direction = dir,
                        )
                        return true
                    }
                    return false
                }
            },
        )
        gestureDetector.setIsLongpressEnabled(true)

        val scaleDetector = ScaleGestureDetector(
            ctx,
            object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
                private var cumulativeScale = 1f

                override fun onScaleBegin(detector: ScaleGestureDetector): Boolean {
                    if ((state.enabledMask and (1 shl GESTURE_PINCH)) == 0) return false
                    pinchActive = true
                    cumulativeScale = 1f
                    view.parent?.requestDisallowInterceptTouchEvent(true)
                    val d = getDensity()
                    emitGestureJson(
                        nodeId = nodeId,
                        type = GESTURE_PINCH,
                        state = GESTURE_STATE_BEGAN,
                        xDp = detector.focusX / d,
                        yDp = detector.focusY / d,
                        scale = cumulativeScale,
                    )
                    return true
                }

                override fun onScale(detector: ScaleGestureDetector): Boolean {
                    if (!pinchActive) return false
                    cumulativeScale *= detector.scaleFactor
                    val d = getDensity()
                    emitGestureJson(
                        nodeId = nodeId,
                        type = GESTURE_PINCH,
                        state = GESTURE_STATE_CHANGED,
                        xDp = detector.focusX / d,
                        yDp = detector.focusY / d,
                        scale = cumulativeScale,
                    )
                    return true
                }

                override fun onScaleEnd(detector: ScaleGestureDetector) {
                    if (!pinchActive) return
                    pinchActive = false
                    view.parent?.requestDisallowInterceptTouchEvent(false)
                    val d = getDensity()
                    emitGestureJson(
                        nodeId = nodeId,
                        type = GESTURE_PINCH,
                        state = GESTURE_STATE_ENDED,
                        xDp = detector.focusX / d,
                        yDp = detector.focusY / d,
                        scale = cumulativeScale,
                    )
                }
            },
        )

        val listener = View.OnTouchListener { v, event ->
            val mask = state.enabledMask
            if (mask == 0) return@OnTouchListener false
            val d = getDensity()
            val action = event.actionMasked

            // Preserve subtle press feedback when view is also clickable
            if (clickableNodes.contains(nodeId)) {
                when (action) {
                    MotionEvent.ACTION_DOWN -> v.alpha = (v.alpha * 0.85f).coerceIn(0.35f, 1f)
                    MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> v.alpha = 1f
                }
            }

            if ((mask and (1 shl GESTURE_PINCH)) != 0) {
                scaleDetector.onTouchEvent(event)
            }

            // 2-finger rotation tracking
            if ((mask and (1 shl GESTURE_ROTATION)) != 0) {
                if (event.pointerCount >= 2) {
                    val angle = Math.toDegrees(
                        atan2(
                            (event.getY(1) - event.getY(0)).toDouble(),
                            (event.getX(1) - event.getX(0)).toDouble(),
                        ),
                    ).toFloat()
                    val mx = (event.getX(0) + event.getX(1)) * 0.5f / d
                    val my = (event.getY(0) + event.getY(1)) * 0.5f / d
                    if (!rotActive) {
                        rotActive = true
                        rotStartAngleDeg = angle
                        rotLastAngleDeg = 0f
                        v.parent?.requestDisallowInterceptTouchEvent(true)
                        emitGestureJson(nodeId, GESTURE_ROTATION, GESTURE_STATE_BEGAN, mx, my, rotationDeg = 0f)
                    } else if (action == MotionEvent.ACTION_MOVE) {
                        rotLastAngleDeg = angle - rotStartAngleDeg
                        emitGestureJson(nodeId, GESTURE_ROTATION, GESTURE_STATE_CHANGED, mx, my, rotationDeg = rotLastAngleDeg)
                    }
                } else if (rotActive && (action == MotionEvent.ACTION_POINTER_UP || action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL)) {
                    rotActive = false
                    v.parent?.requestDisallowInterceptTouchEvent(false)
                    val endState = if (action == MotionEvent.ACTION_CANCEL) GESTURE_STATE_CANCELLED else GESTURE_STATE_ENDED
                    emitGestureJson(nodeId, GESTURE_ROTATION, endState, event.x / d, event.y / d, rotationDeg = rotLastAngleDeg)
                }
            }

            // 1-finger pan tracking
            if ((mask and (1 shl GESTURE_PAN)) != 0) {
                when (action) {
                    MotionEvent.ACTION_DOWN -> {
                        panActive = false
                        panDownX = event.x
                        panDownY = event.y
                        panLastX = event.x
                        panLastY = event.y
                    }
                    MotionEvent.ACTION_MOVE -> {
                        if (event.pointerCount == 1 && !pinchActive && !rotActive) {
                            val dx = event.x - panDownX
                            val dy = event.y - panDownY
                            if (!panActive && hypot(dx.toDouble(), dy.toDouble()) >= touchSlop) {
                                panActive = true
                                v.parent?.requestDisallowInterceptTouchEvent(true)
                                emitGestureJson(nodeId, GESTURE_PAN, GESTURE_STATE_BEGAN, event.x / d, event.y / d, deltaXDp = dx / d, deltaYDp = dy / d)
                            } else if (panActive) {
                                emitGestureJson(nodeId, GESTURE_PAN, GESTURE_STATE_CHANGED, event.x / d, event.y / d, deltaXDp = dx / d, deltaYDp = dy / d)
                            }
                            panLastX = event.x
                            panLastY = event.y
                        }
                    }
                    MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                        if (panActive) {
                            panActive = false
                            v.parent?.requestDisallowInterceptTouchEvent(false)
                            val dx = event.x - panDownX
                            val dy = event.y - panDownY
                            val endState = if (action == MotionEvent.ACTION_CANCEL) GESTURE_STATE_CANCELLED else GESTURE_STATE_ENDED
                            emitGestureJson(nodeId, GESTURE_PAN, endState, event.x / d, event.y / d, deltaXDp = dx / d, deltaYDp = dy / d)
                        }
                    }
                }
            }

            gestureDetector.onTouchEvent(event)

            val needsContinuous = (mask and ((1 shl GESTURE_PAN) or (1 shl GESTURE_PINCH) or (1 shl GESTURE_ROTATION))) != 0
            // Return true on active continuous gestures, or on ACTION_DOWN for non-clickable views so
            // Android keeps delivering MOVE/UP events to our GestureDetector without breaking normal onClick.
            if (panActive || pinchActive || rotActive) {
                true
            } else if (!v.isClickable && action == MotionEvent.ACTION_DOWN) {
                true
            } else if (needsContinuous && action == MotionEvent.ACTION_DOWN) {
                false
            } else {
                false
            }
        }

        state.touchListener = listener
        state.attachedViewRef = WeakReference(view)
        view.setOnTouchListener(listener)
    }

    /**
     * Registers a callback invoked on Android hardware/gesture Back press; pass `null` to yield
     * natively to AndroidX `FragmentManager` (including OS-level Fragment Predictive Back) or default exit.
     */
    fun setBackPressListener(listener: Runnable?) {
        backPressListener = listener
        val cb = activityBackCallback ?: return
        val shouldEnable = listener != null
        if (Looper.myLooper() === Looper.getMainLooper()) {
            cb.isEnabled = shouldEnable
        } else {
            mainHandler.post {
                if (activityBackCallback === cb) {
                    cb.isEnabled = backPressListener != null
                }
            }
        }
    }

    /** Dispatches a Back press to [backPressListener], returning true if consumed. */
    fun dispatchBackPressed(): Boolean {
        val listener = backPressListener ?: return false
        listener.run()
        return true
    }

    /* ============================================================================
     * Host / Widget / Layout single-op methods (JS-fallback & compatibility API)
     * ============================================================================ */

    fun createView(nodeId: Int, widgetOpcode: Int, flags: Int) {
        if (nodeId == 0 || nodeBackend.containsKey(nodeId)) return
        val bid = resolveBackendIdForCreate(flags)
        val backend = if (bid != 0) backends[bid] else null
        if (backend == null) return
        runOnUiThreadSync {
            val view = backend.createView(nodeId, widgetOpcode and 0xFF, flags, inBatch = inFlushBatch)
            if (view != null) {
                nodeBackend[nodeId] = bid
                if (a11yServiceEnabled) {
                    attachSharedA11yDelegate(nodeId, view)
                }
                if (clickableNodes.contains(nodeId)) {
                    backend.onNodeClickableChanged(nodeId, true)
                }
                if (gestureStates.containsKey(nodeId)) {
                    attachGestureListenerToView(nodeId, view)
                }
                if (rootNodeId == nodeId) {
                    attachRootNodeToContainer(nodeId)
                }
            }
        }
    }

    fun createDynamicView(nodeId: Int, widgetTypeId: Int, backendId: Int = 0, createFlags: Int = 0) {
        if (nodeId == 0 || nodeBackend.containsKey(nodeId)) return
        val typeId = widgetTypeId and 0xFFFF
        val targetBid = if (backendId == NsBackendIds.BACKEND_DEFAULT) {
            BACKEND_DYNAMIC
        } else {
            backendId
        }
        if (targetBid !in 1 until NsBackendIds.MAX_BACKENDS) return
        runOnUiThreadSync {
            val view = if (targetBid == BACKEND_DYNAMIC) {
                dynamicBackend.createDynamicView(nodeId, typeId, createFlags, inBatch = inFlushBatch)
            } else {
                val packedFlags = (typeId shl 16) or (createFlags and 0xFFFF)
                backends[targetBid]?.createView(nodeId, OP_WIDGET_DYNAMIC, packedFlags, inBatch = inFlushBatch)
            }
            if (view != null) {
                nodeBackend[nodeId] = targetBid
                if (a11yServiceEnabled) {
                    attachSharedA11yDelegate(nodeId, view)
                }
                if (clickableNodes.contains(nodeId)) {
                    backends[targetBid]?.onNodeClickableChanged(nodeId, true)
                }
                if (gestureStates.containsKey(nodeId)) {
                    attachGestureListenerToView(nodeId, view)
                }
                if (rootNodeId == nodeId) {
                    attachRootNodeToContainer(nodeId)
                }
            }
        }
    }

    fun destroyView(nodeId: Int) {
        clickableNodes.remove(nodeId)
        a11yMeta.remove(nodeId)
        a11yDelegatedNodes.remove(nodeId)
        subtreeRootNodes.remove(nodeId)
        gestureStates.remove(nodeId)
        val bid = nodeBackend.remove(nodeId)
        val backend = if (bid != 0) backends[bid] else null
        runOnUiThreadSync {
            animationEngine.onNodeDestroyed(nodeId)
            backend?.destroyView(nodeId)
        }
        if (rootNodeId == nodeId) {
            rootNodeId = 0
        }
    }

    fun attachChild(parentId: Int, childId: Int, index: Int) {
        val parentBid = nodeBackend[parentId]
        val childBid = nodeBackend[childId]
        if (parentBid == 0 || childBid == 0) return
        runOnUiThreadSync {
            if (parentBid == childBid) {
                backends[parentBid]?.attachChild(parentId, childId, index)
            } else {
                val childView = backends[childBid]?.getNativeView(childId)
                if (childView != null) {
                    backends[parentBid]?.attachExternalChild(parentId, childView, index)
                    backends[childBid]?.onNodeAttachedToExternalParent(childId)
                    if (rootBackends[childBid] != null) {
                        subtreeRootNodes.add(childId)
                    }
                }
            }
        }
    }

    fun detachChild(parentId: Int, childId: Int) {
        val parentBid = nodeBackend[parentId]
        val childBid = nodeBackend[childId]
        if (parentBid == 0 || childBid == 0) return
        runOnUiThreadSync {
            if (parentBid == childBid) {
                backends[parentBid]?.detachChild(parentId, childId)
            } else {
                val childView = backends[childBid]?.getNativeView(childId)
                if (childView != null) {
                    backends[parentBid]?.detachExternalChild(parentId, childView)
                }
            }
        }
    }

    fun applyFrame(nodeId: Int, x: Float, y: Float, width: Float, height: Float) {
        val bid = nodeBackend[nodeId]
        val backend = if (bid != 0) layoutBackends[bid] else null
        if (backend == null) return
        runOnUiThreadSync {
            backend.applyFrame(nodeId, x, y, width, height, inBatch = inFlushBatch)
        }
    }

    fun dispatchHostOp(opcode: Int, propId: Int, nodeId: Int, arg0: Int, arg1: Int) {
        val op = opcode and 0xFF
        if (op == OP_HOST_ANIM_CONTROL) {
            runOnUiThreadSync {
                animationEngine.control(nodeId, propId, arg0, arg1)
            }
            return
        }
        val bid = nodeBackend[nodeId]
        if (bid == 0) {
            if (op == OP_HOST_ADOPT_VIEW && arg0 != 0) {
                unregisterHostedView(arg0)
            }
            return
        }
        runOnUiThreadSync {
            when (op) {
                OP_HOST_SET_A11Y_I32 -> applyA11yI32Internal(nodeId, bid, propId, arg0)
                OP_HOST_SET_TRANSFORM -> {
                    val view = getNativeView(nodeId)
                    if (view != null) {
                        animationEngine.applyTransform(view, propId, Float.fromBits(arg0), arg1)
                    }
                }
                else -> hostBackends[bid]?.dispatchHostOp(op, propId, nodeId, arg0, arg1, inBatch = inFlushBatch)
            }
        }
    }

    /** Called from C11 JNI with zero-copy UTF-8 or binary `"NSA1"` bytes from the SAB slab for host ops. */
    fun dispatchHostOpSlab(opcode: Int, propId: Int, nodeId: Int, utf8Bytes: ByteArray) {
        if ((opcode and 0xFF) == OP_HOST_ANIM_SUBMIT) {
            if (nodeBackend[nodeId] == 0) return
            val buf = ByteBuffer.wrap(utf8Bytes)
            runOnUiThreadSync {
                animationEngine.submitBinary(nodeId, buf, 0, utf8Bytes.size)
            }
            return
        }
        val decoded = String(utf8Bytes, StandardCharsets.UTF_8)
        dispatchHostOpStr(opcode, propId, nodeId, decoded)
    }

    /** Called from JS or JNI after UTF-8 decoding for string-valued host ops. */
    fun dispatchHostOpStr(opcode: Int, propId: Int, nodeId: Int, value: String) {
        val bid = nodeBackend[nodeId]
        if (bid == 0) return
        val op = opcode and 0xFF
        runOnUiThreadSync {
            if (op == OP_HOST_SET_A11Y_STR) {
                applyA11yStrInternal(nodeId, bid, propId, value)
            } else {
                hostBackends[bid]?.dispatchHostOpStr(op, propId, nodeId, value)
            }
        }
    }

    fun onWidgetProp(opcode: Int, nodeId: Int, propId: Int, arg0: Int, arg1: Int) {
        val op = opcode and 0xFF
        if (op == OP_WIDGET_GESTURES) {
            runOnUiThreadSync {
                handleGestureWidgetProp(nodeId, propId, arg0, arg1)
            }
            return
        }
        val bid = nodeBackend[nodeId]
        val backend = if (bid != 0) widgetBackends[bid] else null
        if (backend == null) return
        runOnUiThreadSync {
            backend.dispatchWidgetProp(op, nodeId, propId, arg0, arg1, inBatch = inFlushBatch)
        }
    }

    fun onWidgetStringProp(opcode: Int, nodeId: Int, propId: Int, utf8Bytes: ByteArray) {
        val decoded = String(utf8Bytes, StandardCharsets.UTF_8)
        onWidgetStringPropStr(opcode, nodeId, propId, decoded)
    }

    fun onWidgetStringPropStr(opcode: Int, nodeId: Int, propId: Int, value: String) {
        val bid = nodeBackend[nodeId]
        val backend = if (bid != 0) widgetBackends[bid] else null
        if (backend == null) return
        runOnUiThreadSync {
            backend.dispatchWidgetStr(opcode and 0xFF, nodeId, propId, value, inBatch = inFlushBatch)
        }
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
        val bid = nodeBackend[nodeId]
        val backend = if (bid != 0) layoutBackends[bid] else null
        if (backend == null) return
        runOnUiThreadSync {
            backend.setStyleF32(nodeId, propId, value, unit, inBatch = inFlushBatch)
        }
    }

    fun layoutSetStyleI32(nodeId: Int, propId: Int, value: Int) {
        val delegate = customLayoutDelegate
        if (delegate != null) {
            delegate.setStyleI32(nodeId, propId, value)
            return
        }
        val bid = nodeBackend[nodeId]
        val backend = if (bid != 0) layoutBackends[bid] else null
        if (backend == null) return
        runOnUiThreadSync {
            backend.setStyleI32(nodeId, propId, value, inBatch = inFlushBatch)
        }
    }

    fun layoutSetStyleEdgesF32(nodeId: Int, propId: Int, value: Float, edgeMask: Int) {
        val delegate = customLayoutDelegate
        if (delegate != null) {
            delegate.setStyleEdgesF32(nodeId, propId, value, edgeMask)
            return
        }
        val bid = nodeBackend[nodeId]
        val backend = if (bid != 0) layoutBackends[bid] else null
        if (backend == null) return
        runOnUiThreadSync {
            backend.setStyleEdgesF32(nodeId, propId, value, edgeMask, inBatch = inFlushBatch)
        }
    }

    fun layoutResetStyle(nodeId: Int) {
        val delegate = customLayoutDelegate
        if (delegate != null) {
            delegate.resetStyle(nodeId)
            return
        }
        val bid = nodeBackend[nodeId]
        val backend = if (bid != 0) layoutBackends[bid] else null
        if (backend == null) return
        runOnUiThreadSync {
            backend.resetStyle(nodeId, inBatch = inFlushBatch)
        }
    }

    fun layoutSetStyleStr(nodeId: Int, propId: Int, value: String) {
        val delegate = customLayoutDelegate
        if (delegate != null) {
            delegate.setStyleStr(nodeId, propId, value)
            return
        }
        val bid = nodeBackend[nodeId]
        val backend = if (bid != 0) layoutBackends[bid] else null
        if (backend == null) return
        runOnUiThreadSync {
            backend.setStyleStr(nodeId, propId, value, inBatch = inFlushBatch)
        }
    }

    fun layoutApplyCssBlock(nodeId: Int, cssBlock: String) {
        val delegate = customLayoutDelegate
        if (delegate != null) {
            delegate.applyCssBlock(nodeId, cssBlock)
            return
        }
        val bid = nodeBackend[nodeId]
        val backend = if (bid != 0) layoutBackends[bid] else null
        if (backend == null) return
        runOnUiThreadSync {
            backend.applyCssBlockOp(nodeId, cssBlock, inBatch = inFlushBatch)
        }
    }

    fun layoutCompute(rootId: Int, availableWidth: Float, availableHeight: Float) {
        val delegate = customLayoutDelegate
        if (delegate != null) {
            delegate.computeLayout(rootId, availableWidth, availableHeight)
            return
        }
        val bid = nodeBackend[rootId]
        val backend = if (bid != 0) layoutBackends[bid] else null
        if (backend == null) return
        runOnUiThreadSync {
            backend.computeLayout(rootId, availableWidth, availableHeight)
        }
    }

    fun layoutGetRect(nodeId: Int, outRect: FloatArray): Boolean {
        if (outRect.size < 4) return false
        val delegate = customLayoutDelegate
        if (delegate != null) {
            val rect = delegate.getRect(nodeId) ?: return false
            outRect[0] = rect.x
            outRect[1] = rect.y
            outRect[2] = rect.width
            outRect[3] = rect.height
            return true
        }
        val bid = nodeBackend[nodeId]
        if (bid == 0) return false
        directRectBackends[bid]?.let { direct ->
            return direct.writeRectDp(nodeId, outRect)
        }
        val rect = layoutBackends[bid]?.getRect(nodeId)
        if (rect != null) {
            outRect[0] = rect.x
            outRect[1] = rect.y
            outRect[2] = rect.width
            outRect[3] = rect.height
            return true
        }
        // Fallback for minimal non-layout backends: read directly from Android View bounds in dp
        val view = backends[bid]?.getNativeView(nodeId) ?: return false
        val d = getDensity()
        outRect[0] = view.left / d
        outRect[1] = view.top / d
        outRect[2] = view.width / d
        outRect[3] = view.height / d
        return true
    }

    /**
     * Returns true when the native Android View backing [nodeId] has been laid out and
     * does not have a pending layout pass (zero V8 Java proxy allocation).
     */
    fun isLayoutValid(nodeId: Int): Boolean {
        val v = getNativeView(nodeId) ?: return false
        return v.isLaidOut && !v.isLayoutRequested
    }

    /**
     * Requests a native Android layout pass on the View backing [nodeId] without allocating
     * a V8 Java proxy.
     */
    fun requestNodeLayout(nodeId: Int) {
        getNativeView(nodeId)?.requestLayout()
    }

    /**
     * Synchronizes backend-owned layout parameters for [nodeId] onto its current external
     * Android parent `ViewGroup` (e.g. after attaching a SAB row view into a `ListView` wrapper).
     */
    fun syncNodeLayoutParams(nodeId: Int) {
        val bid = nodeBackend[nodeId]
        if (bid != 0) {
            backends[bid]?.onNodeAttachedToExternalParent(nodeId)
        }
    }

    /* ============================================================================
     * Lazy Native Accessibility (shared across ALL backends)
     * ============================================================================ */

    private fun ensureA11yServiceObserver(context: Context) {
        if (a11yListenerInstalled) return
        synchronized(this) {
            if (a11yListenerInstalled) return
            val am = context.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager
            if (am != null) {
                a11yAnyServiceEnabled = am.isEnabled
                a11yServiceEnabled = am.isTouchExplorationEnabled
                am.addAccessibilityStateChangeListener(a11yStateChangeListener)
                am.addTouchExplorationStateChangeListener(a11yTouchExplorationListener)
                if (a11yServiceEnabled) {
                    notifyBackendsA11yChanged(true)
                }
            }
            a11yListenerInstalled = true
        }
    }

    /** Returns true when TalkBack / touch exploration is currently active. */
    override fun isAccessibilityServiceEnabled(): Boolean = a11yServiceEnabled

    /** Test/verification hook simulating mid-session TalkBack toggle on live views. */
    fun setAccessibilityServiceEnabledForTest(enabled: Boolean) {
        setAccessibilityServiceEnabledInternal(enabled)
    }

    private fun setAccessibilityServiceEnabledInternal(enabled: Boolean) {
        if (a11yServiceEnabled == enabled) return
        a11yServiceEnabled = enabled
        if (enabled) {
            a11yAnyServiceEnabled = true
            notifyBackendsA11yChanged(true)
        }
    }

    private fun setAnyAccessibilityServiceEnabledInternal(enabled: Boolean) {
        if (a11yAnyServiceEnabled == enabled) return
        a11yAnyServiceEnabled = enabled
        if (enabled) {
            runOnUiThreadSync {
                for (nid in a11yDelegatedNodes) {
                    val v = getNativeView(nid)
                    if (v != null && v.accessibilityDelegate !== sharedA11yDelegate) {
                        attachSharedA11yDelegate(nid, v)
                    }
                }
            }
        }
    }

    private fun attachSharedA11yDelegateForExplicitMeta(nodeId: Int, view: View) {
        a11yDelegatedNodes.add(nodeId)
        if (a11yAnyServiceEnabled || a11yServiceEnabled) {
            attachSharedA11yDelegate(nodeId, view)
        }
    }

    private fun notifyBackendsA11yChanged(enabled: Boolean) {
        runOnUiThreadSync {
            for (backend in activeBackends) {
                backend.onAccessibilityServiceChanged(enabled)
            }
        }
    }

    private fun attachSharedA11yDelegate(nodeId: Int, view: View) {
        if (view.id == View.NO_ID) {
            view.id = nodeId
        }
        if (!a11yDelegatedNodes.add(nodeId) && view.accessibilityDelegate === sharedA11yDelegate) {
            return
        }
        view.accessibilityDelegate = sharedA11yDelegate
        a11yMeta[nodeId]?.delegateAttached = true
    }

    private fun applyA11yI32Internal(nodeId: Int, bid: Int, propId: Int, value: Int) {
        val view = backends[bid]?.getNativeView(nodeId) ?: return
        val meta = a11yMeta.computeIfAbsent(nodeId) { NsA11yMeta() }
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
                    attachSharedA11yDelegateForExplicitMeta(nodeId, view)
                }
            }
            A11Y_PROP_STATE -> {
                meta.state = value
                if (value != A11Y_STATE_NORMAL) {
                    attachSharedA11yDelegateForExplicitMeta(nodeId, view)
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
                    attachSharedA11yDelegateForExplicitMeta(nodeId, view)
                }
            }
        }
    }

    private fun applyA11yStrInternal(nodeId: Int, bid: Int, propId: Int, value: String) {
        val backend = backends[bid] ?: return
        val view = backend.getNativeView(nodeId) ?: return
        val meta = a11yMeta.computeIfAbsent(nodeId) { NsA11yMeta() }
        val nonEmpty = value.ifEmpty { null }
        when (propId) {
            A11Y_PROP_LABEL -> {
                meta.label = nonEmpty
                view.contentDescription = nonEmpty
                backend.onNodeA11yLabelChanged(nodeId, nonEmpty)
                if (nonEmpty != null && a11yServiceEnabled) {
                    attachSharedA11yDelegate(nodeId, view)
                }
            }
            A11Y_PROP_HINT -> {
                meta.hint = nonEmpty
                if (nonEmpty != null) {
                    attachSharedA11yDelegateForExplicitMeta(nodeId, view)
                }
            }
            A11Y_PROP_VALUE -> {
                meta.value = nonEmpty
                if (nonEmpty != null) {
                    attachSharedA11yDelegateForExplicitMeta(nodeId, view)
                }
            }
            A11Y_PROP_IDENTIFIER -> {
                meta.identifier = nonEmpty
                if (nonEmpty != null) {
                    attachSharedA11yDelegateForExplicitMeta(nodeId, view)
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

    fun getA11yDelegateCount(): Int = a11yDelegatedNodes.size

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

    /* ============================================================================
     * Headless / Instrumentation verification hooks (adb logcat)
     * ============================================================================ */

    fun getNodeCount(): Int = nodeBackend.size

    /** True once the Android host container has been through its first layout pass. */
    fun isHostLaidOut(): Boolean {
        val container = rootContainer ?: return false
        return container.isLaidOut && container.width > 0 && container.height > 0
    }

    /**
     * Runs the host container's measure/layout pass now, matching the next Android traversal.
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
        if (nodeBackend.isEmpty()) return false
        var hasView = false
        var hasText = false
        var anyImage = false
        var hasImage = false
        for (backend in activeBackends) {
            if (backend.getNodeCount() == 0) continue
            val res = backend.verifyRenderedNodes()
            if (!res.valid) return false
            if (res.hasView) hasView = true
            if (res.hasText) hasText = true
            if (res.anyImage) anyImage = true
            if (res.hasImage) hasImage = true
        }
        return hasView && hasText && (!anyImage || hasImage)
    }

    fun snapshotStateJson(): String {
        val snapshots = ArrayList<NsNodeSnapshot>(nodeBackend.size)
        for (backend in activeBackends) {
            backend.collectNodeSnapshots(snapshots)
        }
        snapshots.sortBy { it.nodeId }
        val sb = StringBuilder()
        sb.append("{\"rootNodeId\":").append(rootNodeId)
        sb.append(",\"defaultBackendId\":").append(defaultBackendId)
        sb.append(",\"masonNative\":").append(hasBackend(NsBackendIds.BACKEND_MASON))
        sb.append(",\"backends\":[")
        val names = getRegisteredBackendNames()
        for (i in names.indices) {
            if (i > 0) sb.append(',')
            sb.append('"').append(escapeJson(names[i])).append('"')
        }
        sb.append(']')
        sb.append(",\"nativeLibLoaded\":").append(nativeLoaded)
        sb.append(",\"napiInstalled\":").append(napiInstalled)
        sb.append(",\"density\":").append(getDensity())
        sb.append(",\"viewportWidthDp\":").append(getViewportWidthDp())
        sb.append(",\"viewportHeightDp\":").append(getViewportHeightDp())
        sb.append(",\"a11yServiceEnabled\":").append(a11yServiceEnabled)
        sb.append(",\"a11yMetaCount\":").append(a11yMeta.size)
        sb.append(",\"a11yDelegateCount\":").append(getA11yDelegateCount())
        sb.append(",\"fragmentBackStackCount\":").append(getFragmentBackStackCount())
        sb.append(",\"nodeCount\":").append(snapshots.size)
        sb.append(",\"nodes\":[")
        snapshots.forEachIndexed { idx, snap ->
            if (idx > 0) sb.append(',')
            val v = snap.view
            val r = snap.rect
            sb.append("{\"id\":").append(snap.nodeId)
            sb.append(",\"backend\":\"").append(escapeJson(snap.backendName)).append('"')
            sb.append(",\"opcode\":\"0x").append(snap.widgetOpcode.toString(16).uppercase()).append('"')
            sb.append(",\"viewClass\":\"").append(v.javaClass.name).append('"')
            sb.append(",\"rect\":{\"x\":").append(r.x)
            sb.append(",\"y\":").append(r.y)
            sb.append(",\"width\":").append(r.width)
            sb.append(",\"height\":").append(r.height).append('}')
            sb.append(",\"androidBounds\":{\"left\":").append(v.left)
            sb.append(",\"top\":").append(v.top)
            sb.append(",\"right\":").append(v.right)
            sb.append(",\"bottom\":").append(v.bottom).append('}')
            if (!snap.extraJson.isNullOrEmpty()) {
                sb.append(',').append(snap.extraJson)
            }
            if (snap.text != null) {
                sb.append(",\"text\":\"").append(escapeJson(snap.text)).append('"')
            }
            if (snap.src != null) {
                sb.append(",\"src\":\"").append(escapeJson(snap.src)).append('"')
            }
            val meta = a11yMeta[snap.nodeId]
            if (meta != null) {
                sb.append(",\"a11y\":{\"role\":").append(meta.role)
                sb.append(",\"state\":").append(meta.state)
                sb.append(",\"delegate\":").append(a11yDelegatedNodes.contains(snap.nodeId))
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
        val snapshots = ArrayList<NsNodeSnapshot>(nodeBackend.size)
        for (backend in activeBackends) {
            backend.collectNodeSnapshots(snapshots)
        }
        snapshots.sortBy { it.nodeId }
        for (snap in snapshots) {
            val r = snap.rect
            val v = snap.view
            val extra = snap.extraLogInfo ?: ""
            Log.i(
                tag,
                "[NS_EXPERIMENT_ANDROID_VERIFY] NODE id=${snap.nodeId} backend=${snap.backendName} " +
                    "op=0x${snap.widgetOpcode.toString(16).uppercase()} " +
                    "class=${v.javaClass.simpleName} rect=(${r.x},${r.y},${r.width}x${r.height}) " +
                    "bounds=(${v.left},${v.top},${v.right},${v.bottom})$extra " +
                    "text=${snap.text ?: "-"} src=${snap.src ?: "-"}",
            )
        }
        Log.i(
            tag,
            if (ok) "[NS_EXPERIMENT_ANDROID_VERIFY] PASS native_render_tree nodes=${nodeBackend.size}"
            else "[NS_EXPERIMENT_ANDROID_VERIFY] FAIL native_render_tree nodes=${nodeBackend.size}",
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
     * traversal) to a message posted from it (after doFrame).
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
