package org.nativescript.experiment.collectionview

import android.graphics.Color
import android.text.TextUtils
import android.view.Gravity
import android.widget.ImageView
import org.json.JSONArray
import org.json.JSONObject
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.BadgeSpec
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.CompiledTemplate
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.ContainerKind
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.ContainerSpec
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.DEFAULT_BADGE_BG
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.DEFAULT_BADGE_TEXT
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.DEFAULT_TEMPLATE_NAME
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.DEFAULT_TEXT_COLOR
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.DIM_MATCH
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.DIM_WRAP
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.ImageSpec
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.NodeSpec
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.SPAN_SIZE_FULL
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.TextSpec
import java.util.Locale

/**
 * Cold-path JSON template compiler, item map unwrapper, and color/CSS parsing utilities for
 * [NsCollectionViewTemplates].
 */
internal object NsCollectionViewTemplatesParser {
    private const val MAX_COLOR_CACHE = 512
    private val colorCache = HashMap<String, Int>(64)

    /** Built-in fallback template used when an item references an unregistered template name. */
    fun createFallbackTemplate(viewType: Int): CompiledTemplate {
        val textNode = TextSpec(
            text = "",
            bind = "title",
            fontSizeSp = 15f,
            bold = false,
            italic = false,
            color = DEFAULT_TEXT_COLOR,
            colorBind = null,
            maxLines = 2,
            align = Gravity.START,
            ellipsize = TextUtils.TruncateAt.END,
            widthDp = DIM_MATCH,
            heightDp = DIM_WRAP,
            weight = 0f,
            marginLeftDp = 0f,
            marginTopDp = 0f,
            marginRightDp = 0f,
            marginBottomDp = 0f,
            padLeftDp = 12f,
            padTopDp = 10f,
            padRightDp = 12f,
            padBottomDp = 10f,
            bgColor = null,
            cornerRadiusDp = 0f,
            borderWidthDp = 0f,
            borderColor = null,
            alignSelf = Gravity.NO_GRAVITY,
            visibleBind = null,
            bgBind = null,
            opacityBind = null,
            padLeftBind = null,
            tapAction = null,
        )
        return CompiledTemplate(
            name = DEFAULT_TEMPLATE_NAME,
            viewType = viewType,
            spanSize = 1,
            heightDp = -1f,
            root = textNode,
        )
    }

    /**
     * Parses `templatesJson` (accepts either a JSON array of template objects or a JSON map of
     * `{ templateName: templateDef }`) into compiled templates with sequential integer `viewType`s.
     */
    fun compileTemplatesJson(json: String): List<CompiledTemplate> {
        val trimmed = json.trim()
        if (trimmed.isEmpty()) return emptyList()
        val out = ArrayList<CompiledTemplate>()
        var nextType = 0
        try {
            if (trimmed.startsWith("[")) {
                val arr = JSONArray(trimmed)
                for (i in 0 until arr.length()) {
                    val obj = arr.optJSONObject(i) ?: continue
                    val name = obj.optString("name", "").trim().ifEmpty { DEFAULT_TEMPLATE_NAME }
                    val compiled = parseTemplateObject(name, obj, nextType)
                    if (compiled != null) {
                        out.add(compiled)
                        nextType++
                    }
                }
            } else if (trimmed.startsWith("{")) {
                val mapObj = JSONObject(trimmed)
                val keys = mapObj.keys()
                while (keys.hasNext()) {
                    val key = keys.next()
                    val obj = mapObj.optJSONObject(key) ?: continue
                    val name = obj.optString("name", "").trim().ifEmpty { key }
                    val compiled = parseTemplateObject(name, obj, nextType)
                    if (compiled != null) {
                        out.add(compiled)
                        nextType++
                    }
                }
            }
        } catch (_: Throwable) {
            // Malformed JSON never crashes UI thread
        }
        return out
    }

    private fun parseTemplateObject(name: String, obj: JSONObject, viewType: Int): CompiledTemplate? {
        val rootObj = obj.optJSONObject("root") ?: obj
        val rootSpec = parseNodeSpec(rootObj) ?: return null
        val spanSize = parseSpanSize(obj.opt("spanSize"))
        val heightDp = optPositiveFloat(obj, "height", -1f)
        return CompiledTemplate(
            name = name,
            viewType = viewType,
            spanSize = spanSize,
            heightDp = heightDp,
            root = rootSpec,
        )
    }

    private fun parseSpanSize(raw: Any?): Int = when (raw) {
        null, JSONObject.NULL -> 1
        is Number -> {
            val n = raw.toInt()
            if (n < 0) SPAN_SIZE_FULL else n.coerceAtLeast(1)
        }
        is String -> {
            val s = raw.trim().lowercase(Locale.US)
            if (s == "full" || s == "all" || s == "match") SPAN_SIZE_FULL
            else s.toIntOrNull()?.coerceAtLeast(1) ?: 1
        }
        else -> 1
    }

    private fun parseNodeSpec(obj: JSONObject): NodeSpec? {
        val type = obj.optString("type", "").trim().lowercase(Locale.US)
        val widthDp = parseDimDp(obj.opt("width"), defaultDim = when (type) {
            "row", "col", "box", "stack" -> DIM_MATCH
            else -> DIM_WRAP
        })
        val heightDp = parseDimDp(obj.opt("height"), defaultDim = DIM_WRAP)
        val weight = optNonNegFloat(obj, "weight", 0f)
        val margins = parseEdges(obj, "margin")
        val pads = parseEdges(obj, "padding")
        val bgColor = parseColorFast(obj.opt("bgColor") ?: obj.opt("backgroundColor"))
        val cornerRadiusDp = optNonNegFloat(obj, "cornerRadius", 0f)
        val borderWidthDp = optNonNegFloat(obj, "borderWidth", 0f)
        val borderColor = parseColorFast(obj.opt("borderColor"))
        val alignSelf = parseAlignSelf(obj.optString("alignSelf", ""))
        val visibleBind = optNonBlankString(obj, "visibleBind")
        val bgBind = optNonBlankString(obj, "bgBind")
        val opacityBind = optNonBlankString(obj, "opacityBind")
        val padLeftBind = optNonBlankString(obj, "padLeftBind")
        val tapAction = optNonBlankString(obj, "tapAction")

        return when (type) {
            "row", "col", "box", "stack" -> {
                val kind = when (type) {
                    "row" -> ContainerKind.ROW
                    "col" -> ContainerKind.COL
                    else -> ContainerKind.BOX
                }
                val gapDp = optNonNegFloat(obj, "gap", 0f)
                val gravity = parseContainerGravity(
                    kind,
                    obj.optString("justifyContent", ""),
                    obj.optString("alignItems", ""),
                )
                val childrenArr = obj.optJSONArray("children")
                val childList = ArrayList<NodeSpec>(childrenArr?.length() ?: 0)
                if (childrenArr != null) {
                    for (i in 0 until childrenArr.length()) {
                        val childObj = childrenArr.optJSONObject(i) ?: continue
                        parseNodeSpec(childObj)?.let { childList.add(it) }
                    }
                }
                ContainerSpec(
                    kind = kind,
                    gravity = gravity,
                    gapDp = gapDp,
                    children = childList.toTypedArray(),
                    widthDp = widthDp,
                    heightDp = heightDp,
                    weight = weight,
                    marginLeftDp = margins[0],
                    marginTopDp = margins[1],
                    marginRightDp = margins[2],
                    marginBottomDp = margins[3],
                    padLeftDp = pads[0],
                    padTopDp = pads[1],
                    padRightDp = pads[2],
                    padBottomDp = pads[3],
                    bgColor = bgColor,
                    cornerRadiusDp = cornerRadiusDp,
                    borderWidthDp = borderWidthDp,
                    borderColor = borderColor,
                    alignSelf = alignSelf,
                    visibleBind = visibleBind,
                    bgBind = bgBind,
                    opacityBind = opacityBind,
                    padLeftBind = padLeftBind,
                    tapAction = tapAction,
                )
            }

            "text" -> {
                val text = obj.optString("text", "")
                val bind = optNonBlankString(obj, "bind")
                val fontSizeSp = optPositiveFloat(obj, "fontSize", 14f)
                val bold = obj.optBoolean("bold", false)
                val italic = obj.optBoolean("italic", false)
                val color = parseColorFast(obj.opt("color"))
                val colorBind = optNonBlankString(obj, "colorBind")
                val maxLines = obj.optInt("maxLines", 0).coerceAtLeast(0)
                val align = parseTextAlign(obj.optString("align", ""))
                val ellipsize = parseEllipsize(obj.optString("ellipsize", if (maxLines > 0) "end" else ""))
                TextSpec(
                    text = text,
                    bind = bind,
                    fontSizeSp = fontSizeSp,
                    bold = bold,
                    italic = italic,
                    color = color,
                    colorBind = colorBind,
                    maxLines = maxLines,
                    align = align,
                    ellipsize = ellipsize,
                    widthDp = widthDp,
                    heightDp = heightDp,
                    weight = weight,
                    marginLeftDp = margins[0],
                    marginTopDp = margins[1],
                    marginRightDp = margins[2],
                    marginBottomDp = margins[3],
                    padLeftDp = pads[0],
                    padTopDp = pads[1],
                    padRightDp = pads[2],
                    padBottomDp = pads[3],
                    bgColor = bgColor,
                    cornerRadiusDp = cornerRadiusDp,
                    borderWidthDp = borderWidthDp,
                    borderColor = borderColor,
                    alignSelf = alignSelf,
                    visibleBind = visibleBind,
                    bgBind = bgBind,
                    opacityBind = opacityBind,
                    padLeftBind = padLeftBind,
                    tapAction = tapAction,
                )
            }

            "image" -> {
                val src = obj.optString("src", "")
                val bind = optNonBlankString(obj, "bind")
                val scaleType = parseScaleType(obj.optString("scaleType", "centerCrop"))
                val placeholderColor = parseColorFast(obj.opt("placeholderColor"))
                val tintColor = parseColorFast(obj.opt("tintColor"))
                val tintBind = optNonBlankString(obj, "tintBind")
                ImageSpec(
                    src = src,
                    bind = bind,
                    scaleType = scaleType,
                    placeholderColor = placeholderColor,
                    tintColor = tintColor,
                    tintBind = tintBind,
                    widthDp = widthDp,
                    heightDp = heightDp,
                    weight = weight,
                    marginLeftDp = margins[0],
                    marginTopDp = margins[1],
                    marginRightDp = margins[2],
                    marginBottomDp = margins[3],
                    padLeftDp = pads[0],
                    padTopDp = pads[1],
                    padRightDp = pads[2],
                    padBottomDp = pads[3],
                    bgColor = bgColor ?: placeholderColor,
                    cornerRadiusDp = cornerRadiusDp,
                    borderWidthDp = borderWidthDp,
                    borderColor = borderColor,
                    alignSelf = alignSelf,
                    visibleBind = visibleBind,
                    bgBind = bgBind,
                    opacityBind = opacityBind,
                    padLeftBind = padLeftBind,
                    tapAction = tapAction,
                )
            }

            "badge" -> {
                val text = obj.optString("text", "")
                val bind = optNonBlankString(obj, "bind")
                val fontSizeSp = optPositiveFloat(obj, "fontSize", 11f)
                val bold = obj.optBoolean("bold", true)
                val color = parseColorFast(obj.opt("color")) ?: DEFAULT_BADGE_TEXT
                val colorBind = optNonBlankString(obj, "colorBind")
                val hideWhenEmpty = obj.optBoolean("hideWhenEmpty", true)
                val hasCustomPadding = obj.has("padding") || obj.has("paddingLeft") || obj.has("paddingTop")
                val badgePadL = if (hasCustomPadding) pads[0] else 8f
                val badgePadT = if (hasCustomPadding) pads[1] else 3f
                val badgePadR = if (hasCustomPadding) pads[2] else 8f
                val badgePadB = if (hasCustomPadding) pads[3] else 3f
                val badgeRadius = if (obj.has("cornerRadius")) cornerRadiusDp else 12f
                BadgeSpec(
                    text = text,
                    bind = bind,
                    fontSizeSp = fontSizeSp,
                    bold = bold,
                    color = color,
                    colorBind = colorBind,
                    hideWhenEmpty = hideWhenEmpty,
                    widthDp = widthDp,
                    heightDp = heightDp,
                    weight = weight,
                    marginLeftDp = margins[0],
                    marginTopDp = margins[1],
                    marginRightDp = margins[2],
                    marginBottomDp = margins[3],
                    padLeftDp = badgePadL,
                    padTopDp = badgePadT,
                    padRightDp = badgePadR,
                    padBottomDp = badgePadB,
                    bgColor = bgColor ?: DEFAULT_BADGE_BG,
                    cornerRadiusDp = badgeRadius,
                    borderWidthDp = borderWidthDp,
                    borderColor = borderColor,
                    alignSelf = alignSelf,
                    visibleBind = visibleBind,
                    bgBind = bgBind,
                    opacityBind = opacityBind,
                    padLeftBind = padLeftBind,
                    tapAction = tapAction,
                )
            }

            else -> null
        }
    }

    /* ============================================================================
     * JSON -> Fast Plain Kotlin Map Item Parsing (runs ONCE on data change)
     * ============================================================================ */

    fun jsonObjectToMap(obj: JSONObject): HashMap<String, Any?> {
        val map = HashMap<String, Any?>(obj.length().coerceAtLeast(4))
        val keys = obj.keys()
        while (keys.hasNext()) {
            val k = keys.next()
            val v = obj.opt(k)
            map[k] = unwrapJsonValue(v)
        }
        return map
    }

    private fun unwrapJsonValue(v: Any?): Any? = when (v) {
        null, JSONObject.NULL -> null
        is JSONObject -> jsonObjectToMap(v)
        is JSONArray -> {
            val list = ArrayList<Any?>(v.length())
            for (i in 0 until v.length()) {
                list.add(unwrapJsonValue(v.opt(i)))
            }
            list
        }
        else -> v
    }

    /* ============================================================================
     * Parsing Utilities (cold-path + bounded color cache)
     * ============================================================================ */

    fun parseColorFast(raw: Any?): Int? {
        when (raw) {
            null, JSONObject.NULL -> return null
            is Number -> return raw.toInt()
            is String -> {
                val s = raw.trim()
                if (s.isEmpty()) return null
                colorCache[s]?.let { return it }
                val parsed = parseColorString(s) ?: return null
                if (colorCache.size < MAX_COLOR_CACHE) {
                    colorCache[s] = parsed
                }
                return parsed
            }
            else -> return null
        }
    }

    private fun parseColorString(s: String): Int? {
        if (s.startsWith("#")) {
            val hex = s.substring(1)
            return try {
                when (hex.length) {
                    6 -> (0xFF000000L or hex.toLong(16)).toInt()
                    8 -> hex.toLong(16).toInt()
                    3 -> {
                        val r = hex[0].digitToInt(16)
                        val g = hex[1].digitToInt(16)
                        val b = hex[2].digitToInt(16)
                        (0xFF shl 24) or ((r * 17) shl 16) or ((g * 17) shl 8) or (b * 17)
                    }
                    4 -> {
                        val a = hex[0].digitToInt(16)
                        val r = hex[1].digitToInt(16)
                        val g = hex[2].digitToInt(16)
                        val b = hex[3].digitToInt(16)
                        ((a * 17) shl 24) or ((r * 17) shl 16) or ((g * 17) shl 8) or (b * 17)
                    }
                    else -> null
                }
            } catch (_: Throwable) {
                null
            }
        }
        return try {
            Color.parseColor(s)
        } catch (_: Throwable) {
            null
        }
    }

    private fun parseDimDp(raw: Any?, defaultDim: Float): Float = when (raw) {
        null, JSONObject.NULL -> defaultDim
        is Number -> {
            val f = raw.toFloat()
            if (f.isFinite() && f >= 0f) f else defaultDim
        }
        is String -> when (raw.trim().lowercase(Locale.US)) {
            "match", "match_parent", "100%", "fill" -> DIM_MATCH
            "wrap", "wrap_content", "auto" -> DIM_WRAP
            else -> raw.trim().toFloatOrNull()?.takeIf { it.isFinite() && it >= 0f } ?: defaultDim
        }
        else -> defaultDim
    }

    /** Returns `[left, top, right, bottom]` in dp. */
    private fun parseEdges(obj: JSONObject, prefix: String): FloatArray {
        val out = floatArrayOf(0f, 0f, 0f, 0f)
        val raw = obj.opt(prefix)
        when (raw) {
            is Number -> {
                val v = raw.toFloat().takeIf { it.isFinite() } ?: 0f
                out[0] = v; out[1] = v; out[2] = v; out[3] = v
            }
            is JSONArray -> {
                when (raw.length()) {
                    1 -> {
                        val v = raw.optDouble(0, 0.0).toFloat()
                        out[0] = v; out[1] = v; out[2] = v; out[3] = v
                    }
                    2 -> {
                        val v = raw.optDouble(0, 0.0).toFloat() // vertical
                        val h = raw.optDouble(1, 0.0).toFloat() // horizontal
                        out[0] = h; out[1] = v; out[2] = h; out[3] = v
                    }
                    4 -> {
                        // CSS order: [top, right, bottom, left]
                        out[1] = raw.optDouble(0, 0.0).toFloat()
                        out[2] = raw.optDouble(1, 0.0).toFloat()
                        out[3] = raw.optDouble(2, 0.0).toFloat()
                        out[0] = raw.optDouble(3, 0.0).toFloat()
                    }
                }
            }
            is JSONObject -> {
                out[0] = raw.optDouble("left", 0.0).toFloat()
                out[1] = raw.optDouble("top", 0.0).toFloat()
                out[2] = raw.optDouble("right", 0.0).toFloat()
                out[3] = raw.optDouble("bottom", 0.0).toFloat()
            }
        }
        if (obj.has("${prefix}Left")) out[0] = obj.optDouble("${prefix}Left", out[0].toDouble()).toFloat()
        if (obj.has("${prefix}Top")) out[1] = obj.optDouble("${prefix}Top", out[1].toDouble()).toFloat()
        if (obj.has("${prefix}Right")) out[2] = obj.optDouble("${prefix}Right", out[2].toDouble()).toFloat()
        if (obj.has("${prefix}Bottom")) out[3] = obj.optDouble("${prefix}Bottom", out[3].toDouble()).toFloat()
        return out
    }

    private fun parseContainerGravity(kind: ContainerKind, justify: String, align: String): Int {
        var g = 0
        val j = justify.trim().lowercase(Locale.US)
        val a = align.trim().lowercase(Locale.US)
        when (kind) {
            ContainerKind.ROW -> {
                g = g or when (j) {
                    "center" -> Gravity.CENTER_HORIZONTAL
                    "end", "flex-end", "right" -> Gravity.END
                    else -> Gravity.START
                }
                g = g or when (a) {
                    "center" -> Gravity.CENTER_VERTICAL
                    "end", "flex-end", "bottom" -> Gravity.BOTTOM
                    else -> Gravity.TOP
                }
            }
            ContainerKind.COL -> {
                g = g or when (j) {
                    "center" -> Gravity.CENTER_VERTICAL
                    "end", "flex-end", "bottom" -> Gravity.BOTTOM
                    else -> Gravity.TOP
                }
                g = g or when (a) {
                    "center" -> Gravity.CENTER_HORIZONTAL
                    "end", "flex-end", "right" -> Gravity.END
                    else -> Gravity.START
                }
            }
            ContainerKind.BOX -> {
                g = Gravity.TOP or Gravity.START
            }
        }
        return g
    }

    private fun parseAlignSelf(raw: String): Int = when (raw.trim().lowercase(Locale.US)) {
        "center" -> Gravity.CENTER
        "start", "left", "flex-start" -> Gravity.START
        "end", "right", "flex-end" -> Gravity.END
        "top" -> Gravity.TOP
        "bottom" -> Gravity.BOTTOM
        "center-vertical", "centervertical" -> Gravity.CENTER_VERTICAL
        "center-horizontal", "centerhorizontal" -> Gravity.CENTER_HORIZONTAL
        "top-end", "topright" -> Gravity.TOP or Gravity.END
        "bottom-end", "bottomright" -> Gravity.BOTTOM or Gravity.END
        "bottom-start", "bottomleft" -> Gravity.BOTTOM or Gravity.START
        else -> Gravity.NO_GRAVITY
    }

    private fun parseTextAlign(raw: String): Int = when (raw.trim().lowercase(Locale.US)) {
        "center" -> Gravity.CENTER_HORIZONTAL
        "right", "end" -> Gravity.END
        else -> Gravity.START
    }

    private fun parseEllipsize(raw: String): TextUtils.TruncateAt? = when (raw.trim().lowercase(Locale.US)) {
        "end" -> TextUtils.TruncateAt.END
        "start" -> TextUtils.TruncateAt.START
        "middle" -> TextUtils.TruncateAt.MIDDLE
        "marquee" -> TextUtils.TruncateAt.MARQUEE
        else -> null
    }

    private fun parseScaleType(raw: String): ImageView.ScaleType = when (raw.trim().lowercase(Locale.US)) {
        "fitcenter", "aspectfit", "contain" -> ImageView.ScaleType.FIT_CENTER
        "fitxy", "fill", "stretch" -> ImageView.ScaleType.FIT_XY
        "centerinside" -> ImageView.ScaleType.CENTER_INSIDE
        "center", "none" -> ImageView.ScaleType.CENTER
        "fitstart" -> ImageView.ScaleType.FIT_START
        "fitend" -> ImageView.ScaleType.FIT_END
        else -> ImageView.ScaleType.CENTER_CROP
    }

    private fun optNonBlankString(obj: JSONObject, key: String): String? {
        if (!obj.has(key) || obj.isNull(key)) return null
        val s = obj.optString(key, "").trim()
        return s.ifEmpty { null }
    }

    private fun optPositiveFloat(obj: JSONObject, key: String, defaultValue: Float): Float {
        if (!obj.has(key) || obj.isNull(key)) return defaultValue
        val f = obj.optDouble(key, Double.NaN).toFloat()
        return if (f.isFinite() && f > 0f) f else defaultValue
    }

    private fun optNonNegFloat(obj: JSONObject, key: String, defaultValue: Float): Float {
        if (!obj.has(key) || obj.isNull(key)) return defaultValue
        val f = obj.optDouble(key, Double.NaN).toFloat()
        return if (f.isFinite() && f >= 0f) f else defaultValue
    }
}
