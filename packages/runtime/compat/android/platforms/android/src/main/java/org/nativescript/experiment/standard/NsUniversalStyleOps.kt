package org.nativescript.experiment.standard

import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import org.nativescript.experiment.NsAndroidRuntime
import org.nativescript.experiment.NsFlexboxLayout
import org.nativescript.experiment.NsGridLayout
import org.nativescript.experiment.NsHorizontalScrollView
import org.nativescript.experiment.NsLegacyLayoutParams
import org.nativescript.experiment.NsVerticalScrollView
import java.util.Locale
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToInt

private fun toUniversalNonNegPx(value: Float, d: Float): Int {
    if (!value.isFinite() || value <= 0f) return 0
    return (value * d).roundToInt().coerceAtLeast(0)
}

private fun toUniversalSignedPx(value: Float, d: Float): Int {
    if (!value.isFinite()) return 0
    return (value * d).roundToInt()
}

internal fun toUniversalBorderPx(value: Float, d: Float): Int {
    if (!value.isFinite() || value <= 0f) return 0
    return max(1, (value * d).roundToInt())
}

internal fun NsStandardUniversalAdapter.applyUniversalStringStyleProp(
    rec: UniversalNodeRecord,
    propId: Int,
    value: String,
    inBatch: Boolean,
) {
    val d = host.getDensity()
    when (propId) {
        NsAndroidRuntime.STR_PROP_GRID_TEMPLATE_COLUMNS -> {
            layoutDirty = true
            rec.gridTemplateCols = value
            val grid = ensureUniversalGridContainer(rec, inBatch)
            grid?.setCssColumns(value)
        }
        NsAndroidRuntime.STR_PROP_GRID_TEMPLATE_ROWS -> {
            layoutDirty = true
            rec.gridTemplateRows = value
            val grid = ensureUniversalGridContainer(rec, inBatch)
            grid?.setCssRows(value)
        }
        NsAndroidRuntime.STR_PROP_GRID_COLUMN -> {
            layoutDirty = true
            val (start, span) = parseUniversalCssGridPlacement(value)
            rec.hasGridCell = true
            rec.explicitGridCol = start
            rec.gridColSpan = span
            markDirty(rec, NsStandardUniversalAdapter.DIRTY_LP, inBatch)
        }
        NsAndroidRuntime.STR_PROP_GRID_ROW -> {
            layoutDirty = true
            val (start, span) = parseUniversalCssGridPlacement(value)
            rec.hasGridCell = true
            rec.explicitGridRow = start
            rec.gridRowSpan = span
            markDirty(rec, NsStandardUniversalAdapter.DIRTY_LP, inBatch)
        }
        NsAndroidRuntime.STR_PROP_GRID_AUTO_FLOW -> {
            layoutDirty = true
            val isCol = value.trim().lowercase(Locale.US).startsWith("column")
            rec.gridAutoFlowCol = isCol
            val grid = ensureUniversalGridContainer(rec, inBatch)
            grid?.setAutoFlowColumn(isCol)
        }
        NsAndroidRuntime.STR_PROP_GRID_AUTO_ROWS -> {
            layoutDirty = true
            rec.gridAutoRows = value
            val grid = ensureUniversalGridContainer(rec, inBatch)
            grid?.setAutoRows(value)
        }
        NsAndroidRuntime.STR_PROP_GRID_AUTO_COLUMNS -> {
            layoutDirty = true
            rec.gridAutoCols = value
            val grid = ensureUniversalGridContainer(rec, inBatch)
            grid?.setAutoColumns(value)
        }
        NsAndroidRuntime.STR_PROP_BOX_SHADOW -> {
            applyUniversalBoxShadowElevation(rec.view, value, d)
        }
        NsAndroidRuntime.STR_PROP_BACKGROUND -> {
            applyUniversalCssBackgroundString(rec, value, inBatch)
        }
        NsAndroidRuntime.STR_PROP_BORDER_RADIUS -> {
            applyUniversalCssBorderRadiusString(rec, value, d, inBatch)
        }
        NsAndroidRuntime.STR_PROP_BORDER -> {
            layoutDirty = true
            applyUniversalCssBorderString(rec, value, d, inBatch)
        }
        NsAndroidRuntime.STR_PROP_OVERFLOW_X -> {
            layoutDirty = true
            val norm = value.trim().lowercase(Locale.US)
            rec.overflowX = norm
            applyUniversalOverflow(rec, inBatch)
        }
        NsAndroidRuntime.STR_PROP_OVERFLOW_Y -> {
            layoutDirty = true
            val norm = value.trim().lowercase(Locale.US)
            rec.overflowY = norm
            applyUniversalOverflow(rec, inBatch)
        }
    }
}

private fun NsStandardUniversalAdapter.applyUniversalOverflow(
    rec: UniversalNodeRecord,
    inBatch: Boolean,
) {
    if (rec.widgetOpcode == NsAndroidRuntime.OP_WIDGET_SCROLL) {
        val scrollX = rec.overflowX == "scroll" || rec.overflowX == "auto"
        val scrollY = rec.overflowY == "scroll" || rec.overflowY == "auto"
        val wantHorizontal = scrollX && !scrollY
        applyUniversalScrollOrientation(rec, wantHorizontal, inBatch)
        return
    }
    val clip = rec.overflowX == "hidden" || rec.overflowX == "clip" ||
        rec.overflowY == "hidden" || rec.overflowY == "clip"
    val v = rec.view
    v.clipToOutline = clip
    if (v is ViewGroup) {
        v.clipChildren = clip
        v.clipToPadding = clip
    }
}

internal fun NsStandardUniversalAdapter.applyUniversalScrollOrientation(
    rec: UniversalNodeRecord,
    horizontal: Boolean,
    inBatch: Boolean,
) {
    if (rec.widgetOpcode != NsAndroidRuntime.OP_WIDGET_SCROLL) return
    if (rec.scrollHorizontal == horizontal) return
    rec.scrollHorizontal = horizontal

    val oldScroll = rec.view as? ViewGroup ?: return
    val content = rec.scrollContent
    if (content != null) {
        oldScroll.removeView(content)
    }
    val ctx = oldScroll.context
    val newScroll: ViewGroup = if (horizontal) {
        NsHorizontalScrollView(ctx).apply {
            isFillViewport = true
            isHorizontalScrollBarEnabled = true
        }
    } else {
        NsVerticalScrollView(ctx).apply {
            isFillViewport = true
            isVerticalScrollBarEnabled = true
        }
    }
    if (content != null) {
        content.layoutParams = if (horizontal) {
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
        } else {
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
            )
        }
        newScroll.addView(content)
    }
    swapUniversalNodeView(rec, oldScroll, newScroll, reparentChildren = false, inBatch = inBatch)
    markDirty(
        rec,
        NsStandardUniversalAdapter.DIRTY_BG or NsStandardUniversalAdapter.DIRTY_LP,
        inBatch,
    )
}

internal fun NsStandardUniversalAdapter.applyUniversalStyleF32(
    rec: UniversalNodeRecord,
    propId: Int,
    value: Float,
    unit: Int,
    inBatch: Boolean,
) {
    layoutDirty = true
    val d = host.getDensity()
    when (propId) {
        NsStandardUniversalAdapter.STYLE_WIDTH -> {
            rec.hasCustomLp = true
            when {
                unit == NsStandardUniversalAdapter.UNIT_AUTO || !value.isFinite() -> {
                    rec.widthPx = ViewGroup.LayoutParams.WRAP_CONTENT
                    rec.widthPercent = -1f
                }
                unit == NsStandardUniversalAdapter.UNIT_PERCENT -> {
                    val frac = (value / 100f).coerceAtLeast(0f)
                    rec.widthPx = ViewGroup.LayoutParams.WRAP_CONTENT
                    rec.widthPercent = frac
                }
                else -> {
                    rec.widthPx = toUniversalNonNegPx(value, d)
                    rec.widthPercent = -1f
                }
            }
            markDirty(rec, NsStandardUniversalAdapter.DIRTY_LP, inBatch)
        }
        NsStandardUniversalAdapter.STYLE_HEIGHT -> {
            rec.hasCustomLp = true
            when {
                unit == NsStandardUniversalAdapter.UNIT_AUTO || !value.isFinite() -> {
                    rec.heightPx = ViewGroup.LayoutParams.WRAP_CONTENT
                    rec.heightPercent = -1f
                }
                unit == NsStandardUniversalAdapter.UNIT_PERCENT -> {
                    val frac = (value / 100f).coerceAtLeast(0f)
                    rec.heightPx = ViewGroup.LayoutParams.WRAP_CONTENT
                    rec.heightPercent = frac
                }
                else -> {
                    rec.heightPx = toUniversalNonNegPx(value, d)
                    rec.heightPercent = -1f
                }
            }
            markDirty(rec, NsStandardUniversalAdapter.DIRTY_LP, inBatch)
        }
        NsStandardUniversalAdapter.STYLE_MIN_WIDTH -> {
            rec.hasCustomLp = true
            rec.minWidthPx = if (unit == NsStandardUniversalAdapter.UNIT_AUTO) 0 else toUniversalNonNegPx(value, d)
            markDirty(rec, NsStandardUniversalAdapter.DIRTY_LP, inBatch)
        }
        NsStandardUniversalAdapter.STYLE_MIN_HEIGHT -> {
            rec.hasCustomLp = true
            rec.minHeightPx = if (unit == NsStandardUniversalAdapter.UNIT_AUTO) 0 else toUniversalNonNegPx(value, d)
            markDirty(rec, NsStandardUniversalAdapter.DIRTY_LP, inBatch)
        }
        NsStandardUniversalAdapter.STYLE_MAX_WIDTH -> {
            rec.hasMaxSize = true
            rec.hasCustomLp = true
            when {
                unit == NsStandardUniversalAdapter.UNIT_AUTO || !value.isFinite() || value < 0f -> {
                    rec.maxWidthPx = -1
                    rec.maxWidthPercent = -1f
                }
                unit == NsStandardUniversalAdapter.UNIT_PERCENT -> {
                    rec.maxWidthPx = -1
                    rec.maxWidthPercent = (value / 100f).coerceAtLeast(0f)
                }
                else -> {
                    rec.maxWidthPx = toUniversalNonNegPx(value, d)
                    rec.maxWidthPercent = -1f
                }
            }
            markDirty(rec, NsStandardUniversalAdapter.DIRTY_LP, inBatch)
        }
        NsStandardUniversalAdapter.STYLE_MAX_HEIGHT -> {
            rec.hasMaxSize = true
            rec.hasCustomLp = true
            when {
                unit == NsStandardUniversalAdapter.UNIT_AUTO || !value.isFinite() || value < 0f -> {
                    rec.maxHeightPx = -1
                    rec.maxHeightPercent = -1f
                }
                unit == NsStandardUniversalAdapter.UNIT_PERCENT -> {
                    rec.maxHeightPx = -1
                    rec.maxHeightPercent = (value / 100f).coerceAtLeast(0f)
                }
                else -> {
                    rec.maxHeightPx = toUniversalNonNegPx(value, d)
                    rec.maxHeightPercent = -1f
                }
            }
            markDirty(rec, NsStandardUniversalAdapter.DIRTY_LP, inBatch)
        }
        NsStandardUniversalAdapter.STYLE_FLEX_GROW -> {
            rec.hasFlexItem = true
            rec.flexGrow = if (value.isFinite() && value >= 0f) value else 0f
            markDirty(rec, NsStandardUniversalAdapter.DIRTY_LP, inBatch)
        }
        NsStandardUniversalAdapter.STYLE_FLEX_SHRINK -> {
            rec.hasFlexItem = true
            rec.flexShrink = if (value.isFinite() && value >= 0f) value else 1f
            markDirty(rec, NsStandardUniversalAdapter.DIRTY_LP, inBatch)
        }
        NsStandardUniversalAdapter.STYLE_FLEX_BASIS -> {
            rec.hasFlexItem = true
            when {
                unit == NsStandardUniversalAdapter.UNIT_AUTO || !value.isFinite() || value < 0f -> {
                    rec.flexBasisPx = -1
                    rec.flexBasisPercent = -1f
                }
                unit == NsStandardUniversalAdapter.UNIT_PERCENT -> {
                    rec.flexBasisPx = -1
                    rec.flexBasisPercent = (value / 100f).coerceAtLeast(0f)
                }
                else -> {
                    rec.flexBasisPx = toUniversalNonNegPx(value, d)
                    rec.flexBasisPercent = -1f
                }
            }
            markDirty(rec, NsStandardUniversalAdapter.DIRTY_LP, inBatch)
        }
        NsStandardUniversalAdapter.STYLE_GAP -> {
            val px = toUniversalNonNegPx(value, d)
            rec.rowGapPx = px
            rec.columnGapPx = px
            applyUniversalContainerGap(rec)
        }
        NsStandardUniversalAdapter.STYLE_ROW_GAP -> {
            rec.rowGapPx = toUniversalNonNegPx(value, d)
            applyUniversalContainerGap(rec)
        }
        NsStandardUniversalAdapter.STYLE_COLUMN_GAP -> {
            rec.columnGapPx = toUniversalNonNegPx(value, d)
            applyUniversalContainerGap(rec)
        }
        NsStandardUniversalAdapter.STYLE_ASPECT_RATIO -> {
            rec.hasCustomLp = true
            rec.aspectRatio = if (value.isFinite() && value > 0f) value else -1f
            markDirty(rec, NsStandardUniversalAdapter.DIRTY_LP, inBatch)
        }
    }
}

internal fun NsStandardUniversalAdapter.applyUniversalStyleI32(
    rec: UniversalNodeRecord,
    propId: Int,
    value: Int,
    inBatch: Boolean,
) {
    layoutDirty = true
    when (propId) {
        NsStandardUniversalAdapter.STYLE_DISPLAY -> {
            rec.displayMode = value
            if (value == NsStandardUniversalAdapter.DISPLAY_NONE) {
                rec.view.visibility = View.GONE
            } else {
                rec.view.visibility = rec.hostVisibility
                if (value == NsStandardUniversalAdapter.DISPLAY_GRID ||
                    value == NsStandardUniversalAdapter.DISPLAY_INLINE_GRID
                ) {
                    ensureUniversalGridContainer(rec, inBatch)
                } else if (rec.widgetOpcode == NsAndroidRuntime.OP_WIDGET_VIEW && rec.view is NsGridLayout) {
                    ensureUniversalFlexContainer(rec, inBatch)
                }
            }
        }
        NsStandardUniversalAdapter.STYLE_FLEX_DIRECTION -> {
            // StyleProp.FLEX_DIRECTION matches NsLegacyLayoutParams.FLEX_DIRECTION_* 1-to-1:
            // 0=ROW, 1=COLUMN, 2=ROW_REVERSE, 3=COLUMN_REVERSE
            val dir = value.coerceIn(0, 3)
            rec.flexDirection = dir
            (rec.scrollContent ?: (rec.view as? NsFlexboxLayout))?.setFlexDirection(dir)
        }
        NsStandardUniversalAdapter.STYLE_FLEX_WRAP -> {
            val wrap = value.coerceIn(0, 2)
            rec.flexWrap = wrap
            (rec.scrollContent ?: (rec.view as? NsFlexboxLayout))?.setFlexWrap(wrap)
        }
        NsStandardUniversalAdapter.STYLE_JUSTIFY_CONTENT -> {
            val jc = value.coerceIn(0, 5)
            rec.justifyContent = jc
            (rec.scrollContent ?: (rec.view as? NsFlexboxLayout))?.setJustifyContent(jc)
        }
        NsStandardUniversalAdapter.STYLE_ALIGN_ITEMS -> {
            val ai = value.coerceIn(0, 4)
            rec.alignItems = ai
            (rec.scrollContent ?: (rec.view as? NsFlexboxLayout))?.setAlignItems(ai)
        }
        NsStandardUniversalAdapter.STYLE_ALIGN_SELF -> {
            rec.hasFlexItem = true
            rec.flexAlignSelf = value.coerceIn(0, 5)
            markDirty(rec, NsStandardUniversalAdapter.DIRTY_LP, inBatch)
        }
        NsStandardUniversalAdapter.STYLE_POSITION_TYPE -> {
            rec.hasInsetOrPos = true
            rec.hasCustomLp = true
            rec.positionAbsolute = value == 1
            markDirty(rec, NsStandardUniversalAdapter.DIRTY_LP, inBatch)
        }
    }
}

internal fun NsStandardUniversalAdapter.applyUniversalStyleEdgesF32(
    rec: UniversalNodeRecord,
    propId: Int,
    value: Float,
    edgeMask: Int,
    inBatch: Boolean,
) {
    layoutDirty = true
    val d = host.getDensity()
    // Canonical @ns-experiment/kernel EdgeMask: bit0=TOP, bit1=RIGHT, bit2=BOTTOM, bit3=LEFT
    val mask = if (edgeMask == 0) 0x0F else edgeMask
    val top = (mask and 1) != 0
    val right = (mask and 2) != 0
    val bottom = (mask and 4) != 0
    val left = (mask and 8) != 0

    when (propId) {
        NsStandardUniversalAdapter.STYLE_MARGIN -> {
            rec.hasCustomLp = true
            val px = toUniversalSignedPx(value, d)
            if (top) rec.marginTopPx = px
            if (right) rec.marginRightPx = px
            if (bottom) rec.marginBottomPx = px
            if (left) rec.marginLeftPx = px
            markDirty(rec, NsStandardUniversalAdapter.DIRTY_LP, inBatch)
        }
        NsStandardUniversalAdapter.STYLE_PADDING -> {
            val px = toUniversalNonNegPx(value, d)
            if (top) rec.padTopPx = px
            if (right) rec.padRightPx = px
            if (bottom) rec.padBottomPx = px
            if (left) rec.padLeftPx = px
            markDirty(rec, NsStandardUniversalAdapter.DIRTY_PADDING, inBatch)
        }
        NsStandardUniversalAdapter.STYLE_BORDER -> {
            val px = toUniversalBorderPx(value, d)
            if (top) rec.borderTopPx = px
            if (right) rec.borderRightPx = px
            if (bottom) rec.borderBottomPx = px
            if (left) rec.borderLeftPx = px
            markDirty(
                rec,
                NsStandardUniversalAdapter.DIRTY_BG or NsStandardUniversalAdapter.DIRTY_PADDING,
                inBatch,
            )
        }
        NsStandardUniversalAdapter.STYLE_INSET -> {
            rec.hasInsetOrPos = true
            rec.hasCustomLp = true
            val px = if (value.isNaN()) Int.MIN_VALUE else toUniversalSignedPx(value, d)
            if (top) rec.insetTopPx = px
            if (right) rec.insetRightPx = px
            if (bottom) rec.insetBottomPx = px
            if (left) rec.insetLeftPx = px
            markDirty(rec, NsStandardUniversalAdapter.DIRTY_LP, inBatch)
        }
    }
}

internal fun NsStandardUniversalAdapter.applyUniversalResetStyle(
    rec: UniversalNodeRecord,
    inBatch: Boolean,
) {
    layoutDirty = true
    rec.displayMode = if (rec.widgetOpcode == NsAndroidRuntime.OP_WIDGET_TEXT ||
        rec.widgetOpcode == NsAndroidRuntime.OP_WIDGET_IMAGE
    ) {
        NsStandardUniversalAdapter.DISPLAY_BLOCK
    } else {
        NsStandardUniversalAdapter.DISPLAY_FLEX
    }
    rec.view.visibility = rec.hostVisibility
    rec.flexDirection = NsLegacyLayoutParams.FLEX_DIRECTION_COLUMN
    rec.flexWrap = NsLegacyLayoutParams.FLEX_WRAP_NOWRAP
    rec.justifyContent = NsLegacyLayoutParams.JUSTIFY_FLEX_START
    rec.alignItems = NsLegacyLayoutParams.ALIGN_ITEMS_STRETCH
    rec.rowGapPx = 0
    rec.columnGapPx = 0
    rec.widthPx = ViewGroup.LayoutParams.WRAP_CONTENT
    rec.heightPx = ViewGroup.LayoutParams.WRAP_CONTENT
    rec.widthPercent = -1f
    rec.heightPercent = -1f
    rec.minWidthPx = 0
    rec.minHeightPx = 0
    rec.maxWidthPx = -1
    rec.maxHeightPx = -1
    rec.maxWidthPercent = -1f
    rec.maxHeightPercent = -1f
    rec.marginLeftPx = 0
    rec.marginTopPx = 0
    rec.marginRightPx = 0
    rec.marginBottomPx = 0
    rec.padLeftPx = 0
    rec.padTopPx = 0
    rec.padRightPx = 0
    rec.padBottomPx = 0
    rec.flexGrow = 0f
    rec.flexShrink = 1f
    rec.flexBasisPx = -1
    rec.flexBasisPercent = -1f
    rec.flexAlignSelf = NsLegacyLayoutParams.ALIGN_SELF_AUTO
    rec.positionAbsolute = false
    rec.insetLeftPx = Int.MIN_VALUE
    rec.insetTopPx = Int.MIN_VALUE
    rec.insetRightPx = Int.MIN_VALUE
    rec.insetBottomPx = Int.MIN_VALUE
    rec.aspectRatio = -1f
    rec.borderLeftPx = 0
    rec.borderTopPx = 0
    rec.borderRightPx = 0
    rec.borderBottomPx = 0
    rec.radiusTLPx = 0f
    rec.radiusTRPx = 0f
    rec.radiusBRPx = 0f
    rec.radiusBLPx = 0f
    (rec.scrollContent ?: (rec.view as? NsFlexboxLayout))?.let { flex ->
        flex.setFlexDirection(rec.flexDirection)
        flex.setFlexWrap(rec.flexWrap)
        flex.setJustifyContent(rec.justifyContent)
        flex.setAlignItems(rec.alignItems)
        flex.setGap(0, 0)
    }
    (rec.view as? NsGridLayout)?.setGap(0, 0)
    markDirty(
        rec,
        NsStandardUniversalAdapter.DIRTY_LP or
            NsStandardUniversalAdapter.DIRTY_PADDING or
            NsStandardUniversalAdapter.DIRTY_BG,
        inBatch,
    )
}

private fun applyUniversalContainerGap(rec: UniversalNodeRecord) {
    val target = rec.scrollContent ?: rec.view
    when (target) {
        is NsFlexboxLayout -> target.setGap(rec.rowGapPx, rec.columnGapPx)
        is NsGridLayout -> target.setGap(rec.rowGapPx, rec.columnGapPx)
    }
}

/* ============================================================================
 * CSS Parsing Helpers (grid-column/row, border, border-radius, background, shadow)
 * ============================================================================ */

/**
 * Parses CSS `grid-column` / `grid-row` values into `(explicit0BasedStartOrNeg1, span)`:
 * - `"1 / 3"` -> `(0, 2)`
 * - `"2 / 4"` -> `(1, 2)`
 * - `"1 / span 2"` -> `(0, 2)`
 * - `"span 2"` -> `(-1, 2)`
 * - `"2"` -> `(1, 1)`
 * - `"1 / -1"` -> `(0, 64)` (clamped by `NsGridLayout` to track count)
 */
private fun parseUniversalCssGridPlacement(raw: String): Pair<Int, Int> {
    val s = raw.trim().lowercase(Locale.US)
    if (s.isEmpty() || s == "auto") return -1 to 1
    val slash = s.indexOf('/')
    if (slash >= 0) {
        val left = s.substring(0, slash).trim()
        val right = s.substring(slash + 1).trim()
        val startLine = left.toIntOrNull()
        val start0 = if (startLine != null && startLine >= 1) startLine - 1 else -1
        val span = when {
            right.startsWith("span") -> {
                right.removePrefix("span").trim().toIntOrNull()?.coerceAtLeast(1) ?: 1
            }
            else -> {
                val endLine = right.toIntOrNull()
                when {
                    endLine == null -> 1
                    endLine < 0 -> 64 // e.g. 1 / -1 spans to end of grid
                    startLine != null && endLine > startLine -> endLine - startLine
                    else -> 1
                }
            }
        }
        return start0 to span
    }
    if (s.startsWith("span")) {
        val span = s.removePrefix("span").trim().toIntOrNull()?.coerceAtLeast(1) ?: 1
        return -1 to span
    }
    val line = s.toIntOrNull()
    return if (line != null && line >= 1) (line - 1) to 1 else -1 to 1
}

private fun applyUniversalBoxShadowElevation(view: View, raw: String, d: Float) {
    val s = raw.trim().lowercase(Locale.US)
    if (s.isEmpty() || s == "none") {
        view.elevation = 0f
        return
    }
    // Extract first numeric tokens: offsetX offsetY [blurRadius]
    val nums = ArrayList<Float>(4)
    for (tok in s.split(Regex("\\s+"))) {
        if (tok.startsWith("rgb") || tok.startsWith("#") || tok == "inset") break
        val v = tok.removeSuffix("px").removeSuffix("dp").removeSuffix("dip").toFloatOrNull()
        if (v != null) nums.add(abs(v))
    }
    val blur = nums.getOrNull(2) ?: nums.getOrNull(1) ?: 4f
    val elevDp = (blur * 0.25f).coerceIn(0f, 10f)
    view.elevation = elevDp * d
}

private fun NsStandardUniversalAdapter.applyUniversalCssBorderRadiusString(
    rec: UniversalNodeRecord,
    raw: String,
    d: Float,
    inBatch: Boolean,
) {
    val vals = raw.trim().split(Regex("\\s+")).mapNotNull { tok ->
        tok.removeSuffix("px").removeSuffix("dp").removeSuffix("dip").toFloatOrNull()
    }
    if (vals.isEmpty()) return
    when (vals.size) {
        1 -> {
            val px = vals[0].coerceAtLeast(0f) * d
            rec.radiusTLPx = px; rec.radiusTRPx = px; rec.radiusBRPx = px; rec.radiusBLPx = px
        }
        2 -> {
            val a = vals[0].coerceAtLeast(0f) * d
            val b = vals[1].coerceAtLeast(0f) * d
            rec.radiusTLPx = a; rec.radiusTRPx = b; rec.radiusBRPx = a; rec.radiusBLPx = b
        }
        3 -> {
            val a = vals[0].coerceAtLeast(0f) * d
            val b = vals[1].coerceAtLeast(0f) * d
            val c = vals[2].coerceAtLeast(0f) * d
            rec.radiusTLPx = a; rec.radiusTRPx = b; rec.radiusBRPx = c; rec.radiusBLPx = b
        }
        else -> {
            rec.radiusTLPx = vals[0].coerceAtLeast(0f) * d
            rec.radiusTRPx = vals[1].coerceAtLeast(0f) * d
            rec.radiusBRPx = vals[2].coerceAtLeast(0f) * d
            rec.radiusBLPx = vals[3].coerceAtLeast(0f) * d
        }
    }
    markDirty(rec, NsStandardUniversalAdapter.DIRTY_BG, inBatch)
}

private fun NsStandardUniversalAdapter.applyUniversalCssBorderString(
    rec: UniversalNodeRecord,
    raw: String,
    d: Float,
    inBatch: Boolean,
) {
    val s = raw.trim()
    if (s.equals("none", ignoreCase = true)) {
        rec.borderLeftPx = 0; rec.borderTopPx = 0; rec.borderRightPx = 0; rec.borderBottomPx = 0
        markDirty(
            rec,
            NsStandardUniversalAdapter.DIRTY_BG or NsStandardUniversalAdapter.DIRTY_PADDING,
            inBatch,
        )
        return
    }
    for (part in splitUniversalTopLevelSpaces(s)) {
        val col = parseUniversalCssColorArgb(part)
        if (col != null) {
            rec.borderColorArgb = col
            continue
        }
        val w = part.removeSuffix("px").removeSuffix("dp").removeSuffix("dip").toFloatOrNull()
        if (w != null && w >= 0f) {
            val px = toUniversalBorderPx(w, d)
            rec.borderLeftPx = px; rec.borderTopPx = px; rec.borderRightPx = px; rec.borderBottomPx = px
        }
    }
    markDirty(
        rec,
        NsStandardUniversalAdapter.DIRTY_BG or NsStandardUniversalAdapter.DIRTY_PADDING,
        inBatch,
    )
}

private fun NsStandardUniversalAdapter.applyUniversalCssBackgroundString(
    rec: UniversalNodeRecord,
    raw: String,
    inBatch: Boolean,
) {
    val s = raw.trim()
    if (s.isEmpty() || s.equals("none", ignoreCase = true) || s.equals("transparent", ignoreCase = true)) {
        rec.bgGradientColors = null
        rec.bgColorArgb = 0
        markDirty(rec, NsStandardUniversalAdapter.DIRTY_BG, inBatch)
        return
    }
    val solid = parseUniversalCssColorArgb(s)
    if (solid != null) {
        rec.bgGradientColors = null
        rec.bgColorArgb = solid
        markDirty(rec, NsStandardUniversalAdapter.DIRTY_BG, inBatch)
        return
    }
    if (s.startsWith("linear-gradient(", ignoreCase = true) && s.endsWith(")")) {
        val inner = s.substring(16, s.length - 1)
        val parts = splitUniversalTopLevelCommas(inner)
        if (parts.size >= 2) {
            var orientation = GradientDrawable.Orientation.TOP_BOTTOM
            var colorStartIdx = 0
            val first = parts[0].trim().lowercase(Locale.US)
            if (first.startsWith("to ") || first.endsWith("deg")) {
                orientation = parseUniversalGradientOrientation(first)
                colorStartIdx = 1
            }
            val colors = ArrayList<Int>(parts.size)
            for (i in colorStartIdx until parts.size) {
                val stopTok = splitUniversalTopLevelSpaces(parts[i].trim()).firstOrNull() ?: continue
                parseUniversalCssColorArgb(stopTok)?.let { colors.add(it) }
            }
            if (colors.size >= 2) {
                rec.bgGradientOrientation = orientation
                rec.bgGradientColors = colors.toIntArray()
                markDirty(rec, NsStandardUniversalAdapter.DIRTY_BG, inBatch)
            }
        }
    }
}

private fun splitUniversalTopLevelCommas(input: String): List<String> {
    val out = ArrayList<String>()
    val cur = StringBuilder()
    var depth = 0
    for (ch in input) {
        if (ch == '(') {
            depth++
            cur.append(ch)
        } else if (ch == ')') {
            if (depth > 0) depth--
            cur.append(ch)
        } else if (ch == ',' && depth == 0) {
            out.add(cur.toString())
            cur.setLength(0)
        } else {
            cur.append(ch)
        }
    }
    if (cur.isNotEmpty()) out.add(cur.toString())
    return out
}

private fun splitUniversalTopLevelSpaces(input: String): List<String> {
    val out = ArrayList<String>()
    val cur = StringBuilder()
    var depth = 0
    for (ch in input) {
        if (ch == '(') {
            depth++
            cur.append(ch)
        } else if (ch == ')') {
            if (depth > 0) depth--
            cur.append(ch)
        } else if (ch.isWhitespace() && depth == 0) {
            if (cur.isNotEmpty()) {
                out.add(cur.toString())
                cur.setLength(0)
            }
        } else {
            cur.append(ch)
        }
    }
    if (cur.isNotEmpty()) out.add(cur.toString())
    return out
}

private fun parseUniversalGradientOrientation(dir: String): GradientDrawable.Orientation = when {
    dir == "to right" || dir == "90deg" -> GradientDrawable.Orientation.LEFT_RIGHT
    dir == "to left" || dir == "270deg" -> GradientDrawable.Orientation.RIGHT_LEFT
    dir == "to top" || dir == "0deg" -> GradientDrawable.Orientation.BOTTOM_TOP
    dir == "to bottom right" || dir == "135deg" -> GradientDrawable.Orientation.TL_BR
    dir == "to bottom left" || dir == "225deg" -> GradientDrawable.Orientation.TR_BL
    dir == "to top right" || dir == "45deg" -> GradientDrawable.Orientation.BL_TR
    dir == "to top left" || dir == "315deg" -> GradientDrawable.Orientation.BR_TL
    else -> GradientDrawable.Orientation.TOP_BOTTOM
}

private fun parseUniversalCssColorArgb(raw: String): Int? {
    val s = raw.trim().lowercase(Locale.US)
    if (s.isEmpty()) return null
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
