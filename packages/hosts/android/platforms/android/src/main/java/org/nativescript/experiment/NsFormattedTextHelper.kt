package org.nativescript.experiment

import android.graphics.Color
import android.graphics.Typeface
import android.text.Layout
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.TextPaint
import android.text.style.AbsoluteSizeSpan
import android.text.style.BackgroundColorSpan
import android.text.style.ClickableSpan
import android.text.style.ForegroundColorSpan
import android.text.style.StrikethroughSpan
import android.text.style.StyleSpan
import android.text.style.TypefaceSpan
import android.text.style.UnderlineSpan
import android.view.View
import org.json.JSONArray
import java.util.Locale
import kotlin.math.roundToInt

/**
 * Decoded result of `FormattedString` JSON spans (`OP_WIDGET_TEXT` `propId = 120`).
 */
data class NsFormattedTextResult(
    val spannable: SpannableStringBuilder,
    val plainText: String,
    val hasLinks: Boolean,
)

/**
 * Shared native rich-text (`FormattedString` / `Span`) builder and `ClickableSpan` hit-tester
 * used identically by both `NsMasonKitBackend` and `NsStandardUniversalAdapter`.
 */
object NsFormattedTextHelper {
    fun parseCssColorArgb(raw: String?): Int? {
        if (raw.isNullOrBlank()) return null
        val s = raw.trim().lowercase(Locale.US)
        if (s == "transparent") return 0
        if (s.startsWith("#")) {
            val hex = s.substring(1)
            return when (hex.length) {
                3 -> {
                    val r = hex[0].digitToIntOrNull(16) ?: return null
                    val g = hex[1].digitToIntOrNull(16) ?: return null
                    val b = hex[2].digitToIntOrNull(16) ?: return null
                    Color.rgb(r * 17, g * 17, b * 17)
                }
                6 -> {
                    val rgb = hex.toIntOrNull(16) ?: return null
                    (0xFF shl 24) or rgb
                }
                8 -> {
                    val rgba = hex.toLongOrNull(16)?.toInt() ?: return null
                    NsAndroidRuntime.rgbaToAndroidColor(rgba)
                }
                else -> null
            }
        }
        if (s.startsWith("rgb(") || s.startsWith("rgba(")) {
            val open = s.indexOf('(')
            val close = s.lastIndexOf(')')
            if (open > 0 && close > open) {
                val nums = s.substring(open + 1, close).split(',').map { it.trim() }
                if (nums.size >= 3) {
                    val r = nums[0].toIntOrNull()?.coerceIn(0, 255) ?: return null
                    val g = nums[1].toIntOrNull()?.coerceIn(0, 255) ?: return null
                    val b = nums[2].toIntOrNull()?.coerceIn(0, 255) ?: return null
                    val a = if (nums.size >= 4) {
                        ((nums[3].toFloatOrNull() ?: 1f) * 255f).roundToInt().coerceIn(0, 255)
                    } else {
                        255
                    }
                    return Color.argb(a, r, g, b)
                }
            }
        }
        return when (s) {
            "black" -> Color.BLACK
            "white" -> Color.WHITE
            "red" -> Color.RED
            "green" -> 0xFF008000.toInt()
            "blue" -> Color.BLUE
            "gray", "grey" -> Color.GRAY
            "yellow" -> Color.YELLOW
            "cyan", "aqua" -> Color.CYAN
            "magenta", "fuchsia" -> Color.MAGENTA
            else -> null
        }
    }

    /**
     * Parses a compact JSON array of span objects:
     * `[{"t":"text","c":"#58A6FF","b":true,"i":false,"u":false,"s":14,"bg":"#1F2937","mono":false,"link":"id"}]`
     * into an Android [SpannableStringBuilder].
     */
    fun buildSpannable(
        json: String,
        density: Float,
        onLinkTap: (String) -> Unit,
    ): NsFormattedTextResult? {
        val trimmed = json.trim()
        if (trimmed.isEmpty()) {
            return NsFormattedTextResult(SpannableStringBuilder(""), "", false)
        }
        val arr = try {
            JSONArray(trimmed)
        } catch (_: Throwable) {
            return null
        }
        val sb = SpannableStringBuilder()
        var hasLinks = false
        val d = density.coerceAtLeast(1f)
        for (idx in 0 until arr.length()) {
            val obj = arr.optJSONObject(idx) ?: continue
            val text = when {
                obj.has("t") -> obj.optString("t", "")
                obj.has("text") -> obj.optString("text", "")
                else -> ""
            }
            if (text.isEmpty()) continue
            val start = sb.length
            sb.append(text)
            val end = sb.length
            val flags = Spanned.SPAN_EXCLUSIVE_EXCLUSIVE

            val colorRaw = if (obj.has("c")) obj.optString("c", "") else obj.optString("color", "")
            val fgColor = parseCssColorArgb(colorRaw)
            if (fgColor != null) {
                sb.setSpan(ForegroundColorSpan(fgColor), start, end, flags)
            }

            val bgRaw = if (obj.has("bg")) obj.optString("bg", "") else obj.optString("backgroundColor", "")
            val bgColor = parseCssColorArgb(bgRaw)
            if (bgColor != null && bgColor != 0) {
                sb.setSpan(BackgroundColorSpan(bgColor), start, end, flags)
            }

            val bold = obj.optBoolean("b", false) || obj.optBoolean("bold", false)
            val italic = obj.optBoolean("i", false) || obj.optBoolean("italic", false)
            val style = when {
                bold && italic -> Typeface.BOLD_ITALIC
                bold -> Typeface.BOLD
                italic -> Typeface.ITALIC
                else -> Typeface.NORMAL
            }
            if (style != Typeface.NORMAL) {
                sb.setSpan(StyleSpan(style), start, end, flags)
            }

            val underline = obj.optBoolean("u", false) || obj.optBoolean("underline", false)
            if (underline) {
                sb.setSpan(UnderlineSpan(), start, end, flags)
            }

            val strike = obj.optBoolean("strike", false) || obj.optBoolean("strikethrough", false)
            if (strike) {
                sb.setSpan(StrikethroughSpan(), start, end, flags)
            }

            val sizeDp = when {
                obj.has("s") -> obj.optDouble("s", Double.NaN)
                obj.has("fontSize") -> obj.optDouble("fontSize", Double.NaN)
                else -> Double.NaN
            }
            if (!sizeDp.isNaN() && sizeDp > 0.0) {
                val px = (sizeDp * d).roundToInt().coerceAtLeast(1)
                sb.setSpan(AbsoluteSizeSpan(px, false), start, end, flags)
            }

            val mono = obj.optBoolean("mono", false) || obj.optBoolean("monospace", false)
            if (mono) {
                sb.setSpan(TypefaceSpan("monospace"), start, end, flags)
            }

            val link = obj.optString("link", "").trim()
            if (link.isNotEmpty()) {
                hasLinks = true
                val explicitFg = fgColor
                val explicitUnderline = underline
                sb.setSpan(
                    object : ClickableSpan() {
                        override fun onClick(widget: View) {
                            onLinkTap(link)
                        }

                        override fun updateDrawState(ds: TextPaint) {
                            if (explicitFg != null) {
                                ds.color = explicitFg
                            } else {
                                ds.color = 0xFF58A6FF.toInt()
                            }
                            ds.isUnderlineText = explicitUnderline
                        }
                    },
                    start,
                    end,
                    flags,
                )
            }
        }
        return NsFormattedTextResult(sb, sb.toString(), hasLinks)
    }

    /**
     * Hit-tests `(x, y)` (in layout coordinates, already adjusted for view padding and scroll)
     * against [layout] and invokes the first matching [ClickableSpan].
     */
    fun hitTestClickableSpan(
        layout: Layout?,
        spanned: Spanned?,
        x: Float,
        y: Float,
        view: View,
    ): Boolean {
        if (layout == null || spanned == null || spanned.isEmpty()) return false
        val lineCount = layout.lineCount
        if (lineCount <= 0) return false
        val yInt = y.toInt()
        if (yInt < 0 || yInt > layout.height) return false
        val line = layout.getLineForVertical(yInt)
        if (x < layout.getLineLeft(line) || x > layout.getLineRight(line)) return false
        val offset = layout.getOffsetForHorizontal(line, x)
        val spans = spanned.getSpans(offset, offset, ClickableSpan::class.java)
        if (spans != null && spans.isNotEmpty()) {
            spans[0].onClick(view)
            return true
        }
        return false
    }
}
