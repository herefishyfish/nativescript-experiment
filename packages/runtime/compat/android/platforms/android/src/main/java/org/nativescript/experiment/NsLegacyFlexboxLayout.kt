package org.nativescript.experiment

import android.content.Context
import android.view.View
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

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
