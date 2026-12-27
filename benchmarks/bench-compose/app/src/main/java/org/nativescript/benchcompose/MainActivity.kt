package org.nativescript.benchcompose

import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.Choreographer
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.MutableIntState
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.nio.charset.StandardCharsets
import java.util.Locale
import kotlin.math.roundToInt

/**
 * Pure Jetpack Compose baseline implementing benchmarks/SPEC.md (both `fixed` and `auto-text` variants).
 */
class MainActivity : ComponentActivity() {
    companion object {
        private const val TAG = "NS_BENCH_V2"
        private const val ITERS = 5

        private val ACCENT = arrayOf(
            Color(0xFF6C5CE7),
            Color(0xFF0984E3),
            Color(0xFF00B894),
            Color(0xFFE84393),
            Color(0xFFFDCB6E),
            Color(0xFFFF6600),
            Color(0xFF38BDF8),
        )
        private val BG_CANVAS = Color(0xFF0F172A)
        private val BG_SURFACE = Color(0xFF1E293B)
        private val TEXT_LIGHT = Color(0xFFF8FAFC)
        private val TEXT_CYAN = Color(0xFF38BDF8)

        private val BADGE_STYLE = TextStyle(
            color = Color.White,
            fontSize = 12.sp,
            fontWeight = FontWeight.Bold,
            textAlign = TextAlign.Center,
        )
        private val TITLE_STYLE = TextStyle(
            color = TEXT_LIGHT,
            fontSize = 14.sp,
            fontWeight = FontWeight.Bold,
        )
        private val VALUE_STYLE = TextStyle(
            color = TEXT_CYAN,
            fontSize = 12.sp,
            textAlign = TextAlign.End,
        )

        private val ROW_SHAPE = RoundedCornerShape(10.dp)
        private val BADGE_SHAPE = RoundedCornerShape(8.dp)

        fun autoTitle(index: Int): String = when (index % 3) {
            0 -> "Row #$index — Auto text"
            1 -> "Benchmark Row #$index — Measuring multi-line intrinsic text layout in NativeScript"
            else -> "Benchmark Row #$index — Auto-sized paragraph wrapping across multiple lines to exercise native text measurement, line breaking, and vertical relayout propagation"
        }

        fun computeAutoFixtureHash(count: Int = 100): String {
            var hash = 0x811c9dc5u
            val sb = StringBuilder(count * 80)
            for (i in 0 until count) {
                if (i > 0) sb.append('\n')
                sb.append(autoTitle(i))
            }
            val bytes = sb.toString().toByteArray(StandardCharsets.UTF_8)
            for (b in bytes) {
                hash = hash xor (b.toUInt() and 0xffu)
                hash *= 0x01000193u
            }
            return String.format(Locale.US, "%08x", hash.toInt())
        }
    }

    private class RowState(
        val id: Int,
        initialTitle: String,
        initialValue: String,
        initialAccent: Int,
    ) {
        val title: MutableState<String> = mutableStateOf(initialTitle)
        val value: MutableState<String> = mutableStateOf(initialValue)
        val accentIndex: MutableIntState = mutableIntStateOf(initialAccent)
    }

    private val handler = Handler(Looper.getMainLooper())
    private val rows = mutableStateListOf<RowState>()
    private var density = 1f
    private var autoText = false
    private var errors = 0
    private var started = false

    @Volatile private var stageWidthPx = 0
    @Volatile private var stageHeightPx = 0
    @Volatile private var firstRowWidthPx = 0
    @Volatile private var firstRowHeightPx = 0
    @Volatile private var row1HeightPx = 0
    @Volatile private var row2HeightPx = 0
    @Volatile private var lastRowTopPx = 0
    @Volatile private var lastRenderedValue = ""

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        density = resources.displayMetrics.density
        autoText = intent?.getStringExtra("variant") == "auto-text"

        setContent {
            BenchStage(
                rows = rows,
                autoText = autoText,
                onStageBounds = { w, h ->
                    stageWidthPx = w
                    stageHeightPx = h
                },
                onRowBounds = { index, w, h, top, totalCount, renderedVal ->
                    if (index == 0) {
                        firstRowWidthPx = w
                        firstRowHeightPx = h
                    } else if (index == 1) {
                        row1HeightPx = h
                    } else if (index == 2) {
                        row2HeightPx = h
                    }
                    if (index == totalCount - 1) {
                        lastRowTopPx = top
                        lastRenderedValue = renderedVal
                    }
                },
            )
        }
    }

    override fun onResume() {
        super.onResume()
        if (started) return
        started = true
        afterNextFrame {
            reportFullyDrawn()
            handler.postDelayed({ runBench() }, 150)
        }
    }

    private fun afterNextFrame(block: () -> Unit) {
        Choreographer.getInstance().postFrameCallback { handler.post(block) }
    }

    private fun measure(work: () -> Unit, done: (syncMs: Double, frameMs: Double) -> Unit) {
        val t0 = System.nanoTime()
        work()
        Snapshot.sendApplyNotifications()
        val syncNs = System.nanoTime() - t0
        Choreographer.getInstance().postFrameCallback {
            val tA = System.nanoTime()
            handler.post {
                val traversalNs = System.nanoTime() - tA
                done(syncNs / 1e6, (syncNs + traversalNs) / 1e6)
            }
        }
    }

    private fun buildRows(count: Int) {
        val built = ArrayList<RowState>(count)
        for (i in 0 until count) {
            val title = if (autoText) autoTitle(i) else "Benchmark Row #$i — NativeScript"
            built.add(RowState(i, title, "${i * 3} ops", i % ACCENT.size))
        }
        rows.clear()
        rows.addAll(built)
    }

    private fun verify(expectedLast: String, count: Int): Boolean =
        rows.size == count &&
            rows.lastOrNull()?.value?.value == expectedLast &&
            lastRenderedValue == expectedLast &&
            stageHeightPx > 0

    private fun sample(wl: String, iter: Int, syncMs: Double, frameMs: Double, ok: Boolean) {
        if (!ok) errors++
        if (iter >= 0) {
            Log.i(
                TAG,
                String.format(
                    Locale.US,
                    "SAMPLE {\"wl\":\"%s\",\"iter\":%d,\"syncMs\":%.4f,\"frameMs\":%.4f,\"ok\":%b}",
                    wl,
                    iter,
                    syncMs,
                    frameMs,
                    ok,
                ),
            )
        }
    }

    private fun mount(wl: String, iter: Int, count: Int, next: () -> Unit) {
        rows.clear()
        Snapshot.sendApplyNotifications()
        afterNextFrame {
            measure({ buildRows(count) }) { s, f ->
                sample(wl, iter, s, f, verify("${(count - 1) * 3} ops", count))
                next()
            }
        }
    }

    private fun batch(iter: Int, next: () -> Unit) {
        val wl = if (autoText) "auto_batch100" else "batch100"
        measure({
            for (i in 0 until 100) {
                val r = rows[i]
                if (autoText) {
                    r.value.value = "B$iter-$i (+${(i % 5) * 123})"
                    r.title.value = autoTitle(i + iter + 1)
                } else {
                    r.value.value = "B$iter-$i"
                }
                r.accentIndex.intValue = (i + iter + 1) % ACCENT.size
            }
        }) { s, f ->
            val expected = if (autoText) "B$iter-99 (+${(99 % 5) * 123})" else "B$iter-99"
            sample(wl, iter, s, f, verify(expected, 100))
            next()
        }
    }

    private fun single(iter: Int, next: () -> Unit) {
        val wl = if (autoText) "auto_single1" else "single1"
        measure({
            val r = rows[99]
            if (autoText) {
                r.value.value = "S$iter-99 (+999)"
                r.title.value = autoTitle(99 + iter + 2)
            } else {
                r.value.value = "S$iter-99"
            }
        }) { s, f ->
            val expected = if (autoText) "S$iter-99 (+999)" else "S$iter-99"
            sample(wl, iter, s, f, verify(expected, 100))
            next()
        }
    }

    private fun logGeometry() {
        val rowW = (firstRowWidthPx / density).roundToInt()
        val rowH = (firstRowHeightPx / density).roundToInt()
        val lastTop = (lastRowTopPx / density).roundToInt()
        val stageH = (stageHeightPx / density).roundToInt()
        if (autoText) {
            val h0 = (firstRowHeightPx / density).roundToInt()
            val h1 = (row1HeightPx / density).roundToInt()
            val h2 = (row2HeightPx / density).roundToInt()
            val hash = computeAutoFixtureHash(100)
            Log.i(
                TAG,
                String.format(
                    Locale.US,
                    "GEOM {\"rowW\":%d,\"rowH\":%d,\"lastRowTop\":%d,\"stageH\":%d,\"autoRowH0\":%d,\"autoRowH1\":%d,\"autoRowH2\":%d,\"fixtureHash\":\"%s\"}",
                    rowW,
                    rowH,
                    lastTop,
                    stageH,
                    h0,
                    h1,
                    h2,
                    hash,
                ),
            )
        } else {
            Log.i(
                TAG,
                String.format(
                    Locale.US,
                    "GEOM {\"rowW\":%d,\"rowH\":%d,\"lastRowTop\":%d,\"stageH\":%d}",
                    rowW,
                    rowH,
                    lastTop,
                    stageH,
                ),
            )
        }
    }

    private fun runBench() {
        try {
            val variant = if (autoText) "auto-text" else "fixed"
            val m100 = if (autoText) "auto_mount100" else "mount100"
            val m500 = if (autoText) "auto_mount500" else "mount500"
            Log.i(
                TAG,
                String.format(
                    Locale.US,
                    "META {\"engine\":\"jetpack-compose\",\"variant\":\"%s\",\"density\":%.3f,\"widthDp\":%d}",
                    variant,
                    density,
                    (stageWidthPx / density).roundToInt(),
                ),
            )
            val steps = ArrayList<(() -> Unit) -> Unit>()
            steps.add { n -> mount(m500, -1, 100, n) }
            steps.add { n -> batch(-1, n) }
            for (iter in 0 until ITERS) {
                steps.add { n -> mount(m100, iter, 20, n) }
                steps.add { n -> mount(m500, iter, 100, n) }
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

    @Composable
    private fun BenchStage(
        rows: List<RowState>,
        autoText: Boolean,
        onStageBounds: (widthPx: Int, heightPx: Int) -> Unit,
        onRowBounds: (index: Int, widthPx: Int, heightPx: Int, topPx: Int, totalCount: Int, renderedVal: String) -> Unit,
    ) {
        val scrollState = rememberScrollState()
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(BG_CANVAS)
                .verticalScroll(scrollState),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(BG_CANVAS)
                    .onGloballyPositioned { coords ->
                        onStageBounds(coords.size.width, coords.size.height)
                    }
                    .padding(12.dp),
            ) {
                val total = rows.size
                for (i in 0 until total) {
                    val item = rows[i]
                    BenchRow(
                        index = i,
                        total = total,
                        item = item,
                        autoText = autoText,
                        onRowBounds = onRowBounds,
                    )
                }
            }
        }
    }

    @Composable
    private fun BenchRow(
        index: Int,
        total: Int,
        item: RowState,
        autoText: Boolean,
        onRowBounds: (index: Int, widthPx: Int, heightPx: Int, topPx: Int, totalCount: Int, renderedVal: String) -> Unit,
    ) {
        val valueText = item.value.value
        val titleText = item.title.value
        val badgeColor = ACCENT[item.accentIndex.intValue]
        val sizeModifier = if (autoText) {
            Modifier.fillMaxWidth().defaultMinSize(minHeight = 56.dp)
        } else {
            Modifier.fillMaxWidth().height(56.dp)
        }
        val rowModifier = sizeModifier
            .onGloballyPositioned { coords ->
                if (index <= 2 || index == total - 1) {
                    onRowBounds(
                        index,
                        coords.size.width,
                        coords.size.height,
                        (coords.positionInParent().y + 12f * density).roundToInt(),
                        total,
                        valueText,
                    )
                }
            }
            .clip(ROW_SHAPE)
            .background(BG_SURFACE)
            .padding(horizontal = 10.dp, vertical = 8.dp)

        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = rowModifier,
        ) {
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .size(40.dp)
                    .clip(BADGE_SHAPE)
                    .background(badgeColor),
            ) {
                BasicText(
                    text = "R${item.id}",
                    style = BADGE_STYLE,
                    maxLines = 1,
                )
            }

            Spacer(modifier = Modifier.width(10.dp))

            if (autoText) {
                BasicText(
                    text = titleText,
                    style = TITLE_STYLE,
                    modifier = Modifier.weight(1f),
                )
                Spacer(modifier = Modifier.width(8.dp))
                BasicText(
                    text = valueText,
                    style = VALUE_STYLE,
                    maxLines = 1,
                    modifier = Modifier.widthIn(min = 56.dp),
                )
            } else {
                BasicText(
                    text = titleText,
                    style = TITLE_STYLE,
                    maxLines = 1,
                    overflow = TextOverflow.Clip,
                    modifier = Modifier
                        .weight(1f)
                        .height(22.dp),
                )
                BasicText(
                    text = valueText,
                    style = VALUE_STYLE,
                    maxLines = 1,
                    modifier = Modifier
                        .width(72.dp)
                        .height(20.dp),
                )
            }
        }
        Spacer(modifier = Modifier.height(8.dp))
    }
}
