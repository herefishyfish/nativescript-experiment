package org.nativescript.experiment.mason

import android.annotation.SuppressLint
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.Matrix
import android.graphics.Outline
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.RenderEffect
import android.graphics.Shader
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.GradientDrawable
import android.graphics.text.LineBreaker
import android.os.Build
import android.text.Editable
import android.text.InputFilter
import android.text.InputType
import android.text.Layout
import android.text.StaticLayout
import android.text.TextUtils
import android.text.TextWatcher
import android.text.method.PasswordTransformationMethod
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.ViewOutlineProvider
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.Button
import android.widget.EditText
import android.widget.ImageView
import android.widget.SeekBar
import android.widget.TextView
import androidx.appcompat.widget.SwitchCompat
import org.nativescript.experiment.NsAndroidRuntime
import org.nativescript.experiment.NsBackendHost
import org.nativescript.experiment.NsFormattedTextHelper
import org.nativescript.experiment.NsHttpHelper
import org.nativescript.experiment.NsImageHelper
import java.io.File
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

/**
 * Pure native Android view factory, Mason v2.1 CSS visual/typography applier, image loader,
 * rich-text span binder, and form-control wiring for `NsMasonBackend`.
 *
 * Drives REAL Android views directly — zero `MasonView`, zero `NsNativeControlBox`,
 * zero `NsHostedViewBox` wrappers.
 */
internal object NsMasonViews {

    // Cached Typeface.create(Typeface.DEFAULT, weight, italic) for weights 100..900 x {normal, italic}
    private val defaultTypefaceCache = arrayOfNulls<Typeface>(20)
    // Cached custom .ttf/.otf/system font families (e.g. 'Line Awesome Free')
    private val customTypefaceCache = ConcurrentHashMap<String, Typeface>()
    private val missingFontCache = ConcurrentHashMap<String, Boolean>()

    fun resolveCustomTypeface(ctx: Context, familySpec: String): Typeface? {
        val raw = familySpec.trim()
        if (raw.isEmpty()) return null
        customTypefaceCache[raw]?.let { return it }
        if (missingFontCache[raw] == true) return null

        val parts = raw.split(',')
        for (part in parts) {
            val name = part.trim().trim('"', '\'').trim()
            if (name.isEmpty()) continue
            val lower = name.lowercase(Locale.US)
            if (lower == "sans-serif" || lower == "system-ui" || lower == "-apple-system") {
                return Typeface.SANS_SERIF
            }
            if (lower == "serif") return Typeface.SERIF
            if (lower == "monospace") return Typeface.MONOSPACE

            customTypefaceCache[name]?.let {
                customTypefaceCache[raw] = it
                return it
            }

            val loaded = loadBundledFontFile(ctx, name)
            if (loaded != null) {
                customTypefaceCache[name] = loaded
                customTypefaceCache[raw] = loaded
                return loaded
            }
        }
        missingFontCache[raw] = true
        return null
    }

    private fun loadBundledFontFile(ctx: Context, familyName: String): Typeface? {
        val appCtx = ctx.applicationContext ?: ctx
        val normalized = familyName.replace(" ", "").replace("-", "").replace("_", "").lowercase(Locale.US)
        val dirs = arrayOf(
            File(appCtx.filesDir, "app/fonts"),
            File(appCtx.filesDir, "fonts"),
            File(appCtx.filesDir, "app"),
        )
        val exts = arrayOf("", ".ttf", ".otf")
        for (dir in dirs) {
            if (!dir.exists() || !dir.isDirectory) continue
            for (ext in exts) {
                val exact = File(dir, familyName + ext)
                if (exact.isFile) {
                    try {
                        return Typeface.createFromFile(exact)
                    } catch (_: Throwable) {
                    }
                }
            }
            val files = dir.listFiles() ?: continue
            for (f in files) {
                if (!f.isFile) continue
                val fname = f.name
                val lower = fname.lowercase(Locale.US)
                if (!lower.endsWith(".ttf") && !lower.endsWith(".otf")) continue
                val stem = fname.substring(0, fname.lastIndexOf('.'))
                val stemNorm = stem.replace(" ", "").replace("-", "").replace("_", "").lowercase(Locale.US)
                if (stemNorm == normalized || stem.equals(familyName, ignoreCase = true) || stemNorm.startsWith(normalized)) {
                    try {
                        return Typeface.createFromFile(f)
                    } catch (_: Throwable) {
                    }
                }
            }
        }
        val assets = appCtx.assets ?: return null
        val assetDirs = arrayOf("fonts", "app/fonts")
        for (aDir in assetDirs) {
            val list = try {
                assets.list(aDir)
            } catch (_: Throwable) {
                null
            } ?: continue
            for (fname in list) {
                val lower = fname.lowercase(Locale.US)
                if (!lower.endsWith(".ttf") && !lower.endsWith(".otf")) continue
                val stem = fname.substring(0, fname.lastIndexOf('.'))
                val stemNorm = stem.replace(" ", "").replace("-", "").replace("_", "").lowercase(Locale.US)
                if (stemNorm == normalized || stem.equals(familyName, ignoreCase = true) || stemNorm.startsWith(normalized)) {
                    try {
                        return Typeface.createFromAsset(assets, "$aDir/$fname")
                    } catch (_: Throwable) {
                    }
                }
            }
        }
        return null
    }

    private fun getCachedDefaultTypeface(weight: Int, italic: Boolean): Typeface {
        val clamped = weight.coerceIn(100, 900)
        if (!italic) {
            if (clamped == 400) return Typeface.DEFAULT
            if (clamped == 700) return Typeface.DEFAULT_BOLD
        }
        if (clamped % 100 == 0) {
            val idx = ((clamped / 100) - 1) * 2 + (if (italic) 1 else 0)
            defaultTypefaceCache[idx]?.let { return it }
            val created = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                Typeface.create(Typeface.DEFAULT, clamped, italic)
            } else {
                val bold = clamped >= 600
                val style = when {
                    bold && italic -> Typeface.BOLD_ITALIC
                    bold -> Typeface.BOLD
                    italic -> Typeface.ITALIC
                    else -> Typeface.NORMAL
                }
                Typeface.create(Typeface.DEFAULT, style)
            }
            defaultTypefaceCache[idx] = created
            return created
        }
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            Typeface.create(Typeface.DEFAULT, clamped, italic)
        } else {
            val bold = clamped >= 600
            val style = when {
                bold && italic -> Typeface.BOLD_ITALIC
                bold -> Typeface.BOLD
                italic -> Typeface.ITALIC
                else -> Typeface.NORMAL
            }
            Typeface.create(Typeface.DEFAULT, style)
        }
    }

    // Input widget prop IDs (0xA4) matching packages/widget-input/src/index.ts
    const val INPUT_PROP_TEXT = 1
    const val INPUT_PROP_HINT = 2
    const val INPUT_PROP_KEYBOARD_TYPE = 3
    const val INPUT_PROP_SECURE = 4
    const val INPUT_PROP_EDITABLE = 5
    const val INPUT_PROP_MAX_LENGTH = 6
    const val INPUT_PROP_FOCUS = 7
    const val INPUT_PROP_FONT_SIZE = 8
    const val INPUT_PROP_COLOR = 9
    const val INPUT_PROP_HINT_COLOR = 10

    // Switch widget prop IDs (0xAB)
    const val SWITCH_PROP_CHECKED = 1
    const val SWITCH_PROP_ENABLED = 2
    const val SWITCH_PROP_COLOR = 3
    const val SWITCH_PROP_OFF_COLOR = 4

    // Slider widget prop IDs (0xAC)
    const val SLIDER_PROP_VALUE = 1
    const val SLIDER_PROP_MIN_VALUE = 2
    const val SLIDER_PROP_MAX_VALUE = 3
    const val SLIDER_PROP_STEP = 4
    const val SLIDER_PROP_ENABLED = 5
    const val SLIDER_PROP_COLOR = 6

    fun createWidgetView(
        ctx: Context,
        backend: NsMasonBackend,
        nodeId: Int,
        op: Int,
        density: Float,
    ): View {
        val d = density.coerceAtLeast(1f)
        val view: View = when (op) {
            NsAndroidRuntime.OP_WIDGET_TEXT -> TextView(ctx, null, 0, 0).apply {
                setTextColor(0xFFF8FAFC.toInt())
                setTextSize(TypedValue.COMPLEX_UNIT_DIP, 14f)
                includeFontPadding = false
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    breakStrategy = Layout.BREAK_STRATEGY_SIMPLE
                    hyphenationFrequency = Layout.HYPHENATION_FREQUENCY_NONE
                }
                // Explicit non-INHERIT defaults prevent dispatchAttachedToWindow() ->
                // onRtlPropertiesChanged() -> nullLayouts() from discarding TextView.mLayout
                // built during Rust measureNode(). Overridden cleanly for CSS `direction: rtl`.
                layoutDirection = View.LAYOUT_DIRECTION_LTR
                textDirection = View.TEXT_DIRECTION_LTR
                textAlignment = View.TEXT_ALIGNMENT_GRAVITY
            }
            NsAndroidRuntime.OP_WIDGET_BUTTON -> Button(ctx).apply {
                isAllCaps = false
                minWidth = 0
                minHeight = 0
                minimumWidth = 0
                minimumHeight = 0
                stateListAnimator = null
                background = null
                setPadding(0, 0, 0, 0)
                gravity = Gravity.CENTER
                setTextColor(0xFFF8FAFC.toInt())
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
                includeFontPadding = false
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    breakStrategy = Layout.BREAK_STRATEGY_SIMPLE
                    hyphenationFrequency = Layout.HYPHENATION_FREQUENCY_NONE
                }
            }
            NsAndroidRuntime.OP_WIDGET_IMAGE -> ImageView(ctx).apply {
                scaleType = ImageView.ScaleType.FIT_CENTER
                adjustViewBounds = true
            }
            NsAndroidRuntime.OP_WIDGET_SCROLL -> NsMasonScrollView(ctx, backend, nodeId)
            NsAndroidRuntime.OP_WIDGET_INPUT -> EditText(ctx).apply {
                background = null
                setTextColor(0xFFF8FAFC.toInt())
                setHintTextColor(0xFF94A3B8.toInt())
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
                isSingleLine = true
                gravity = Gravity.CENTER_VERTICAL or Gravity.START
                imeOptions = EditorInfo.IME_ACTION_DONE
                inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
                val padH = (12f * d).roundToInt()
                val padV = (4f * d).roundToInt()
                setPadding(padH, padV, padH, padV)
            }
            NsAndroidRuntime.OP_WIDGET_SWITCH -> SwitchCompat(ctx).apply {
                showText = false
            }
            NsAndroidRuntime.OP_WIDGET_SLIDER -> SeekBar(ctx).apply {
                max = 100
                progress = 0
                val tint = ColorStateList.valueOf(0xFF00B894.toInt())
                progressTintList = tint
                thumbTintList = tint
                progressBackgroundTintList = ColorStateList.valueOf(0xFF334155.toInt())
            }
            else -> NsMasonRootLayout(ctx, backend, nodeId)
        }
        if (view.layoutParams == null) {
            view.layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
            )
        }
        return view
    }

    /**
     * 3-tier native Android background applier for binary host/widget props (`backgroundColor`,
     * `borderWidth`, `borderColor`, `cornerRadius`):
     *  - Tier 1 (solid color only): zero-Paint/Path `ColorDrawable` mutated in place
     *  - Tier 2 (uniform radius and/or uniform solid border): native hardware-accelerated `GradientDrawable`
     *    mutated in place (draws via GPU `drawRoundRect`/`drawRect`, zero `SkPath` tessellation!)
     */
    fun applySimpleBackgroundDrawable(view: View, rec: NsMasonBackend.NodeRecord, density: Float) {
        val hasBorder = rec.borderWidthPx > 0
        val hasRadius = rec.cornerRadiusPx > 0f
        val hasBg = rec.bgColorArgb != 0
        val hasSimple = hasBg || hasBorder || hasRadius
        if (!hasSimple && !rec.hasRustVisual) {
            val cur = view.background
            if (cur is NsCssDrawable || cur is GradientDrawable || cur is ColorDrawable) {
                view.background = null
            }
            return
        }
        if (!hasBorder && !hasRadius) {
            if (!hasBg) {
                val cur = view.background
                if (cur is NsCssDrawable || cur is GradientDrawable || cur is ColorDrawable) {
                    view.background = null
                }
                return
            }
            val existing = view.background as? ColorDrawable
            if (existing != null) {
                if (existing.color != rec.bgColorArgb) {
                    existing.color = rec.bgColorArgb
                }
            } else {
                view.background = ColorDrawable(rec.bgColorArgb)
            }
            return
        }
        val gd = (view.background as? GradientDrawable) ?: GradientDrawable().also {
            view.background = it
        }
        gd.setColor(rec.bgColorArgb)
        gd.cornerRadius = rec.cornerRadiusPx
        if (hasBorder) {
            gd.setStroke(rec.borderWidthPx, if (rec.borderColorArgb != 0) rec.borderColorArgb else Color.BLACK)
        } else {
            gd.setStroke(0, 0)
        }
        if (view.clipToOutline) {
            view.invalidateOutline()
        }
    }

    /**
     * Applies full resolved Rust `ns_visual_style_t` (`NsCssVisualData`) natively onto a real
     * Android `View` (gradients, outer/inset box-shadow, per-side styled borders, per-corner
     * elliptical/% radii, clip-path, z-index, transform + transform-origin, filter,
     * pointer-events, object-fit + object-position, and full Web Typography).
     */
    fun applyVisualStyle(
        view: View,
        rec: NsMasonBackend.NodeRecord,
        visual: NsCssVisualData,
        density: Float,
        host: NsBackendHost,
    ) {
        val d = density.coerceAtLeast(1f)
        val flags = visual.visualFlags

        var outerShadow = false
        if ((flags and NsMasonV2Native.VISUAL_HAS_BOX_SHADOW) != 0) {
            for (i in 0 until visual.boxShadowCount) {
                if (!visual.boxShadows[i].inset) {
                    outerShadow = true
                    break
                }
            }
        }
        rec.hasOuterBoxShadow = outerShadow

        // 1. Background, gradients, outer/inset box-shadow, per-side borders, elliptical/% radii
        val hasGradient = (flags and NsMasonV2Native.VISUAL_HAS_GRADIENT) != 0 && visual.gradientCount > 0
        val hasShadow = (flags and NsMasonV2Native.VISUAL_HAS_BOX_SHADOW) != 0 && visual.boxShadowCount > 0
        val hasVisBorder = (flags and NsMasonV2Native.VISUAL_HAS_BORDER) != 0
        val hasVisRadius = (flags and NsMasonV2Native.VISUAL_HAS_RADIUS) != 0
        val needsDrawable =
            (flags and (
                NsMasonV2Native.VISUAL_HAS_BG_COLOR or
                    NsMasonV2Native.VISUAL_HAS_GRADIENT or
                    NsMasonV2Native.VISUAL_HAS_BORDER or
                    NsMasonV2Native.VISUAL_HAS_RADIUS or
                    NsMasonV2Native.VISUAL_HAS_BOX_SHADOW
                )) != 0 ||
                rec.bgColorArgb != 0 ||
                rec.borderWidthPx > 0 ||
                rec.cornerRadiusPx > 0f

        if (needsDrawable) {
            // Fast path: when there are no gradients/shadows, radii are uniform non-% circular (or 0),
            // and borders are none or uniform solid, use lightweight ColorDrawable / GradientDrawable!
            var useFastDrawable = !hasGradient && !hasShadow
            var fastBg = if ((flags and NsMasonV2Native.VISUAL_HAS_BG_COLOR) != 0) visual.bgColorArgb else rec.bgColorArgb
            var fastRadiusPx = rec.cornerRadiusPx
            var fastBorderPx = rec.borderWidthPx
            var fastBorderColor = if (rec.borderColorArgb != 0) rec.borderColorArgb else Color.BLACK

            if (useFastDrawable && hasVisRadius) {
                val r0 = visual.radiusX[0].coerceAtLeast(0f)
                for (i in 0 until 4) {
                    if (visual.radiusIsPct[i] ||
                        abs(visual.radiusX[i] - r0) > 0.01f ||
                        abs(visual.radiusY[i] - r0) > 0.01f
                    ) {
                        useFastDrawable = false
                        break
                    }
                }
                if (useFastDrawable) fastRadiusPx = r0 * d
            }
            if (useFastDrawable && hasVisBorder) {
                val bw0 = visual.borderWidth[0].coerceAtLeast(0f)
                val bs0 = visual.borderStyle[0]
                val bc0 = visual.borderColorArgb[0]
                for (i in 0 until 4) {
                    val st = visual.borderStyle[i]
                    val bw = visual.borderWidth[i].coerceAtLeast(0f)
                    if (abs(bw - bw0) > 0.01f || st != bs0 ||
                        (bw > 0f && (st != NsMasonV2Native.BORDER_SOLID || visual.borderColorArgb[i] != bc0))
                    ) {
                        useFastDrawable = false
                        break
                    }
                }
                if (useFastDrawable) {
                    fastBorderPx = if (bs0 == NsMasonV2Native.BORDER_SOLID && bw0 > 0f) {
                        (bw0 * d).roundToInt().coerceAtLeast(1)
                    } else {
                        0
                    }
                    fastBorderColor = bc0
                }
            }

            if (useFastDrawable) {
                if (fastBorderPx <= 0 && fastRadiusPx <= 0f) {
                    if (fastBg == 0) {
                        val cur = view.background
                        if (cur is NsCssDrawable || cur is GradientDrawable || cur is ColorDrawable) {
                            view.background = null
                        }
                    } else {
                        val cd = view.background as? ColorDrawable
                        if (cd != null) {
                            if (cd.color != fastBg) cd.color = fastBg
                        } else {
                            view.background = ColorDrawable(fastBg)
                        }
                    }
                } else {
                    val gd = (view.background as? GradientDrawable) ?: GradientDrawable().also {
                        view.background = it
                    }
                    gd.setColor(fastBg)
                    gd.cornerRadius = fastRadiusPx
                    if (fastBorderPx > 0) {
                        gd.setStroke(fastBorderPx, fastBorderColor)
                    } else {
                        gd.setStroke(0, 0)
                    }
                    if (rec.clipFlag && !rec.hasClipOutline) {
                        view.clipToOutline = true
                        if (view is ViewGroup) {
                            view.clipChildren = true
                            view.clipToPadding = true
                        }
                    }
                    if (view.clipToOutline) {
                        view.invalidateOutline()
                    }
                }
            } else {
                val drawable = (view.background as? NsCssDrawable) ?: NsCssDrawable(d).also {
                    view.background = it
                }
                drawable.updateFromVisual(
                    visual = visual,
                    fallbackBgColor = rec.bgColorArgb,
                    fallbackBorderWidthPx = rec.borderWidthPx,
                    fallbackBorderColor = rec.borderColorArgb,
                    fallbackCornerRadiusPx = rec.cornerRadiusPx,
                )
                if (!drawable.hasVisibleContent() && view.background === drawable) {
                    view.background = null
                } else {
                    if (rec.clipFlag && !rec.hasClipOutline) {
                        view.clipToOutline = true
                        if (view is ViewGroup) {
                            view.clipChildren = true
                            view.clipToPadding = true
                        }
                    }
                    if (view.clipToOutline) {
                        view.invalidateOutline()
                    }
                }
            }
        } else {
            val cur = view.background
            if (cur is NsCssDrawable || cur is GradientDrawable || cur is ColorDrawable) {
                view.background = null
            }
        }

        // 2. Opacity & visibility
        if ((flags and NsMasonV2Native.VISUAL_HAS_OPACITY) != 0) {
            val clamped = visual.opacity.coerceIn(0f, 1f)
            rec.baseOpacity = clamped
            view.alpha = clamped
        }
        val vis = when (visual.visibility) {
            1 -> View.INVISIBLE
            2 -> View.GONE
            else -> if (rec.displayNone) View.GONE else rec.visibility
        }
        if (view.visibility != vis) {
            view.visibility = vis
        }

        // 3. z-index (translationZ + transparent default shadow so CSS box-shadow stays exact)
        rec.zIndex = visual.zIndex
        val targetTz = if ((flags and NsMasonV2Native.VISUAL_HAS_Z_INDEX) != 0) {
            visual.zIndex.coerceIn(-1000, 1000) * 0.01f * d
        } else {
            0f
        }
        if (view.translationZ != targetTz) {
            view.translationZ = targetTz
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && targetTz != 0f) {
                view.outlineAmbientShadowColor = Color.TRANSPARENT
                view.outlineSpotShadowColor = Color.TRANSPARENT
            }
        }

        // 4. Layout direction (LTR / RTL)
        val layoutDir = if (visual.direction == NsMasonV2Native.DIR_RTL) {
            View.LAYOUT_DIRECTION_RTL
        } else {
            View.LAYOUT_DIRECTION_LTR
        }
        if (view.layoutDirection != layoutDir) {
            view.layoutDirection = layoutDir
        }

        // 5. Clip-path (container Canvas.clipPath or leaf ViewOutlineProvider)
        applyClipPath(view, rec, visual, d)

        // 6. Full CSS transform + transform-origin
        if ((flags and NsMasonV2Native.VISUAL_HAS_TRANSFORM) != 0 && visual.transform.hasTransform) {
            val target = rec.transformSpec ?: NsCssVisualData.TransformSpec().also { rec.transformSpec = it }
            target.copyFrom(visual.transform)
            applyViewTransform(view, target, d)
        } else if (rec.transformSpec != null) {
            rec.transformSpec = null
            resetViewTransform(view)
        }

        // 7. CSS filter (ColorMatrixColorFilter + API 31+ RenderEffect.createBlurEffect)
        applyCssFilters(view, rec, visual, d)

        // 8. pointer-events: none / auto
        val peNone = visual.pointerEvents == NsMasonV2Native.POINTER_EVENTS_NONE
        if (rec.pointerEventsNone != peNone) {
            rec.pointerEventsNone = peNone
            if (view is NsMasonRootLayout) {
                view.pointerEventsNone = peNone
            }
            if (peNone) {
                view.isClickable = false
                view.isFocusable = false
            } else if (host.isNodeClickable(rec.nodeId)) {
                view.isClickable = true
                view.isFocusable = true
            }
        }

        // 9. Full Web Typography on real TextView / Button
        if (view is TextView && (flags and NsMasonV2Native.VISUAL_HAS_TEXT_STYLE) != 0) {
            applyWebTypography(view, rec, visual, d)
        }

        // 10. object-fit + object-position on ImageView
        if (view is ImageView) {
            val hasCustomPos = !visual.objectPosIsPctX || !visual.objectPosIsPctY ||
                abs(visual.objectPosX - 0.5f) > 0.001f || abs(visual.objectPosY - 0.5f) > 0.001f
            if (visual.objectFit != NsMasonV2Native.OBJECT_FIT_FILL || hasCustomPos || rec.hasObjectFitStyle) {
                rec.hasObjectFitStyle = true
                rec.objectFit = visual.objectFit
                rec.objectPosX = visual.objectPosX
                rec.objectPosY = visual.objectPosY
                rec.objectPosIsPctX = visual.objectPosIsPctX
                rec.objectPosIsPctY = visual.objectPosIsPctY
                applyImageObjectFit(view, rec, d)
            }
        }
    }

    private fun applyClipPath(
        view: View,
        rec: NsMasonBackend.NodeRecord,
        visual: NsCssVisualData,
        density: Float,
    ) {
        val hasClip = (visual.visualFlags and NsMasonV2Native.VISUAL_HAS_CLIP_PATH) != 0 &&
            visual.clipPath.kind != NsMasonV2Native.CLIP_NONE

        if (view is NsMasonRootLayout) {
            view.setClipPath(if (hasClip) visual.clipPath else null, density)
            return
        }

        if (!hasClip) {
            if (rec.hasClipOutline) {
                rec.hasClipOutline = false
                rec.clipPathSpec = null
                view.outlineProvider = ViewOutlineProvider.BACKGROUND
                view.clipToOutline = false
                view.invalidateOutline()
            }
            return
        }

        val spec = rec.clipPathSpec ?: NsCssVisualData.ClipPathSpec().also { rec.clipPathSpec = it }
        spec.copyFrom(visual.clipPath)
        val scratchPath = Path()
        rec.hasClipOutline = true
        view.outlineProvider = object : ViewOutlineProvider() {
            override fun getOutline(v: View, outline: Outline) {
                val w = v.width
                val h = v.height
                if (w <= 0 || h <= 0) {
                    outline.setEmpty()
                    return
                }
                if (!NsClipPathHelper.buildClipPath(spec, w.toFloat(), h.toFloat(), density, scratchPath)) {
                    outline.setEmpty()
                    return
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    outline.setPath(scratchPath)
                } else {
                    try {
                        @Suppress("DEPRECATION")
                        outline.setConvexPath(scratchPath)
                    } catch (_: IllegalArgumentException) {
                        outline.setRect(0, 0, w, h)
                    }
                }
                outline.alpha = 1f
            }
        }
        view.clipToOutline = true
        view.invalidateOutline()
    }

    /**
     * Applies decomposed CSS 2D affine transform (`translationX/Y`, `scaleX/Y`, `rotation`,
     * `pivotX/Y` from `transform-origin`, plus Canvas skew matrix fallback on containers).
     * Re-invoked after layout whenever `%` origin or `%` translation depends on view bounds.
     */
    fun applyViewTransform(view: View, spec: NsCssVisualData.TransformSpec, density: Float) {
        val w = view.width.toFloat()
        val h = view.height.toFloat()
        val pivotX = if (spec.originIsPctX) w * spec.originX else spec.originX * density
        val pivotY = if (spec.originIsPctY) h * spec.originY else spec.originY * density
        view.pivotX = pivotX
        view.pivotY = pivotY

        val a = spec.matrix[0]
        val b = spec.matrix[1]
        val c = spec.matrix[2]
        val d = spec.matrix[3]
        val tx = spec.matrix[4] * density + spec.translatePctX * w
        val ty = spec.matrix[5] * density + spec.translatePctY * h

        val sx = hypot(a.toDouble(), b.toDouble()).toFloat()
        val det = a * d - b * c
        val sy = if (sx > 1e-6f) det / sx else 1f
        val rotDeg = Math.toDegrees(atan2(b.toDouble(), a.toDouble())).toFloat()

        view.translationX = tx
        view.translationY = ty
        view.scaleX = if (sx > 1e-6f) sx else 1f
        view.scaleY = if (abs(sy) > 1e-6f) sy else 1f
        view.rotation = rotDeg

        if (view is NsMasonRootLayout) {
            val shear = if (sx > 1e-6f) (a * c + b * d) / (sx * sx) else 0f
            if (abs(shear) > 1e-4f) {
                val m = Matrix()
                m.setSkew(shear, 0f, pivotX, pivotY)
                view.setSkewMatrix(m)
            } else {
                view.setSkewMatrix(null)
            }
        }
    }

    private fun resetViewTransform(view: View) {
        view.translationX = 0f
        view.translationY = 0f
        view.scaleX = 1f
        view.scaleY = 1f
        view.rotation = 0f
        if (view is NsMasonRootLayout) {
            view.setSkewMatrix(null)
        }
    }

    private fun applyCssFilters(
        view: View,
        rec: NsMasonBackend.NodeRecord,
        visual: NsCssVisualData,
        density: Float,
    ) {
        val count = if ((visual.visualFlags and NsMasonV2Native.VISUAL_HAS_FILTER) != 0) {
            visual.filterCount
        } else {
            0
        }

        if (count <= 0) {
            if (rec.hasCssFilter) {
                rec.hasCssFilter = false
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    view.setRenderEffect(null)
                }
                if (rec.hasFilterLayer) {
                    rec.hasFilterLayer = false
                    view.setLayerType(View.LAYER_TYPE_NONE, null)
                }
            }
            return
        }

        var blurPx = 0f
        var hasCm = false
        val combined = ColorMatrix()
        val step = ColorMatrix()

        for (i in 0 until count) {
            val fl = visual.filters[i]
            when (fl.kind) {
                NsMasonV2Native.FILTER_BLUR -> {
                    blurPx = max(blurPx, fl.value * density)
                }
                NsMasonV2Native.FILTER_GRAYSCALE -> {
                    val amt = fl.value.coerceIn(0f, 1f)
                    step.reset()
                    step.setSaturation(1f - amt)
                    combined.postConcat(step)
                    hasCm = true
                }
                NsMasonV2Native.FILTER_SATURATE -> {
                    val amt = fl.value.coerceAtLeast(0f)
                    step.reset()
                    step.setSaturation(amt)
                    combined.postConcat(step)
                    hasCm = true
                }
                NsMasonV2Native.FILTER_SEPIA -> {
                    val s = fl.value.coerceIn(0f, 1f)
                    val inv = 1f - s
                    step.set(
                        floatArrayOf(
                            0.393f * s + inv, 0.769f * s, 0.189f * s, 0f, 0f,
                            0.349f * s, 0.686f * s + inv, 0.168f * s, 0f, 0f,
                            0.272f * s, 0.534f * s, 0.131f * s + inv, 0f, 0f,
                            0f, 0f, 0f, 1f, 0f,
                        ),
                    )
                    combined.postConcat(step)
                    hasCm = true
                }
                NsMasonV2Native.FILTER_BRIGHTNESS -> {
                    val b = fl.value.coerceAtLeast(0f)
                    step.reset()
                    step.setScale(b, b, b, 1f)
                    combined.postConcat(step)
                    hasCm = true
                }
                NsMasonV2Native.FILTER_CONTRAST -> {
                    val c = fl.value.coerceAtLeast(0f)
                    val t = 127.5f * (1f - c)
                    step.set(
                        floatArrayOf(
                            c, 0f, 0f, 0f, t,
                            0f, c, 0f, 0f, t,
                            0f, 0f, c, 0f, t,
                            0f, 0f, 0f, 1f, 0f,
                        ),
                    )
                    combined.postConcat(step)
                    hasCm = true
                }
                NsMasonV2Native.FILTER_INVERT -> {
                    val amt = fl.value.coerceIn(0f, 1f)
                    val s = 1f - 2f * amt
                    val t = 255f * amt
                    step.set(
                        floatArrayOf(
                            s, 0f, 0f, 0f, t,
                            0f, s, 0f, 0f, t,
                            0f, 0f, s, 0f, t,
                            0f, 0f, 0f, 1f, 0f,
                        ),
                    )
                    combined.postConcat(step)
                    hasCm = true
                }
                NsMasonV2Native.FILTER_HUE_ROTATE -> {
                    val rad = fl.value.toDouble() * PI / 180.0
                    val cs = cos(rad).toFloat()
                    val sn = sin(rad).toFloat()
                    step.set(
                        floatArrayOf(
                            0.213f + cs * 0.787f - sn * 0.213f, 0.715f - cs * 0.715f - sn * 0.715f, 0.072f - cs * 0.072f + sn * 0.928f, 0f, 0f,
                            0.213f - cs * 0.213f + sn * 0.143f, 0.715f + cs * 0.285f + sn * 0.140f, 0.072f - cs * 0.072f - sn * 0.283f, 0f, 0f,
                            0.213f - cs * 0.213f - sn * 0.787f, 0.715f - cs * 0.715f + sn * 0.715f, 0.072f + cs * 0.928f + sn * 0.072f, 0f, 0f,
                            0f, 0f, 0f, 1f, 0f,
                        ),
                    )
                    combined.postConcat(step)
                    hasCm = true
                }
                NsMasonV2Native.FILTER_OPACITY -> {
                    val a = fl.value.coerceIn(0f, 1f)
                    step.reset()
                    step.setScale(1f, 1f, 1f, a)
                    combined.postConcat(step)
                    hasCm = true
                }
            }
        }

        rec.hasCssFilter = true
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val blurEffect = if (blurPx >= 0.5f) {
                RenderEffect.createBlurEffect(blurPx, blurPx, Shader.TileMode.CLAMP)
            } else {
                null
            }
            val cmEffect = if (hasCm) {
                RenderEffect.createColorFilterEffect(ColorMatrixColorFilter(combined))
            } else {
                null
            }
            val finalEffect = when {
                blurEffect != null && cmEffect != null -> RenderEffect.createChainEffect(blurEffect, cmEffect)
                blurEffect != null -> blurEffect
                else -> cmEffect
            }
            view.setRenderEffect(finalEffect)
            if (rec.hasFilterLayer) {
                rec.hasFilterLayer = false
                view.setLayerType(View.LAYER_TYPE_NONE, null)
            }
        } else if (hasCm) {
            val layerPaint = Paint().apply {
                colorFilter = ColorMatrixColorFilter(combined)
            }
            view.setLayerType(View.LAYER_TYPE_HARDWARE, layerPaint)
            rec.hasFilterLayer = true
        } else if (rec.hasFilterLayer) {
            rec.hasFilterLayer = false
            view.setLayerType(View.LAYER_TYPE_NONE, null)
        }
    }

    private fun applyWebTypography(
        tv: TextView,
        rec: NsMasonBackend.NodeRecord,
        visual: NsCssVisualData,
        density: Float,
    ) {
        if (visual.textColorArgb != 0 && tv.currentTextColor != visual.textColorArgb) {
            tv.setTextColor(visual.textColorArgb)
        }
        val fontSp = visual.fontSize.coerceAtLeast(1f)
        if (abs(rec.lastFontSizeSp - fontSp) > 0.01f) {
            rec.lastFontSizeSp = fontSp
            tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, fontSp)
            rec.contentDirty = true
        }

        // Font weight + style (italic/oblique) with cached Typeface lookup (preserve custom .ttf/.otf fontFamily!)
        val italic = visual.fontStyle == NsMasonV2Native.FONT_STYLE_ITALIC ||
            visual.fontStyle == NsMasonV2Native.FONT_STYLE_OBLIQUE
        val weight = visual.fontWeight.coerceIn(100, 900)
        val customTf = rec.customTypeface
        val targetTf = if (customTf != null) {
            customTf
        } else {
            val curTf = tv.typeface
            if (curTf == null || curTf === Typeface.DEFAULT || curTf === Typeface.DEFAULT_BOLD) {
                getCachedDefaultTypeface(weight, italic)
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                if (curTf.weight == weight && curTf.isItalic == italic) {
                    curTf
                } else {
                    getCachedDefaultTypeface(weight, italic)
                }
            } else {
                val bold = weight >= 600
                val style = when {
                    bold && italic -> Typeface.BOLD_ITALIC
                    bold -> Typeface.BOLD
                    italic -> Typeface.ITALIC
                    else -> Typeface.NORMAL
                }
                if (curTf.style == style) curTf else Typeface.create(curTf, style)
            }
        }
        if (tv.typeface !== targetTf) {
            tv.typeface = targetTf
            rec.contentDirty = true
        }

        // line-height (px or unitless multiplier)
        if (visual.lineHeight > 0f) {
            rec.hasExplicitLineHeight = true
            if (visual.lineHeightIsPx) {
                val lhPx = (visual.lineHeight * density).roundToInt().coerceAtLeast(1)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    if (tv.lineHeight != lhPx) {
                        tv.lineHeight = lhPx
                        rec.contentDirty = true
                    }
                } else {
                    val fontH = tv.paint.getFontMetricsInt(null)
                    val extra = (lhPx - fontH).toFloat().coerceAtLeast(0f)
                    if (abs(tv.lineSpacingExtra - extra) > 0.01f || abs(tv.lineSpacingMultiplier - 1f) > 0.001f) {
                        tv.setLineSpacing(extra, 1f)
                        rec.contentDirty = true
                    }
                }
            } else {
                if (abs(tv.lineSpacingExtra) > 0.01f || abs(tv.lineSpacingMultiplier - visual.lineHeight) > 0.001f) {
                    tv.setLineSpacing(0f, visual.lineHeight)
                    rec.contentDirty = true
                }
            }
        }

        // letter-spacing (Android TextView expects em units)
        val targetLs = visual.letterSpacing / fontSp
        if (abs(tv.letterSpacing - targetLs) > 1e-4f) {
            tv.letterSpacing = targetLs
            rec.contentDirty = true
        }

        // text-decoration-line (underline & line-through via Paint flags)
        val prevPf = tv.paintFlags
        var pf = prevPf
        pf = if ((visual.decorationLine and NsMasonV2Native.TEXT_DECO_UNDERLINE) != 0) {
            pf or Paint.UNDERLINE_TEXT_FLAG
        } else {
            pf and Paint.UNDERLINE_TEXT_FLAG.inv()
        }
        pf = if ((visual.decorationLine and NsMasonV2Native.TEXT_DECO_LINE_THROUGH) != 0) {
            pf or Paint.STRIKE_THRU_TEXT_FLAG
        } else {
            pf and Paint.STRIKE_THRU_TEXT_FLAG.inv()
        }
        if (pf != prevPf) {
            tv.paintFlags = pf
        }

        // text-transform (uppercase / lowercase / capitalize)
        rec.textTransform = visual.textTransform
        if (rec.formattedSpannable == null && rec.lastText != null) {
            val transformed = transformText(rec.lastText!!, rec.textTransform)
            if (tv.text?.toString() != transformed) {
                tv.text = transformed
                rec.contentDirty = true
            }
        }

        // text-shadow (primary shadow natively via setShadowLayer)
        if (visual.textShadowCount > 0) {
            val sh = visual.textShadows[0]
            val blurPx = (sh.blur * density).coerceAtLeast(0.01f)
            tv.setShadowLayer(blurPx, sh.offsetX * density, sh.offsetY * density, sh.colorArgb)
            rec.hasTextShadow = true
        } else if (rec.hasTextShadow) {
            tv.setShadowLayer(0f, 0f, 0f, 0)
            rec.hasTextShadow = false
        }

        // text-align (+ API 29+ inter-word justification)
        val vert = if (rec.widgetOpcode == NsAndroidRuntime.OP_WIDGET_BUTTON) {
            Gravity.CENTER_VERTICAL
        } else {
            Gravity.TOP
        }
        val targetGravity = when (visual.textAlign) {
            NsMasonV2Native.TEXT_ALIGN_CENTER -> Gravity.CENTER_HORIZONTAL or vert
            NsMasonV2Native.TEXT_ALIGN_RIGHT -> Gravity.RIGHT or vert
            NsMasonV2Native.TEXT_ALIGN_END -> Gravity.END or vert
            NsMasonV2Native.TEXT_ALIGN_LEFT -> Gravity.LEFT or vert
            else -> Gravity.START or vert
        }
        if (tv.gravity != targetGravity) {
            tv.gravity = targetGravity
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val targetJust = if (visual.textAlign == NsMasonV2Native.TEXT_ALIGN_JUSTIFY) {
                LineBreaker.JUSTIFICATION_MODE_INTER_WORD
            } else {
                LineBreaker.JUSTIFICATION_MODE_NONE
            }
            if (tv.justificationMode != targetJust) {
                tv.justificationMode = targetJust
            }
        }

        // white-space, line-clamp, and text-overflow: ellipsis
        val maxL = when {
            visual.lineClamp > 0 -> visual.lineClamp
            visual.whiteSpace == NsMasonV2Native.WHITE_SPACE_NOWRAP -> 1
            else -> Int.MAX_VALUE
        }
        if (tv.maxLines != maxL) {
            tv.maxLines = maxL
            rec.contentDirty = true
        }
        val targetEllipsize = if (visual.textOverflow == NsMasonV2Native.TEXT_OVERFLOW_ELLIPSIS || visual.lineClamp > 0) {
            TextUtils.TruncateAt.END
        } else {
            null
        }
        if (tv.ellipsize != targetEllipsize) {
            tv.ellipsize = targetEllipsize
            rec.contentDirty = true
        }

        // text-direction (RTL / LTR)
        val targetTextDir = if (visual.direction == NsMasonV2Native.DIR_RTL) {
            View.TEXT_DIRECTION_RTL
        } else {
            View.TEXT_DIRECTION_LTR
        }
        if (tv.textDirection != targetTextDir) {
            tv.textDirection = targetTextDir
        }

        // font-variant-numeric OpenType features (tabular-nums, slashed-zero, etc.)
        val fvn = visual.fontVariantNumeric
        val targetFvn = if (fvn == 0) {
            null
        } else {
            val sb = StringBuilder(24)
            if ((fvn and NsMasonV2Native.FVN_TABULAR_NUMS) != 0) sb.append("tnum,")
            if ((fvn and NsMasonV2Native.FVN_LINING_NUMS) != 0) sb.append("lnum,")
            if ((fvn and NsMasonV2Native.FVN_OLDSTYLE_NUMS) != 0) sb.append("onum,")
            if ((fvn and NsMasonV2Native.FVN_SLASHED_ZERO) != 0) sb.append("zero,")
            if ((fvn and NsMasonV2Native.FVN_ORDINAL) != 0) sb.append("ordn,")
            if (sb.isNotEmpty() && sb[sb.length - 1] == ',') sb.setLength(sb.length - 1)
            if (sb.isNotEmpty()) sb.toString() else null
        }
        if (tv.fontFeatureSettings != targetFvn) {
            tv.fontFeatureSettings = targetFvn
            rec.contentDirty = true
        }
    }

    fun transformText(raw: String, mode: Int): String = when (mode) {
        NsMasonV2Native.TEXT_TRANSFORM_UPPERCASE -> raw.uppercase(Locale.getDefault())
        NsMasonV2Native.TEXT_TRANSFORM_LOWERCASE -> raw.lowercase(Locale.getDefault())
        NsMasonV2Native.TEXT_TRANSFORM_CAPITALIZE -> {
            val sb = StringBuilder(raw.length)
            var capNext = true
            for (ch in raw) {
                if (ch.isWhitespace()) {
                    capNext = true
                    sb.append(ch)
                } else if (capNext) {
                    sb.append(ch.titlecaseChar())
                    capNext = false
                } else {
                    sb.append(ch)
                }
            }
            sb.toString()
        }
        else -> raw
    }

    fun applyImageObjectFit(img: ImageView, rec: NsMasonBackend.NodeRecord, density: Float) {
        val isCentered = rec.objectPosIsPctX && rec.objectPosIsPctY &&
            abs(rec.objectPosX - 0.5f) < 0.001f && abs(rec.objectPosY - 0.5f) < 0.001f

        if (isCentered) {
            img.scaleType = when (rec.objectFit) {
                NsMasonV2Native.OBJECT_FIT_FILL -> ImageView.ScaleType.FIT_XY
                NsMasonV2Native.OBJECT_FIT_CONTAIN -> ImageView.ScaleType.FIT_CENTER
                NsMasonV2Native.OBJECT_FIT_COVER -> ImageView.ScaleType.CENTER_CROP
                NsMasonV2Native.OBJECT_FIT_NONE -> ImageView.ScaleType.CENTER
                NsMasonV2Native.OBJECT_FIT_SCALE_DOWN -> ImageView.ScaleType.CENTER_INSIDE
                else -> ImageView.ScaleType.FIT_CENTER
            }
            return
        }

        val vw = (img.width - img.paddingLeft - img.paddingRight).toFloat()
        val vh = (img.height - img.paddingTop - img.paddingBottom).toFloat()
        val dr = img.drawable
        val dw = dr?.intrinsicWidth?.toFloat() ?: 0f
        val dh = dr?.intrinsicHeight?.toFloat() ?: 0f
        if (vw <= 0f || vh <= 0f || dw <= 0f || dh <= 0f) {
            img.scaleType = when (rec.objectFit) {
                NsMasonV2Native.OBJECT_FIT_COVER -> ImageView.ScaleType.CENTER_CROP
                NsMasonV2Native.OBJECT_FIT_FILL -> ImageView.ScaleType.FIT_XY
                NsMasonV2Native.OBJECT_FIT_NONE -> ImageView.ScaleType.CENTER
                NsMasonV2Native.OBJECT_FIT_SCALE_DOWN -> ImageView.ScaleType.CENTER_INSIDE
                else -> ImageView.ScaleType.FIT_CENTER
            }
            return
        }

        val sx: Float
        val sy: Float
        when (rec.objectFit) {
            NsMasonV2Native.OBJECT_FIT_FILL -> {
                sx = vw / dw
                sy = vh / dh
            }
            NsMasonV2Native.OBJECT_FIT_COVER -> {
                val s = max(vw / dw, vh / dh)
                sx = s
                sy = s
            }
            NsMasonV2Native.OBJECT_FIT_NONE -> {
                sx = 1f
                sy = 1f
            }
            NsMasonV2Native.OBJECT_FIT_SCALE_DOWN -> {
                val s = min(1f, min(vw / dw, vh / dh))
                sx = s
                sy = s
            }
            else -> { // CONTAIN
                val s = min(vw / dw, vh / dh)
                sx = s
                sy = s
            }
        }

        val scaledW = dw * sx
        val scaledH = dh * sy
        val dx = if (rec.objectPosIsPctX) (vw - scaledW) * rec.objectPosX else rec.objectPosX * density
        val dy = if (rec.objectPosIsPctY) (vh - scaledH) * rec.objectPosY else rec.objectPosY * density

        val m = Matrix()
        m.setScale(sx, sy)
        m.postTranslate(dx, dy)
        img.scaleType = ImageView.ScaleType.MATRIX
        img.imageMatrix = m
    }

    fun applyTextWeight(tv: TextView, rec: NsMasonBackend.NodeRecord, arg0: Int) {
        if (rec.customTypeface != null) {
            if (tv.typeface !== rec.customTypeface) {
                tv.typeface = rec.customTypeface
            }
            return
        }
        val weight = when {
            arg0 == 0 -> 400
            arg0 == 1 -> 700
            arg0 in 100..900 -> arg0
            else -> 400
        }
        val italic = tv.typeface?.isItalic == true
        val target = getCachedDefaultTypeface(weight, italic)
        if (tv.typeface !== target) {
            tv.typeface = target
        }
    }

    fun applyTextMaxLines(tv: TextView, maxLines: Int) {
        if (maxLines > 0) {
            tv.maxLines = maxLines
            tv.ellipsize = TextUtils.TruncateAt.END
        } else {
            tv.maxLines = Int.MAX_VALUE
            tv.ellipsize = null
        }
    }

    fun applyImageSrc(img: ImageView, src: String) {
        val raw = src.trim()
        if (raw.isEmpty()) {
            NsHttpHelper.cancelImageLoad(img)
            img.setImageDrawable(null)
            return
        }
        val resolved = if (raw.startsWith("~/")) {
            val appCtx = img.context?.applicationContext ?: img.context
            if (appCtx != null) File(appCtx.filesDir, "app/" + raw.substring(2)).absolutePath else raw
        } else {
            raw
        }
        when {
            resolved.startsWith("res://") -> NsImageHelper.loadResourceInto(img, resolved)
            resolved.startsWith("http://") || resolved.startsWith("https://") -> NsHttpHelper.loadImageInto(img, resolved)
            resolved.startsWith("data:") -> {
                NsHttpHelper.cancelImageLoad(img)
                NsImageHelper.decodeBase64(resolved)?.let { img.setImageBitmap(it) }
            }
            else -> {
                if (NsHttpHelper.getActiveImageLoaderName() != "builtin") {
                    NsHttpHelper.loadImageInto(img, resolved)
                } else {
                    NsHttpHelper.cancelImageLoad(img)
                    val path = if (resolved.startsWith("file://")) resolved.removePrefix("file://") else resolved
                    NsImageHelper.decodeFileWithExif(path)?.let { img.setImageBitmap(it) }
                }
            }
        }
    }

    fun applyImageScaleType(img: ImageView, mode: Int) {
        img.scaleType = when (mode) {
            0 -> ImageView.ScaleType.CENTER
            2 -> ImageView.ScaleType.CENTER_CROP
            3 -> ImageView.ScaleType.FIT_XY
            4 -> ImageView.ScaleType.CENTER_INSIDE
            else -> ImageView.ScaleType.FIT_CENTER
        }
    }

    fun applyImageTint(img: ImageView, rgba: Int) {
        if (rgba == 0) {
            img.clearColorFilter()
        } else {
            img.setColorFilter(NsAndroidRuntime.rgbaToAndroidColor(rgba), PorterDuff.Mode.SRC_IN)
        }
        img.invalidate()
    }

    @SuppressLint("ClickableViewAccessibility")
    fun applyFormattedSpans(
        rec: NsMasonBackend.NodeRecord,
        tv: TextView,
        spansJson: String,
        host: NsBackendHost,
    ) {
        val result = NsFormattedTextHelper.buildSpannable(spansJson, host.getDensity()) { link ->
            host.emitNodeValueEvent(rec.nodeId, "spanTap", link)
        } ?: return
        rec.lastText = result.plainText
        rec.formattedSpannable = result.spannable
        rec.hasSpanLinks = result.hasLinks
        rec.cachedLinkLayout = null
        rec.cachedLinkLayoutWidth = -1
        tv.text = result.spannable

        if (result.hasLinks) {
            val slop = ViewConfiguration.get(tv.context).scaledTouchSlop.toFloat().coerceAtLeast(8f)
            var downX = 0f
            var downY = 0f
            tv.setOnTouchListener { v, event ->
                val spanned = rec.formattedSpannable ?: return@setOnTouchListener false
                when (event.actionMasked) {
                    MotionEvent.ACTION_DOWN -> {
                        downX = event.x
                        downY = event.y
                        !v.isClickable
                    }
                    MotionEvent.ACTION_UP -> {
                        if (abs(event.x - downX) <= slop && abs(event.y - downY) <= slop) {
                            val innerW = (tv.width - tv.paddingLeft - tv.paddingRight).coerceAtLeast(1)
                            val layout = tv.layout ?: if (rec.cachedLinkLayout != null && rec.cachedLinkLayoutWidth == innerW) {
                                rec.cachedLinkLayout
                            } else {
                                StaticLayout.Builder
                                    .obtain(spanned, 0, spanned.length, tv.paint, innerW)
                                    .setAlignment(Layout.Alignment.ALIGN_NORMAL)
                                    .build()
                                    .also {
                                        rec.cachedLinkLayout = it
                                        rec.cachedLinkLayoutWidth = innerW
                                    }
                            }
                            NsFormattedTextHelper.hitTestClickableSpan(
                                layout,
                                spanned,
                                event.x - tv.paddingLeft,
                                event.y - tv.paddingTop,
                                v,
                            )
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

    fun wireControlListeners(rec: NsMasonBackend.NodeRecord, host: NsBackendHost) {
        when (val v = rec.view) {
            is EditText -> {
                v.addTextChangedListener(object : TextWatcher {
                    override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
                    override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
                    override fun afterTextChanged(s: Editable?) {
                        if (rec.suppressEvents) return
                        val next = s?.toString() ?: ""
                        rec.lastText = next
                        host.emitNodeValueEvent(rec.nodeId, "textChange", next)
                    }
                })
                v.setOnEditorActionListener { _, actionId, event ->
                    val isDone = actionId == EditorInfo.IME_ACTION_DONE ||
                        actionId == EditorInfo.IME_ACTION_GO ||
                        actionId == EditorInfo.IME_ACTION_SEARCH ||
                        actionId == EditorInfo.IME_ACTION_SEND ||
                        (event != null && event.keyCode == KeyEvent.KEYCODE_ENTER && event.action == KeyEvent.ACTION_DOWN)
                    if (isDone) {
                        host.emitNodeValueEvent(rec.nodeId, "returnPress", v.text?.toString() ?: "")
                    }
                    false
                }
            }
            is SwitchCompat -> {
                applySwitchColors(v, rec.switchOnColor, rec.switchOffColor)
                v.setOnCheckedChangeListener { _, isChecked ->
                    if (rec.suppressEvents) return@setOnCheckedChangeListener
                    host.emitNodeValueEvent(rec.nodeId, "checkedChange", if (isChecked) "true" else "false")
                }
            }
            is SeekBar -> {
                syncSeekBar(rec, v)
                v.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                    override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
                        if (!fromUser || rec.suppressEvents) return
                        val steps = v.max.coerceAtLeast(1)
                        val span = (rec.sliderMax - rec.sliderMin).coerceAtLeast(0.0001f)
                        val raw = rec.sliderMin + (progress.toFloat() / steps.toFloat()) * span
                        val value = if (rec.sliderStep > 0f) {
                            (rec.sliderMin + ((raw - rec.sliderMin) / rec.sliderStep).roundToInt() * rec.sliderStep)
                                .coerceIn(rec.sliderMin, rec.sliderMax)
                        } else {
                            raw.coerceIn(rec.sliderMin, rec.sliderMax)
                        }
                        rec.sliderValue = value
                        val formatted = if (abs(value - value.roundToInt().toFloat()) < 0.0001f) {
                            value.roundToInt().toString()
                        } else {
                            String.format(Locale.US, "%.2f", value)
                        }
                        host.emitNodeValueEvent(rec.nodeId, "valueChange", formatted)
                    }

                    override fun onStartTrackingTouch(seekBar: SeekBar?) {}
                    override fun onStopTrackingTouch(seekBar: SeekBar?) {}
                })
            }
        }
    }

    fun applyControlProp(rec: NsMasonBackend.NodeRecord, op: Int, propId: Int, arg0: Int) {
        when (op) {
            NsAndroidRuntime.OP_WIDGET_INPUT -> {
                val et = rec.view as? EditText ?: return
                when (propId) {
                    INPUT_PROP_KEYBOARD_TYPE -> {
                        rec.inputKeyboardType = arg0
                        applyInputType(rec, et)
                    }
                    INPUT_PROP_SECURE -> {
                        rec.inputSecure = arg0 != 0
                        applyInputType(rec, et)
                    }
                    INPUT_PROP_EDITABLE -> {
                        val editable = arg0 != 0
                        et.isEnabled = editable
                        et.isFocusable = editable
                        et.isFocusableInTouchMode = editable
                        et.alpha = if (editable) rec.baseOpacity else rec.baseOpacity * 0.55f
                    }
                    INPUT_PROP_MAX_LENGTH -> {
                        et.filters = if (arg0 > 0) arrayOf(InputFilter.LengthFilter(arg0)) else emptyArray()
                    }
                    INPUT_PROP_FOCUS -> {
                        val imm = et.context.getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager
                        if (arg0 != 0) {
                            et.requestFocus()
                            imm?.showSoftInput(et, InputMethodManager.SHOW_IMPLICIT)
                        } else {
                            et.clearFocus()
                            imm?.hideSoftInputFromWindow(et.windowToken, 0)
                        }
                    }
                    INPUT_PROP_FONT_SIZE -> et.setTextSize(TypedValue.COMPLEX_UNIT_SP, Float.fromBits(arg0).coerceAtLeast(1f))
                    INPUT_PROP_COLOR -> et.setTextColor(NsAndroidRuntime.rgbaToAndroidColor(arg0))
                    INPUT_PROP_HINT_COLOR -> et.setHintTextColor(NsAndroidRuntime.rgbaToAndroidColor(arg0))
                }
            }
            NsAndroidRuntime.OP_WIDGET_SWITCH -> {
                val sw = rec.view as? SwitchCompat ?: return
                when (propId) {
                    SWITCH_PROP_CHECKED -> {
                        val checked = arg0 != 0
                        if (sw.isChecked != checked) {
                            rec.suppressEvents = true
                            try { sw.isChecked = checked } finally { rec.suppressEvents = false }
                        }
                    }
                    SWITCH_PROP_ENABLED -> {
                        val enabled = arg0 != 0
                        sw.isEnabled = enabled
                        sw.alpha = if (enabled) rec.baseOpacity else rec.baseOpacity * 0.45f
                    }
                    SWITCH_PROP_COLOR -> {
                        rec.switchOnColor = NsAndroidRuntime.rgbaToAndroidColor(arg0)
                        applySwitchColors(sw, rec.switchOnColor, rec.switchOffColor)
                    }
                    SWITCH_PROP_OFF_COLOR -> {
                        rec.switchOffColor = NsAndroidRuntime.rgbaToAndroidColor(arg0)
                        applySwitchColors(sw, rec.switchOnColor, rec.switchOffColor)
                    }
                }
            }
            NsAndroidRuntime.OP_WIDGET_SLIDER -> {
                val sb = rec.view as? SeekBar ?: return
                when (propId) {
                    SLIDER_PROP_VALUE -> Float.fromBits(arg0).takeIf { it.isFinite() }?.let {
                        rec.sliderValue = it; syncSeekBar(rec, sb)
                    }
                    SLIDER_PROP_MIN_VALUE -> Float.fromBits(arg0).takeIf { it.isFinite() }?.let {
                        rec.sliderMin = it; syncSeekBar(rec, sb)
                    }
                    SLIDER_PROP_MAX_VALUE -> Float.fromBits(arg0).takeIf { it.isFinite() }?.let {
                        rec.sliderMax = it; syncSeekBar(rec, sb)
                    }
                    SLIDER_PROP_STEP -> Float.fromBits(arg0).takeIf { it.isFinite() }?.let {
                        rec.sliderStep = it.coerceAtLeast(0f); syncSeekBar(rec, sb)
                    }
                    SLIDER_PROP_ENABLED -> {
                        val enabled = arg0 != 0
                        sb.isEnabled = enabled
                        sb.alpha = if (enabled) rec.baseOpacity else rec.baseOpacity * 0.45f
                    }
                    SLIDER_PROP_COLOR -> {
                        val tint = ColorStateList.valueOf(NsAndroidRuntime.rgbaToAndroidColor(arg0))
                        sb.progressTintList = tint
                        sb.thumbTintList = tint
                    }
                }
            }
        }
    }

    fun applyControlStr(rec: NsMasonBackend.NodeRecord, propId: Int, value: String) {
        val et = rec.view as? EditText ?: return
        when (propId) {
            INPUT_PROP_TEXT -> {
                rec.lastText = value
                if ((et.text?.toString() ?: "") != value) {
                    rec.suppressEvents = true
                    try {
                        et.setText(value)
                        et.setSelection(value.length)
                    } finally {
                        rec.suppressEvents = false
                    }
                }
            }
            INPUT_PROP_HINT -> et.hint = value
        }
    }

    private fun applyInputType(rec: NsMasonBackend.NodeRecord, et: EditText) {
        val selStart = et.selectionStart.coerceAtLeast(0)
        val selEnd = et.selectionEnd.coerceAtLeast(selStart)
        val baseType = when (rec.inputKeyboardType) {
            1 -> InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS
            2 -> InputType.TYPE_CLASS_NUMBER
            3 -> InputType.TYPE_CLASS_PHONE
            4 -> InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            5 -> InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
            else -> InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
        }
        val prev = rec.suppressEvents
        rec.suppressEvents = true
        try {
            et.inputType = if (rec.inputSecure) {
                if (rec.inputKeyboardType == 2 || rec.inputKeyboardType == 5) {
                    InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD
                } else {
                    InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
                }
            } else {
                baseType
            }
            et.transformationMethod = if (rec.inputSecure) PasswordTransformationMethod.getInstance() else null
            val len = et.text?.length ?: 0
            et.setSelection(selStart.coerceAtMost(len), selEnd.coerceAtMost(len))
        } finally {
            rec.suppressEvents = prev
        }
    }

    private fun applySwitchColors(sw: SwitchCompat, onColor: Int, offColor: Int) {
        val states = arrayOf(
            intArrayOf(android.R.attr.state_checked),
            intArrayOf(-android.R.attr.state_checked),
        )
        val trackOn = Color.argb(128, Color.red(onColor), Color.green(onColor), Color.blue(onColor))
        val trackOff = Color.argb(150, Color.red(offColor), Color.green(offColor), Color.blue(offColor))
        sw.thumbTintList = ColorStateList(states, intArrayOf(onColor, 0xFFE2E8F0.toInt()))
        sw.trackTintList = ColorStateList(states, intArrayOf(trackOn, trackOff))
    }

    private fun syncSeekBar(rec: NsMasonBackend.NodeRecord, sb: SeekBar) {
        val minVal = rec.sliderMin
        val maxVal = rec.sliderMax.coerceAtLeast(minVal + 0.0001f)
        val span = maxVal - minVal
        val steps = if (rec.sliderStep > 0f) (span / rec.sliderStep).roundToInt().coerceIn(1, 10000) else 1000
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
}
