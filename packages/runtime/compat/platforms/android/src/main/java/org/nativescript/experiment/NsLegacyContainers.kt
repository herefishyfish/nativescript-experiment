package org.nativescript.experiment

import android.content.Context
import android.view.View
import android.view.ViewGroup
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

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
