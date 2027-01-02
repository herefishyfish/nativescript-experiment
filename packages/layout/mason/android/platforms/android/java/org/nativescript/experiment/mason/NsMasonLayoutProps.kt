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
                10 -> "width: ${formatCssDim(value, unit)};"
                11 -> "height: ${formatCssDim(value, unit)};"
                12 -> "min-width: ${formatCssDim(value, unit)};"
                13 -> "min-height: ${formatCssDim(value, unit)};"
                14 -> "max-width: ${formatCssDim(value, unit)};"
                15 -> "max-height: ${formatCssDim(value, unit)};"
                16 -> "flex-grow: ${if (value.isFinite() && value >= 0f) value else 0f};"
                17 -> "flex-shrink: ${if (value.isFinite() && value >= 0f) value else 1f};"
                18 -> "flex-basis: ${formatCssDim(value, unit)};"
                22 -> if (value.isFinite() && value > 0f) "aspect-ratio: $value;" else ""
                else -> ""
            }
            if (css.isNotEmpty()) backend.execCssDecls(nodeId, css)
            return
        }
        when (propId) {
            10 -> {
                rec.explicitWidth = unit != 0 && value.isFinite()
                style.size = Size(toDimension(value, unit, d), style.size.height)
            }
            11 -> style.size = Size(style.size.width, toDimension(value, unit, d))
            12 -> style.minSize = Size(toDimension(value, unit, d), style.minSize.height)
            13 -> style.minSize = Size(style.minSize.width, toDimension(value, unit, d))
            14 -> style.maxSize = Size(toDimension(value, unit, d), style.maxSize.height)
            15 -> style.maxSize = Size(style.maxSize.width, toDimension(value, unit, d))
            16 -> style.flexGrow = if (value.isFinite() && value >= 0f) value else 0f
            17 -> {
                rec.explicitFlexShrink = true
                style.flexShrink = if (value.isFinite() && value >= 0f) value else 1f
            }
            18 -> style.flexBasis = toDimension(value, unit, d)
            19 -> {
                val g = toLengthPercentage(value, unit, d)
                style.gap = Size(g, g)
            }
            // Note: MasonKit Style.gap stores `width = row-gap`, `height = column-gap`.
            20 -> style.gap = Size(toLengthPercentage(value, unit, d), style.gap.height)
            21 -> style.gap = Size(style.gap.width, toLengthPercentage(value, unit, d))
            22 -> style.aspectRatio = if (value.isFinite() && value > 0f) value else null
        }
    }

    fun setStyleI32(nodeId: Int, propId: Int, value: Int, inBatch: Boolean) {
        val rec = backend.nodes[nodeId] ?: return
        backend.markDirty()
        val style = backend.beginStyleEdit(rec, inBatch)
        if (propId == 1) {
            rec.displayNone = value == 2
            rec.view.visibility = if (rec.displayNone) View.GONE else rec.hostVisibility
        }
        if (style == null) {
            val css = when (propId) {
                1 -> "display: ${when (value) { 1 -> "block"; 2 -> "none"; 3 -> "grid"; else -> "flex" }};"
                6 -> "align-self: ${when (value) { 1 -> "stretch"; 2 -> "flex-start"; 3 -> "flex-end"; 4 -> "center"; 5 -> "baseline"; else -> "auto" }};"
                7 -> "position: ${if (value == 1) "absolute" else "relative"};"
                59 -> "order: $value;"
                86 -> "z-index: $value;"
                else -> ""
            }
            if (css.isNotEmpty()) backend.execCssDecls(nodeId, css)
            return
        }
        when (propId) {
            1 -> style.display = when (value) {
                1 -> Display.Block
                2 -> Display.None
                3 -> Display.Grid
                4 -> Display.Inline
                5 -> Display.InlineBlock
                6 -> Display.InlineFlex
                7 -> Display.InlineGrid
                else -> Display.Flex
            }
            2 -> style.flexDirection = when (value) {
                1 -> FlexDirection.Column
                2 -> FlexDirection.RowReverse
                3 -> FlexDirection.ColumnReverse
                else -> FlexDirection.Row
            }
            3 -> style.flexWrap = when (value) {
                1 -> FlexWrap.Wrap
                2 -> FlexWrap.WrapReverse
                else -> FlexWrap.NoWrap
            }
            4 -> style.justifyContent = when (value) {
                1 -> JustifyContent.FlexEnd
                2 -> JustifyContent.Center
                3 -> JustifyContent.SpaceBetween
                4 -> JustifyContent.SpaceAround
                5 -> JustifyContent.SpaceEvenly
                else -> JustifyContent.FlexStart
            }
            5 -> style.alignItems = when (value) {
                1 -> AlignItems.FlexStart
                2 -> AlignItems.FlexEnd
                3 -> AlignItems.Center
                4 -> AlignItems.Baseline
                else -> AlignItems.Stretch
            }
            6 -> style.alignSelf = when (value) {
                1 -> AlignSelf.Stretch
                2 -> AlignSelf.FlexStart
                3 -> AlignSelf.FlexEnd
                4 -> AlignSelf.Center
                5 -> AlignSelf.Baseline
                else -> AlignSelf.Normal
            }
            7 -> style.position = when (value) {
                1 -> Position.Absolute
                else -> Position.Relative
            }
            59 -> style.order = value
            71 -> style.alignContent = when (value) {
                1 -> AlignContent.FlexEnd
                2 -> AlignContent.Center
                3 -> AlignContent.SpaceBetween
                4 -> AlignContent.SpaceAround
                5 -> AlignContent.SpaceEvenly
                6 -> AlignContent.Stretch
                else -> AlignContent.FlexStart
            }
            74 -> {
                val ox = mapOverflow(value)
                val oy = style.overflow.y
                style.overflow = Point(ox, oy)
                syncScrollAxesFromOverflow(rec, ox, oy)
            }
            75 -> {
                val ox = style.overflow.x
                val oy = mapOverflow(value)
                style.overflow = Point(ox, oy)
                syncScrollAxesFromOverflow(rec, ox, oy)
            }
            86 -> style.zIndex = value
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
        val mask = if (edgeMask == 0) 0x0F else edgeMask
        val top = (mask and 1) != 0
        val right = (mask and 2) != 0
        val bottom = (mask and 4) != 0
        val left = (mask and 8) != 0

        val style = backend.beginStyleEdit(rec, inBatch)
        if (style == null) {
            val prefix = when (propId) {
                30 -> "margin"
                31 -> "padding"
                32 -> "border"
                33 -> ""
                else -> return
            }
            val sb = StringBuilder()
            val v = if (value.isNaN()) "auto" else "${value}px"
            fun addSide(side: String) {
                if (propId == 33) sb.append("$side: $v;")
                else if (propId == 32) sb.append("border-$side-width: $v;")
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
            30 -> { // MARGIN (MasonKit Rect constructor is CSS TRBL: top, right, bottom, left)
                val cur = style.margin
                val v = toLengthPercentageAuto(value, 1, d)
                style.margin = Rect(
                    top = if (top) v else cur.top,
                    right = if (right) v else cur.right,
                    bottom = if (bottom) v else cur.bottom,
                    left = if (left) v else cur.left,
                )
            }
            31 -> { // PADDING
                val cur = style.padding
                val v = toLengthPercentage(value, 1, d)
                style.padding = Rect(
                    top = if (top) v else cur.top,
                    right = if (right) v else cur.right,
                    bottom = if (bottom) v else cur.bottom,
                    left = if (left) v else cur.left,
                )
            }
            32 -> { // BORDER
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
            33 -> { // INSET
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
            60 -> "grid-template-columns"
            61 -> "grid-template-rows"
            62 -> "grid-auto-flow"
            63 -> "grid-auto-columns"
            64 -> "grid-auto-rows"
            65 -> "grid-column-start"
            66 -> "grid-column-end"
            67 -> "grid-row-start"
            68 -> "grid-row-end"
            69 -> "grid-column"
            70 -> "grid-row"
            82 -> "grid-template-areas"
            83 -> "grid-area"
            84 -> "direction"
            85 -> "writing-mode"
            87 -> "float"
            88 -> "clear"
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
