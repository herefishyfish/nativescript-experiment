package org.nativescript.experiment.standard

import android.annotation.SuppressLint
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.PorterDuff
import android.os.Build
import android.text.InputFilter
import android.text.InputType
import android.text.Spanned
import android.text.TextUtils
import android.text.method.PasswordTransformationMethod
import android.util.Base64
import android.util.Log
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.ImageView
import android.widget.SeekBar
import android.widget.TextView
import androidx.appcompat.content.res.AppCompatResources
import androidx.appcompat.widget.SwitchCompat
import org.nativescript.experiment.NsAndroidRuntime
import org.nativescript.experiment.NsFormattedTextHelper
import org.nativescript.experiment.NsHttpBytesCallback
import org.nativescript.experiment.NsHttpHelper
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * Widget property/string dispatch, rich formatted spans, form controls (EditText, SwitchCompat,
 * SeekBar), and image loading for [NsStandardUniversalAdapter].
 */
internal fun NsStandardUniversalAdapter.applyUniversalWidgetProp(
    rec: UniversalNodeRecord,
    opcode: Int,
    propId: Int,
    arg0: Int,
    inBatch: Boolean,
) {
    val d = host.getDensity()
    when (opcode and 0xFF) {
        NsAndroidRuntime.OP_WIDGET_VIEW -> {
            applyUniversalViewNumericStyleProp(rec, propId, arg0, d, inBatch)
        }
        NsAndroidRuntime.OP_WIDGET_SCROLL -> {
            // Legacy ScrollView orientation sends propId=1 with arg0=0|1|2;
            // borderRadius sends IEEE-754 float bits (0 or >= 0x38000000).
            if (propId == 1 && (arg0 == 1 || arg0 == 2)) {
                applyUniversalScrollOrientation(rec, horizontal = true, inBatch = inBatch)
            } else if (propId == 1 && arg0 == 0 && rec.scrollHorizontal) {
                applyUniversalScrollOrientation(rec, horizontal = false, inBatch = inBatch)
            } else {
                applyUniversalViewNumericStyleProp(rec, propId, arg0, d, inBatch)
            }
        }
        NsAndroidRuntime.OP_WIDGET_TEXT, NsAndroidRuntime.OP_WIDGET_BUTTON -> {
            val tv = rec.view as? TextView ?: return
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
                    markDirty(rec, NsStandardUniversalAdapter.DIRTY_FONT, inBatch)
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
            val img = rec.view as? ImageView ?: return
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
            applyUniversalControlWidgetProp(rec, opcode and 0xFF, propId, arg0)
        }
    }
}

private fun NsStandardUniversalAdapter.applyUniversalViewNumericStyleProp(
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
            markDirty(rec, NsStandardUniversalAdapter.DIRTY_BG, inBatch)
        }
        2 -> { // BORDER_WIDTH (f32 dp)
            layoutDirty = true
            val px = toUniversalBorderPx(Float.fromBits(arg0), d)
            rec.borderLeftPx = px
            rec.borderTopPx = px
            rec.borderRightPx = px
            rec.borderBottomPx = px
            markDirty(
                rec,
                NsStandardUniversalAdapter.DIRTY_BG or NsStandardUniversalAdapter.DIRTY_PADDING,
                inBatch,
            )
        }
        3 -> { // BORDER_COLOR (0xRRGGBBAA)
            rec.borderColorArgb = NsAndroidRuntime.rgbaToAndroidColor(arg0)
            markDirty(rec, NsStandardUniversalAdapter.DIRTY_BG, inBatch)
        }
    }
}

internal fun NsStandardUniversalAdapter.applyUniversalWidgetStr(
    rec: UniversalNodeRecord,
    opcode: Int,
    nodeId: Int,
    propId: Int,
    value: String,
    inBatch: Boolean,
) {
    val op = opcode and 0xFF
    if ((op == NsAndroidRuntime.OP_WIDGET_TEXT || op == NsAndroidRuntime.OP_WIDGET_BUTTON) &&
        propId == NsAndroidRuntime.TEXT_PROP_FORMATTED_SPANS
    ) {
        applyUniversalFormattedSpans(rec, value)
        return
    }
    if (propId >= NsAndroidRuntime.STR_PROP_GRID_TEMPLATE_COLUMNS &&
        propId <= NsAndroidRuntime.STR_PROP_GRID_AUTO_COLUMNS
    ) {
        applyUniversalStringStyleProp(rec, propId, value, inBatch)
        return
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
                    applyUniversalImageSrc(rec, img, value)
                }
            }
        }
        NsAndroidRuntime.OP_WIDGET_INPUT -> {
            applyUniversalControlWidgetStr(rec, propId, value)
        }
    }
}

@SuppressLint("ClickableViewAccessibility")
private fun NsStandardUniversalAdapter.applyUniversalFormattedSpans(
    rec: UniversalNodeRecord,
    spansJson: String,
) {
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

private fun applyUniversalInputType(
    rec: UniversalNodeRecord,
    et: EditText,
    keyboardType: Int,
    secure: Boolean,
) {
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

internal fun applyUniversalSwitchColors(sw: SwitchCompat, onColor: Int, offColor: Int) {
    val states = arrayOf(
        intArrayOf(android.R.attr.state_checked),
        intArrayOf(-android.R.attr.state_checked),
    )
    val trackOn = Color.argb(128, Color.red(onColor), Color.green(onColor), Color.blue(onColor))
    val trackOff = Color.argb(150, Color.red(offColor), Color.green(offColor), Color.blue(offColor))
    sw.thumbTintList = ColorStateList(states, intArrayOf(onColor, 0xFFE2E8F0.toInt()))
    sw.trackTintList = ColorStateList(states, intArrayOf(trackOn, trackOff))
}

internal fun syncUniversalSeekBarRangeAndValue(rec: UniversalNodeRecord, sb: SeekBar) {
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

private fun applyUniversalControlWidgetProp(
    rec: UniversalNodeRecord,
    op: Int,
    propId: Int,
    arg0: Int,
) {
    when (op) {
        NsAndroidRuntime.OP_WIDGET_INPUT -> {
            val et = rec.view as? EditText ?: return
            when (propId) {
                NsStandardUniversalAdapter.INPUT_PROP_KEYBOARD_TYPE -> {
                    rec.inputKeyboardType = arg0
                    applyUniversalInputType(rec, et, rec.inputKeyboardType, rec.inputSecure)
                }
                NsStandardUniversalAdapter.INPUT_PROP_SECURE -> {
                    rec.inputSecure = arg0 != 0
                    applyUniversalInputType(rec, et, rec.inputKeyboardType, rec.inputSecure)
                }
                NsStandardUniversalAdapter.INPUT_PROP_EDITABLE -> {
                    val editable = arg0 != 0
                    et.isEnabled = editable
                    et.isFocusable = editable
                    et.isFocusableInTouchMode = editable
                    et.alpha = if (editable) rec.baseOpacity else (rec.baseOpacity * 0.55f)
                }
                NsStandardUniversalAdapter.INPUT_PROP_MAX_LENGTH -> {
                    et.filters = if (arg0 > 0) arrayOf(InputFilter.LengthFilter(arg0)) else emptyArray()
                }
                NsStandardUniversalAdapter.INPUT_PROP_FOCUS -> {
                    val imm = et.context.getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager
                    if (arg0 != 0) {
                        et.requestFocus()
                        imm?.showSoftInput(et, InputMethodManager.SHOW_IMPLICIT)
                    } else {
                        et.clearFocus()
                        imm?.hideSoftInputFromWindow(et.windowToken, 0)
                    }
                }
                NsStandardUniversalAdapter.INPUT_PROP_FONT_SIZE -> {
                    et.setTextSize(TypedValue.COMPLEX_UNIT_DIP, Float.fromBits(arg0).coerceAtLeast(1f))
                }
                NsStandardUniversalAdapter.INPUT_PROP_COLOR -> {
                    et.setTextColor(NsAndroidRuntime.rgbaToAndroidColor(arg0))
                }
                NsStandardUniversalAdapter.INPUT_PROP_HINT_COLOR -> {
                    et.setHintTextColor(NsAndroidRuntime.rgbaToAndroidColor(arg0))
                }
            }
        }
        NsAndroidRuntime.OP_WIDGET_SWITCH -> {
            val sw = rec.view as? SwitchCompat ?: return
            when (propId) {
                NsStandardUniversalAdapter.SWITCH_PROP_CHECKED -> {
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
                NsStandardUniversalAdapter.SWITCH_PROP_ENABLED -> {
                    val enabled = arg0 != 0
                    sw.isEnabled = enabled
                    sw.alpha = if (enabled) rec.baseOpacity else (rec.baseOpacity * 0.45f)
                }
                NsStandardUniversalAdapter.SWITCH_PROP_COLOR -> {
                    rec.switchOnColor = NsAndroidRuntime.rgbaToAndroidColor(arg0)
                    applyUniversalSwitchColors(sw, rec.switchOnColor, rec.switchOffColor)
                }
                NsStandardUniversalAdapter.SWITCH_PROP_OFF_COLOR -> {
                    rec.switchOffColor = NsAndroidRuntime.rgbaToAndroidColor(arg0)
                    applyUniversalSwitchColors(sw, rec.switchOnColor, rec.switchOffColor)
                }
            }
        }
        NsAndroidRuntime.OP_WIDGET_SLIDER -> {
            val sb = rec.view as? SeekBar ?: return
            when (propId) {
                NsStandardUniversalAdapter.SLIDER_PROP_VALUE -> {
                    val v = Float.fromBits(arg0)
                    if (v.isFinite()) {
                        rec.sliderValue = v
                        syncUniversalSeekBarRangeAndValue(rec, sb)
                    }
                }
                NsStandardUniversalAdapter.SLIDER_PROP_MIN_VALUE -> {
                    val v = Float.fromBits(arg0)
                    if (v.isFinite()) {
                        rec.sliderMin = v
                        syncUniversalSeekBarRangeAndValue(rec, sb)
                    }
                }
                NsStandardUniversalAdapter.SLIDER_PROP_MAX_VALUE -> {
                    val v = Float.fromBits(arg0)
                    if (v.isFinite()) {
                        rec.sliderMax = v
                        syncUniversalSeekBarRangeAndValue(rec, sb)
                    }
                }
                NsStandardUniversalAdapter.SLIDER_PROP_STEP -> {
                    val v = Float.fromBits(arg0)
                    if (v.isFinite()) {
                        rec.sliderStep = v.coerceAtLeast(0f)
                        syncUniversalSeekBarRangeAndValue(rec, sb)
                    }
                }
                NsStandardUniversalAdapter.SLIDER_PROP_ENABLED -> {
                    val enabled = arg0 != 0
                    sb.isEnabled = enabled
                    sb.alpha = if (enabled) rec.baseOpacity else (rec.baseOpacity * 0.45f)
                }
                NsStandardUniversalAdapter.SLIDER_PROP_COLOR -> {
                    val tint = ColorStateList.valueOf(NsAndroidRuntime.rgbaToAndroidColor(arg0))
                    sb.progressTintList = tint
                    sb.thumbTintList = tint
                }
                NsStandardUniversalAdapter.SLIDER_PROP_TRACK_COLOR -> {
                    sb.progressBackgroundTintList = ColorStateList.valueOf(
                        NsAndroidRuntime.rgbaToAndroidColor(arg0),
                    )
                }
            }
        }
    }
}

private fun applyUniversalControlWidgetStr(rec: UniversalNodeRecord, propId: Int, value: String) {
    val et = rec.view as? EditText ?: return
    when (propId) {
        NsStandardUniversalAdapter.INPUT_PROP_TEXT -> {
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
        NsStandardUniversalAdapter.INPUT_PROP_HINT -> et.hint = value
    }
}

private fun NsStandardUniversalAdapter.applyUniversalImageSrc(
    rec: UniversalNodeRecord,
    img: ImageView,
    src: String,
) {
    val trimmed = src.trim()
    if (trimmed.isEmpty()) {
        img.setImageDrawable(null)
        return
    }
    if (trimmed.startsWith("res://")) {
        val resName = trimmed.removePrefix("res://")
        val ctx = img.context
        val cacheKey = "${ctx.packageName}:$resName"
        val resId = NsStandardUniversalAdapter.resIdCache.getOrPut(cacheKey) {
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
