package org.nativescript.experiment

import android.content.Context
import android.view.View
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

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
