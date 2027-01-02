package org.nativescript.experiment.standard

import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.LayerDrawable
import android.os.Build
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.ScrollView
import android.widget.TextView
import org.nativescript.experiment.NsFlexboxLayout
import org.nativescript.experiment.NsGridLayout
import org.nativescript.experiment.NsLegacyLayoutGroup
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Root layout measure/arrange pass, coalesced record flush, background/gradient/border
 * drawable synthesis, and LayoutParams synchronization for [NsStandardUniversalAdapter].
 */
internal fun NsStandardUniversalAdapter.computeUniversalLayout(
    rootId: Int,
    availableWidth: Float,
    availableHeight: Float,
): Boolean {
    val rec = lookup(rootId) ?: return false
    flushAllDirty()
    val rootView = rec.view
    val d = host.getDensity()
    val wSpec = universalRootMeasureSpec(rootView, rec, horizontal = true, availableWidth, d)
    val hSpec = universalRootMeasureSpec(rootView, rec, horizontal = false, availableHeight, d)
    val specsChanged = wSpec != lastRootWidthSpec || hSpec != lastRootHeightSpec
    if (!layoutDirty && !specsChanged && rec.hasNativeLayout && !rootView.isLayoutRequested) {
        return true
    }
    rootView.measure(wSpec, hSpec)
    val left = rootView.left
    val top = rootView.top
    rootView.layout(left, top, left + rootView.measuredWidth, top + rootView.measuredHeight)
    lastRootWidthSpec = wSpec
    lastRootHeightSpec = hSpec
    layoutDirty = false
    rec.hasNativeLayout = true
    return true
}

private fun universalRootMeasureSpec(
    rootView: View,
    rec: UniversalNodeRecord,
    horizontal: Boolean,
    availDp: Float,
    d: Float,
): Int {
    val parent = rootView.parent as? ViewGroup
    val parentSize = if (horizontal) parent?.width ?: 0 else parent?.height ?: 0
    if (parent != null && parentSize > 0) {
        val lp = rootView.layoutParams
        val mlp = lp as? ViewGroup.MarginLayoutParams
        val used = if (horizontal) {
            parent.paddingLeft + parent.paddingRight + (mlp?.leftMargin ?: 0) + (mlp?.rightMargin ?: 0)
        } else {
            parent.paddingTop + parent.paddingBottom + (mlp?.topMargin ?: 0) + (mlp?.bottomMargin ?: 0)
        }
        val childDim = if (horizontal) {
            lp?.width ?: ViewGroup.LayoutParams.MATCH_PARENT
        } else {
            lp?.height ?: ViewGroup.LayoutParams.MATCH_PARENT
        }
        return ViewGroup.getChildMeasureSpec(
            View.MeasureSpec.makeMeasureSpec(parentSize, View.MeasureSpec.EXACTLY),
            used,
            childDim,
        )
    }
    if (availDp.isFinite() && availDp > 0f) {
        return View.MeasureSpec.makeMeasureSpec((availDp * d).roundToInt(), View.MeasureSpec.EXACTLY)
    }
    val explicitPx = if (horizontal) rec.widthPx else rec.heightPx
    return if (explicitPx >= 0) {
        View.MeasureSpec.makeMeasureSpec(explicitPx, View.MeasureSpec.EXACTLY)
    } else {
        View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
    }
}

internal fun NsStandardUniversalAdapter.applyUniversalFrame(
    nodeId: Int,
    x: Float,
    y: Float,
    width: Float,
    height: Float,
    inBatch: Boolean,
): Boolean {
    val rec = nodes[nodeId] ?: return false
    val d = host.getDensity()
    val leftPx = (x * d).roundToInt()
    val topPx = (y * d).roundToInt()
    val widthPx = (width.coerceAtLeast(0f) * d).roundToInt()
    val heightPx = (height.coerceAtLeast(0f) * d).roundToInt()
    rec.widthPx = widthPx
    rec.heightPx = heightPx
    rec.hasCustomLp = true
    if (!inBatch) {
        val v = rec.view
        v.measure(
            View.MeasureSpec.makeMeasureSpec(widthPx, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(heightPx, View.MeasureSpec.EXACTLY),
        )
        v.layout(leftPx, topPx, leftPx + widthPx, topPx + heightPx)
    }
    return true
}

internal fun NsStandardUniversalAdapter.flushUniversalRecord(rec: UniversalNodeRecord) {
    val flags = rec.dirtyFlags
    rec.dirtyFlags = 0
    val view = rec.view

    if ((flags and NsStandardUniversalAdapter.DIRTY_PADDING) != 0) {
        val target = rec.scrollContent ?: view
        if (rec.scrollContent != null) {
            target.setPadding(rec.padLeftPx, rec.padTopPx, rec.padRightPx, rec.padBottomPx)
            view.setPadding(rec.borderLeftPx, rec.borderTopPx, rec.borderRightPx, rec.borderBottomPx)
        } else {
            view.setPadding(
                rec.padLeftPx + rec.borderLeftPx,
                rec.padTopPx + rec.borderTopPx,
                rec.padRightPx + rec.borderRightPx,
                rec.padBottomPx + rec.borderBottomPx,
            )
        }
    }

    if ((flags and NsStandardUniversalAdapter.DIRTY_BG) != 0) {
        applyUniversalBackgroundAndBorder(rec, view)
    }

    if ((flags and NsStandardUniversalAdapter.DIRTY_FONT) != 0) {
        val tv = view as? TextView
        if (tv != null) {
            val tf = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                Typeface.create(Typeface.DEFAULT, rec.fontWeight, false)
            } else if (rec.fontWeight >= 600) {
                Typeface.DEFAULT_BOLD
            } else {
                Typeface.DEFAULT
            }
            tv.typeface = tf
        }
    }

    if ((flags and NsStandardUniversalAdapter.DIRTY_LP) != 0) {
        syncUniversalLayoutParamsToParent(rec, view)
    }
}

private fun applyUniversalBackgroundAndBorder(rec: UniversalNodeRecord, view: View) {
    val bL = rec.borderLeftPx
    val bT = rec.borderTopPx
    val bR = rec.borderRightPx
    val bB = rec.borderBottomPx
    val hasBorder = bL > 0 || bT > 0 || bR > 0 || bB > 0
    val hasRadius = rec.radiusTLPx > 0f || rec.radiusTRPx > 0f || rec.radiusBRPx > 0f || rec.radiusBLPx > 0f
    val gradColors = rec.bgGradientColors

    if (!hasBorder && !hasRadius && gradColors == null) {
        rec.bgDrawable = null
        rec.hasLayerBorder = false
        rec.borderLayerDrawable = null
        rec.borderOuterDrawable = null
        rec.borderInnerDrawable = null
        rec.borderHasGradient = false
        if (rec.bgColorArgb != 0) {
            view.setBackgroundColor(rec.bgColorArgb)
            rec.hasBgApplied = true
        } else if (rec.hasBgApplied) {
            view.background = null
            rec.hasBgApplied = false
        }
        return
    }

    val uniformBorder = bL == bT && bT == bR && bR == bB
    if (!hasBorder || uniformBorder) {
        rec.borderLayerDrawable = null
        rec.borderOuterDrawable = null
        rec.borderInnerDrawable = null
        rec.borderHasGradient = false
        val gd = if (gradColors != null) {
            GradientDrawable(rec.bgGradientOrientation, gradColors).also { rec.bgDrawable = it }
        } else {
            (rec.bgDrawable ?: GradientDrawable().also { rec.bgDrawable = it }).also {
                it.setColor(rec.bgColorArgb)
            }
        }
        applyUniversalCornerRadii(gd, rec)
        if (hasBorder) {
            gd.setStroke(bL, rec.borderColorArgb)
        } else {
            gd.setStroke(0, 0)
        }
        if (rec.hasLayerBorder || view.background !== gd) {
            rec.hasLayerBorder = false
            view.background = gd
        }
        if (hasRadius && view is ImageView) {
            view.clipToOutline = true
        }
        rec.hasBgApplied = true
        return
    }

    // Asymmetric per-edge borders: reuse cached LayerDrawable + GradientDrawables in place
    // when solid-color topology hasn't changed.
    val cachedLayer = rec.borderLayerDrawable
    val cachedOuter = rec.borderOuterDrawable
    val cachedInner = rec.borderInnerDrawable
    if (gradColors == null && !rec.borderHasGradient && cachedLayer != null && cachedOuter != null && cachedInner != null) {
        cachedOuter.setColor(rec.borderColorArgb)
        applyUniversalCornerRadii(cachedOuter, rec)
        cachedInner.setColor(rec.bgColorArgb)
        if (hasRadius) {
            val rTL = (rec.radiusTLPx - max(bL, bT)).coerceAtLeast(0f)
            val rTR = (rec.radiusTRPx - max(bR, bT)).coerceAtLeast(0f)
            val rBR = (rec.radiusBRPx - max(bR, bB)).coerceAtLeast(0f)
            val rBL = (rec.radiusBLPx - max(bL, bB)).coerceAtLeast(0f)
            cachedInner.cornerRadii = floatArrayOf(rTL, rTL, rTR, rTR, rBR, rBR, rBL, rBL)
        } else {
            cachedInner.cornerRadius = 0f
        }
        cachedLayer.setLayerInset(1, bL, bT, bR, bB)
        if (view.background !== cachedLayer) {
            view.background = cachedLayer
        } else {
            cachedLayer.invalidateSelf()
        }
        rec.hasLayerBorder = true
        rec.hasBgApplied = true
        return
    }

    val borderFill = GradientDrawable().apply {
        setColor(rec.borderColorArgb)
        applyUniversalCornerRadii(this, rec)
    }
    val innerFill = if (gradColors != null) {
        GradientDrawable(rec.bgGradientOrientation, gradColors)
    } else {
        GradientDrawable().apply { setColor(rec.bgColorArgb) }
    }
    if (hasRadius) {
        val rTL = (rec.radiusTLPx - max(bL, bT)).coerceAtLeast(0f)
        val rTR = (rec.radiusTRPx - max(bR, bT)).coerceAtLeast(0f)
        val rBR = (rec.radiusBRPx - max(bR, bB)).coerceAtLeast(0f)
        val rBL = (rec.radiusBLPx - max(bL, bB)).coerceAtLeast(0f)
        innerFill.cornerRadii = floatArrayOf(rTL, rTL, rTR, rTR, rBR, rBR, rBL, rBL)
    }
    val layerDrawable = LayerDrawable(arrayOf<Drawable>(borderFill, innerFill))
    layerDrawable.setLayerInset(1, bL, bT, bR, bB)
    rec.bgDrawable = null
    rec.borderLayerDrawable = layerDrawable
    rec.borderOuterDrawable = borderFill
    rec.borderInnerDrawable = innerFill
    rec.borderHasGradient = gradColors != null
    rec.hasLayerBorder = true
    rec.hasBgApplied = true
    view.background = layerDrawable
}

private fun applyUniversalCornerRadii(gd: GradientDrawable, rec: UniversalNodeRecord) {
    val tl = rec.radiusTLPx
    val tr = rec.radiusTRPx
    val br = rec.radiusBRPx
    val bl = rec.radiusBLPx
    if (tl == tr && tr == br && br == bl) {
        gd.cornerRadius = tl
    } else {
        gd.cornerRadii = floatArrayOf(tl, tl, tr, tr, br, br, bl, bl)
    }
}

internal fun NsStandardUniversalAdapter.syncUniversalLayoutParamsToParent(
    rec: UniversalNodeRecord,
    view: View,
) {
    val parent = view.parent
    if (parent is NsLegacyLayoutGroup) {
        parent.applyUniversalChildParams(
            child = view,
            widthPx = rec.widthPx,
            heightPx = rec.heightPx,
            widthPercent = rec.widthPercent,
            heightPercent = rec.heightPercent,
            marginLeftPx = rec.marginLeftPx,
            marginTopPx = rec.marginTopPx,
            marginRightPx = rec.marginRightPx,
            marginBottomPx = rec.marginBottomPx,
            minWidthPx = rec.minWidthPx,
            minHeightPx = rec.minHeightPx,
            aspectRatio = rec.aspectRatio,
            positionAbsolute = rec.positionAbsolute,
            insetLeftPx = rec.insetLeftPx,
            insetTopPx = rec.insetTopPx,
            insetRightPx = rec.insetRightPx,
            insetBottomPx = rec.insetBottomPx,
            hasMaxSize = rec.hasMaxSize,
            maxWidthPx = rec.maxWidthPx,
            maxHeightPx = rec.maxHeightPx,
            maxWidthPercent = rec.maxWidthPercent,
            maxHeightPercent = rec.maxHeightPercent,
            hasGridCell = rec.hasGridCell && parent is NsGridLayout,
            explicitGridRow = rec.explicitGridRow,
            explicitGridCol = rec.explicitGridCol,
            gridRowSpan = rec.gridRowSpan,
            gridColSpan = rec.gridColSpan,
            hasFlexItem = rec.hasFlexItem && parent is NsFlexboxLayout,
            flexGrow = rec.flexGrow,
            flexShrink = rec.flexShrink,
            flexAlignSelf = rec.flexAlignSelf,
            flexBasisPx = rec.flexBasisPx,
            flexBasisPercent = rec.flexBasisPercent,
        )
        return
    }

    if (parent is ViewGroup) {
        // Preserve MATCH_PARENT on the Activity root node AND Fragment-hosted subtree roots
        // inside FrameLayout containers (NsRootContainer / NsFragmentRootView) so pages always
        // fill their host viewport cleanly (matching NsMasonBackend).
        if ((rec.nodeId == rootNodeId || host.isSubtreeRoot(rec.nodeId)) &&
            parent is FrameLayout &&
            parent !is ScrollView &&
            parent !is HorizontalScrollView
        ) {
            val existing = view.layoutParams
            if (existing !is FrameLayout.LayoutParams ||
                existing.width != ViewGroup.LayoutParams.MATCH_PARENT ||
                existing.height != ViewGroup.LayoutParams.MATCH_PARENT
            ) {
                view.layoutParams = FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT,
                )
            }
            return
        }

        val targetW = when {
            rec.widthPercent >= 0.999f -> ViewGroup.LayoutParams.MATCH_PARENT
            rec.positionAbsolute &&
                rec.insetLeftPx != Int.MIN_VALUE &&
                rec.insetRightPx != Int.MIN_VALUE &&
                rec.widthPx == ViewGroup.LayoutParams.WRAP_CONTENT -> ViewGroup.LayoutParams.MATCH_PARENT
            else -> rec.widthPx
        }
        val targetH = when {
            rec.heightPercent >= 0.999f -> ViewGroup.LayoutParams.MATCH_PARENT
            rec.positionAbsolute &&
                rec.insetTopPx != Int.MIN_VALUE &&
                rec.insetBottomPx != Int.MIN_VALUE &&
                rec.heightPx == ViewGroup.LayoutParams.WRAP_CONTENT -> ViewGroup.LayoutParams.MATCH_PARENT
            else -> rec.heightPx
        }

        val existing = view.layoutParams
        val lp = if (existing is ViewGroup.MarginLayoutParams) {
            existing
        } else {
            FrameLayout.LayoutParams(targetW, targetH)
        }
        val changed = lp.width != targetW ||
            lp.height != targetH ||
            lp.leftMargin != rec.marginLeftPx ||
            lp.topMargin != rec.marginTopPx ||
            lp.rightMargin != rec.marginRightPx ||
            lp.bottomMargin != rec.marginBottomPx ||
            existing !== lp
        if (changed) {
            lp.width = targetW
            lp.height = targetH
            lp.setMargins(rec.marginLeftPx, rec.marginTopPx, rec.marginRightPx, rec.marginBottomPx)
            view.layoutParams = lp
        }
        if (rec.minWidthPx > 0) view.minimumWidth = rec.minWidthPx
        if (rec.minHeightPx > 0) view.minimumHeight = rec.minHeightPx
    }
}
