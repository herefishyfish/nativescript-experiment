package org.nativescript.experiment.standard

import android.graphics.Color
import android.graphics.PorterDuff
import android.graphics.PorterDuffColorFilter
import android.graphics.Rect
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.method.TransformationMethod
import android.text.style.AbsoluteSizeSpan
import android.text.style.BackgroundColorSpan
import android.text.style.ForegroundColorSpan
import android.text.style.StrikethroughSpan
import android.text.style.StyleSpan
import android.text.style.TypefaceSpan
import android.text.style.UnderlineSpan
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TabHost
import android.widget.TextView
import org.json.JSONArray
import org.nativescript.experiment.NsAndroidRuntime
import java.util.Locale
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Single-responsibility, 1-JNI-call Kotlin helpers for `@ns-experiment/compat` hosted and
 * non-SAB Android views, collapsing multi-crossing JS <-> Android sequences into a single
 * native call with zero per-call dynamic proxy or `TransformationMethod` allocations.
 */
object NsCompatHelpers {
    // Positive app-namespace tag key (top byte 0x7F >= 0x02) for cached GradientDrawable reuse
    private const val TAG_KEY_BG_DRAWABLE = 0x7F0B6D01

    internal val IDENTITY_TRANSFORMATION_METHOD: TransformationMethod = object : TransformationMethod {
        override fun getTransformation(source: CharSequence?, view: View?): CharSequence? = source
        override fun onFocusChanged(
            view: View?,
            sourceText: CharSequence?,
            focused: Boolean,
            direction: Int,
            previouslyFocusedRect: Rect?,
        ) {
            // no-op
        }
    }

    internal val CAPITALIZE_TRANSFORMATION_METHOD: TransformationMethod = object : TransformationMethod {
        override fun getTransformation(source: CharSequence?, view: View?): CharSequence? {
            if (source == null || source.isEmpty()) return source
            return capitalizeWords(source.toString())
        }

        override fun onFocusChanged(
            view: View?,
            sourceText: CharSequence?,
            focused: Boolean,
            direction: Int,
            previouslyFocusedRect: Rect?,
        ) {
            // no-op
        }
    }

    internal val UPPERCASE_TRANSFORMATION_METHOD: TransformationMethod = object : TransformationMethod {
        override fun getTransformation(source: CharSequence?, view: View?): CharSequence? {
            if (source == null || source.isEmpty()) return source
            return source.toString().uppercase(Locale.getDefault())
        }

        override fun onFocusChanged(
            view: View?,
            sourceText: CharSequence?,
            focused: Boolean,
            direction: Int,
            previouslyFocusedRect: Rect?,
        ) {
            // no-op
        }
    }

    internal val LOWERCASE_TRANSFORMATION_METHOD: TransformationMethod = object : TransformationMethod {
        override fun getTransformation(source: CharSequence?, view: View?): CharSequence? {
            if (source == null || source.isEmpty()) return source
            return source.toString().lowercase(Locale.getDefault())
        }

        override fun onFocusChanged(
            view: View?,
            sourceText: CharSequence?,
            focused: Boolean,
            direction: Int,
            previouslyFocusedRect: Rect?,
        ) {
            // no-op
        }
    }

    internal fun capitalizeWords(text: String): String {
        val sb = StringBuilder(text.length)
        var capNext = true
        for (i in text.indices) {
            val ch = text[i]
            if (ch.isWhitespace()) {
                sb.append(ch)
                capNext = true
            } else if (capNext) {
                sb.append(ch.titlecaseChar())
                capNext = false
            } else {
                sb.append(ch)
            }
        }
        return sb.toString()
    }

    /**
     * Applies background color, corner radius, border stroke, and `clipToOutline` in ONE call,
     * caching and mutating a `GradientDrawable` via View tag when borders or radii are active.
     */
    @JvmStatic
    fun applyBackgroundAndBorder(
        view: View,
        bgColor: Int,
        hasBg: Boolean,
        radiusPx: Float,
        borderPx: Float,
        borderColor: Int,
        clipToOutline: Boolean,
    ) {
        val safeRadius = if (radiusPx.isFinite() && radiusPx > 0f) radiusPx else 0f
        val safeBorder = if (borderPx.isFinite() && borderPx > 0f) borderPx else 0f
        val needsDrawable = safeRadius > 0f || safeBorder > 0f

        if (!needsDrawable) {
            if (view.getTag(TAG_KEY_BG_DRAWABLE) != null) {
                view.setTag(TAG_KEY_BG_DRAWABLE, null)
            }
            if (hasBg) {
                view.setBackgroundColor(bgColor)
            } else if (view.background != null) {
                view.background = null
            }
            if (view.clipToOutline != clipToOutline) {
                view.clipToOutline = clipToOutline
            }
            return
        }

        val existing = view.getTag(TAG_KEY_BG_DRAWABLE) as? GradientDrawable
        val gd = existing ?: GradientDrawable().also { view.setTag(TAG_KEY_BG_DRAWABLE, it) }
        gd.setColor(if (hasBg) bgColor else Color.TRANSPARENT)
        gd.cornerRadius = safeRadius
        if (safeBorder > 0f) {
            gd.setStroke(max(1, safeBorder.roundToInt()), borderColor)
        } else {
            gd.setStroke(0, 0)
        }
        if (view.background !== gd) {
            view.background = gd
        }
        if (view.clipToOutline != clipToOutline) {
            view.clipToOutline = clipToOutline
        }
    }

    /**
     * Applies standard Android `ViewGroup.MarginLayoutParams` (or `FrameLayout`/`LinearLayout`
     * params with optional `gravity > 0`) plus min width/height in ONE call.
     */
    @JvmStatic
    fun applyStandardLayoutParams(
        parent: ViewGroup,
        child: View,
        wPx: Int,
        hPx: Int,
        mL: Int,
        mT: Int,
        mR: Int,
        mB: Int,
        minW: Int,
        minH: Int,
        gravity: Int,
    ) {
        val existing = child.layoutParams
        val lp: ViewGroup.MarginLayoutParams = when {
            parent is FrameLayout && existing is FrameLayout.LayoutParams -> existing
            parent is FrameLayout -> FrameLayout.LayoutParams(wPx, hPx)
            parent is LinearLayout && existing is LinearLayout.LayoutParams -> existing
            parent is LinearLayout -> LinearLayout.LayoutParams(wPx, hPx)
            existing is ViewGroup.MarginLayoutParams -> existing
            else -> ViewGroup.MarginLayoutParams(wPx, hPx)
        }

        var changed = existing !== lp ||
            lp.width != wPx ||
            lp.height != hPx ||
            lp.leftMargin != mL ||
            lp.topMargin != mT ||
            lp.rightMargin != mR ||
            lp.bottomMargin != mB

        if (gravity > 0) {
            when (lp) {
                is FrameLayout.LayoutParams -> {
                    if (lp.gravity != gravity) {
                        lp.gravity = gravity
                        changed = true
                    }
                }
                is LinearLayout.LayoutParams -> {
                    if (lp.gravity != gravity) {
                        lp.gravity = gravity
                        changed = true
                    }
                }
                else -> {}
            }
        }

        if (changed) {
            lp.width = wPx
            lp.height = hPx
            lp.setMargins(mL, mT, mR, mB)
            child.layoutParams = lp
        }

        val safeMinW = minW.coerceAtLeast(0)
        val safeMinH = minH.coerceAtLeast(0)
        if (child.minimumWidth != safeMinW) {
            child.minimumWidth = safeMinW
        }
        if (child.minimumHeight != safeMinH) {
            child.minimumHeight = safeMinH
        }
    }

    /**
     * Reads `[scrollX, scrollY, scrollableW, scrollableH]` in pixels from a ScrollView in ONE call.
     */
    @JvmStatic
    fun getScrollMetrics(scrollView: View): IntArray {
        val sx = scrollView.scrollX
        val sy = scrollView.scrollY
        var scrollableW = 0
        var scrollableH = 0
        if (scrollView is ViewGroup && scrollView.childCount > 0) {
            val child = scrollView.getChildAt(0)
            val svW = scrollView.measuredWidth
            val chW = child.measuredWidth
            if (svW > 0 || chW > 0) {
                val innerW = (svW - scrollView.paddingLeft - scrollView.paddingRight).coerceAtLeast(0)
                scrollableW = (chW - innerW).coerceAtLeast(0)
            }
            val svH = scrollView.measuredHeight
            val chH = child.measuredHeight
            if (svH > 0 || chH > 0) {
                val innerH = (svH - scrollView.paddingTop - scrollView.paddingBottom).coerceAtLeast(0)
                scrollableH = (chH - innerH).coerceAtLeast(0)
            }
        }
        return intArrayOf(sx, sy, scrollableW, scrollableH)
    }

    /**
     * Updates only `paddingTop` on [view] in ONE call (no-op when unchanged).
     */
    @JvmStatic
    fun setTopPadding(view: View, topPx: Int) {
        val safeTop = topPx.coerceAtLeast(0)
        if (view.paddingTop != safeTop) {
            view.setPadding(view.paddingLeft, safeTop, view.paddingRight, view.paddingBottom)
        }
    }

    /**
     * Parses a JSON array of formatted spans `[{t,c,bg,fs,fw,fi,td,ff}, ...]` and applies a
     * `SpannableStringBuilder` directly onto [tv] in Kotlin (zero per-span JNI crossings).
     */
    @JvmStatic
    fun applyFormattedSpans(tv: TextView, spansJson: String) {
        if (spansJson.isEmpty()) {
            tv.text = ""
            return
        }
        try {
            val arr = JSONArray(spansJson)
            val ssb = SpannableStringBuilder()
            val count = arr.length()
            for (i in 0 until count) {
                val obj = arr.optJSONObject(i) ?: continue
                val text = obj.optString("t", "")
                if (text.isEmpty()) continue
                val start = ssb.length
                ssb.append(text)
                val end = ssb.length

                if (obj.has("c") && !obj.isNull("c")) {
                    ssb.setSpan(
                        ForegroundColorSpan(obj.optInt("c")),
                        start,
                        end,
                        Spanned.SPAN_EXCLUSIVE_EXCLUSIVE,
                    )
                }
                if (obj.has("bg") && !obj.isNull("bg")) {
                    ssb.setSpan(
                        BackgroundColorSpan(obj.optInt("bg")),
                        start,
                        end,
                        Spanned.SPAN_EXCLUSIVE_EXCLUSIVE,
                    )
                }
                if (obj.has("fs") && !obj.isNull("fs")) {
                    val fs = obj.optDouble("fs", -1.0)
                    if (fs.isFinite() && fs > 0.0) {
                        ssb.setSpan(
                            AbsoluteSizeSpan(fs.roundToInt(), true),
                            start,
                            end,
                            Spanned.SPAN_EXCLUSIVE_EXCLUSIVE,
                        )
                    }
                }

                var isBold = false
                if (obj.has("fw") && !obj.isNull("fw")) {
                    val rawFw = obj.opt("fw")
                    isBold = when (rawFw) {
                        is Boolean -> rawFw
                        is Number -> {
                            val n = rawFw.toInt()
                            n == 1 || n >= 600
                        }
                        is String -> {
                            val lower = rawFw.trim().lowercase(Locale.US)
                            lower == "bold" ||
                                lower == "semibold" ||
                                lower == "semi-bold" ||
                                lower == "extrabold" ||
                                lower == "extra-bold" ||
                                lower == "black" ||
                                (lower.toIntOrNull()?.let { it >= 600 } ?: false)
                        }
                        else -> false
                    }
                }

                var isItalic = false
                if (obj.has("fi") && !obj.isNull("fi")) {
                    val rawFi = obj.opt("fi")
                    isItalic = when (rawFi) {
                        is Boolean -> rawFi
                        is Number -> rawFi.toInt() != 0
                        is String -> rawFi.equals("italic", ignoreCase = true) ||
                            rawFi.equals("true", ignoreCase = true) ||
                            rawFi == "1"
                        else -> false
                    }
                }

                if (isBold || isItalic) {
                    val style = when {
                        isBold && isItalic -> Typeface.BOLD_ITALIC
                        isBold -> Typeface.BOLD
                        else -> Typeface.ITALIC
                    }
                    ssb.setSpan(StyleSpan(style), start, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                }

                if (obj.has("td") && !obj.isNull("td")) {
                    val rawTd = obj.opt("td")
                    var underline = false
                    var strike = false
                    when (rawTd) {
                        is Number -> {
                            val bits = rawTd.toInt()
                            underline = (bits and 1) != 0
                            strike = (bits and 2) != 0
                        }
                        is String -> {
                            underline = rawTd.contains("underline", ignoreCase = true)
                            strike = rawTd.contains("line-through", ignoreCase = true)
                        }
                        else -> {}
                    }
                    if (underline) {
                        ssb.setSpan(UnderlineSpan(), start, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                    }
                    if (strike) {
                        ssb.setSpan(StrikethroughSpan(), start, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                    }
                }

                if (obj.has("ff") && !obj.isNull("ff")) {
                    val family = obj.optString("ff", "").trim()
                    if (family.isNotEmpty()) {
                        ssb.setSpan(TypefaceSpan(family), start, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                    }
                }
            }
            tv.text = ssb
            val curTm = tv.transformationMethod
            if (curTm !== CAPITALIZE_TRANSFORMATION_METHOD &&
                curTm !== UPPERCASE_TRANSFORMATION_METHOD &&
                curTm !== LOWERCASE_TRANSFORMATION_METHOD
            ) {
                tv.transformationMethod = IDENTITY_TRANSFORMATION_METHOD
            }
        } catch (_: Throwable) {
            tv.text = spansJson
        }
    }

    /**
     * Applies a singleton Kotlin `TransformationMethod` for CSS `text-transform`
     * (`0=none`, `1=capitalize`, `2=uppercase`, `3=lowercase`), avoiding per-draw JS callbacks.
     */
    @JvmStatic
    fun applyTextTransform(tv: TextView, mode: Int) {
        val next: TransformationMethod? = when (mode) {
            1 -> CAPITALIZE_TRANSFORMATION_METHOD
            2 -> UPPERCASE_TRANSFORMATION_METHOD
            3 -> LOWERCASE_TRANSFORMATION_METHOD
            else -> null
        }
        if (tv.transformationMethod !== next) {
            tv.transformationMethod = next
        }
    }

    /**
     * Applies horizontal text alignment (`0=initial`, `1=left`, `2=center`, `3=right`)
     * preserving existing vertical gravity in ONE call.
     */
    @JvmStatic
    fun applyTextAlignment(tv: TextView, align: Int) {
        val vGravity = tv.gravity and Gravity.VERTICAL_GRAVITY_MASK
        when (align) {
            0 -> {
                tv.gravity = vGravity or Gravity.START
                tv.textAlignment = View.TEXT_ALIGNMENT_VIEW_START
            }
            2 -> {
                tv.gravity = vGravity or Gravity.CENTER_HORIZONTAL
                tv.textAlignment = View.TEXT_ALIGNMENT_CENTER
            }
            3 -> {
                tv.gravity = vGravity or Gravity.RIGHT
                tv.textAlignment = View.TEXT_ALIGNMENT_GRAVITY
            }
            else -> {
                tv.gravity = vGravity or Gravity.LEFT
                tv.textAlignment = View.TEXT_ALIGNMENT_GRAVITY
            }
        }
    }

    /**
     * Populates a `SegmentedBar` Android `TabHost` in ONE Kotlin call (clears old tabs,
     * creates indicator `TextView`s, selects `selectedIdx`, and tints text + selected tab bg).
     */
    @JvmStatic
    @Suppress("DEPRECATION")
    fun applySegmentedBarItems(
        tabHost: View,
        titles: Array<String>,
        selectedIdx: Int,
        selectedBg: Int,
        hasSelectedBg: Boolean,
        textColor: Int,
        hasTextColor: Boolean,
    ): Array<TextView> {
        val host = tabHost as? TabHost ?: return emptyArray()
        host.clearAllTabs()
        host.tabWidget?.removeAllViews()
        host.tabContentView?.removeAllViews()
        if (titles.isEmpty()) return emptyArray()

        val ctx = host.context
        val contentFactory = TabHost.TabContentFactory {
            View(ctx).apply { visibility = View.GONE }
        }
        val created = Array(titles.size) { i ->
            val tv = TextView(ctx).apply {
                text = titles[i]
                gravity = Gravity.CENTER
                if (hasTextColor) {
                    setTextColor(textColor)
                }
            }
            val spec = host.newTabSpec(i.toString())
            spec.setIndicator(tv)
            spec.setContent(contentFactory)
            host.addTab(spec)
            tv
        }

        val targetIdx = if (selectedIdx in titles.indices) selectedIdx else 0
        host.currentTab = targetIdx

        if (hasSelectedBg) {
            val tabView = host.tabWidget?.getChildTabViewAt(targetIdx)
            if (tabView != null) {
                val bg = tabView.background
                if (bg != null) {
                    val mutated = bg.constantState?.newDrawable(tabView.resources)?.mutate() ?: bg.mutate()
                    mutated.colorFilter = PorterDuffColorFilter(selectedBg, PorterDuff.Mode.SRC_IN)
                    tabView.background = mutated
                } else {
                    tabView.setBackgroundColor(selectedBg)
                }
            }
        }
        return created
    }

    /**
     * Attaches a SAB node's native Android `View` directly into a `ListView` row [wrapper]
     * inside Kotlin with ZERO V8 Java proxy allocation, synchronizing stored SAB layout params.
     */
    @JvmStatic
    fun bindListRowByNodeId(
        runtime: NsAndroidRuntime,
        wrapper: ViewGroup,
        nodeId: Int,
    ): Boolean {
        if (nodeId == 0) return false
        val childView = runtime.getNativeView(nodeId) ?: return false
        if (childView === wrapper) return false
        if (wrapper.childCount == 1 && wrapper.getChildAt(0) === childView) {
            runtime.syncNodeLayoutParams(nodeId)
            return true
        }
        val existingParent = childView.parent
        if (existingParent is ViewGroup && existingParent !== wrapper) {
            existingParent.removeView(childView)
        }
        if (wrapper.childCount > 0) {
            wrapper.removeAllViews()
        }
        wrapper.addView(childView)
        runtime.syncNodeLayoutParams(nodeId)
        return true
    }
}
