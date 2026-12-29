package org.nativescript.experiment.mason

import android.graphics.BlurMaskFilter
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorFilter
import android.graphics.DashPathEffect
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Outline
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PixelFormat
import android.graphics.RadialGradient
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Region
import android.graphics.Shader
import android.graphics.SweepGradient
import android.graphics.drawable.Drawable
import android.os.Build
import org.nativescript.experiment.NsAndroidRuntime
import java.nio.ByteBuffer
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/**
 * Reusable zero-allocation Kotlin mirror of `ns_visual_style_t` (952 bytes) decoded directly from
 * a reused direct `ByteBuffer` populated by `NsMasonV2Native.nativeGetVisualStyle`.
 */
internal class NsCssVisualData {

    class GradientLayer {
        var kind: Int = NsMasonV2Native.GRADIENT_NONE
        var repeating: Boolean = false
        var shape: Int = 0
        var stopCount: Int = 0
        var angleDeg: Float = 180f
        var centerX: Float = 0.5f
        var centerY: Float = 0.5f
        var centerIsPctX: Boolean = true
        var centerIsPctY: Boolean = true
        val stopColorsArgb = IntArray(NsMasonV2Native.MAX_GRADIENT_STOPS)
        val stopPositions = FloatArray(NsMasonV2Native.MAX_GRADIENT_STOPS)
        val stopIsPx = BooleanArray(NsMasonV2Native.MAX_GRADIENT_STOPS)

        fun copyFrom(other: GradientLayer) {
            kind = other.kind
            repeating = other.repeating
            shape = other.shape
            stopCount = other.stopCount
            angleDeg = other.angleDeg
            centerX = other.centerX
            centerY = other.centerY
            centerIsPctX = other.centerIsPctX
            centerIsPctY = other.centerIsPctY
            other.stopColorsArgb.copyInto(stopColorsArgb)
            other.stopPositions.copyInto(stopPositions)
            other.stopIsPx.copyInto(stopIsPx)
        }
    }

    class ShadowSpec {
        var offsetX: Float = 0f
        var offsetY: Float = 0f
        var blur: Float = 0f
        var spread: Float = 0f
        var colorArgb: Int = 0
        var inset: Boolean = false

        fun copyFrom(other: ShadowSpec) {
            offsetX = other.offsetX
            offsetY = other.offsetY
            blur = other.blur
            spread = other.spread
            colorArgb = other.colorArgb
            inset = other.inset
        }
    }

    class FilterSpec {
        var kind: Int = NsMasonV2Native.FILTER_NONE
        var value: Float = 0f
        var auxX: Float = 0f
        var auxY: Float = 0f
        var auxBlur: Float = 0f
        var colorArgb: Int = 0
    }

    class ClipPathSpec {
        var kind: Int = NsMasonV2Native.CLIP_NONE
        var pointCount: Int = 0
        var pointsIsPct: Boolean = false
        var paramsIsPct: Int = 0
        val params = FloatArray(8)
        var roundRadius: Float = 0f
        val pointsX = FloatArray(NsMasonV2Native.MAX_CLIP_POINTS)
        val pointsY = FloatArray(NsMasonV2Native.MAX_CLIP_POINTS)

        fun copyFrom(other: ClipPathSpec) {
            kind = other.kind
            pointCount = other.pointCount
            pointsIsPct = other.pointsIsPct
            paramsIsPct = other.paramsIsPct
            other.params.copyInto(params)
            roundRadius = other.roundRadius
            other.pointsX.copyInto(pointsX)
            other.pointsY.copyInto(pointsY)
        }
    }

    class TransformSpec {
        val matrix = floatArrayOf(1f, 0f, 0f, 1f, 0f, 0f)
        var originX: Float = 0.5f
        var originY: Float = 0.5f
        var translatePctX: Float = 0f
        var translatePctY: Float = 0f
        var hasTransform: Boolean = false
        var originIsPctX: Boolean = true
        var originIsPctY: Boolean = true

        fun copyFrom(other: TransformSpec) {
            other.matrix.copyInto(matrix)
            originX = other.originX
            originY = other.originY
            translatePctX = other.translatePctX
            translatePctY = other.translatePctY
            hasTransform = other.hasTransform
            originIsPctX = other.originIsPctX
            originIsPctY = other.originIsPctY
        }
    }

    var visualFlags: Int = 0
    var bgColorArgb: Int = 0
    var opacity: Float = 1f
    var zIndex: Int = 0
    var objectPosX: Float = 0.5f
    var objectPosY: Float = 0.5f
    var objectPosIsPctX: Boolean = true
    var objectPosIsPctY: Boolean = true
    var backgroundClip: Int = 0
    var backgroundSizeMode: Int = 0
    var visibility: Int = 0
    var objectFit: Int = NsMasonV2Native.OBJECT_FIT_FILL
    var pointerEvents: Int = NsMasonV2Native.POINTER_EVENTS_AUTO
    var direction: Int = NsMasonV2Native.DIR_LTR
    var writingMode: Int = 0
    var gradientCount: Int = 0
    var boxShadowCount: Int = 0
    var filterCount: Int = 0
    var backdropFilterCount: Int = 0

    // Border spec (TRBL for sides; TL, TR, BR, BL for radii)
    val borderWidth = FloatArray(4)
    val borderColorArgb = IntArray(4)
    val borderStyle = IntArray(4)
    val radiusX = FloatArray(4)
    val radiusY = FloatArray(4)
    val radiusIsPct = BooleanArray(4)

    val gradients = Array(NsMasonV2Native.MAX_GRADIENT_LAYERS) { GradientLayer() }
    val boxShadows = Array(NsMasonV2Native.MAX_BOX_SHADOWS) { ShadowSpec() }
    val filters = Array(NsMasonV2Native.MAX_FILTERS) { FilterSpec() }
    val clipPath = ClipPathSpec()
    val transform = TransformSpec()

    // Text visual spec
    var textColorArgb: Int = Color.BLACK
    var fontSize: Float = 16f
    var fontWeight: Int = 400
    var fontStyle: Int = NsMasonV2Native.FONT_STYLE_NORMAL
    var fontStretch: Int = 100
    var lineHeight: Float = 0f
    var lineHeightIsPx: Boolean = false
    var letterSpacing: Float = 0f
    var wordSpacing: Float = 0f
    var decorationColorArgb: Int = 0
    var decorationThickness: Float = 0f
    var textIndent: Float = 0f
    var caretColorArgb: Int = 0
    var lineClamp: Int = 0
    var textAlign: Int = NsMasonV2Native.TEXT_ALIGN_START
    var decorationLine: Int = 0
    var decorationStyle: Int = 0
    var textTransform: Int = NsMasonV2Native.TEXT_TRANSFORM_NONE
    var textOverflow: Int = NsMasonV2Native.TEXT_OVERFLOW_CLIP
    var whiteSpace: Int = NsMasonV2Native.WHITE_SPACE_NORMAL
    var textWrap: Int = 0
    var verticalAlign: Int = 0
    var fontVariantNumeric: Int = 0
    var textShadowCount: Int = 0
    val textShadows = Array(NsMasonV2Native.MAX_TEXT_SHADOWS) { ShadowSpec() }

    fun readFromBuffer(buf: ByteBuffer) {
        visualFlags = buf.getInt(0)
        bgColorArgb = NsAndroidRuntime.rgbaToAndroidColor(buf.getInt(4))
        opacity = buf.getFloat(8)
        zIndex = buf.getInt(12)
        objectPosX = buf.getFloat(16)
        objectPosY = buf.getFloat(20)
        objectPosIsPctX = buf.get(24).toInt() != 0
        objectPosIsPctY = buf.get(25).toInt() != 0
        backgroundClip = buf.get(26).toInt() and 0xFF
        backgroundSizeMode = buf.get(27).toInt() and 0xFF
        visibility = buf.get(28).toInt() and 0xFF
        objectFit = buf.get(29).toInt() and 0xFF
        pointerEvents = buf.get(30).toInt() and 0xFF
        direction = buf.get(35).toInt() and 0xFF
        writingMode = buf.get(36).toInt() and 0xFF
        gradientCount = (buf.get(37).toInt() and 0xFF).coerceIn(0, NsMasonV2Native.MAX_GRADIENT_LAYERS)
        boxShadowCount = (buf.get(38).toInt() and 0xFF).coerceIn(0, NsMasonV2Native.MAX_BOX_SHADOWS)
        filterCount = (buf.get(39).toInt() and 0xFF).coerceIn(0, NsMasonV2Native.MAX_FILTERS)
        backdropFilterCount = (buf.get(40).toInt() and 0xFF).coerceIn(0, NsMasonV2Native.MAX_BACKDROP_FILTERS)

        // Border spec @ 44
        val bOff = NsMasonV2Native.OFF_VISUAL_BORDER
        for (i in 0 until 4) {
            borderWidth[i] = buf.getFloat(bOff + i * 4)
            borderColorArgb[i] = NsAndroidRuntime.rgbaToAndroidColor(buf.getInt(bOff + 16 + i * 4))
            radiusX[i] = buf.getFloat(bOff + 32 + i * 4)
            radiusY[i] = buf.getFloat(bOff + 48 + i * 4)
            borderStyle[i] = buf.get(bOff + 64 + i).toInt() and 0xFF
            radiusIsPct[i] = buf.get(bOff + 68 + i).toInt() != 0
        }

        // Gradients @ 116
        for (g in 0 until gradientCount) {
            val gOff = NsMasonV2Native.OFF_VISUAL_GRADIENTS + g * NsMasonV2Native.STRIDE_GRADIENT
            val layer = gradients[g]
            layer.kind = buf.get(gOff).toInt() and 0xFF
            layer.repeating = buf.get(gOff + 1).toInt() != 0
            layer.shape = buf.get(gOff + 2).toInt() and 0xFF
            layer.stopCount = (buf.get(gOff + 3).toInt() and 0xFF).coerceIn(0, NsMasonV2Native.MAX_GRADIENT_STOPS)
            layer.angleDeg = buf.getFloat(gOff + 4)
            layer.centerX = buf.getFloat(gOff + 8)
            layer.centerY = buf.getFloat(gOff + 12)
            layer.centerIsPctX = buf.get(gOff + 16).toInt() != 0
            layer.centerIsPctY = buf.get(gOff + 17).toInt() != 0
            for (s in 0 until layer.stopCount) {
                val sOff = gOff + 20 + s * NsMasonV2Native.STRIDE_GRADIENT_STOP
                layer.stopColorsArgb[s] = NsAndroidRuntime.rgbaToAndroidColor(buf.getInt(sOff))
                layer.stopPositions[s] = buf.getFloat(sOff + 4)
                layer.stopIsPx[s] = buf.get(sOff + 9).toInt() != 0
            }
        }

        // Box shadows @ 348
        for (i in 0 until boxShadowCount) {
            val sOff = NsMasonV2Native.OFF_VISUAL_BOX_SHADOWS + i * NsMasonV2Native.STRIDE_SHADOW
            val sh = boxShadows[i]
            sh.offsetX = buf.getFloat(sOff)
            sh.offsetY = buf.getFloat(sOff + 4)
            sh.blur = buf.getFloat(sOff + 8)
            sh.spread = buf.getFloat(sOff + 12)
            sh.colorArgb = NsAndroidRuntime.rgbaToAndroidColor(buf.getInt(sOff + 16))
            sh.inset = buf.get(sOff + 20).toInt() != 0
        }

        // Filters @ 444
        for (i in 0 until filterCount) {
            val fOff = NsMasonV2Native.OFF_VISUAL_FILTERS + i * NsMasonV2Native.STRIDE_FILTER
            val fl = filters[i]
            fl.kind = buf.get(fOff).toInt() and 0xFF
            fl.value = buf.getFloat(fOff + 4)
            fl.auxX = buf.getFloat(fOff + 8)
            fl.auxY = buf.getFloat(fOff + 12)
            fl.auxBlur = buf.getFloat(fOff + 16)
            fl.colorArgb = NsAndroidRuntime.rgbaToAndroidColor(buf.getInt(fOff + 20))
        }

        // Clip path @ 636
        val cOff = NsMasonV2Native.OFF_VISUAL_CLIP_PATH
        clipPath.kind = buf.get(cOff).toInt() and 0xFF
        clipPath.pointCount = (buf.get(cOff + 1).toInt() and 0xFF).coerceIn(0, NsMasonV2Native.MAX_CLIP_POINTS)
        clipPath.pointsIsPct = buf.get(cOff + 2).toInt() != 0
        clipPath.paramsIsPct = buf.get(cOff + 3).toInt() and 0xFF
        if (clipPath.kind != NsMasonV2Native.CLIP_NONE) {
            for (i in 0 until 8) {
                clipPath.params[i] = buf.getFloat(cOff + 4 + i * 4)
            }
            clipPath.roundRadius = buf.getFloat(cOff + 36)
            for (i in 0 until clipPath.pointCount) {
                clipPath.pointsX[i] = buf.getFloat(cOff + 40 + i * 4)
                clipPath.pointsY[i] = buf.getFloat(cOff + 104 + i * 4)
            }
        }

        // Transform @ 804
        val trOff = NsMasonV2Native.OFF_VISUAL_TRANSFORM
        transform.hasTransform = buf.get(trOff + 40).toInt() != 0
        transform.originX = buf.getFloat(trOff + 24)
        transform.originY = buf.getFloat(trOff + 28)
        transform.originIsPctX = buf.get(trOff + 41).toInt() != 0
        transform.originIsPctY = buf.get(trOff + 42).toInt() != 0
        if (transform.hasTransform) {
            for (i in 0 until 6) {
                transform.matrix[i] = buf.getFloat(trOff + i * 4)
            }
            transform.translatePctX = buf.getFloat(trOff + 32)
            transform.translatePctY = buf.getFloat(trOff + 36)
        } else {
            transform.matrix[0] = 1f
            transform.matrix[1] = 0f
            transform.matrix[2] = 0f
            transform.matrix[3] = 1f
            transform.matrix[4] = 0f
            transform.matrix[5] = 0f
            transform.translatePctX = 0f
            transform.translatePctY = 0f
        }

        // Text visual @ 848
        val tOff = NsMasonV2Native.OFF_VISUAL_TEXT
        textColorArgb = NsAndroidRuntime.rgbaToAndroidColor(buf.getInt(tOff))
        fontSize = buf.getFloat(tOff + 4)
        fontWeight = buf.getShort(tOff + 8).toInt() and 0xFFFF
        fontStyle = buf.get(tOff + 10).toInt() and 0xFF
        fontStretch = buf.get(tOff + 11).toInt() and 0xFF
        lineHeight = buf.getFloat(tOff + 12)
        letterSpacing = buf.getFloat(tOff + 16)
        wordSpacing = buf.getFloat(tOff + 20)
        decorationColorArgb = NsAndroidRuntime.rgbaToAndroidColor(buf.getInt(tOff + 24))
        decorationThickness = buf.getFloat(tOff + 28)
        textIndent = buf.getFloat(tOff + 32)
        caretColorArgb = NsAndroidRuntime.rgbaToAndroidColor(buf.getInt(tOff + 36))
        lineClamp = buf.getShort(tOff + 40).toInt() and 0xFFFF
        lineHeightIsPx = buf.get(tOff + 42).toInt() != 0
        textAlign = buf.get(tOff + 43).toInt() and 0xFF
        decorationLine = buf.get(tOff + 44).toInt() and 0xFF
        decorationStyle = buf.get(tOff + 45).toInt() and 0xFF
        textTransform = buf.get(tOff + 46).toInt() and 0xFF
        textOverflow = buf.get(tOff + 47).toInt() and 0xFF
        whiteSpace = buf.get(tOff + 48).toInt() and 0xFF
        textWrap = buf.get(tOff + 49).toInt() and 0xFF
        verticalAlign = buf.get(tOff + 50).toInt() and 0xFF
        fontVariantNumeric = buf.get(tOff + 51).toInt() and 0xFF
        textShadowCount = (buf.get(tOff + 52).toInt() and 0xFF).coerceIn(0, NsMasonV2Native.MAX_TEXT_SHADOWS)
        for (i in 0 until textShadowCount) {
            val sOff = tOff + 56 + i * NsMasonV2Native.STRIDE_SHADOW
            val sh = textShadows[i]
            sh.offsetX = buf.getFloat(sOff)
            sh.offsetY = buf.getFloat(sOff + 4)
            sh.blur = buf.getFloat(sOff + 8)
            sh.spread = buf.getFloat(sOff + 12)
            sh.colorArgb = NsAndroidRuntime.rgbaToAndroidColor(buf.getInt(sOff + 16))
            sh.inset = buf.get(sOff + 20).toInt() != 0
        }
    }
}

/**
 * Pure-native Android `Drawable` rendering full Mason v2.1 CSS visual features with zero wrapper
 * views and zero per-frame allocations on draw:
 *  - Solid `background-color`
 *  - Multi-layer `linear-gradient`, `radial-gradient`, and `conic-gradient` (+ repeating variants)
 *  - Outer & `inset` `box-shadow` (`BlurMaskFilter` + spread + offset)
 *  - Per-corner elliptical and `%` `border-radius` (`Path.addRoundRect` with CSS corner clamping)
 *  - Per-side colored `solid`, `dashed`, `dotted`, and `double` borders (`DashPathEffect`)
 */
internal class NsCssDrawable(private val density: Float) : Drawable() {

    private var bgColorArgb: Int = 0
    private var drawableAlpha: Int = 255
    private var colorFilter: ColorFilter? = null

    private val borderWidthDp = FloatArray(4)
    private val borderColorArgb = IntArray(4)
    private val borderStyle = IntArray(4)
    private val radiusX = FloatArray(4)
    private val radiusY = FloatArray(4)
    private val radiusIsPct = BooleanArray(4)

    private var gradientCount: Int = 0
    private val gradients = Array(NsMasonV2Native.MAX_GRADIENT_LAYERS) { NsCssVisualData.GradientLayer() }

    private var shadowCount: Int = 0
    private val shadows = Array(NsMasonV2Native.MAX_BOX_SHADOWS) { NsCssVisualData.ShadowSpec() }

    // Reusable drawing geometry & paint objects (zero allocation in draw())
    private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private val gradPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private val shadowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }

    private val boxRect = RectF()
    private val tmpRect = RectF()
    private val boxPath = Path()
    private val tmpPath = Path()
    private val insetClipPath = Path()
    private val sideClipPath = Path()
    private val radiiPx = FloatArray(8)
    private val innerRadiiPx = FloatArray(8)
    private val gradMatrix = Matrix()

    private val cachedShaders = arrayOfNulls<Shader>(NsMasonV2Native.MAX_GRADIENT_LAYERS)
    private var cachedWidth: Int = -1
    private var cachedHeight: Int = -1
    private var geometryDirty: Boolean = true
    private var shadersDirty: Boolean = true

    fun hasVisibleContent(): Boolean {
        if (bgColorArgb != 0) return true
        if (gradientCount > 0) return true
        if (shadowCount > 0) return true
        for (i in 0 until 4) {
            if (borderWidthDp[i] > 0f && borderStyle[i] != NsMasonV2Native.BORDER_NONE) return true
            if (radiusX[i] > 0f || radiusY[i] > 0f) return true
        }
        return false
    }

    fun updateFromSimple(
        bgColor: Int,
        borderWidthPx: Int,
        borderColor: Int,
        cornerRadiusPx: Float,
    ) {
        bgColorArgb = bgColor
        gradientCount = 0
        shadowCount = 0
        val bwDp = if (borderWidthPx > 0) borderWidthPx.toFloat() / density.coerceAtLeast(1f) else 0f
        val st = if (bwDp > 0f) NsMasonV2Native.BORDER_SOLID else NsMasonV2Native.BORDER_NONE
        val bc = if (borderColor != 0) borderColor else Color.BLACK
        val rDp = (cornerRadiusPx / density.coerceAtLeast(1f)).coerceAtLeast(0f)
        for (i in 0 until 4) {
            borderWidthDp[i] = bwDp
            borderColorArgb[i] = bc
            borderStyle[i] = st
            radiusX[i] = rDp
            radiusY[i] = rDp
            radiusIsPct[i] = false
        }
        geometryDirty = true
        shadersDirty = true
        invalidateSelf()
    }

    fun updateFromVisual(
        visual: NsCssVisualData,
        fallbackBgColor: Int,
        fallbackBorderWidthPx: Int,
        fallbackBorderColor: Int,
        fallbackCornerRadiusPx: Float,
    ) {
        val flags = visual.visualFlags
        val d = density.coerceAtLeast(1f)

        bgColorArgb = if ((flags and NsMasonV2Native.VISUAL_HAS_BG_COLOR) != 0) {
            visual.bgColorArgb
        } else {
            fallbackBgColor
        }

        gradientCount = if ((flags and NsMasonV2Native.VISUAL_HAS_GRADIENT) != 0) {
            visual.gradientCount
        } else {
            0
        }
        for (i in 0 until gradientCount) {
            gradients[i].copyFrom(visual.gradients[i])
        }

        shadowCount = if ((flags and NsMasonV2Native.VISUAL_HAS_BOX_SHADOW) != 0) {
            visual.boxShadowCount
        } else {
            0
        }
        for (i in 0 until shadowCount) {
            shadows[i].copyFrom(visual.boxShadows[i])
        }

        if ((flags and NsMasonV2Native.VISUAL_HAS_BORDER) != 0) {
            for (i in 0 until 4) {
                borderWidthDp[i] = visual.borderWidth[i].coerceAtLeast(0f)
                borderColorArgb[i] = visual.borderColorArgb[i]
                borderStyle[i] = visual.borderStyle[i]
            }
        } else {
            val bwDp = if (fallbackBorderWidthPx > 0) fallbackBorderWidthPx.toFloat() / d else 0f
            val st = if (bwDp > 0f) NsMasonV2Native.BORDER_SOLID else NsMasonV2Native.BORDER_NONE
            val bc = if (fallbackBorderColor != 0) fallbackBorderColor else Color.BLACK
            for (i in 0 until 4) {
                borderWidthDp[i] = bwDp
                borderColorArgb[i] = bc
                borderStyle[i] = st
            }
        }

        if ((flags and NsMasonV2Native.VISUAL_HAS_RADIUS) != 0) {
            for (i in 0 until 4) {
                radiusX[i] = visual.radiusX[i].coerceAtLeast(0f)
                radiusY[i] = visual.radiusY[i].coerceAtLeast(0f)
                radiusIsPct[i] = visual.radiusIsPct[i]
            }
        } else {
            val rDp = (fallbackCornerRadiusPx / d).coerceAtLeast(0f)
            for (i in 0 until 4) {
                radiusX[i] = rDp
                radiusY[i] = rDp
                radiusIsPct[i] = false
            }
        }

        geometryDirty = true
        shadersDirty = true
        invalidateSelf()
    }

    override fun onBoundsChange(bounds: Rect) {
        super.onBoundsChange(bounds)
        val w = bounds.width()
        val h = bounds.height()
        if (w != cachedWidth || h != cachedHeight) {
            cachedWidth = w
            cachedHeight = h
            geometryDirty = true
            shadersDirty = true
        }
    }

    private fun ensureGeometry(w: Float, h: Float) {
        if (!geometryDirty) return
        geometryDirty = false

        boxRect.set(0f, 0f, w, h)
        for (i in 0 until 4) {
            val rx = if (radiusIsPct[i]) w * (radiusX[i] * 0.01f) else radiusX[i] * density
            val ry = if (radiusIsPct[i]) h * (radiusY[i] * 0.01f) else radiusY[i] * density
            radiiPx[i * 2] = rx.coerceAtLeast(0f)
            radiiPx[i * 2 + 1] = ry.coerceAtLeast(0f)
        }

        // CSS Backgrounds Level 3 corner overlap reduction factor
        var scale = 1f
        val topSum = radiiPx[0] + radiiPx[2]
        val bottomSum = radiiPx[6] + radiiPx[4]
        val leftSum = radiiPx[1] + radiiPx[7]
        val rightSum = radiiPx[3] + radiiPx[5]
        if (topSum > w && topSum > 0f) scale = min(scale, w / topSum)
        if (bottomSum > w && bottomSum > 0f) scale = min(scale, w / bottomSum)
        if (leftSum > h && leftSum > 0f) scale = min(scale, h / leftSum)
        if (rightSum > h && rightSum > 0f) scale = min(scale, h / rightSum)
        if (scale < 1f) {
            for (i in 0 until 8) radiiPx[i] *= scale
        }

        boxPath.reset()
        boxPath.addRoundRect(boxRect, radiiPx, Path.Direction.CW)
    }

    private fun ensureShaders(w: Float, h: Float) {
        if (!shadersDirty) return
        shadersDirty = false
        for (i in 0 until NsMasonV2Native.MAX_GRADIENT_LAYERS) {
            cachedShaders[i] = if (i < gradientCount) buildGradientShader(gradients[i], w, h) else null
        }
    }

    private fun buildGradientShader(layer: NsCssVisualData.GradientLayer, w: Float, h: Float): Shader? {
        val n = layer.stopCount
        if (n < 2 || w <= 0f || h <= 0f) return null
        val colors = IntArray(n)
        val positions = FloatArray(n)
        val tileMode = if (layer.repeating) Shader.TileMode.REPEAT else Shader.TileMode.CLAMP

        when (layer.kind) {
            NsMasonV2Native.GRADIENT_LINEAR -> {
                val rad = layer.angleDeg.toDouble() * PI / 180.0
                val dx = sin(rad).toFloat()
                val dy = (-cos(rad)).toFloat()
                val halfLen = (abs(w * dx) + abs(h * dy)) * 0.5f
                if (halfLen < 0.001f) return null
                val cx = w * 0.5f
                val cy = h * 0.5f
                val totalLen = halfLen * 2f
                resolveStops(layer, n, totalLen, colors, positions)
                return LinearGradient(
                    cx - dx * halfLen,
                    cy - dy * halfLen,
                    cx + dx * halfLen,
                    cy + dy * halfLen,
                    colors,
                    positions,
                    tileMode,
                )
            }
            NsMasonV2Native.GRADIENT_RADIAL -> {
                val cx = if (layer.centerIsPctX) w * layer.centerX else layer.centerX * density
                val cy = if (layer.centerIsPctY) h * layer.centerY else layer.centerY * density
                val dxMax = max(cx, w - cx).coerceAtLeast(1f)
                val dyMax = max(cy, h - cy).coerceAtLeast(1f)
                val rx: Float
                val ry: Float
                if (layer.shape == 1) {
                    val r = hypot(dxMax.toDouble(), dyMax.toDouble()).toFloat().coerceAtLeast(1f)
                    rx = r
                    ry = r
                } else {
                    rx = (dxMax * 1.4142135f).coerceAtLeast(1f)
                    ry = (dyMax * 1.4142135f).coerceAtLeast(1f)
                }
                resolveStops(layer, n, rx, colors, positions)
                val shader = RadialGradient(cx, cy, rx, colors, positions, tileMode)
                if (abs(rx - ry) > 0.5f) {
                    gradMatrix.reset()
                    gradMatrix.setScale(1f, ry / rx, cx, cy)
                    shader.setLocalMatrix(gradMatrix)
                }
                return shader
            }
            NsMasonV2Native.GRADIENT_CONIC -> {
                val cx = if (layer.centerIsPctX) w * layer.centerX else layer.centerX * density
                val cy = if (layer.centerIsPctY) h * layer.centerY else layer.centerY * density
                resolveStops(layer, n, 360f, colors, positions)
                val shader = SweepGradient(cx, cy, colors, positions)
                // Android SweepGradient starts at 3 o'clock (90deg CSS); CSS conic starts at 12 o'clock (0deg)
                gradMatrix.reset()
                gradMatrix.setRotate(layer.angleDeg - 90f, cx, cy)
                shader.setLocalMatrix(gradMatrix)
                return shader
            }
            else -> return null
        }
    }

    private fun resolveStops(
        layer: NsCssVisualData.GradientLayer,
        n: Int,
        axisLenPx: Float,
        outColors: IntArray,
        outPositions: FloatArray,
    ) {
        val invAxis = if (axisLenPx > 0.001f) 1f / axisLenPx else 0f
        var prev = 0f
        for (i in 0 until n) {
            outColors[i] = layer.stopColorsArgb[i]
            val rawPos = if (layer.stopIsPx[i]) {
                layer.stopPositions[i] * density * invAxis
            } else {
                layer.stopPositions[i]
            }
            val clamped = rawPos.coerceIn(0f, 1f)
            val mono = if (i > 0 && clamped < prev) prev else clamped
            outPositions[i] = mono
            prev = mono
        }
    }

    override fun draw(canvas: Canvas) {
        val w = bounds.width().toFloat()
        val h = bounds.height().toFloat()
        if (w <= 0f || h <= 0f) return

        ensureGeometry(w, h)
        ensureShaders(w, h)

        val saveBase = canvas.save()
        if (bounds.left != 0 || bounds.top != 0) {
            canvas.translate(bounds.left.toFloat(), bounds.top.toFloat())
        }

        // 1. Outer box-shadows (painted bottom-to-top in reverse CSS order)
        for (i in shadowCount - 1 downTo 0) {
            val sh = shadows[i]
            if (!sh.inset) drawOuterShadow(canvas, sh, w, h)
        }

        // 2. Background color fill clipped to rounded box
        if (bgColorArgb != 0) {
            fillPaint.color = applyAlpha(bgColorArgb)
            fillPaint.colorFilter = colorFilter
            canvas.drawPath(boxPath, fillPaint)
        }

        // 3. Gradient layers (back-to-front so CSS layer 0 paints on top)
        if (gradientCount > 0) {
            val gSave = canvas.save()
            canvas.clipPath(boxPath)
            gradPaint.alpha = drawableAlpha
            gradPaint.colorFilter = colorFilter
            for (i in gradientCount - 1 downTo 0) {
                val shader = cachedShaders[i] ?: continue
                gradPaint.shader = shader
                canvas.drawRect(boxRect, gradPaint)
            }
            gradPaint.shader = null
            canvas.restoreToCount(gSave)
        }

        // 4. Inset box-shadows (painted inside padding-box)
        for (i in shadowCount - 1 downTo 0) {
            val sh = shadows[i]
            if (sh.inset) drawInsetShadow(canvas, sh, w, h)
        }

        // 5. Borders (fast uniform path or per-side colored/styled path)
        drawBorders(canvas, w, h)

        canvas.restoreToCount(saveBase)
    }

    private fun drawOuterShadow(canvas: Canvas, sh: NsCssVisualData.ShadowSpec, w: Float, h: Float) {
        val argb = applyAlpha(sh.colorArgb)
        if (Color.alpha(argb) == 0) return

        val ox = sh.offsetX * density
        val oy = sh.offsetY * density
        val spread = sh.spread * density
        val blur = (sh.blur * density * 0.5f).coerceAtLeast(0f)

        tmpRect.set(-spread + ox, -spread + oy, w + spread + ox, h + spread + oy)
        if (tmpRect.width() <= 0f || tmpRect.height() <= 0f) return

        for (i in 0 until 8) {
            innerRadiiPx[i] = (radiiPx[i] + spread).coerceAtLeast(0f)
        }
        tmpPath.reset()
        tmpPath.addRoundRect(tmpRect, innerRadiiPx, Path.Direction.CW)

        val save = canvas.save()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            canvas.clipOutPath(boxPath)
        } else {
            @Suppress("DEPRECATION")
            canvas.clipPath(boxPath, Region.Op.DIFFERENCE)
        }
        shadowPaint.color = argb
        shadowPaint.maskFilter = if (blur >= 0.5f) {
            BlurMaskFilter(blur, BlurMaskFilter.Blur.NORMAL)
        } else {
            null
        }
        canvas.drawPath(tmpPath, shadowPaint)
        shadowPaint.maskFilter = null
        canvas.restoreToCount(save)
    }

    private fun drawInsetShadow(canvas: Canvas, sh: NsCssVisualData.ShadowSpec, w: Float, h: Float) {
        val argb = applyAlpha(sh.colorArgb)
        if (Color.alpha(argb) == 0) return

        val bT = borderWidthDp[0] * density
        val bR = borderWidthDp[1] * density
        val bB = borderWidthDp[2] * density
        val bL = borderWidthDp[3] * density

        val ox = sh.offsetX * density
        val oy = sh.offsetY * density
        val spread = sh.spread * density
        val blur = (sh.blur * density * 0.5f).coerceAtLeast(0f)
        val pad = max(blur * 3f + abs(ox) + abs(oy) + abs(spread) + 8f, 32f)

        // Inner padding-box clip
        tmpRect.set(bL, bT, (w - bR).coerceAtLeast(bL), (h - bB).coerceAtLeast(bT))
        if (tmpRect.width() <= 0f || tmpRect.height() <= 0f) return
        for (i in 0 until 4) {
            val dx = if (i == 0 || i == 3) bL else bR
            val dy = if (i == 0 || i == 1) bT else bB
            innerRadiiPx[i * 2] = (radiiPx[i * 2] - dx).coerceAtLeast(0f)
            innerRadiiPx[i * 2 + 1] = (radiiPx[i * 2 + 1] - dy).coerceAtLeast(0f)
        }
        insetClipPath.reset()
        insetClipPath.addRoundRect(tmpRect, innerRadiiPx, Path.Direction.CW)

        // Frame path: huge outer box minus offset+shrunk cutout (EVEN_ODD)
        tmpPath.reset()
        tmpPath.fillType = Path.FillType.EVEN_ODD
        tmpPath.addRect(-pad, -pad, w + pad, h + pad, Path.Direction.CW)

        val cutL = bL + spread + ox
        val cutT = bT + spread + oy
        val cutR = w - bR - spread + ox
        val cutB = h - bB - spread + oy
        if (cutR > cutL && cutB > cutT) {
            tmpRect.set(cutL, cutT, cutR, cutB)
            for (i in 0 until 8) {
                innerRadiiPx[i] = (innerRadiiPx[i] - spread).coerceAtLeast(0f)
            }
            tmpPath.addRoundRect(tmpRect, innerRadiiPx, Path.Direction.CW)
        }

        val save = canvas.save()
        canvas.clipPath(insetClipPath)
        shadowPaint.color = argb
        shadowPaint.maskFilter = if (blur >= 0.5f) {
            BlurMaskFilter(blur, BlurMaskFilter.Blur.NORMAL)
        } else {
            null
        }
        canvas.drawPath(tmpPath, shadowPaint)
        shadowPaint.maskFilter = null
        canvas.restoreToCount(save)
    }

    private fun drawBorders(canvas: Canvas, w: Float, h: Float) {
        val wT = if (borderStyle[0] != NsMasonV2Native.BORDER_NONE) borderWidthDp[0] * density else 0f
        val wR = if (borderStyle[1] != NsMasonV2Native.BORDER_NONE) borderWidthDp[1] * density else 0f
        val wB = if (borderStyle[2] != NsMasonV2Native.BORDER_NONE) borderWidthDp[2] * density else 0f
        val wL = if (borderStyle[3] != NsMasonV2Native.BORDER_NONE) borderWidthDp[3] * density else 0f
        if (wT <= 0f && wR <= 0f && wB <= 0f && wL <= 0f) return

        val uniform = abs(wT - wR) < 0.01f && abs(wT - wB) < 0.01f && abs(wT - wL) < 0.01f &&
            borderColorArgb[0] == borderColorArgb[1] &&
            borderColorArgb[0] == borderColorArgb[2] &&
            borderColorArgb[0] == borderColorArgb[3] &&
            borderStyle[0] == borderStyle[1] &&
            borderStyle[0] == borderStyle[2] &&
            borderStyle[0] == borderStyle[3]

        if (uniform && wT > 0f) {
            strokeRoundedBorder(canvas, w, h, wT, borderColorArgb[0], borderStyle[0])
            return
        }

        // Per-side mitered trapezoid clip so every side has its own width, color, and dash/dot/double style
        val cx = w * 0.5f
        val cy = h * 0.5f
        val sides = floatArrayOf(wT, wR, wB, wL)
        for (side in 0 until 4) {
            val bw = sides[side]
            if (bw <= 0f) continue
            val col = borderColorArgb[side]
            if (Color.alpha(col) == 0) continue

            sideClipPath.reset()
            when (side) {
                0 -> { // Top
                    sideClipPath.moveTo(0f, 0f)
                    sideClipPath.lineTo(w, 0f)
                    sideClipPath.lineTo(w - wR.coerceAtLeast(cx.coerceAtMost(w * 0.5f)), cy.coerceAtMost(wT.coerceAtLeast(h * 0.5f)))
                    sideClipPath.lineTo(wL.coerceAtLeast(0f).coerceAtMost(cx), cy.coerceAtMost(wT.coerceAtLeast(h * 0.5f)))
                    sideClipPath.close()
                }
                1 -> { // Right
                    sideClipPath.moveTo(w, 0f)
                    sideClipPath.lineTo(w, h)
                    sideClipPath.lineTo(cx.coerceAtLeast(w - wR), h - wB.coerceAtLeast(0f).coerceAtMost(cy))
                    sideClipPath.lineTo(cx.coerceAtLeast(w - wR), wT.coerceAtLeast(0f).coerceAtMost(cy))
                    sideClipPath.close()
                }
                2 -> { // Bottom
                    sideClipPath.moveTo(w, h)
                    sideClipPath.lineTo(0f, h)
                    sideClipPath.lineTo(wL.coerceAtLeast(0f).coerceAtMost(cx), h - cy.coerceAtMost(wB.coerceAtLeast(h * 0.5f)))
                    sideClipPath.lineTo(w - wR.coerceAtLeast(0f).coerceAtMost(cx), h - cy.coerceAtMost(wB.coerceAtLeast(h * 0.5f)))
                    sideClipPath.close()
                }
                3 -> { // Left
                    sideClipPath.moveTo(0f, h)
                    sideClipPath.lineTo(0f, 0f)
                    sideClipPath.lineTo(cx.coerceAtMost(wL.coerceAtLeast(w * 0.5f)), wT.coerceAtLeast(0f).coerceAtMost(cy))
                    sideClipPath.lineTo(cx.coerceAtMost(wL.coerceAtLeast(w * 0.5f)), h - wB.coerceAtLeast(0f).coerceAtMost(cy))
                    sideClipPath.close()
                }
            }

            val save = canvas.save()
            canvas.clipPath(sideClipPath)
            strokeRoundedBorder(canvas, w, h, bw, col, borderStyle[side])
            canvas.restoreToCount(save)
        }
    }

    private fun strokeRoundedBorder(
        canvas: Canvas,
        w: Float,
        h: Float,
        bw: Float,
        colorArgb: Int,
        style: Int,
    ) {
        val argb = applyAlpha(colorArgb)
        if (Color.alpha(argb) == 0) return

        borderPaint.color = argb
        borderPaint.colorFilter = colorFilter

        if (style == NsMasonV2Native.BORDER_DOUBLE && bw >= 3f) {
            val lineW = bw / 3f
            borderPaint.strokeWidth = lineW
            borderPaint.pathEffect = null
            borderPaint.strokeCap = Paint.Cap.BUTT
            drawInsetRoundedStroke(canvas, w, h, lineW * 0.5f)
            drawInsetRoundedStroke(canvas, w, h, bw - lineW * 0.5f)
            return
        }

        borderPaint.strokeWidth = bw
        when (style) {
            NsMasonV2Native.BORDER_DASHED -> {
                val dash = (bw * 3f).coerceAtLeast(4f * density)
                val gap = (bw * 2f).coerceAtLeast(2f * density)
                borderPaint.pathEffect = DashPathEffect(floatArrayOf(dash, gap), 0f)
                borderPaint.strokeCap = Paint.Cap.BUTT
            }
            NsMasonV2Native.BORDER_DOTTED -> {
                val dot = bw.coerceAtLeast(1f)
                borderPaint.pathEffect = DashPathEffect(floatArrayOf(dot, dot * 1.6f), 0f)
                borderPaint.strokeCap = Paint.Cap.ROUND
            }
            else -> {
                borderPaint.pathEffect = null
                borderPaint.strokeCap = Paint.Cap.BUTT
            }
        }
        drawInsetRoundedStroke(canvas, w, h, bw * 0.5f)
        borderPaint.pathEffect = null
    }

    private fun drawInsetRoundedStroke(canvas: Canvas, w: Float, h: Float, inset: Float) {
        if (inset * 2f >= w || inset * 2f >= h) {
            tmpRect.set(0f, 0f, w, h)
            canvas.drawRect(tmpRect, borderPaint)
            return
        }
        tmpRect.set(inset, inset, w - inset, h - inset)
        for (i in 0 until 8) {
            innerRadiiPx[i] = (radiiPx[i] - inset).coerceAtLeast(0f)
        }
        tmpPath.reset()
        tmpPath.addRoundRect(tmpRect, innerRadiiPx, Path.Direction.CW)
        canvas.drawPath(tmpPath, borderPaint)
    }

    override fun getOutline(outline: Outline) {
        val w = bounds.width()
        val h = bounds.height()
        if (w <= 0 || h <= 0) {
            outline.setEmpty()
            return
        }
        ensureGeometry(w.toFloat(), h.toFloat())
        val r0 = radiiPx[0]
        var uniformR = true
        for (i in 1 until 8) {
            if (abs(radiiPx[i] - r0) > 0.5f) {
                uniformR = false
                break
            }
        }
        if (uniformR) {
            outline.setRoundRect(0, 0, w, h, r0.coerceIn(0f, min(w, h) * 0.5f))
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            outline.setPath(boxPath)
        } else {
            outline.setRoundRect(0, 0, w, h, r0.coerceIn(0f, min(w, h) * 0.5f))
        }
        outline.alpha = if (Color.alpha(bgColorArgb) == 255 || gradientCount > 0) 1f else 0f
    }

    private fun applyAlpha(argb: Int): Int {
        if (drawableAlpha >= 255) return argb
        val a = (Color.alpha(argb) * drawableAlpha) / 255
        return (argb and 0x00FFFFFF) or (a shl 24)
    }

    override fun setAlpha(alpha: Int) {
        val clamped = alpha.coerceIn(0, 255)
        if (drawableAlpha != clamped) {
            drawableAlpha = clamped
            invalidateSelf()
        }
    }

    override fun setColorFilter(cf: ColorFilter?) {
        colorFilter = cf
        invalidateSelf()
    }

    @Suppress("OVERRIDE_DEPRECATION")
    @Deprecated("Deprecated in Java")
    override fun getOpacity(): Int = PixelFormat.TRANSLUCENT
}

/**
 * Shared CSS `clip-path` path builder supporting `inset(... round r)`, `circle(...)`,
 * `ellipse(...)`, and arbitrary `polygon(...)` for both container `Canvas.clipPath` and
 * `ViewOutlineProvider`.
 */
internal object NsClipPathHelper {

    fun buildClipPath(
        spec: NsCssVisualData.ClipPathSpec,
        w: Float,
        h: Float,
        density: Float,
        outPath: Path,
    ): Boolean {
        outPath.reset()
        if (spec.kind == NsMasonV2Native.CLIP_NONE || w <= 0f || h <= 0f) return false

        when (spec.kind) {
            NsMasonV2Native.CLIP_INSET -> {
                val top = resolveParam(spec, 0, h, density)
                val right = resolveParam(spec, 1, w, density)
                val bottom = resolveParam(spec, 2, h, density)
                val left = resolveParam(spec, 3, w, density)
                val l = left.coerceIn(0f, w)
                val t = top.coerceIn(0f, h)
                val r = (w - right).coerceIn(l, w)
                val b = (h - bottom).coerceIn(t, h)
                val rad = (spec.roundRadius * density).coerceAtLeast(0f)
                if (rad > 0f) {
                    outPath.addRoundRect(RectF(l, t, r, b), rad, rad, Path.Direction.CW)
                } else {
                    outPath.addRect(l, t, r, b, Path.Direction.CW)
                }
                return true
            }
            NsMasonV2Native.CLIP_CIRCLE -> {
                val diagRef = hypot(w.toDouble(), h.toDouble()).toFloat() / 1.4142135f
                val radius = resolveParam(spec, 0, diagRef, density).coerceAtLeast(0f)
                val cx = resolveParam(spec, 1, w, density)
                val cy = resolveParam(spec, 2, h, density)
                outPath.addCircle(cx, cy, radius, Path.Direction.CW)
                return true
            }
            NsMasonV2Native.CLIP_ELLIPSE -> {
                val rx = resolveParam(spec, 0, w, density).coerceAtLeast(0f)
                val ry = resolveParam(spec, 1, h, density).coerceAtLeast(0f)
                val cx = resolveParam(spec, 2, w, density)
                val cy = resolveParam(spec, 3, h, density)
                outPath.addOval(RectF(cx - rx, cy - ry, cx + rx, cy + ry), Path.Direction.CW)
                return true
            }
            NsMasonV2Native.CLIP_POLYGON -> {
                val n = spec.pointCount
                if (n < 3) return false
                for (i in 0 until n) {
                    val px = if (spec.pointsIsPct) spec.pointsX[i] * w else spec.pointsX[i] * density
                    val py = if (spec.pointsIsPct) spec.pointsY[i] * h else spec.pointsY[i] * density
                    if (i == 0) outPath.moveTo(px, py) else outPath.lineTo(px, py)
                }
                outPath.close()
                return true
            }
            else -> return false
        }
    }

    private fun resolveParam(
        spec: NsCssVisualData.ClipPathSpec,
        index: Int,
        refSize: Float,
        density: Float,
    ): Float {
        val isPct = (spec.paramsIsPct and (1 shl index)) != 0
        return if (isPct) spec.params[index] * refSize else spec.params[index] * density
    }
}
