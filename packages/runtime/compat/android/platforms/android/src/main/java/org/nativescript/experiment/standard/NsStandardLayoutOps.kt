package org.nativescript.experiment.standard

import android.view.ViewGroup
import org.nativescript.experiment.NsDockLayout
import org.nativescript.experiment.NsFlexboxLayout
import org.nativescript.experiment.NsLegacyLayoutParams
import org.nativescript.experiment.NsStackLayout
import org.nativescript.experiment.NsWrapLayout
import kotlin.math.max
import kotlin.math.roundToInt

private fun toStandardPx(value: Float, unit: Int, d: Float): Int {
    if (!value.isFinite()) return 0
    return if (unit == NsStandardBackend.UNIT_PX) value.roundToInt() else (value * d).roundToInt()
}

private fun toStandardNonNegPx(value: Float, unit: Int, d: Float): Int {
    if (!value.isFinite() || value <= 0f) return 0
    return if (unit == NsStandardBackend.UNIT_PX) {
        value.roundToInt().coerceAtLeast(0)
    } else {
        (value * d).roundToInt().coerceAtLeast(0)
    }
}

private fun toStandardBorderPx(value: Float, unit: Int, d: Float): Int {
    if (!value.isFinite() || value <= 0f) return 0
    val raw = if (unit == NsStandardBackend.UNIT_PX) value.roundToInt() else (value * d).roundToInt()
    return max(1, raw)
}

internal fun NsStandardBackend.applyStandardStyleF32(
    rec: StandardNodeRecord,
    propId: Int,
    value: Float,
    unit: Int,
    inBatch: Boolean,
) {
    val d = host.getDensity()
    when (propId) {
        NsStandardBackend.PROP_WIDTH -> {
            rec.hasCustomLp = true
            when {
                unit == NsStandardBackend.UNIT_AUTO || !value.isFinite() -> {
                    rec.widthPx = ViewGroup.LayoutParams.WRAP_CONTENT
                    rec.widthPercent = -1f
                }
                unit == NsStandardBackend.UNIT_PERCENT -> {
                    if (value == 1f) {
                        rec.widthPx = ViewGroup.LayoutParams.MATCH_PARENT
                        rec.widthPercent = -1f
                    } else if (value >= 0f) {
                        rec.widthPx = ViewGroup.LayoutParams.WRAP_CONTENT
                        rec.widthPercent = value
                    } else {
                        rec.widthPx = ViewGroup.LayoutParams.WRAP_CONTENT
                        rec.widthPercent = -1f
                    }
                }
                else -> {
                    rec.widthPx = toStandardNonNegPx(value, unit, d)
                    rec.widthPercent = -1f
                }
            }
            markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
        }
        NsStandardBackend.PROP_HEIGHT -> {
            rec.hasCustomLp = true
            when {
                unit == NsStandardBackend.UNIT_AUTO || !value.isFinite() -> {
                    rec.heightPx = ViewGroup.LayoutParams.WRAP_CONTENT
                    rec.heightPercent = -1f
                }
                unit == NsStandardBackend.UNIT_PERCENT -> {
                    if (value == 1f) {
                        rec.heightPx = ViewGroup.LayoutParams.MATCH_PARENT
                        rec.heightPercent = -1f
                    } else if (value >= 0f) {
                        rec.heightPx = ViewGroup.LayoutParams.WRAP_CONTENT
                        rec.heightPercent = value
                    } else {
                        rec.heightPx = ViewGroup.LayoutParams.WRAP_CONTENT
                        rec.heightPercent = -1f
                    }
                }
                else -> {
                    rec.heightPx = toStandardNonNegPx(value, unit, d)
                    rec.heightPercent = -1f
                }
            }
            markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
        }
        NsStandardBackend.PROP_MIN_WIDTH -> {
            rec.hasCustomLp = true
            rec.minWidthPx = if (unit == NsStandardBackend.UNIT_AUTO) 0 else toStandardNonNegPx(value, unit, d)
            markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
        }
        NsStandardBackend.PROP_MIN_HEIGHT -> {
            rec.hasCustomLp = true
            rec.minHeightPx = if (unit == NsStandardBackend.UNIT_AUTO) 0 else toStandardNonNegPx(value, unit, d)
            markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
        }
        NsStandardBackend.PROP_MAX_WIDTH -> {
            rec.hasMaxSize = true
            rec.hasCustomLp = true
            when {
                unit == NsStandardBackend.UNIT_AUTO || !value.isFinite() || value < 0f -> {
                    rec.maxWidthPx = -1
                    rec.maxWidthPercent = -1f
                }
                unit == NsStandardBackend.UNIT_PERCENT -> {
                    rec.maxWidthPx = -1
                    rec.maxWidthPercent = value
                }
                else -> {
                    rec.maxWidthPx = toStandardNonNegPx(value, unit, d)
                    rec.maxWidthPercent = -1f
                }
            }
            markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
        }
        NsStandardBackend.PROP_MAX_HEIGHT -> {
            rec.hasMaxSize = true
            rec.hasCustomLp = true
            when {
                unit == NsStandardBackend.UNIT_AUTO || !value.isFinite() || value < 0f -> {
                    rec.maxHeightPx = -1
                    rec.maxHeightPercent = -1f
                }
                unit == NsStandardBackend.UNIT_PERCENT -> {
                    rec.maxHeightPx = -1
                    rec.maxHeightPercent = value
                }
                else -> {
                    rec.maxHeightPx = toStandardNonNegPx(value, unit, d)
                    rec.maxHeightPercent = -1f
                }
            }
            markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
        }
        NsStandardBackend.PROP_MARGIN_LEFT -> {
            rec.hasCustomLp = true
            rec.marginLeftPx = toStandardPx(value, unit, d)
            markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
        }
        NsStandardBackend.PROP_MARGIN_TOP -> {
            rec.hasCustomLp = true
            rec.marginTopPx = toStandardPx(value, unit, d)
            markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
        }
        NsStandardBackend.PROP_MARGIN_RIGHT -> {
            rec.hasCustomLp = true
            rec.marginRightPx = toStandardPx(value, unit, d)
            markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
        }
        NsStandardBackend.PROP_MARGIN_BOTTOM -> {
            rec.hasCustomLp = true
            rec.marginBottomPx = toStandardPx(value, unit, d)
            markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
        }
        NsStandardBackend.PROP_PADDING_LEFT -> {
            rec.padLeftPx = toStandardNonNegPx(value, unit, d)
            markDirty(rec, NsStandardBackend.DIRTY_PADDING, inBatch)
        }
        NsStandardBackend.PROP_PADDING_TOP -> {
            rec.padTopPx = toStandardNonNegPx(value, unit, d)
            markDirty(rec, NsStandardBackend.DIRTY_PADDING, inBatch)
        }
        NsStandardBackend.PROP_PADDING_RIGHT -> {
            rec.padRightPx = toStandardNonNegPx(value, unit, d)
            markDirty(rec, NsStandardBackend.DIRTY_PADDING, inBatch)
        }
        NsStandardBackend.PROP_PADDING_BOTTOM -> {
            rec.padBottomPx = toStandardNonNegPx(value, unit, d)
            markDirty(rec, NsStandardBackend.DIRTY_PADDING, inBatch)
        }
        NsStandardBackend.PROP_FLEX_GROW -> {
            rec.hasFlexItem = true
            rec.flexGrow = if (value.isFinite() && value >= 0f) value else 0f
            markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
        }
        NsStandardBackend.PROP_FLEX_SHRINK -> {
            rec.hasFlexItem = true
            rec.flexShrink = if (value.isFinite() && value >= 0f) value else 1f
            markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
        }
        NsStandardBackend.PROP_FLEX_BASIS -> {
            rec.hasFlexItem = true
            when {
                unit == NsStandardBackend.UNIT_AUTO || !value.isFinite() || value < 0f -> {
                    rec.flexBasisPx = -1
                    rec.flexBasisPercent = -1f
                }
                unit == NsStandardBackend.UNIT_PERCENT -> {
                    rec.flexBasisPx = -1
                    rec.flexBasisPercent = value
                }
                else -> {
                    rec.flexBasisPx = toStandardNonNegPx(value, unit, d)
                    rec.flexBasisPercent = -1f
                }
            }
            markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
        }
        NsStandardBackend.PROP_ABS_LEFT -> {
            rec.hasAbsPos = true
            rec.absLeftPx = toStandardPx(value, unit, d)
            markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
        }
        NsStandardBackend.PROP_ABS_TOP -> {
            rec.hasAbsPos = true
            rec.absTopPx = toStandardPx(value, unit, d)
            markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
        }
        NsStandardBackend.PROP_WRAP_ITEM_WIDTH -> {
            val wrap = rec.view as? NsWrapLayout ?: return
            wrap.setItemWidth(if (value.isFinite() && value > 0f) toStandardNonNegPx(value, unit, d) else 0)
        }
        NsStandardBackend.PROP_WRAP_ITEM_HEIGHT -> {
            val wrap = rec.view as? NsWrapLayout ?: return
            wrap.setItemHeight(if (value.isFinite() && value > 0f) toStandardNonNegPx(value, unit, d) else 0)
        }
        NsStandardBackend.PROP_BORDER_WIDTH -> {
            val px = toStandardBorderPx(value, unit, d)
            rec.borderLeftPx = px
            rec.borderTopPx = px
            rec.borderRightPx = px
            rec.borderBottomPx = px
            markDirty(rec, NsStandardBackend.DIRTY_BG, inBatch)
        }
        NsStandardBackend.PROP_BORDER_RADIUS -> {
            val px = if (value.isFinite() && value > 0f) {
                if (unit == NsStandardBackend.UNIT_PX) value else value * d
            } else {
                0f
            }
            rec.radiusTLPx = px
            rec.radiusTRPx = px
            rec.radiusBRPx = px
            rec.radiusBLPx = px
            markDirty(rec, NsStandardBackend.DIRTY_BG, inBatch)
        }
        NsStandardBackend.PROP_ROTATE -> {
            rec.view.rotation = if (value.isFinite()) value else 0f
        }
        NsStandardBackend.PROP_SCALE_X -> {
            rec.view.scaleX = if (value.isFinite()) value else 1f
        }
        NsStandardBackend.PROP_SCALE_Y -> {
            rec.view.scaleY = if (value.isFinite()) value else 1f
        }
        NsStandardBackend.PROP_TRANSLATE_X -> {
            rec.view.translationX = if (value.isFinite()) {
                if (unit == NsStandardBackend.UNIT_PX) value else value * d
            } else {
                0f
            }
        }
        NsStandardBackend.PROP_TRANSLATE_Y -> {
            rec.view.translationY = if (value.isFinite()) {
                if (unit == NsStandardBackend.UNIT_PX) value else value * d
            } else {
                0f
            }
        }
        NsStandardBackend.PROP_ELEVATION -> {
            rec.view.elevation = if (value.isFinite() && value > 0f) {
                if (unit == NsStandardBackend.UNIT_PX) value else value * d
            } else {
                0f
            }
        }
    }
}

internal fun NsStandardBackend.applyStandardStyleEdgesF32(
    rec: StandardNodeRecord,
    propId: Int,
    value: Float,
    edgeMask: Int,
    inBatch: Boolean,
) {
    val d = host.getDensity()
    val mask = if (edgeMask == 0) 0x0F else edgeMask
    when (propId) {
        NsStandardBackend.EDGES_MARGIN -> {
            rec.hasCustomLp = true
            val px = if (value.isFinite()) (value * d).roundToInt() else 0
            if ((mask and NsStandardBackend.EDGE_TOP) != 0) rec.marginTopPx = px
            if ((mask and NsStandardBackend.EDGE_RIGHT) != 0) rec.marginRightPx = px
            if ((mask and NsStandardBackend.EDGE_BOTTOM) != 0) rec.marginBottomPx = px
            if ((mask and NsStandardBackend.EDGE_LEFT) != 0) rec.marginLeftPx = px
            markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
        }
        NsStandardBackend.EDGES_PADDING -> {
            val px = if (value.isFinite() && value > 0f) (value * d).roundToInt().coerceAtLeast(0) else 0
            if ((mask and NsStandardBackend.EDGE_TOP) != 0) rec.padTopPx = px
            if ((mask and NsStandardBackend.EDGE_RIGHT) != 0) rec.padRightPx = px
            if ((mask and NsStandardBackend.EDGE_BOTTOM) != 0) rec.padBottomPx = px
            if ((mask and NsStandardBackend.EDGE_LEFT) != 0) rec.padLeftPx = px
            markDirty(rec, NsStandardBackend.DIRTY_PADDING, inBatch)
        }
        NsStandardBackend.EDGES_BORDER_WIDTH -> {
            val px = toStandardBorderPx(value, NsStandardBackend.UNIT_DIP, d)
            if ((mask and NsStandardBackend.EDGE_TOP) != 0) rec.borderTopPx = px
            if ((mask and NsStandardBackend.EDGE_RIGHT) != 0) rec.borderRightPx = px
            if ((mask and NsStandardBackend.EDGE_BOTTOM) != 0) rec.borderBottomPx = px
            if ((mask and NsStandardBackend.EDGE_LEFT) != 0) rec.borderLeftPx = px
            markDirty(rec, NsStandardBackend.DIRTY_BG, inBatch)
        }
        NsStandardBackend.EDGES_BORDER_RADIUS -> {
            // Corners remain clockwise from top-left: 1=TL, 2=TR, 4=BR, 8=BL
            val px = if (value.isFinite() && value > 0f) value * d else 0f
            if ((mask and 1) != 0) rec.radiusTLPx = px
            if ((mask and 2) != 0) rec.radiusTRPx = px
            if ((mask and 4) != 0) rec.radiusBRPx = px
            if ((mask and 8) != 0) rec.radiusBLPx = px
            markDirty(rec, NsStandardBackend.DIRTY_BG, inBatch)
        }
    }
}

internal fun NsStandardBackend.applyStandardStyleI32(
    rec: StandardNodeRecord,
    propId: Int,
    value: Int,
    inBatch: Boolean,
) {
    when (propId) {
        NsStandardBackend.PROP_HORIZONTAL_ALIGNMENT -> {
            rec.hasCustomLp = true
            rec.horizontalAlignment = value.coerceIn(0, 3)
            markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
        }
        NsStandardBackend.PROP_VERTICAL_ALIGNMENT -> {
            rec.hasCustomLp = true
            rec.verticalAlignment = value.coerceIn(0, 3)
            markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
        }
        NsStandardBackend.PROP_ORIENTATION -> {
            when (val v = rec.view) {
                is NsStackLayout -> v.setOrientation(value)
                is NsWrapLayout -> v.setOrientation(value)
            }
        }
        NsStandardBackend.PROP_GRID_ROW -> {
            rec.hasGridCell = true
            rec.gridRow = value.coerceAtLeast(0)
            markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
        }
        NsStandardBackend.PROP_GRID_COL -> {
            rec.hasGridCell = true
            rec.gridCol = value.coerceAtLeast(0)
            markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
        }
        NsStandardBackend.PROP_GRID_ROW_SPAN -> {
            rec.hasGridCell = true
            rec.gridRowSpan = value.coerceAtLeast(1)
            markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
        }
        NsStandardBackend.PROP_GRID_COL_SPAN -> {
            rec.hasGridCell = true
            rec.gridColSpan = value.coerceAtLeast(1)
            markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
        }
        NsStandardBackend.PROP_GRID_ROW_COL_PACKED -> {
            rec.hasGridCell = true
            rec.gridRow = value and 0xFFFF
            rec.gridCol = (value ushr 16) and 0xFFFF
            markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
        }
        NsStandardBackend.PROP_DOCK -> {
            rec.hasDock = true
            rec.dock = value.coerceIn(NsLegacyLayoutParams.DOCK_LEFT, NsLegacyLayoutParams.DOCK_BOTTOM)
            markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
        }
        NsStandardBackend.PROP_STRETCH_LAST_CHILD -> {
            (rec.view as? NsDockLayout)?.setStretchLastChild(value != 0)
        }
        NsStandardBackend.PROP_FLEX_DIRECTION -> {
            // Wire: 0=row, 1=row-reverse, 2=column, 3=column-reverse
            // NsLegacyLayoutParams: 0=ROW, 1=COLUMN, 2=ROW_REVERSE, 3=COLUMN_REVERSE
            val mapped = when (value) {
                1 -> NsLegacyLayoutParams.FLEX_DIRECTION_ROW_REVERSE
                2 -> NsLegacyLayoutParams.FLEX_DIRECTION_COLUMN
                3 -> NsLegacyLayoutParams.FLEX_DIRECTION_COLUMN_REVERSE
                else -> NsLegacyLayoutParams.FLEX_DIRECTION_ROW
            }
            (rec.view as? NsFlexboxLayout)?.setFlexDirection(mapped)
        }
        NsStandardBackend.PROP_FLEX_WRAP -> {
            (rec.view as? NsFlexboxLayout)?.setFlexWrap(value)
        }
        NsStandardBackend.PROP_JUSTIFY_CONTENT -> {
            (rec.view as? NsFlexboxLayout)?.setJustifyContent(value)
        }
        NsStandardBackend.PROP_ALIGN_ITEMS -> {
            (rec.view as? NsFlexboxLayout)?.setAlignItems(value)
        }
        NsStandardBackend.PROP_ALIGN_CONTENT -> {
            (rec.view as? NsFlexboxLayout)?.setAlignContent(value)
        }
        NsStandardBackend.PROP_ALIGN_SELF -> {
            rec.hasFlexItem = true
            rec.flexAlignSelf = value
            markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
        }
        NsStandardBackend.PROP_FLEX_ORDER -> {
            rec.hasFlexItem = true
            rec.flexOrder = value
            markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
        }
        NsStandardBackend.PROP_FLEX_WRAP_BEFORE -> {
            rec.hasFlexItem = true
            rec.flexWrapBefore = value != 0
            markDirty(rec, NsStandardBackend.DIRTY_LP, inBatch)
        }
        NsStandardBackend.PROP_BORDER_COLOR -> {
            applyStandardBorderColor(rec, value, 0x0F, inBatch)
        }
        NsStandardBackend.PROP_BORDER_COLOR_TOP -> {
            applyStandardBorderColor(rec, value, NsStandardBackend.EDGE_TOP, inBatch)
        }
        NsStandardBackend.PROP_BORDER_COLOR_RIGHT -> {
            applyStandardBorderColor(rec, value, NsStandardBackend.EDGE_RIGHT, inBatch)
        }
        NsStandardBackend.PROP_BORDER_COLOR_BOTTOM -> {
            applyStandardBorderColor(rec, value, NsStandardBackend.EDGE_BOTTOM, inBatch)
        }
        NsStandardBackend.PROP_BORDER_COLOR_LEFT -> {
            applyStandardBorderColor(rec, value, NsStandardBackend.EDGE_LEFT, inBatch)
        }
        NsStandardBackend.PROP_IS_ENABLED -> {
            rec.view.isEnabled = value != 0
        }
        NsStandardBackend.PROP_CLIP_TO_OUTLINE -> {
            rec.view.clipToOutline = value != 0
        }
    }
}

internal fun NsStandardBackend.applyStandardBorderColor(
    rec: StandardNodeRecord,
    argb: Int,
    edgeMask: Int,
    inBatch: Boolean,
) {
    val mask = if (edgeMask == 0) 0x0F else edgeMask
    if ((mask and NsStandardBackend.EDGE_TOP) != 0) rec.borderColorTop = argb
    if ((mask and NsStandardBackend.EDGE_RIGHT) != 0) rec.borderColorRight = argb
    if ((mask and NsStandardBackend.EDGE_BOTTOM) != 0) rec.borderColorBottom = argb
    if ((mask and NsStandardBackend.EDGE_LEFT) != 0) rec.borderColorLeft = argb
    markDirty(rec, NsStandardBackend.DIRTY_BG, inBatch)
}

internal fun NsStandardBackend.applyStandardResetStyle(rec: StandardNodeRecord, inBatch: Boolean) {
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
    rec.horizontalAlignment = NsLegacyLayoutParams.ALIGN_STRETCH
    rec.verticalAlignment = NsLegacyLayoutParams.ALIGN_STRETCH
    rec.gridRow = 0
    rec.gridCol = 0
    rec.gridRowSpan = 1
    rec.gridColSpan = 1
    rec.dock = NsLegacyLayoutParams.DOCK_LEFT
    rec.absLeftPx = 0
    rec.absTopPx = 0
    rec.flexGrow = 0f
    rec.flexShrink = 1f
    rec.flexBasisPx = -1
    rec.flexBasisPercent = -1f
    rec.flexAlignSelf = NsLegacyLayoutParams.ALIGN_SELF_AUTO
    rec.flexOrder = 1
    rec.flexWrapBefore = false
    rec.bgColorArgb = 0
    rec.borderLeftPx = 0
    rec.borderTopPx = 0
    rec.borderRightPx = 0
    rec.borderBottomPx = 0
    rec.borderColorLeft = NsStandardBackend.DEFAULT_BORDER_COLOR
    rec.borderColorTop = NsStandardBackend.DEFAULT_BORDER_COLOR
    rec.borderColorRight = NsStandardBackend.DEFAULT_BORDER_COLOR
    rec.borderColorBottom = NsStandardBackend.DEFAULT_BORDER_COLOR
    rec.radiusTLPx = 0f
    rec.radiusTRPx = 0f
    rec.radiusBRPx = 0f
    rec.radiusBLPx = 0f
    rec.view.rotation = 0f
    rec.view.scaleX = 1f
    rec.view.scaleY = 1f
    rec.view.translationX = 0f
    rec.view.translationY = 0f
    rec.view.elevation = 0f
    markDirty(
        rec,
        NsStandardBackend.DIRTY_LP or NsStandardBackend.DIRTY_PADDING or NsStandardBackend.DIRTY_BG,
        inBatch,
    )
}
