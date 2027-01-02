package org.nativescript.experiment.widget

import android.content.Context
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import kotlin.math.roundToInt

/**
 * Thin Android ViewGroup host shell for `@ns-experiment/widget-view` (opcode 0xA0).
 * Receives pre-computed layout frames and binary widget property mutations from
 * the C11 micro-kernel host vtable without carrying legacy JS view hierarchies.
 */
open class NsViewHost(context: Context) : FrameLayout(context) {
    companion object {
        const val WIDGET_OPCODE: Int = 0xA0
        const val PROP_CORNER_RADIUS: Int = 1
        const val PROP_BORDER_WIDTH: Int = 2
        const val PROP_BORDER_COLOR: Int = 3

        /** Converts packed 0xRRGGBBAA into Android 0xAARRGGBB ColorInt. */
        fun rgbaToAndroidColor(rgba: Int): Int {
            val r = (rgba ushr 24) and 0xFF
            val g = (rgba ushr 16) and 0xFF
            val b = (rgba ushr 8) and 0xFF
            val a = rgba and 0xFF
            return Color.argb(a, r, g, b)
        }
    }

    private val backgroundDrawable = GradientDrawable().apply {
        shape = GradientDrawable.RECTANGLE
        setColor(Color.TRANSPARENT)
    }

    private var cornerRadiusPx: Float = 0f
    private var borderWidthPx: Float = 0f
    private var borderColorArgb: Int = Color.TRANSPARENT

    var frameLeftPx: Int = 0
        private set
    var frameTopPx: Int = 0
        private set
    var frameWidthPx: Int = 0
        private set
    var frameHeightPx: Int = 0
        private set

    init {
        background = backgroundDrawable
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

    /** Applies host background color from packed 0xRRGGBBAA u32. */
    fun setBackgroundColorRgba(rgba: Int) {
        backgroundDrawable.setColor(rgbaToAndroidColor(rgba))
        invalidate()
    }

    /** Sets uniform corner radius in dp, scaled to physical pixels. */
    fun setCornerRadius(radiusDp: Float) {
        val d = resources.displayMetrics.density
        cornerRadiusPx = radiusDp.coerceAtLeast(0f) * d
        backgroundDrawable.cornerRadius = cornerRadiusPx
        invalidate()
    }

    /** Sets border stroke width in dp, scaled to physical pixels. */
    fun setBorderWidth(widthDp: Float) {
        val d = resources.displayMetrics.density
        borderWidthPx = widthDp.coerceAtLeast(0f) * d
        val strokePx = if (borderWidthPx > 0f) borderWidthPx.roundToInt().coerceAtLeast(1) else 0
        backgroundDrawable.setStroke(strokePx, borderColorArgb)
        invalidate()
    }

    /** Sets border stroke color from packed 0xRRGGBBAA u32. */
    fun setBorderColorRgba(rgba: Int) {
        borderColorArgb = rgbaToAndroidColor(rgba)
        val strokePx = if (borderWidthPx > 0f) borderWidthPx.roundToInt().coerceAtLeast(1) else 0
        backgroundDrawable.setStroke(strokePx, borderColorArgb)
        invalidate()
    }

    /** Dispatches a binary widget property slot from the C micro-kernel. */
    fun dispatchWidgetProp(propId: Int, arg0: Int, @Suppress("UNUSED_PARAMETER") arg1: Int = 0) {
        when (propId) {
            PROP_CORNER_RADIUS -> setCornerRadius(Float.fromBits(arg0))
            PROP_BORDER_WIDTH -> setBorderWidth(Float.fromBits(arg0))
            PROP_BORDER_COLOR -> setBorderColorRgba(arg0)
        }
    }
}
