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
    private var gradients: Array<NsCssVisualData.GradientLayer>? = null

    private var shadowCount: Int = 0
    private var shadows: Array<NsCssVisualData.ShadowSpec>? = null

    // Reusable drawing geometry & paint objects (lazily allocated so unused CSS features cost 0 native Skia objects)
    private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private var gradPaint: Paint? = null
    private var shadowPaint: Paint? = null
    private var borderPaint: Paint? = null

    private val boxRect = RectF()
    private val tmpRect = RectF()
    private var boxPath: Path? = null
    private var tmpPath: Path? = null
    private var insetClipPath: Path? = null
    private var sideClipPath: Path? = null
    private val radiiPx = FloatArray(8)
    private var innerRadiiPx: FloatArray? = null
    private var gradMatrix: Matrix? = null

    private var cachedShaders: Array<Shader?>? = null
    private var cachedWidth: Int = -1
    private var cachedHeight: Int = -1
    private var geometryDirty: Boolean = true
    private var shadersDirty: Boolean = true
    private var hasRadius: Boolean = false
    private var uniformRadius: Boolean = true
    private var uniformRadiusPx: Float = 0f

    private fun getGradPaint(): Paint =
        gradPaint ?: Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }.also { gradPaint = it }

    private fun getShadowPaint(): Paint =
        shadowPaint ?: Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }.also { shadowPaint = it }

    private fun getBorderPaint(): Paint =
        borderPaint ?: Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }.also { borderPaint = it }

    private fun getBoxPath(): Path = boxPath ?: Path().also { boxPath = it }
    private fun getTmpPath(): Path = tmpPath ?: Path().also { tmpPath = it }
    private fun getInsetClipPath(): Path = insetClipPath ?: Path().also { insetClipPath = it }
    private fun getSideClipPath(): Path = sideClipPath ?: Path().also { sideClipPath = it }
    private fun getInnerRadiiPx(): FloatArray = innerRadiiPx ?: FloatArray(8).also { innerRadiiPx = it }
    private fun getGradMatrix(): Matrix = gradMatrix ?: Matrix().also { gradMatrix = it }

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
        if (gradientCount > 0) {
            val gArr = gradients ?: Array(NsMasonV2Native.MAX_GRADIENT_LAYERS) { NsCssVisualData.GradientLayer() }
                .also { gradients = it }
            for (i in 0 until gradientCount) {
                gArr[i].copyFrom(visual.gradients[i])
            }
        }

        shadowCount = if ((flags and NsMasonV2Native.VISUAL_HAS_BOX_SHADOW) != 0) {
            visual.boxShadowCount
        } else {
            0
        }
        if (shadowCount > 0) {
            val sArr = shadows ?: Array(NsMasonV2Native.MAX_BOX_SHADOWS) { NsCssVisualData.ShadowSpec() }
                .also { shadows = it }
            for (i in 0 until shadowCount) {
                sArr[i].copyFrom(visual.boxShadows[i])
            }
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
        var anyRadius = false
        for (i in 0 until 4) {
            val rx = if (radiusIsPct[i]) w * (radiusX[i] * 0.01f) else radiusX[i] * density
            val ry = if (radiusIsPct[i]) h * (radiusY[i] * 0.01f) else radiusY[i] * density
            val crx = rx.coerceAtLeast(0f)
            val cry = ry.coerceAtLeast(0f)
            radiiPx[i * 2] = crx
            radiiPx[i * 2 + 1] = cry
            if (crx > 0.01f || cry > 0.01f) anyRadius = true
        }

        // CSS Backgrounds Level 3 corner overlap reduction factor
        if (anyRadius) {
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
        }

        hasRadius = anyRadius
        if (!anyRadius) {
            uniformRadius = true
            uniformRadiusPx = 0f
        } else {
            val r0 = radiiPx[0]
            var uni = true
            for (i in 1 until 8) {
                if (abs(radiiPx[i] - r0) > 0.25f) {
                    uni = false
                    break
                }
            }
            uniformRadius = uni
            uniformRadiusPx = if (uni) r0 else 0f
        }

        // Only construct a Skia Path when needed (shadows, asymmetric/elliptical radii, or clipped gradients)
        if (shadowCount > 0 || gradientCount > 0 || (hasRadius && !uniformRadius)) {
            val bp = getBoxPath()
            bp.reset()
            bp.addRoundRect(boxRect, radiiPx, Path.Direction.CW)
        }
    }

    private fun ensureShaders(w: Float, h: Float) {
        if (!shadersDirty) return
        shadersDirty = false
        if (gradientCount <= 0) {
            cachedShaders = null
            return
        }
        val gArr = gradients ?: return
        val shaders = cachedShaders ?: arrayOfNulls<Shader>(NsMasonV2Native.MAX_GRADIENT_LAYERS).also { cachedShaders = it }
        for (i in 0 until NsMasonV2Native.MAX_GRADIENT_LAYERS) {
            shaders[i] = if (i < gradientCount) buildGradientShader(gArr[i], w, h) else null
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
                    val gm = getGradMatrix()
                    gm.reset()
                    gm.setScale(1f, ry / rx, cx, cy)
                    shader.setLocalMatrix(gm)
                }
                return shader
            }
            NsMasonV2Native.GRADIENT_CONIC -> {
                val cx = if (layer.centerIsPctX) w * layer.centerX else layer.centerX * density
                val cy = if (layer.centerIsPctY) h * layer.centerY else layer.centerY * density
                resolveStops(layer, n, 360f, colors, positions)
                val shader = SweepGradient(cx, cy, colors, positions)
                // Android SweepGradient starts at 3 o'clock (90deg CSS); CSS conic starts at 12 o'clock (0deg)
                val gm = getGradMatrix()
                gm.reset()
                gm.setRotate(layer.angleDeg - 90f, cx, cy)
                shader.setLocalMatrix(gm)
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
        if (gradientCount > 0) ensureShaders(w, h)

        val needTranslate = bounds.left != 0 || bounds.top != 0
        val saveBase = if (needTranslate) {
            canvas.save().also { canvas.translate(bounds.left.toFloat(), bounds.top.toFloat()) }
        } else {
            -1
        }

        // 1. Outer box-shadows (painted bottom-to-top in reverse CSS order)
        val sArr = shadows
        if (shadowCount > 0 && sArr != null) {
            for (i in shadowCount - 1 downTo 0) {
                val sh = sArr[i]
                if (!sh.inset) drawOuterShadow(canvas, sh, w, h)
            }
        }

        // 2. Background color fill (hardware-accelerated drawRect / drawRoundRect fast path)
        if (bgColorArgb != 0) {
            fillPaint.color = applyAlpha(bgColorArgb)
            fillPaint.colorFilter = colorFilter
            when {
                !hasRadius -> canvas.drawRect(0f, 0f, w, h, fillPaint)
                uniformRadius -> canvas.drawRoundRect(0f, 0f, w, h, uniformRadiusPx, uniformRadiusPx, fillPaint)
                else -> canvas.drawPath(getBoxPath(), fillPaint)
            }
        }

        // 3. Gradient layers (back-to-front so CSS layer 0 paints on top)
        val shaders = cachedShaders
        if (gradientCount > 0 && shaders != null) {
            val gp = getGradPaint()
            gp.alpha = drawableAlpha
            gp.colorFilter = colorFilter
            if (!hasRadius) {
                for (i in gradientCount - 1 downTo 0) {
                    val shader = shaders[i] ?: continue
                    gp.shader = shader
                    canvas.drawRect(0f, 0f, w, h, gp)
                }
            } else if (uniformRadius) {
                for (i in gradientCount - 1 downTo 0) {
                    val shader = shaders[i] ?: continue
                    gp.shader = shader
                    canvas.drawRoundRect(0f, 0f, w, h, uniformRadiusPx, uniformRadiusPx, gp)
                }
            } else {
                val gSave = canvas.save()
                canvas.clipPath(getBoxPath())
                for (i in gradientCount - 1 downTo 0) {
                    val shader = shaders[i] ?: continue
                    gp.shader = shader
                    canvas.drawRect(boxRect, gp)
                }
                canvas.restoreToCount(gSave)
            }
            gp.shader = null
        }

        // 4. Inset box-shadows (painted inside padding-box)
        if (shadowCount > 0 && sArr != null) {
            for (i in shadowCount - 1 downTo 0) {
                val sh = sArr[i]
                if (sh.inset) drawInsetShadow(canvas, sh, w, h)
            }
        }

        // 5. Borders (fast uniform path or per-side colored/styled path)
        drawBorders(canvas, w, h)

        if (saveBase >= 0) {
            canvas.restoreToCount(saveBase)
        }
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

        val ir = getInnerRadiiPx()
        for (i in 0 until 8) {
            ir[i] = (radiiPx[i] + spread).coerceAtLeast(0f)
        }
        val tp = getTmpPath()
        tp.reset()
        tp.addRoundRect(tmpRect, ir, Path.Direction.CW)

        val bp = getBoxPath()
        val sp = getShadowPaint()
        val save = canvas.save()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            canvas.clipOutPath(bp)
        } else {
            @Suppress("DEPRECATION")
            canvas.clipPath(bp, Region.Op.DIFFERENCE)
        }
        sp.color = argb
        sp.maskFilter = if (blur >= 0.5f) {
            BlurMaskFilter(blur, BlurMaskFilter.Blur.NORMAL)
        } else {
            null
        }
        canvas.drawPath(tp, sp)
        sp.maskFilter = null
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
        val ir = getInnerRadiiPx()
        for (i in 0 until 4) {
            val dx = if (i == 0 || i == 3) bL else bR
            val dy = if (i == 0 || i == 1) bT else bB
            ir[i * 2] = (radiiPx[i * 2] - dx).coerceAtLeast(0f)
            ir[i * 2 + 1] = (radiiPx[i * 2 + 1] - dy).coerceAtLeast(0f)
        }
        val icp = getInsetClipPath()
        icp.reset()
        icp.addRoundRect(tmpRect, ir, Path.Direction.CW)

        // Frame path: huge outer box minus offset+shrunk cutout (EVEN_ODD)
        val tp = getTmpPath()
        tp.reset()
        tp.fillType = Path.FillType.EVEN_ODD
        tp.addRect(-pad, -pad, w + pad, h + pad, Path.Direction.CW)

        val cutL = bL + spread + ox
        val cutT = bT + spread + oy
        val cutR = w - bR - spread + ox
        val cutB = h - bB - spread + oy
        if (cutR > cutL && cutB > cutT) {
            tmpRect.set(cutL, cutT, cutR, cutB)
            for (i in 0 until 8) {
                ir[i] = (ir[i] - spread).coerceAtLeast(0f)
            }
            tp.addRoundRect(tmpRect, ir, Path.Direction.CW)
        }

        val sp = getShadowPaint()
        val save = canvas.save()
        canvas.clipPath(icp)
        sp.color = argb
        sp.maskFilter = if (blur >= 0.5f) {
            BlurMaskFilter(blur, BlurMaskFilter.Blur.NORMAL)
        } else {
            null
        }
        canvas.drawPath(tp, sp)
        sp.maskFilter = null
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

        // Fast path for non-rounded solid per-side borders (e.g. border-left / border-bottom / border-top):
        // draws crisp rects directly with ZERO Path / clipPath overhead!
        if (!hasRadius &&
            (wT <= 0f || borderStyle[0] == NsMasonV2Native.BORDER_SOLID) &&
            (wR <= 0f || borderStyle[1] == NsMasonV2Native.BORDER_SOLID) &&
            (wB <= 0f || borderStyle[2] == NsMasonV2Native.BORDER_SOLID) &&
            (wL <= 0f || borderStyle[3] == NsMasonV2Native.BORDER_SOLID)
        ) {
            fillPaint.colorFilter = colorFilter
            if (wT > 0f) {
                val c = applyAlpha(borderColorArgb[0])
                if (Color.alpha(c) != 0) {
                    fillPaint.color = c
                    canvas.drawRect(0f, 0f, w, wT.coerceAtMost(h), fillPaint)
                }
            }
            if (wB > 0f) {
                val c = applyAlpha(borderColorArgb[2])
                if (Color.alpha(c) != 0) {
                    fillPaint.color = c
                    canvas.drawRect(0f, (h - wB).coerceAtLeast(0f), w, h, fillPaint)
                }
            }
            if (wL > 0f) {
                val c = applyAlpha(borderColorArgb[3])
                if (Color.alpha(c) != 0) {
                    fillPaint.color = c
                    canvas.drawRect(0f, wT.coerceAtMost(h), wL.coerceAtMost(w), (h - wB).coerceAtLeast(wT), fillPaint)
                }
            }
            if (wR > 0f) {
                val c = applyAlpha(borderColorArgb[1])
                if (Color.alpha(c) != 0) {
                    fillPaint.color = c
                    canvas.drawRect((w - wR).coerceAtLeast(0f), wT.coerceAtMost(h), w, (h - wB).coerceAtLeast(wT), fillPaint)
                }
            }
            return
        }

        // Per-side mitered trapezoid clip so every side has its own width, color, and dash/dot/double style
        val cx = w * 0.5f
        val cy = h * 0.5f
        val scp = getSideClipPath()
        for (side in 0 until 4) {
            val bw = when (side) {
                0 -> wT
                1 -> wR
                2 -> wB
                else -> wL
            }
            if (bw <= 0f) continue
            val col = borderColorArgb[side]
            if (Color.alpha(col) == 0) continue

            scp.reset()
            when (side) {
                0 -> { // Top
                    scp.moveTo(0f, 0f)
                    scp.lineTo(w, 0f)
                    scp.lineTo(w - wR.coerceAtLeast(cx.coerceAtMost(w * 0.5f)), cy.coerceAtMost(wT.coerceAtLeast(h * 0.5f)))
                    scp.lineTo(wL.coerceAtLeast(0f).coerceAtMost(cx), cy.coerceAtMost(wT.coerceAtLeast(h * 0.5f)))
                    scp.close()
                }
                1 -> { // Right
                    scp.moveTo(w, 0f)
                    scp.lineTo(w, h)
                    scp.lineTo(cx.coerceAtLeast(w - wR), h - wB.coerceAtLeast(0f).coerceAtMost(cy))
                    scp.lineTo(cx.coerceAtLeast(w - wR), wT.coerceAtLeast(0f).coerceAtMost(cy))
                    scp.close()
                }
                2 -> { // Bottom
                    scp.moveTo(w, h)
                    scp.lineTo(0f, h)
                    scp.lineTo(wL.coerceAtLeast(0f).coerceAtMost(cx), h - cy.coerceAtMost(wB.coerceAtLeast(h * 0.5f)))
                    scp.lineTo(w - wR.coerceAtLeast(0f).coerceAtMost(cx), h - cy.coerceAtMost(wB.coerceAtLeast(h * 0.5f)))
                    scp.close()
                }
                3 -> { // Left
                    scp.moveTo(0f, h)
                    scp.lineTo(0f, 0f)
                    scp.lineTo(cx.coerceAtMost(wL.coerceAtLeast(w * 0.5f)), wT.coerceAtLeast(0f).coerceAtMost(cy))
                    scp.lineTo(cx.coerceAtMost(wL.coerceAtLeast(w * 0.5f)), h - wB.coerceAtLeast(0f).coerceAtMost(cy))
                    scp.close()
                }
            }

            val save = canvas.save()
            canvas.clipPath(scp)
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

        val bp = getBorderPaint()
        bp.color = argb
        bp.colorFilter = colorFilter

        if (style == NsMasonV2Native.BORDER_DOUBLE && bw >= 3f) {
            val lineW = bw / 3f
            bp.strokeWidth = lineW
            bp.pathEffect = null
            bp.strokeCap = Paint.Cap.BUTT
            drawInsetRoundedStroke(canvas, bp, w, h, lineW * 0.5f)
            drawInsetRoundedStroke(canvas, bp, w, h, bw - lineW * 0.5f)
            return
        }

        bp.strokeWidth = bw
        when (style) {
            NsMasonV2Native.BORDER_DASHED -> {
                val dash = (bw * 3f).coerceAtLeast(4f * density)
                val gap = (bw * 2f).coerceAtLeast(2f * density)
                bp.pathEffect = DashPathEffect(floatArrayOf(dash, gap), 0f)
                bp.strokeCap = Paint.Cap.BUTT
            }
            NsMasonV2Native.BORDER_DOTTED -> {
                val dot = bw.coerceAtLeast(1f)
                bp.pathEffect = DashPathEffect(floatArrayOf(dot, dot * 1.6f), 0f)
                bp.strokeCap = Paint.Cap.ROUND
            }
            else -> {
                bp.pathEffect = null
                bp.strokeCap = Paint.Cap.BUTT
            }
        }
        drawInsetRoundedStroke(canvas, bp, w, h, bw * 0.5f)
        bp.pathEffect = null
    }

    private fun drawInsetRoundedStroke(canvas: Canvas, bp: Paint, w: Float, h: Float, inset: Float) {
        if (inset * 2f >= w || inset * 2f >= h) {
            tmpRect.set(0f, 0f, w, h)
            canvas.drawRect(tmpRect, bp)
            return
        }
        tmpRect.set(inset, inset, w - inset, h - inset)
        if (!hasRadius) {
            canvas.drawRect(tmpRect, bp)
            return
        }
        if (uniformRadius) {
            val r = (uniformRadiusPx - inset).coerceAtLeast(0f)
            canvas.drawRoundRect(tmpRect, r, r, bp)
            return
        }
        val ir = getInnerRadiiPx()
        for (i in 0 until 8) {
            ir[i] = (radiiPx[i] - inset).coerceAtLeast(0f)
        }
        val tp = getTmpPath()
        tp.reset()
        tp.addRoundRect(tmpRect, ir, Path.Direction.CW)
        canvas.drawPath(tp, bp)
    }

    override fun getOutline(outline: Outline) {
        val w = bounds.width()
        val h = bounds.height()
        if (w <= 0 || h <= 0) {
            outline.setEmpty()
            return
        }
        ensureGeometry(w.toFloat(), h.toFloat())
        if (!hasRadius) {
            outline.setRect(0, 0, w, h)
        } else if (uniformRadius) {
            outline.setRoundRect(0, 0, w, h, uniformRadiusPx.coerceIn(0f, min(w, h) * 0.5f))
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            outline.setPath(getBoxPath())
        } else {
            outline.setRoundRect(0, 0, w, h, radiiPx[0].coerceIn(0f, min(w, h) * 0.5f))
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
