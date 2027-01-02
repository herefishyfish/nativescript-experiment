package org.nativescript.experiment.mason

import android.view.View
import org.nativescript.experiment.NsAndroidRuntime
import org.nativescript.mason.masonkit.Dimension
import org.nativescript.mason.masonkit.LengthPercentage
import org.nativescript.mason.masonkit.LengthPercentageAuto
import org.nativescript.mason.masonkit.Point
import org.nativescript.mason.masonkit.Rect
import org.nativescript.mason.masonkit.Size
import org.nativescript.mason.masonkit.TwoDScrollView
import org.nativescript.mason.masonkit.enums.AlignContent
import org.nativescript.mason.masonkit.enums.AlignItems
import org.nativescript.mason.masonkit.enums.AlignSelf
import org.nativescript.mason.masonkit.enums.BorderStyle
import org.nativescript.mason.masonkit.enums.Display
import org.nativescript.mason.masonkit.enums.FlexDirection
import org.nativescript.mason.masonkit.enums.FlexWrap
import org.nativescript.mason.masonkit.enums.JustifyContent
import org.nativescript.mason.masonkit.enums.Overflow
import org.nativescript.mason.masonkit.enums.Position
import kotlin.math.roundToInt

/**
 * Layout style property dispatch (canonical `@ns-experiment/kernel` `StyleProp` 1..88),
 * unit mappers, and CSS block/frame application for [NsMasonKitBackend].
 */
internal class NsMasonLayoutProps(
    private val backend: NsMasonKitBackend,
) {
    companion object {
        // Canonical `@ns-experiment/kernel` `StyleProp` IDs (`packages/runtime/kernel/src/abi.ts`).
        internal const val STYLE_DISPLAY = 1
        internal const val STYLE_FLEX_DIRECTION = 2
        internal const val STYLE_FLEX_WRAP = 3
        internal const val STYLE_JUSTIFY_CONTENT = 4
        internal const val STYLE_ALIGN_ITEMS = 5
        internal const val STYLE_ALIGN_SELF = 6
        internal const val STYLE_POSITION_TYPE = 7

        internal const val STYLE_WIDTH = 10
        internal const val STYLE_HEIGHT = 11
        internal const val STYLE_MIN_WIDTH = 12
        internal const val STYLE_MIN_HEIGHT = 13
        internal const val STYLE_MAX_WIDTH = 14
        internal const val STYLE_MAX_HEIGHT = 15
        internal const val STYLE_FLEX_GROW = 16
        internal const val STYLE_FLEX_SHRINK = 17
        internal const val STYLE_FLEX_BASIS = 18
        internal const val STYLE_GAP = 19
        internal const val STYLE_ROW_GAP = 20
        internal const val STYLE_COLUMN_GAP = 21
        internal const val STYLE_ASPECT_RATIO = 22

        internal const val STYLE_MARGIN = 30
        internal const val STYLE_PADDING = 31
        internal const val STYLE_BORDER = 32
        internal const val STYLE_INSET = 33

        internal const val STYLE_FLEX_ORDER = 59

        internal const val STYLE_GRID_TEMPLATE_COLS = 60
        internal const val STYLE_GRID_TEMPLATE_ROWS = 61
        internal const val STYLE_GRID_AUTO_FLOW = 62
        internal const val STYLE_GRID_AUTO_COLS = 63
        internal const val STYLE_GRID_AUTO_ROWS = 64
        internal const val STYLE_GRID_COL_START = 65
        internal const val STYLE_GRID_COL_END = 66
        internal const val STYLE_GRID_ROW_START = 67
        internal const val STYLE_GRID_ROW_END = 68
        internal const val STYLE_GRID_COLUMN = 69
        internal const val STYLE_GRID_ROW_SHORTHAND = 70
        internal const val STYLE_ALIGN_CONTENT = 71
        internal const val STYLE_OVERFLOW_X = 74
        internal const val STYLE_OVERFLOW_Y = 75

        internal const val STYLE_GRID_TEMPLATE_AREAS = 82
        internal const val STYLE_GRID_AREA = 83
        internal const val STYLE_DIRECTION = 84
        internal const val STYLE_WRITING_MODE = 85
        internal const val STYLE_Z_INDEX = 86
        internal const val STYLE_FLOAT = 87
        internal const val STYLE_CLEAR = 88

        // Canonical TRBL `EdgeMask` bits (`packages/runtime/kernel/src/abi.ts`).
        internal const val EDGE_TOP = 1
        internal const val EDGE_RIGHT = 2
        internal const val EDGE_BOTTOM = 4
        internal const val EDGE_LEFT = 8
        internal const val EDGE_ALL = 0x0F
    }

    private fun toDimension(value: Float, unit: Int, d: Float): Dimension = when {
        unit == 0 || !value.isFinite() -> Dimension.Auto
        unit == 2 -> Dimension.Percent(value / 100f)
        else -> Dimension.Points(value * d)
    }

    private fun toLengthPercentage(value: Float, unit: Int, d: Float): LengthPercentage = when {
        unit == 2 -> LengthPercentage.Percent(value / 100f)
        !value.isFinite() || value == 0f -> LengthPercentage.Zero
        else -> LengthPercentage.Points(value * d)
    }

    private fun toLengthPercentageAuto(value: Float, unit: Int, d: Float): LengthPercentageAuto = when {
        unit == 0 || !value.isFinite() -> LengthPercentageAuto.Auto
        unit == 2 -> LengthPercentageAuto.Percent(value / 100f)
        value == 0f -> LengthPercentageAuto.Zero
        else -> LengthPercentageAuto.Points(value * d)
    }

    private fun formatCssDim(value: Float, unit: Int): String = when {
        unit == 0 || !value.isFinite() -> "auto"
        unit == 2 -> "${value}%"
        else -> "${value}px"
    }

    fun setStyleF32(nodeId: Int, propId: Int, value: Float, unit: Int, inBatch: Boolean) {
        val rec = backend.nodes[nodeId] ?: return
        val d = backend.host.getDensity()
        backend.markDirty()
        val style = backend.beginStyleEdit(rec, inBatch)
        if (style == null) {
            val css = when (propId) {
                STYLE_WIDTH -> "width: ${formatCssDim(value, unit)};"
                STYLE_HEIGHT -> "height: ${formatCssDim(value, unit)};"
                STYLE_MIN_WIDTH -> "min-width: ${formatCssDim(value, unit)};"
                STYLE_MIN_HEIGHT -> "min-height: ${formatCssDim(value, unit)};"
                STYLE_MAX_WIDTH -> "max-width: ${formatCssDim(value, unit)};"
                STYLE_MAX_HEIGHT -> "max-height: ${formatCssDim(value, unit)};"
                STYLE_FLEX_GROW -> "flex-grow: ${if (value.isFinite() && value >= 0f) value else 0f};"
                STYLE_FLEX_SHRINK -> "flex-shrink: ${if (value.isFinite() && value >= 0f) value else 1f};"
                STYLE_FLEX_BASIS -> "flex-basis: ${formatCssDim(value, unit)};"
                STYLE_ASPECT_RATIO -> if (value.isFinite() && value > 0f) "aspect-ratio: $value;" else ""
                else -> ""
            }
            if (css.isNotEmpty()) backend.execCssDecls(nodeId, css)
            return
        }
        when (propId) {
            STYLE_WIDTH -> {
                rec.explicitWidth = unit != 0 && value.isFinite()
                style.size = Size(toDimension(value, unit, d), style.size.height)
            }
            STYLE_HEIGHT -> style.size = Size(style.size.width, toDimension(value, unit, d))
            STYLE_MIN_WIDTH -> style.minSize = Size(toDimension(value, unit, d), style.minSize.height)
            STYLE_MIN_HEIGHT -> style.minSize = Size(style.minSize.width, toDimension(value, unit, d))
            STYLE_MAX_WIDTH -> style.maxSize = Size(toDimension(value, unit, d), style.maxSize.height)
            STYLE_MAX_HEIGHT -> style.maxSize = Size(style.maxSize.width, toDimension(value, unit, d))
            STYLE_FLEX_GROW -> style.flexGrow = if (value.isFinite() && value >= 0f) value else 0f
            STYLE_FLEX_SHRINK -> {
                rec.explicitFlexShrink = true
                style.flexShrink = if (value.isFinite() && value >= 0f) value else 1f
            }
            STYLE_FLEX_BASIS -> style.flexBasis = toDimension(value, unit, d)
            STYLE_GAP -> {
                val g = toLengthPercentage(value, unit, d)
                style.gap = Size(g, g)
            }
            // Note: MasonKit Style.gap stores `width = row-gap`, `height = column-gap`.
            STYLE_ROW_GAP -> style.gap = Size(toLengthPercentage(value, unit, d), style.gap.height)
            STYLE_COLUMN_GAP -> style.gap = Size(style.gap.width, toLengthPercentage(value, unit, d))
            STYLE_ASPECT_RATIO -> style.aspectRatio = if (value.isFinite() && value > 0f) value else null
        }
    }

    fun setStyleI32(nodeId: Int, propId: Int, value: Int, inBatch: Boolean) {
        val rec = backend.nodes[nodeId] ?: return
        backend.markDirty()
        val style = backend.beginStyleEdit(rec, inBatch)
        if (propId == STYLE_DISPLAY) {
            rec.displayNone = value == 2
            rec.view.visibility = if (rec.displayNone) View.GONE else rec.hostVisibility
        }
        if (style == null) {
            val css = when (propId) {
                STYLE_DISPLAY -> "display: ${when (value) { 1 -> "block"; 2 -> "none"; 3 -> "grid"; else -> "flex" }};"
                STYLE_ALIGN_SELF -> "align-self: ${when (value) { 1 -> "stretch"; 2 -> "flex-start"; 3 -> "flex-end"; 4 -> "center"; 5 -> "baseline"; else -> "auto" }};"
                STYLE_POSITION_TYPE -> "position: ${if (value == 1) "absolute" else "relative"};"
                STYLE_FLEX_ORDER -> "order: $value;"
                STYLE_Z_INDEX -> "z-index: $value;"
                else -> ""
            }
            if (css.isNotEmpty()) backend.execCssDecls(nodeId, css)
            return
        }
        when (propId) {
            STYLE_DISPLAY -> style.display = when (value) {
                1 -> Display.Block
                2 -> Display.None
                3 -> Display.Grid
                4 -> Display.Inline
                5 -> Display.InlineBlock
                6 -> Display.InlineFlex
                7 -> Display.InlineGrid
                else -> Display.Flex
            }
            STYLE_FLEX_DIRECTION -> style.flexDirection = when (value) {
                1 -> FlexDirection.Column
                2 -> FlexDirection.RowReverse
                3 -> FlexDirection.ColumnReverse
                else -> FlexDirection.Row
            }
            STYLE_FLEX_WRAP -> style.flexWrap = when (value) {
                1 -> FlexWrap.Wrap
                2 -> FlexWrap.WrapReverse
                else -> FlexWrap.NoWrap
            }
            STYLE_JUSTIFY_CONTENT -> style.justifyContent = when (value) {
                1 -> JustifyContent.FlexEnd
                2 -> JustifyContent.Center
                3 -> JustifyContent.SpaceBetween
                4 -> JustifyContent.SpaceAround
                5 -> JustifyContent.SpaceEvenly
                else -> JustifyContent.FlexStart
            }
            STYLE_ALIGN_ITEMS -> style.alignItems = when (value) {
                1 -> AlignItems.FlexStart
                2 -> AlignItems.FlexEnd
                3 -> AlignItems.Center
                4 -> AlignItems.Baseline
                else -> AlignItems.Stretch
            }
            STYLE_ALIGN_SELF -> style.alignSelf = when (value) {
                1 -> AlignSelf.Stretch
                2 -> AlignSelf.FlexStart
                3 -> AlignSelf.FlexEnd
                4 -> AlignSelf.Center
                5 -> AlignSelf.Baseline
                else -> AlignSelf.Normal
            }
            STYLE_POSITION_TYPE -> style.position = when (value) {
                1 -> Position.Absolute
                else -> Position.Relative
            }
            STYLE_FLEX_ORDER -> style.order = value
            STYLE_ALIGN_CONTENT -> style.alignContent = when (value) {
                1 -> AlignContent.FlexEnd
                2 -> AlignContent.Center
                3 -> AlignContent.SpaceBetween
                4 -> AlignContent.SpaceAround
                5 -> AlignContent.SpaceEvenly
                6 -> AlignContent.Stretch
                else -> AlignContent.FlexStart
            }
            STYLE_OVERFLOW_X -> {
                val ox = mapOverflow(value)
                val oy = style.overflow.y
                style.overflow = Point(ox, oy)
                syncScrollAxesFromOverflow(rec, ox, oy)
            }
            STYLE_OVERFLOW_Y -> {
                val ox = style.overflow.x
                val oy = mapOverflow(value)
                style.overflow = Point(ox, oy)
                syncScrollAxesFromOverflow(rec, ox, oy)
            }
            STYLE_Z_INDEX -> style.zIndex = value
        }
    }

    private fun syncScrollAxesFromOverflow(rec: MasonNodeRecord, ox: Overflow, oy: Overflow) {
        if (rec.widgetOpcode != NsAndroidRuntime.OP_WIDGET_SCROLL) return
        val scrollX = ox == Overflow.Scroll || ox == Overflow.Auto
        val scrollY = oy == Overflow.Scroll || oy == Overflow.Auto
        rec.scrollHorizontal = scrollX && !scrollY
        (rec.view as? TwoDScrollView)?.let { sv ->
            sv.enableScrollX = scrollX
            sv.enableScrollY = scrollY
            sv.isHorizontalScrollBarEnabled = scrollX
            sv.isVerticalScrollBarEnabled = scrollY
        }
        if (rec.scrollHorizontal) {
            backend.syncHorizontalScrollChildren(rec)
        }
    }

    // Canonical MasonOverflow / OVERFLOW_MAP wire enum: 0=visible, 1=clip, 2=hidden, 3=scroll, 4=auto.
    private fun mapOverflow(value: Int): Overflow = when (value) {
        1 -> Overflow.Clip
        2 -> Overflow.Hidden
        3 -> Overflow.Scroll
        4 -> Overflow.Auto
        else -> Overflow.Visible
    }

    fun setStyleEdgesF32(
        nodeId: Int,
        propId: Int,
        value: Float,
        edgeMask: Int,
        inBatch: Boolean,
    ) {
        val rec = backend.nodes[nodeId] ?: return
        val d = backend.host.getDensity()
        backend.markDirty()
        val mask = if (edgeMask == 0) EDGE_ALL else edgeMask
        val top = (mask and EDGE_TOP) != 0
        val right = (mask and EDGE_RIGHT) != 0
        val bottom = (mask and EDGE_BOTTOM) != 0
        val left = (mask and EDGE_LEFT) != 0

        val style = backend.beginStyleEdit(rec, inBatch)
        if (style == null) {
            val prefix = when (propId) {
                STYLE_MARGIN -> "margin"
                STYLE_PADDING -> "padding"
                STYLE_BORDER -> "border"
                STYLE_INSET -> ""
                else -> return
            }
            val sb = StringBuilder()
            val v = if (value.isNaN()) "auto" else "${value}px"
            fun addSide(side: String) {
                if (propId == STYLE_INSET) sb.append("$side: $v;")
                else if (propId == STYLE_BORDER) sb.append("border-$side-width: $v;")
                else sb.append("$prefix-$side: $v;")
            }
            if (top) addSide("top")
            if (right) addSide("right")
            if (bottom) addSide("bottom")
            if (left) addSide("left")
            if (sb.isNotEmpty()) backend.execCssDecls(nodeId, sb.toString())
            return
        }

        when (propId) {
            STYLE_MARGIN -> { // MasonKit Rect constructor is CSS TRBL: top, right, bottom, left
                val cur = style.margin
                val v = toLengthPercentageAuto(value, 1, d)
                style.margin = Rect(
                    top = if (top) v else cur.top,
                    right = if (right) v else cur.right,
                    bottom = if (bottom) v else cur.bottom,
                    left = if (left) v else cur.left,
                )
            }
            STYLE_PADDING -> {
                val cur = style.padding
                val v = toLengthPercentage(value, 1, d)
                style.padding = Rect(
                    top = if (top) v else cur.top,
                    right = if (right) v else cur.right,
                    bottom = if (bottom) v else cur.bottom,
                    left = if (left) v else cur.left,
                )
            }
            STYLE_BORDER -> {
                val cur = style.borderWidth
                val v = toLengthPercentage(value, 1, d)
                style.borderWidth = Rect(
                    top = if (top) v else cur.top,
                    right = if (right) v else cur.right,
                    bottom = if (bottom) v else cur.bottom,
                    left = if (left) v else cur.left,
                )
                if (value > 0f) {
                    style.setBorderStyle(BorderStyle.Solid)
                    if (!rec.borderColorApplied) {
                        style.setBorderColor(0xFF000000.toInt())
                    }
                }
            }
            STYLE_INSET -> {
                val cur = style.inset
                val v = if (value.isNaN()) LengthPercentageAuto.Auto else toLengthPercentageAuto(value, 1, d)
                style.inset = Rect(
                    top = if (top) v else cur.top,
                    right = if (right) v else cur.right,
                    bottom = if (bottom) v else cur.bottom,
                    left = if (left) v else cur.left,
                )
            }
        }
    }

    fun resetStyle(nodeId: Int, inBatch: Boolean) {
        val rec = backend.nodes[nodeId] ?: return
        rec.displayNone = false
        rec.view.visibility = rec.hostVisibility
        backend.markDirty()
        val style = backend.beginStyleEdit(rec, inBatch) ?: return
        style.display = Display.Flex
        style.flexDirection = FlexDirection.Column
        style.flexWrap = FlexWrap.NoWrap
        style.justifyContent = JustifyContent.FlexStart
        style.alignItems = AlignItems.Stretch
        style.alignSelf = AlignSelf.Normal
        style.position = Position.Relative
        style.size = Size(Dimension.Auto, Dimension.Auto)
        style.minSize = Size(Dimension.Points(0f), Dimension.Auto)
        style.maxSize = Size(Dimension.Auto, Dimension.Auto)
        style.flexGrow = 0f
        style.flexShrink = 1f
        style.flexBasis = Dimension.Auto
        style.gap = Size(LengthPercentage.Zero, LengthPercentage.Zero)
        style.margin = Rect(
            LengthPercentageAuto.Zero,
            LengthPercentageAuto.Zero,
            LengthPercentageAuto.Zero,
            LengthPercentageAuto.Zero,
        )
        style.padding = Rect(
            LengthPercentage.Zero,
            LengthPercentage.Zero,
            LengthPercentage.Zero,
            LengthPercentage.Zero,
        )
        style.borderWidth = Rect(
            LengthPercentage.Zero,
            LengthPercentage.Zero,
            LengthPercentage.Zero,
            LengthPercentage.Zero,
        )
        style.inset = Rect(
            LengthPercentageAuto.Auto,
            LengthPercentageAuto.Auto,
            LengthPercentageAuto.Auto,
            LengthPercentageAuto.Auto,
        )
        style.aspectRatio = null
    }

    fun setStyleStr(nodeId: Int, propId: Int, value: String, inBatch: Boolean) {
        if (backend.nodes[nodeId] == null) return
        val cssProp = when (propId) {
            STYLE_GRID_TEMPLATE_COLS -> "grid-template-columns"
            STYLE_GRID_TEMPLATE_ROWS -> "grid-template-rows"
            STYLE_GRID_AUTO_FLOW -> "grid-auto-flow"
            STYLE_GRID_AUTO_COLS -> "grid-auto-columns"
            STYLE_GRID_AUTO_ROWS -> "grid-auto-rows"
            STYLE_GRID_COL_START -> "grid-column-start"
            STYLE_GRID_COL_END -> "grid-column-end"
            STYLE_GRID_ROW_START -> "grid-row-start"
            STYLE_GRID_ROW_END -> "grid-row-end"
            STYLE_GRID_COLUMN -> "grid-column"
            STYLE_GRID_ROW_SHORTHAND -> "grid-row"
            STYLE_GRID_TEMPLATE_AREAS -> "grid-template-areas"
            STYLE_GRID_AREA -> "grid-area"
            STYLE_DIRECTION -> "direction"
            STYLE_WRITING_MODE -> "writing-mode"
            STYLE_FLOAT -> "float"
            STYLE_CLEAR -> "clear"
            else -> return
        }
        val safe = sanitizeCssValue(value)
        if (safe.isEmpty()) return
        backend.execCssDecls(nodeId, "$cssProp: $safe;")
        backend.markDirty()
    }

    fun applyCssBlockOp(nodeId: Int, cssBlock: String, inBatch: Boolean) {
        if (cssBlock.isBlank() || backend.nodes[nodeId] == null) return
        backend.execCssDecls(nodeId, cssBlock)
        backend.markDirty()
    }

    fun applyFrame(
        nodeId: Int,
        x: Float,
        y: Float,
        width: Float,
        height: Float,
        inBatch: Boolean,
    ) {
        val rec = backend.nodes[nodeId] ?: return
        val d = backend.host.getDensity()
        val style = backend.beginStyleEdit(rec, inBatch)
        if (style != null) {
            val isRoot = backend.isRootNode(nodeId) || rec.node.parent == null
            if (!isRoot) {
                style.position = Position.Absolute
                style.inset = Rect(
                    top = LengthPercentageAuto.Points(y * d),
                    right = LengthPercentageAuto.Auto,
                    bottom = LengthPercentageAuto.Auto,
                    left = LengthPercentageAuto.Points(x * d),
                )
            }
            style.size = Size(
                Dimension.Points((width * d).coerceAtLeast(0f)),
                Dimension.Points((height * d).coerceAtLeast(0f)),
            )
        } else {
            val leftPx = (x * d).roundToInt()
            val topPx = (y * d).roundToInt()
            val wPx = (width * d).roundToInt().coerceAtLeast(0)
            val hPx = (height * d).roundToInt().coerceAtLeast(0)
            rec.view.measure(
                View.MeasureSpec.makeMeasureSpec(wPx, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(hPx, View.MeasureSpec.EXACTLY),
            )
            rec.view.layout(leftPx, topPx, leftPx + wPx, topPx + hPx)
        }
        backend.markDirty()
    }
}
