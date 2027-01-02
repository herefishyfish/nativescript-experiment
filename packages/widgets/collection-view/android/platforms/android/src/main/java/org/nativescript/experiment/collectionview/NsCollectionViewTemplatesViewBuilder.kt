package org.nativescript.experiment.collectionview

import android.content.Context
import android.graphics.Color
import android.graphics.Outline
import android.graphics.PorterDuff
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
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
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.ActionBinding
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.BadgeSpec
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.CompiledTemplate
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.CompiledViewHolder
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.ContainerKind
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.ContainerSpec
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.DEFAULT_BADGE_BG
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.DEFAULT_TEXT_COLOR
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.DIM_MATCH
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.DIM_WRAP
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.ImageSpec
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.NodeSpec
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.SlotBinding
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.SlotKind
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.TextSpec
import kotlin.math.roundToInt

/**
 * Native Android View tree instantiation for [NsCollectionViewTemplates] (runs ONCE per recycled
 * `ViewHolder`, collecting direct `SlotBinding`, `ImageView`, and `ActionBinding` arrays).
 */
internal object NsCollectionViewTemplatesViewBuilder {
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
        ctx: Context,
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
                    NsCollectionViewTemplatesBinder.loadImageUrl(img, spec.src, hintW, hintH)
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

    private fun dimToPx(dimDp: Float, d: Float): Int = when {
        dimDp == DIM_MATCH -> ViewGroup.LayoutParams.MATCH_PARENT
        dimDp < 0f -> ViewGroup.LayoutParams.WRAP_CONTENT
        else -> (dimDp * d).roundToInt().coerceAtLeast(0)
    }
}
