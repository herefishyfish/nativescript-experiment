package org.nativescript.experiment

import android.content.Context
import android.view.View
import android.view.ViewGroup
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
