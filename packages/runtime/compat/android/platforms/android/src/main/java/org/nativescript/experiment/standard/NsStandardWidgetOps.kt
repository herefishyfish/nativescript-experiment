package org.nativescript.experiment.standard

import android.content.res.ColorStateList
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.Typeface
import android.os.Build
import android.text.InputFilter
import android.text.InputType
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.TextUtils
import android.text.method.PasswordTransformationMethod
import android.text.style.AbsoluteSizeSpan
import android.text.style.ForegroundColorSpan
import android.text.style.StyleSpan
import android.util.Base64
import android.util.TypedValue
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.SeekBar
import android.widget.TextView
import androidx.appcompat.content.res.AppCompatResources
import androidx.appcompat.widget.SearchView
import androidx.appcompat.widget.SwitchCompat
import org.json.JSONArray
import org.nativescript.experiment.NsGridLayout
import org.nativescript.experiment.NsHorizontalScrollView
import org.nativescript.experiment.NsHttpHelper
import org.nativescript.experiment.NsLegacyLayoutParams
import org.nativescript.experiment.NsVerticalScrollView
import kotlin.math.abs
import kotlin.math.roundToInt

@Volatile
private var standardGlideLookupDone = false
private var standardGlideWithViewMethod: java.lang.reflect.Method? = null
private var standardGlideClearViewMethod: java.lang.reflect.Method? = null

internal fun NsStandardBackend.applyStandardWidgetProp(
    rec: StandardNodeRecord,
    propId: Int,
    arg0: Int,
    arg1: Int,
    inBatch: Boolean,
) {
    when (propId) {
        NsStandardBackend.WPROP_TEXT_COLOR -> {
            val tv = (rec.view as? TextView)
                ?: if (rec.widgetOpcode == NsStandardBackend.OP_SEARCH_BAR) getStandardSearchTextView(rec) else null
            tv?.setTextColor(arg0)
        }
        NsStandardBackend.WPROP_FONT_SIZE -> {
            val sizeDip = Float.fromBits(arg0)
            if (sizeDip.isFinite() && sizeDip > 0f) {
                val tv = (rec.view as? TextView)
                    ?: if (rec.widgetOpcode == NsStandardBackend.OP_SEARCH_BAR) getStandardSearchTextView(rec) else null
                tv?.setTextSize(TypedValue.COMPLEX_UNIT_DIP, sizeDip)
            }
        }
        NsStandardBackend.WPROP_FONT_WEIGHT -> {
            rec.fontBold = arg0 == 1 || arg0 >= 600
            markDirty(rec, NsStandardBackend.DIRTY_FONT, inBatch)
        }
        NsStandardBackend.WPROP_FONT_STYLE -> {
            rec.fontItalic = arg0 == 1
            markDirty(rec, NsStandardBackend.DIRTY_FONT, inBatch)
        }
        NsStandardBackend.WPROP_TEXT_ALIGNMENT -> {
            val tv = rec.view as? TextView ?: return
            NsCompatHelpers.applyTextAlignment(tv, arg0)
        }
        NsStandardBackend.WPROP_TEXT_WRAP -> {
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
        NsStandardBackend.WPROP_MAX_LINES -> {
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
        NsStandardBackend.WPROP_TAP_ENABLED -> {
            applyStandardTapEnabled(rec, arg0 != 0)
        }
        NsStandardBackend.WPROP_LETTER_SPACING -> {
            val tv = rec.view as? TextView ?: return
            val ls = Float.fromBits(arg0)
            if (ls.isFinite()) {
                tv.letterSpacing = ls
            }
        }
        NsStandardBackend.WPROP_LINE_HEIGHT -> {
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
        NsStandardBackend.WPROP_TEXT_DECORATION -> {
            val tv = rec.view as? TextView ?: return
            var flags = tv.paintFlags and (Paint.UNDERLINE_TEXT_FLAG or Paint.STRIKE_THRU_TEXT_FLAG).inv()
            if ((arg0 and 1) != 0) flags = flags or Paint.UNDERLINE_TEXT_FLAG
            if ((arg0 and 2) != 0) flags = flags or Paint.STRIKE_THRU_TEXT_FLAG
            tv.paintFlags = flags
        }
        NsStandardBackend.WPROP_TEXT_TRANSFORM -> {
            rec.textTransform = arg0
            val tv = rec.view as? TextView ?: return
            if (!rec.inputSecure) {
                NsCompatHelpers.applyTextTransform(tv, arg0)
            }
        }
        NsStandardBackend.WPROP_SCROLL_ORIENTATION -> {
            applyStandardScrollOrientation(rec, arg0, inBatch)
        }
        NsStandardBackend.WPROP_IMAGE_STRETCH -> {
            val img = rec.view as? ImageView ?: return
            img.scaleType = when (arg0) {
                0 -> ImageView.ScaleType.MATRIX
                2 -> ImageView.ScaleType.CENTER_CROP
                3 -> ImageView.ScaleType.FIT_XY
                else -> ImageView.ScaleType.FIT_CENTER
            }
        }
        NsStandardBackend.WPROP_IMAGE_TINT_COLOR -> {
            val img = rec.view as? ImageView ?: return
            if (arg0 == 0) {
                img.clearColorFilter()
            } else {
                img.setColorFilter(arg0, PorterDuff.Mode.SRC_IN)
            }
        }
        NsStandardBackend.WPROP_SCROLL_BAR_VISIBLE -> {
            val show = arg0 != 0
            rec.scrollBarIndicatorVisible = show
            rec.view.isVerticalScrollBarEnabled = show
            rec.view.isHorizontalScrollBarEnabled = show
        }
        NsStandardBackend.WPROP_INCLUDE_FONT_PADDING -> {
            (rec.view as? TextView)?.includeFontPadding = arg0 != 0
        }
        NsStandardBackend.WPROP_LINE_SPACING_EXTRA -> {
            val tv = rec.view as? TextView ?: return
            val extraDp = Float.fromBits(arg0)
            if (extraDp.isFinite() && extraDp > 0f) {
                tv.setLineSpacing(extraDp * host.getDensity(), 1.0f)
            } else {
                tv.setLineSpacing(0f, 1.0f)
            }
        }
        NsStandardBackend.WPROP_ELLIPSIZE -> {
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
        NsStandardBackend.WPROP_HINT_COLOR -> {
            val tv = (rec.view as? TextView)
                ?: if (rec.widgetOpcode == NsStandardBackend.OP_SEARCH_BAR) getStandardSearchTextView(rec) else null
            tv?.setHintTextColor(arg0)
        }
        NsStandardBackend.WPROP_SECURE -> {
            rec.inputSecure = arg0 != 0
            val et = rec.view as? EditText ?: return
            applyStandardInputType(rec, et)
        }
        NsStandardBackend.WPROP_KEYBOARD_TYPE -> {
            rec.inputKeyboardType = arg0
            val et = rec.view as? EditText ?: return
            applyStandardInputType(rec, et)
        }
        NsStandardBackend.WPROP_EDITABLE -> {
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
        NsStandardBackend.WPROP_MAX_LENGTH -> {
            val et = rec.view as? EditText ?: return
            et.filters = if (arg0 > 0) arrayOf(InputFilter.LengthFilter(arg0)) else emptyArray()
        }
        NsStandardBackend.WPROP_RETURN_KEY_TYPE -> {
            val et = rec.view as? EditText ?: return
            et.imeOptions = when (arg0) {
                1 -> EditorInfo.IME_ACTION_NEXT
                2 -> EditorInfo.IME_ACTION_GO
                3 -> EditorInfo.IME_ACTION_SEARCH
                4 -> EditorInfo.IME_ACTION_SEND
                else -> EditorInfo.IME_ACTION_DONE
            }
        }
        NsStandardBackend.WPROP_CHECKED -> {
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
        NsStandardBackend.WPROP_OFF_BACKGROUND_COLOR -> {
            val sw = rec.view as? SwitchCompat ?: return
            rec.switchOffColor = arg0
            rec.hasSwitchOffColor = true
            applyStandardSwitchColors(rec, sw)
        }
        NsStandardBackend.WPROP_SLIDER_VALUE -> {
            val v = Float.fromBits(arg0)
            if (!v.isFinite()) return
            when (val view = rec.view) {
                is SeekBar -> {
                    rec.sliderValue = v
                    syncStandardSeekBar(rec, view)
                }
                is ProgressBar -> {
                    val next = v.roundToInt().coerceIn(0, view.max)
                    if (view.progress != next) view.progress = next
                }
            }
        }
        NsStandardBackend.WPROP_SLIDER_MIN -> {
            val v = Float.fromBits(arg0)
            if (!v.isFinite()) return
            val sb = rec.view as? SeekBar ?: return
            rec.sliderMin = v
            syncStandardSeekBar(rec, sb)
        }
        NsStandardBackend.WPROP_SLIDER_MAX -> {
            val v = Float.fromBits(arg0)
            if (!v.isFinite()) return
            when (val view = rec.view) {
                is SeekBar -> {
                    rec.sliderMax = v
                    syncStandardSeekBar(rec, view)
                }
                is ProgressBar -> {
                    val nextMax = v.roundToInt().coerceAtLeast(0)
                    if (view.max != nextMax) view.max = nextMax
                }
            }
        }
        NsStandardBackend.WPROP_BUSY -> {
            val busy = arg0 != 0
            rec.view.visibility = if (busy) View.VISIBLE else View.INVISIBLE
        }
        NsStandardBackend.WPROP_SCROLL_LISTENER_ENABLED -> {
            val enabled = arg0 != 0
            if (rec.scrollListenerEnabled != enabled) {
                rec.scrollListenerEnabled = enabled
                attachStandardScrollListener(rec, rec.view)
            }
        }
        NsStandardBackend.WPROP_SCROLL_TO -> {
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
        NsStandardBackend.WPROP_TEXT_FIELD_BG_COLOR -> {
            if (rec.widgetOpcode == NsStandardBackend.OP_SEARCH_BAR) {
                getStandardSearchTextView(rec)?.setBackgroundColor(arg0)
            }
        }
        NsStandardBackend.WPROP_COLOR_TINT -> {
            when (val view = rec.view) {
                is SwitchCompat -> {
                    rec.switchOnColor = arg0
                    rec.hasSwitchOnColor = true
                    applyStandardSwitchColors(rec, view)
                }
                is SeekBar -> {
                    val csl = ColorStateList.valueOf(arg0)
                    view.progressTintList = csl
                    view.thumbTintList = csl
                }
                is ProgressBar -> {
                    val csl = ColorStateList.valueOf(arg0)
                    if (rec.widgetOpcode == NsStandardBackend.OP_ACTIVITY_INDICATOR) {
                        view.indeterminateTintList = csl
                    } else {
                        view.progressTintList = csl
                    }
                }
            }
        }
        // 2-arg layout props routed via WIDGET_PROP so arg1 is preserved through ns_kernel.c
        NsStandardBackend.PROP_BORDER_COLOR -> {
            applyStandardBorderColor(rec, arg0, arg1, inBatch)
        }
        NsStandardBackend.PROP_GRID_ROW_COL_PACKED -> {
            rec.hasGridCell = true
            rec.gridRow = arg0 and 0xFFFF
            rec.gridCol = (arg0 ushr 16) and 0xFFFF
            val rSpan = arg1 and 0xFFFF
            val cSpan = (arg1 ushr 16) and 0xFFFF
            rec.gridRowSpan = if (rSpan > 0) rSpan else 1
            rec.gridColSpan = if (cSpan > 0) cSpan else 1
            markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
        }
    }
}

internal fun NsStandardBackend.applyStandardWidgetStr(
    rec: StandardNodeRecord,
    propId: Int,
    value: String,
    inBatch: Boolean,
) {
    when (propId) {
        NsStandardBackend.WPROP_TEXT -> {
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
        NsStandardBackend.WPROP_FORMATTED_TEXT -> {
            if (rec.rawText == value) return
            rec.rawText = value
            val tv = rec.view as? TextView
            if (tv != null) {
                rec.suppressEvents = true
                try {
                    tv.text = buildStandardFormattedText(value)
                    tv.transformationMethod = NsCompatHelpers.IDENTITY_TRANSFORMATION_METHOD
                } finally {
                    rec.suppressEvents = false
                }
            }
        }
        NsStandardBackend.WPROP_FORMATTED_SPANS_JSON -> {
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
        NsStandardBackend.WPROP_HINT -> {
            when (val v = rec.view) {
                is TextView -> v.hint = value
                is SearchView -> v.queryHint = value
            }
        }
        NsStandardBackend.WPROP_GRID_ROWS_SPEC -> {
            (rec.view as? NsGridLayout)?.setRows(value)
        }
        NsStandardBackend.WPROP_GRID_COLS_SPEC -> {
            (rec.view as? NsGridLayout)?.setColumns(value)
        }
        NsStandardBackend.WPROP_FONT_FAMILY -> {
            rec.fontFamily = value.ifEmpty { null }
            markDirty(rec, NsStandardBackend.DIRTY_FONT, inBatch)
        }
        NsStandardBackend.WPROP_IMAGE_SRC -> {
            if (rec.lastImageSrc == value) return
            rec.lastImageSrc = value
            markDirty(rec, NsStandardBackend.DIRTY_IMAGE, inBatch)
        }
    }
}

private fun applyStandardInputType(rec: StandardNodeRecord, et: EditText) {
    val selStart = et.selectionStart.coerceAtLeast(0)
    val selEnd = et.selectionEnd.coerceAtLeast(selStart)
    val isMultiLine = rec.widgetOpcode == NsStandardBackend.OP_TEXT_VIEW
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

private fun applyStandardSwitchColors(rec: StandardNodeRecord, sw: SwitchCompat) {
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

private fun syncStandardSeekBar(rec: StandardNodeRecord, sb: SeekBar) {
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

private fun getStandardSearchTextView(rec: StandardNodeRecord): TextView? {
    if (rec.searchedTextViewLookupDone) return rec.cachedSearchTextView
    rec.searchedTextViewLookupDone = true
    val sv = rec.view as? SearchView ?: return null
    val ctx = sv.context
    val res = ctx.resources
    var id = res.getIdentifier("search_src_text", "id", ctx.packageName)
    if (id == 0) {
        id = res.getIdentifier("search_src_text", "id", "android")
    }
    val found = if (id != 0) sv.findViewById<TextView>(id) else findStandardFirstTextView(sv)
    rec.cachedSearchTextView = found
    return found
}

private fun findStandardFirstTextView(group: ViewGroup): TextView? {
    for (i in 0 until group.childCount) {
        val child = group.getChildAt(i)
        if (child is EditText) return child
        if (child is ViewGroup) {
            val found = findStandardFirstTextView(child)
            if (found != null) return found
        }
    }
    return null
}

private fun NsStandardBackend.attachStandardScrollListener(rec: StandardNodeRecord, view: View) {
    if (rec.scrollListenerEnabled) {
        view.setOnScrollChangeListener { _, scrollX, scrollY, _, _ ->
            host.emitNodeValueEvent(rec.nodeId, "scroll", "$scrollX,$scrollY")
        }
    } else {
        view.setOnScrollChangeListener(null)
    }
}

private fun buildStandardFormattedText(value: String): CharSequence {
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

/**
 * Reflection-only Glide clear for drop-in hosts where third-party plugins may have
 * scheduled a Glide request on a recycled `ImageView`, keeping zero compile/runtime
 * Glide dependency in `--backend=standard` builds.
 */
internal fun tryClearStandardOptionalGlide(img: ImageView) {
    if (!standardGlideLookupDone) {
        standardGlideLookupDone = true
        try {
            val glideCls = Class.forName("com.bumptech.glide.Glide")
            val withMethod = glideCls.getMethod("with", View::class.java)
            val rmCls = withMethod.returnType
            val clearMethod = rmCls.getMethod("clear", View::class.java)
            standardGlideWithViewMethod = withMethod
            standardGlideClearViewMethod = clearMethod
        } catch (_: Throwable) {
            // Glide not on classpath (expected for pure --backend=standard).
        }
    }
    val withMethod = standardGlideWithViewMethod ?: return
    val clearMethod = standardGlideClearViewMethod ?: return
    try {
        val requestManager = withMethod.invoke(null, img) ?: return
        clearMethod.invoke(requestManager, img)
    } catch (_: Throwable) {
        // Ignore if Activity/Context is already destroyed during recycle.
    }
}

internal fun applyStandardImageSrc(
    img: ImageView,
    src: String,
    hintWidthPx: Int = 0,
    hintHeightPx: Int = 0,
) {
    val trimmed = src.trim()
    if (trimmed.isEmpty()) {
        NsHttpHelper.cancelImageLoad(img)
        tryClearStandardOptionalGlide(img)
        img.setImageDrawable(null)
        return
    }
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
        NsHttpHelper.loadImageInto(img, trimmed, hintWidthPx, hintHeightPx)
        return
    }
    NsHttpHelper.cancelImageLoad(img)
    tryClearStandardOptionalGlide(img)
    if (trimmed.startsWith("res://")) {
        val resName = trimmed.removePrefix("res://")
        val ctx = img.context
        val cacheKey = "${ctx.packageName}:$resName"
        val resId = NsStandardBackend.resIdCache.getOrPut(cacheKey) {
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

internal fun NsStandardBackend.applyStandardScrollOrientation(
    rec: StandardNodeRecord,
    orientation: Int,
    inBatch: Boolean,
) {
    if (rec.widgetOpcode != NsStandardBackend.OP_SCROLL_VIEW) return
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
        attachStandardScrollListener(rec, newGroup)
    }
    swapStandardNodeView(rec, oldGroup, newGroup, inBatch)
    if (child != null) {
        newGroup.addView(child)
        val childRec = nodes[child.id]
        if (childRec != null) {
            markDirty(childRec, NsStandardBackend.DIRTY_LP, inBatch)
        }
    }
    markDirty(rec, NsStandardBackend.DIRTY_PADDING or NsStandardBackend.DIRTY_BG, inBatch)
}
