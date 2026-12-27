package org.nativescript.experiment

import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.view.View
import kotlin.math.roundToInt

/**
 * Abstraction for reading and applying animated properties on a native view target.
 */
internal interface NsViewPropertyApplier {
    fun applyTransform(view: View, propId: Int, value: Float, unit: Int, density: Float)
    fun readScalar(view: View, propId: Int, density: Float): Float
    fun readColorRgba(view: View): Int
    fun applyScalar(view: View, propId: Int, value: Float, density: Float)
    fun applyColorRgba(view: View, rgba: Int)
}

/**
 * Default Android [View] property applier encapsulating `View`, `ColorDrawable`,
 * `GradientDrawable`, and `LayoutParams` reads and writes.
 */
internal class NsAndroidViewPropertyApplier : NsViewPropertyApplier {
    override fun applyTransform(view: View, propId: Int, value: Float, unit: Int, density: Float) {
        if (propId != NsAnimProtocol.TRANSFORM_RESET && !value.isFinite()) return
        val scale = if (unit == 0) density else 1f
        when (propId) {
            NsAnimProtocol.TRANSFORM_TRANSLATE_X -> view.translationX = value * scale
            NsAnimProtocol.TRANSFORM_TRANSLATE_Y -> view.translationY = value * scale
            NsAnimProtocol.TRANSFORM_SCALE_X -> view.scaleX = value
            NsAnimProtocol.TRANSFORM_SCALE_Y -> view.scaleY = value
            NsAnimProtocol.TRANSFORM_ROTATE -> view.rotation = value
            NsAnimProtocol.TRANSFORM_ROTATE_X -> view.rotationX = value
            NsAnimProtocol.TRANSFORM_ROTATE_Y -> view.rotationY = value
            NsAnimProtocol.TRANSFORM_ORIGIN_X -> view.pivotX = view.width * value
            NsAnimProtocol.TRANSFORM_ORIGIN_Y -> view.pivotY = view.height * value
            NsAnimProtocol.TRANSFORM_RESET -> {
                view.translationX = 0f
                view.translationY = 0f
                view.scaleX = 1f
                view.scaleY = 1f
                view.rotation = 0f
                view.rotationX = 0f
                view.rotationY = 0f
                view.pivotX = view.width * 0.5f
                view.pivotY = view.height * 0.5f
            }
        }
    }

    override fun readScalar(view: View, propId: Int, density: Float): Float = when (propId) {
        NsAnimProtocol.PROP_TRANSLATE_X -> view.translationX / density
        NsAnimProtocol.PROP_TRANSLATE_Y -> view.translationY / density
        NsAnimProtocol.PROP_SCALE_X -> view.scaleX
        NsAnimProtocol.PROP_SCALE_Y -> view.scaleY
        NsAnimProtocol.PROP_ROTATE -> view.rotation
        NsAnimProtocol.PROP_ROTATE_X -> view.rotationX
        NsAnimProtocol.PROP_ROTATE_Y -> view.rotationY
        NsAnimProtocol.PROP_OPACITY -> view.alpha
        NsAnimProtocol.PROP_WIDTH -> {
            val lpW = view.layoutParams?.width ?: -1
            (if (lpW >= 0) lpW else view.width) / density
        }
        NsAnimProtocol.PROP_HEIGHT -> {
            val lpH = view.layoutParams?.height ?: -1
            (if (lpH >= 0) lpH else view.height) / density
        }
        NsAnimProtocol.PROP_BORDER_RADIUS -> {
            val bg = view.background
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && bg is GradientDrawable) {
                bg.cornerRadius / density
            } else {
                0f
            }
        }
        NsAnimProtocol.PROP_ELEVATION -> view.elevation / density
        else -> 0f
    }

    override fun readColorRgba(view: View): Int {
        val bg = view.background
        val argb = when (bg) {
            is ColorDrawable -> bg.color
            is GradientDrawable -> bg.color?.defaultColor ?: 0
            else -> 0
        }
        return NsAnimMath.argbToRgba(argb)
    }

    override fun applyScalar(view: View, propId: Int, value: Float, density: Float) {
        if (!value.isFinite()) return
        when (propId) {
            NsAnimProtocol.PROP_TRANSLATE_X -> view.translationX = value * density
            NsAnimProtocol.PROP_TRANSLATE_Y -> view.translationY = value * density
            NsAnimProtocol.PROP_SCALE_X -> view.scaleX = value
            NsAnimProtocol.PROP_SCALE_Y -> view.scaleY = value
            NsAnimProtocol.PROP_ROTATE -> view.rotation = value
            NsAnimProtocol.PROP_ROTATE_X -> view.rotationX = value
            NsAnimProtocol.PROP_ROTATE_Y -> view.rotationY = value
            NsAnimProtocol.PROP_OPACITY -> view.alpha = value.coerceIn(0f, 1f)
            NsAnimProtocol.PROP_WIDTH -> {
                val lp = view.layoutParams
                if (lp != null) {
                    lp.width = (value * density).roundToInt().coerceAtLeast(0)
                    view.layoutParams = lp
                }
            }
            NsAnimProtocol.PROP_HEIGHT -> {
                val lp = view.layoutParams
                if (lp != null) {
                    lp.height = (value * density).roundToInt().coerceAtLeast(0)
                    view.layoutParams = lp
                }
            }
            NsAnimProtocol.PROP_BORDER_RADIUS -> {
                val bg = view.background
                if (bg is GradientDrawable) {
                    bg.cornerRadius = (value * density).coerceAtLeast(0f)
                    view.invalidateOutline()
                }
            }
            NsAnimProtocol.PROP_ELEVATION -> view.elevation = (value * density).coerceAtLeast(0f)
        }
    }

    override fun applyColorRgba(view: View, rgba: Int) {
        val argb = NsAnimMath.rgbaToArgb(rgba)
        when (val bg = view.background) {
            is GradientDrawable -> bg.setColor(argb)
            is ColorDrawable -> bg.color = argb
            else -> view.setBackgroundColor(argb)
        }
    }
}
