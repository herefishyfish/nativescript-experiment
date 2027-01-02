package org.nativescript.experiment.collectionview

import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.text.TextUtils
import android.view.View
import android.view.ViewGroup
import android.widget.ImageView
import androidx.recyclerview.widget.RecyclerView
import org.json.JSONObject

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
    internal const val TAG_KEY_BOUND_IMAGE_URL = 0x7F0C011F

    // Sentinel dimension constants matching TS templates.ts serialization
    internal const val DIM_WRAP = -1f
    internal const val DIM_MATCH = -2f

    internal const val DEFAULT_BADGE_BG = 0xFF3B82F6.toInt()
    internal const val DEFAULT_BADGE_TEXT = Color.WHITE
    internal const val DEFAULT_TEXT_COLOR = 0xFF111827.toInt()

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
    fun createFallbackTemplate(viewType: Int): CompiledTemplate =
        NsCollectionViewTemplatesParser.createFallbackTemplate(viewType)

    /**
     * Parses `templatesJson` (accepts either a JSON array of template objects or a JSON map of
     * `{ templateName: templateDef }`) into compiled templates with sequential integer `viewType`s.
     */
    fun compileTemplatesJson(json: String): List<CompiledTemplate> =
        NsCollectionViewTemplatesParser.compileTemplatesJson(json)

    fun instantiateViewHolder(
        parent: ViewGroup,
        template: CompiledTemplate,
        density: Float,
        orientation: Int,
        uniformRowHeightPx: Int,
    ): CompiledViewHolder =
        NsCollectionViewTemplatesViewBuilder.instantiateViewHolder(
            parent,
            template,
            density,
            orientation,
            uniformRowHeightPx,
        )

    fun bindViewHolder(holder: CompiledViewHolder, item: Map<String, Any?>) =
        NsCollectionViewTemplatesBinder.bindViewHolder(holder, item)

    fun recycleViewHolder(holder: CompiledViewHolder) =
        NsCollectionViewTemplatesBinder.recycleViewHolder(holder)

    /** Recursively cancels any pending `NsHttpHelper` image loads under [view] on destroy. */
    fun cancelAllImageLoadsInSubtree(view: View) =
        NsCollectionViewTemplatesBinder.cancelAllImageLoadsInSubtree(view)

    fun jsonObjectToMap(obj: JSONObject): HashMap<String, Any?> =
        NsCollectionViewTemplatesParser.jsonObjectToMap(obj)

    fun parseColorFast(raw: Any?): Int? =
        NsCollectionViewTemplatesParser.parseColorFast(raw)
}
