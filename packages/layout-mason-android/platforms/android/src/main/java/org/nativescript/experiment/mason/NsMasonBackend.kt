package org.nativescript.experiment.mason

import android.annotation.SuppressLint
import android.graphics.Paint
import android.graphics.Typeface
import android.text.Spanned
import android.text.StaticLayout
import android.util.Log
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.ViewOutlineProvider
import android.widget.ImageView
import android.widget.TextView
import org.nativescript.experiment.NodeTable
import org.nativescript.experiment.NsAndroidRuntime
import org.nativescript.experiment.NsBackendHost
import org.nativescript.experiment.NsBackendIds
import org.nativescript.experiment.NsBackendVerifyResult
import org.nativescript.experiment.NsBatchDrainBackend
import org.nativescript.experiment.NsDirectRectBackend
import org.nativescript.experiment.NsDynamicLayoutMeta
import org.nativescript.experiment.NsDynamicWidgetBackend
import org.nativescript.experiment.NsHostOpBackend
import org.nativescript.experiment.NsLayoutBackend
import org.nativescript.experiment.NsLayoutOpBackend
import org.nativescript.experiment.NsNodeSnapshot
import org.nativescript.experiment.NsRect
import org.nativescript.experiment.NsRootLayoutBackend
import org.nativescript.experiment.NsWidgetOpBackend
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.IdentityHashMap
import java.util.Locale
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Headless Rust + Taffy Mason Core v2 Android backend (`libns_mason_v2.so`).
 *
 * Completely eliminates `masonkit-release.aar`, `MasonView` wrappers, `NsHostedViewBox`,
 * `NsNativeControlBox`, and per-property Kotlin object churn:
 *  - Drives REAL native Android `View`/`ViewGroup`/`TextView`/`Button`/`EditText`/
 *    `ImageView`/`ScrollView`/`SwitchCompat`/`SeekBar` directly.
 *  - Supports true view flattening: layout-only `<View>` nodes allocate ZERO Android `ViewGroup`s;
 *    painted children attach directly to their nearest real ancestor via `(flatX, flatY)`.
 *  - Computes incremental layout in ONE JNI call per frame (`nativeComputeAndCollect`) writing
 *    ONLY dirty rects straight into a reused direct `ByteBuffer`.
 *  - Coexists seamlessly with `NsStandardBackend` and `BACKEND_DYNAMIC` widgets with ZERO wrapper views.
 */
class NsMasonBackend :
    NsLayoutBackend,
    NsHostOpBackend,
    NsWidgetOpBackend,
    NsLayoutOpBackend,
    NsDirectRectBackend,
    NsRootLayoutBackend,
    NsBatchDrainBackend,
    NsMasonMeasureCallback {

    companion object {
        private const val EXTERNAL_ID_BASE = 0x40000000
        private const val INITIAL_RECT_CAP = 256
        // Canonical Mason v2 / ns_kernel.h layout opcodes
        const val OP_LAYOUT_SET_STR = 0x24
        const val OP_APPLY_CSS_BLOCK = 0x25
        // Legacy widget string prop IDs (still accepted for backwards compatibility)
        private const val STR_PROP_CSS_BLOCK = 113
        private const val STR_PROP_GRID_TEMPLATE_AREAS = 114
        private const val STR_PROP_GRID_AREA = 115
        // Canonical DesktopViewProp.TAP_ENABLED (8) + StandardWidgetProp.TAP_ENABLED (12, compat SAB alias)
        const val VP_TAP_ENABLED = 8
        private const val WPROP_TAP_ENABLED = 12
        // Canonical TEXT_WIDGET_PROPS / DesktopTextProp / MasonTextProp IDs
        const val TEXT_PROP_FONT_ITALIC = 7
        const val TEXT_PROP_FONT_FAMILY = 9
    }

    internal class NodeRecord(
        val nodeId: Int,
        val widgetOpcode: Int,
        var view: View?,
        var isLayoutOnly: Boolean,
    ) {
        var parentId: Int = 0
        val children = ArrayList<Int>(4)
        var rectX: Float = 0f
        var rectY: Float = 0f
        var rectW: Float = 0f
        var rectH: Float = 0f
        var flatParentId: Int = 0
        var flatX: Float = 0f
        var flatY: Float = 0f
        var rectFlags: Int = 0
        var hasNativeLayout: Boolean = false
        var displayNone: Boolean = false
        var rustFlags: Int = 0
        var pendingMaterializeFlags: Int = 0
        var clipFlag: Boolean = false
        var tapEnabled: Boolean = false
        var lastMeasuredW: Int = -1
        var lastMeasuredH: Int = -1
        var contentDirty: Boolean = true
        var simpleBgQueued: Boolean = false
        var lastFontSizeSp: Float = 14f
        var hasExplicitLineHeight: Boolean = false
        var hasTextShadow: Boolean = false

        var lastText: String? = null
        var lastImageSrc: String? = null
        var customFontFamily: String? = null
        var customTypeface: Typeface? = null
        var fontWeight: Int = 400
        var fontItalic: Boolean = false
        var bgColorArgb: Int = 0
        var borderWidthPx: Int = 0
        var borderColorArgb: Int = 0
        var cornerRadiusPx: Float = 0f
        var baseOpacity: Float = 1f
        var visibility: Int = View.VISIBLE

        // Mason v2.1 Rust visual style state
        var hasRustVisual: Boolean = false
        var hasOuterBoxShadow: Boolean = false
        var hasZIndexChildren: Boolean = false
        var zIndex: Int = 0
        var hasClipOutline: Boolean = false
        var clipPathSpec: NsCssVisualData.ClipPathSpec? = null
        var transformSpec: NsCssVisualData.TransformSpec? = null
        var hasCssFilter: Boolean = false
        var hasFilterLayer: Boolean = false
        var pointerEventsNone: Boolean = false
        var textTransform: Int = NsMasonV2Native.TEXT_TRANSFORM_NONE
        var hasObjectFitStyle: Boolean = false
        var objectFit: Int = NsMasonV2Native.OBJECT_FIT_FILL
        var objectPosX: Float = 0.5f
        var objectPosY: Float = 0.5f
        var objectPosIsPctX: Boolean = true
        var objectPosIsPctY: Boolean = true

        var suppressEvents: Boolean = false
        var inputKeyboardType: Int = 0
        var inputSecure: Boolean = false
        var switchOnColor: Int = 0xFF00B894.toInt()
        var switchOffColor: Int = 0xFF475569.toInt()
        var sliderMin: Float = 0f
        var sliderMax: Float = 100f
        var sliderStep: Float = 1f
        var sliderValue: Float = 0f

        var formattedSpannable: Spanned? = null
        var hasSpanLinks: Boolean = false
        var cachedLinkLayout: StaticLayout? = null
        var cachedLinkLayoutWidth: Int = -1
    }

    private class ExternalChildRecord(
        val rustId: Int,
        val view: View,
        var parentId: Int,
    ) {
        var lastLpW: Int = Int.MIN_VALUE
        var lastLpH: Int = Int.MIN_VALUE
        var lastMinW: Int = Int.MIN_VALUE
        var lastMinH: Int = Int.MIN_VALUE
        var lastML: Int = Int.MIN_VALUE
        var lastMT: Int = Int.MIN_VALUE
        var lastMR: Int = Int.MIN_VALUE
        var lastMB: Int = Int.MIN_VALUE
        var lastVis: Int = Int.MIN_VALUE
        var lastMetaVersion: Int = Int.MIN_VALUE
    }

    override val backendId: Int = NsBackendIds.BACKEND_MASON
    override val backendName: String = "mason"
    override val defaultPriority: Int = 200

    private lateinit var host: NsBackendHost
    private val nodes = NodeTable<NodeRecord>()
    private val externalViewsByRustId = NodeTable<ExternalChildRecord>()
    private val externalIdByView = IdentityHashMap<View, Int>()
    private val touchedScrollNodes = ArrayList<NsMasonScrollView>(8)
    private val touchedZParents = ArrayList<Int>(8)
    private val dirtySimpleBgNodes = ArrayList<NodeRecord>(64)
    private var nextExternalRustId = EXTERNAL_ID_BASE
    private var scrollViewCount: Int = 0

    @Volatile
    private var enginePtr: Long = 0L

    @Volatile
    private var layoutDirty: Boolean = true

    @Volatile
    private var ringVisualsDirty: Boolean = false

    @Volatile
    internal var isApplyingLayout: Boolean = false

    private var batchPreDrained: Boolean = false
    private var visualDirtyIdsScratch = IntArray(512)
    private val visualDirtyCountScratch = IntArray(1)
    private var pendingVisualDirtyCount: Int = 0
    private val fmScratch = Paint.FontMetricsInt()

    private var sentinelView: View? = null
    private var rectBuf: ByteBuffer = ByteBuffer
        .allocateDirect(INITIAL_RECT_CAP * NsMasonV2Native.RECT_STRIDE_BYTES)
        .order(ByteOrder.nativeOrder())
    private var rectBufCap: Int = INITIAL_RECT_CAP
    private val visualBuf: ByteBuffer = ByteBuffer
        .allocateDirect(NsMasonV2Native.VISUAL_STYLE_BYTES)
        .order(ByteOrder.nativeOrder())
    private val visualScratch = NsCssVisualData()
    private var paintOrderScratch = IntArray(64)
    private val statsInts = IntArray(6)
    private val rectScratch = FloatArray(4)

    private var lastRootId: Int = 0
    private var lastRootAvailW: Float = Float.NaN
    private var lastRootAvailH: Float = Float.NaN
    private var lastRootLayoutW: Int = -1
    private var lastRootLayoutH: Int = -1
    private var pendingDirtyRootId: Int = 0
    private var pendingDirtyCount: Int = 0
    private var pendingDirtyDensity: Float = 1f
    private var lastViewportW: Float = Float.NaN
    private var lastViewportH: Float = Float.NaN
    private var lastViewportDpi: Float = Float.NaN

    // Single-entry lookup cache for hot batch replay
    private var cachedId: Int = 0
    private var cachedRec: NodeRecord? = null

    // Tiny flat cache for TextPaint single-line font height (descent - ascent) keyed by
    // (Typeface identity, textSize float bits). Avoids thousands of Paint.nGetFontMetricsInt
    // JNI calls across homogeneous text runs.
    private val fmCacheTypeface = arrayOfNulls<Typeface>(8)
    private val fmCacheSizeBits = IntArray(8)
    private val fmCacheLineH = IntArray(8)
    private var fmCacheCount: Int = 0
    private var fmCacheNextSlot: Int = 0

    override fun initialize(host: NsBackendHost) {
        this.host = host
    }

    private fun ensureEngine(): Long {
        val p = enginePtr
        if (p != 0L) return p
        synchronized(this) {
            if (enginePtr == 0L) {
                NsMasonV2Native.ensureLoaded()
                enginePtr = NsMasonV2Native.nativeCreate(256)
                val ver = NsMasonV2Native.nativeVersion()
                Log.i(
                    NsAndroidRuntime.VERIFY_TAG,
                    "[MASON_V2] Initialized headless ns-mason-core v${(ver ushr 16) and 0xFF}.${(ver ushr 8) and 0xFF}.${ver and 0xFF} (zero-AAR, real native Android views)",
                )
            }
            return enginePtr
        }
    }

    private fun getFlattenableSentinel(): View {
        return sentinelView ?: View(host.getContext().applicationContext).also { sentinelView = it }
    }

    private fun lookup(id: Int): NodeRecord? {
        if (id == cachedId && cachedRec != null) return cachedRec
        val rec = nodes[id]
        cachedId = id
        cachedRec = rec
        return rec
    }

    /** Direct zero-copy SharedArrayBuffer ring drain straight into Rust `ns-mason-core`. */
    fun drainRing(directByteBuffer: ByteBuffer, byteLen: Int): Int {
        val ptr = ensureEngine()
        val processed = NsMasonV2Native.nativeDrainRing(ptr, directByteBuffer, byteLen)
        if (processed > 0) {
            layoutDirty = true
            ringVisualsDirty = true
        }
        return processed
    }

    /**
     * Single-JNI-call drain of `NsAndroidRuntime.executeBatch`'s packed 24-byte ops buffer +
     * UTF-8 slab directly into Rust `ns-mason-core`, eliminating per-op Kotlin->Rust JNI crossings.
     */
    override fun drainAndroidBatch(
        opsBuf: ByteBuffer,
        opCount: Int,
        slabBuf: ByteBuffer,
        slabLen: Int,
        defaultBackendId: Int,
    ): Boolean {
        if (opCount <= 0) return false
        val ptr = ensureEngine()
        visualDirtyCountScratch[0] = 0
        val processed = NsMasonV2Native.nativeDrainAndroidBatch(
            ptr,
            opsBuf,
            opCount,
            slabBuf,
            slabLen,
            defaultBackendId,
            visualDirtyIdsScratch,
            visualDirtyCountScratch,
        )
        if (processed < 0) {
            batchPreDrained = false
            pendingVisualDirtyCount = 0
            return false
        }
        batchPreDrained = true
        pendingVisualDirtyCount = visualDirtyCountScratch[0]
        if (processed > 0) {
            layoutDirty = true
        }
        return true
    }

    /** Configures viewport width/height (dp), root font size (sp), and DPI scale for CSS units. */
    fun setViewportBasis(
        vw: Float,
        vh: Float,
        rootFontPx: Float = 16f,
        dpiScale: Float = host.getDensity(),
    ): Int {
        val ptr = ensureEngine()
        val d = dpiScale.coerceAtLeast(1f)
        lastViewportW = vw
        lastViewportH = vh
        lastViewportDpi = d
        return NsMasonV2Native.nativeSetViewportBasis(ptr, vw, vh, rootFontPx, d)
    }

    /**
     * Parses and applies a full W3C CSS declaration block via headless Rust `ns-mason-core` v2.1,
     * immediately synchronizing resolved visual & typography properties onto the real Android View.
     */
    fun applyCssBlock(nodeId: Int, css: String): Int {
        val rec = lookup(nodeId) ?: return -2
        val ptr = ensureEngine()
        val rc = NsMasonV2Native.nativeApplyCssBlock(ptr, nodeId, css)
        if (rc == 0) {
            layoutDirty = true
            syncNodeVisualStyle(ptr, rec)
        }
        return rc
    }

    private fun applyCssDeclaration(ptr: Long, rec: NodeRecord, property: String, value: String) {
        val rc = NsMasonV2Native.nativeApplyCssBlock(ptr, rec.nodeId, "$property: $value")
        if (rc == 0) {
            layoutDirty = true
            syncNodeVisualStyle(ptr, rec)
        }
    }

    private fun syncNodeVisualStyle(ptr: Long, rec: NodeRecord, alreadyInRust: Boolean = false) {
        val rc = NsMasonV2Native.nativeGetVisualStyle(ptr, rec.nodeId, visualBuf)
        if (rc != 0) return
        val flags = visualBuf.getInt(0)
        val pe = visualBuf.get(30).toInt() and 0xFF
        val ofit = visualBuf.get(29).toInt() and 0xFF
        val dir = visualBuf.get(35).toInt() and 0xFF
        val vis = visualBuf.get(28).toInt() and 0xFF
        val hasAny = flags != 0 || pe != 0 || ofit != 0 || dir != 0 || vis != 0
        if (!hasAny && !rec.hasRustVisual) return

        visualScratch.readFromBuffer(visualBuf)
        rec.hasRustVisual = hasAny
        if ((flags and NsMasonV2Native.VISUAL_HAS_BG_COLOR) == 0) {
            rec.bgColorArgb = 0
        }

        var requiredNodeFlags = 0
        if ((flags and (
                NsMasonV2Native.VISUAL_HAS_BG_COLOR or
                    NsMasonV2Native.VISUAL_HAS_GRADIENT or
                    NsMasonV2Native.VISUAL_HAS_BORDER or
                    NsMasonV2Native.VISUAL_HAS_RADIUS or
                    NsMasonV2Native.VISUAL_HAS_BOX_SHADOW or
                    NsMasonV2Native.VISUAL_HAS_FILTER or
                    NsMasonV2Native.VISUAL_HAS_BACKDROP or
                    NsMasonV2Native.VISUAL_HAS_Z_INDEX
                )) != 0
        ) {
            requiredNodeFlags = requiredNodeFlags or NsMasonV2Native.NODE_HAS_PAINT
        }
        if ((flags and NsMasonV2Native.VISUAL_HAS_CLIP_PATH) != 0) {
            requiredNodeFlags = requiredNodeFlags or NsMasonV2Native.NODE_CLIPS
        }
        if ((flags and NsMasonV2Native.VISUAL_HAS_TRANSFORM) != 0) {
            requiredNodeFlags = requiredNodeFlags or NsMasonV2Native.NODE_HAS_TRANSFORM
        }
        if ((flags and NsMasonV2Native.VISUAL_HAS_OPACITY) != 0) {
            requiredNodeFlags = requiredNodeFlags or NsMasonV2Native.NODE_HAS_OPACITY
        }

        val prevZ = rec.zIndex
        val view = if (requiredNodeFlags != 0) {
            materializeView(rec, requiredNodeFlags, skipNativeFlags = alreadyInRust, deferSimpleBg = false)
        } else {
            rec.view
        } ?: return

        NsMasonViews.applyVisualStyle(view, rec, visualScratch, host.getDensity(), host)

        if (!alreadyInRust && view is TextView && (flags and NsMasonV2Native.VISUAL_HAS_TEXT_STYLE) != 0) {
            NsMasonV2Native.nativeMarkDirty(ptr, rec.nodeId)
        }
        if (rec.zIndex != prevZ && rec.parentId != 0) {
            if (rec.zIndex != 0) {
                nodes[rec.parentId]?.hasZIndexChildren = true
            }
            syncParentPaintOrder(ptr, rec.parentId)
        }
    }

    private fun syncParentPaintOrder(ptr: Long, parentId: Int) {
        val parentRec = nodes[parentId] ?: return
        val container = when (val pv = parentRec.view) {
            is NsMasonScrollView -> pv.contentHost
            is NsMasonRootLayout -> pv
            else -> return
        }
        if (container.childCount <= 1) {
            container.updatePaintOrder(null, 0)
            return
        }
        var total = NsMasonV2Native.nativeGetPaintOrder(ptr, parentId, paintOrderScratch)
        if (total > paintOrderScratch.size) {
            var next = paintOrderScratch.size
            while (next < total) next = next shl 1
            paintOrderScratch = IntArray(next)
            total = NsMasonV2Native.nativeGetPaintOrder(ptr, parentId, paintOrderScratch)
        }
        if (total > 1) {
            container.updatePaintOrder(paintOrderScratch, total)
        } else {
            container.updatePaintOrder(null, 0)
        }
    }

    /** Returns latest `[nodeCount, dirtyRectCount, measureCalls, measureCacheHits, flattenedNodes, layoutUs]`. */
    fun getLastStats(): IntArray = statsInts.clone()

    override fun onBatchBegin() {
        flushPendingDirtyRects()
        cachedId = 0
        cachedRec = null
        batchPreDrained = false
        pendingVisualDirtyCount = 0
        dirtySimpleBgNodes.clear()
    }

    override fun onBatchEnd(isUiRoot: Boolean, rootNodeId: Int) {
        val ptr = enginePtr
        val visCount = pendingVisualDirtyCount
        pendingVisualDirtyCount = 0
        batchPreDrained = false
        cachedId = 0
        cachedRec = null

        if (visCount > 0 && ptr != 0L) {
            if (visCount > visualDirtyIdsScratch.size) {
                var next = visualDirtyIdsScratch.size
                while (next < visCount) next = next shl 1
                visualDirtyIdsScratch = IntArray(next)
                ringVisualsDirty = true
            } else {
                for (i in 0 until visCount) {
                    val rec = nodes[visualDirtyIdsScratch[i]] ?: continue
                    syncNodeVisualStyle(ptr, rec, alreadyInRust = true)
                    rec.simpleBgQueued = false
                }
            }
        }

        if (dirtySimpleBgNodes.isNotEmpty()) {
            val d = host.getDensity()
            for (i in 0 until dirtySimpleBgNodes.size) {
                val rec = dirtySimpleBgNodes[i]
                if (!rec.simpleBgQueued) continue
                rec.simpleBgQueued = false
                val pend = rec.pendingMaterializeFlags
                rec.pendingMaterializeFlags = 0
                val v = if (rec.view == null && pend != 0) {
                    materializeView(rec, pend, skipNativeFlags = true, deferSimpleBg = true)
                } else {
                    rec.view
                } ?: continue
                if (rec.hasRustVisual && ptr != 0L) {
                    syncNodeVisualStyle(ptr, rec, alreadyInRust = true)
                } else {
                    NsMasonViews.applySimpleBackgroundDrawable(v, rec, d)
                }
            }
            dirtySimpleBgNodes.clear()
        }
    }

    private fun queueSimpleBg(rec: NodeRecord, inBatch: Boolean) {
        if (inBatch) {
            if (!rec.simpleBgQueued) {
                rec.simpleBgQueued = true
                dirtySimpleBgNodes.add(rec)
            }
            return
        }
        val v = rec.view ?: return
        val ptr = enginePtr
        if (rec.hasRustVisual && ptr != 0L) {
            syncNodeVisualStyle(ptr, rec)
        } else {
            NsMasonViews.applySimpleBackgroundDrawable(v, rec, host.getDensity())
        }
    }

    private fun queueDeferredMaterialize(rec: NodeRecord, extraFlags: Int, preDrained: Boolean, inBatch: Boolean): View? {
        if (inBatch && rec.view == null && rec.widgetOpcode == NsAndroidRuntime.OP_WIDGET_VIEW) {
            rec.pendingMaterializeFlags = rec.pendingMaterializeFlags or extraFlags
            if (!preDrained) {
                val ptr = ensureEngine()
                val addFlags = extraFlags or NsMasonV2Native.NODE_HAS_PAINT
                val needed = addFlags and rec.rustFlags.inv()
                val hadLayoutOnly = (rec.rustFlags and NsMasonV2Native.NODE_LAYOUT_ONLY) != 0
                if (needed != 0 || hadLayoutOnly) {
                    rec.rustFlags = (rec.rustFlags or addFlags) and NsMasonV2Native.NODE_LAYOUT_ONLY.inv()
                    NsMasonV2Native.nativeSetNodeFlags(ptr, rec.nodeId, addFlags, NsMasonV2Native.NODE_LAYOUT_ONLY)
                }
            }
            if (!rec.simpleBgQueued) {
                rec.simpleBgQueued = true
                dirtySimpleBgNodes.add(rec)
            }
            return null
        }
        return materializeView(rec, extraFlags, skipNativeFlags = preDrained, deferSimpleBg = inBatch)
    }

    override fun isLayoutDirty(): Boolean = layoutDirty

    override fun markLayoutDirty() {
        layoutDirty = true
    }

    override fun onRootNodeAttached(rootNodeId: Int) {
        val rec = lookup(rootNodeId) ?: return
        materializeView(rec, NsMasonV2Native.NODE_IS_ROOT, skipNativeFlags = batchPreDrained, deferSimpleBg = batchPreDrained)
        layoutDirty = true
    }

    override fun getNodeCount(): Int = nodes.size

    override fun getNativeView(nodeId: Int): View? {
        val rec = nodes[nodeId] ?: return null
        return rec.view ?: materializeView(
            rec,
            NsMasonV2Native.NODE_HAS_PAINT,
            forceContainer = rec.widgetOpcode == NsAndroidRuntime.OP_WIDGET_VIEW,
        )
    }

    /* ============================================================================
     * Node Lifecycle & Tree Structure
     * ============================================================================ */

    override fun createView(nodeId: Int, widgetOpcode: Int, flags: Int, inBatch: Boolean): View? {
        if (nodeId == 0) return null
        nodes[nodeId]?.let { existing ->
            return existing.view ?: getFlattenableSentinel()
        }
        val ptr = ensureEngine()
        val op = widgetOpcode and 0xFF
        val ctx = host.getContext()
        val d = host.getDensity()

        val layoutMode: Int
        val nodeFlags: Int
        val view: View?
        val isLayoutOnly: Boolean

        when (op) {
            NsAndroidRuntime.OP_WIDGET_VIEW -> {
                layoutMode = NsMasonV2Native.LAYOUT_CSS_FLEX
                nodeFlags = NsMasonV2Native.NODE_LAYOUT_ONLY
                view = null // Flattened until painted, clipped, interactive, or root!
                isLayoutOnly = true
            }
            NsAndroidRuntime.OP_WIDGET_TEXT -> {
                layoutMode = NsMasonV2Native.LAYOUT_CSS_BLOCK
                nodeFlags = NsMasonV2Native.NODE_HAS_PAINT or
                    NsMasonV2Native.NODE_CUSTOM_MEASURE or
                    NsMasonV2Native.NODE_TEXT_MEASURE
                view = NsMasonViews.createWidgetView(ctx, this, nodeId, op, d)
                isLayoutOnly = false
            }
            NsAndroidRuntime.OP_WIDGET_IMAGE -> {
                layoutMode = NsMasonV2Native.LAYOUT_CSS_BLOCK
                nodeFlags = NsMasonV2Native.NODE_HAS_PAINT or NsMasonV2Native.NODE_CUSTOM_MEASURE
                view = NsMasonViews.createWidgetView(ctx, this, nodeId, op, d)
                isLayoutOnly = false
            }
            NsAndroidRuntime.OP_WIDGET_BUTTON -> {
                layoutMode = NsMasonV2Native.LAYOUT_CSS_FLEX
                nodeFlags = NsMasonV2Native.NODE_HAS_PAINT or
                    NsMasonV2Native.NODE_INTERACTIVE or
                    NsMasonV2Native.NODE_CUSTOM_MEASURE or
                    NsMasonV2Native.NODE_TEXT_MEASURE
                view = NsMasonViews.createWidgetView(ctx, this, nodeId, op, d)
                isLayoutOnly = false
            }
            NsAndroidRuntime.OP_WIDGET_SCROLL -> {
                layoutMode = NsMasonV2Native.LAYOUT_CSS_FLEX
                nodeFlags = NsMasonV2Native.NODE_HAS_PAINT or NsMasonV2Native.NODE_CLIPS
                view = NsMasonViews.createWidgetView(ctx, this, nodeId, op, d)
                isLayoutOnly = false
                scrollViewCount++
            }
            NsAndroidRuntime.OP_WIDGET_INPUT,
            NsAndroidRuntime.OP_WIDGET_SWITCH,
            NsAndroidRuntime.OP_WIDGET_SLIDER -> {
                layoutMode = NsMasonV2Native.LAYOUT_CSS_BLOCK
                nodeFlags = NsMasonV2Native.NODE_HAS_PAINT or
                    NsMasonV2Native.NODE_INTERACTIVE or
                    NsMasonV2Native.NODE_CUSTOM_MEASURE
                view = NsMasonViews.createWidgetView(ctx, this, nodeId, op, d)
                isLayoutOnly = false
            }
            else -> {
                layoutMode = NsMasonV2Native.LAYOUT_CSS_FLEX
                nodeFlags = NsMasonV2Native.NODE_LAYOUT_ONLY
                view = null
                isLayoutOnly = true
            }
        }

        if (!batchPreDrained) {
            NsMasonV2Native.nativeCreateNode(ptr, nodeId, layoutMode, nodeFlags)
            applyDefaultNodeStyle(ptr, nodeId, op)
        }

        val rec = NodeRecord(nodeId, op, view, isLayoutOnly)
        rec.rustFlags = nodeFlags
        if (view != null) {
            NsMasonViews.wireControlListeners(rec, host)
        }
        nodes[nodeId] = rec
        cachedId = nodeId
        cachedRec = rec
        layoutDirty = true
        return view ?: getFlattenableSentinel()
    }

    private fun applyDefaultNodeStyle(ptr: Long, nodeId: Int, op: Int) {
        NsMasonV2Native.nativeSetStyleI32(ptr, nodeId, NsMasonV2Native.PROP_BOX_SIZING, 0) // BorderBox
        when (op) {
            NsAndroidRuntime.OP_WIDGET_VIEW -> {
                NsMasonV2Native.nativeSetStyleI32(ptr, nodeId, NsMasonV2Native.PROP_FLEX_DIRECTION, 1) // Column
                NsMasonV2Native.nativeSetStyleI32(ptr, nodeId, NsMasonV2Native.PROP_ALIGN_ITEMS, 0) // Stretch
            }
            NsAndroidRuntime.OP_WIDGET_SCROLL -> {
                NsMasonV2Native.nativeSetStyleI32(ptr, nodeId, NsMasonV2Native.PROP_FLEX_DIRECTION, 1) // Column
                NsMasonV2Native.nativeSetStyleI32(ptr, nodeId, NsMasonV2Native.PROP_ALIGN_ITEMS, 0) // Stretch
                NsMasonV2Native.nativeSetStyleF32(ptr, nodeId, NsMasonV2Native.PROP_FLEX_SHRINK, 1f, NsMasonV2Native.UNIT_POINTS)
                NsMasonV2Native.nativeSetStyleF32(ptr, nodeId, NsMasonV2Native.PROP_MIN_WIDTH, 0f, NsMasonV2Native.UNIT_POINTS)
                NsMasonV2Native.nativeSetStyleF32(ptr, nodeId, NsMasonV2Native.PROP_MIN_HEIGHT, 0f, NsMasonV2Native.UNIT_POINTS)
                NsMasonV2Native.nativeSetStyleI32(ptr, nodeId, NsMasonV2Native.PROP_OVERFLOW_X, 2) // Hidden
                NsMasonV2Native.nativeSetStyleI32(ptr, nodeId, NsMasonV2Native.PROP_OVERFLOW_Y, 3) // Scroll
            }
            NsAndroidRuntime.OP_WIDGET_BUTTON -> {
                NsMasonV2Native.nativeSetStyleI32(ptr, nodeId, NsMasonV2Native.PROP_ALIGN_ITEMS, 3) // Center
                NsMasonV2Native.nativeSetStyleI32(ptr, nodeId, NsMasonV2Native.PROP_JUSTIFY_CONTENT, 2) // Center
            }
            NsAndroidRuntime.OP_WIDGET_INPUT -> {
                NsMasonV2Native.nativeSetStyleF32(ptr, nodeId, NsMasonV2Native.PROP_HEIGHT, 46f, NsMasonV2Native.UNIT_POINTS)
                NsMasonV2Native.nativeSetStyleF32(ptr, nodeId, NsMasonV2Native.PROP_MIN_HEIGHT, 36f, NsMasonV2Native.UNIT_POINTS)
            }
            NsAndroidRuntime.OP_WIDGET_SWITCH -> {
                NsMasonV2Native.nativeSetStyleF32(ptr, nodeId, NsMasonV2Native.PROP_WIDTH, 56f, NsMasonV2Native.UNIT_POINTS)
                NsMasonV2Native.nativeSetStyleF32(ptr, nodeId, NsMasonV2Native.PROP_HEIGHT, 34f, NsMasonV2Native.UNIT_POINTS)
            }
            NsAndroidRuntime.OP_WIDGET_SLIDER -> {
                NsMasonV2Native.nativeSetStyleF32(ptr, nodeId, NsMasonV2Native.PROP_FLEX_SHRINK, 1f, NsMasonV2Native.UNIT_POINTS)
                NsMasonV2Native.nativeSetStyleF32(ptr, nodeId, NsMasonV2Native.PROP_HEIGHT, 36f, NsMasonV2Native.UNIT_POINTS)
                NsMasonV2Native.nativeSetStyleF32(ptr, nodeId, NsMasonV2Native.PROP_MIN_WIDTH, 80f, NsMasonV2Native.UNIT_POINTS)
            }
        }
    }

    private fun materializeView(
        rec: NodeRecord,
        extraFlags: Int,
        skipNativeFlags: Boolean = false,
        deferSimpleBg: Boolean = false,
        forceContainer: Boolean = false,
    ): View {
        val ptr = ensureEngine()
        val existing = rec.view
        if (existing != null) {
            if (extraFlags != 0) {
                val needed = extraFlags and rec.rustFlags.inv()
                val hadLayoutOnly = (rec.rustFlags and NsMasonV2Native.NODE_LAYOUT_ONLY) != 0
                if (needed != 0 || hadLayoutOnly) {
                    rec.rustFlags = (rec.rustFlags or extraFlags) and NsMasonV2Native.NODE_LAYOUT_ONLY.inv()
                    if (!skipNativeFlags) {
                        NsMasonV2Native.nativeSetNodeFlags(ptr, rec.nodeId, extraFlags, NsMasonV2Native.NODE_LAYOUT_ONLY)
                    }
                }
            }
            rec.isLayoutOnly = false
            if (forceContainer && existing !is ViewGroup) {
                return upgradeLeafViewToContainer(rec)
            }
            return existing
        }
        val allFlags = rec.rustFlags or extraFlags or rec.pendingMaterializeFlags
        rec.pendingMaterializeFlags = 0
        val needsContainer = forceContainer ||
            rec.children.isNotEmpty() ||
            (allFlags and NsMasonV2Native.NODE_IS_ROOT) != 0
        val ctx = host.getContext()
        val realView: View = if (needsContainer) {
            NsMasonRootLayout(ctx, this, rec.nodeId)
        } else {
            View(ctx)
        }
        if (rec.baseOpacity != 1f) realView.alpha = rec.baseOpacity
        val targetVis = if (rec.displayNone) View.GONE else rec.visibility
        if (targetVis != View.VISIBLE) realView.visibility = targetVis
        if (rec.clipFlag) {
            realView.clipToOutline = true
            if (realView is ViewGroup) {
                realView.clipChildren = true
                realView.clipToPadding = true
            }
        }
        rec.view = realView
        rec.isLayoutOnly = false
        val addFlags = extraFlags or NsMasonV2Native.NODE_HAS_PAINT
        rec.rustFlags = (rec.rustFlags or addFlags) and NsMasonV2Native.NODE_LAYOUT_ONLY.inv()
        if (!skipNativeFlags) {
            NsMasonV2Native.nativeSetNodeFlags(
                ptr,
                rec.nodeId,
                addFlags,
                NsMasonV2Native.NODE_LAYOUT_ONLY,
            )
        }
        if (!deferSimpleBg) {
            NsMasonViews.applySimpleBackgroundDrawable(realView, rec, host.getDensity())
        }
        host.attachA11yDelegateIfNeeded(rec.nodeId, realView)
        if (rec.tapEnabled || host.isNodeClickable(rec.nodeId)) {
            applyClickable(rec, realView, true)
        }
        layoutDirty = true
        return realView
    }

    /** Seamlessly upgrades a leaf plain `View` to a `NsMasonRootLayout` container when children are later attached. */
    private fun upgradeLeafViewToContainer(rec: NodeRecord): NsMasonRootLayout {
        val oldView = rec.view
        if (oldView is NsMasonRootLayout) return oldView
        val container = NsMasonRootLayout(host.getContext(), this, rec.nodeId)
        if (oldView != null) {
            container.background = oldView.background
            container.alpha = oldView.alpha
            container.visibility = oldView.visibility
            container.clipToOutline = oldView.clipToOutline
            if (rec.clipFlag) {
                container.clipChildren = true
                container.clipToPadding = true
            }
            container.translationX = oldView.translationX
            container.translationY = oldView.translationY
            container.translationZ = oldView.translationZ
            container.scaleX = oldView.scaleX
            container.scaleY = oldView.scaleY
            container.rotation = oldView.rotation
            container.contentDescription = oldView.contentDescription
            val oldParent = oldView.parent as? ViewGroup
            if (oldParent != null) {
                val idx = oldParent.indexOfChild(oldView)
                oldParent.removeView(oldView)
                if (idx >= 0) oldParent.addView(container, idx) else oldParent.addView(container)
            }
        }
        rec.view = container
        rec.lastMeasuredW = -1
        rec.lastMeasuredH = -1
        host.attachA11yDelegateIfNeeded(rec.nodeId, container)
        if (rec.tapEnabled || host.isNodeClickable(rec.nodeId)) {
            applyClickable(rec, container, true)
        }
        host.onNodeViewReplaced(rec.nodeId, container)
        layoutDirty = true
        return container
    }

    override fun destroyView(nodeId: Int) {
        if (cachedId == nodeId) {
            cachedId = 0
            cachedRec = null
        }
        val rec = nodes.remove(nodeId) ?: return
        if (rec.widgetOpcode == NsAndroidRuntime.OP_WIDGET_SCROLL) {
            scrollViewCount = (scrollViewCount - 1).coerceAtLeast(0)
        }
        rec.simpleBgQueued = false
        layoutDirty = true
        if (rec.parentId != 0) {
            nodes[rec.parentId]?.children?.remove(nodeId)
        }
        detachSubtreeViews(rec, batchPreDrained)
        if (!batchPreDrained && enginePtr != 0L) {
            NsMasonV2Native.nativeDestroyNode(enginePtr, nodeId)
        }
    }

    private fun detachSubtreeViews(rec: NodeRecord, inBatch: Boolean) {
        val v = rec.view
        if (v != null) {
            val p = v.parent as? ViewGroup
            if (p != null) {
                if (inBatch && p is NsMasonRootLayout) {
                    p.removeViewInLayout(v)
                    p.invalidate()
                } else {
                    p.removeView(v)
                }
            }
            if (rec.children.isEmpty()) return
            for (i in 0 until rec.children.size) {
                val childId = rec.children[i]
                val childRec = nodes[childId]
                if (childRec != null && childRec.flatParentId != rec.nodeId) {
                    detachSubtreeViews(childRec, inBatch)
                }
            }
            return
        }
        for (i in 0 until rec.children.size) {
            val childId = rec.children[i]
            val ext = externalViewsByRustId[childId]
            if (ext != null) {
                (ext.view.parent as? ViewGroup)?.removeView(ext.view)
            } else {
                nodes[childId]?.let { detachSubtreeViews(it, inBatch) }
            }
        }
    }

    override fun attachChild(parentId: Int, childId: Int, index: Int) {
        val parentRec = lookup(parentId) ?: return
        val childRec = nodes[childId] ?: return
        if (parentId == childId) return
        val ptr = if (batchPreDrained) 0L else ensureEngine()

        if (childRec.parentId != 0) {
            nodes[childRec.parentId]?.children?.remove(childId)
            if (ptr != 0L) {
                NsMasonV2Native.nativeRemoveChild(ptr, childRec.parentId, childId)
            }
        }
        if (parentRec.view != null && parentRec.view !is ViewGroup) {
            upgradeLeafViewToContainer(parentRec)
        }
        childRec.parentId = parentId
        if (childRec.zIndex != 0) {
            parentRec.hasZIndexChildren = true
        }

        if (index < 0 || index >= parentRec.children.size) {
            parentRec.children.add(childId)
            if (ptr != 0L) {
                NsMasonV2Native.nativeAppendChild(ptr, parentId, childId)
            }
        } else {
            val refId = parentRec.children[index]
            parentRec.children.add(index, childId)
            if (ptr != 0L) {
                NsMasonV2Native.nativeInsertBefore(ptr, parentId, childId, refId)
            }
        }
        layoutDirty = true
    }

    override fun detachChild(parentId: Int, childId: Int) {
        val parentRec = lookup(parentId) ?: return
        val childRec = nodes[childId] ?: return
        parentRec.children.remove(childId)
        if (childRec.parentId == parentId) {
            childRec.parentId = 0
        }
        if (!batchPreDrained && enginePtr != 0L) {
            NsMasonV2Native.nativeRemoveChild(enginePtr, parentId, childId)
        }
        detachSubtreeViews(childRec, batchPreDrained)
        layoutDirty = true
    }

    override fun attachExternalChild(parentId: Int, childView: View, index: Int) {
        val parentRec = lookup(parentId) ?: return
        if (parentRec.view != null && parentRec.view !is ViewGroup) {
            upgradeLeafViewToContainer(parentRec)
        }
        val ptr = ensureEngine()

        val existingRustId = externalIdByView[childView]
        val extRec: ExternalChildRecord
        if (existingRustId != null) {
            extRec = externalViewsByRustId[existingRustId]!!
            if (extRec.parentId != 0) {
                nodes[extRec.parentId]?.children?.remove(existingRustId)
                NsMasonV2Native.nativeRemoveChild(ptr, extRec.parentId, existingRustId)
            }
            extRec.parentId = parentId
        } else {
            val rustId = nextExternalRustId++
            NsMasonV2Native.nativeCreateNode(
                ptr,
                rustId,
                NsMasonV2Native.LAYOUT_CSS_BLOCK,
                NsMasonV2Native.NODE_HAS_PAINT or NsMasonV2Native.NODE_CUSTOM_MEASURE or NsMasonV2Native.NODE_CLIPS,
            )
            NsMasonV2Native.nativeSetStyleI32(ptr, rustId, NsMasonV2Native.PROP_BOX_SIZING, 0)
            if (childView is ViewGroup) {
                childView.clipChildren = true
                if (childView.outlineProvider === ViewOutlineProvider.BACKGROUND && childView.background == null) {
                    childView.outlineProvider = ViewOutlineProvider.BOUNDS
                }
                childView.clipToOutline = true
            }
            extRec = ExternalChildRecord(rustId, childView, parentId)
            externalIdByView[childView] = rustId
            externalViewsByRustId[rustId] = extRec
        }

        syncExternalChildStyle(ptr, extRec)

        if (index < 0 || index >= parentRec.children.size) {
            parentRec.children.add(extRec.rustId)
            NsMasonV2Native.nativeAppendChild(ptr, parentId, extRec.rustId)
        } else {
            val refId = parentRec.children[index]
            parentRec.children.add(index, extRec.rustId)
            NsMasonV2Native.nativeInsertBefore(ptr, parentId, extRec.rustId, refId)
        }
        layoutDirty = true
    }

    override fun detachExternalChild(parentId: Int, childView: View) {
        val parentRec = lookup(parentId)
        val rustId = externalIdByView.remove(childView)
        if (rustId != null) {
            externalViewsByRustId.remove(rustId)
            parentRec?.children?.remove(rustId)
            if (enginePtr != 0L) {
                NsMasonV2Native.nativeRemoveChild(enginePtr, parentId, rustId)
                NsMasonV2Native.nativeDestroyNode(enginePtr, rustId)
            }
        }
        (childView.parent as? ViewGroup)?.removeView(childView)
        layoutDirty = true
    }

    override fun onNodeAttachedToExternalParent(nodeId: Int) {
        val rec = nodes[nodeId] ?: return
        materializeView(rec, NsMasonV2Native.NODE_IS_ROOT)
        layoutDirty = true
    }

    override fun onAccessibilityServiceChanged(enabled: Boolean) {
        if (!enabled) return
        val delegate = host.getSharedAccessibilityDelegate()
        for (rec in nodes.values) {
            val v = rec.view ?: continue
            if (v.accessibilityDelegate !== delegate) {
                host.attachA11yDelegateIfNeeded(rec.nodeId, v)
            }
        }
    }

    override fun onNodeA11yLabelChanged(nodeId: Int, label: String?) {
        nodes[nodeId]?.view?.contentDescription = label
    }

    override fun onNodeClickableChanged(nodeId: Int, clickable: Boolean) {
        val rec = nodes[nodeId] ?: return
        rec.tapEnabled = clickable
        if (!clickable && rec.view == null) return
        val v = if (clickable) {
            materializeView(
                rec,
                NsMasonV2Native.NODE_INTERACTIVE,
                forceContainer = rec.widgetOpcode == NsAndroidRuntime.OP_WIDGET_VIEW,
            )
        } else {
            rec.view ?: return
        }
        applyClickable(rec, v, clickable)
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun applyClickable(rec: NodeRecord, view: View, clickable: Boolean) {
        if (clickable) {
            view.isClickable = true
            view.isFocusable = true
            view.setOnClickListener { host.emitNodeEvent(rec.nodeId, "tap") }
        } else {
            view.setOnClickListener(null)
            if (!rec.hasSpanLinks) view.setOnTouchListener(null)
            view.isClickable = false
            view.isFocusable = false
            view.alpha = rec.baseOpacity
        }
    }

    /* ============================================================================
     * NsHostOpBackend
     * ============================================================================ */

    override fun dispatchHostOp(
        opcode: Int,
        propId: Int,
        nodeId: Int,
        arg0: Int,
        arg1: Int,
        inBatch: Boolean,
    ) {
        val rec = lookup(nodeId)
        if ((opcode and 0xFF) == NsAndroidRuntime.OP_HOST_ADOPT_VIEW) {
            adoptHostedView(rec, arg0)
            cachedId = 0
            cachedRec = null
            return
        }
        if (rec == null) return
        val preDrained = batchPreDrained
        val ptr = if (preDrained) 0L else ensureEngine()
        when (opcode and 0xFF) {
            NsAndroidRuntime.OP_HOST_SET_BG_COLOR -> {
                val argb = NsAndroidRuntime.rgbaToAndroidColor(arg0)
                rec.bgColorArgb = argb
                val v = if (argb != 0) {
                    queueDeferredMaterialize(rec, NsMasonV2Native.NODE_HAS_PAINT, preDrained, inBatch)
                } else {
                    rec.view
                }
                if (v != null) {
                    queueSimpleBg(rec, inBatch)
                }
            }
            NsAndroidRuntime.OP_HOST_SET_OPACITY -> {
                val opacity = Float.fromBits(arg0).coerceIn(0f, 1f)
                rec.baseOpacity = opacity
                val v = if (opacity < 0.999f) {
                    queueDeferredMaterialize(rec, NsMasonV2Native.NODE_HAS_OPACITY, preDrained, inBatch)
                } else {
                    rec.view
                }
                v?.alpha = opacity
            }
            NsAndroidRuntime.OP_HOST_SET_VISIBILITY -> {
                layoutDirty = true
                val vis = when (arg0) {
                    1 -> View.INVISIBLE
                    2 -> View.GONE
                    else -> View.VISIBLE
                }
                rec.visibility = vis
                rec.view?.visibility = vis
                if (!preDrained && ptr != 0L) {
                    if (vis == View.GONE) {
                        NsMasonV2Native.nativeSetNodeFlags(ptr, nodeId, NsMasonV2Native.NODE_COLLAPSED, 0)
                    } else {
                        NsMasonV2Native.nativeSetNodeFlags(ptr, nodeId, 0, NsMasonV2Native.NODE_COLLAPSED)
                    }
                }
            }
            NsAndroidRuntime.OP_HOST_SET_CLIP -> {
                layoutDirty = true
                val clip = arg0 != 0
                rec.clipFlag = clip
                val v = if (clip) {
                    queueDeferredMaterialize(rec, NsMasonV2Native.NODE_CLIPS, preDrained, inBatch)
                } else {
                    rec.view
                }
                if (!preDrained && ptr != 0L && rec.widgetOpcode != NsAndroidRuntime.OP_WIDGET_SCROLL) {
                    val ov = if (clip) 2 else 0 // Hidden : Visible
                    NsMasonV2Native.nativeSetStyleI32(ptr, nodeId, NsMasonV2Native.PROP_OVERFLOW_X, ov)
                    NsMasonV2Native.nativeSetStyleI32(ptr, nodeId, NsMasonV2Native.PROP_OVERFLOW_Y, ov)
                }
                if (v != null) {
                    v.clipToOutline = clip
                    if (v is ViewGroup) {
                        v.clipChildren = clip
                        v.clipToPadding = clip
                    }
                }
            }
        }
    }

    private fun adoptHostedView(rec: NodeRecord?, handle: Int) {
        val adopted = if (handle == 0) null else host.takeHostedView(handle)
        if (rec == null || adopted == null) return
        val ptr = ensureEngine()
        val oldView = rec.view
        val oldParent = oldView?.parent as? ViewGroup
        val idx = if (oldView != null && oldParent != null) oldParent.indexOfChild(oldView) else -1
        if (oldView != null) oldParent?.removeView(oldView)
        (adopted.parent as? ViewGroup)?.removeView(adopted)

        rec.view = adopted
        rec.isLayoutOnly = false
        NsMasonV2Native.nativeSetNodeFlags(
            ptr,
            rec.nodeId,
            NsMasonV2Native.NODE_HAS_PAINT or NsMasonV2Native.NODE_CUSTOM_MEASURE,
            NsMasonV2Native.NODE_LAYOUT_ONLY,
        )
        NsMasonV2Native.nativeMarkDirty(ptr, rec.nodeId)
        if (oldParent != null) {
            if (idx >= 0) oldParent.addView(adopted, idx) else oldParent.addView(adopted)
        }
        if (host.isNodeClickable(rec.nodeId)) {
            applyClickable(rec, adopted, true)
        }
        host.onNodeViewReplaced(rec.nodeId, adopted)
        layoutDirty = true
    }

    /* ============================================================================
     * NsWidgetOpBackend
     * ============================================================================ */

    override fun dispatchWidgetProp(
        opcode: Int,
        nodeId: Int,
        propId: Int,
        arg0: Int,
        arg1: Int,
        inBatch: Boolean,
    ) {
        val rec = lookup(nodeId) ?: return
        val preDrained = batchPreDrained
        val ptr = if (preDrained) 0L else ensureEngine()
        val d = host.getDensity()
        val op = opcode and 0xFF
        if ((propId == VP_TAP_ENABLED &&
                (op == NsAndroidRuntime.OP_WIDGET_VIEW ||
                    op == NsAndroidRuntime.OP_WIDGET_SCROLL ||
                    op == NsAndroidRuntime.OP_WIDGET_IMAGE)) ||
            propId == WPROP_TAP_ENABLED
        ) {
            when (op) {
                NsAndroidRuntime.OP_WIDGET_VIEW,
                NsAndroidRuntime.OP_WIDGET_TEXT,
                NsAndroidRuntime.OP_WIDGET_IMAGE,
                NsAndroidRuntime.OP_WIDGET_SCROLL,
                NsAndroidRuntime.OP_WIDGET_BUTTON -> {
                    onNodeClickableChanged(nodeId, arg0 != 0)
                    return
                }
            }
        }
        when (op) {
            NsAndroidRuntime.OP_WIDGET_VIEW, NsAndroidRuntime.OP_WIDGET_SCROLL -> {
                when (propId) {
                    1 -> { // CORNER_RADIUS (dp)
                        val px = Float.fromBits(arg0).coerceAtLeast(0f) * d
                        rec.cornerRadiusPx = px
                        val v = if (px > 0f) {
                            queueDeferredMaterialize(rec, NsMasonV2Native.NODE_HAS_PAINT, preDrained, inBatch)
                        } else {
                            rec.view
                        }
                        if (v != null) {
                            queueSimpleBg(rec, inBatch)
                        }
                    }
                    2 -> { // BORDER_WIDTH (dp)
                        layoutDirty = true
                        val dp = Float.fromBits(arg0).coerceAtLeast(0f)
                        rec.borderWidthPx = (dp * d).roundToInt().coerceAtLeast(0)
                        if (!preDrained && ptr != 0L) {
                            NsMasonV2Native.nativeSetEdgeF32(
                                ptr, nodeId, NsMasonV2Native.PROP_BORDER, NsMasonV2Native.EDGE_ALL, dp, NsMasonV2Native.UNIT_POINTS,
                            )
                        }
                        val v = if (dp > 0f) {
                            queueDeferredMaterialize(rec, NsMasonV2Native.NODE_HAS_PAINT, preDrained, inBatch)
                        } else {
                            rec.view
                        }
                        if (v != null) {
                            queueSimpleBg(rec, inBatch)
                        }
                    }
                    3 -> { // BORDER_COLOR (0xRRGGBBAA)
                        rec.borderColorArgb = NsAndroidRuntime.rgbaToAndroidColor(arg0)
                        val v = if (rec.borderColorArgb != 0) {
                            queueDeferredMaterialize(rec, NsMasonV2Native.NODE_HAS_PAINT, preDrained, inBatch)
                        } else {
                            rec.view
                        }
                        if (v != null) {
                            queueSimpleBg(rec, inBatch)
                        }
                    }
                }
            }
            NsAndroidRuntime.OP_WIDGET_TEXT, NsAndroidRuntime.OP_WIDGET_BUTTON -> {
                val tv = rec.view as? TextView ?: return
                when (propId) {
                    2 -> { // FONT_SIZE
                        val sp = Float.fromBits(arg0).coerceAtLeast(1f)
                        if (abs(rec.lastFontSizeSp - sp) > 0.01f) {
                            rec.lastFontSizeSp = sp
                            tv.setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, sp)
                            rec.contentDirty = true
                            if (!preDrained && ptr != 0L) {
                                NsMasonV2Native.nativeMarkDirty(ptr, nodeId)
                            }
                            layoutDirty = true
                        }
                    }
                    3 -> {
                        val color = NsAndroidRuntime.rgbaToAndroidColor(arg0)
                        if (tv.currentTextColor != color) {
                            tv.setTextColor(color)
                        }
                    }
                    4 -> { // TEXT_ALIGN
                        val g = when (arg0) {
                            1 -> Gravity.CENTER_HORIZONTAL or (if (rec.widgetOpcode == NsAndroidRuntime.OP_WIDGET_BUTTON) Gravity.CENTER_VERTICAL else Gravity.TOP)
                            2 -> Gravity.END or (if (rec.widgetOpcode == NsAndroidRuntime.OP_WIDGET_BUTTON) Gravity.CENTER_VERTICAL else Gravity.TOP)
                            else -> Gravity.START or (if (rec.widgetOpcode == NsAndroidRuntime.OP_WIDGET_BUTTON) Gravity.CENTER_VERTICAL else Gravity.TOP)
                        }
                        if (tv.gravity != g) tv.gravity = g
                    }
                    5 -> { // MAX_LINES
                        NsMasonViews.applyTextMaxLines(tv, arg0)
                        rec.contentDirty = true
                        if (!preDrained && ptr != 0L) {
                            NsMasonV2Native.nativeMarkDirty(ptr, nodeId)
                        }
                        layoutDirty = true
                    }
                    6 -> { // BOLD / font-weight
                        if (NsMasonViews.applyTextWeight(tv, rec, arg0)) {
                            rec.contentDirty = true
                            if (!preDrained && ptr != 0L) {
                                NsMasonV2Native.nativeMarkDirty(ptr, nodeId)
                            }
                            layoutDirty = true
                        }
                    }
                    TEXT_PROP_FONT_ITALIC -> { // FONT_ITALIC (0 = normal, non-zero = italic)
                        if (NsMasonViews.applyTextItalic(tv, rec, arg0 != 0)) {
                            rec.contentDirty = true
                            if (!preDrained && ptr != 0L) {
                                NsMasonV2Native.nativeMarkDirty(ptr, nodeId)
                            }
                            layoutDirty = true
                        }
                    }
                }
            }
            NsAndroidRuntime.OP_WIDGET_IMAGE -> {
                val img = rec.view as? ImageView ?: return
                when (propId) {
                    2 -> NsMasonViews.applyImageScaleType(img, arg0)
                    3 -> NsMasonViews.applyImageTint(img, arg0)
                }
            }
            NsAndroidRuntime.OP_WIDGET_INPUT,
            NsAndroidRuntime.OP_WIDGET_SWITCH,
            NsAndroidRuntime.OP_WIDGET_SLIDER -> {
                NsMasonViews.applyControlProp(rec, opcode and 0xFF, propId, arg0)
            }
        }
    }

    override fun dispatchWidgetStr(
        opcode: Int,
        nodeId: Int,
        propId: Int,
        value: String,
        inBatch: Boolean,
    ) {
        val rec = lookup(nodeId) ?: return
        val preDrained = batchPreDrained
        val op = opcode and 0xFF
        if ((op == NsAndroidRuntime.OP_WIDGET_TEXT || op == NsAndroidRuntime.OP_WIDGET_BUTTON) &&
            propId == NsAndroidRuntime.TEXT_PROP_FORMATTED_SPANS
        ) {
            val tv = rec.view as? TextView ?: return
            NsMasonViews.applyFormattedSpans(rec, tv, value, host)
            rec.contentDirty = true
            if (!preDrained) {
                NsMasonV2Native.nativeMarkDirty(ensureEngine(), nodeId)
            }
            layoutDirty = true
            return
        }
        if (propId in NsAndroidRuntime.STR_PROP_GRID_TEMPLATE_COLUMNS..STR_PROP_GRID_AREA) {
            applyStringStyleProp(ensureEngine(), rec, propId, value)
            return
        }
        when (op) {
            NsAndroidRuntime.OP_WIDGET_TEXT, NsAndroidRuntime.OP_WIDGET_BUTTON -> {
                if (propId == 1) {
                    val prev = rec.lastText
                    rec.lastText = value
                    val hadSpannable = rec.formattedSpannable != null
                    rec.formattedSpannable = null
                    rec.hasSpanLinks = false
                    rec.cachedLinkLayout = null
                    val tv = rec.view as? TextView ?: return
                    if (hadSpannable && !host.isNodeClickable(nodeId)) tv.setOnTouchListener(null)
                    val display = if (rec.textTransform == NsMasonV2Native.TEXT_TRANSFORM_NONE) {
                        value
                    } else {
                        NsMasonViews.transformText(value, rec.textTransform)
                    }
                    if (hadSpannable || prev != display) {
                        tv.text = display
                        rec.contentDirty = true
                        if (!preDrained) {
                            NsMasonV2Native.nativeMarkDirty(ensureEngine(), nodeId)
                        }
                        layoutDirty = true
                    }
                } else if (propId == TEXT_PROP_FONT_FAMILY) { // FONT_FAMILY (custom .ttf/.otf or system family)
                    val normalized = value.ifEmpty { null }
                    if (rec.customFontFamily != normalized) {
                        rec.customFontFamily = normalized
                        val tv = rec.view as? TextView
                        if (tv != null) {
                            if (NsMasonViews.applyTextTypeface(tv, rec)) {
                                rec.contentDirty = true
                                if (!preDrained) {
                                    NsMasonV2Native.nativeMarkDirty(ensureEngine(), nodeId)
                                }
                                layoutDirty = true
                            }
                        } else {
                            rec.customTypeface = if (normalized != null) {
                                NsMasonViews.resolveCustomTypeface(
                                    host.getContext(),
                                    normalized,
                                    rec.fontWeight,
                                    rec.fontItalic,
                                )
                            } else {
                                null
                            }
                            rec.contentDirty = true
                            if (!preDrained) {
                                NsMasonV2Native.nativeMarkDirty(ensureEngine(), nodeId)
                            }
                            layoutDirty = true
                        }
                    }
                }
            }
            NsAndroidRuntime.OP_WIDGET_IMAGE -> {
                if (propId == 1) {
                    rec.lastImageSrc = value
                    val img = rec.view as? ImageView ?: return
                    NsMasonViews.applyImageSrc(img, value)
                    if (rec.hasObjectFitStyle) {
                        NsMasonViews.applyImageObjectFit(img, rec, host.getDensity())
                    }
                    rec.contentDirty = true
                    if (!preDrained) {
                        NsMasonV2Native.nativeMarkDirty(ensureEngine(), nodeId)
                    }
                    layoutDirty = true
                }
            }
            NsAndroidRuntime.OP_WIDGET_INPUT -> NsMasonViews.applyControlStr(rec, propId, value)
        }
    }

    private fun applyStringStyleProp(ptr: Long, rec: NodeRecord, propId: Int, value: String) {
        when (propId) {
            NsAndroidRuntime.STR_PROP_GRID_TEMPLATE_COLUMNS -> {
                NsMasonV2Native.nativeSetStyleStr(ptr, rec.nodeId, NsMasonV2Native.PROP_GRID_TEMPLATE_COLS, value)
                layoutDirty = true
            }
            NsAndroidRuntime.STR_PROP_GRID_TEMPLATE_ROWS -> {
                NsMasonV2Native.nativeSetStyleStr(ptr, rec.nodeId, NsMasonV2Native.PROP_GRID_TEMPLATE_ROWS, value)
                layoutDirty = true
            }
            NsAndroidRuntime.STR_PROP_GRID_COLUMN -> {
                NsMasonV2Native.nativeSetStyleStr(ptr, rec.nodeId, NsMasonV2Native.PROP_GRID_COLUMN, value)
                layoutDirty = true
            }
            NsAndroidRuntime.STR_PROP_GRID_ROW -> {
                NsMasonV2Native.nativeSetStyleStr(ptr, rec.nodeId, NsMasonV2Native.PROP_GRID_ROW_SHORTHAND, value)
                layoutDirty = true
            }
            NsAndroidRuntime.STR_PROP_GRID_AUTO_FLOW -> {
                NsMasonV2Native.nativeSetStyleStr(ptr, rec.nodeId, NsMasonV2Native.PROP_GRID_AUTO_FLOW, value)
                layoutDirty = true
            }
            NsAndroidRuntime.STR_PROP_GRID_AUTO_ROWS -> {
                NsMasonV2Native.nativeSetStyleStr(ptr, rec.nodeId, NsMasonV2Native.PROP_GRID_AUTO_ROWS, value)
                layoutDirty = true
            }
            NsAndroidRuntime.STR_PROP_GRID_AUTO_COLUMNS -> {
                NsMasonV2Native.nativeSetStyleStr(ptr, rec.nodeId, NsMasonV2Native.PROP_GRID_AUTO_COLS, value)
                layoutDirty = true
            }
            NsAndroidRuntime.STR_PROP_BOX_SHADOW -> {
                applyCssDeclaration(ptr, rec, "box-shadow", value)
            }
            NsAndroidRuntime.STR_PROP_BACKGROUND -> {
                applyCssDeclaration(ptr, rec, "background", value)
            }
            NsAndroidRuntime.STR_PROP_BORDER_RADIUS -> {
                applyCssDeclaration(ptr, rec, "border-radius", value)
            }
            NsAndroidRuntime.STR_PROP_BORDER -> {
                applyCssDeclaration(ptr, rec, "border", value)
            }
            STR_PROP_CSS_BLOCK -> {
                applyCssBlock(rec.nodeId, value)
            }
            STR_PROP_GRID_TEMPLATE_AREAS -> {
                NsMasonV2Native.nativeSetStyleStr(ptr, rec.nodeId, NsMasonV2Native.PROP_GRID_TEMPLATE_AREAS, value)
                layoutDirty = true
            }
            STR_PROP_GRID_AREA -> {
                NsMasonV2Native.nativeSetStyleStr(ptr, rec.nodeId, NsMasonV2Native.PROP_GRID_AREA, value)
                layoutDirty = true
            }
            NsAndroidRuntime.STR_PROP_OVERFLOW_X -> {
                val ov = parseOverflow(value)
                NsMasonV2Native.nativeSetStyleI32(ptr, rec.nodeId, NsMasonV2Native.PROP_OVERFLOW_X, ov)
                (rec.view as? NsMasonScrollView)?.let {
                    it.overflowX = value.trim().lowercase(Locale.US)
                    it.enableScrollX = (ov == 3)
                }
                if (ov != 0) {
                    rec.clipFlag = true
                    val v = materializeView(rec, NsMasonV2Native.NODE_CLIPS)
                    v.clipToOutline = true
                    if (v is ViewGroup) {
                        v.clipChildren = true
                        v.clipToPadding = true
                    }
                }
                layoutDirty = true
            }
            NsAndroidRuntime.STR_PROP_OVERFLOW_Y -> {
                val ov = parseOverflow(value)
                NsMasonV2Native.nativeSetStyleI32(ptr, rec.nodeId, NsMasonV2Native.PROP_OVERFLOW_Y, ov)
                (rec.view as? NsMasonScrollView)?.let {
                    it.overflowY = value.trim().lowercase(Locale.US)
                    it.enableScrollY = (ov == 3)
                }
                if (ov != 0) {
                    rec.clipFlag = true
                    val v = materializeView(rec, NsMasonV2Native.NODE_CLIPS)
                    v.clipToOutline = true
                    if (v is ViewGroup) {
                        v.clipChildren = true
                        v.clipToPadding = true
                    }
                }
                layoutDirty = true
            }
        }
    }

    private fun parseOverflow(raw: String): Int = when (raw.trim().lowercase(Locale.US)) {
        "clip" -> 1
        "hidden" -> 2
        "scroll", "auto" -> 3
        else -> 0
    }

    /* ============================================================================
     * NsLayoutOpBackend (1-to-1 pass-through to headless Rust ns-mason-core in dp!)
     * ============================================================================ */

    override fun setStyleF32(nodeId: Int, propId: Int, value: Float, unit: Int, inBatch: Boolean) {
        if (batchPreDrained) return
        if (lookup(nodeId) == null) return
        val ptr = ensureEngine()
        NsMasonV2Native.nativeSetStyleF32(ptr, nodeId, propId, value, unit)
        layoutDirty = true
    }

    override fun setStyleI32(nodeId: Int, propId: Int, value: Int, inBatch: Boolean) {
        val rec = lookup(nodeId) ?: return
        if (!batchPreDrained) {
            val ptr = ensureEngine()
            NsMasonV2Native.nativeSetStyleI32(ptr, nodeId, propId, value)
        }
        if (propId == NsMasonV2Native.PROP_DISPLAY) {
            rec.displayNone = (value == 2)
            rec.view?.visibility = if (rec.displayNone) View.GONE else rec.visibility
        }
        layoutDirty = true
    }

    override fun setStyleEdgesF32(
        nodeId: Int,
        propId: Int,
        value: Float,
        edgeMask: Int,
        inBatch: Boolean,
    ) {
        val rec = lookup(nodeId) ?: return
        val mask = if (edgeMask == 0) NsMasonV2Native.EDGE_ALL else edgeMask
        if (!batchPreDrained) {
            val ptr = ensureEngine()
            val unit = if (value.isNaN()) NsMasonV2Native.UNIT_AUTO else NsMasonV2Native.UNIT_POINTS
            NsMasonV2Native.nativeSetEdgeF32(ptr, nodeId, propId, mask, value, unit)
        }
        if (propId == NsMasonV2Native.PROP_PADDING) {
            val tv = rec.view as? TextView
            if (tv != null) {
                val px = if (value.isFinite() && value > 0f) (value * host.getDensity()).roundToInt() else 0
                val pL = if ((mask and NsMasonV2Native.EDGE_LEFT) != 0) px else tv.paddingLeft
                val pT = if ((mask and NsMasonV2Native.EDGE_TOP) != 0) px else tv.paddingTop
                val pR = if ((mask and NsMasonV2Native.EDGE_RIGHT) != 0) px else tv.paddingRight
                val pB = if ((mask and NsMasonV2Native.EDGE_BOTTOM) != 0) px else tv.paddingBottom
                if (pL != tv.paddingLeft || pT != tv.paddingTop || pR != tv.paddingRight || pB != tv.paddingBottom) {
                    tv.setPadding(pL, pT, pR, pB)
                    rec.contentDirty = true
                }
            }
        }
        layoutDirty = true
    }

    override fun resetStyle(nodeId: Int, inBatch: Boolean) {
        val rec = lookup(nodeId) ?: return
        if (!batchPreDrained) {
            val ptr = ensureEngine()
            NsMasonV2Native.nativeSetStyleI32(ptr, nodeId, NsMasonV2Native.PROP_DISPLAY, 0)
            applyDefaultNodeStyle(ptr, nodeId, rec.widgetOpcode)
        }
        rec.displayNone = false
        rec.zIndex = 0
        rec.transformSpec = null
        rec.pointerEventsNone = false
        rec.textTransform = NsMasonV2Native.TEXT_TRANSFORM_NONE
        rec.hasObjectFitStyle = false
        rec.hasExplicitLineHeight = false
        rec.contentDirty = true
        rec.view?.visibility = rec.visibility
        layoutDirty = true
    }

    /**
     * Handles canonical `NS_OP_LAYOUT_SET_STR` (`0x24`) directly over Rust `ns-mason-core`,
     * accepting canonical `ns_style_prop_t` IDs (`60..88`) identically to Desktop Win32/GTK4.
     */
    override fun setStyleStr(nodeId: Int, propId: Int, value: String, inBatch: Boolean) {
        val rec = lookup(nodeId) ?: return
        val preDrained = batchPreDrained
        when (propId) {
            NsMasonV2Native.PROP_OVERFLOW_X -> {
                val ov = parseOverflow(value)
                if (!preDrained) {
                    NsMasonV2Native.nativeSetStyleI32(ensureEngine(), nodeId, NsMasonV2Native.PROP_OVERFLOW_X, ov)
                }
                (rec.view as? NsMasonScrollView)?.let {
                    it.overflowX = value.trim().lowercase(Locale.US)
                    it.enableScrollX = (ov == 3)
                }
                if (ov != 0) {
                    rec.clipFlag = true
                    val v = materializeView(rec, NsMasonV2Native.NODE_CLIPS, skipNativeFlags = preDrained, deferSimpleBg = inBatch)
                    v.clipToOutline = true
                    if (v is ViewGroup) {
                        v.clipChildren = true
                        v.clipToPadding = true
                    }
                }
                layoutDirty = true
            }
            NsMasonV2Native.PROP_OVERFLOW_Y -> {
                val ov = parseOverflow(value)
                if (!preDrained) {
                    NsMasonV2Native.nativeSetStyleI32(ensureEngine(), nodeId, NsMasonV2Native.PROP_OVERFLOW_Y, ov)
                }
                (rec.view as? NsMasonScrollView)?.let {
                    it.overflowY = value.trim().lowercase(Locale.US)
                    it.enableScrollY = (ov == 3)
                }
                if (ov != 0) {
                    rec.clipFlag = true
                    val v = materializeView(rec, NsMasonV2Native.NODE_CLIPS, skipNativeFlags = preDrained, deferSimpleBg = inBatch)
                    v.clipToOutline = true
                    if (v is ViewGroup) {
                        v.clipChildren = true
                        v.clipToPadding = true
                    }
                }
                layoutDirty = true
            }
            in NsAndroidRuntime.STR_PROP_GRID_TEMPLATE_COLUMNS..STR_PROP_GRID_AREA -> {
                applyStringStyleProp(ensureEngine(), rec, propId, value)
            }
            else -> {
                if (!preDrained) {
                    NsMasonV2Native.nativeSetStyleStr(ensureEngine(), nodeId, propId, value)
                }
                layoutDirty = true
            }
        }
    }

    /**
     * Handles canonical `NS_OP_APPLY_CSS_BLOCK` (`0x25`) directly over Rust `ns-mason-core`,
     * matching Desktop Win32/GTK4 wire behavior.
     */
    override fun applyCssBlockOp(nodeId: Int, cssBlock: String, inBatch: Boolean) {
        applyCssBlock(nodeId, cssBlock)
    }

    override fun computeLayout(rootId: Int, availableWidth: Float, availableHeight: Float) {
        val rec = lookup(rootId) ?: return
        val rootView = materializeView(rec, NsMasonV2Native.NODE_IS_ROOT)
        val d = host.getDensity().coerceAtLeast(1f)
        val wSpec = if (availableWidth.isFinite() && availableWidth > 0f) {
            View.MeasureSpec.makeMeasureSpec((availableWidth * d).roundToInt(), View.MeasureSpec.EXACTLY)
        } else {
            View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
        }
        val hSpec = if (availableHeight.isFinite() && availableHeight > 0f) {
            View.MeasureSpec.makeMeasureSpec((availableHeight * d).roundToInt(), View.MeasureSpec.EXACTLY)
        } else {
            View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
        }
        if (rootView is NsMasonRootLayout) {
            rootView.measure(wSpec, hSpec)
            rootView.layout(rootView.left, rootView.top, rootView.left + rootView.measuredWidth, rootView.top + rootView.measuredHeight)
            flushPendingDirtyRects()
        } else {
            computeAndApplyRootLayout(rootId, wSpec, hSpec, applyNow = true)
        }
    }

    override fun getRect(nodeId: Int): NsRect? {
        val rec = nodes[nodeId] ?: return null
        if (enginePtr != 0L && NsMasonV2Native.nativeGetRect(enginePtr, nodeId, rectScratch)) {
            return NsRect(rectScratch[0], rectScratch[1], rectScratch[2], rectScratch[3])
        }
        return NsRect(rec.rectX, rec.rectY, rec.rectW, rec.rectH)
    }

    override fun writeRectDp(nodeId: Int, outRect: FloatArray): Boolean {
        val rec = nodes[nodeId] ?: return false
        if (enginePtr != 0L && NsMasonV2Native.nativeGetRect(enginePtr, nodeId, outRect)) {
            return true
        }
        outRect[0] = rec.rectX; outRect[1] = rec.rectY; outRect[2] = rec.rectW; outRect[3] = rec.rectH
        return true
    }

    override fun applyFrame(nodeId: Int, x: Float, y: Float, width: Float, height: Float, inBatch: Boolean) {
        val rec = nodes[nodeId] ?: return
        rec.rectX = x; rec.rectY = y; rec.rectW = width; rec.rectH = height
        val ptr = ensureEngine()
        NsMasonV2Native.nativeSetStyleF32(ptr, nodeId, NsMasonV2Native.PROP_WIDTH, width, NsMasonV2Native.UNIT_POINTS)
        NsMasonV2Native.nativeSetStyleF32(ptr, nodeId, NsMasonV2Native.PROP_HEIGHT, height, NsMasonV2Native.UNIT_POINTS)
        val v = rec.view ?: return
        val d = host.getDensity()
        val l = (x * d).roundToInt()
        val t = (y * d).roundToInt()
        val w = (width.coerceAtLeast(0f) * d).roundToInt()
        val h = (height.coerceAtLeast(0f) * d).roundToInt()
        v.measure(
            View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY),
        )
        v.layout(l, t, l + w, t + h)
    }

    /* ============================================================================
     * One-Call-Per-Frame Rust Layout & Flat Dirty-Rect Application
     * ============================================================================ */

    internal fun flushPendingDirtyRects() {
        val count = pendingDirtyCount
        if (count <= 0) return
        val rId = pendingDirtyRootId
        val d = pendingDirtyDensity
        pendingDirtyCount = 0
        pendingDirtyRootId = 0
        val prof = Log.isLoggable(NsAndroidRuntime.PHASE_TAG, Log.DEBUG)
        val t0 = if (prof) System.nanoTime() else 0L
        applyDirtyRects(rId, count, d)
        if (prof) {
            val tEnd = System.nanoTime()
            Log.d(
                NsAndroidRuntime.PHASE_TAG,
                "mason apply(onLayout) dirty=$count applyMs=${String.format(Locale.US, "%.2f", (tEnd - t0) / 1e6)}",
            )
        }
    }

    internal fun computeAndApplyRootLayout(
        rootId: Int,
        widthMeasureSpec: Int,
        heightMeasureSpec: Int,
        applyNow: Boolean = false,
    ): Long {
        val ptr = ensureEngine()
        val d = host.getDensity().coerceAtLeast(1f)
        val wMode = View.MeasureSpec.getMode(widthMeasureSpec)
        val hMode = View.MeasureSpec.getMode(heightMeasureSpec)
        val availW = if (wMode == View.MeasureSpec.UNSPECIFIED) {
            NsMasonV2Native.AVAIL_MAX_CONTENT
        } else {
            View.MeasureSpec.getSize(widthMeasureSpec).toFloat() / d
        }
        val availH = if (hMode == View.MeasureSpec.UNSPECIFIED) {
            NsMasonV2Native.AVAIL_MAX_CONTENT
        } else {
            View.MeasureSpec.getSize(heightMeasureSpec).toFloat() / d
        }

        // Keep Rust CSS viewport basis (`vw`, `vh`, `vmin`, `vmax`, `rem`, DPI) synced
        val vpW = if (availW > 0f && availW.isFinite()) availW else lastViewportW
        val vpH = if (availH > 0f && availH.isFinite()) availH else lastViewportH
        if (vpW.isFinite() && vpH.isFinite() && vpW > 0f && vpH > 0f &&
            (vpW != lastViewportW || vpH != lastViewportH || d != lastViewportDpi)
        ) {
            setViewportBasis(vpW, vpH, 16f, d)
        }

        // Sync visual styles populated via SAB ring (`0x25` APPLY_CSS_BLOCK) before layout/measure
        if (ringVisualsDirty) {
            ringVisualsDirty = false
            for (rec in nodes.values) {
                syncNodeVisualStyle(ptr, rec)
            }
        }

        // Sync any mutated Android LayoutParams / NsDynamicLayoutMeta from cross-backend children
        if (externalViewsByRustId.size > 0) {
            for (ext in externalViewsByRustId.values) {
                if (syncExternalChildStyle(ptr, ext)) layoutDirty = true
            }
        }

        val sizeChanged = rootId != lastRootId || availW != lastRootAvailW || availH != lastRootAvailH
        if (layoutDirty || sizeChanged) {
            // If an earlier speculative measure left unapplied dirty rects, flush them before overwriting rectBuf.
            if (pendingDirtyCount > 0) {
                flushPendingDirtyRects()
            }
            val prof = Log.isLoggable(NsAndroidRuntime.PHASE_TAG, Log.DEBUG)
            val tJni0 = if (prof) System.nanoTime() else 0L
            var dirtyCount = NsMasonV2Native.nativeComputeAndCollect(
                ptr, rootId, availW, availH, rectBuf, rectBufCap, statsInts, this,
            )
            if (dirtyCount > rectBufCap) {
                growRectBuffer(dirtyCount)
                dirtyCount = NsMasonV2Native.nativeComputeAndCollect(
                    ptr, rootId, availW, availH, rectBuf, rectBufCap, statsInts, this,
                )
            }
            val tApply0 = if (prof) System.nanoTime() else 0L
            if (dirtyCount > 0) {
                if (applyNow) {
                    applyDirtyRects(rootId, dirtyCount, d)
                } else {
                    pendingDirtyRootId = rootId
                    pendingDirtyCount = dirtyCount
                    pendingDirtyDensity = d
                }
            }
            if (prof) {
                val tEnd = System.nanoTime()
                Log.d(
                    NsAndroidRuntime.PHASE_TAG,
                    "mason dirty=$dirtyCount rustUs=${statsInts[5]} jniMs=${String.format(Locale.US, "%.2f", (tApply0 - tJni0) / 1e6)} applyMs=${String.format(Locale.US, "%.2f", (tEnd - tApply0) / 1e6)}",
                )
            }
            lastRootId = rootId
            lastRootAvailW = availW
            lastRootAvailH = availH
            layoutDirty = false
        } else if (applyNow && pendingDirtyCount > 0) {
            flushPendingDirtyRects()
        }

        val rootRec = nodes[rootId]
        val wPx: Int
        val hPx: Int
        if (pendingDirtyCount > 0 && NsMasonV2Native.nativeGetRect(ptr, rootId, rectScratch)) {
            if (rootRec != null) {
                rootRec.rectX = rectScratch[0]
                rootRec.rectY = rectScratch[1]
                rootRec.rectW = rectScratch[2]
                rootRec.rectH = rectScratch[3]
            }
            wPx = (rectScratch[2] * d).roundToInt()
            hPx = (rectScratch[3] * d).roundToInt()
        } else {
            wPx = if (rootRec != null) (rootRec.rectW * d).roundToInt() else 0
            hPx = if (rootRec != null) (rootRec.rectH * d).roundToInt() else 0
        }
        lastRootLayoutW = wPx
        lastRootLayoutH = hPx
        return (wPx.toLong() shl 32) or (hPx.toLong() and 0xFFFFFFFFL)
    }

    internal fun ensureRootLaidOut(rootId: Int, actualW: Int, actualH: Int) {
        if (!layoutDirty && rootId == lastRootId && actualW == lastRootLayoutW && actualH == lastRootLayoutH) {
            if (pendingDirtyCount > 0 && pendingDirtyRootId == rootId) {
                flushPendingDirtyRects()
            }
            return
        }
        val wSpec = View.MeasureSpec.makeMeasureSpec(actualW, View.MeasureSpec.EXACTLY)
        val hSpec = View.MeasureSpec.makeMeasureSpec(actualH, View.MeasureSpec.EXACTLY)
        computeAndApplyRootLayout(rootId, wSpec, hSpec, applyNow = true)
    }

    private fun growRectBuffer(needed: Int) {
        var next = rectBufCap
        while (next < needed) next = next shl 1
        rectBuf = ByteBuffer
            .allocateDirect(next * NsMasonV2Native.RECT_STRIDE_BYTES)
            .order(ByteOrder.nativeOrder())
        rectBufCap = next
    }

    private fun applyDirtyRects(rootId: Int, dirtyCount: Int, density: Float) {
        val buf = rectBuf
        val ptr = enginePtr
        touchedScrollNodes.clear()
        touchedZParents.clear()
        var lastInsParent: ViewGroup? = null
        var lastInsLogicalParentId = 0
        var lastInsChildIdx = -1
        var lastInsSiblingPos = -1
        var lastFlatParentId = 0
        var lastParentRec: NodeRecord? = null
        var lastTargetParent: ViewGroup? = null
        isApplyingLayout = true
        try {
            var off = 0
            for (i in 0 until dirtyCount) {
                val nodeId = buf.getInt(off)
                val flatParentId = buf.getInt(off + 4)
                val x = buf.getFloat(off + 8)
                val y = buf.getFloat(off + 12)
                val w = buf.getFloat(off + 16)
                val h = buf.getFloat(off + 20)
                val flatX = buf.getFloat(off + 24)
                val flatY = buf.getFloat(off + 28)
                val flags = buf.getInt(off + 32)
                off += NsMasonV2Native.RECT_STRIDE_BYTES

                val ext = if (nodeId >= EXTERNAL_ID_BASE) externalViewsByRustId[nodeId] else null
                val rec = if (ext == null) nodes[nodeId] else null
                val prevFlatParentId = rec?.flatParentId ?: 0
                if (rec != null) {
                    rec.rectX = x
                    rec.rectY = y
                    rec.rectW = w
                    rec.rectH = h
                    rec.flatParentId = flatParentId
                    rec.flatX = flatX
                    rec.flatY = flatY
                    rec.rectFlags = flags
                    rec.hasNativeLayout = true
                    val collapsed = (flags and NsMasonV2Native.RECT_COLLAPSED) != 0
                    if (rec.displayNone != collapsed) {
                        rec.displayNone = collapsed
                        syncCollapsedVisibility(rec, collapsed)
                    }
                }

                // Layout-only flattened node: zero Android View created or attached!
                if ((flags and NsMasonV2Native.RECT_FLATTENED) != 0) {
                    continue
                }

                val view = ext?.view ?: rec?.let { r ->
                    r.view ?: materializeView(
                        r,
                        NsMasonV2Native.NODE_CLIPS,
                        skipNativeFlags = true,
                        deferSimpleBg = false,
                        forceContainer = r.widgetOpcode == NsAndroidRuntime.OP_WIDGET_VIEW && r.children.isNotEmpty(),
                    ).also { v ->
                        r.clipFlag = true
                        v.clipToOutline = true
                        if (v is ViewGroup) {
                            v.clipChildren = true
                            v.clipToPadding = true
                        }
                    }
                } ?: continue
                if (nodeId == rootId) {
                    // Root itself is measured & positioned by its Android host parent (FrameLayout / NsStandardBackend)
                    if (scrollViewCount > 0 && view is NsMasonScrollView) {
                        touchedScrollNodes.add(view)
                    }
                    rec?.transformSpec?.let { NsMasonViews.applyViewTransform(view, it, density) }
                    continue
                }

                // Fast path for steady-state resize/relayout: view is already attached under its
                // unchanged flatParentId, so skip nodes[flatParentId] + resolveRealParentContainer.
                val parentRec: NodeRecord?
                val targetParent: ViewGroup
                val reparented: Boolean
                val existingParent = view.parent
                if (rec != null && prevFlatParentId == flatParentId && flatParentId != 0 && existingParent is ViewGroup) {
                    parentRec = if (scrollViewCount > 0) nodes[flatParentId] else null
                    targetParent = existingParent
                    reparented = false
                } else {
                    // Resolve nearest real native ancestor ViewGroup (skipping any flattened intermediates!)
                    if (flatParentId == lastFlatParentId && lastTargetParent != null) {
                        parentRec = lastParentRec
                        targetParent = lastTargetParent!!
                    } else {
                        parentRec = nodes[flatParentId]
                        val resolved = resolveRealParentContainer(parentRec) ?: continue
                        lastFlatParentId = flatParentId
                        lastParentRec = parentRec
                        lastTargetParent = resolved
                        targetParent = resolved
                    }
                    reparented = existingParent !== targetParent
                }
                if (reparented) {
                    val oldParent = existingParent as? ViewGroup
                    if (oldParent != null) {
                        if (oldParent is NsMasonRootLayout) {
                            oldParent.removeViewInLayout(view)
                        } else {
                            oldParent.removeView(view)
                        }
                    }
                    var insertIdx = -1
                    if (targetParent.childCount > 0 && rec != null) {
                        val logParentId = rec.parentId
                        val logParent = if (logParentId != 0) nodes[logParentId] else null
                        val siblings = logParent?.children
                        if (siblings != null) {
                            if (targetParent === lastInsParent &&
                                logParentId == lastInsLogicalParentId &&
                                lastInsSiblingPos + 1 < siblings.size &&
                                siblings[lastInsSiblingPos + 1] == nodeId
                            ) {
                                insertIdx = lastInsChildIdx + 1
                                lastInsChildIdx = insertIdx
                                lastInsSiblingPos++
                            } else {
                                val pos = siblings.indexOf(nodeId)
                                if (pos >= 0 && pos + 1 < siblings.size) {
                                    val anchor = findFirstAttachedView(siblings, pos + 1, targetParent)
                                    if (anchor != null) {
                                        val anchorIdx = targetParent.indexOfChild(anchor)
                                        if (anchorIdx >= 0) {
                                            insertIdx = anchorIdx
                                            lastInsParent = targetParent
                                            lastInsLogicalParentId = logParentId
                                            lastInsChildIdx = insertIdx
                                            lastInsSiblingPos = pos
                                        }
                                    }
                                }
                            }
                        }
                    }
                    if (targetParent is NsMasonRootLayout) {
                        targetParent.fastAddChild(view, insertIdx)
                    } else if (insertIdx >= 0 && insertIdx <= targetParent.childCount) {
                        targetParent.addView(view, insertIdx)
                    } else {
                        targetParent.addView(view)
                    }
                }

                val lPx = (flatX * density).roundToInt()
                val tPx = (flatY * density).roundToInt()
                val rPx = ((flatX + w) * density).roundToInt()
                val bPx = ((flatY + h) * density).roundToInt()
                val wPx = (rPx - lPx).coerceAtLeast(0)
                val hPx = (bPx - tPx).coerceAtLeast(0)

                // Disable parent clipChildren ONLY when a child actually paints outside its own
                // bounds (outer box-shadow or negative inset) and the parent is NOT clipping (`overflow: hidden`).
                if (targetParent is NsMasonRootLayout &&
                    ((rec != null && rec.hasOuterBoxShadow) || lPx < 0 || tPx < 0)
                ) {
                    val pRec = parentRec ?: nodes[flatParentId]
                    if (pRec == null || !pRec.clipFlag) {
                        targetParent.disableClipChildrenForOverflow()
                    }
                }

                // Non-root NsMasonRootLayout and plain View leaves have their exact size resolved
                // by Rust; their onMeasure() is a pure no-op setMeasuredDimension(), so calling
                // layout() directly avoids 1,000+ redundant View.measure() + mMeasureCache passes.
                val needMeasure = if (rec != null) {
                    if (view is NsMasonRootLayout || view.javaClass == View::class.java) {
                        false
                    } else if (view is TextView && view.javaClass == TextView::class.java) {
                        val lay = view.layout
                        val innerW = (wPx - view.compoundPaddingLeft - view.compoundPaddingRight).coerceAtLeast(0)
                        reparented ||
                            rec.contentDirty ||
                            lay == null ||
                            rec.lastMeasuredW != wPx ||
                            rec.lastMeasuredH != hPx ||
                            lay.width != innerW
                    } else {
                        reparented || rec.contentDirty || wPx != rec.lastMeasuredW || hPx != rec.lastMeasuredH
                    }
                } else {
                    true
                }

                if (needMeasure) {
                    view.measure(
                        View.MeasureSpec.makeMeasureSpec(wPx, View.MeasureSpec.EXACTLY),
                        View.MeasureSpec.makeMeasureSpec(hPx, View.MeasureSpec.EXACTLY),
                    )
                    if (rec != null) {
                        rec.lastMeasuredW = wPx
                        rec.lastMeasuredH = hPx
                        rec.contentDirty = false
                    }
                }

                if (!reparented &&
                    !needMeasure &&
                    view is NsMasonRootLayout &&
                    view.childCount > 0 &&
                    view.width == wPx &&
                    view.height == hPx
                ) {
                    val dx = lPx - view.left
                    val dy = tPx - view.top
                    if (dx != 0) view.offsetLeftAndRight(dx)
                    if (dy != 0) view.offsetTopAndBottom(dy)
                } else if (reparented ||
                    needMeasure ||
                    view.left != lPx ||
                    view.top != tPx ||
                    view.right != lPx + wPx ||
                    view.bottom != tPx + hPx
                ) {
                    view.layout(lPx, tPx, lPx + wPx, tPx + hPx)
                }

                // Re-resolve size-dependent CSS transform-origin/% translate and image object-position
                if (rec != null) {
                    rec.transformSpec?.let { NsMasonViews.applyViewTransform(view, it, density) }
                    if (rec.hasObjectFitStyle && view is ImageView) {
                        NsMasonViews.applyImageObjectFit(view, rec, density)
                    }
                    if ((rec.zIndex != 0 || (reparented && parentRec?.hasZIndexChildren == true)) &&
                        flatParentId != 0 &&
                        !touchedZParents.contains(flatParentId)
                    ) {
                        touchedZParents.add(flatParentId)
                    }
                }

                // Track scrollable content extents for any scroll ancestor
                if (scrollViewCount > 0) {
                    val scrollParent = parentRec?.view as? NsMasonScrollView
                    if (scrollParent != null && !touchedScrollNodes.contains(scrollParent)) {
                        touchedScrollNodes.add(scrollParent)
                    }
                    if (view is NsMasonScrollView && !touchedScrollNodes.contains(view)) {
                        touchedScrollNodes.add(view)
                    }
                }
            }

            // Apply Rust z-index sorted child draw order to affected parent containers
            if (ptr != 0L && touchedZParents.isNotEmpty()) {
                for (i in 0 until touchedZParents.size) {
                    syncParentPaintOrder(ptr, touchedZParents[i])
                }
            }

            // Update ScrollView content host sizes from actual Rust-laid-out children
            for (i in 0 until touchedScrollNodes.size) {
                val sv = touchedScrollNodes[i]
                var maxR = 0
                var maxB = 0
                val hostGroup = sv.contentHost
                for (c in 0 until hostGroup.childCount) {
                    val child = hostGroup.getChildAt(c)
                    if (child.visibility == View.GONE) continue
                    maxR = max(maxR, child.right)
                    maxB = max(maxB, child.bottom)
                }
                sv.updateContentBoundsPx(maxR, maxB)
                val rec = nodes[sv.nodeId]
                if (rec != null) {
                    sv.syncContentSizeNow(rec.rectW, rec.rectH, density)
                }
            }
        } finally {
            isApplyingLayout = false
        }
    }

    private fun syncCollapsedVisibility(rec: NodeRecord, collapsed: Boolean) {
        val v = rec.view
        if (v != null) {
            val targetVis = if (collapsed || rec.displayNone) View.GONE else rec.visibility
            if (v.visibility != targetVis) {
                v.visibility = targetVis
            }
            return
        }
        // Flattened layout-only container (`rec.view == null`): propagate GONE/restore to direct
        // materialized descendants & external views (which were hoisted to an ancestor ViewGroup).
        for (i in 0 until rec.children.size) {
            val childId = rec.children[i]
            val ext = if (childId >= EXTERNAL_ID_BASE) externalViewsByRustId[childId] else null
            if (ext != null) {
                val targetVis = if (collapsed) View.GONE else View.VISIBLE
                if (ext.view.visibility != targetVis) {
                    ext.view.visibility = targetVis
                }
            } else {
                nodes[childId]?.let { childRec ->
                    syncCollapsedVisibility(childRec, collapsed || childRec.displayNone)
                }
            }
        }
    }

    private fun resolveRealParentContainer(parentRec: NodeRecord?): ViewGroup? {
        if (parentRec == null) return null
        val parentView = parentRec.view ?: materializeView(
            parentRec,
            NsMasonV2Native.NODE_CLIPS,
            skipNativeFlags = true,
            deferSimpleBg = false,
            forceContainer = true,
        ).also { v ->
            parentRec.clipFlag = true
            v.clipToOutline = true
            if (v is ViewGroup) {
                v.clipChildren = true
                v.clipToPadding = true
            }
        }
        return when (parentView) {
            is NsMasonScrollView -> parentView.contentHost
            is ViewGroup -> parentView
            else -> upgradeLeafViewToContainer(parentRec)
        }
    }

    private fun findFirstAttachedView(siblings: List<Int>, startPos: Int, targetParent: ViewGroup): View? {
        for (k in startPos until siblings.size) {
            val sid = siblings[k]
            val srec = nodes[sid]
            if (srec != null) {
                val sv = srec.view
                if (sv != null) {
                    if (sv.parent === targetParent) return sv
                } else if (srec.children.isNotEmpty()) {
                    findFirstAttachedView(srec.children, 0, targetParent)?.let { return it }
                }
            } else if (sid >= EXTERNAL_ID_BASE) {
                val ev = externalViewsByRustId[sid]?.view
                if (ev != null && ev.parent === targetParent) return ev
            }
        }
        return null
    }

    internal fun findNodeIdForView(parentNodeId: Int, target: View): Int {
        val parentRec = nodes[parentNodeId] ?: return View.NO_ID
        val found = findNodeIdInSubtree(parentRec.children, target)
        if (found != View.NO_ID) return found
        for (rec in nodes.values) {
            if (rec.view === target) return rec.nodeId
        }
        return externalIdByView[target] ?: View.NO_ID
    }

    private fun findNodeIdInSubtree(children: List<Int>, target: View): Int {
        for (i in 0 until children.size) {
            val cid = children[i]
            val crec = nodes[cid]
            if (crec != null) {
                val cv = crec.view
                if (cv === target) return cid
                if (cv == null && crec.children.isNotEmpty()) {
                    val nested = findNodeIdInSubtree(crec.children, target)
                    if (nested != View.NO_ID) return nested
                }
            } else if (cid >= EXTERNAL_ID_BASE) {
                val ev = externalViewsByRustId[cid]?.view
                if (ev === target) return cid
            }
        }
        return View.NO_ID
    }

    private fun getCachedSingleLineHeight(paint: android.text.TextPaint): Int {
        val tf = paint.typeface
        val szBits = paint.textSize.toRawBits()
        for (i in 0 until fmCacheCount) {
            if (fmCacheSizeBits[i] == szBits && fmCacheTypeface[i] === tf) {
                return fmCacheLineH[i]
            }
        }
        paint.getFontMetricsInt(fmScratch)
        val lineH = (fmScratch.descent - fmScratch.ascent).coerceAtLeast(1)
        val slot = if (fmCacheCount < fmCacheSizeBits.size) {
            fmCacheCount++
        } else {
            val s = fmCacheNextSlot
            fmCacheNextSlot = (s + 1) and 7
            s
        }
        fmCacheTypeface[slot] = tf
        fmCacheSizeBits[slot] = szBits
        fmCacheLineH[slot] = lineH
        return lineH
    }

    /* ============================================================================
     * Native Leaf & External Cross-Backend Measurement (Called by Rust on Cache Miss)
     * ============================================================================ */

    override fun measureNode(
        nodeId: Int,
        knownWidth: Float,
        knownHeight: Float,
        availableWidth: Float,
        availableHeight: Float,
    ): Long {
        val ext = if (nodeId >= EXTERNAL_ID_BASE) externalViewsByRustId[nodeId] else null
        val rec = if (ext == null) nodes[nodeId] else null
        val view = ext?.view ?: rec?.view ?: return NsMasonV2Native.packMeasureSize(0f, 0f)

        val d = host.getDensity().coerceAtLeast(1f)

        // Fast paths for real Android TextView:
        //  A) Reuse intact TextView.layout on Taffy's cross-axis follow-up probe (zero StaticLayout rebuild)
        //  B) Direct TextPaint advance + FontMetricsInt for single-line ASCII & CSS Grid MinContent
        if (rec != null && view is TextView && view.javaClass == TextView::class.java) {
            val fast = tryMeasureTextViewFast(rec, view, knownWidth, knownHeight, availableWidth, d)
            if (fast != Long.MIN_VALUE) {
                return fast
            }
        }

        val wSpec = toMeasureSpec(knownWidth, availableWidth, d)
        val hSpec = toMeasureSpec(knownHeight, availableHeight, d)
        view.measure(wSpec, hSpec)
        val mw = view.measuredWidth
        val mh = view.measuredHeight
        // Speculative Taffy probes (especially AVAIL_MIN_CONTENT / AT_MOST) mutate view.mLayout
        // and measured dimensions; NEVER clear rec.contentDirty or record probe sizes into
        // rec.lastMeasuredW/H. Invalidate cached exact dimensions so applyDirtyRects() always
        // performs the authoritative EXACTLY measure pass and owns rec.lastMeasuredW/H + contentDirty.
        if (rec != null) {
            rec.lastMeasuredW = -1
            rec.lastMeasuredH = -1
        }
        val wDp = if (knownWidth >= 0f && knownWidth.isFinite()) {
            knownWidth
        } else if (availableWidth >= 0f && availableWidth.isFinite() && mw >= (availableWidth * d).roundToInt()) {
            availableWidth
        } else {
            mw.toFloat() / d
        }
        val hDp = if (knownHeight >= 0f && knownHeight.isFinite()) {
            knownHeight
        } else {
            mh.toFloat() / d
        }
        return NsMasonV2Native.packMeasureSize(wDp, hDp)
    }

    private fun isSimpleSingleLineAscii(cs: CharSequence): Boolean {
        val len = cs.length
        for (i in 0 until len) {
            val c = cs[i].code
            if (c < 0x20 || c > 0x7E) return false
        }
        return true
    }

    private fun tryMeasureTextViewFast(
        rec: NodeRecord,
        tv: TextView,
        knownWidth: Float,
        knownHeight: Float,
        availableWidth: Float,
        d: Float,
    ): Long {
        // Fast Path A: reuse intact TextView.layout from an earlier pass at exact same width
        // (skip if previous pass ellipsized, e.g. from Taffy AVAIL_MIN_CONTENT 1px probe!)
        val lay = tv.layout
        if (lay != null && !rec.contentDirty && rec.lastMeasuredW >= 0 && rec.lastMeasuredH >= 0 &&
            (lay.lineCount <= 0 || lay.getEllipsisCount(0) == 0)
        ) {
            val padH = tv.compoundPaddingLeft + tv.compoundPaddingRight
            val innerW = (rec.lastMeasuredW - padH).coerceAtLeast(0)
            if (lay.width == innerW && knownWidth < 0f && availableWidth >= 0f && availableWidth.isFinite()) {
                val availWPx = (availableWidth * d).roundToInt()
                if (availWPx == rec.lastMeasuredW) {
                    val exactWPx = when {
                        lay.lineCount <= 0 -> padH.coerceAtMost(availWPx)
                        lay.lineCount == 1 -> (ceil(lay.getLineWidth(0)).toInt() + padH).coerceAtMost(availWPx)
                        else -> availWPx
                    }
                    val wDp = if (exactWPx >= availWPx) availableWidth else exactWPx.toFloat() / d
                    val hDp = if (knownHeight >= 0f && knownHeight.isFinite()) {
                        knownHeight
                    } else {
                        rec.lastMeasuredH.toFloat() / d
                    }
                    return NsMasonV2Native.packMeasureSize(wDp, hDp)
                }
            }
        }

        // Fast Path B: single-line pure-ASCII TextPaint measurement (zero TextView.measure / StaticLayout)
        if (rec.formattedSpannable != null ||
            rec.hasExplicitLineHeight ||
            tv.lineSpacingExtra != 0f ||
            tv.lineSpacingMultiplier != 1f ||
            abs(tv.letterSpacing) > 1e-4f ||
            tv.maxLines != Int.MAX_VALUE
        ) {
            return Long.MIN_VALUE
        }
        val text = tv.text ?: ""
        if (!isSimpleSingleLineAscii(text)) {
            return Long.MIN_VALUE
        }

        val paint = tv.paint
        val padH = tv.compoundPaddingLeft + tv.compoundPaddingRight
        val padV = tv.compoundPaddingTop + tv.compoundPaddingBottom
        val singleLineH = getCachedSingleLineHeight(paint) + padV
        val len = text.length
        val hDp = if (knownHeight >= 0f && knownHeight.isFinite()) {
            knownHeight
        } else {
            singleLineH.toFloat() / d
        }

        if (knownWidth < 0f && availableWidth == NsMasonV2Native.AVAIL_MIN_CONTENT) {
            var maxWordW = 0f
            var start = 0
            while (start < len) {
                while (start < len && text[start] == ' ') start++
                if (start >= len) break
                var end = start + 1
                while (end < len && text[end] != ' ') end++
                val w = paint.measureText(text, start, end)
                if (w > maxWordW) maxWordW = w
                start = end
            }
            val minWPx = ceil(maxWordW).toInt() + padH
            return NsMasonV2Native.packMeasureSize(minWPx.toFloat() / d, hDp)
        }

        val boldSlack = if (tv.typeface?.isBold == true) 2 else 0
        val rawW = if (len == 0) 0 else ceil(paint.measureText(text, 0, len)).toInt() + boldSlack
        if (knownWidth >= 0f && knownWidth.isFinite()) {
            val knownWPx = (knownWidth * d).roundToInt()
            if (rawW <= (knownWPx - padH).coerceAtLeast(0)) {
                return NsMasonV2Native.packMeasureSize(knownWidth, hDp)
            }
            return Long.MIN_VALUE
        }
        if (availableWidth < 0f || !availableWidth.isFinite()) {
            return NsMasonV2Native.packMeasureSize((rawW + padH).toFloat() / d, hDp)
        }
        val availWPx = (availableWidth * d).roundToInt()
        if (rawW <= (availWPx - padH).coerceAtLeast(0)) {
            val wPx = rawW + padH
            val wDp = if (wPx >= availWPx) availableWidth else wPx.toFloat() / d
            return NsMasonV2Native.packMeasureSize(wDp, hDp)
        }
        return Long.MIN_VALUE
    }

    private fun toMeasureSpec(knownDp: Float, availDp: Float, density: Float): Int = when {
        knownDp >= 0f && knownDp.isFinite() ->
            View.MeasureSpec.makeMeasureSpec((knownDp * density).roundToInt(), View.MeasureSpec.EXACTLY)
        availDp >= 0f && availDp.isFinite() ->
            View.MeasureSpec.makeMeasureSpec((availDp * density).roundToInt(), View.MeasureSpec.AT_MOST)
        availDp == NsMasonV2Native.AVAIL_MIN_CONTENT ->
            View.MeasureSpec.makeMeasureSpec(1, View.MeasureSpec.AT_MOST)
        else ->
            View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
    }

    private fun syncExternalChildStyle(ptr: Long, ext: ExternalChildRecord): Boolean {
        val view = ext.view
        val lp = view.layoutParams
        val w = lp?.width ?: ViewGroup.LayoutParams.WRAP_CONTENT
        val h = lp?.height ?: ViewGroup.LayoutParams.WRAP_CONTENT
        val minW = view.minimumWidth.coerceAtLeast(0)
        val minH = view.minimumHeight.coerceAtLeast(0)
        val mlp = lp as? ViewGroup.MarginLayoutParams
        val ml = mlp?.leftMargin ?: 0
        val mt = mlp?.topMargin ?: 0
        val mr = mlp?.rightMargin ?: 0
        val mb = mlp?.bottomMargin ?: 0
        val vis = view.visibility
        val dynMeta = view.getTag(NsDynamicWidgetBackend.TAG_KEY_DYNAMIC_LAYOUT_META) as? NsDynamicLayoutMeta
        val metaVer = dynMeta?.version ?: -1

        if (w == ext.lastLpW && h == ext.lastLpH && minW == ext.lastMinW && minH == ext.lastMinH &&
            ml == ext.lastML && mt == ext.lastMT && mr == ext.lastMR && mb == ext.lastMB &&
            vis == ext.lastVis && metaVer == ext.lastMetaVersion
        ) {
            return false
        }
        ext.lastLpW = w; ext.lastLpH = h; ext.lastMinW = minW; ext.lastMinH = minH
        ext.lastML = ml; ext.lastMT = mt; ext.lastMR = mr; ext.lastMB = mb
        ext.lastVis = vis; ext.lastMetaVersion = metaVer

        val d = host.getDensity().coerceAtLeast(1f)
        val id = ext.rustId
        NsMasonV2Native.nativeSetStyleI32(ptr, id, NsMasonV2Native.PROP_DISPLAY, if (vis == View.GONE) 2 else 1)

        when {
            w == ViewGroup.LayoutParams.MATCH_PARENT ->
                NsMasonV2Native.nativeSetStyleF32(ptr, id, NsMasonV2Native.PROP_WIDTH, 100f, NsMasonV2Native.UNIT_PERCENT)
            w > 0 ->
                NsMasonV2Native.nativeSetStyleF32(ptr, id, NsMasonV2Native.PROP_WIDTH, w / d, NsMasonV2Native.UNIT_POINTS)
            else ->
                NsMasonV2Native.nativeSetStyleF32(ptr, id, NsMasonV2Native.PROP_WIDTH, Float.NaN, NsMasonV2Native.UNIT_AUTO)
        }
        when {
            h == ViewGroup.LayoutParams.MATCH_PARENT -> {
                NsMasonV2Native.nativeSetStyleF32(ptr, id, NsMasonV2Native.PROP_HEIGHT, 100f, NsMasonV2Native.UNIT_PERCENT)
                NsMasonV2Native.nativeSetStyleF32(ptr, id, NsMasonV2Native.PROP_FLEX_GROW, 1f, NsMasonV2Native.UNIT_POINTS)
            }
            h > 0 -> {
                NsMasonV2Native.nativeSetStyleF32(ptr, id, NsMasonV2Native.PROP_HEIGHT, h / d, NsMasonV2Native.UNIT_POINTS)
                NsMasonV2Native.nativeSetStyleF32(ptr, id, NsMasonV2Native.PROP_FLEX_GROW, 0f, NsMasonV2Native.UNIT_POINTS)
            }
            else -> {
                NsMasonV2Native.nativeSetStyleF32(ptr, id, NsMasonV2Native.PROP_HEIGHT, Float.NaN, NsMasonV2Native.UNIT_AUTO)
                NsMasonV2Native.nativeSetStyleF32(ptr, id, NsMasonV2Native.PROP_FLEX_GROW, 0f, NsMasonV2Native.UNIT_POINTS)
            }
        }
        val isFillW = w == ViewGroup.LayoutParams.MATCH_PARENT
        val isFillH = h == ViewGroup.LayoutParams.MATCH_PARENT ||
            (dynMeta != null && dynMeta.hasFlexItem && dynMeta.flexGrow > 0f)
        NsMasonV2Native.nativeSetStyleF32(
            ptr, id, NsMasonV2Native.PROP_MIN_WIDTH,
            if (minW > 0) minW / d else if (isFillW) 0f else Float.NaN,
            if (minW > 0 || isFillW) NsMasonV2Native.UNIT_POINTS else NsMasonV2Native.UNIT_AUTO,
        )
        NsMasonV2Native.nativeSetStyleF32(
            ptr, id, NsMasonV2Native.PROP_MIN_HEIGHT,
            if (minH > 0) minH / d else if (isFillH) 0f else Float.NaN,
            if (minH > 0 || isFillH) NsMasonV2Native.UNIT_POINTS else NsMasonV2Native.UNIT_AUTO,
        )
        NsMasonV2Native.nativeSetEdgeF32(ptr, id, NsMasonV2Native.PROP_MARGIN, NsMasonV2Native.EDGE_LEFT, ml / d, NsMasonV2Native.UNIT_POINTS)
        NsMasonV2Native.nativeSetEdgeF32(ptr, id, NsMasonV2Native.PROP_MARGIN, NsMasonV2Native.EDGE_TOP, mt / d, NsMasonV2Native.UNIT_POINTS)
        NsMasonV2Native.nativeSetEdgeF32(ptr, id, NsMasonV2Native.PROP_MARGIN, NsMasonV2Native.EDGE_RIGHT, mr / d, NsMasonV2Native.UNIT_POINTS)
        NsMasonV2Native.nativeSetEdgeF32(ptr, id, NsMasonV2Native.PROP_MARGIN, NsMasonV2Native.EDGE_BOTTOM, mb / d, NsMasonV2Native.UNIT_POINTS)

        if (dynMeta != null) {
            NsMasonV2Native.nativeSetStyleI32(
                ptr, id, NsMasonV2Native.PROP_POSITION_TYPE,
                if (dynMeta.positionAbsolute) 1 else 0,
            )
            syncInsetEdge(ptr, id, NsMasonV2Native.EDGE_LEFT, dynMeta.insetLeftPx, d)
            syncInsetEdge(ptr, id, NsMasonV2Native.EDGE_TOP, dynMeta.insetTopPx, d)
            syncInsetEdge(ptr, id, NsMasonV2Native.EDGE_RIGHT, dynMeta.insetRightPx, d)
            syncInsetEdge(ptr, id, NsMasonV2Native.EDGE_BOTTOM, dynMeta.insetBottomPx, d)
            if (dynMeta.hasFlexItem) {
                NsMasonV2Native.nativeSetStyleF32(ptr, id, NsMasonV2Native.PROP_FLEX_GROW, dynMeta.flexGrow, NsMasonV2Native.UNIT_POINTS)
                NsMasonV2Native.nativeSetStyleF32(ptr, id, NsMasonV2Native.PROP_FLEX_SHRINK, dynMeta.flexShrink, NsMasonV2Native.UNIT_POINTS)
            }
        }
        NsMasonV2Native.nativeMarkDirty(ptr, id)
        return true
    }

    private fun syncInsetEdge(ptr: Long, id: Int, edgeMask: Int, px: Int, density: Float) {
        if (px != Int.MIN_VALUE) {
            NsMasonV2Native.nativeSetEdgeF32(ptr, id, NsMasonV2Native.PROP_INSET, edgeMask, px / density, NsMasonV2Native.UNIT_POINTS)
        } else {
            NsMasonV2Native.nativeSetEdgeF32(ptr, id, NsMasonV2Native.PROP_INSET, edgeMask, Float.NaN, NsMasonV2Native.UNIT_AUTO)
        }
    }

    /* ============================================================================
     * Verification & Diagnostics
     * ============================================================================ */

    override fun verifyRenderedNodes(): NsBackendVerifyResult {
        var hasView = false
        var hasText = false
        var anyImage = false
        var hasImage = false
        for (rec in nodes.values) {
            val r = getRect(rec.nodeId) ?: NsRect(rec.rectX, rec.rectY, rec.rectW, rec.rectH)
            if (!r.x.isFinite() || !r.y.isFinite() || !r.width.isFinite() || !r.height.isFinite()) {
                return NsBackendVerifyResult(valid = false)
            }
            if (r.width < 0f || r.height < 0f) {
                return NsBackendVerifyResult(valid = false)
            }
            if (rec.displayNone || rec.visibility == View.GONE || (r.width <= 0f && r.height <= 0f)) {
                continue
            }
            if (r.width <= 0f || r.height <= 0f) {
                return NsBackendVerifyResult(valid = false)
            }
            when (rec.widgetOpcode) {
                NsAndroidRuntime.OP_WIDGET_VIEW,
                NsAndroidRuntime.OP_WIDGET_SCROLL,
                NsAndroidRuntime.OP_WIDGET_INPUT,
                NsAndroidRuntime.OP_WIDGET_SWITCH,
                NsAndroidRuntime.OP_WIDGET_SLIDER -> hasView = true
                NsAndroidRuntime.OP_WIDGET_BUTTON -> {
                    hasView = true
                    if (!rec.lastText.isNullOrEmpty()) hasText = true
                }
                NsAndroidRuntime.OP_WIDGET_TEXT -> hasText = hasText || !rec.lastText.isNullOrEmpty()
                NsAndroidRuntime.OP_WIDGET_IMAGE -> {
                    anyImage = true
                    hasImage = hasImage || !rec.lastImageSrc.isNullOrEmpty()
                }
            }
        }
        return NsBackendVerifyResult(valid = true, hasView = hasView, hasText = hasText, anyImage = anyImage, hasImage = hasImage)
    }

    override fun collectNodeSnapshots(out: MutableList<NsNodeSnapshot>) {
        val sentinel = getFlattenableSentinel()
        for (rec in nodes.values) {
            val v = rec.view ?: sentinel
            val isFlattened = rec.view == null
            val extraJson = when {
                v is NsMasonScrollView ->
                    "\"scroll\":{\"scrollY\":${v.scrollY},\"contentHeight\":${v.scrollContentHeightPx}," +
                        "\"enableScrollY\":${v.enableScrollY},\"overflowX\":\"${v.overflowX}\",\"overflowY\":\"${v.overflowY}\"}"
                isFlattened -> "\"flattened\":true,\"flatParentId\":${rec.flatParentId}"
                else -> null
            }
            val extraLog = when {
                v is NsMasonScrollView ->
                    " scroll=(y=${v.scrollY},contentH=${v.scrollContentHeightPx},enY=${v.enableScrollY})"
                isFlattened -> " flattened(parent=${rec.flatParentId})"
                else -> null
            }
            out.add(
                NsNodeSnapshot(
                    nodeId = rec.nodeId,
                    backendName = backendName,
                    widgetOpcode = rec.widgetOpcode,
                    view = v,
                    rect = getRect(rec.nodeId) ?: NsRect(rec.rectX, rec.rectY, rec.rectW, rec.rectH),
                    text = rec.lastText,
                    src = rec.lastImageSrc,
                    extraJson = extraJson,
                    extraLogInfo = extraLog,
                ),
            )
        }
    }
}
