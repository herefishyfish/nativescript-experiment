package org.nativescript.experiment.standard

import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.LayerDrawable
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.ViewOutlineProvider
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.ScrollView
import android.widget.TextView
import org.nativescript.experiment.NsAbsoluteLayout
import org.nativescript.experiment.NsDockLayout
import org.nativescript.experiment.NsFlexboxLayout
import org.nativescript.experiment.NsGridLayout
import org.nativescript.experiment.NsLegacyLayoutGroup
import org.nativescript.experiment.NsLegacyLayoutParams
import kotlin.math.max

/**
 * Coalesced per-node property flush, background/border Drawable synthesis, and LayoutParams
 * synchronization for [NsStandardBackend]. Runs once per dirty node at `onBatchEnd()`.
 */
internal fun NsStandardBackend.flushStandardRecord(rec: StandardNodeRecord) {
    val flags = rec.dirtyFlags
    rec.dirtyFlags = 0
    val view = rec.view

    if ((flags and NsStandardBackend.DIRTY_PADDING) != 0) {
        view.setPadding(rec.padLeftPx, rec.padTopPx, rec.padRightPx, rec.padBottomPx)
    }

    if ((flags and NsStandardBackend.DIRTY_BG) != 0) {
        applyStandardBackgroundAndBorder(rec, view)
    }

    if ((flags and NsStandardBackend.DIRTY_FONT) != 0) {
        val tv = view as? TextView
        if (tv != null) {
            val style = (if (rec.fontBold) Typeface.BOLD else 0) or
                (if (rec.fontItalic) Typeface.ITALIC else 0)
            val family = rec.fontFamily
            val tf = when {
                !family.isNullOrEmpty() -> Typeface.create(family, style)
                style == Typeface.BOLD -> Typeface.DEFAULT_BOLD
                style == Typeface.NORMAL -> Typeface.DEFAULT
                else -> Typeface.create(Typeface.DEFAULT, style)
            }
            tv.setTypeface(tf)
        }
    }

    if ((flags and NsStandardBackend.DIRTY_TEXT) != 0) {
        val tv = view as? TextView
        if (tv != null && !rec.inputSecure) {
            NsCompatHelpers.applyTextTransform(tv, rec.textTransform)
        }
    }

    if ((flags and NsStandardBackend.DIRTY_LP) != 0) {
        syncStandardLayoutParamsToParent(rec, view)
    }

    if ((flags and NsStandardBackend.DIRTY_IMAGE) != 0) {
        val img = view as? ImageView
        val src = rec.lastImageSrc
        if (img != null && src != null) {
            applyStandardImageSrc(img, src, rec.widthPx, rec.heightPx)
        }
    }
}

private fun applyStandardBackgroundAndBorder(rec: StandardNodeRecord, view: View) {
    val bL = rec.borderLeftPx
    val bT = rec.borderTopPx
    val bR = rec.borderRightPx
    val bB = rec.borderBottomPx
    val hasBorder = bL > 0 || bT > 0 || bR > 0 || bB > 0
    val hasRadius = rec.radiusTLPx > 0f || rec.radiusTRPx > 0f || rec.radiusBRPx > 0f || rec.radiusBLPx > 0f

    if (!hasBorder && !hasRadius) {
        rec.bgDrawable = null
        rec.hasLayerBorder = false
        rec.borderLayerDrawable = null
        rec.borderEdgeDrawables = null
        rec.borderInnerDrawable = null
        rec.borderTopologyKey = 0
        if (rec.bgColorArgb != 0) {
            view.setBackgroundColor(rec.bgColorArgb)
            rec.hasBgApplied = true
        } else if (rec.hasBgApplied) {
            view.background = null
            rec.hasBgApplied = false
        }
        return
    }

    val uniformBorder = bL == bT && bT == bR && bR == bB &&
        rec.borderColorLeft == rec.borderColorTop &&
        rec.borderColorTop == rec.borderColorRight &&
        rec.borderColorRight == rec.borderColorBottom

    if (!hasBorder || uniformBorder) {
        rec.borderLayerDrawable = null
        rec.borderEdgeDrawables = null
        rec.borderInnerDrawable = null
        rec.borderTopologyKey = 0
        val gd = rec.bgDrawable ?: GradientDrawable().also { rec.bgDrawable = it }
        gd.setColor(rec.bgColorArgb)
        applyStandardCornerRadii(gd, rec)
        if (hasBorder) {
            gd.setStroke(bL, rec.borderColorLeft)
        } else {
            gd.setStroke(0, 0)
        }
        if (rec.hasLayerBorder || view.background !== gd) {
            rec.hasLayerBorder = false
            view.background = gd
        }
        if (hasRadius) {
            view.outlineProvider = ViewOutlineProvider.BACKGROUND
            if (view is ImageView) {
                view.clipToOutline = true
            }
        }
        rec.hasBgApplied = true
        return
    }

    // Asymmetric borders: draw background fill first, then exact per-edge strips using
    // LayerDrawable gravity + width/height so transparent backgrounds never bleed border color.
    // Cache and mutate LayerDrawable + inner/edge GradientDrawables in place whenever edge
    // topology hasn't changed.
    val topologyKey =
        (if (bL > 0) 1 else 0) or
            (if (bT > 0) 2 else 0) or
            (if (bR > 0) 4 else 0) or
            (if (bB > 0) 8 else 0)

    val cachedLayer = rec.borderLayerDrawable
    val cachedEdges = rec.borderEdgeDrawables
    val cachedInner = rec.borderInnerDrawable

    if (cachedLayer != null && cachedEdges != null && cachedInner != null && rec.borderTopologyKey == topologyKey) {
        applyStandardInnerBorderFill(cachedInner, rec, hasRadius, bL, bT, bR, bB)
        cachedLayer.setLayerInset(0, bL, bT, bR, bB)
        var edgeIdx = 0
        if (bL > 0) {
            cachedEdges[edgeIdx].setColor(rec.borderColorLeft)
            cachedLayer.setLayerWidth(edgeIdx + 1, bL)
            edgeIdx++
        }
        if (bT > 0) {
            cachedEdges[edgeIdx].setColor(rec.borderColorTop)
            cachedLayer.setLayerHeight(edgeIdx + 1, bT)
            edgeIdx++
        }
        if (bR > 0) {
            cachedEdges[edgeIdx].setColor(rec.borderColorRight)
            cachedLayer.setLayerWidth(edgeIdx + 1, bR)
            edgeIdx++
        }
        if (bB > 0) {
            cachedEdges[edgeIdx].setColor(rec.borderColorBottom)
            cachedLayer.setLayerHeight(edgeIdx + 1, bB)
            edgeIdx++
        }
        if (view.background !== cachedLayer) {
            view.background = cachedLayer
        } else {
            cachedLayer.invalidateSelf()
        }
        if (hasRadius) {
            view.outlineProvider = ViewOutlineProvider.BACKGROUND
            if (view is ImageView) {
                view.clipToOutline = true
            }
        }
        rec.hasLayerBorder = true
        rec.hasBgApplied = true
        return
    }

    val edgeList = ArrayList<GradientDrawable>(4)
    val layers = ArrayList<Drawable>(5)
    val layerSpecs = ArrayList<IntArray>(5) // [gravity, width, height, insL, insT, insR, insB]

    val innerFill = GradientDrawable()
    applyStandardInnerBorderFill(innerFill, rec, hasRadius, bL, bT, bR, bB)
    layers.add(innerFill)
    layerSpecs.add(intArrayOf(Gravity.FILL, -1, -1, bL, bT, bR, bB))

    if (bL > 0) {
        val d = GradientDrawable()
        d.setColor(rec.borderColorLeft)
        edgeList.add(d)
        layers.add(d)
        layerSpecs.add(intArrayOf(Gravity.LEFT or Gravity.FILL_VERTICAL, bL, -1, 0, 0, 0, 0))
    }
    if (bT > 0) {
        val d = GradientDrawable()
        d.setColor(rec.borderColorTop)
        edgeList.add(d)
        layers.add(d)
        layerSpecs.add(intArrayOf(Gravity.TOP or Gravity.FILL_HORIZONTAL, -1, bT, 0, 0, 0, 0))
    }
    if (bR > 0) {
        val d = GradientDrawable()
        d.setColor(rec.borderColorRight)
        edgeList.add(d)
        layers.add(d)
        layerSpecs.add(intArrayOf(Gravity.RIGHT or Gravity.FILL_VERTICAL, bR, -1, 0, 0, 0, 0))
    }
    if (bB > 0) {
        val d = GradientDrawable()
        d.setColor(rec.borderColorBottom)
        edgeList.add(d)
        layers.add(d)
        layerSpecs.add(intArrayOf(Gravity.BOTTOM or Gravity.FILL_HORIZONTAL, -1, bB, 0, 0, 0, 0))
    }

    val layerDrawable = LayerDrawable(layers.toTypedArray())
    for (i in layerSpecs.indices) {
        val s = layerSpecs[i]
        layerDrawable.setLayerGravity(i, s[0])
        if (s[1] > 0) layerDrawable.setLayerWidth(i, s[1])
        if (s[2] > 0) layerDrawable.setLayerHeight(i, s[2])
        if (s[3] != 0 || s[4] != 0 || s[5] != 0 || s[6] != 0) {
            layerDrawable.setLayerInset(i, s[3], s[4], s[5], s[6])
        }
    }
    rec.bgDrawable = null
    rec.borderLayerDrawable = layerDrawable
    rec.borderEdgeDrawables = edgeList.toTypedArray()
    rec.borderInnerDrawable = innerFill
    rec.borderTopologyKey = topologyKey
    rec.hasLayerBorder = true
    rec.hasBgApplied = true
    view.background = layerDrawable
    if (hasRadius) {
        view.outlineProvider = ViewOutlineProvider.BACKGROUND
        if (view is ImageView) {
            view.clipToOutline = true
        }
    }
}

private fun applyStandardInnerBorderFill(
    innerFill: GradientDrawable,
    rec: StandardNodeRecord,
    hasRadius: Boolean,
    bL: Int,
    bT: Int,
    bR: Int,
    bB: Int,
) {
    innerFill.setColor(rec.bgColorArgb)
    if (hasRadius) {
        val rTL = (rec.radiusTLPx - max(bL, bT)).coerceAtLeast(0f)
        val rTR = (rec.radiusTRPx - max(bR, bT)).coerceAtLeast(0f)
        val rBR = (rec.radiusBRPx - max(bR, bB)).coerceAtLeast(0f)
        val rBL = (rec.radiusBLPx - max(bL, bB)).coerceAtLeast(0f)
        innerFill.cornerRadii = floatArrayOf(rTL, rTL, rTR, rTR, rBR, rBR, rBL, rBL)
    } else {
        innerFill.cornerRadius = 0f
    }
}

private fun applyStandardCornerRadii(gd: GradientDrawable, rec: StandardNodeRecord) {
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

internal fun syncStandardLayoutParamsToParent(rec: StandardNodeRecord, view: View) {
    val parent = view.parent
    if (parent is NsLegacyLayoutGroup) {
        parent.applyAllChildParams(
            child = view,
            widthPx = rec.widthPx,
            heightPx = rec.heightPx,
            widthPercent = rec.widthPercent,
            heightPercent = rec.heightPercent,
            marginLeftPx = rec.marginLeftPx,
            marginTopPx = rec.marginTopPx,
            marginRightPx = rec.marginRightPx,
            marginBottomPx = rec.marginBottomPx,
            horizontalAlignment = rec.horizontalAlignment,
            verticalAlignment = rec.verticalAlignment,
            minWidthPx = rec.minWidthPx,
            minHeightPx = rec.minHeightPx,
            hasMaxSize = rec.hasMaxSize,
            maxWidthPx = rec.maxWidthPx,
            maxHeightPx = rec.maxHeightPx,
            maxWidthPercent = rec.maxWidthPercent,
            maxHeightPercent = rec.maxHeightPercent,
            hasGridCell = rec.hasGridCell && parent is NsGridLayout,
            gridRow = rec.gridRow,
            gridCol = rec.gridCol,
            gridRowSpan = rec.gridRowSpan,
            gridColSpan = rec.gridColSpan,
            hasDock = rec.hasDock && parent is NsDockLayout,
            dock = rec.dock,
            hasAbsPos = rec.hasAbsPos && parent is NsAbsoluteLayout,
            absLeftPx = rec.absLeftPx,
            absTopPx = rec.absTopPx,
            hasFlexItem = rec.hasFlexItem && parent is NsFlexboxLayout,
            flexGrow = rec.flexGrow,
            flexShrink = rec.flexShrink,
            flexAlignSelf = rec.flexAlignSelf,
            flexOrder = rec.flexOrder,
            flexBasisPx = rec.flexBasisPx,
            flexBasisPercent = rec.flexBasisPercent,
            flexWrapBefore = rec.flexWrapBefore,
        )
        return
    }

    if (parent is ViewGroup) {
        // Standard Android ViewGroup parent (e.g. NsVerticalScrollView, NsHorizontalScrollView,
        // NsRootContainer / FrameLayout). Preserve Wave 7 ScrollView cross-axis MATCH_PARENT
        // stretch so auto-sized stretched children fill their viewport cleanly.
        val isHorizScroll = parent is HorizontalScrollView
        val isVertScroll = parent is ScrollView
        val wPx = rec.widthPx
        val hPx = rec.heightPx
        val effectiveW = if (wPx == ViewGroup.LayoutParams.WRAP_CONTENT &&
            rec.widthPercent < 0f &&
            !isHorizScroll &&
            rec.horizontalAlignment == NsLegacyLayoutParams.ALIGN_STRETCH
        ) {
            ViewGroup.LayoutParams.MATCH_PARENT
        } else {
            wPx
        }
        val effectiveH = if (hPx == ViewGroup.LayoutParams.WRAP_CONTENT &&
            rec.heightPercent < 0f &&
            !isVertScroll &&
            rec.verticalAlignment == NsLegacyLayoutParams.ALIGN_STRETCH
        ) {
            ViewGroup.LayoutParams.MATCH_PARENT
        } else {
            hPx
        }

        val existing = view.layoutParams
        val lp = if (existing is ViewGroup.MarginLayoutParams) {
            existing
        } else {
            FrameLayout.LayoutParams(effectiveW, effectiveH)
        }
        val changed = lp.width != effectiveW ||
            lp.height != effectiveH ||
            lp.leftMargin != rec.marginLeftPx ||
            lp.topMargin != rec.marginTopPx ||
            lp.rightMargin != rec.marginRightPx ||
            lp.bottomMargin != rec.marginBottomPx ||
            existing !== lp
        if (changed) {
            lp.width = effectiveW
            lp.height = effectiveH
            lp.setMargins(rec.marginLeftPx, rec.marginTopPx, rec.marginRightPx, rec.marginBottomPx)
            view.layoutParams = lp
        }
        if (rec.minWidthPx > 0) view.minimumWidth = rec.minWidthPx
        if (rec.minHeightPx > 0) view.minimumHeight = rec.minHeightPx
    }
}
