package org.nativescript.experiment.widget

import android.content.Context
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.PorterDuff
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.ImageView
import java.io.File
import kotlin.math.roundToInt

/**
 * Thin Android ImageView host shell for `@ns-experiment/widget-image` (opcode 0xA2).
 */
open class NsImageHost(context: Context) : ImageView(context) {
    companion object {
        const val WIDGET_OPCODE: Int = 0xA2
        const val PROP_SRC: Int = 1
        const val PROP_STRETCH: Int = 2
        const val PROP_TINT_COLOR: Int = 3

        const val STRETCH_NONE: Int = 0
        const val STRETCH_ASPECT_FIT: Int = 1
        const val STRETCH_ASPECT_FILL: Int = 2
        const val STRETCH_FILL: Int = 3

        /** Converts packed 0xRRGGBBAA into Android 0xAARRGGBB ColorInt. */
        fun rgbaToAndroidColor(rgba: Int): Int {
            val r = (rgba ushr 24) and 0xFF
            val g = (rgba ushr 16) and 0xFF
            val b = (rgba ushr 8) and 0xFF
            val a = rgba and 0xFF
            return Color.argb(a, r, g, b)
        }
    }

    var currentSrc: String = ""
        private set

    var frameLeftPx: Int = 0
        private set
    var frameTopPx: Int = 0
        private set
    var frameWidthPx: Int = 0
        private set
    var frameHeightPx: Int = 0
        private set

    init {
        scaleType = ScaleType.FIT_CENTER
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
     * Applies an image source (`res://name`, local file path, or asset URI).
     * Network/async decoders can override or hook into `currentSrc`.
     */
    open fun setImageSrc(src: String) {
        currentSrc = src
        if (src.isEmpty()) {
            setImageDrawable(null)
            return
        }
        if (src.startsWith("res://")) {
            val resName = src.removePrefix("res://")
            val resId = context.resources.getIdentifier(resName, "drawable", context.packageName)
            if (resId != 0) {
                setImageResource(resId)
            }
            return
        }
        val file = File(src)
        if (file.exists()) {
            val bmp = BitmapFactory.decodeFile(file.absolutePath)
            if (bmp != null) {
                setImageBitmap(bmp)
            }
        }
    }

    fun setStretchMode(stretch: Int) {
        scaleType = when (stretch) {
            STRETCH_NONE -> ScaleType.CENTER
            STRETCH_ASPECT_FILL -> ScaleType.CENTER_CROP
            STRETCH_FILL -> ScaleType.FIT_XY
            else -> ScaleType.FIT_CENTER
        }
    }

    fun setTintColorRgba(rgba: Int) {
        if (rgba == 0) {
            clearColorFilter()
        } else {
            setColorFilter(rgbaToAndroidColor(rgba), PorterDuff.Mode.SRC_IN)
        }
    }

    /** Dispatches a binary numeric widget property slot from the C micro-kernel. */
    fun dispatchWidgetProp(propId: Int, arg0: Int, @Suppress("UNUSED_PARAMETER") arg1: Int = 0) {
        when (propId) {
            PROP_STRETCH -> setStretchMode(arg0)
            PROP_TINT_COLOR -> setTintColorRgba(arg0)
        }
    }

    /** Dispatches a UTF-8 slab string property slot from the C micro-kernel. */
    fun dispatchWidgetStringProp(propId: Int, value: String) {
        when (propId) {
            PROP_SRC -> setImageSrc(value)
        }
    }
}
