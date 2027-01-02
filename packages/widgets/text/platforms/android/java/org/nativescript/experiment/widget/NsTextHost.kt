package org.nativescript.experiment.widget

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.TextView
import kotlin.math.roundToInt

/**
 * Thin Android TextView host shell for `@ns-experiment/widget-text` (opcode 0xA1),
 * including an intrinsic text measurement helper for swappable layout engines.
 */
open class NsTextHost(context: Context) : TextView(context) {
    companion object {
        const val WIDGET_OPCODE: Int = 0xA1
        const val PROP_TEXT: Int = 1
        const val PROP_FONT_SIZE: Int = 2
        const val PROP_COLOR: Int = 3
        const val PROP_TEXT_ALIGN: Int = 4
        const val PROP_MAX_LINES: Int = 5
        const val PROP_BOLD: Int = 6

        const val TEXT_ALIGN_LEFT: Int = 0
        const val TEXT_ALIGN_CENTER: Int = 1
        const val TEXT_ALIGN_RIGHT: Int = 2

        /** Converts packed 0xRRGGBBAA into Android 0xAARRGGBB ColorInt. */
        fun rgbaToAndroidColor(rgba: Int): Int {
            val r = (rgba ushr 24) and 0xFF
            val g = (rgba ushr 16) and 0xFF
            val b = (rgba ushr 8) and 0xFF
            val a = rgba and 0xFF
            return Color.argb(a, r, g, b)
        }
    }

    var frameLeftPx: Int = 0
        private set
    var frameTopPx: Int = 0
        private set
    var frameWidthPx: Int = 0
        private set
    var frameHeightPx: Int = 0
        private set

    init {
        gravity = Gravity.START or Gravity.CENTER_VERTICAL
        includeFontPadding = false
    }

    /** Applies a layout rect computed by the swappable layout engine (in dp), scaled to physical pixels. */
    fun applyFrame(x: Float, y: Float, width: Float, height: Float) {
        val d = resources.displayMetrics.density
        val leftPx = (x * d).roundToInt()
        val topPx = (y * d).roundToInt()
        val wPx = (width.coerceAtLeast(0f) * d).roundToInt()
        val hPx = (height.coerceAtLeast(0f) * d).roundToInt()

        frameLeftPx = leftPx
        frameTopPx = topPx
        frameWidthPx = wPx
        frameHeightPx = hPx

        val targetGravity = Gravity.TOP or Gravity.START
        val existingLp = layoutParams as? FrameLayout.LayoutParams
        if (existingLp == null) {
            layoutParams = FrameLayout.LayoutParams(wPx, hPx).apply {
                leftMargin = leftPx
                topMargin = topPx
                gravity = targetGravity
            }
        } else if (
            existingLp.width != wPx ||
            existingLp.height != hPx ||
            existingLp.leftMargin != leftPx ||
            existingLp.topMargin != topPx ||
            existingLp.gravity != targetGravity
        ) {
            existingLp.width = wPx
            existingLp.height = hPx
            existingLp.leftMargin = leftPx
            existingLp.topMargin = topPx
            existingLp.gravity = targetGravity
            layoutParams = existingLp
        }

        val widthSpec = View.MeasureSpec.makeMeasureSpec(wPx, View.MeasureSpec.EXACTLY)
        val heightSpec = View.MeasureSpec.makeMeasureSpec(hPx, View.MeasureSpec.EXACTLY)
        measure(widthSpec, heightSpec)
        layout(leftPx, topPx, leftPx + wPx, topPx + hPx)
    }

    /**
     * Measures intrinsic text dimensions within optional constraints (`NaN` or
     * negative values mean unconstrained), returning `(widthPx, heightPx)`.
     */
    fun measureIntrinsic(maxWidthPx: Float, maxHeightPx: Float): Pair<Float, Float> {
        val widthSpec = if (maxWidthPx.isFinite() && maxWidthPx >= 0f) {
            View.MeasureSpec.makeMeasureSpec(maxWidthPx.roundToInt(), View.MeasureSpec.AT_MOST)
        } else {
            View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
        }
        val heightSpec = if (maxHeightPx.isFinite() && maxHeightPx >= 0f) {
            View.MeasureSpec.makeMeasureSpec(maxHeightPx.roundToInt(), View.MeasureSpec.AT_MOST)
        } else {
            View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
        }
        measure(widthSpec, heightSpec)
        return Pair(measuredWidth.toFloat(), measuredHeight.toFloat())
    }

    fun setTextContent(value: String) {
        text = value
    }

    fun setFontSizeSp(sizeSp: Float) {
        setTextSize(TypedValue.COMPLEX_UNIT_SP, sizeSp.coerceAtLeast(1f))
    }

    fun setTextColorRgba(rgba: Int) {
        setTextColor(rgbaToAndroidColor(rgba))
    }

    fun setTextAlignMode(align: Int) {
        gravity = when (align) {
            TEXT_ALIGN_CENTER -> Gravity.CENTER
            TEXT_ALIGN_RIGHT -> Gravity.END or Gravity.CENTER_VERTICAL
            else -> Gravity.START or Gravity.CENTER_VERTICAL
        }
    }

    fun setMaxLinesCount(lines: Int) {
        if (lines <= 0) {
            maxLines = Int.MAX_VALUE
            ellipsize = null
        } else {
            maxLines = lines
            ellipsize = TextUtils.TruncateAt.END
        }
    }

    fun setBold(bold: Boolean) {
        setTypeface(Typeface.DEFAULT, if (bold) Typeface.BOLD else Typeface.NORMAL)
    }

    /** Dispatches a binary numeric widget property slot from the C micro-kernel. */
    fun dispatchWidgetProp(propId: Int, arg0: Int, @Suppress("UNUSED_PARAMETER") arg1: Int = 0) {
        when (propId) {
            PROP_FONT_SIZE -> setFontSizeSp(Float.fromBits(arg0))
            PROP_COLOR -> setTextColorRgba(arg0)
            PROP_TEXT_ALIGN -> setTextAlignMode(arg0)
            PROP_MAX_LINES -> setMaxLinesCount(arg0)
            PROP_BOLD -> setBold(arg0 != 0)
        }
    }

    /** Dispatches a UTF-8 slab string property slot from the C micro-kernel. */
    fun dispatchWidgetStringProp(propId: Int, value: String) {
        when (propId) {
            PROP_TEXT -> setTextContent(value)
        }
    }
}
