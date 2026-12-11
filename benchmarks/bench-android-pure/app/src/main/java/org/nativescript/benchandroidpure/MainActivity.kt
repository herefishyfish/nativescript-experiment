package org.nativescript.benchandroidpure

import android.app.Activity
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.util.Locale
import kotlin.math.roundToInt

/**
 * Pure native Android (Kotlin + LinearLayout + TextView, zero JS / zero V8 / zero MasonKit)
 * baseline matching benchmarks/bench-core and benchmarks/bench-experiment 1:1.
 */
class MainActivity : Activity() {
    companion object {
        private const val BENCH_TAG = "NS_BENCH_RESULT"
        private val ACCENT_COLORS = intArrayOf(
            Color.parseColor("#6C5CE7"),
            Color.parseColor("#0984E3"),
            Color.parseColor("#00B894"),
            Color.parseColor("#E84393"),
            Color.parseColor("#FDCB6E"),
            Color.parseColor("#FF6600"),
            Color.parseColor("#38BDF8"),
        )
        private val BG_CANVAS = Color.parseColor("#0F172A")
        private val BG_SURFACE = Color.parseColor("#1E293B")
        private val TEXT_LIGHT = Color.parseColor("#F8FAFC")
        private val TEXT_WHITE = Color.WHITE
        private val TEXT_CYAN = Color.parseColor("#38BDF8")
    }

    private data class RowRefs(
        val row: LinearLayout,
        val badge: FrameLayout,
        val badgeBg: GradientDrawable,
        val badgeText: TextView,
        val title: TextView,
        val value: TextView,
    )

    private lateinit var statusLabel: TextView
    private lateinit var scrollHost: ScrollView
    private lateinit var stage: LinearLayout
    private var benchStarted = false

    private fun dp(value: Float, density: Float): Int = (value * density).roundToInt()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val density = resources.displayMetrics.density

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(BG_CANVAS)
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
        }

        val header = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(BG_SURFACE)
            val pad = dp(14f, density)
            setPadding(pad, pad, pad, pad)
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
            )
        }

        val headerTitle = TextView(this).apply {
            text = "Pure Native Android Benchmark (Kotlin)"
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
            setTextColor(TEXT_LIGHT)
            setTypeface(null, Typeface.BOLD)
        }

        statusLabel = TextView(this).apply {
            text = "Running benchmark..."
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setTextColor(TEXT_CYAN)
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
            ).apply {
                topMargin = dp(4f, density)
            }
        }

        header.addView(headerTitle)
        header.addView(statusLabel)

        scrollHost = ScrollView(this).apply {
            setBackgroundColor(BG_CANVAS)
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f,
            )
        }

        stage = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(BG_CANVAS)
            val pad = dp(12f, density)
            setPadding(pad, pad, pad, pad)
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
            )
        }

        scrollHost.addView(stage)
        root.addView(header)
        root.addView(scrollHost)
        setContentView(root)
    }

    override fun onResume() {
        super.onResume()
        if (benchStarted) return
        benchStarted = true
        Handler(Looper.getMainLooper()).postDelayed({ runBenchmark() }, 150L)
    }

    private fun measureAndLayout(widthPx: Int) {
        val wSpec = View.MeasureSpec.makeMeasureSpec(widthPx, View.MeasureSpec.EXACTLY)
        val hSpec = View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
        stage.measure(wSpec, hSpec)
        stage.layout(0, 0, stage.measuredWidth, stage.measuredHeight)
    }

    private fun populateRows(rowCount: Int, density: Float): Array<RowRefs> {
        val rowHeightPx = dp(56f, density)
        val padVPx = dp(8f, density)
        val padHPx = dp(10f, density)
        val marginBPx = dp(8f, density)
        val badgeSizePx = dp(40f, density)
        val titleMarginLPx = dp(10f, density)
        val valueWidthPx = dp(72f, density)
        val radius10Px = 10f * density
        val radius8Px = 8f * density

        return Array(rowCount) { i ->
            val rowBg = GradientDrawable().apply {
                setColor(BG_SURFACE)
                cornerRadius = radius10Px
            }
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(padHPx, padVPx, padHPx, padVPx)
                background = rowBg
                layoutParams = LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    rowHeightPx,
                ).apply {
                    bottomMargin = marginBPx
                }
            }

            val badgeBg = GradientDrawable().apply {
                setColor(ACCENT_COLORS[i % ACCENT_COLORS.size])
                cornerRadius = radius8Px
            }
            val badge = FrameLayout(this).apply {
                background = badgeBg
                layoutParams = LinearLayout.LayoutParams(badgeSizePx, badgeSizePx)
            }

            val badgeText = TextView(this).apply {
                text = "R$i"
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
                setTypeface(null, Typeface.BOLD)
                setTextColor(TEXT_WHITE)
                gravity = Gravity.CENTER
                layoutParams = FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT,
                )
            }
            badge.addView(badgeText)

            val title = TextView(this).apply {
                text = "Benchmark Row #$i — NativeScript"
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
                setTypeface(null, Typeface.BOLD)
                setTextColor(TEXT_LIGHT)
                gravity = Gravity.CENTER_VERTICAL
                layoutParams = LinearLayout.LayoutParams(
                    0,
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                    1f,
                ).apply {
                    leftMargin = titleMarginLPx
                }
            }

            val value = TextView(this).apply {
                text = "${i * 3} ops"
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
                setTextColor(TEXT_CYAN)
                gravity = Gravity.END or Gravity.CENTER_VERTICAL
                layoutParams = LinearLayout.LayoutParams(
                    valueWidthPx,
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                )
            }

            row.addView(badge)
            row.addView(title)
            row.addView(value)
            stage.addView(row)

            RowRefs(row, badge, badgeBg, badgeText, title, value)
        }
    }

    private fun verifyRows(refs: Array<RowRefs>, expectedLastValue: String): Boolean {
        val childCount = stage.childCount
        val first = refs.first().row
        val last = refs.last().row
        val actualText = refs.last().value.text?.toString()
        return childCount == refs.size &&
            first.measuredWidth > 0 &&
            first.measuredHeight > 0 &&
            last.measuredWidth > 0 &&
            last.measuredHeight > 0 &&
            stage.measuredHeight > first.measuredHeight &&
            actualText == expectedLastValue
    }

    private fun median(values: List<Double>): Double {
        val s = values.sorted()
        val m = s.size / 2
        return if (s.size % 2 == 1) s[m] else (s[m - 1] + s[m]) / 2.0
    }

    private fun fmtList(values: List<Double>): String =
        values.joinToString(",", "[", "]") { String.format(Locale.US, "%.3f", it) }

    private fun runBenchmark() {
        try {
            val dm = resources.displayMetrics
            val density = dm.density.coerceAtLeast(1f)
            val widthPx = if (scrollHost.width > 0) scrollHost.width else dm.widthPixels
            val widthDp = (widthPx / density).roundToInt()

            // Warmup (untimed)
            stage.removeAllViews()
            val warmRefs = populateRows(20, density)
            measureAndLayout(widthPx)
            var errors = if (verifyRows(warmRefs, "57 ops")) 0 else 1

            val iters = 5
            val mount100Ms = ArrayList<Double>(iters)
            val mount500Ms = ArrayList<Double>(iters)
            val batchUpdate100Ms = ArrayList<Double>(iters)
            val singleUpdate1Ms = ArrayList<Double>(iters)

            for (iter in 0 until iters) {
                // 1. Mount 100 nodes (20 rows x 5 views)
                stage.removeAllViews()
                val t100Start = System.nanoTime()
                val refs100 = populateRows(20, density)
                measureAndLayout(widthPx)
                val t100 = (System.nanoTime() - t100Start) / 1_000_000.0
                if (!verifyRows(refs100, "57 ops")) errors++
                mount100Ms.add(t100)

                // 2. Mount 500 nodes (100 rows x 5 views)
                stage.removeAllViews()
                val t500Start = System.nanoTime()
                val refs500 = populateRows(100, density)
                measureAndLayout(widthPx)
                val t500 = (System.nanoTime() - t500Start) / 1_000_000.0
                if (!verifyRows(refs500, "297 ops")) errors++
                mount500Ms.add(t500)

                // 3. Batch update 100 leaf values + 100 badge colors on live 500-node tree
                val tBatchStart = System.nanoTime()
                for (i in 0 until 100) {
                    refs500[i].value.text = "B$iter-$i"
                    refs500[i].badgeBg.setColor(ACCENT_COLORS[(i + iter + 1) % ACCENT_COLORS.size])
                }
                measureAndLayout(widthPx)
                val tBatch = (System.nanoTime() - tBatchStart) / 1_000_000.0
                if (!verifyRows(refs500, "B$iter-99")) errors++
                batchUpdate100Ms.add(tBatch)

                // 4. Single-node update on live 500-node tree
                val tSingleStart = System.nanoTime()
                refs500[99].value.text = "S$iter-99"
                measureAndLayout(widthPx)
                val tSingle = (System.nanoTime() - tSingleStart) / 1_000_000.0
                if (!verifyRows(refs500, "S$iter-99")) errors++
                singleUpdate1Ms.add(tSingle)
            }

            val m100 = median(mount100Ms)
            val m500 = median(mount500Ms)
            val mBatch = median(batchUpdate100Ms)
            val mSingle = median(singleUpdate1Ms)

            statusLabel.text = String.format(
                Locale.US,
                "100n: %.2fms | 500n: %.2fms | batch100: %.2fms | single1: %.2fms | err=%d",
                m100,
                m500,
                mBatch,
                mSingle,
                errors,
            )

            val json = String.format(
                Locale.US,
                "{\"engine\":\"android-pure-kotlin\",\"widthPx\":%d,\"widthDp\":%d,\"density\":%.3f,\"iterations\":%d,\"errors\":%d," +
                    "\"mount100Ms\":%s,\"mount500Ms\":%s,\"batchUpdate100Ms\":%s,\"singleUpdate1Ms\":%s," +
                    "\"median\":{\"mount100Ms\":%.3f,\"mount500Ms\":%.3f,\"batchUpdate100Ms\":%.3f,\"singleUpdate1Ms\":%.3f}}",
                widthPx,
                widthDp,
                density,
                iters,
                errors,
                fmtList(mount100Ms),
                fmtList(mount500Ms),
                fmtList(batchUpdate100Ms),
                fmtList(singleUpdate1Ms),
                m100,
                m500,
                mBatch,
                mSingle,
            )
            Log.i(BENCH_TAG, "JSON $json")
            Log.i(BENCH_TAG, "DONE engine=android-pure-kotlin errors=$errors")
        } catch (err: Throwable) {
            Log.i(BENCH_TAG, "ERROR ${err.stackTraceToString()}")
            statusLabel.text = "ERROR: ${err.message}"
        }
    }
}
