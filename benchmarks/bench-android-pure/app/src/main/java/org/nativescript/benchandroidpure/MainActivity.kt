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
import android.view.Choreographer
import android.view.Gravity
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.util.Locale
import kotlin.math.roundToInt

/**
 * Pure native Android baseline (Kotlin views, no JS, no MasonKit) implementing benchmarks/SPEC.md.
 */
class MainActivity : Activity() {
    companion object {
        private const val TAG = "NS_BENCH_V2"
        private val ACCENT = intArrayOf(
            Color.parseColor("#6C5CE7"), Color.parseColor("#0984E3"), Color.parseColor("#00B894"),
            Color.parseColor("#E84393"), Color.parseColor("#FDCB6E"), Color.parseColor("#FF6600"),
            Color.parseColor("#38BDF8"),
        )
        private val BG_CANVAS = Color.parseColor("#0F172A")
        private val BG_SURFACE = Color.parseColor("#1E293B")
        private val TEXT_LIGHT = Color.parseColor("#F8FAFC")
        private val TEXT_CYAN = Color.parseColor("#38BDF8")
        private const val ITERS = 5
    }

    private class Row(val row: LinearLayout, val badgeBg: GradientDrawable, val value: TextView)

    private val handler = Handler(Looper.getMainLooper())
    private lateinit var stage: LinearLayout
    private var density = 1f
    private var rows: List<Row> = emptyList()
    private var errors = 0
    private var started = false

    private fun dp(v: Float) = (v * density).roundToInt()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        density = resources.displayMetrics.density
        stage = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(BG_CANVAS)
            val p = dp(12f)
            setPadding(p, p, p, p)
        }
        val scroll = ScrollView(this).apply {
            setBackgroundColor(BG_CANVAS)
            addView(stage, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        }
        setContentView(scroll)
    }

    override fun onResume() {
        super.onResume()
        if (started) return
        started = true
        afterNextFrame {
            reportFullyDrawn()
            handler.postDelayed({ run() }, 150)
        }
    }

    /** Runs [block] after the next frame's doFrame (measure, layout, draw recording) completes. */
    private fun afterNextFrame(block: () -> Unit) {
        Choreographer.getInstance().postFrameCallback { handler.post(block) }
    }

    /**
     * Times [work] per SPEC.md: syncMs is the synchronous work, frameMs adds the UI-thread time of
     * the next frame (frame callback -> message posted after doFrame), excluding vsync idle.
     */
    private fun measure(work: () -> Unit, done: (syncMs: Double, frameMs: Double) -> Unit) {
        val t0 = System.nanoTime()
        work()
        val syncNs = System.nanoTime() - t0
        Choreographer.getInstance().postFrameCallback {
            val tA = System.nanoTime()
            handler.post {
                val traversalNs = System.nanoTime() - tA
                done(syncNs / 1e6, (syncNs + traversalNs) / 1e6)
            }
        }
    }

    private fun buildRows(count: Int): List<Row> = List(count) { i ->
        val rowBg = GradientDrawable().apply { setColor(BG_SURFACE); cornerRadius = 10f * density }
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(10f), dp(8f), dp(10f), dp(8f))
            background = rowBg
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(56f)).apply { bottomMargin = dp(8f) }
        }
        val badgeBg = GradientDrawable().apply { setColor(ACCENT[i % ACCENT.size]); cornerRadius = 8f * density }
        val badge = FrameLayout(this).apply {
            background = badgeBg
            layoutParams = LinearLayout.LayoutParams(dp(40f), dp(40f))
        }
        badge.addView(TextView(this).apply {
            text = "R$i"
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setTypeface(null, Typeface.BOLD)
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
        }, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        val title = TextView(this).apply {
            text = "Benchmark Row #$i — NativeScript"
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            setTypeface(null, Typeface.BOLD)
            setTextColor(TEXT_LIGHT)
            maxLines = 1
            layoutParams = LinearLayout.LayoutParams(0, dp(22f), 1f).apply { leftMargin = dp(10f) }
        }
        val value = TextView(this).apply {
            text = "${i * 3} ops"
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setTextColor(TEXT_CYAN)
            gravity = Gravity.END
            maxLines = 1
            layoutParams = LinearLayout.LayoutParams(dp(72f), dp(20f))
        }
        row.addView(badge)
        row.addView(title)
        row.addView(value)
        stage.addView(row)
        Row(row, badgeBg, value)
    }

    private fun verify(expectedLast: String, count: Int): Boolean =
        stage.childCount == count && rows.size == count && rows.last().value.text.toString() == expectedLast

    private fun sample(wl: String, iter: Int, syncMs: Double, frameMs: Double, ok: Boolean) {
        if (!ok) errors++
        if (iter >= 0) {
            Log.i(TAG, String.format(Locale.US, "SAMPLE {\"wl\":\"%s\",\"iter\":%d,\"syncMs\":%.4f,\"frameMs\":%.4f,\"ok\":%b}", wl, iter, syncMs, frameMs, ok))
        }
    }

    private fun mount(wl: String, iter: Int, count: Int, next: () -> Unit) {
        stage.removeAllViews()
        afterNextFrame {
            measure({ rows = buildRows(count) }) { s, f ->
                sample(wl, iter, s, f, verify("${(count - 1) * 3} ops", count))
                next()
            }
        }
    }

    private fun batch(iter: Int, next: () -> Unit) {
        measure({
            for (i in 0 until 100) {
                rows[i].value.text = "B$iter-$i"
                rows[i].badgeBg.setColor(ACCENT[(i + iter + 1) % ACCENT.size])
            }
        }) { s, f ->
            sample("batch100", iter, s, f, verify("B$iter-99", 100))
            next()
        }
    }

    private fun single(iter: Int, next: () -> Unit) {
        measure({ rows[99].value.text = "S$iter-99" }) { s, f ->
            sample("single1", iter, s, f, verify("S$iter-99", 100))
            next()
        }
    }

    private fun logGeometry() {
        val first = rows.first().row
        val last = rows.last().row
        Log.i(TAG, String.format(
            Locale.US, "GEOM {\"rowW\":%d,\"rowH\":%d,\"lastRowTop\":%d,\"stageH\":%d}",
            (first.width / density).roundToInt(), (first.height / density).roundToInt(),
            (last.top / density).roundToInt(), (stage.height / density).roundToInt(),
        ))
    }

    private fun run() {
        try {
            Log.i(TAG, String.format(Locale.US, "META {\"engine\":\"android-kotlin\",\"density\":%.3f,\"widthDp\":%d}", density, (stage.width / density).roundToInt()))
            val steps = ArrayList<(() -> Unit) -> Unit>()
            // Warmup (iter = -1 is not logged)
            steps.add { n -> mount("mount500", -1, 100, n) }
            steps.add { n -> batch(-1, n) }
            for (iter in 0 until ITERS) {
                steps.add { n -> mount("mount100", iter, 20, n) }
                steps.add { n -> mount("mount500", iter, 100, n) }
                if (iter == 0) steps.add { n -> logGeometry(); n() }
                steps.add { n -> batch(iter, n) }
                steps.add { n -> single(iter, n) }
            }
            var idx = 0
            lateinit var step: () -> Unit
            step = {
                if (idx < steps.size) {
                    val s = steps[idx++]
                    handler.post { s(step) }
                } else {
                    Log.i(TAG, "DONE {\"errors\":$errors}")
                }
            }
            step()
        } catch (e: Throwable) {
            Log.i(TAG, "ERROR ${e.stackTraceToString().replace('\n', ' ')}")
        }
    }
}
