package org.nativescript.experiment.collectionview

import android.graphics.Color
import android.graphics.Outline
import android.graphics.PorterDuff
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.ViewOutlineProvider
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.recyclerview.widget.RecyclerView
import org.json.JSONArray
import org.json.JSONObject
import org.nativescript.experiment.NsHttpHelper
import org.nativescript.experiment.NsImageHelper
import java.util.Locale
import kotlin.math.roundToInt

/**
 * Native declarative template compiler and zero-allocation `ViewHolder` binder for
 * `@ns-experiment/widget-collection-view`.
 *
 * Design principles:
 * - Templates are parsed from JSON ONCE when `templatesJson` is set (never during scrolling).
 * - `onCreateViewHolder` instantiates the native Android `View` hierarchy ONCE per recycled
 *   cell and records direct `View` references in a dense `Array<SlotBinding>` + `Array<ImageView>`.
 * - `onBindViewHolder` iterates the flat `slots` array directly against a pre-parsed `Map<String, Any?>`
 *   item store — **0 `findViewById`, 0 JSON parsing, 0 JS calls, 0 JNI crossings per scroll frame**.
 */
internal object NsCollectionViewTemplates {
    const val DEFAULT_TEMPLATE_NAME = "default"
    const val SPAN_SIZE_FULL = -1

    // Positive app-namespace tag key for tracking currently bound image URL on an ImageView
    private const val TAG_KEY_BOUND_IMAGE_URL = 0x7F0C011F

    // Sentinel dimension constants matching TS templates.ts serialization
    private const val DIM_WRAP = -1f
    private const val DIM_MATCH = -2f

    private const val DEFAULT_BADGE_BG = 0xFF3B82F6.toInt()
    private const val DEFAULT_BADGE_TEXT = Color.WHITE
    private const val DEFAULT_TEXT_COLOR = 0xFF111827.toInt()

    private const val MAX_COLOR_CACHE = 512
    private val colorCache = HashMap<String, Int>(64)

    enum class ContainerKind { ROW, COL, BOX }

    enum class SlotKind {
        TEXT,
        TEXT_COLOR,
        IMAGE,
        IMAGE_TINT,
        BADGE_TEXT,
        BADGE_BG,
        VIEW_BG,
        VIEW_VISIBLE,
        VIEW_OPACITY,
        PAD_LEFT,
    }

    /** Pre-compiled clickable sub-view action binding attached ONCE in `onCreateViewHolder`. */
    class ActionBinding(
        val view: View,
        val action: String,
    )

    /**
     * Pre-compiled binding slot pointing directly to a native child `View` inside a `ViewHolder`.
     * Eliminates `findViewById` and string splitting on every `onBindViewHolder` pass.
     */
    class SlotBinding(
        val kind: SlotKind,
        val key: String,
        val keyPath: Array<String>?,
        val view: View,
        val bgDrawable: GradientDrawable?,
        val hintWidthPx: Int,
        val hintHeightPx: Int,
        val defaultText: String,
        val defaultColor: Int,
        val hasDefaultColor: Boolean,
        val hideWhenEmpty: Boolean,
    )

    /** Recycled `RecyclerView.ViewHolder` holding flat slot, image-view, and action-binding arrays. */
    class CompiledViewHolder(
        itemView: View,
        val slots: Array<SlotBinding>,
        val imageViews: Array<ImageView>,
        val actionBindings: Array<ActionBinding>,
    ) : RecyclerView.ViewHolder(itemView)

    /** Immutable compiled template descriptor for a single `viewType`. */
    class CompiledTemplate(
        val name: String,
        val viewType: Int,
        val spanSize: Int, // SPAN_SIZE_FULL (-1) or >= 1
        val heightDp: Float, // <= 0f means wrap / fallback to rowHeight
        val root: NodeSpec,
    )

    sealed class NodeSpec(
        val widthDp: Float,
        val heightDp: Float,
        val weight: Float,
        val marginLeftDp: Float,
        val marginTopDp: Float,
        val marginRightDp: Float,
        val marginBottomDp: Float,
        val padLeftDp: Float,
        val padTopDp: Float,
        val padRightDp: Float,
        val padBottomDp: Float,
        val bgColor: Int?,
        val cornerRadiusDp: Float,
        val borderWidthDp: Float,
        val borderColor: Int?,
        val alignSelf: Int,
        val visibleBind: String?,
        val bgBind: String?,
        val opacityBind: String?,
        val padLeftBind: String?,
        val tapAction: String?,
    )

    class ContainerSpec(
        val kind: ContainerKind,
        val gravity: Int,
        val gapDp: Float,
        val children: Array<NodeSpec>,
        widthDp: Float,
        heightDp: Float,
        weight: Float,
        marginLeftDp: Float,
        marginTopDp: Float,
        marginRightDp: Float,
        marginBottomDp: Float,
        padLeftDp: Float,
        padTopDp: Float,
        padRightDp: Float,
        padBottomDp: Float,
        bgColor: Int?,
        cornerRadiusDp: Float,
        borderWidthDp: Float,
        borderColor: Int?,
        alignSelf: Int,
        visibleBind: String?,
        bgBind: String?,
        opacityBind: String?,
        padLeftBind: String?,
        tapAction: String?,
    ) : NodeSpec(
        widthDp, heightDp, weight,
        marginLeftDp, marginTopDp, marginRightDp, marginBottomDp,
        padLeftDp, padTopDp, padRightDp, padBottomDp,
        bgColor, cornerRadiusDp, borderWidthDp, borderColor,
        alignSelf, visibleBind, bgBind, opacityBind, padLeftBind, tapAction,
    )

    class TextSpec(
        val text: String,
        val bind: String?,
        val fontSizeSp: Float,
        val bold: Boolean,
        val italic: Boolean,
        val color: Int?,
        val colorBind: String?,
        val maxLines: Int,
        val align: Int,
        val ellipsize: TextUtils.TruncateAt?,
        widthDp: Float,
        heightDp: Float,
        weight: Float,
        marginLeftDp: Float,
        marginTopDp: Float,
        marginRightDp: Float,
        marginBottomDp: Float,
        padLeftDp: Float,
        padTopDp: Float,
        padRightDp: Float,
        padBottomDp: Float,
        bgColor: Int?,
        cornerRadiusDp: Float,
        borderWidthDp: Float,
        borderColor: Int?,
        alignSelf: Int,
        visibleBind: String?,
        bgBind: String?,
        opacityBind: String?,
        padLeftBind: String?,
        tapAction: String?,
    ) : NodeSpec(
        widthDp, heightDp, weight,
        marginLeftDp, marginTopDp, marginRightDp, marginBottomDp,
        padLeftDp, padTopDp, padRightDp, padBottomDp,
        bgColor, cornerRadiusDp, borderWidthDp, borderColor,
        alignSelf, visibleBind, bgBind, opacityBind, padLeftBind, tapAction,
    )

    class ImageSpec(
        val src: String,
        val bind: String?,
        val scaleType: ImageView.ScaleType,
        val placeholderColor: Int?,
        val tintColor: Int?,
        val tintBind: String?,
        widthDp: Float,
        heightDp: Float,
        weight: Float,
        marginLeftDp: Float,
        marginTopDp: Float,
        marginRightDp: Float,
        marginBottomDp: Float,
        padLeftDp: Float,
        padTopDp: Float,
        padRightDp: Float,
        padBottomDp: Float,
        bgColor: Int?,
        cornerRadiusDp: Float,
        borderWidthDp: Float,
        borderColor: Int?,
        alignSelf: Int,
        visibleBind: String?,
        bgBind: String?,
        opacityBind: String?,
        padLeftBind: String?,
        tapAction: String?,
    ) : NodeSpec(
        widthDp, heightDp, weight,
        marginLeftDp, marginTopDp, marginRightDp, marginBottomDp,
        padLeftDp, padTopDp, padRightDp, padBottomDp,
        bgColor, cornerRadiusDp, borderWidthDp, borderColor,
        alignSelf, visibleBind, bgBind, opacityBind, padLeftBind, tapAction,
    )

    class BadgeSpec(
        val text: String,
        val bind: String?,
        val fontSizeSp: Float,
        val bold: Boolean,
        val color: Int,
        val colorBind: String?,
        val hideWhenEmpty: Boolean,
        widthDp: Float,
        heightDp: Float,
        weight: Float,
        marginLeftDp: Float,
        marginTopDp: Float,
        marginRightDp: Float,
        marginBottomDp: Float,
        padLeftDp: Float,
        padTopDp: Float,
        padRightDp: Float,
        padBottomDp: Float,
        bgColor: Int,
        cornerRadiusDp: Float,
        borderWidthDp: Float,
        borderColor: Int?,
        alignSelf: Int,
        visibleBind: String?,
        bgBind: String?,
        opacityBind: String?,
        padLeftBind: String?,
        tapAction: String?,
    ) : NodeSpec(
        widthDp, heightDp, weight,
        marginLeftDp, marginTopDp, marginRightDp, marginBottomDp,
        padLeftDp, padTopDp, padRightDp, padBottomDp,
        bgColor, cornerRadiusDp, borderWidthDp, borderColor,
        alignSelf, visibleBind, bgBind, opacityBind, padLeftBind, tapAction,
    )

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
     * Native View Tree Instantiation (runs ONCE per recycled ViewHolder)
     * ============================================================================ */

    fun instantiateViewHolder(
        parent: ViewGroup,
        template: CompiledTemplate,
        density: Float,
        orientation: Int,
        uniformRowHeightPx: Int,
    ): CompiledViewHolder {
        val slots = ArrayList<SlotBinding>(8)
        val images = ArrayList<ImageView>(2)
        val actions = ArrayList<ActionBinding>(4)
        val rootView = buildViewTree(parent.context, template.root, density, slots, images, actions)

        // Root RecyclerView LayoutParams
        val rootW = when {
            template.root.widthDp >= 0f -> (template.root.widthDp * density).roundToInt().coerceAtLeast(1)
            template.root.widthDp == DIM_WRAP && orientation == RecyclerView.HORIZONTAL -> ViewGroup.LayoutParams.WRAP_CONTENT
            else -> ViewGroup.LayoutParams.MATCH_PARENT
        }
        val rootH = when {
            template.heightDp > 0f -> (template.heightDp * density).roundToInt().coerceAtLeast(1)
            uniformRowHeightPx > 0 -> uniformRowHeightPx
            template.root.heightDp >= 0f -> (template.root.heightDp * density).roundToInt().coerceAtLeast(1)
            template.root.heightDp == DIM_MATCH -> ViewGroup.LayoutParams.MATCH_PARENT
            else -> ViewGroup.LayoutParams.WRAP_CONTENT
        }
        val rootLp = RecyclerView.LayoutParams(rootW, rootH).apply {
            leftMargin = (template.root.marginLeftDp * density).roundToInt()
            topMargin = (template.root.marginTopDp * density).roundToInt()
            rightMargin = (template.root.marginRightDp * density).roundToInt()
            bottomMargin = (template.root.marginBottomDp * density).roundToInt()
        }
        rootView.layoutParams = rootLp

        return CompiledViewHolder(
            itemView = rootView,
            slots = slots.toTypedArray(),
            imageViews = images.toTypedArray(),
            actionBindings = actions.toTypedArray(),
        )
    }

    private fun buildViewTree(
        ctx: android.content.Context,
        spec: NodeSpec,
        d: Float,
        slots: ArrayList<SlotBinding>,
        images: ArrayList<ImageView>,
        actions: ArrayList<ActionBinding>,
    ): View {
        val view: View
        var bgDrawable: GradientDrawable? = null

        when (spec) {
            is ContainerSpec -> {
                view = when (spec.kind) {
                    ContainerKind.ROW -> LinearLayout(ctx).apply {
                        orientation = LinearLayout.HORIZONTAL
                        gravity = spec.gravity
                    }
                    ContainerKind.COL -> LinearLayout(ctx).apply {
                        orientation = LinearLayout.VERTICAL
                        gravity = spec.gravity
                    }
                    ContainerKind.BOX -> FrameLayout(ctx)
                }

                bgDrawable = applyCommonStyling(view, spec, d, forceDrawable = false)
                registerCommonBindings(view, spec, bgDrawable, d, slots, actions)

                val gapPx = (spec.gapDp * d).roundToInt().coerceAtLeast(0)
                val childCount = spec.children.size
                for (i in 0 until childCount) {
                    val childSpec = spec.children[i]
                    val childView = buildViewTree(ctx, childSpec, d, slots, images, actions)
                    val lp = createChildLayoutParams(spec.kind, childSpec, d, gapPx, isFirst = i == 0)
                    view.addView(childView, lp)
                }
            }

            is TextSpec -> {
                val tv = TextView(ctx).apply {
                    text = spec.text
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, spec.fontSizeSp)
                    if (spec.color != null) {
                        setTextColor(spec.color)
                    } else {
                        setTextColor(DEFAULT_TEXT_COLOR)
                    }
                    val style = when {
                        spec.bold && spec.italic -> Typeface.BOLD_ITALIC
                        spec.bold -> Typeface.BOLD
                        spec.italic -> Typeface.ITALIC
                        else -> Typeface.NORMAL
                    }
                    if (style != Typeface.NORMAL) {
                        setTypeface(typeface, style)
                    }
                    if (spec.maxLines > 0) {
                        maxLines = spec.maxLines
                    }
                    if (spec.ellipsize != null) {
                        ellipsize = spec.ellipsize
                    }
                    gravity = spec.align or Gravity.CENTER_VERTICAL
                }
                bgDrawable = applyCommonStyling(tv, spec, d, forceDrawable = false)
                registerCommonBindings(tv, spec, bgDrawable, d, slots, actions)
                if (spec.bind != null) {
                    slots.add(
                        createSlot(
                            kind = SlotKind.TEXT,
                            key = spec.bind,
                            view = tv,
                            defaultText = spec.text,
                        ),
                    )
                }
                if (spec.colorBind != null) {
                    slots.add(
                        createSlot(
                            kind = SlotKind.TEXT_COLOR,
                            key = spec.colorBind,
                            view = tv,
                            defaultColor = spec.color ?: DEFAULT_TEXT_COLOR,
                            hasDefaultColor = true,
                        ),
                    )
                }
                view = tv
            }

            is ImageSpec -> {
                val img = ImageView(ctx).apply {
                    scaleType = spec.scaleType
                    adjustViewBounds = false
                    if (spec.tintColor != null) {
                        setColorFilter(spec.tintColor, PorterDuff.Mode.SRC_IN)
                    }
                }
                bgDrawable = applyCommonStyling(img, spec, d, forceDrawable = false)
                if (spec.cornerRadiusDp > 0f) {
                    val radiusPx = spec.cornerRadiusDp * d
                    img.outlineProvider = object : ViewOutlineProvider() {
                        override fun getOutline(v: View, outline: Outline) {
                            outline.setRoundRect(0, 0, v.width, v.height, radiusPx)
                        }
                    }
                    img.clipToOutline = true
                }
                registerCommonBindings(img, spec, bgDrawable, d, slots, actions)

                val hintW = if (spec.widthDp > 0f) (spec.widthDp * d).roundToInt().coerceAtLeast(1) else 0
                val hintH = if (spec.heightDp > 0f) (spec.heightDp * d).roundToInt().coerceAtLeast(1) else 0

                if (spec.bind != null) {
                    images.add(img)
                    slots.add(
                        createSlot(
                            kind = SlotKind.IMAGE,
                            key = spec.bind,
                            view = img,
                            hintWidthPx = hintW,
                            hintHeightPx = hintH,
                            defaultText = spec.src,
                        ),
                    )
                } else if (spec.src.isNotEmpty()) {
                    loadImageUrl(img, spec.src, hintW, hintH)
                }

                if (spec.tintBind != null) {
                    slots.add(
                        createSlot(
                            kind = SlotKind.IMAGE_TINT,
                            key = spec.tintBind,
                            view = img,
                            defaultColor = spec.tintColor ?: 0,
                            hasDefaultColor = spec.tintColor != null,
                        ),
                    )
                }
                view = img
            }

            is BadgeSpec -> {
                val tv = TextView(ctx).apply {
                    text = spec.text
                    gravity = Gravity.CENTER
                    maxLines = 1
                    includeFontPadding = false
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, spec.fontSizeSp)
                    setTextColor(spec.color)
                    if (spec.bold) {
                        setTypeface(typeface, Typeface.BOLD)
                    }
                    if (spec.hideWhenEmpty && spec.text.isEmpty() && spec.bind != null) {
                        visibility = View.GONE
                    }
                }
                bgDrawable = applyCommonStyling(tv, spec, d, forceDrawable = true)
                if (spec.visibleBind != null) {
                    slots.add(createSlot(SlotKind.VIEW_VISIBLE, spec.visibleBind, tv))
                }
                if (spec.opacityBind != null) {
                    slots.add(createSlot(SlotKind.VIEW_OPACITY, spec.opacityBind, tv))
                }
                if (spec.tapAction != null) {
                    actions.add(ActionBinding(tv, spec.tapAction))
                }
                if (spec.bind != null) {
                    slots.add(
                        createSlot(
                            kind = SlotKind.BADGE_TEXT,
                            key = spec.bind,
                            view = tv,
                            defaultText = spec.text,
                            hideWhenEmpty = spec.hideWhenEmpty,
                        ),
                    )
                }
                if (spec.colorBind != null) {
                    slots.add(
                        createSlot(
                            kind = SlotKind.TEXT_COLOR,
                            key = spec.colorBind,
                            view = tv,
                            defaultColor = spec.color,
                            hasDefaultColor = true,
                        ),
                    )
                }
                if (spec.bgBind != null) {
                    slots.add(
                        createSlot(
                            kind = SlotKind.BADGE_BG,
                            key = spec.bgBind,
                            view = tv,
                            bgDrawable = bgDrawable,
                            defaultColor = spec.bgColor ?: DEFAULT_BADGE_BG,
                            hasDefaultColor = true,
                        ),
                    )
                }
                view = tv
            }
        }

        return view
    }

    private fun applyCommonStyling(
        view: View,
        spec: NodeSpec,
        d: Float,
        forceDrawable: Boolean,
    ): GradientDrawable? {
        val padL = (spec.padLeftDp * d).roundToInt().coerceAtLeast(0)
        val padT = (spec.padTopDp * d).roundToInt().coerceAtLeast(0)
        val padR = (spec.padRightDp * d).roundToInt().coerceAtLeast(0)
        val padB = (spec.padBottomDp * d).roundToInt().coerceAtLeast(0)
        if (padL != 0 || padT != 0 || padR != 0 || padB != 0) {
            view.setPadding(padL, padT, padR, padB)
        }

        val needsDrawable = forceDrawable ||
            spec.cornerRadiusDp > 0f ||
            spec.borderWidthDp > 0f ||
            spec.bgBind != null

        if (needsDrawable) {
            val drawable = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                setColor(spec.bgColor ?: Color.TRANSPARENT)
                if (spec.cornerRadiusDp > 0f) {
                    cornerRadius = spec.cornerRadiusDp * d
                }
                if (spec.borderWidthDp > 0f) {
                    val strokePx = (spec.borderWidthDp * d).roundToInt().coerceAtLeast(1)
                    setStroke(strokePx, spec.borderColor ?: 0xFFE5E7EB.toInt())
                }
            }
            view.background = drawable
            if (spec.cornerRadiusDp > 0f && view is ViewGroup) {
                view.outlineProvider = ViewOutlineProvider.BACKGROUND
                view.clipToOutline = true
            }
            return drawable
        } else if (spec.bgColor != null) {
            view.setBackgroundColor(spec.bgColor)
        }
        return null
    }

    private fun registerCommonBindings(
        view: View,
        spec: NodeSpec,
        bgDrawable: GradientDrawable?,
        d: Float,
        slots: ArrayList<SlotBinding>,
        actions: ArrayList<ActionBinding>,
    ) {
        if (spec.bgBind != null) {
            slots.add(
                createSlot(
                    kind = SlotKind.VIEW_BG,
                    key = spec.bgBind,
                    view = view,
                    bgDrawable = bgDrawable,
                    defaultColor = spec.bgColor ?: Color.TRANSPARENT,
                    hasDefaultColor = true,
                ),
            )
        }
        if (spec.visibleBind != null) {
            slots.add(createSlot(SlotKind.VIEW_VISIBLE, spec.visibleBind, view))
        }
        if (spec.opacityBind != null) {
            slots.add(createSlot(SlotKind.VIEW_OPACITY, spec.opacityBind, view))
        }
        if (spec.padLeftBind != null) {
            slots.add(
                createSlot(
                    kind = SlotKind.PAD_LEFT,
                    key = spec.padLeftBind,
                    view = view,
                    hintWidthPx = (spec.padLeftDp * d).roundToInt().coerceAtLeast(0),
                    hintHeightPx = (d * 100f).roundToInt().coerceAtLeast(100),
                ),
            )
        }
        if (spec.tapAction != null) {
            actions.add(ActionBinding(view, spec.tapAction))
        }
    }

    private fun createChildLayoutParams(
        parentKind: ContainerKind,
        childSpec: NodeSpec,
        d: Float,
        gapPx: Int,
        isFirst: Boolean,
    ): ViewGroup.MarginLayoutParams {
        val w = dimToPx(childSpec.widthDp, d)
        val h = dimToPx(childSpec.heightDp, d)
        var mL = (childSpec.marginLeftDp * d).roundToInt()
        var mT = (childSpec.marginTopDp * d).roundToInt()
        val mR = (childSpec.marginRightDp * d).roundToInt()
        val mB = (childSpec.marginBottomDp * d).roundToInt()

        if (!isFirst && gapPx > 0) {
            when (parentKind) {
                ContainerKind.ROW -> mL += gapPx
                ContainerKind.COL -> mT += gapPx
                ContainerKind.BOX -> Unit
            }
        }

        return when (parentKind) {
            ContainerKind.ROW, ContainerKind.COL -> {
                val effW = if (parentKind == ContainerKind.ROW && childSpec.weight > 0f && childSpec.widthDp < 0f) 0 else w
                val effH = if (parentKind == ContainerKind.COL && childSpec.weight > 0f && childSpec.heightDp < 0f) 0 else h
                LinearLayout.LayoutParams(effW, effH, childSpec.weight).apply {
                    setMargins(mL, mT, mR, mB)
                    if (childSpec.alignSelf != Gravity.NO_GRAVITY) {
                        gravity = childSpec.alignSelf
                    }
                }
            }
            ContainerKind.BOX -> {
                FrameLayout.LayoutParams(w, h).apply {
                    setMargins(mL, mT, mR, mB)
                    if (childSpec.alignSelf != Gravity.NO_GRAVITY) {
                        gravity = childSpec.alignSelf
                    }
                }
            }
        }
    }

    private fun createSlot(
        kind: SlotKind,
        key: String,
        view: View,
        bgDrawable: GradientDrawable? = null,
        hintWidthPx: Int = 0,
        hintHeightPx: Int = 0,
        defaultText: String = "",
        defaultColor: Int = 0,
        hasDefaultColor: Boolean = false,
        hideWhenEmpty: Boolean = false,
    ): SlotBinding {
        val path = if (key.indexOf('.') >= 0) key.split('.').toTypedArray() else null
        return SlotBinding(
            kind = kind,
            key = key,
            keyPath = path,
            view = view,
            bgDrawable = bgDrawable,
            hintWidthPx = hintWidthPx,
            hintHeightPx = hintHeightPx,
            defaultText = defaultText,
            defaultColor = defaultColor,
            hasDefaultColor = hasDefaultColor,
            hideWhenEmpty = hideWhenEmpty,
        )
    }

    /* ============================================================================
     * Hot-Path Zero-JNI Binding & Recycling (runs at 90Hz/120Hz fling scrolling!)
     * ============================================================================ */

    fun bindViewHolder(holder: CompiledViewHolder, item: Map<String, Any?>) {
        val slots = holder.slots
        for (i in slots.indices) {
            val slot = slots[i]
            val raw = resolveField(item, slot.key, slot.keyPath)
            when (slot.kind) {
                SlotKind.TEXT -> {
                    val tv = slot.view as TextView
                    val str = rawToString(raw, slot.defaultText)
                    if (tv.text != str) {
                        tv.text = str
                    }
                }

                SlotKind.TEXT_COLOR -> {
                    val tv = slot.view as TextView
                    val argb = parseColorFast(raw) ?: if (slot.hasDefaultColor) slot.defaultColor else null
                    if (argb != null) {
                        tv.setTextColor(argb)
                    }
                }

                SlotKind.IMAGE -> {
                    val img = slot.view as ImageView
                    val url = rawToString(raw, slot.defaultText)
                    val prev = img.getTag(TAG_KEY_BOUND_IMAGE_URL) as? String
                    if (url.isEmpty()) {
                        if (prev != null) {
                            NsHttpHelper.cancelImageLoad(img)
                            img.setTag(TAG_KEY_BOUND_IMAGE_URL, null)
                            img.setImageDrawable(null)
                        }
                    } else if (url != prev) {
                        loadImageUrl(img, url, slot.hintWidthPx, slot.hintHeightPx)
                    }
                }

                SlotKind.IMAGE_TINT -> {
                    val img = slot.view as ImageView
                    val argb = parseColorFast(raw)
                    if (argb != null) {
                        img.setColorFilter(argb, PorterDuff.Mode.SRC_IN)
                    } else if (slot.hasDefaultColor) {
                        img.setColorFilter(slot.defaultColor, PorterDuff.Mode.SRC_IN)
                    } else {
                        img.clearColorFilter()
                    }
                }

                SlotKind.BADGE_TEXT -> {
                    val tv = slot.view as TextView
                    val str = rawToString(raw, slot.defaultText)
                    if (slot.hideWhenEmpty) {
                        if (str.isEmpty()) {
                            if (tv.visibility != View.GONE) tv.visibility = View.GONE
                            continue
                        } else if (tv.visibility != View.VISIBLE) {
                            tv.visibility = View.VISIBLE
                        }
                    }
                    if (tv.text != str) {
                        tv.text = str
                    }
                }

                SlotKind.BADGE_BG, SlotKind.VIEW_BG -> {
                    val argb = parseColorFast(raw) ?: if (slot.hasDefaultColor) slot.defaultColor else null
                    if (argb != null) {
                        val bg = slot.bgDrawable
                        if (bg != null) {
                            bg.setColor(argb)
                        } else {
                            slot.view.setBackgroundColor(argb)
                        }
                    }
                }

                SlotKind.VIEW_VISIBLE -> {
                    val targetVis = resolveVisibility(raw)
                    if (slot.view.visibility != targetVis) {
                        slot.view.visibility = targetVis
                    }
                }

                SlotKind.VIEW_OPACITY -> {
                    val alpha = when (raw) {
                        is Number -> raw.toFloat().coerceIn(0f, 1f)
                        is String -> raw.toFloatOrNull()?.coerceIn(0f, 1f) ?: 1f
                        else -> 1f
                    }
                    if (slot.view.alpha != alpha) {
                        slot.view.alpha = alpha
                    }
                }

                SlotKind.PAD_LEFT -> {
                    val density = slot.hintHeightPx / 100f
                    val padDp = when (raw) {
                        is Number -> raw.toFloat()
                        is String -> raw.toFloatOrNull() ?: Float.NaN
                        else -> Float.NaN
                    }
                    val padLPx = if (padDp.isFinite() && padDp >= 0f) {
                        (padDp * density).roundToInt()
                    } else {
                        slot.hintWidthPx
                    }
                    val v = slot.view
                    if (v.paddingLeft != padLPx) {
                        v.setPadding(padLPx, v.paddingTop, v.paddingRight, v.paddingBottom)
                    }
                }
            }
        }
    }

    fun recycleViewHolder(holder: CompiledViewHolder) {
        val imgs = holder.imageViews
        for (i in imgs.indices) {
            val img = imgs[i]
            NsHttpHelper.cancelImageLoad(img)
            img.setTag(TAG_KEY_BOUND_IMAGE_URL, null)
            img.setImageDrawable(null)
        }
    }

    /** Recursively cancels any pending `NsHttpHelper` image loads under [view] on destroy. */
    fun cancelAllImageLoadsInSubtree(view: View) {
        if (view is ImageView) {
            NsHttpHelper.cancelImageLoad(view)
            view.setTag(TAG_KEY_BOUND_IMAGE_URL, null)
            return
        }
        if (view is ViewGroup) {
            for (i in 0 until view.childCount) {
                cancelAllImageLoadsInSubtree(view.getChildAt(i))
            }
        }
    }

    private fun loadImageUrl(img: ImageView, url: String, hintW: Int, hintH: Int) {
        img.setTag(TAG_KEY_BOUND_IMAGE_URL, url)
        if (url.startsWith("res://")) {
            if (!NsImageHelper.loadResourceInto(img, url)) {
                img.setImageDrawable(null)
            }
        } else {
            NsHttpHelper.loadImageInto(img, url, hintW, hintH)
        }
    }

    @Suppress("UNCHECKED_CAST")
    private fun resolveField(item: Map<String, Any?>, key: String, keyPath: Array<String>?): Any? {
        if (keyPath == null) return item[key]
        var cur: Any? = item
        for (i in keyPath.indices) {
            val map = cur as? Map<String, Any?> ?: return null
            cur = map[keyPath[i]]
            if (cur == null) return null
        }
        return cur
    }

    private fun rawToString(raw: Any?, fallback: String): String = when (raw) {
        null -> fallback
        is String -> raw
        else -> raw.toString()
    }

    private fun resolveVisibility(raw: Any?): Int = when (raw) {
        null -> View.GONE
        is Boolean -> if (raw) View.VISIBLE else View.GONE
        is Number -> if (raw.toDouble() != 0.0) View.VISIBLE else View.GONE
        is String -> when (raw.trim().lowercase(Locale.US)) {
            "", "false", "0", "gone", "collapse", "collapsed", "none" -> View.GONE
            "invisible", "hidden" -> View.INVISIBLE
            else -> View.VISIBLE
        }
        else -> View.VISIBLE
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

    private fun dimToPx(dimDp: Float, d: Float): Int = when {
        dimDp == DIM_MATCH -> ViewGroup.LayoutParams.MATCH_PARENT
        dimDp < 0f -> ViewGroup.LayoutParams.WRAP_CONTENT
        else -> (dimDp * d).roundToInt().coerceAtLeast(0)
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
