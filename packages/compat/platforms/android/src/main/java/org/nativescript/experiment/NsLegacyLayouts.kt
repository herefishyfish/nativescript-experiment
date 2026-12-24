package org.nativescript.experiment

import android.content.Context
import android.view.View
import android.view.ViewGroup
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Shared `LayoutParams` for all zero-Mason pure-Android legacy layout containers in
 * `NsLegacyLayouts.kt`. Extends `ViewGroup.MarginLayoutParams` so standard Android
 * width/height (`MATCH_PARENT`, `WRAP_CONTENT`, or exact px), margins, padding,
 * alignment, and container-specific properties (Grid cell, Dock side, Absolute
 * coordinates, Flex item attributes) travel on the child `View` even when set before
 * `addView()`.
 */
open class NsLegacyLayoutParams : ViewGroup.MarginLayoutParams {
    companion object {
        const val ALIGN_STRETCH = 0
        const val ALIGN_START = 1
        const val ALIGN_CENTER = 2
        const val ALIGN_END = 3

        const val ORIENTATION_VERTICAL = 0
        const val ORIENTATION_HORIZONTAL = 1

        const val DOCK_LEFT = 0
        const val DOCK_TOP = 1
        const val DOCK_RIGHT = 2
        const val DOCK_BOTTOM = 3

        const val FLEX_DIRECTION_ROW = 0
        const val FLEX_DIRECTION_COLUMN = 1
        const val FLEX_DIRECTION_ROW_REVERSE = 2
        const val FLEX_DIRECTION_COLUMN_REVERSE = 3

        const val FLEX_WRAP_NOWRAP = 0
        const val FLEX_WRAP_WRAP = 1
        const val FLEX_WRAP_WRAP_REVERSE = 2

        const val JUSTIFY_FLEX_START = 0
        const val JUSTIFY_FLEX_END = 1
        const val JUSTIFY_CENTER = 2
        const val JUSTIFY_SPACE_BETWEEN = 3
        const val JUSTIFY_SPACE_AROUND = 4
        const val JUSTIFY_SPACE_EVENLY = 5

        const val ALIGN_ITEMS_STRETCH = 0
        const val ALIGN_ITEMS_FLEX_START = 1
        const val ALIGN_ITEMS_FLEX_END = 2
        const val ALIGN_ITEMS_CENTER = 3
        const val ALIGN_ITEMS_BASELINE = 4

        const val ALIGN_SELF_AUTO = 0
        const val ALIGN_SELF_STRETCH = 1
        const val ALIGN_SELF_FLEX_START = 2
        const val ALIGN_SELF_FLEX_END = 3
        const val ALIGN_SELF_CENTER = 4
        const val ALIGN_SELF_BASELINE = 5

        const val ALIGN_CONTENT_STRETCH = 0
        const val ALIGN_CONTENT_FLEX_START = 1
        const val ALIGN_CONTENT_FLEX_END = 2
        const val ALIGN_CONTENT_CENTER = 3
        const val ALIGN_CONTENT_SPACE_BETWEEN = 4
        const val ALIGN_CONTENT_SPACE_AROUND = 5
    }

    @JvmField var horizontalAlignment: Int = ALIGN_STRETCH
    @JvmField var verticalAlignment: Int = ALIGN_STRETCH
    @JvmField var minWidthPx: Int = 0
    @JvmField var minHeightPx: Int = 0
    @JvmField var maxWidthPx: Int = -1
    @JvmField var maxHeightPx: Int = -1
    /** Fractional percentage width (`0.8f` for `80%`), or `< 0f` when unset. */
    @JvmField var widthPercent: Float = -1f
    /** Fractional percentage height (`0.5f` for `50%`), or `< 0f` when unset. */
    @JvmField var heightPercent: Float = -1f
    /** Fractional percentage maxWidth (`0.5f` for `50%`), or `< 0f` when unset. */
    @JvmField var maxWidthPercent: Float = -1f
    /** Fractional percentage maxHeight (`0.5f` for `50%`), or `< 0f` when unset. */
    @JvmField var maxHeightPercent: Float = -1f

    // GridLayout
    @JvmField var row: Int = 0
    @JvmField var col: Int = 0
    @JvmField var rowSpan: Int = 1
    @JvmField var colSpan: Int = 1
    /** Explicit 0-based grid row/col for CSS Grid auto-placement (`< 0` = auto). */
    @JvmField var explicitGridRow: Int = -1
    @JvmField var explicitGridCol: Int = -1

    // DockLayout
    @JvmField var dock: Int = DOCK_LEFT

    // AbsoluteLayout & CSS absolute positioning
    @JvmField var leftPx: Int = 0
    @JvmField var topPx: Int = 0
    @JvmField var positionAbsolute: Boolean = false
    @JvmField var insetLeftPx: Int = Int.MIN_VALUE
    @JvmField var insetTopPx: Int = Int.MIN_VALUE
    @JvmField var insetRightPx: Int = Int.MIN_VALUE
    @JvmField var insetBottomPx: Int = Int.MIN_VALUE

    // FlexboxLayout & universal aspect ratio
    @JvmField var flexGrow: Float = 0f
    @JvmField var flexShrink: Float = 1f
    @JvmField var flexAlignSelf: Int = ALIGN_SELF_AUTO
    @JvmField var flexOrder: Int = 1
    @JvmField var flexBasisPx: Int = -1
    /** Fractional percentage flexBasis (`0.5f` for `50%`), or `< 0f` when unset. */
    @JvmField var flexBasisPercent: Float = -1f
    @JvmField var flexWrapBefore: Boolean = false
    /** Explicit CSS aspect-ratio (`width / height`), or `<= 0f` when unset. */
    @JvmField var aspectRatio: Float = -1f

    constructor(width: Int, height: Int) : super(width, height)

    constructor(source: ViewGroup.LayoutParams) : super(source) {
        if (source is ViewGroup.MarginLayoutParams) {
            leftMargin = source.leftMargin
            topMargin = source.topMargin
            rightMargin = source.rightMargin
            bottomMargin = source.bottomMargin
        }
        if (source is NsLegacyLayoutParams) {
            horizontalAlignment = source.horizontalAlignment
            verticalAlignment = source.verticalAlignment
            minWidthPx = source.minWidthPx
            minHeightPx = source.minHeightPx
            maxWidthPx = source.maxWidthPx
            maxHeightPx = source.maxHeightPx
            widthPercent = source.widthPercent
            heightPercent = source.heightPercent
            maxWidthPercent = source.maxWidthPercent
            maxHeightPercent = source.maxHeightPercent
            row = source.row
            col = source.col
            rowSpan = source.rowSpan
            colSpan = source.colSpan
            explicitGridRow = source.explicitGridRow
            explicitGridCol = source.explicitGridCol
            dock = source.dock
            leftPx = source.leftPx
            topPx = source.topPx
            positionAbsolute = source.positionAbsolute
            insetLeftPx = source.insetLeftPx
            insetTopPx = source.insetTopPx
            insetRightPx = source.insetRightPx
            insetBottomPx = source.insetBottomPx
            flexGrow = source.flexGrow
            flexShrink = source.flexShrink
            flexAlignSelf = source.flexAlignSelf
            flexOrder = source.flexOrder
            flexBasisPx = source.flexBasisPx
            flexBasisPercent = source.flexBasisPercent
            flexWrapBefore = source.flexWrapBefore
            aspectRatio = source.aspectRatio
        }
    }
}

/**
 * Base `ViewGroup` for all pure-Kotlin `@nativescript/core`-compatible Android layout containers.
 * Uses standard Android `MeasureSpec` / `onMeasure` / `onLayout` with zero MasonKit dependency
 * and zero JS callbacks during layout passes.
 */
abstract class NsLegacyLayoutGroup(context: Context) : ViewGroup(context) {

    override fun generateDefaultLayoutParams(): NsLegacyLayoutParams =
        NsLegacyLayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT)

    override fun generateLayoutParams(p: LayoutParams?): NsLegacyLayoutParams =
        when (p) {
            is NsLegacyLayoutParams -> p
            null -> generateDefaultLayoutParams()
            else -> NsLegacyLayoutParams(p)
        }

    override fun checkLayoutParams(p: LayoutParams?): Boolean = p is NsLegacyLayoutParams

    protected fun ensureParams(child: View): NsLegacyLayoutParams {
        val existing = child.layoutParams
        if (existing is NsLegacyLayoutParams) return existing
        val lp = if (existing != null) NsLegacyLayoutParams(existing) else generateDefaultLayoutParams()
        child.layoutParams = lp
        return lp
    }

    protected fun requestLayoutIfAttached(child: View) {
        if (child.parent === this) {
            requestLayout()
        }
    }

    /**
     * Sets all common child layout parameters in a single JNI call.
     * - `widthPx` / `heightPx`: exact px (`>= 0`), `MATCH_PARENT` (`-1`), or `WRAP_CONTENT` (`-2`)
     * - `widthPercent` / `heightPercent`: fractional `[0f, ...]` (e.g. `0.8f` for `80%`), or `< 0f` when unset
     * - `marginLeftPx`..`marginBottomPx`: margins in px
     * - `horizontalAlignment` / `verticalAlignment`: `0`=stretch, `1`=start, `2`=center, `3`=end
     * - `minWidthPx` / `minHeightPx`: minimum dimensions in px (`>= 0`)
     */
    fun applyChildLayoutParams(
        child: View,
        widthPx: Int,
        heightPx: Int,
        widthPercent: Float,
        heightPercent: Float,
        marginLeftPx: Int,
        marginTopPx: Int,
        marginRightPx: Int,
        marginBottomPx: Int,
        horizontalAlignment: Int,
        verticalAlignment: Int,
        minWidthPx: Int,
        minHeightPx: Int,
    ) {
        val lp = ensureParams(child)
        val mw = minWidthPx.coerceAtLeast(0)
        val mh = minHeightPx.coerceAtLeast(0)
        val wp = if (widthPercent.isFinite() && widthPercent >= 0f) widthPercent else -1f
        val hp = if (heightPercent.isFinite() && heightPercent >= 0f) heightPercent else -1f
        val sizeOrMarginChanged =
            lp.width != widthPx ||
            lp.height != heightPx ||
            lp.leftMargin != marginLeftPx ||
            lp.topMargin != marginTopPx ||
            lp.rightMargin != marginRightPx ||
            lp.bottomMargin != marginBottomPx
        val extraChanged =
            lp.widthPercent != wp ||
            lp.heightPercent != hp ||
            lp.horizontalAlignment != horizontalAlignment ||
            lp.verticalAlignment != verticalAlignment ||
            lp.minWidthPx != mw ||
            lp.minHeightPx != mh
        if (sizeOrMarginChanged || extraChanged) {
            lp.width = widthPx
            lp.height = heightPx
            lp.widthPercent = wp
            lp.heightPercent = hp
            lp.setMargins(marginLeftPx, marginTopPx, marginRightPx, marginBottomPx)
            lp.horizontalAlignment = horizontalAlignment
            lp.verticalAlignment = verticalAlignment
            lp.minWidthPx = mw
            lp.minHeightPx = mh
            if (sizeOrMarginChanged) {
                child.layoutParams = lp
            }
            requestLayoutIfAttached(child)
        }
    }

    /**
     * Applies all common + container-specific child layout parameters in ONE `ensureParams()`
     * and at most ONE `requestLayoutIfAttached(child)` call, eliminating redundant layout
     * invalidation walks when syncing a dirty child node.
     */
    fun applyAllChildParams(
        child: View,
        widthPx: Int,
        heightPx: Int,
        widthPercent: Float,
        heightPercent: Float,
        marginLeftPx: Int,
        marginTopPx: Int,
        marginRightPx: Int,
        marginBottomPx: Int,
        horizontalAlignment: Int,
        verticalAlignment: Int,
        minWidthPx: Int,
        minHeightPx: Int,
        hasMaxSize: Boolean,
        maxWidthPx: Int,
        maxHeightPx: Int,
        maxWidthPercent: Float,
        maxHeightPercent: Float,
        hasGridCell: Boolean,
        gridRow: Int,
        gridCol: Int,
        gridRowSpan: Int,
        gridColSpan: Int,
        hasDock: Boolean,
        dock: Int,
        hasAbsPos: Boolean,
        absLeftPx: Int,
        absTopPx: Int,
        hasFlexItem: Boolean = false,
        flexGrow: Float = 0f,
        flexShrink: Float = 1f,
        flexAlignSelf: Int = NsLegacyLayoutParams.ALIGN_SELF_AUTO,
        flexOrder: Int = 1,
        flexBasisPx: Int = -1,
        flexBasisPercent: Float = -1f,
        flexWrapBefore: Boolean = false,
    ) {
        val lp = ensureParams(child)
        val mw = minWidthPx.coerceAtLeast(0)
        val mh = minHeightPx.coerceAtLeast(0)
        val wp = if (widthPercent.isFinite() && widthPercent >= 0f) widthPercent else -1f
        val hp = if (heightPercent.isFinite() && heightPercent >= 0f) heightPercent else -1f

        val sizeOrMarginChanged =
            lp.width != widthPx ||
            lp.height != heightPx ||
            lp.leftMargin != marginLeftPx ||
            lp.topMargin != marginTopPx ||
            lp.rightMargin != marginRightPx ||
            lp.bottomMargin != marginBottomPx

        var changed = sizeOrMarginChanged ||
            lp.widthPercent != wp ||
            lp.heightPercent != hp ||
            lp.horizontalAlignment != horizontalAlignment ||
            lp.verticalAlignment != verticalAlignment ||
            lp.minWidthPx != mw ||
            lp.minHeightPx != mh

        lp.width = widthPx
        lp.height = heightPx
        lp.widthPercent = wp
        lp.heightPercent = hp
        if (sizeOrMarginChanged) {
            lp.setMargins(marginLeftPx, marginTopPx, marginRightPx, marginBottomPx)
        }
        lp.horizontalAlignment = horizontalAlignment
        lp.verticalAlignment = verticalAlignment
        lp.minWidthPx = mw
        lp.minHeightPx = mh

        if (hasMaxSize) {
            val mxW = if (maxWidthPx >= 0) maxWidthPx else -1
            val mxH = if (maxHeightPx >= 0) maxHeightPx else -1
            val mxWP = if (maxWidthPercent.isFinite() && maxWidthPercent >= 0f) maxWidthPercent else -1f
            val mxHP = if (maxHeightPercent.isFinite() && maxHeightPercent >= 0f) maxHeightPercent else -1f
            if (lp.maxWidthPx != mxW || lp.maxHeightPx != mxH || lp.maxWidthPercent != mxWP || lp.maxHeightPercent != mxHP) {
                lp.maxWidthPx = mxW
                lp.maxHeightPx = mxH
                lp.maxWidthPercent = mxWP
                lp.maxHeightPercent = mxHP
                changed = true
            }
        }

        if (hasGridCell) {
            val r = gridRow.coerceAtLeast(0)
            val c = gridCol.coerceAtLeast(0)
            val rs = gridRowSpan.coerceAtLeast(1)
            val cs = gridColSpan.coerceAtLeast(1)
            if (lp.row != r || lp.col != c || lp.rowSpan != rs || lp.colSpan != cs) {
                lp.row = r
                lp.col = c
                lp.rowSpan = rs
                lp.colSpan = cs
                changed = true
            }
        }

        if (hasDock) {
            val d = dock.coerceIn(NsLegacyLayoutParams.DOCK_LEFT, NsLegacyLayoutParams.DOCK_BOTTOM)
            if (lp.dock != d) {
                lp.dock = d
                changed = true
            }
        }

        if (hasAbsPos) {
            if (lp.leftPx != absLeftPx || lp.topPx != absTopPx) {
                lp.leftPx = absLeftPx
                lp.topPx = absTopPx
                changed = true
            }
        }

        if (hasFlexItem) {
            val g = if (flexGrow.isFinite() && flexGrow >= 0f) flexGrow else 0f
            val s = if (flexShrink.isFinite() && flexShrink >= 0f) flexShrink else 1f
            val bp = if (flexBasisPercent.isFinite() && flexBasisPercent >= 0f) flexBasisPercent else -1f
            val bPx = if (bp >= 0f) -1 else flexBasisPx
            if (
                lp.flexGrow != g ||
                lp.flexShrink != s ||
                lp.flexAlignSelf != flexAlignSelf ||
                lp.flexOrder != flexOrder ||
                lp.flexBasisPx != bPx ||
                lp.flexBasisPercent != bp ||
                lp.flexWrapBefore != flexWrapBefore
            ) {
                lp.flexGrow = g
                lp.flexShrink = s
                lp.flexAlignSelf = flexAlignSelf
                lp.flexOrder = flexOrder
                lp.flexBasisPx = bPx
                lp.flexBasisPercent = bp
                lp.flexWrapBefore = flexWrapBefore
                changed = true
            }
        }

        if (sizeOrMarginChanged) {
            child.layoutParams = lp
        }
        if (changed) {
            requestLayoutIfAttached(child)
        }
    }

    /**
     * Single-call child layout parameter sync for universal (`0xA0..0xAC`) CSS Flex/Grid nodes
     * (including `aspectRatio`, CSS `position:absolute` insets, explicit grid cell, and flex item
     * props) in ONE `ensureParams()` and at most ONE `requestLayoutIfAttached(child)`.
     */
    fun applyUniversalChildParams(
        child: View,
        widthPx: Int,
        heightPx: Int,
        widthPercent: Float,
        heightPercent: Float,
        marginLeftPx: Int,
        marginTopPx: Int,
        marginRightPx: Int,
        marginBottomPx: Int,
        minWidthPx: Int,
        minHeightPx: Int,
        aspectRatio: Float,
        positionAbsolute: Boolean,
        insetLeftPx: Int,
        insetTopPx: Int,
        insetRightPx: Int,
        insetBottomPx: Int,
        hasMaxSize: Boolean,
        maxWidthPx: Int,
        maxHeightPx: Int,
        maxWidthPercent: Float,
        maxHeightPercent: Float,
        hasGridCell: Boolean,
        explicitGridRow: Int,
        explicitGridCol: Int,
        gridRowSpan: Int,
        gridColSpan: Int,
        hasFlexItem: Boolean,
        flexGrow: Float,
        flexShrink: Float,
        flexAlignSelf: Int,
        flexBasisPx: Int,
        flexBasisPercent: Float,
    ) {
        val lp = ensureParams(child)
        val mw = minWidthPx.coerceAtLeast(0)
        val mh = minHeightPx.coerceAtLeast(0)
        val wp = if (widthPercent.isFinite() && widthPercent >= 0f) widthPercent else -1f
        val hp = if (heightPercent.isFinite() && heightPercent >= 0f) heightPercent else -1f

        val sizeOrMarginChanged =
            lp.width != widthPx ||
            lp.height != heightPx ||
            lp.leftMargin != marginLeftPx ||
            lp.topMargin != marginTopPx ||
            lp.rightMargin != marginRightPx ||
            lp.bottomMargin != marginBottomPx

        var changed = sizeOrMarginChanged ||
            lp.widthPercent != wp ||
            lp.heightPercent != hp ||
            lp.horizontalAlignment != NsLegacyLayoutParams.ALIGN_STRETCH ||
            lp.verticalAlignment != NsLegacyLayoutParams.ALIGN_STRETCH ||
            lp.minWidthPx != mw ||
            lp.minHeightPx != mh ||
            lp.aspectRatio != aspectRatio ||
            lp.positionAbsolute != positionAbsolute ||
            lp.insetLeftPx != insetLeftPx ||
            lp.insetTopPx != insetTopPx ||
            lp.insetRightPx != insetRightPx ||
            lp.insetBottomPx != insetBottomPx

        lp.width = widthPx
        lp.height = heightPx
        lp.widthPercent = wp
        lp.heightPercent = hp
        if (sizeOrMarginChanged) {
            lp.setMargins(marginLeftPx, marginTopPx, marginRightPx, marginBottomPx)
        }
        lp.horizontalAlignment = NsLegacyLayoutParams.ALIGN_STRETCH
        lp.verticalAlignment = NsLegacyLayoutParams.ALIGN_STRETCH
        lp.minWidthPx = mw
        lp.minHeightPx = mh
        lp.aspectRatio = aspectRatio
        lp.positionAbsolute = positionAbsolute
        lp.insetLeftPx = insetLeftPx
        lp.insetTopPx = insetTopPx
        lp.insetRightPx = insetRightPx
        lp.insetBottomPx = insetBottomPx

        if (hasMaxSize) {
            val mxW = if (maxWidthPx >= 0) maxWidthPx else -1
            val mxH = if (maxHeightPx >= 0) maxHeightPx else -1
            val mxWP = if (maxWidthPercent.isFinite() && maxWidthPercent >= 0f) maxWidthPercent else -1f
            val mxHP = if (maxHeightPercent.isFinite() && maxHeightPercent >= 0f) maxHeightPercent else -1f
            if (lp.maxWidthPx != mxW || lp.maxHeightPx != mxH || lp.maxWidthPercent != mxWP || lp.maxHeightPercent != mxHP) {
                lp.maxWidthPx = mxW
                lp.maxHeightPx = mxH
                lp.maxWidthPercent = mxWP
                lp.maxHeightPercent = mxHP
                changed = true
            }
        }

        if (hasGridCell) {
            val er = if (explicitGridRow >= 0) explicitGridRow else -1
            val ec = if (explicitGridCol >= 0) explicitGridCol else -1
            val rs = gridRowSpan.coerceAtLeast(1)
            val cs = gridColSpan.coerceAtLeast(1)
            if (lp.explicitGridRow != er || lp.explicitGridCol != ec || lp.rowSpan != rs || lp.colSpan != cs) {
                lp.explicitGridRow = er
                lp.explicitGridCol = ec
                lp.rowSpan = rs
                lp.colSpan = cs
                if (er >= 0) lp.row = er
                if (ec >= 0) lp.col = ec
                changed = true
            }
        }

        if (hasFlexItem) {
            val g = if (flexGrow.isFinite() && flexGrow >= 0f) flexGrow else 0f
            val s = if (flexShrink.isFinite() && flexShrink >= 0f) flexShrink else 1f
            val bp = if (flexBasisPercent.isFinite() && flexBasisPercent >= 0f) flexBasisPercent else -1f
            val bPx = if (bp >= 0f) -1 else flexBasisPx
            if (
                lp.flexGrow != g ||
                lp.flexShrink != s ||
                lp.flexAlignSelf != flexAlignSelf ||
                lp.flexBasisPx != bPx ||
                lp.flexBasisPercent != bp
            ) {
                lp.flexGrow = g
                lp.flexShrink = s
                lp.flexAlignSelf = flexAlignSelf
                lp.flexBasisPx = bPx
                lp.flexBasisPercent = bp
                changed = true
            }
        }

        if (sizeOrMarginChanged) {
            child.layoutParams = lp
        }
        if (changed) {
            requestLayoutIfAttached(child)
        }
    }

    /**
     * Sets a child's layout width and height in pixels, or `ViewGroup.LayoutParams.MATCH_PARENT` (-1)
     * / `ViewGroup.LayoutParams.WRAP_CONTENT` (-2). Safe to call before or after `addView(child)`.
     */
    fun setChildSize(child: View, widthPx: Int, heightPx: Int) {
        val lp = ensureParams(child)
        if (lp.width != widthPx || lp.height != heightPx || lp.widthPercent >= 0f || lp.heightPercent >= 0f) {
            lp.width = widthPx
            lp.height = heightPx
            lp.widthPercent = -1f
            lp.heightPercent = -1f
            child.layoutParams = lp
            requestLayoutIfAttached(child)
        }
    }

    /**
     * Sets fractional percentage width/height (`0.8f` = `80%`, `< 0f` = unset).
     * Safe to call before or after `addView(child)`.
     */
    fun setChildSizePercent(child: View, widthPercent: Float, heightPercent: Float) {
        val lp = ensureParams(child)
        val wp = if (widthPercent.isFinite() && widthPercent >= 0f) widthPercent else -1f
        val hp = if (heightPercent.isFinite() && heightPercent >= 0f) heightPercent else -1f
        if (lp.widthPercent != wp || lp.heightPercent != hp) {
            lp.widthPercent = wp
            lp.heightPercent = hp
            requestLayoutIfAttached(child)
        }
    }

    /** Sets a child's margins in pixels. Safe to call before or after `addView(child)`. */
    fun setChildMargins(child: View, leftPx: Int, topPx: Int, rightPx: Int, bottomPx: Int) {
        val lp = ensureParams(child)
        if (lp.leftMargin != leftPx || lp.topMargin != topPx || lp.rightMargin != rightPx || lp.bottomMargin != bottomPx) {
            lp.setMargins(leftPx, topPx, rightPx, bottomPx)
            child.layoutParams = lp
            requestLayoutIfAttached(child)
        }
    }

    /**
     * Sets a child's horizontal and vertical alignment (`0`=stretch, `1`=start/left/top,
     * `2`=center, `3`=end/right/bottom). Safe to call before or after `addView(child)`.
     */
    fun setChildAlignment(child: View, horizontalAlignment: Int, verticalAlignment: Int) {
        val lp = ensureParams(child)
        if (lp.horizontalAlignment != horizontalAlignment || lp.verticalAlignment != verticalAlignment) {
            lp.horizontalAlignment = horizontalAlignment
            lp.verticalAlignment = verticalAlignment
            requestLayoutIfAttached(child)
        }
    }

    /** Sets a child's minimum width and height in pixels. Safe to call before or after `addView(child)`. */
    fun setChildMinSize(child: View, minWidthPx: Int, minHeightPx: Int) {
        val lp = ensureParams(child)
        val mw = minWidthPx.coerceAtLeast(0)
        val mh = minHeightPx.coerceAtLeast(0)
        if (lp.minWidthPx != mw || lp.minHeightPx != mh) {
            lp.minWidthPx = mw
            lp.minHeightPx = mh
            requestLayoutIfAttached(child)
        }
    }

    /** Sets a child's maximum width/height (px or fractional percent, `< 0` when unset). */
    fun setChildMaxSize(
        child: View,
        maxWidthPx: Int,
        maxHeightPx: Int,
        maxWidthPercent: Float,
        maxHeightPercent: Float,
    ) {
        val lp = ensureParams(child)
        val mxW = if (maxWidthPx >= 0) maxWidthPx else -1
        val mxH = if (maxHeightPx >= 0) maxHeightPx else -1
        val mxWP = if (maxWidthPercent.isFinite() && maxWidthPercent >= 0f) maxWidthPercent else -1f
        val mxHP = if (maxHeightPercent.isFinite() && maxHeightPercent >= 0f) maxHeightPercent else -1f
        if (
            lp.maxWidthPx != mxW ||
            lp.maxHeightPx != mxH ||
            lp.maxWidthPercent != mxWP ||
            lp.maxHeightPercent != mxHP
        ) {
            lp.maxWidthPx = mxW
            lp.maxHeightPx = mxH
            lp.maxWidthPercent = mxWP
            lp.maxHeightPercent = mxHP
            requestLayoutIfAttached(child)
        }
    }

    protected fun resolveMaxDim(maxPx: Int, maxPercent: Float, basisPx: Int, basisDefinite: Boolean): Int {
        if (maxPercent >= 0f && basisDefinite && basisPx >= 0) {
            return (basisPx * maxPercent).roundToInt().coerceAtLeast(0)
        }
        return maxPx
    }

    protected fun childParams(child: View): NsLegacyLayoutParams {
        val lp = ensureParams(child)
        val dynMeta = child.getTag(NsDynamicWidgetBackend.TAG_KEY_DYNAMIC_LAYOUT_META) as? NsDynamicLayoutMeta
        if (dynMeta != null) {
            lp.positionAbsolute = dynMeta.positionAbsolute
            lp.insetLeftPx = dynMeta.insetLeftPx
            lp.insetTopPx = dynMeta.insetTopPx
            lp.insetRightPx = dynMeta.insetRightPx
            lp.insetBottomPx = dynMeta.insetBottomPx
            if (dynMeta.hasFlexItem) {
                lp.flexGrow = dynMeta.flexGrow
                lp.flexShrink = dynMeta.flexShrink
            }
            if (lp.width == LayoutParams.MATCH_PARENT && lp.widthPercent < 0f) {
                lp.widthPercent = 1f
            }
            if (lp.height == LayoutParams.MATCH_PARENT && lp.heightPercent < 0f) {
                lp.heightPercent = 1f
            }
            if (child.minimumWidth > 0 && lp.minWidthPx == 0) {
                lp.minWidthPx = child.minimumWidth
            }
            if (child.minimumHeight > 0 && lp.minHeightPx == 0) {
                lp.minHeightPx = child.minimumHeight
            }
        }
        return lp
    }

    protected fun makeChildSpec(
        availablePx: Int,
        parentMode: Int,
        childDim: Int,
        minPx: Int,
        stretch: Boolean,
        maxPx: Int = -1,
    ): Int {
        val rawAvail = availablePx.coerceAtLeast(0)
        val avail = if (maxPx >= 0) min(rawAvail, maxPx) else rawAvail
        if (childDim >= 0) {
            val clamped = if (maxPx >= 0) min(max(childDim, minPx), maxPx) else max(childDim, minPx)
            return MeasureSpec.makeMeasureSpec(clamped, MeasureSpec.EXACTLY)
        }
        val shouldFill = childDim == LayoutParams.MATCH_PARENT || stretch
        return when (parentMode) {
            MeasureSpec.EXACTLY -> {
                if (shouldFill) {
                    MeasureSpec.makeMeasureSpec(max(avail, minPx), MeasureSpec.EXACTLY)
                } else {
                    MeasureSpec.makeMeasureSpec(avail, MeasureSpec.AT_MOST)
                }
            }
            MeasureSpec.AT_MOST -> {
                MeasureSpec.makeMeasureSpec(avail, MeasureSpec.AT_MOST)
            }
            else -> {
                if (maxPx >= 0) {
                    MeasureSpec.makeMeasureSpec(maxPx, MeasureSpec.AT_MOST)
                } else {
                    MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
                }
            }
        }
    }

    protected fun resolvePercentDim(
        dimPx: Int,
        percent: Float,
        basisPx: Int,
        basisDefinite: Boolean,
    ): Int {
        if (percent >= 0f) {
            return if (basisDefinite && basisPx >= 0) {
                (basisPx * percent).roundToInt().coerceAtLeast(0)
            } else {
                LayoutParams.WRAP_CONTENT
            }
        }
        return dimPx
    }

    protected fun layoutChildInSlot(
        child: View,
        slotLeft: Int,
        slotTop: Int,
        slotWidth: Int,
        slotHeight: Int,
        lp: NsLegacyLayoutParams,
        hAlign: Int = lp.horizontalAlignment,
        vAlign: Int = lp.verticalAlignment,
        percentBasisW: Int = slotWidth,
        percentBasisH: Int = slotHeight,
    ) {
        val availW = (slotWidth - lp.leftMargin - lp.rightMargin).coerceAtLeast(0)
        val availH = (slotHeight - lp.topMargin - lp.bottomMargin).coerceAtLeast(0)

        val resolvedW = resolvePercentDim(lp.width, lp.widthPercent, percentBasisW, basisDefinite = true)
        val resolvedH = resolvePercentDim(lp.height, lp.heightPercent, percentBasisH, basisDefinite = true)
        val maxW = resolveMaxDim(lp.maxWidthPx, lp.maxWidthPercent, percentBasisW, basisDefinite = true)
        val maxH = resolveMaxDim(lp.maxHeightPx, lp.maxHeightPercent, percentBasisH, basisDefinite = true)
        val explicitW = resolvedW >= 0
        val explicitH = resolvedH >= 0

        val rawFinalW = when {
            explicitW -> max(resolvedW, lp.minWidthPx)
            hAlign == NsLegacyLayoutParams.ALIGN_STRETCH || resolvedW == LayoutParams.MATCH_PARENT ->
                max(availW, lp.minWidthPx)
            else -> max(child.measuredWidth, lp.minWidthPx)
        }
        val rawFinalH = when {
            explicitH -> max(resolvedH, lp.minHeightPx)
            vAlign == NsLegacyLayoutParams.ALIGN_STRETCH || resolvedH == LayoutParams.MATCH_PARENT ->
                max(availH, lp.minHeightPx)
            else -> max(child.measuredHeight, lp.minHeightPx)
        }
        val finalW = if (maxW >= 0) min(rawFinalW, maxW) else rawFinalW
        val finalH = if (maxH >= 0) min(rawFinalH, maxH) else rawFinalH

        if (child.measuredWidth != finalW || child.measuredHeight != finalH) {
            child.measure(
                MeasureSpec.makeMeasureSpec(finalW, MeasureSpec.EXACTLY),
                MeasureSpec.makeMeasureSpec(finalH, MeasureSpec.EXACTLY),
            )
        }

        val left = when (hAlign) {
            NsLegacyLayoutParams.ALIGN_START -> slotLeft + lp.leftMargin
            NsLegacyLayoutParams.ALIGN_END -> slotLeft + slotWidth - lp.rightMargin - finalW
            NsLegacyLayoutParams.ALIGN_CENTER -> slotLeft + lp.leftMargin + (availW - finalW) / 2
            else -> {
                if (explicitW) slotLeft + lp.leftMargin + (availW - finalW) / 2
                else slotLeft + lp.leftMargin
            }
        }

        val top = when (vAlign) {
            NsLegacyLayoutParams.ALIGN_START -> slotTop + lp.topMargin
            NsLegacyLayoutParams.ALIGN_END -> slotTop + slotHeight - lp.bottomMargin - finalH
            NsLegacyLayoutParams.ALIGN_CENTER -> slotTop + lp.topMargin + (availH - finalH) / 2
            else -> {
                if (explicitH) slotTop + lp.topMargin + (availH - finalH) / 2
                else slotTop + lp.topMargin
            }
        }

        child.layout(left, top, left + finalW, top + finalH)
    }

    protected fun resolveMeasuredDimension(desired: Int, measureSpec: Int, minSuggested: Int): Int {
        val value = max(desired, minSuggested)
        val mode = MeasureSpec.getMode(measureSpec)
        val size = MeasureSpec.getSize(measureSpec)
        return when (mode) {
            MeasureSpec.EXACTLY -> size
            MeasureSpec.AT_MOST -> min(value, size)
            else -> value
        }
    }
}

/**
 * Single-child (`FrameLayout`-style) container matching `@nativescript/core`'s `ContentView`.
 */
open class NsContentView(context: Context) : NsLegacyLayoutGroup(context) {

    fun setContent(child: View?) {
        removeAllViews()
        if (child != null) {
            (child.parent as? ViewGroup)?.removeView(child)
            addView(child)
        }
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val wMode = MeasureSpec.getMode(widthMeasureSpec)
        val hMode = MeasureSpec.getMode(heightMeasureSpec)
        val wSize = MeasureSpec.getSize(widthMeasureSpec)
        val hSize = MeasureSpec.getSize(heightMeasureSpec)

        val padH = paddingLeft + paddingRight
        val padV = paddingTop + paddingBottom
        val innerW = (wSize - padH).coerceAtLeast(0)
        val innerH = (hSize - padV).coerceAtLeast(0)

        var maxChildW = 0
        var maxChildH = 0

        for (i in 0 until childCount) {
            val child = getChildAt(i)
            if (child.visibility == View.GONE) continue
            val lp = childParams(child)
            val mH = lp.leftMargin + lp.rightMargin
            val mV = lp.topMargin + lp.bottomMargin
            val resolvedW = resolvePercentDim(lp.width, lp.widthPercent, innerW, wMode != MeasureSpec.UNSPECIFIED)
            val resolvedH = resolvePercentDim(lp.height, lp.heightPercent, innerH, hMode != MeasureSpec.UNSPECIFIED)
            val maxW = resolveMaxDim(lp.maxWidthPx, lp.maxWidthPercent, innerW, wMode != MeasureSpec.UNSPECIFIED)
            val maxH = resolveMaxDim(lp.maxHeightPx, lp.maxHeightPercent, innerH, hMode != MeasureSpec.UNSPECIFIED)
            val cwSpec = makeChildSpec(
                innerW - mH,
                wMode,
                resolvedW,
                lp.minWidthPx,
                stretch = lp.horizontalAlignment == NsLegacyLayoutParams.ALIGN_STRETCH,
                maxPx = maxW,
            )
            val chSpec = makeChildSpec(
                innerH - mV,
                hMode,
                resolvedH,
                lp.minHeightPx,
                stretch = lp.verticalAlignment == NsLegacyLayoutParams.ALIGN_STRETCH,
                maxPx = maxH,
            )
            child.measure(cwSpec, chSpec)
            maxChildW = max(maxChildW, max(child.measuredWidth, lp.minWidthPx) + mH)
            maxChildH = max(maxChildH, max(child.measuredHeight, lp.minHeightPx) + mV)
        }

        setMeasuredDimension(
            resolveMeasuredDimension(maxChildW + padH, widthMeasureSpec, suggestedMinimumWidth),
            resolveMeasuredDimension(maxChildH + padV, heightMeasureSpec, suggestedMinimumHeight),
        )
    }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        val innerW = (r - l - paddingLeft - paddingRight).coerceAtLeast(0)
        val innerH = (b - t - paddingTop - paddingBottom).coerceAtLeast(0)
        for (i in 0 until childCount) {
            val child = getChildAt(i)
            if (child.visibility == View.GONE) continue
            layoutChildInSlot(child, paddingLeft, paddingTop, innerW, innerH, childParams(child))
        }
    }
}

/**
 * Pure-Android vertical/horizontal stack container matching `@nativescript/core`'s `StackLayout`.
 * Orientation: `0` = vertical (default), `1` = horizontal.
 */
open class NsStackLayout(context: Context) : NsLegacyLayoutGroup(context) {
    private var orientation: Int = NsLegacyLayoutParams.ORIENTATION_VERTICAL

    fun getOrientation(): Int = orientation

    fun setOrientation(orientation: Int) {
        val normalized = if (orientation == NsLegacyLayoutParams.ORIENTATION_HORIZONTAL) {
            NsLegacyLayoutParams.ORIENTATION_HORIZONTAL
        } else {
            NsLegacyLayoutParams.ORIENTATION_VERTICAL
        }
        if (this.orientation != normalized) {
            this.orientation = normalized
            requestLayout()
        }
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val wMode = MeasureSpec.getMode(widthMeasureSpec)
        val hMode = MeasureSpec.getMode(heightMeasureSpec)
        val wSize = MeasureSpec.getSize(widthMeasureSpec)
        val hSize = MeasureSpec.getSize(heightMeasureSpec)

        val padH = paddingLeft + paddingRight
        val padV = paddingTop + paddingBottom
        val innerW = (wSize - padH).coerceAtLeast(0)
        val innerH = (hSize - padV).coerceAtLeast(0)

        var totalW = 0
        var totalH = 0
        val isHorizontal = orientation == NsLegacyLayoutParams.ORIENTATION_HORIZONTAL

        for (i in 0 until childCount) {
            val child = getChildAt(i)
            if (child.visibility == View.GONE) continue
            val lp = childParams(child)
            val mH = lp.leftMargin + lp.rightMargin
            val mV = lp.topMargin + lp.bottomMargin

            val cwSpec: Int
            val chSpec: Int
            val resolvedW = resolvePercentDim(lp.width, lp.widthPercent, innerW, wMode != MeasureSpec.UNSPECIFIED)
            val resolvedH = resolvePercentDim(lp.height, lp.heightPercent, innerH, hMode != MeasureSpec.UNSPECIFIED)
            val maxW = resolveMaxDim(lp.maxWidthPx, lp.maxWidthPercent, innerW, wMode != MeasureSpec.UNSPECIFIED)
            val maxH = resolveMaxDim(lp.maxHeightPx, lp.maxHeightPercent, innerH, hMode != MeasureSpec.UNSPECIFIED)
            if (isHorizontal) {
                cwSpec = if (resolvedW >= 0) {
                    val clamped = if (maxW >= 0) min(max(resolvedW, lp.minWidthPx), maxW) else max(resolvedW, lp.minWidthPx)
                    MeasureSpec.makeMeasureSpec(clamped, MeasureSpec.EXACTLY)
                } else if (maxW >= 0) {
                    MeasureSpec.makeMeasureSpec(maxW, MeasureSpec.AT_MOST)
                } else {
                    MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
                }
                chSpec = makeChildSpec(
                    innerH - mV,
                    hMode,
                    resolvedH,
                    lp.minHeightPx,
                    stretch = lp.verticalAlignment == NsLegacyLayoutParams.ALIGN_STRETCH,
                    maxPx = maxH,
                )
            } else {
                cwSpec = makeChildSpec(
                    innerW - mH,
                    wMode,
                    resolvedW,
                    lp.minWidthPx,
                    stretch = lp.horizontalAlignment == NsLegacyLayoutParams.ALIGN_STRETCH,
                    maxPx = maxW,
                )
                chSpec = if (resolvedH >= 0) {
                    val clamped = if (maxH >= 0) min(max(resolvedH, lp.minHeightPx), maxH) else max(resolvedH, lp.minHeightPx)
                    MeasureSpec.makeMeasureSpec(clamped, MeasureSpec.EXACTLY)
                } else if (maxH >= 0) {
                    MeasureSpec.makeMeasureSpec(maxH, MeasureSpec.AT_MOST)
                } else {
                    MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
                }
            }

            child.measure(cwSpec, chSpec)
            val cw = max(child.measuredWidth, lp.minWidthPx) + mH
            val ch = max(child.measuredHeight, lp.minHeightPx) + mV
            if (isHorizontal) {
                totalW += cw
                totalH = max(totalH, ch)
            } else {
                totalW = max(totalW, cw)
                totalH += ch
            }
        }

        setMeasuredDimension(
            resolveMeasuredDimension(totalW + padH, widthMeasureSpec, suggestedMinimumWidth),
            resolveMeasuredDimension(totalH + padV, heightMeasureSpec, suggestedMinimumHeight),
        )
    }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        val innerW = (r - l - paddingLeft - paddingRight).coerceAtLeast(0)
        val innerH = (b - t - paddingTop - paddingBottom).coerceAtLeast(0)
        val isHorizontal = orientation == NsLegacyLayoutParams.ORIENTATION_HORIZONTAL

        var cursor = if (isHorizontal) paddingLeft else paddingTop

        for (i in 0 until childCount) {
            val child = getChildAt(i)
            if (child.visibility == View.GONE) continue
            val lp = childParams(child)
            val cw = if (isHorizontal && lp.widthPercent >= 0f) {
                max((innerW * lp.widthPercent).roundToInt(), lp.minWidthPx)
            } else {
                max(child.measuredWidth, lp.minWidthPx)
            }
            val ch = if (!isHorizontal && lp.heightPercent >= 0f) {
                max((innerH * lp.heightPercent).roundToInt(), lp.minHeightPx)
            } else {
                max(child.measuredHeight, lp.minHeightPx)
            }
            if (isHorizontal) {
                val slotW = cw + lp.leftMargin + lp.rightMargin
                layoutChildInSlot(
                    child,
                    slotLeft = cursor,
                    slotTop = paddingTop,
                    slotWidth = slotW,
                    slotHeight = innerH,
                    lp = lp,
                    hAlign = NsLegacyLayoutParams.ALIGN_START,
                    vAlign = lp.verticalAlignment,
                    percentBasisW = innerW,
                    percentBasisH = innerH,
                )
                cursor += slotW
            } else {
                val slotH = ch + lp.topMargin + lp.bottomMargin
                layoutChildInSlot(
                    child,
                    slotLeft = paddingLeft,
                    slotTop = cursor,
                    slotWidth = innerW,
                    slotHeight = slotH,
                    lp = lp,
                    hAlign = lp.horizontalAlignment,
                    vAlign = NsLegacyLayoutParams.ALIGN_START,
                    percentBasisW = innerW,
                    percentBasisH = innerH,
                )
                cursor += slotH
            }
        }
    }
}

/**
 * Pure-Android 2D Grid container matching `@nativescript/core`'s `GridLayout`.
 * Supports `auto`, `*`, `N*` (e.g. `2*`, `1.5*`), dp numbers (e.g. `50`), and raw `px` (`50px`).
 */
open class NsGridLayout(context: Context) : NsLegacyLayoutGroup(context) {
    companion object {
        private val WHITESPACE_REGEX = Regex("\\s+")
    }

    private enum class TrackKind { PIXEL, AUTO, STAR }
    private data class TrackSpec(val kind: TrackKind, val value: Float)

    private var rowsSpecStr: String = "*"
    private var colsSpecStr: String = "*"
    private var rowTracks: List<TrackSpec> = listOf(TrackSpec(TrackKind.STAR, 1f))
    private var colTracks: List<TrackSpec> = listOf(TrackSpec(TrackKind.STAR, 1f))
    private var hasAutoRows: Boolean = false
    private var hasAutoCols: Boolean = false

    // CSS Grid extensions (0 / false by default -> zero overhead on legacy 0xB2 GridLayout)
    private var rowGapPx: Int = 0
    private var columnGapPx: Int = 0
    private var autoPlacement: Boolean = false
    private var hasExplicitRows: Boolean = false
    private var autoFlowColumn: Boolean = false
    private var autoRowTrack: TrackSpec = TrackSpec(TrackKind.AUTO, 0f)
    private var autoColTrack: TrackSpec = TrackSpec(TrackKind.AUTO, 0f)

    private var colSizes: IntArray = IntArray(1)
    private var rowSizes: IntArray = IntArray(1)
    private var colOffsets: IntArray = IntArray(1)
    private var rowOffsets: IntArray = IntArray(1)

    fun getRows(): String = rowsSpecStr
    fun getColumns(): String = colsSpecStr
    fun getRowGap(): Int = rowGapPx
    fun getColumnGap(): Int = columnGapPx

    fun setRowGap(px: Int) {
        val v = px.coerceAtLeast(0)
        if (rowGapPx != v) {
            rowGapPx = v
            requestLayout()
        }
    }

    fun setColumnGap(px: Int) {
        val v = px.coerceAtLeast(0)
        if (columnGapPx != v) {
            columnGapPx = v
            requestLayout()
        }
    }

    fun setGap(rowGapPx: Int, columnGapPx: Int) {
        val r = rowGapPx.coerceAtLeast(0)
        val c = columnGapPx.coerceAtLeast(0)
        if (this.rowGapPx != r || this.columnGapPx != c) {
            this.rowGapPx = r
            this.columnGapPx = c
            requestLayout()
        }
    }

    fun setAutoPlacement(enabled: Boolean) {
        if (autoPlacement != enabled) {
            autoPlacement = enabled
            requestLayout()
        }
    }

    fun setAutoFlowColumn(enabled: Boolean) {
        if (autoFlowColumn != enabled) {
            autoFlowColumn = enabled
            requestLayout()
        }
    }

    fun setAutoRows(spec: String) {
        val parsed = parseCssTracks(spec)
        val next = parsed.firstOrNull() ?: TrackSpec(TrackKind.AUTO, 0f)
        if (autoRowTrack != next) {
            autoRowTrack = next
            requestLayout()
        }
    }

    fun setAutoColumns(spec: String) {
        val parsed = parseCssTracks(spec)
        val next = parsed.firstOrNull() ?: TrackSpec(TrackKind.AUTO, 0f)
        if (autoColTrack != next) {
            autoColTrack = next
            requestLayout()
        }
    }

    /** CSS Grid `grid-template-rows` parser (CSS `px` = dp, supports `fr`, `repeat(N, ...)`, `minmax(...)`, `auto`). */
    fun setCssRows(spec: String) {
        val trimmed = spec.trim()
        if (trimmed.isEmpty() || trimmed.equals("none", ignoreCase = true)) {
            if (hasExplicitRows) {
                hasExplicitRows = false
                rowsSpecStr = ""
                rowTracks = listOf(TrackSpec(TrackKind.AUTO, 0f))
                hasAutoRows = true
                requestLayout()
            }
            return
        }
        hasExplicitRows = true
        if (rowsSpecStr == trimmed) return
        rowsSpecStr = trimmed
        val parsed = parseCssTracks(trimmed)
        rowTracks = parsed
        hasAutoRows = parsed.any { it.kind == TrackKind.AUTO }
        requestLayout()
    }

    /** CSS Grid `grid-template-columns` parser (CSS `px` = dp, supports `fr`, `repeat(N, ...)`, `minmax(...)`, `auto`). */
    fun setCssColumns(spec: String) {
        val trimmed = spec.trim()
        if (colsSpecStr == trimmed && autoPlacement) return
        colsSpecStr = trimmed
        val parsed = parseCssTracks(trimmed)
        colTracks = parsed
        hasAutoCols = parsed.any { it.kind == TrackKind.AUTO }
        requestLayout()
    }

    /**
     * Assigns explicit CSS Grid placement (`< 0` means auto-placed) and spans.
     * Safe to call before or after `addView(child)`.
     */
    fun setChildExplicitCell(child: View, explicitRow: Int, explicitCol: Int, rowSpan: Int, colSpan: Int) {
        val lp = ensureParams(child)
        val er = if (explicitRow >= 0) explicitRow else -1
        val ec = if (explicitCol >= 0) explicitCol else -1
        val rs = rowSpan.coerceAtLeast(1)
        val cs = colSpan.coerceAtLeast(1)
        if (lp.explicitGridRow != er || lp.explicitGridCol != ec || lp.rowSpan != rs || lp.colSpan != cs) {
            lp.explicitGridRow = er
            lp.explicitGridCol = ec
            lp.rowSpan = rs
            lp.colSpan = cs
            if (er >= 0) lp.row = er
            if (ec >= 0) lp.col = ec
            requestLayoutIfAttached(child)
        }
    }

    fun setRows(spec: String) {
        if (rowsSpecStr == spec) return
        rowsSpecStr = spec
        val parsed = parseTracks(spec)
        rowTracks = parsed
        hasAutoRows = parsed.any { it.kind == TrackKind.AUTO }
        requestLayout()
    }

    fun setColumns(spec: String) {
        if (colsSpecStr == spec) return
        colsSpecStr = spec
        val parsed = parseTracks(spec)
        colTracks = parsed
        hasAutoCols = parsed.any { it.kind == TrackKind.AUTO }
        requestLayout()
    }

    /**
     * Sets rows and/or columns track specs in a single call with at most ONE `requestLayout()`.
     * Pass `null` for an axis to leave it unchanged.
     */
    fun setSpecs(rows: String?, cols: String?) {
        var changed = false
        if (rows != null && rowsSpecStr != rows) {
            rowsSpecStr = rows
            val parsed = parseTracks(rows)
            rowTracks = parsed
            hasAutoRows = parsed.any { it.kind == TrackKind.AUTO }
            changed = true
        }
        if (cols != null && colsSpecStr != cols) {
            colsSpecStr = cols
            val parsed = parseTracks(cols)
            colTracks = parsed
            hasAutoCols = parsed.any { it.kind == TrackKind.AUTO }
            changed = true
        }
        if (changed) {
            requestLayout()
        }
    }

    /**
     * Assigns a child's 0-based grid cell and span. Safe to call before or after `addView(child)`.
     */
    fun setChildCell(child: View, row: Int, col: Int, rowSpan: Int, colSpan: Int) {
        val lp = ensureParams(child)
        val r = row.coerceAtLeast(0)
        val c = col.coerceAtLeast(0)
        val rs = rowSpan.coerceAtLeast(1)
        val cs = colSpan.coerceAtLeast(1)
        if (lp.row != r || lp.col != c || lp.rowSpan != rs || lp.colSpan != cs) {
            lp.row = r
            lp.col = c
            lp.rowSpan = rs
            lp.colSpan = cs
            requestLayoutIfAttached(child)
        }
    }

    private fun parseTracks(raw: String): List<TrackSpec> {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return listOf(TrackSpec(TrackKind.STAR, 1f))
        val tokens = if (trimmed.contains(',')) {
            trimmed.split(',')
        } else {
            trimmed.split(WHITESPACE_REGEX)
        }
        val density = resources.displayMetrics.density.coerceAtLeast(1f)
        val out = ArrayList<TrackSpec>(tokens.size)
        for (tok in tokens) {
            val s = tok.trim().lowercase()
            if (s.isEmpty()) continue
            when {
                s == "auto" -> out.add(TrackSpec(TrackKind.AUTO, 0f))
                s == "*" -> out.add(TrackSpec(TrackKind.STAR, 1f))
                s.endsWith("*") -> {
                    val w = s.dropLast(1).trim().toFloatOrNull()?.coerceAtLeast(0f) ?: 1f
                    out.add(TrackSpec(TrackKind.STAR, if (w > 0f) w else 1f))
                }
                s.endsWith("px") -> {
                    val px = s.dropLast(2).trim().toFloatOrNull()?.coerceAtLeast(0f) ?: 0f
                    out.add(TrackSpec(TrackKind.PIXEL, px))
                }
                s.endsWith("dip") -> {
                    val dp = s.dropLast(3).trim().toFloatOrNull()?.coerceAtLeast(0f) ?: 0f
                    out.add(TrackSpec(TrackKind.PIXEL, dp * density))
                }
                s.endsWith("dp") -> {
                    val dp = s.dropLast(2).trim().toFloatOrNull()?.coerceAtLeast(0f) ?: 0f
                    out.add(TrackSpec(TrackKind.PIXEL, dp * density))
                }
                else -> {
                    val dp = s.toFloatOrNull()?.coerceAtLeast(0f)
                    if (dp != null) {
                        out.add(TrackSpec(TrackKind.PIXEL, dp * density))
                    } else {
                        out.add(TrackSpec(TrackKind.AUTO, 0f))
                    }
                }
            }
        }
        return if (out.isEmpty()) listOf(TrackSpec(TrackKind.STAR, 1f)) else out
    }

    private fun parseCssTracks(raw: String): List<TrackSpec> {
        val trimmed = raw.trim()
        if (trimmed.isEmpty() || trimmed.equals("none", ignoreCase = true)) {
            return listOf(TrackSpec(TrackKind.STAR, 1f))
        }
        val expanded = expandCssRepeat(trimmed)
        val tokens = tokenizeCssTracks(expanded)
        val density = resources.displayMetrics.density.coerceAtLeast(1f)
        val out = ArrayList<TrackSpec>(tokens.size)
        for (rawTok in tokens) {
            val s = unwrapMinmax(rawTok.trim().lowercase())
            if (s.isEmpty()) continue
            when {
                s == "auto" || s == "min-content" || s == "max-content" ->
                    out.add(TrackSpec(TrackKind.AUTO, 0f))
                s == "*" -> out.add(TrackSpec(TrackKind.STAR, 1f))
                s.endsWith("fr") -> {
                    val w = s.dropLast(2).trim().toFloatOrNull()?.coerceAtLeast(0f) ?: 1f
                    out.add(TrackSpec(TrackKind.STAR, if (w > 0f) w else 1f))
                }
                s.endsWith("*") -> {
                    val w = s.dropLast(1).trim().toFloatOrNull()?.coerceAtLeast(0f) ?: 1f
                    out.add(TrackSpec(TrackKind.STAR, if (w > 0f) w else 1f))
                }
                s.endsWith("px") -> {
                    // CSS px == dp (scaled by device density, matching MasonKit deviceScale)
                    val dp = s.dropLast(2).trim().toFloatOrNull()?.coerceAtLeast(0f) ?: 0f
                    out.add(TrackSpec(TrackKind.PIXEL, dp * density))
                }
                s.endsWith("dip") -> {
                    val dp = s.dropLast(3).trim().toFloatOrNull()?.coerceAtLeast(0f) ?: 0f
                    out.add(TrackSpec(TrackKind.PIXEL, dp * density))
                }
                s.endsWith("dp") -> {
                    val dp = s.dropLast(2).trim().toFloatOrNull()?.coerceAtLeast(0f) ?: 0f
                    out.add(TrackSpec(TrackKind.PIXEL, dp * density))
                }
                s.endsWith("%") -> {
                    val pct = s.dropLast(1).trim().toFloatOrNull()?.coerceAtLeast(0f) ?: 0f
                    out.add(TrackSpec(TrackKind.STAR, if (pct > 0f) pct else 1f))
                }
                else -> {
                    val dp = s.toFloatOrNull()?.coerceAtLeast(0f)
                    if (dp != null) {
                        out.add(TrackSpec(TrackKind.PIXEL, dp * density))
                    } else {
                        out.add(TrackSpec(TrackKind.AUTO, 0f))
                    }
                }
            }
        }
        return if (out.isEmpty()) listOf(TrackSpec(TrackKind.STAR, 1f)) else out
    }

    private fun expandCssRepeat(input: String): String {
        val sb = StringBuilder(input.length)
        var i = 0
        val len = input.length
        while (i < len) {
            if (input.regionMatches(i, "repeat(", 0, 7, ignoreCase = true)) {
                var depth = 0
                var j = i + 6
                while (j < len) {
                    val ch = input[j]
                    if (ch == '(') depth++
                    else if (ch == ')') {
                        depth--
                        if (depth == 0) break
                    }
                    j++
                }
                if (j < len && input[j] == ')') {
                    val inside = input.substring(i + 7, j)
                    val commaIdx = inside.indexOf(',')
                    if (commaIdx > 0) {
                        val countStr = inside.substring(0, commaIdx).trim()
                        val pattern = inside.substring(commaIdx + 1).trim()
                        val count = countStr.toIntOrNull()?.coerceIn(1, 64) ?: 1
                        for (k in 0 until count) {
                            if (k > 0) sb.append(' ')
                            sb.append(pattern)
                        }
                        i = j + 1
                        continue
                    }
                }
            }
            sb.append(input[i])
            i++
        }
        return sb.toString()
    }

    private fun tokenizeCssTracks(input: String): List<String> {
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
            } else if (depth == 0 && (ch.isWhitespace() || ch == ',')) {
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

    private fun unwrapMinmax(tok: String): String {
        if (tok.startsWith("minmax(") && tok.endsWith(")")) {
            val inner = tok.substring(7, tok.length - 1)
            val comma = inner.lastIndexOf(',')
            if (comma >= 0) {
                return inner.substring(comma + 1).trim()
            }
        }
        return tok
    }

    private fun spanSizeWithGap(sizes: IntArray, start: Int, span: Int, gapPx: Int): Int {
        var sum = 0
        for (i in start until start + span) sum += sizes[i]
        if (span > 1 && gapPx > 0) sum += (span - 1) * gapPx
        return sum
    }

    /**
     * CSS Grid auto-placement pass (runs only when [autoPlacement] is enabled).
     * Assigns concrete `(lp.row, lp.col)` to every visible child and returns the
     * effective `(cols, rows)` track lists including any implicit auto-created tracks.
     */
    private fun runAutoPlacement(): Pair<List<TrackSpec>, List<TrackSpec>> {
        val baseCols = colTracks
        val baseRows = if (hasExplicitRows) rowTracks else emptyList()
        var colCount = baseCols.size.coerceAtLeast(1)
        var rowCount = baseRows.size

        // Inspect explicit spans/placements to ensure minimum track counts
        for (i in 0 until childCount) {
            val child = getChildAt(i)
            if (child.visibility == View.GONE) continue
            val lp = childParams(child)
            if (lp.explicitGridCol >= 0) {
                val neededEnd = lp.explicitGridCol + lp.colSpan.coerceAtLeast(1)
                if (neededEnd > colCount) colCount = neededEnd
            }
            if (lp.explicitGridRow >= 0) {
                val neededEnd = lp.explicitGridRow + lp.rowSpan.coerceAtLeast(1)
                if (neededEnd > rowCount) rowCount = neededEnd
            }
        }
        if (rowCount == 0) rowCount = 1

        // Growable occupancy matrix: occupied[r] has colCount booleans
        val occupied = ArrayList<BooleanArray>(max(rowCount, 4))
        fun ensureRows(needed: Int) {
            while (occupied.size < needed) {
                occupied.add(BooleanArray(colCount))
            }
        }
        fun isFree(r: Int, c: Int, rSpan: Int, cSpan: Int): Boolean {
            if (c < 0 || c + cSpan > colCount) return false
            ensureRows(r + rSpan)
            for (rr in r until r + rSpan) {
                val rowArr = occupied[rr]
                for (cc in c until c + cSpan) {
                    if (rowArr[cc]) return false
                }
            }
            return true
        }
        fun markUsed(r: Int, c: Int, rSpan: Int, cSpan: Int) {
            ensureRows(r + rSpan)
            for (rr in r until r + rSpan) {
                val rowArr = occupied[rr]
                for (cc in c until c + cSpan) {
                    if (cc < rowArr.size) rowArr[cc] = true
                }
            }
        }

        // 1. Place items with both explicit row and explicit col
        for (i in 0 until childCount) {
            val child = getChildAt(i)
            if (child.visibility == View.GONE) continue
            val lp = childParams(child)
            if (lp.explicitGridRow >= 0 && lp.explicitGridCol >= 0) {
                val r = lp.explicitGridRow
                val c = lp.explicitGridCol.coerceIn(0, colCount - 1)
                val rs = lp.rowSpan.coerceAtLeast(1)
                val cs = lp.colSpan.coerceIn(1, colCount - c)
                lp.row = r
                lp.col = c
                markUsed(r, c, rs, cs)
            }
        }

        // 2. Place remaining items in document order with row/column cursor
        var curRow = 0
        var curCol = 0
        for (i in 0 until childCount) {
            val child = getChildAt(i)
            if (child.visibility == View.GONE) continue
            val lp = childParams(child)
            if (lp.explicitGridRow >= 0 && lp.explicitGridCol >= 0) continue

            val rs = lp.rowSpan.coerceAtLeast(1)
            val cs = lp.colSpan.coerceIn(1, colCount)

            if (lp.explicitGridCol >= 0) {
                // Explicit column, auto row
                val c = lp.explicitGridCol.coerceIn(0, colCount - 1)
                val effCs = lp.colSpan.coerceIn(1, colCount - c)
                var r = if (c < curCol) curRow + 1 else curRow
                while (!isFree(r, c, rs, effCs)) r++
                lp.row = r
                lp.col = c
                markUsed(r, c, rs, effCs)
                curRow = r
                curCol = c + effCs
                if (curCol >= colCount) {
                    curRow++
                    curCol = 0
                }
            } else if (lp.explicitGridRow >= 0) {
                // Explicit row, auto col
                val r = lp.explicitGridRow
                var c = 0
                while (c + cs <= colCount && !isFree(r, c, rs, cs)) c++
                val placedC = if (c + cs <= colCount) c else 0
                lp.row = r
                lp.col = placedC
                markUsed(r, placedC, rs, cs)
            } else if (autoFlowColumn) {
                val maxRows = max(max(baseRows.size, rowCount), rs)
                var placed = false
                var c = curCol
                var r = curRow
                while (!placed) {
                    if (c + cs > colCount) {
                        val nextCols = c + cs
                        for (idx in occupied.indices) {
                            occupied[idx] = occupied[idx].copyOf(nextCols)
                        }
                        colCount = nextCols
                    }
                    if (r + rs <= maxRows && isFree(r, c, rs, cs)) {
                        lp.row = r
                        lp.col = c
                        markUsed(r, c, rs, cs)
                        curCol = c
                        curRow = r + rs
                        if (curRow >= maxRows) {
                            curCol++
                            curRow = 0
                        }
                        placed = true
                    } else {
                        r++
                        if (r + rs > maxRows) {
                            r = 0
                            c++
                        }
                    }
                }
            } else {
                // Row auto-flow
                var r = curRow
                var c = curCol
                while (true) {
                    if (c + cs > colCount) {
                        r++
                        c = 0
                    }
                    if (isFree(r, c, rs, cs)) {
                        lp.row = r
                        lp.col = c
                        markUsed(r, c, rs, cs)
                        curRow = r
                        curCol = c + cs
                        if (curCol >= colCount) {
                            curRow++
                            curCol = 0
                        }
                        break
                    }
                    c++
                }
            }
        }

        val finalRowCount = max(rowCount, occupied.size).coerceAtLeast(1)
        val effCols = if (colCount <= baseCols.size) {
            baseCols
        } else {
            ArrayList<TrackSpec>(colCount).apply {
                addAll(baseCols)
                while (size < colCount) add(autoColTrack)
            }
        }
        val effRows = if (hasExplicitRows && finalRowCount <= baseRows.size) {
            baseRows
        } else {
            ArrayList<TrackSpec>(finalRowCount).apply {
                if (hasExplicitRows) addAll(baseRows)
                while (size < finalRowCount) add(autoRowTrack)
            }
        }
        return effCols to effRows
    }

    private fun clampRange(start: Int, span: Int, count: Int): Pair<Int, Int> {
        val s = start.coerceIn(0, (count - 1).coerceAtLeast(0))
        val sp = span.coerceIn(1, (count - s).coerceAtLeast(1))
        return s to sp
    }

    private fun spanSum(sizes: IntArray, start: Int, span: Int): Int {
        var sum = 0
        for (i in start until start + span) sum += sizes[i]
        return sum
    }

    private fun spanHasKind(tracks: List<TrackSpec>, start: Int, span: Int, kind: TrackKind): Boolean {
        for (i in start until start + span) {
            if (tracks[i].kind == kind) return true
        }
        return false
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val wMode = MeasureSpec.getMode(widthMeasureSpec)
        val hMode = MeasureSpec.getMode(heightMeasureSpec)
        val wSize = MeasureSpec.getSize(widthMeasureSpec)
        val hSize = MeasureSpec.getSize(heightMeasureSpec)

        val padH = paddingLeft + paddingRight
        val padV = paddingTop + paddingBottom
        val availW = (wSize - padH).coerceAtLeast(0)
        val availH = (hSize - padV).coerceAtLeast(0)

        val cols: List<TrackSpec>
        val rows: List<TrackSpec>
        val effHasAutoCols: Boolean
        val effHasAutoRows: Boolean
        if (autoPlacement) {
            val placed = runAutoPlacement()
            cols = placed.first
            rows = placed.second
            effHasAutoCols = cols.any { it.kind == TrackKind.AUTO }
            effHasAutoRows = rows.any { it.kind == TrackKind.AUTO }
        } else {
            cols = colTracks
            rows = rowTracks
            effHasAutoCols = hasAutoCols
            effHasAutoRows = hasAutoRows
        }
        val cCount = cols.size
        val rCount = rows.size
        val colGap = columnGapPx
        val rowGap = rowGapPx
        val totalColGaps = if (cCount > 1 && colGap > 0) (cCount - 1) * colGap else 0
        val totalRowGaps = if (rCount > 1 && rowGap > 0) (rCount - 1) * rowGap else 0

        if (colSizes.size != cCount) colSizes = IntArray(cCount)
        if (rowSizes.size != rCount) rowSizes = IntArray(rCount)

        for (c in 0 until cCount) {
            colSizes[c] = if (cols[c].kind == TrackKind.PIXEL) cols[c].value.roundToInt() else 0
        }
        for (r in 0 until rCount) {
            rowSizes[r] = if (rows[r].kind == TrackKind.PIXEL) rows[r].value.roundToInt() else 0
        }

        val unconstrained = MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)

        val maxCol = (cCount - 1).coerceAtLeast(0)
        val maxRow = (rCount - 1).coerceAtLeast(0)

        // Pass 1: Measure AUTO columns (single-span first, then multi-span without STAR)
        if (effHasAutoCols) {
            for (i in 0 until childCount) {
                val child = getChildAt(i)
                if (child.visibility == View.GONE) continue
                val lp = childParams(child)
                val col = lp.col.coerceIn(0, maxCol)
                val cSpan = lp.colSpan.coerceIn(1, (cCount - col).coerceAtLeast(1))
                if (cSpan == 1 && cols[col].kind == TrackKind.AUTO) {
                    val cwSpec = if (lp.width >= 0) {
                        MeasureSpec.makeMeasureSpec(max(lp.width, lp.minWidthPx), MeasureSpec.EXACTLY)
                    } else {
                        unconstrained
                    }
                    val chSpec = if (lp.height >= 0) {
                        MeasureSpec.makeMeasureSpec(max(lp.height, lp.minHeightPx), MeasureSpec.EXACTLY)
                    } else {
                        unconstrained
                    }
                    child.measure(cwSpec, chSpec)
                    val needed = max(child.measuredWidth, lp.minWidthPx) + lp.leftMargin + lp.rightMargin
                    if (needed > colSizes[col]) colSizes[col] = needed
                }
            }
            for (i in 0 until childCount) {
                val child = getChildAt(i)
                if (child.visibility == View.GONE) continue
                val lp = childParams(child)
                val col = lp.col.coerceIn(0, maxCol)
                val cSpan = lp.colSpan.coerceIn(1, (cCount - col).coerceAtLeast(1))
                if (cSpan > 1 && spanHasKind(cols, col, cSpan, TrackKind.AUTO) && !spanHasKind(cols, col, cSpan, TrackKind.STAR)) {
                    val cwSpec = if (lp.width >= 0) {
                        MeasureSpec.makeMeasureSpec(max(lp.width, lp.minWidthPx), MeasureSpec.EXACTLY)
                    } else {
                        unconstrained
                    }
                    val chSpec = if (lp.height >= 0) {
                        MeasureSpec.makeMeasureSpec(max(lp.height, lp.minHeightPx), MeasureSpec.EXACTLY)
                    } else {
                        unconstrained
                    }
                    child.measure(cwSpec, chSpec)
                    val needed = max(child.measuredWidth, lp.minWidthPx) + lp.leftMargin + lp.rightMargin
                    val current = spanSizeWithGap(colSizes, col, cSpan, colGap)
                    val deficit = needed - current
                    if (deficit > 0) {
                        var autoCount = 0
                        for (c in col until col + cSpan) if (cols[c].kind == TrackKind.AUTO) autoCount++
                        if (autoCount > 0) {
                            val share = deficit / autoCount
                            var rem = deficit % autoCount
                            for (c in col until col + cSpan) {
                                if (cols[c].kind == TrackKind.AUTO) {
                                    colSizes[c] += share + if (rem > 0) { rem--; 1 } else 0
                                }
                            }
                        }
                    }
                }
            }
        }

        // Pass 2: Resolve STAR columns
        var totalColStars = 0f
        var nonStarW = 0
        var lastStarCol = -1
        for (c in 0 until cCount) {
            if (cols[c].kind == TrackKind.STAR) {
                totalColStars += cols[c].value
                lastStarCol = c
            } else {
                nonStarW += colSizes[c]
            }
        }
        if (totalColStars > 0f) {
            if (wMode != MeasureSpec.UNSPECIFIED) {
                val starSpace = (availW - nonStarW - totalColGaps).coerceAtLeast(0)
                var distributed = 0
                for (c in 0 until cCount) {
                    if (cols[c].kind == TrackKind.STAR) {
                        val sz = if (c == lastStarCol) {
                            (starSpace - distributed).coerceAtLeast(0)
                        } else {
                            ((starSpace * (cols[c].value / totalColStars))).roundToInt().coerceAtLeast(0)
                        }
                        colSizes[c] = sz
                        distributed += sz
                    }
                }
            } else {
                var maxUnit = 0f
                for (i in 0 until childCount) {
                    val child = getChildAt(i)
                    if (child.visibility == View.GONE) continue
                    val lp = childParams(child)
                    val (col, cSpan) = clampRange(lp.col, lp.colSpan, cCount)
                    var spanStars = 0f
                    var spanFixed = 0
                    for (c in col until col + cSpan) {
                        if (cols[c].kind == TrackKind.STAR) spanStars += cols[c].value else spanFixed += colSizes[c]
                    }
                    if (spanStars > 0f) {
                        val cwSpec = if (lp.width >= 0) {
                            MeasureSpec.makeMeasureSpec(max(lp.width, lp.minWidthPx), MeasureSpec.EXACTLY)
                        } else {
                            unconstrained
                        }
                        child.measure(cwSpec, unconstrained)
                        val needed = (max(child.measuredWidth, lp.minWidthPx) + lp.leftMargin + lp.rightMargin - spanFixed).coerceAtLeast(0)
                        maxUnit = max(maxUnit, needed / spanStars)
                    }
                }
                for (c in 0 until cCount) {
                    if (cols[c].kind == TrackKind.STAR) {
                        colSizes[c] = ceil(maxUnit * cols[c].value).toInt()
                    }
                }
            }
        }

        // Pass 3: Measure AUTO rows using resolved column widths
        if (effHasAutoRows) {
            for (i in 0 until childCount) {
                val child = getChildAt(i)
                if (child.visibility == View.GONE) continue
                val lp = childParams(child)
                val row = lp.row.coerceIn(0, maxRow)
                val rSpan = lp.rowSpan.coerceIn(1, (rCount - row).coerceAtLeast(1))
                if (rSpan == 1 && rows[row].kind == TrackKind.AUTO) {
                    val col = lp.col.coerceIn(0, maxCol)
                    val cSpan = lp.colSpan.coerceIn(1, (cCount - col).coerceAtLeast(1))
                    val rawCellW = spanSizeWithGap(colSizes, col, cSpan, colGap)
                    val cellW = (rawCellW - lp.leftMargin - lp.rightMargin).coerceAtLeast(0)
                    val resolvedW = resolvePercentDim(lp.width, lp.widthPercent, rawCellW, basisDefinite = true)
                    val cwSpec = makeChildSpec(
                        cellW,
                        MeasureSpec.EXACTLY,
                        resolvedW,
                        lp.minWidthPx,
                        stretch = lp.horizontalAlignment == NsLegacyLayoutParams.ALIGN_STRETCH,
                    )
                    val chSpec = if (lp.height >= 0) {
                        MeasureSpec.makeMeasureSpec(max(lp.height, lp.minHeightPx), MeasureSpec.EXACTLY)
                    } else {
                        unconstrained
                    }
                    child.measure(cwSpec, chSpec)
                    val needed = max(child.measuredHeight, lp.minHeightPx) + lp.topMargin + lp.bottomMargin
                    if (needed > rowSizes[row]) rowSizes[row] = needed
                }
            }
            for (i in 0 until childCount) {
                val child = getChildAt(i)
                if (child.visibility == View.GONE) continue
                val lp = childParams(child)
                val row = lp.row.coerceIn(0, maxRow)
                val rSpan = lp.rowSpan.coerceIn(1, (rCount - row).coerceAtLeast(1))
                if (rSpan > 1 && spanHasKind(rows, row, rSpan, TrackKind.AUTO) && !spanHasKind(rows, row, rSpan, TrackKind.STAR)) {
                    val col = lp.col.coerceIn(0, maxCol)
                    val cSpan = lp.colSpan.coerceIn(1, (cCount - col).coerceAtLeast(1))
                    val rawCellW = spanSizeWithGap(colSizes, col, cSpan, colGap)
                    val cellW = (rawCellW - lp.leftMargin - lp.rightMargin).coerceAtLeast(0)
                    val resolvedW = resolvePercentDim(lp.width, lp.widthPercent, rawCellW, basisDefinite = true)
                    val cwSpec = makeChildSpec(
                        cellW,
                        MeasureSpec.EXACTLY,
                        resolvedW,
                        lp.minWidthPx,
                        stretch = lp.horizontalAlignment == NsLegacyLayoutParams.ALIGN_STRETCH,
                    )
                    val chSpec = if (lp.height >= 0) {
                        MeasureSpec.makeMeasureSpec(max(lp.height, lp.minHeightPx), MeasureSpec.EXACTLY)
                    } else {
                        unconstrained
                    }
                    child.measure(cwSpec, chSpec)
                    val needed = max(child.measuredHeight, lp.minHeightPx) + lp.topMargin + lp.bottomMargin
                    val current = spanSizeWithGap(rowSizes, row, rSpan, rowGap)
                    val deficit = needed - current
                    if (deficit > 0) {
                        var autoCount = 0
                        for (r in row until row + rSpan) if (rows[r].kind == TrackKind.AUTO) autoCount++
                        if (autoCount > 0) {
                            val share = deficit / autoCount
                            var rem = deficit % autoCount
                            for (r in row until row + rSpan) {
                                if (rows[r].kind == TrackKind.AUTO) {
                                    rowSizes[r] += share + if (rem > 0) { rem--; 1 } else 0
                                }
                            }
                        }
                    }
                }
            }
        }

        // Pass 4: Resolve STAR rows
        var totalRowStars = 0f
        var nonStarH = 0
        var lastStarRow = -1
        for (r in 0 until rCount) {
            if (rows[r].kind == TrackKind.STAR) {
                totalRowStars += rows[r].value
                lastStarRow = r
            } else {
                nonStarH += rowSizes[r]
            }
        }
        if (totalRowStars > 0f) {
            if (hMode != MeasureSpec.UNSPECIFIED) {
                val starSpace = (availH - nonStarH - totalRowGaps).coerceAtLeast(0)
                var distributed = 0
                for (r in 0 until rCount) {
                    if (rows[r].kind == TrackKind.STAR) {
                        val sz = if (r == lastStarRow) {
                            (starSpace - distributed).coerceAtLeast(0)
                        } else {
                            ((starSpace * (rows[r].value / totalRowStars))).roundToInt().coerceAtLeast(0)
                        }
                        rowSizes[r] = sz
                        distributed += sz
                    }
                }
            } else {
                var maxUnit = 0f
                for (i in 0 until childCount) {
                    val child = getChildAt(i)
                    if (child.visibility == View.GONE) continue
                    val lp = childParams(child)
                    val (row, rSpan) = clampRange(lp.row, lp.rowSpan, rCount)
                    val (col, cSpan) = clampRange(lp.col, lp.colSpan, cCount)
                    var spanStars = 0f
                    var spanFixed = 0
                    for (r in row until row + rSpan) {
                        if (rows[r].kind == TrackKind.STAR) spanStars += rows[r].value else spanFixed += rowSizes[r]
                    }
                    if (spanStars > 0f) {
                        val rawCellW = spanSizeWithGap(colSizes, col, cSpan, colGap)
                        val cellW = (rawCellW - lp.leftMargin - lp.rightMargin).coerceAtLeast(0)
                        val resolvedW = resolvePercentDim(lp.width, lp.widthPercent, rawCellW, basisDefinite = true)
                        val cwSpec = makeChildSpec(
                            cellW,
                            MeasureSpec.EXACTLY,
                            resolvedW,
                            lp.minWidthPx,
                            stretch = lp.horizontalAlignment == NsLegacyLayoutParams.ALIGN_STRETCH,
                        )
                        val chSpec = if (lp.height >= 0) {
                            MeasureSpec.makeMeasureSpec(max(lp.height, lp.minHeightPx), MeasureSpec.EXACTLY)
                        } else {
                            unconstrained
                        }
                        child.measure(cwSpec, chSpec)
                        val needed = (max(child.measuredHeight, lp.minHeightPx) + lp.topMargin + lp.bottomMargin - spanFixed).coerceAtLeast(0)
                        maxUnit = max(maxUnit, needed / spanStars)
                    }
                }
                for (r in 0 until rCount) {
                    if (rows[r].kind == TrackKind.STAR) {
                        rowSizes[r] = ceil(maxUnit * rows[r].value).toInt()
                    }
                }
            }
        }

        // Pass 5: Final child measurement within resolved cell bounds
        for (i in 0 until childCount) {
            val child = getChildAt(i)
            if (child.visibility == View.GONE) continue
            val lp = childParams(child)
            val row = lp.row.coerceIn(0, maxRow)
            val rSpan = lp.rowSpan.coerceIn(1, (rCount - row).coerceAtLeast(1))
            val col = lp.col.coerceIn(0, maxCol)
            val cSpan = lp.colSpan.coerceIn(1, (cCount - col).coerceAtLeast(1))
            val rawCellW = spanSizeWithGap(colSizes, col, cSpan, colGap)
            val rawCellH = spanSizeWithGap(rowSizes, row, rSpan, rowGap)
            val cellW = (rawCellW - lp.leftMargin - lp.rightMargin).coerceAtLeast(0)
            val cellH = (rawCellH - lp.topMargin - lp.bottomMargin).coerceAtLeast(0)
            val resolvedW = resolvePercentDim(lp.width, lp.widthPercent, rawCellW, basisDefinite = true)
            val resolvedH = resolvePercentDim(lp.height, lp.heightPercent, rawCellH, basisDefinite = true)
            val cwSpec = makeChildSpec(
                cellW,
                MeasureSpec.EXACTLY,
                resolvedW,
                lp.minWidthPx,
                stretch = lp.horizontalAlignment == NsLegacyLayoutParams.ALIGN_STRETCH,
            )
            val chSpec = makeChildSpec(
                cellH,
                MeasureSpec.EXACTLY,
                resolvedH,
                lp.minHeightPx,
                stretch = lp.verticalAlignment == NsLegacyLayoutParams.ALIGN_STRETCH,
            )
            child.measure(cwSpec, chSpec)
        }

        val totalW = spanSum(colSizes, 0, cCount) + totalColGaps + padH
        val totalH = spanSum(rowSizes, 0, rCount) + totalRowGaps + padV
        setMeasuredDimension(
            resolveMeasuredDimension(totalW, widthMeasureSpec, suggestedMinimumWidth),
            resolveMeasuredDimension(totalH, heightMeasureSpec, suggestedMinimumHeight),
        )
    }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        val cCount = colSizes.size
        val rCount = rowSizes.size
        if (cCount == 0 || rCount == 0) return

        val colGap = columnGapPx
        val rowGap = rowGapPx

        if (colOffsets.size != cCount) colOffsets = IntArray(cCount)
        var cx = paddingLeft
        for (c in 0 until cCount) {
            colOffsets[c] = cx
            cx += colSizes[c] + colGap
        }

        if (rowOffsets.size != rCount) rowOffsets = IntArray(rCount)
        var ry = paddingTop
        for (row in 0 until rCount) {
            rowOffsets[row] = ry
            ry += rowSizes[row] + rowGap
        }

        val maxCol = cCount - 1
        val maxRow = rCount - 1
        for (i in 0 until childCount) {
            val child = getChildAt(i)
            if (child.visibility == View.GONE) continue
            val lp = childParams(child)
            val row = lp.row.coerceIn(0, maxRow)
            val rSpan = lp.rowSpan.coerceIn(1, rCount - row)
            val col = lp.col.coerceIn(0, maxCol)
            val cSpan = lp.colSpan.coerceIn(1, cCount - col)
            val cellW = spanSizeWithGap(colSizes, col, cSpan, colGap)
            val cellH = spanSizeWithGap(rowSizes, row, rSpan, rowGap)
            layoutChildInSlot(child, colOffsets[col], rowOffsets[row], cellW, cellH, lp)
        }
    }
}

/**
 * Pure-Android edge-docking container matching `@nativescript/core`'s `DockLayout`.
 * Dock values: `0`=left (default), `1`=top, `2`=right, `3`=bottom.
 */
class NsDockLayout(context: Context) : NsLegacyLayoutGroup(context) {
    private var stretchLastChild: Boolean = true

    fun getStretchLastChild(): Boolean = stretchLastChild

    fun setStretchLastChild(stretch: Boolean) {
        if (stretchLastChild != stretch) {
            stretchLastChild = stretch
            requestLayout()
        }
    }

    /** Sets a child's dock edge (`0`=left, `1`=top, `2`=right, `3`=bottom). Safe before or after `addView`. */
    fun setChildDock(child: View, dock: Int) {
        val lp = ensureParams(child)
        val normalized = dock.coerceIn(NsLegacyLayoutParams.DOCK_LEFT, NsLegacyLayoutParams.DOCK_BOTTOM)
        if (lp.dock != normalized) {
            lp.dock = normalized
            requestLayoutIfAttached(child)
        }
    }

    private fun findLastVisibleIndex(): Int {
        for (i in childCount - 1 downTo 0) {
            if (getChildAt(i).visibility != View.GONE) return i
        }
        return -1
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val wMode = MeasureSpec.getMode(widthMeasureSpec)
        val hMode = MeasureSpec.getMode(heightMeasureSpec)
        val wSize = MeasureSpec.getSize(widthMeasureSpec)
        val hSize = MeasureSpec.getSize(heightMeasureSpec)

        val padH = paddingLeft + paddingRight
        val padV = paddingTop + paddingBottom
        var remW = (wSize - padH).coerceAtLeast(0)
        var remH = (hSize - padV).coerceAtLeast(0)

        var accumW = 0
        var accumH = 0
        var maxReqW = 0
        var maxReqH = 0

        val lastVisible = findLastVisibleIndex()

        for (i in 0 until childCount) {
            val child = getChildAt(i)
            if (child.visibility == View.GONE) continue
            val lp = childParams(child)
            val mH = lp.leftMargin + lp.rightMargin
            val mV = lp.topMargin + lp.bottomMargin

            val isLastStretched = i == lastVisible && stretchLastChild
            val resolvedW = resolvePercentDim(lp.width, lp.widthPercent, remW, wMode != MeasureSpec.UNSPECIFIED)
            val resolvedH = resolvePercentDim(lp.height, lp.heightPercent, remH, hMode != MeasureSpec.UNSPECIFIED)
            val cwSpec: Int
            val chSpec: Int
            if (isLastStretched) {
                cwSpec = makeChildSpec(
                    remW - mH,
                    wMode,
                    resolvedW,
                    lp.minWidthPx,
                    stretch = lp.horizontalAlignment == NsLegacyLayoutParams.ALIGN_STRETCH,
                )
                chSpec = makeChildSpec(
                    remH - mV,
                    hMode,
                    resolvedH,
                    lp.minHeightPx,
                    stretch = lp.verticalAlignment == NsLegacyLayoutParams.ALIGN_STRETCH,
                )
            } else if (lp.dock == NsLegacyLayoutParams.DOCK_LEFT || lp.dock == NsLegacyLayoutParams.DOCK_RIGHT) {
                cwSpec = makeChildSpec(remW - mH, if (wMode == MeasureSpec.UNSPECIFIED) MeasureSpec.UNSPECIFIED else MeasureSpec.AT_MOST, resolvedW, lp.minWidthPx, stretch = false)
                chSpec = makeChildSpec(
                    remH - mV,
                    hMode,
                    resolvedH,
                    lp.minHeightPx,
                    stretch = lp.verticalAlignment == NsLegacyLayoutParams.ALIGN_STRETCH,
                )
            } else {
                cwSpec = makeChildSpec(
                    remW - mH,
                    wMode,
                    resolvedW,
                    lp.minWidthPx,
                    stretch = lp.horizontalAlignment == NsLegacyLayoutParams.ALIGN_STRETCH,
                )
                chSpec = makeChildSpec(remH - mV, if (hMode == MeasureSpec.UNSPECIFIED) MeasureSpec.UNSPECIFIED else MeasureSpec.AT_MOST, resolvedH, lp.minHeightPx, stretch = false)
            }

            child.measure(cwSpec, chSpec)
            val cw = max(child.measuredWidth, lp.minWidthPx) + mH
            val ch = max(child.measuredHeight, lp.minHeightPx) + mV

            if (isLastStretched) {
                maxReqW = max(maxReqW, accumW + cw)
                maxReqH = max(maxReqH, accumH + ch)
            } else if (lp.dock == NsLegacyLayoutParams.DOCK_LEFT || lp.dock == NsLegacyLayoutParams.DOCK_RIGHT) {
                accumW += cw
                maxReqW = max(maxReqW, accumW)
                maxReqH = max(maxReqH, accumH + ch)
                remW = (remW - cw).coerceAtLeast(0)
            } else {
                accumH += ch
                maxReqW = max(maxReqW, accumW + cw)
                maxReqH = max(maxReqH, accumH)
                remH = (remH - ch).coerceAtLeast(0)
            }
        }

        setMeasuredDimension(
            resolveMeasuredDimension(maxReqW + padH, widthMeasureSpec, suggestedMinimumWidth),
            resolveMeasuredDimension(maxReqH + padV, heightMeasureSpec, suggestedMinimumHeight),
        )
    }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        var left = paddingLeft
        var top = paddingTop
        var right = (r - l - paddingRight).coerceAtLeast(left)
        var bottom = (b - t - paddingBottom).coerceAtLeast(top)

        val lastVisible = findLastVisibleIndex()

        for (i in 0 until childCount) {
            val child = getChildAt(i)
            if (child.visibility == View.GONE) continue
            val lp = childParams(child)
            val remW = (right - left).coerceAtLeast(0)
            val remH = (bottom - top).coerceAtLeast(0)

            if (i == lastVisible && stretchLastChild) {
                layoutChildInSlot(child, left, top, remW, remH, lp)
                break
            }

            val resolvedChildW = if (lp.widthPercent >= 0f) max((remW * lp.widthPercent).roundToInt(), lp.minWidthPx) else max(child.measuredWidth, lp.minWidthPx)
            val resolvedChildH = if (lp.heightPercent >= 0f) max((remH * lp.heightPercent).roundToInt(), lp.minHeightPx) else max(child.measuredHeight, lp.minHeightPx)
            val childTotalW = resolvedChildW + lp.leftMargin + lp.rightMargin
            val childTotalH = resolvedChildH + lp.topMargin + lp.bottomMargin

            when (lp.dock) {
                NsLegacyLayoutParams.DOCK_LEFT -> {
                    val slotW = min(childTotalW, remW)
                    layoutChildInSlot(child, left, top, slotW, remH, lp, hAlign = NsLegacyLayoutParams.ALIGN_START, vAlign = lp.verticalAlignment, percentBasisW = remW, percentBasisH = remH)
                    left += slotW
                }
                NsLegacyLayoutParams.DOCK_RIGHT -> {
                    val slotW = min(childTotalW, remW)
                    layoutChildInSlot(child, right - slotW, top, slotW, remH, lp, hAlign = NsLegacyLayoutParams.ALIGN_END, vAlign = lp.verticalAlignment, percentBasisW = remW, percentBasisH = remH)
                    right -= slotW
                }
                NsLegacyLayoutParams.DOCK_TOP -> {
                    val slotH = min(childTotalH, remH)
                    layoutChildInSlot(child, left, top, remW, slotH, lp, hAlign = lp.horizontalAlignment, vAlign = NsLegacyLayoutParams.ALIGN_START, percentBasisW = remW, percentBasisH = remH)
                    top += slotH
                }
                else -> { // DOCK_BOTTOM
                    val slotH = min(childTotalH, remH)
                    layoutChildInSlot(child, left, bottom - slotH, remW, slotH, lp, hAlign = lp.horizontalAlignment, vAlign = NsLegacyLayoutParams.ALIGN_END, percentBasisW = remW, percentBasisH = remH)
                    bottom -= slotH
                }
            }
        }
    }
}

/**
 * Pure-Android wrapping flow container matching `@nativescript/core`'s `WrapLayout`.
 * Orientation: `0` = vertical, `1` = horizontal (default).
 */
class NsWrapLayout(context: Context) : NsLegacyLayoutGroup(context) {
    private var orientation: Int = NsLegacyLayoutParams.ORIENTATION_HORIZONTAL
    private var itemWidthPx: Int = 0
    private var itemHeightPx: Int = 0

    fun getOrientation(): Int = orientation

    fun setOrientation(orientation: Int) {
        val normalized = if (orientation == NsLegacyLayoutParams.ORIENTATION_VERTICAL) {
            NsLegacyLayoutParams.ORIENTATION_VERTICAL
        } else {
            NsLegacyLayoutParams.ORIENTATION_HORIZONTAL
        }
        if (this.orientation != normalized) {
            this.orientation = normalized
            requestLayout()
        }
    }

    fun getItemWidth(): Int = itemWidthPx

    fun setItemWidth(widthPx: Int) {
        val v = widthPx.coerceAtLeast(0)
        if (itemWidthPx != v) {
            itemWidthPx = v
            requestLayout()
        }
    }

    fun getItemHeight(): Int = itemHeightPx

    fun setItemHeight(heightPx: Int) {
        val v = heightPx.coerceAtLeast(0)
        if (itemHeightPx != v) {
            itemHeightPx = v
            requestLayout()
        }
    }

    private fun childSlotSize(child: View, lp: NsLegacyLayoutParams): Pair<Int, Int> {
        val w = if (itemWidthPx > 0) itemWidthPx else max(child.measuredWidth, lp.minWidthPx) + lp.leftMargin + lp.rightMargin
        val h = if (itemHeightPx > 0) itemHeightPx else max(child.measuredHeight, lp.minHeightPx) + lp.topMargin + lp.bottomMargin
        return w to h
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val wMode = MeasureSpec.getMode(widthMeasureSpec)
        val hMode = MeasureSpec.getMode(heightMeasureSpec)
        val wSize = MeasureSpec.getSize(widthMeasureSpec)
        val hSize = MeasureSpec.getSize(heightMeasureSpec)

        val padH = paddingLeft + paddingRight
        val padV = paddingTop + paddingBottom
        val availW = if (wMode == MeasureSpec.UNSPECIFIED) Int.MAX_VALUE else (wSize - padH).coerceAtLeast(0)
        val availH = if (hMode == MeasureSpec.UNSPECIFIED) Int.MAX_VALUE else (hSize - padV).coerceAtLeast(0)

        val isHorizontal = orientation == NsLegacyLayoutParams.ORIENTATION_HORIZONTAL
        var lineMain = 0
        var lineCross = 0
        var totalMain = 0
        var totalCross = 0

        for (i in 0 until childCount) {
            val child = getChildAt(i)
            if (child.visibility == View.GONE) continue
            val lp = childParams(child)
            val mH = lp.leftMargin + lp.rightMargin
            val mV = lp.topMargin + lp.bottomMargin

            val resolvedW = resolvePercentDim(lp.width, lp.widthPercent, availW, wMode != MeasureSpec.UNSPECIFIED)
            val resolvedH = resolvePercentDim(lp.height, lp.heightPercent, availH, hMode != MeasureSpec.UNSPECIFIED)
            val cwSpec = when {
                itemWidthPx > 0 -> MeasureSpec.makeMeasureSpec((itemWidthPx - mH).coerceAtLeast(0), MeasureSpec.EXACTLY)
                resolvedW >= 0 -> MeasureSpec.makeMeasureSpec(max(resolvedW, lp.minWidthPx), MeasureSpec.EXACTLY)
                wMode == MeasureSpec.UNSPECIFIED -> MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
                else -> MeasureSpec.makeMeasureSpec((availW - mH).coerceAtLeast(0), MeasureSpec.AT_MOST)
            }
            val chSpec = when {
                itemHeightPx > 0 -> MeasureSpec.makeMeasureSpec((itemHeightPx - mV).coerceAtLeast(0), MeasureSpec.EXACTLY)
                resolvedH >= 0 -> MeasureSpec.makeMeasureSpec(max(resolvedH, lp.minHeightPx), MeasureSpec.EXACTLY)
                hMode == MeasureSpec.UNSPECIFIED -> MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
                else -> MeasureSpec.makeMeasureSpec((availH - mV).coerceAtLeast(0), MeasureSpec.AT_MOST)
            }
            child.measure(cwSpec, chSpec)

            val (slotW, slotH) = childSlotSize(child, lp)
            if (isHorizontal) {
                if (lineMain > 0 && lineMain + slotW > availW) {
                    totalMain = max(totalMain, lineMain)
                    totalCross += lineCross
                    lineMain = slotW
                    lineCross = slotH
                } else {
                    lineMain += slotW
                    lineCross = max(lineCross, slotH)
                }
            } else {
                if (lineMain > 0 && lineMain + slotH > availH) {
                    totalMain = max(totalMain, lineMain)
                    totalCross += lineCross
                    lineMain = slotH
                    lineCross = slotW
                } else {
                    lineMain += slotH
                    lineCross = max(lineCross, slotW)
                }
            }
        }

        totalMain = max(totalMain, lineMain)
        totalCross += lineCross

        val desiredW = (if (isHorizontal) totalMain else totalCross) + padH
        val desiredH = (if (isHorizontal) totalCross else totalMain) + padV
        setMeasuredDimension(
            resolveMeasuredDimension(desiredW, widthMeasureSpec, suggestedMinimumWidth),
            resolveMeasuredDimension(desiredH, heightMeasureSpec, suggestedMinimumHeight),
        )
    }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        val innerW = (r - l - paddingLeft - paddingRight).coerceAtLeast(0)
        val innerH = (b - t - paddingTop - paddingBottom).coerceAtLeast(0)
        val isHorizontal = orientation == NsLegacyLayoutParams.ORIENTATION_HORIZONTAL

        var x = paddingLeft
        var y = paddingTop
        var lineCross = 0

        for (i in 0 until childCount) {
            val child = getChildAt(i)
            if (child.visibility == View.GONE) continue
            val lp = childParams(child)
            val slotW = when {
                itemWidthPx > 0 -> itemWidthPx
                lp.widthPercent >= 0f -> max((innerW * lp.widthPercent).roundToInt(), lp.minWidthPx) + lp.leftMargin + lp.rightMargin
                else -> max(child.measuredWidth, lp.minWidthPx) + lp.leftMargin + lp.rightMargin
            }
            val slotH = when {
                itemHeightPx > 0 -> itemHeightPx
                lp.heightPercent >= 0f -> max((innerH * lp.heightPercent).roundToInt(), lp.minHeightPx) + lp.topMargin + lp.bottomMargin
                else -> max(child.measuredHeight, lp.minHeightPx) + lp.topMargin + lp.bottomMargin
            }

            if (isHorizontal) {
                if (x > paddingLeft && (x - paddingLeft) + slotW > innerW) {
                    x = paddingLeft
                    y += lineCross
                    lineCross = 0
                }
                layoutChildInSlot(
                    child,
                    x,
                    y,
                    slotW,
                    slotH,
                    lp,
                    hAlign = if (itemWidthPx > 0) lp.horizontalAlignment else NsLegacyLayoutParams.ALIGN_START,
                    vAlign = if (itemHeightPx > 0) lp.verticalAlignment else NsLegacyLayoutParams.ALIGN_START,
                    percentBasisW = innerW,
                    percentBasisH = innerH,
                )
                x += slotW
                lineCross = max(lineCross, slotH)
            } else {
                if (y > paddingTop && (y - paddingTop) + slotH > innerH) {
                    y = paddingTop
                    x += lineCross
                    lineCross = 0
                }
                layoutChildInSlot(
                    child,
                    x,
                    y,
                    slotW,
                    slotH,
                    lp,
                    hAlign = if (itemWidthPx > 0) lp.horizontalAlignment else NsLegacyLayoutParams.ALIGN_START,
                    vAlign = if (itemHeightPx > 0) lp.verticalAlignment else NsLegacyLayoutParams.ALIGN_START,
                    percentBasisW = innerW,
                    percentBasisH = innerH,
                )
                y += slotH
                lineCross = max(lineCross, slotW)
            }
        }
    }
}

/**
 * Pure-Android absolute-coordinate container matching `@nativescript/core`'s `AbsoluteLayout`.
 */
class NsAbsoluteLayout(context: Context) : NsLegacyLayoutGroup(context) {

    /** Sets a child's `(left, top)` offset in pixels. Safe before or after `addView(child)`. */
    fun setChildPosition(child: View, leftPx: Int, topPx: Int) {
        val lp = ensureParams(child)
        if (lp.leftPx != leftPx || lp.topPx != topPx) {
            lp.leftPx = leftPx
            lp.topPx = topPx
            requestLayoutIfAttached(child)
        }
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val wMode = MeasureSpec.getMode(widthMeasureSpec)
        val hMode = MeasureSpec.getMode(heightMeasureSpec)
        val padH = paddingLeft + paddingRight
        val padV = paddingTop + paddingBottom
        val availW = (MeasureSpec.getSize(widthMeasureSpec) - padH).coerceAtLeast(0)
        val availH = (MeasureSpec.getSize(heightMeasureSpec) - padV).coerceAtLeast(0)
        val unconstrained = MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)

        var maxRight = 0
        var maxBottom = 0

        for (i in 0 until childCount) {
            val child = getChildAt(i)
            if (child.visibility == View.GONE) continue
            val lp = childParams(child)
            val resolvedW = resolvePercentDim(lp.width, lp.widthPercent, availW, wMode != MeasureSpec.UNSPECIFIED)
            val resolvedH = resolvePercentDim(lp.height, lp.heightPercent, availH, hMode != MeasureSpec.UNSPECIFIED)
            val cwSpec = if (resolvedW >= 0) {
                MeasureSpec.makeMeasureSpec(max(resolvedW, lp.minWidthPx), MeasureSpec.EXACTLY)
            } else {
                unconstrained
            }
            val chSpec = if (resolvedH >= 0) {
                MeasureSpec.makeMeasureSpec(max(resolvedH, lp.minHeightPx), MeasureSpec.EXACTLY)
            } else {
                unconstrained
            }
            child.measure(cwSpec, chSpec)
            val cw = max(child.measuredWidth, lp.minWidthPx)
            val ch = max(child.measuredHeight, lp.minHeightPx)
            maxRight = max(maxRight, lp.leftPx + lp.leftMargin + cw + lp.rightMargin)
            maxBottom = max(maxBottom, lp.topPx + lp.topMargin + ch + lp.bottomMargin)
        }

        setMeasuredDimension(
            resolveMeasuredDimension(maxRight + padH, widthMeasureSpec, suggestedMinimumWidth),
            resolveMeasuredDimension(maxBottom + padV, heightMeasureSpec, suggestedMinimumHeight),
        )
    }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        val innerW = (r - l - paddingLeft - paddingRight).coerceAtLeast(0)
        val innerH = (b - t - paddingTop - paddingBottom).coerceAtLeast(0)
        for (i in 0 until childCount) {
            val child = getChildAt(i)
            if (child.visibility == View.GONE) continue
            val lp = childParams(child)
            val resolvedW = resolvePercentDim(lp.width, lp.widthPercent, innerW, basisDefinite = true)
            val resolvedH = resolvePercentDim(lp.height, lp.heightPercent, innerH, basisDefinite = true)
            val cw = if (resolvedW >= 0) max(resolvedW, lp.minWidthPx) else max(child.measuredWidth, lp.minWidthPx)
            val ch = if (resolvedH >= 0) max(resolvedH, lp.minHeightPx) else max(child.measuredHeight, lp.minHeightPx)
            if (child.measuredWidth != cw || child.measuredHeight != ch) {
                child.measure(
                    MeasureSpec.makeMeasureSpec(cw, MeasureSpec.EXACTLY),
                    MeasureSpec.makeMeasureSpec(ch, MeasureSpec.EXACTLY),
                )
            }
            val left = paddingLeft + lp.leftPx + lp.leftMargin
            val top = paddingTop + lp.topPx + lp.topMargin
            child.layout(left, top, left + cw, top + ch)
        }
    }
}

/**
 * Pure-Android CSS Flexbox container matching `@nativescript/core`'s `FlexboxLayout`.
 * Supports `flexDirection`, `flexWrap`, `justifyContent`, `alignItems`, `alignContent`,
 * and per-child `flexGrow`, `flexShrink`, `alignSelf`, `order`, and `flexBasis`.
 */
class NsFlexboxLayout(context: Context) : NsLegacyLayoutGroup(context) {
    private var flexDirection: Int = NsLegacyLayoutParams.FLEX_DIRECTION_ROW
    private var flexWrap: Int = NsLegacyLayoutParams.FLEX_WRAP_NOWRAP
    private var justifyContent: Int = NsLegacyLayoutParams.JUSTIFY_FLEX_START
    private var alignItems: Int = NsLegacyLayoutParams.ALIGN_ITEMS_STRETCH
    private var alignContent: Int = NsLegacyLayoutParams.ALIGN_CONTENT_STRETCH
    private var rowGapPx: Int = 0
    private var columnGapPx: Int = 0

    fun getRowGap(): Int = rowGapPx
    fun setRowGap(px: Int) {
        val v = px.coerceAtLeast(0)
        if (rowGapPx != v) {
            rowGapPx = v
            cachedSolveValid = false
            requestLayout()
        }
    }

    fun getColumnGap(): Int = columnGapPx
    fun setColumnGap(px: Int) {
        val v = px.coerceAtLeast(0)
        if (columnGapPx != v) {
            columnGapPx = v
            cachedSolveValid = false
            requestLayout()
        }
    }

    fun setGap(rowGapPx: Int, columnGapPx: Int) {
        val r = rowGapPx.coerceAtLeast(0)
        val c = columnGapPx.coerceAtLeast(0)
        if (this.rowGapPx != r || this.columnGapPx != c) {
            this.rowGapPx = r
            this.columnGapPx = c
            cachedSolveValid = false
            requestLayout()
        }
    }

    fun getFlexDirection(): Int = flexDirection
    fun setFlexDirection(direction: Int) {
        if (flexDirection != direction) {
            flexDirection = direction
            cachedSolveValid = false
            requestLayout()
        }
    }

    fun getFlexWrap(): Int = flexWrap
    fun setFlexWrap(wrap: Int) {
        if (flexWrap != wrap) {
            flexWrap = wrap
            cachedSolveValid = false
            requestLayout()
        }
    }

    fun getJustifyContent(): Int = justifyContent
    fun setJustifyContent(justify: Int) {
        if (justifyContent != justify) {
            justifyContent = justify
            cachedSolveValid = false
            requestLayout()
        }
    }

    fun getAlignItems(): Int = alignItems
    fun setAlignItems(align: Int) {
        if (alignItems != align) {
            alignItems = align
            cachedSolveValid = false
            requestLayout()
        }
    }

    fun getAlignContent(): Int = alignContent
    fun setAlignContent(align: Int) {
        if (alignContent != align) {
            alignContent = align
            cachedSolveValid = false
            requestLayout()
        }
    }

    /**
     * Sets all 5 Flexbox container properties in a single call with at most ONE `requestLayout()`.
     */
    fun applyContainerProps(
        flexDirection: Int,
        flexWrap: Int,
        justifyContent: Int,
        alignItems: Int,
        alignContent: Int,
    ) {
        if (
            this.flexDirection != flexDirection ||
            this.flexWrap != flexWrap ||
            this.justifyContent != justifyContent ||
            this.alignItems != alignItems ||
            this.alignContent != alignContent
        ) {
            this.flexDirection = flexDirection
            this.flexWrap = flexWrap
            this.justifyContent = justifyContent
            this.alignItems = alignItems
            this.alignContent = alignContent
            cachedSolveValid = false
            requestLayout()
        }
    }

    override fun requestLayout() {
        cachedSolveValid = false
        super.requestLayout()
    }

    override fun onViewAdded(child: View?) {
        super.onViewAdded(child)
        cachedSolveValid = false
    }

    override fun onViewRemoved(child: View?) {
        super.onViewRemoved(child)
        cachedSolveValid = false
    }

    /**
     * Sets a child's flex grow, shrink, and alignSelf (`0`=auto, `1`=stretch, `2`=flex-start,
     * `3`=flex-end, `4`=center, `5`=baseline). Safe before or after `addView(child)`.
     */
    fun setChildFlex(child: View, grow: Float, shrink: Float, alignSelf: Int) {
        val lp = ensureParams(child)
        val g = if (grow.isFinite() && grow >= 0f) grow else 0f
        val s = if (shrink.isFinite() && shrink >= 0f) shrink else 1f
        if (lp.flexGrow != g || lp.flexShrink != s || lp.flexAlignSelf != alignSelf) {
            lp.flexGrow = g
            lp.flexShrink = s
            lp.flexAlignSelf = alignSelf
            cachedSolveValid = false
            requestLayoutIfAttached(child)
        }
    }

    /** Sets a child's CSS `order`. Safe before or after `addView(child)`. */
    fun setChildOrder(child: View, order: Int) {
        val lp = ensureParams(child)
        if (lp.flexOrder != order) {
            lp.flexOrder = order
            cachedSolveValid = false
            requestLayoutIfAttached(child)
        }
    }

    /** Sets a child's `flexBasis` in pixels (`< 0` = auto). Safe before or after `addView(child)`. */
    fun setChildFlexBasis(child: View, basisPx: Int) {
        val lp = ensureParams(child)
        if (lp.flexBasisPx != basisPx || lp.flexBasisPercent >= 0f) {
            lp.flexBasisPx = basisPx
            lp.flexBasisPercent = -1f
            cachedSolveValid = false
            requestLayoutIfAttached(child)
        }
    }

    /** Sets a child's fractional percentage `flexBasis` (`< 0f` = unset). Safe before or after `addView(child)`. */
    fun setChildFlexBasisPercent(child: View, basisPercent: Float) {
        val lp = ensureParams(child)
        val bp = if (basisPercent.isFinite() && basisPercent >= 0f) basisPercent else -1f
        if (lp.flexBasisPercent != bp) {
            lp.flexBasisPercent = bp
            if (bp >= 0f) lp.flexBasisPx = -1
            cachedSolveValid = false
            requestLayoutIfAttached(child)
        }
    }

    /** Sets a child's `flexWrapBefore` flag. Safe before or after `addView(child)`. */
    fun setChildFlexWrapBefore(child: View, wrapBefore: Boolean) {
        val lp = ensureParams(child)
        if (lp.flexWrapBefore != wrapBefore) {
            lp.flexWrapBefore = wrapBefore
            cachedSolveValid = false
            requestLayoutIfAttached(child)
        }
    }

    /**
     * Sets all Flexbox child item parameters in ONE `ensureParams()` and at most ONE
     * `requestLayoutIfAttached(child)` call.
     */
    fun applyChildFlexAll(
        child: View,
        grow: Float,
        shrink: Float,
        alignSelf: Int,
        order: Int,
        basisPx: Int,
        basisPercent: Float,
        wrapBefore: Boolean,
    ) {
        val lp = ensureParams(child)
        val g = if (grow.isFinite() && grow >= 0f) grow else 0f
        val s = if (shrink.isFinite() && shrink >= 0f) shrink else 1f
        val bp = if (basisPercent.isFinite() && basisPercent >= 0f) basisPercent else -1f
        val bPx = if (bp >= 0f) -1 else basisPx
        if (
            lp.flexGrow != g ||
            lp.flexShrink != s ||
            lp.flexAlignSelf != alignSelf ||
            lp.flexOrder != order ||
            lp.flexBasisPx != bPx ||
            lp.flexBasisPercent != bp ||
            lp.flexWrapBefore != wrapBefore
        ) {
            lp.flexGrow = g
            lp.flexShrink = s
            lp.flexAlignSelf = alignSelf
            lp.flexOrder = order
            lp.flexBasisPx = bPx
            lp.flexBasisPercent = bp
            lp.flexWrapBefore = wrapBefore
            cachedSolveValid = false
            requestLayoutIfAttached(child)
        }
    }

    private data class FlexItem(
        val view: View,
        val lp: NsLegacyLayoutParams,
        val sourceIndex: Int,
        var baseMain: Int,
        var mainSize: Int,
        var crossSize: Int,
        val mainMarginStart: Int,
        val mainMarginEnd: Int,
        val crossMarginStart: Int,
        val crossMarginEnd: Int,
        val minMain: Int,
        val minCross: Int,
        val maxMain: Int,
        val maxCross: Int,
        val crossAuto: Boolean,
    )

    private data class FlexLine(
        val items: MutableList<FlexItem>,
        var mainSum: Int = 0,
        var crossSize: Int = 0,
        var maxBaseline: Int = 0,
    )

    private var cachedLines: List<FlexLine> = emptyList()
    private var cachedSolveValid: Boolean = false
    private var cachedAvailMain: Int = -1
    private var cachedMainMode: Int = -1
    private var cachedAvailCross: Int = -1
    private var cachedCrossMode: Int = -1
    private var cachedContentMain: Int = -1
    private var cachedContentCross: Int = -1
    private var cachedHasMainRelative: Boolean = false
    private var cachedHasCrossRelative: Boolean = false

    private fun isRowDirection(): Boolean =
        flexDirection == NsLegacyLayoutParams.FLEX_DIRECTION_ROW ||
            flexDirection == NsLegacyLayoutParams.FLEX_DIRECTION_ROW_REVERSE

    private fun isMainReversed(): Boolean =
        flexDirection == NsLegacyLayoutParams.FLEX_DIRECTION_ROW_REVERSE ||
            flexDirection == NsLegacyLayoutParams.FLEX_DIRECTION_COLUMN_REVERSE

    private fun effectiveCrossAlign(lp: NsLegacyLayoutParams): Int = when (lp.flexAlignSelf) {
        NsLegacyLayoutParams.ALIGN_SELF_STRETCH -> NsLegacyLayoutParams.ALIGN_ITEMS_STRETCH
        NsLegacyLayoutParams.ALIGN_SELF_FLEX_START -> NsLegacyLayoutParams.ALIGN_ITEMS_FLEX_START
        NsLegacyLayoutParams.ALIGN_SELF_FLEX_END -> NsLegacyLayoutParams.ALIGN_ITEMS_FLEX_END
        NsLegacyLayoutParams.ALIGN_SELF_CENTER -> NsLegacyLayoutParams.ALIGN_ITEMS_CENTER
        NsLegacyLayoutParams.ALIGN_SELF_BASELINE -> NsLegacyLayoutParams.ALIGN_ITEMS_BASELINE
        else -> alignItems
    }

    private fun collectAndSolve(availW: Int, wMode: Int, availH: Int, hMode: Int): Pair<Int, Int> {
        val isRow = isRowDirection()
        val mainLimit = if (isRow) {
            if (wMode == MeasureSpec.UNSPECIFIED) Int.MAX_VALUE else availW
        } else {
            if (hMode == MeasureSpec.UNSPECIFIED) Int.MAX_VALUE else availH
        }
        val crossLimit = if (isRow) {
            if (hMode == MeasureSpec.UNSPECIFIED) Int.MAX_VALUE else availH
        } else {
            if (wMode == MeasureSpec.UNSPECIFIED) Int.MAX_VALUE else availW
        }
        val crossDefinite = if (isRow) hMode == MeasureSpec.EXACTLY else wMode == MeasureSpec.EXACTLY
        val mainDefinite = if (isRow) wMode != MeasureSpec.UNSPECIFIED else hMode != MeasureSpec.UNSPECIFIED
        val mainGapPx = if (isRow) columnGapPx else rowGapPx
        val crossGapPx = if (isRow) rowGapPx else columnGapPx

        val items = ArrayList<FlexItem>(childCount)
        var needsSort = false
        var firstOrder = Int.MIN_VALUE
        var hasMainRelative = false
        var hasCrossRelative = false
        val unconstrained = MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)

        for (i in 0 until childCount) {
            val child = getChildAt(i)
            if (child.visibility == View.GONE) continue
            val lp = childParams(child)
            if (lp.positionAbsolute) {
                measureAbsoluteChild(child, lp, availW, wMode, availH, hMode)
                continue
            }
            if (firstOrder == Int.MIN_VALUE) {
                firstOrder = lp.flexOrder
            } else if (lp.flexOrder != firstOrder) {
                needsSort = true
            }

            val mMainStart = if (isRow) lp.leftMargin else lp.topMargin
            val mMainEnd = if (isRow) lp.rightMargin else lp.bottomMargin
            val mCrossStart = if (isRow) lp.topMargin else lp.leftMargin
            val mCrossEnd = if (isRow) lp.bottomMargin else lp.rightMargin
            val minMain = if (isRow) lp.minWidthPx else lp.minHeightPx
            val minCross = if (isRow) lp.minHeightPx else lp.minWidthPx
            val maxMain = if (isRow) {
                resolveMaxDim(lp.maxWidthPx, lp.maxWidthPercent, availW, wMode != MeasureSpec.UNSPECIFIED)
            } else {
                resolveMaxDim(lp.maxHeightPx, lp.maxHeightPercent, availH, hMode != MeasureSpec.UNSPECIFIED)
            }
            val maxCross = if (isRow) {
                resolveMaxDim(lp.maxHeightPx, lp.maxHeightPercent, availH, hMode != MeasureSpec.UNSPECIFIED)
            } else {
                resolveMaxDim(lp.maxWidthPx, lp.maxWidthPercent, availW, wMode != MeasureSpec.UNSPECIFIED)
            }
            val mainDim = if (isRow) lp.width else lp.height
            val crossDim = if (isRow) lp.height else lp.width
            val mainPercent = if (isRow) lp.widthPercent else lp.heightPercent
            val crossPercent = if (isRow) lp.heightPercent else lp.widthPercent

            if (mainDim == LayoutParams.MATCH_PARENT || mainPercent >= 0f || lp.flexBasisPercent >= 0f || lp.flexGrow > 0f || lp.flexShrink > 0f) {
                hasMainRelative = true
            }
            if (crossDim == LayoutParams.MATCH_PARENT || crossPercent >= 0f) {
                hasCrossRelative = true
            }

            var basisMain = when {
                lp.flexBasisPercent >= 0f && mainLimit < Int.MAX_VALUE ->
                    max((mainLimit * lp.flexBasisPercent).roundToInt().coerceAtLeast(0), minMain)
                lp.flexBasisPx >= 0 -> max(lp.flexBasisPx, minMain)
                mainPercent >= 0f && mainLimit < Int.MAX_VALUE ->
                    max((mainLimit * mainPercent).roundToInt().coerceAtLeast(0), minMain)
                mainDim >= 0 -> max(mainDim, minMain)
                mainDim == LayoutParams.MATCH_PARENT && mainLimit < Int.MAX_VALUE ->
                    max((mainLimit - mMainStart - mMainEnd).coerceAtLeast(0), minMain)
                else -> -1
            }

            var crossExplicit = when {
                crossPercent >= 0f && crossLimit < Int.MAX_VALUE ->
                    max((crossLimit * crossPercent).roundToInt().coerceAtLeast(0), minCross)
                crossDim >= 0 -> max(crossDim, minCross)
                crossDim == LayoutParams.MATCH_PARENT && crossLimit < Int.MAX_VALUE ->
                    max((crossLimit - mCrossStart - mCrossEnd).coerceAtLeast(0), minCross)
                else -> -1
            }

            // Honor CSS aspect-ratio (width / height) when one axis is explicit and the other is auto
            val ar = lp.aspectRatio
            if (ar > 0f && ar.isFinite()) {
                if (isRow) {
                    if (basisMain >= 0 && crossExplicit < 0) {
                        crossExplicit = max((basisMain / ar).roundToInt(), minCross)
                    } else if (crossExplicit >= 0 && basisMain < 0) {
                        basisMain = max((crossExplicit * ar).roundToInt(), minMain)
                    }
                } else {
                    if (crossExplicit >= 0 && basisMain < 0) {
                        basisMain = max((crossExplicit / ar).roundToInt(), minMain)
                    } else if (basisMain >= 0 && crossExplicit < 0) {
                        crossExplicit = max((basisMain * ar).roundToInt(), minCross)
                    }
                }
            }

            if (basisMain >= 0 && maxMain >= 0) basisMain = min(basisMain, maxMain)
            if (crossExplicit >= 0 && maxCross >= 0) crossExplicit = min(crossExplicit, maxCross)

            val mainSpec = when {
                basisMain >= 0 -> MeasureSpec.makeMeasureSpec(basisMain, MeasureSpec.EXACTLY)
                mainLimit < Int.MAX_VALUE && flexWrap != NsLegacyLayoutParams.FLEX_WRAP_NOWRAP -> {
                    val lim = (mainLimit - mMainStart - mMainEnd).coerceAtLeast(0)
                    MeasureSpec.makeMeasureSpec(if (maxMain >= 0) min(lim, maxMain) else lim, MeasureSpec.AT_MOST)
                }
                maxMain >= 0 -> MeasureSpec.makeMeasureSpec(maxMain, MeasureSpec.AT_MOST)
                else -> unconstrained
            }
            val crossSpec = when {
                crossExplicit >= 0 -> MeasureSpec.makeMeasureSpec(crossExplicit, MeasureSpec.EXACTLY)
                crossLimit < Int.MAX_VALUE -> {
                    val lim = (crossLimit - mCrossStart - mCrossEnd).coerceAtLeast(0)
                    MeasureSpec.makeMeasureSpec(if (maxCross >= 0) min(lim, maxCross) else lim, MeasureSpec.AT_MOST)
                }
                maxCross >= 0 -> MeasureSpec.makeMeasureSpec(maxCross, MeasureSpec.AT_MOST)
                else -> unconstrained
            }

            if (isRow) child.measure(mainSpec, crossSpec) else child.measure(crossSpec, mainSpec)

            var measuredMain = if (basisMain >= 0) basisMain else max(if (isRow) child.measuredWidth else child.measuredHeight, minMain)
            var measuredCross = if (crossExplicit >= 0) crossExplicit else max(if (isRow) child.measuredHeight else child.measuredWidth, minCross)
            if (maxMain >= 0) measuredMain = min(measuredMain, maxMain)
            if (maxCross >= 0) measuredCross = min(measuredCross, maxCross)

            items.add(
                FlexItem(
                    view = child,
                    lp = lp,
                    sourceIndex = i,
                    baseMain = measuredMain,
                    mainSize = measuredMain,
                    crossSize = measuredCross,
                    mainMarginStart = mMainStart,
                    mainMarginEnd = mMainEnd,
                    crossMarginStart = mCrossStart,
                    crossMarginEnd = mCrossEnd,
                    minMain = minMain,
                    minCross = minCross,
                    maxMain = maxMain,
                    maxCross = maxCross,
                    crossAuto = crossExplicit < 0,
                ),
            )
        }

        if (needsSort) {
            items.sortWith(compareBy<FlexItem>({ it.lp.flexOrder }, { it.sourceIndex }))
        }

        // Break into flex lines
        val lines = ArrayList<FlexLine>()
        val wrapEnabled = flexWrap != NsLegacyLayoutParams.FLEX_WRAP_NOWRAP && mainLimit < Int.MAX_VALUE
        var currentLine = FlexLine(ArrayList())
        for (item in items) {
            val outerMain = item.baseMain + item.mainMarginStart + item.mainMarginEnd
            val gapBefore = if (currentLine.items.isNotEmpty()) mainGapPx else 0
            if (currentLine.items.isNotEmpty() &&
                (item.lp.flexWrapBefore || (wrapEnabled && currentLine.mainSum + gapBefore + outerMain > mainLimit))
            ) {
                lines.add(currentLine)
                currentLine = FlexLine(ArrayList())
            }
            if (currentLine.items.isNotEmpty()) {
                currentLine.mainSum += mainGapPx
            }
            currentLine.items.add(item)
            currentLine.mainSum += outerMain
        }
        if (currentLine.items.isNotEmpty()) {
            lines.add(currentLine)
        }

        // Resolve flex-grow / flex-shrink per line
        for (line in lines) {
            if (mainDefinite && mainLimit < Int.MAX_VALUE) {
                val freeSpace = mainLimit - line.mainSum
                if (freeSpace > 0) {
                    var totalGrow = 0f
                    for (it in line.items) totalGrow += it.lp.flexGrow
                    if (totalGrow > 0f) {
                        var usedExtra = 0
                        var lastGrowIdx = -1
                        for (idx in line.items.indices) if (line.items[idx].lp.flexGrow > 0f) lastGrowIdx = idx
                        for (idx in line.items.indices) {
                            val it = line.items[idx]
                            if (it.lp.flexGrow <= 0f) continue
                            val extra = if (idx == lastGrowIdx) {
                                (freeSpace - usedExtra).coerceAtLeast(0)
                            } else {
                                (freeSpace * (it.lp.flexGrow / totalGrow)).roundToInt().coerceAtLeast(0)
                            }
                            val grown = max(it.baseMain + extra, it.minMain)
                            it.mainSize = if (it.maxMain >= 0) min(grown, it.maxMain) else grown
                            usedExtra += extra
                        }
                    }
                } else if (freeSpace < 0) {
                    val overflow = -freeSpace
                    var totalWeightedShrink = 0f
                    for (it in line.items) totalWeightedShrink += it.lp.flexShrink * max(it.baseMain, 1)
                    if (totalWeightedShrink > 0f) {
                        var shrunkTotal = 0
                        var lastShrinkIdx = -1
                        for (idx in line.items.indices) if (line.items[idx].lp.flexShrink > 0f) lastShrinkIdx = idx
                        for (idx in line.items.indices) {
                            val it = line.items[idx]
                            if (it.lp.flexShrink <= 0f) continue
                            val weight = it.lp.flexShrink * max(it.baseMain, 1)
                            val delta = if (idx == lastShrinkIdx) {
                                (overflow - shrunkTotal).coerceAtLeast(0)
                            } else {
                                (overflow * (weight / totalWeightedShrink)).roundToInt().coerceAtLeast(0)
                            }
                            val next = max(it.baseMain - delta, it.minMain)
                            shrunkTotal += (it.baseMain - next).coerceAtLeast(0)
                            it.mainSize = next
                        }
                    }
                }
            }

            // Recompute line main sum and measure cross sizes after main resolution
            var lineMain = if (line.items.size > 1 && mainGapPx > 0) (line.items.size - 1) * mainGapPx else 0
            var lineCross = 0
            var maxBaseline = 0
            for (it in line.items) {
                lineMain += it.mainSize + it.mainMarginStart + it.mainMarginEnd
                if (it.mainSize != it.baseMain && it.crossAuto) {
                    val mSpec = MeasureSpec.makeMeasureSpec(it.mainSize, MeasureSpec.EXACTLY)
                    val cSpec = if (crossLimit < Int.MAX_VALUE) {
                        val lim = (crossLimit - it.crossMarginStart - it.crossMarginEnd).coerceAtLeast(0)
                        MeasureSpec.makeMeasureSpec(if (it.maxCross >= 0) min(lim, it.maxCross) else lim, MeasureSpec.AT_MOST)
                    } else if (it.maxCross >= 0) {
                        MeasureSpec.makeMeasureSpec(it.maxCross, MeasureSpec.AT_MOST)
                    } else {
                        unconstrained
                    }
                    if (isRow) it.view.measure(mSpec, cSpec) else it.view.measure(cSpec, mSpec)
                    var nextCross = max(if (isRow) it.view.measuredHeight else it.view.measuredWidth, it.minCross)
                    if (it.maxCross >= 0) nextCross = min(nextCross, it.maxCross)
                    it.crossSize = nextCross
                }
                lineCross = max(lineCross, it.crossSize + it.crossMarginStart + it.crossMarginEnd)
                if (isRow && effectiveCrossAlign(it.lp) == NsLegacyLayoutParams.ALIGN_ITEMS_BASELINE) {
                    val bl = it.view.baseline
                    if (bl >= 0) maxBaseline = max(maxBaseline, it.crossMarginStart + bl)
                }
            }
            line.mainSum = lineMain
            line.crossSize = lineCross
            line.maxBaseline = maxBaseline
        }

        // Single-line stretch to definite container cross size
        if (lines.size == 1 && crossDefinite && crossLimit < Int.MAX_VALUE) {
            lines[0].crossSize = crossLimit
        }

        // Apply cross-axis stretch and ensure every child is measured at its final size
        for (line in lines) {
            for (it in line.items) {
                if (it.crossAuto && effectiveCrossAlign(it.lp) == NsLegacyLayoutParams.ALIGN_ITEMS_STRETCH) {
                    val stretched = max((line.crossSize - it.crossMarginStart - it.crossMarginEnd).coerceAtLeast(0), it.minCross)
                    it.crossSize = if (it.maxCross >= 0) min(stretched, it.maxCross) else stretched
                }
                val finalW = if (isRow) it.mainSize else it.crossSize
                val finalH = if (isRow) it.crossSize else it.mainSize
                if (it.view.measuredWidth != finalW || it.view.measuredHeight != finalH) {
                    it.view.measure(
                        MeasureSpec.makeMeasureSpec(finalW, MeasureSpec.EXACTLY),
                        MeasureSpec.makeMeasureSpec(finalH, MeasureSpec.EXACTLY),
                    )
                }
            }
        }

        cachedLines = lines

        var maxLineMain = 0
        var sumLineCross = if (lines.size > 1 && crossGapPx > 0) (lines.size - 1) * crossGapPx else 0
        for (line in lines) {
            maxLineMain = max(maxLineMain, line.mainSum)
            sumLineCross += line.crossSize
        }

        cachedAvailMain = if (isRow) availW else availH
        cachedMainMode = if (isRow) wMode else hMode
        cachedAvailCross = if (isRow) availH else availW
        cachedCrossMode = if (isRow) hMode else wMode
        cachedContentMain = maxLineMain
        cachedContentCross = sumLineCross
        cachedHasMainRelative = hasMainRelative
        cachedHasCrossRelative = hasCrossRelative
        cachedSolveValid = true

        return if (isRow) (maxLineMain to sumLineCross) else (sumLineCross to maxLineMain)
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val wMode = MeasureSpec.getMode(widthMeasureSpec)
        val hMode = MeasureSpec.getMode(heightMeasureSpec)
        val wSize = MeasureSpec.getSize(widthMeasureSpec)
        val hSize = MeasureSpec.getSize(heightMeasureSpec)

        val padH = paddingLeft + paddingRight
        val padV = paddingTop + paddingBottom
        val availW = (wSize - padH).coerceAtLeast(0)
        val availH = (hSize - padV).coerceAtLeast(0)

        cachedSolveValid = false
        val (contentW, contentH) = collectAndSolve(availW, wMode, availH, hMode)
        setMeasuredDimension(
            resolveMeasuredDimension(contentW + padH, widthMeasureSpec, suggestedMinimumWidth),
            resolveMeasuredDimension(contentH + padV, heightMeasureSpec, suggestedMinimumHeight),
        )
    }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        val innerW = (r - l - paddingLeft - paddingRight).coerceAtLeast(0)
        val innerH = (b - t - paddingTop - paddingBottom).coerceAtLeast(0)
        if (childCount == 0) return

        val isRow = isRowDirection()
        val mainTotal = if (isRow) innerW else innerH
        val crossTotal = if (isRow) innerH else innerW

        // Reuse onMeasure's solved flex lines whenever the laid-out bounds match the
        // measured constraints; only re-solve if parent resized us or unresolved relative
        // items need the exact laid-out box.
        val mainMatches =
            (cachedMainMode != MeasureSpec.UNSPECIFIED && cachedAvailMain == mainTotal) ||
                (!cachedHasMainRelative && cachedContentMain == mainTotal)
        val crossMatches =
            (cachedCrossMode == MeasureSpec.EXACTLY && cachedAvailCross == crossTotal) ||
                (!cachedHasCrossRelative && cachedContentCross == crossTotal)
        if (!cachedSolveValid || !mainMatches || !crossMatches) {
            collectAndSolve(innerW, MeasureSpec.EXACTLY, innerH, MeasureSpec.EXACTLY)
        }
        val lines = cachedLines
        val mainGapPx = if (isRow) columnGapPx else rowGapPx
        val crossGapPx = if (isRow) rowGapPx else columnGapPx

        if (lines.isNotEmpty()) {
            val mainReversed = isMainReversed()
            val wrapReversed = flexWrap == NsLegacyLayoutParams.FLEX_WRAP_WRAP_REVERSE

            var sumCross = if (lines.size > 1 && crossGapPx > 0) (lines.size - 1) * crossGapPx else 0
            for (line in lines) sumCross += line.crossSize
            val freeCross = (crossTotal - sumCross).coerceAtLeast(0)

            // Distribute multi-line cross free space per alignContent (without mutating cachedLines)
            var crossCursor = 0f
            var alignCrossGap = 0f
            var stretchAddPerLine = 0
            var stretchRemainder = 0
            if (lines.size > 1 && freeCross > 0) {
                when (alignContent) {
                    NsLegacyLayoutParams.ALIGN_CONTENT_STRETCH -> {
                        stretchAddPerLine = freeCross / lines.size
                        stretchRemainder = freeCross % lines.size
                    }
                    NsLegacyLayoutParams.ALIGN_CONTENT_FLEX_END -> crossCursor = freeCross.toFloat()
                    NsLegacyLayoutParams.ALIGN_CONTENT_CENTER -> crossCursor = freeCross / 2f
                    NsLegacyLayoutParams.ALIGN_CONTENT_SPACE_BETWEEN -> {
                        alignCrossGap = freeCross.toFloat() / (lines.size - 1)
                    }
                    NsLegacyLayoutParams.ALIGN_CONTENT_SPACE_AROUND -> {
                        alignCrossGap = freeCross.toFloat() / lines.size
                        crossCursor = alignCrossGap / 2f
                    }
                }
            }
            val effectiveCrossGap = crossGapPx + alignCrossGap

            val orderedLines = if (wrapReversed) lines.asReversed() else lines
            for (lineIdx in orderedLines.indices) {
                val line = orderedLines[lineIdx]
                val lineCrossStart = crossCursor.roundToInt()
                val extraCross = stretchAddPerLine + if (lineIdx < stretchRemainder) 1 else 0
                val lineCross = line.crossSize + extraCross

                val count = line.items.size
                val freeMain = (mainTotal - line.mainSum).coerceAtLeast(0)
                var mainStartOffset = 0f
                var justifyGap = 0f
                when (justifyContent) {
                    NsLegacyLayoutParams.JUSTIFY_FLEX_END -> mainStartOffset = freeMain.toFloat()
                    NsLegacyLayoutParams.JUSTIFY_CENTER -> mainStartOffset = freeMain / 2f
                    NsLegacyLayoutParams.JUSTIFY_SPACE_BETWEEN -> {
                        if (count > 1) justifyGap = freeMain.toFloat() / (count - 1)
                    }
                    NsLegacyLayoutParams.JUSTIFY_SPACE_AROUND -> {
                        if (count > 0) {
                            justifyGap = freeMain.toFloat() / count
                            mainStartOffset = justifyGap / 2f
                        }
                    }
                    NsLegacyLayoutParams.JUSTIFY_SPACE_EVENLY -> {
                        if (count > 0) {
                            justifyGap = freeMain.toFloat() / (count + 1)
                            mainStartOffset = justifyGap
                        }
                    }
                }
                val effectiveMainGap = mainGapPx + justifyGap

                var mainCursor = if (mainReversed) mainTotal.toFloat() - mainStartOffset else mainStartOffset

                for (it in line.items) {
                    val itemCrossSize = if (it.crossAuto && effectiveCrossAlign(it.lp) == NsLegacyLayoutParams.ALIGN_ITEMS_STRETCH) {
                        val stretched = max((lineCross - it.crossMarginStart - it.crossMarginEnd).coerceAtLeast(0), it.minCross)
                        if (it.maxCross >= 0) min(stretched, it.maxCross) else stretched
                    } else {
                        it.crossSize
                    }

                    val finalW = if (isRow) it.mainSize else itemCrossSize
                    val finalH = if (isRow) itemCrossSize else it.mainSize
                    if (it.view.measuredWidth != finalW || it.view.measuredHeight != finalH) {
                        it.view.measure(
                            MeasureSpec.makeMeasureSpec(finalW, MeasureSpec.EXACTLY),
                            MeasureSpec.makeMeasureSpec(finalH, MeasureSpec.EXACTLY),
                        )
                    }

                    val availCross = (lineCross - it.crossMarginStart - it.crossMarginEnd).coerceAtLeast(0)
                    val crossPos = when (effectiveCrossAlign(it.lp)) {
                        NsLegacyLayoutParams.ALIGN_ITEMS_FLEX_END ->
                            lineCrossStart + lineCross - it.crossMarginEnd - itemCrossSize
                        NsLegacyLayoutParams.ALIGN_ITEMS_CENTER ->
                            lineCrossStart + it.crossMarginStart + (availCross - itemCrossSize) / 2
                        NsLegacyLayoutParams.ALIGN_ITEMS_BASELINE -> {
                            val bl = if (isRow) it.view.baseline else -1
                            if (bl >= 0 && line.maxBaseline > 0) {
                                lineCrossStart + (line.maxBaseline - bl)
                            } else {
                                lineCrossStart + it.crossMarginStart
                            }
                        }
                        else -> lineCrossStart + it.crossMarginStart
                    }

                    val mainPos: Int
                    if (mainReversed) {
                        mainCursor -= (it.mainMarginEnd + it.mainSize)
                        mainPos = mainCursor.roundToInt()
                        mainCursor -= (it.mainMarginStart + effectiveMainGap)
                    } else {
                        mainPos = (mainCursor + it.mainMarginStart).roundToInt()
                        mainCursor += (it.mainMarginStart + it.mainSize + it.mainMarginEnd + effectiveMainGap)
                    }

                    val left = paddingLeft + if (isRow) mainPos else crossPos
                    val top = paddingTop + if (isRow) crossPos else mainPos
                    it.view.layout(left, top, left + finalW, top + finalH)
                }

                crossCursor += lineCross + effectiveCrossGap
            }
        }

        // Lay out any CSS position:absolute children relative to the container's padding box
        for (i in 0 until childCount) {
            val child = getChildAt(i)
            if (child.visibility == View.GONE) continue
            val lp = childParams(child)
            if (!lp.positionAbsolute) continue
            layoutAbsoluteChild(child, lp, innerW, innerH)
        }
    }

    private fun measureAbsoluteChild(
        child: View,
        lp: NsLegacyLayoutParams,
        availW: Int,
        wMode: Int,
        availH: Int,
        hMode: Int,
    ) {
        val hasL = lp.insetLeftPx != Int.MIN_VALUE
        val hasR = lp.insetRightPx != Int.MIN_VALUE
        val hasT = lp.insetTopPx != Int.MIN_VALUE
        val hasB = lp.insetBottomPx != Int.MIN_VALUE
        val resolvedW = resolvePercentDim(lp.width, lp.widthPercent, availW, wMode != MeasureSpec.UNSPECIFIED)
        val resolvedH = resolvePercentDim(lp.height, lp.heightPercent, availH, hMode != MeasureSpec.UNSPECIFIED)
        val cwSpec = when {
            resolvedW >= 0 -> MeasureSpec.makeMeasureSpec(max(resolvedW, lp.minWidthPx), MeasureSpec.EXACTLY)
            hasL && hasR && wMode != MeasureSpec.UNSPECIFIED ->
                MeasureSpec.makeMeasureSpec((availW - lp.insetLeftPx - lp.insetRightPx - lp.leftMargin - lp.rightMargin).coerceAtLeast(0), MeasureSpec.EXACTLY)
            wMode != MeasureSpec.UNSPECIFIED -> MeasureSpec.makeMeasureSpec(availW, MeasureSpec.AT_MOST)
            else -> MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
        }
        val chSpec = when {
            resolvedH >= 0 -> MeasureSpec.makeMeasureSpec(max(resolvedH, lp.minHeightPx), MeasureSpec.EXACTLY)
            hasT && hasB && hMode != MeasureSpec.UNSPECIFIED ->
                MeasureSpec.makeMeasureSpec((availH - lp.insetTopPx - lp.insetBottomPx - lp.topMargin - lp.bottomMargin).coerceAtLeast(0), MeasureSpec.EXACTLY)
            hMode != MeasureSpec.UNSPECIFIED -> MeasureSpec.makeMeasureSpec(availH, MeasureSpec.AT_MOST)
            else -> MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
        }
        child.measure(cwSpec, chSpec)
    }

    private fun layoutAbsoluteChild(child: View, lp: NsLegacyLayoutParams, innerW: Int, innerH: Int) {
        val hasL = lp.insetLeftPx != Int.MIN_VALUE
        val hasR = lp.insetRightPx != Int.MIN_VALUE
        val hasT = lp.insetTopPx != Int.MIN_VALUE
        val hasB = lp.insetBottomPx != Int.MIN_VALUE
        val resolvedW = resolvePercentDim(lp.width, lp.widthPercent, innerW, basisDefinite = true)
        val resolvedH = resolvePercentDim(lp.height, lp.heightPercent, innerH, basisDefinite = true)
        val w = when {
            resolvedW >= 0 -> max(resolvedW, lp.minWidthPx)
            hasL && hasR -> max((innerW - lp.insetLeftPx - lp.insetRightPx - lp.leftMargin - lp.rightMargin).coerceAtLeast(0), lp.minWidthPx)
            else -> max(child.measuredWidth, lp.minWidthPx)
        }
        val h = when {
            resolvedH >= 0 -> max(resolvedH, lp.minHeightPx)
            hasT && hasB -> max((innerH - lp.insetTopPx - lp.insetBottomPx - lp.topMargin - lp.bottomMargin).coerceAtLeast(0), lp.minHeightPx)
            else -> max(child.measuredHeight, lp.minHeightPx)
        }
        if (child.measuredWidth != w || child.measuredHeight != h) {
            child.measure(
                MeasureSpec.makeMeasureSpec(w, MeasureSpec.EXACTLY),
                MeasureSpec.makeMeasureSpec(h, MeasureSpec.EXACTLY),
            )
        }
        val left = when {
            hasL -> paddingLeft + lp.insetLeftPx + lp.leftMargin
            hasR -> paddingLeft + innerW - lp.insetRightPx - lp.rightMargin - w
            else -> paddingLeft + lp.leftPx + lp.leftMargin
        }
        val top = when {
            hasT -> paddingTop + lp.insetTopPx + lp.topMargin
            hasB -> paddingTop + innerH - lp.insetBottomPx - lp.bottomMargin - h
            else -> paddingTop + lp.topPx + lp.topMargin
        }
        child.layout(left, top, left + w, top + h)
    }
}

/**
 * Pure-Kotlin callback interface driving `NsListViewAdapter` from JS/TS without
 * dynamic DEX subclass generation or JNI `long` overload ambiguity.
 */
interface NsListViewAdapterDelegate {
    fun getCount(): Int
    fun getItemId(position: Int): Long
    fun getViewTypeCount(): Int
    fun getItemViewType(position: Int): Int
    fun getView(position: Int, convertView: View?, parent: ViewGroup): View
}

/**
 * Standard Android `BaseAdapter` delegating row virtualization & view recycling
 * to `ListView` in `@ns-experiment/compat`.
 */
class NsListViewAdapter(
    private val delegate: NsListViewAdapterDelegate,
) : android.widget.BaseAdapter() {
    /**
     * When `false` (default), `getItemId(position)` returns `position.toLong()` directly in Kotlin,
     * eliminating 1 JNI crossing + `long` boxing per ListView row. Set to `true` only if JS overrides
     * custom stable item IDs.
     */
    var hasCustomItemId: Boolean = false

    override fun getCount(): Int = delegate.getCount().coerceAtLeast(0)
    override fun getItem(position: Int): Any = position
    override fun getItemId(position: Int): Long =
        if (hasCustomItemId) delegate.getItemId(position) else position.toLong()
    override fun hasStableIds(): Boolean = true
    override fun getViewTypeCount(): Int = delegate.getViewTypeCount().coerceAtLeast(1)
    override fun getItemViewType(position: Int): Int {
        val maxTypes = getViewTypeCount()
        val raw = delegate.getItemViewType(position)
        return if (raw in 0 until maxTypes) raw else 0
    }
    override fun getView(position: Int, convertView: View?, parent: ViewGroup): View =
        delegate.getView(position, convertView, parent)
}

/**
 * Pure-Kotlin vertical `ScrollView` extending standard `android.widget.ScrollView`
 * that honors explicit child `layoutParams.height >= 0` during `measureChild` /
 * `measureChildWithMargins` (standard Android `ScrollView` forces `UNSPECIFIED`,
 * causing `Button`/`TextView` children to ignore explicit heights).
 */
class NsVerticalScrollView(context: Context) : android.widget.ScrollView(context) {
    override fun measureChild(child: View, parentWidthMeasureSpec: Int, parentHeightMeasureSpec: Int) {
        val lp = child.layoutParams
        val childWSpec = getChildMeasureSpec(parentWidthMeasureSpec, paddingLeft + paddingRight, lp.width)
        val childHSpec = if (lp.height >= 0) {
            MeasureSpec.makeMeasureSpec(lp.height, MeasureSpec.EXACTLY)
        } else {
            MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
        }
        child.measure(childWSpec, childHSpec)
    }

    override fun measureChildWithMargins(
        child: View,
        parentWidthMeasureSpec: Int,
        widthUsed: Int,
        parentHeightMeasureSpec: Int,
        heightUsed: Int,
    ) {
        val lp = child.layoutParams as MarginLayoutParams
        val childWSpec = getChildMeasureSpec(
            parentWidthMeasureSpec,
            paddingLeft + paddingRight + lp.leftMargin + lp.rightMargin + widthUsed,
            lp.width,
        )
        val childHSpec = if (lp.height >= 0) {
            MeasureSpec.makeMeasureSpec(lp.height, MeasureSpec.EXACTLY)
        } else {
            MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
        }
        child.measure(childWSpec, childHSpec)
    }
}

/**
 * Pure-Kotlin horizontal `ScrollView` extending standard `android.widget.HorizontalScrollView`
 * that honors explicit child `layoutParams.width >= 0` during `measureChild` /
 * `measureChildWithMargins`.
 */
class NsHorizontalScrollView(context: Context) : android.widget.HorizontalScrollView(context) {
    override fun measureChild(child: View, parentWidthMeasureSpec: Int, parentHeightMeasureSpec: Int) {
        val lp = child.layoutParams
        val childWSpec = if (lp.width >= 0) {
            MeasureSpec.makeMeasureSpec(lp.width, MeasureSpec.EXACTLY)
        } else {
            MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
        }
        val childHSpec = getChildMeasureSpec(parentHeightMeasureSpec, paddingTop + paddingBottom, lp.height)
        child.measure(childWSpec, childHSpec)
    }

    override fun measureChildWithMargins(
        child: View,
        parentWidthMeasureSpec: Int,
        widthUsed: Int,
        parentHeightMeasureSpec: Int,
        heightUsed: Int,
    ) {
        val lp = child.layoutParams as MarginLayoutParams
        val childWSpec = if (lp.width >= 0) {
            MeasureSpec.makeMeasureSpec(lp.width, MeasureSpec.EXACTLY)
        } else {
            MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
        }
        val childHSpec = getChildMeasureSpec(
            parentHeightMeasureSpec,
            paddingTop + paddingBottom + lp.topMargin + lp.bottomMargin + heightUsed,
            lp.height,
        )
        child.measure(childWSpec, childHSpec)
    }
}

/**
 * `TabView` content container that populates its active tab child during `onMeasure`
 * (matching `androidx.viewpager.widget.ViewPager.populate()` semantics so `getChildCount() > 0`
 * reflects an actually measured/laid-out tab view tree).
 */
class NsTabViewPager(context: Context) : NsContentView(context) {
    private var pendingContent: View? = null
    private var hasPendingContent: Boolean = false

    fun setTabContent(child: View?) {
        if (child == null) {
            pendingContent = null
            hasPendingContent = false
            removeAllViews()
            return
        }
        if (childCount == 1 && getChildAt(0) === child && !hasPendingContent) {
            return
        }
        pendingContent = child
        hasPendingContent = true
        requestLayout()
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        if (hasPendingContent) {
            hasPendingContent = false
            val next = pendingContent
            pendingContent = null
            setContent(next)
        }
        super.onMeasure(widthMeasureSpec, heightMeasureSpec)
    }
}
