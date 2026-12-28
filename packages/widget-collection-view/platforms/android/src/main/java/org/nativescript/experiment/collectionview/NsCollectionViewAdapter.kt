package org.nativescript.experiment.collectionview

import android.graphics.Rect
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import org.json.JSONArray
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.CompiledTemplate
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.CompiledViewHolder
import java.util.Locale
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Spacing `RecyclerView.ItemDecoration` supporting vertical & horizontal linear lists
 * as well as multi-column grids (including full-width section headers via `SpanSizeLookup`).
 */
internal class NsCollectionItemDecoration : RecyclerView.ItemDecoration() {
    var spacingPx: Int = 0

    override fun getItemOffsets(
        outRect: Rect,
        view: View,
        parent: RecyclerView,
        state: RecyclerView.State,
    ) {
        val gap = spacingPx
        if (gap <= 0) {
            outRect.set(0, 0, 0, 0)
            return
        }
        val position = parent.getChildAdapterPosition(view)
        if (position == RecyclerView.NO_POSITION) return
        val lm = parent.layoutManager ?: return

        if (lm is GridLayoutManager) {
            val spanCount = lm.spanCount.coerceAtLeast(1)
            val lp = view.layoutParams as? GridLayoutManager.LayoutParams
            val spanSize = lp?.spanSize ?: lm.spanSizeLookup.getSpanSize(position)
            val spanIndex = lp?.spanIndex ?: lm.spanSizeLookup.getSpanIndex(position, spanCount)

            val groupIndex = lm.spanSizeLookup.getSpanGroupIndex(position, spanCount)

            if (lm.orientation == RecyclerView.VERTICAL) {
                if (spanSize >= spanCount) {
                    outRect.left = 0
                    outRect.right = 0
                } else {
                    outRect.left = spanIndex * gap / spanCount
                    outRect.right = gap - (spanIndex + spanSize) * gap / spanCount
                }
                outRect.top = if (groupIndex > 0) gap else 0
                outRect.bottom = 0
            } else {
                if (spanSize >= spanCount) {
                    outRect.top = 0
                    outRect.bottom = 0
                } else {
                    outRect.top = spanIndex * gap / spanCount
                    outRect.bottom = gap - (spanIndex + spanSize) * gap / spanCount
                }
                outRect.left = if (groupIndex > 0) gap else 0
                outRect.right = 0
            }
        } else if (lm is LinearLayoutManager) {
            if (lm.orientation == RecyclerView.VERTICAL) {
                outRect.left = 0
                outRect.right = 0
                outRect.top = if (position > 0) gap else 0
                outRect.bottom = 0
            } else {
                outRect.top = 0
                outRect.bottom = 0
                outRect.left = if (position > 0) gap else 0
                outRect.right = 0
            }
        }
    }
}

/**
 * Zero-JS, zero-JNI fling-scrolling `RecyclerView.Adapter` backed by pre-compiled
 * [CompiledTemplate]s and an in-memory `ArrayList<Map<String, Any?>>` item store.
 */
internal class NsCollectionViewAdapter(
    private val density: Float,
    private val onItemTap: (position: Int) -> Unit,
    private val onItemAction: (position: Int, action: String) -> Unit,
    private val onItemCountChanged: (oldCount: Int, newCount: Int) -> Unit,
) : RecyclerView.Adapter<CompiledViewHolder>() {

    private val items = ArrayList<Map<String, Any?>>(64)
    private val templatesByName = LinkedHashMap<String, CompiledTemplate>()
    private var templatesByType: Array<CompiledTemplate> = arrayOf(
        NsCollectionViewTemplates.createFallbackTemplate(0),
    )

    var templateKeyField: String = "_template"
    var orientation: Int = RecyclerView.VERTICAL
    var uniformRowHeightPx: Int = 0

    init {
        templatesByName[NsCollectionViewTemplates.DEFAULT_TEMPLATE_NAME] = templatesByType[0]
    }

    override fun getItemCount(): Int = items.size

    fun hasAnyCustomSpanSize(): Boolean {
        for (i in templatesByType.indices) {
            val s = templatesByType[i].spanSize
            if (s == NsCollectionViewTemplates.SPAN_SIZE_FULL || s > 1) return true
        }
        return false
    }

    fun getTemplateCount(): Int = templatesByType.size

    fun getSpanSize(position: Int, spanCount: Int): Int {
        if (position < 0 || position >= items.size) return 1
        val viewType = getItemViewType(position)
        val tpl = templatesByType.getOrNull(viewType) ?: return 1
        return if (tpl.spanSize == NsCollectionViewTemplates.SPAN_SIZE_FULL) {
            spanCount
        } else {
            tpl.spanSize.coerceIn(1, spanCount)
        }
    }

    fun setTemplatesJson(json: String) {
        val compiled = NsCollectionViewTemplates.compileTemplatesJson(json)
        templatesByName.clear()
        if (compiled.isEmpty()) {
            val fallback = NsCollectionViewTemplates.createFallbackTemplate(0)
            templatesByName[NsCollectionViewTemplates.DEFAULT_TEMPLATE_NAME] = fallback
            templatesByType = arrayOf(fallback)
        } else {
            for (tpl in compiled) {
                templatesByName[tpl.name] = tpl
            }
            templatesByType = compiled.toTypedArray()
        }
        notifyDataSetChanged()
    }

    fun setItemsJson(json: String) {
        val oldCount = items.size
        items.clear()
        val trimmed = json.trim()
        if (trimmed.isNotEmpty() && trimmed.startsWith("[")) {
            try {
                val arr = JSONArray(trimmed)
                items.ensureCapacity(arr.length())
                for (i in 0 until arr.length()) {
                    val obj = arr.optJSONObject(i)
                    if (obj != null) {
                        items.add(NsCollectionViewTemplates.jsonObjectToMap(obj))
                    } else {
                        val primitive = arr.opt(i)
                        items.add(hashMapOf("title" to (primitive?.toString() ?: "")))
                    }
                }
            } catch (_: Throwable) {
                // Keep empty list on malformed JSON
            }
        }
        notifyDataSetChanged()
        onItemCountChanged(oldCount, items.size)
    }

    /**
     * Applies an atomic JSON array of incremental range mutations, dispatching exact
     * `notifyItemRangeInserted` / `notifyItemRangeRemoved` / `notifyItemChanged` / `notifyItemMoved`
     * without calling `notifyDataSetChanged()` (unless `"op":"replace"` is explicitly requested).
     */
    fun applyPatchesJson(json: String) {
        val trimmed = json.trim()
        if (trimmed.isEmpty() || !trimmed.startsWith("[")) return
        val oldCount = items.size
        try {
            val ops = JSONArray(trimmed)
            for (i in 0 until ops.length()) {
                val opObj = ops.optJSONObject(i) ?: continue
                when (opObj.optString("op", "").trim().lowercase(Locale.US)) {
                    "append" -> {
                        val arr = opObj.optJSONArray("items") ?: continue
                        val parsed = parseItemArray(arr)
                        if (parsed.isNotEmpty()) {
                            val start = items.size
                            items.addAll(parsed)
                            notifyItemRangeInserted(start, parsed.size)
                        }
                    }

                    "insert" -> {
                        val arr = opObj.optJSONArray("items") ?: continue
                        val parsed = parseItemArray(arr)
                        if (parsed.isNotEmpty()) {
                            val index = opObj.optInt("index", items.size).coerceIn(0, items.size)
                            items.addAll(index, parsed)
                            notifyItemRangeInserted(index, parsed.size)
                        }
                    }

                    "remove" -> {
                        val index = opObj.optInt("index", -1)
                        val count = opObj.optInt("count", 1)
                        if (index in 0 until items.size && count > 0) {
                            val actual = minOf(count, items.size - index)
                            if (actual == 1) {
                                items.removeAt(index)
                                notifyItemRemoved(index)
                            } else {
                                items.subList(index, index + actual).clear()
                                notifyItemRangeRemoved(index, actual)
                            }
                        }
                    }

                    "update" -> {
                        val index = opObj.optInt("index", -1)
                        if (index !in 0 until items.size) continue
                        val singleItem = opObj.optJSONObject("item")
                        if (singleItem != null) {
                            items[index] = NsCollectionViewTemplates.jsonObjectToMap(singleItem)
                            notifyItemChanged(index)
                        } else {
                            val rangeItems = opObj.optJSONArray("items") ?: continue
                            val parsed = parseItemArray(rangeItems)
                            val count = minOf(parsed.size, items.size - index)
                            if (count > 0) {
                                for (k in 0 until count) {
                                    items[index + k] = parsed[k]
                                }
                                notifyItemRangeChanged(index, count)
                            }
                        }
                    }

                    "move" -> {
                        val from = opObj.optInt("from", -1)
                        val to = opObj.optInt("to", -1)
                        if (from in 0 until items.size && to in 0 until items.size && from != to) {
                            val moved = items.removeAt(from)
                            items.add(to, moved)
                            notifyItemMoved(from, to)
                        }
                    }

                    "replace" -> {
                        val arr = opObj.optJSONArray("items")
                        items.clear()
                        if (arr != null) {
                            items.addAll(parseItemArray(arr))
                        }
                        notifyDataSetChanged()
                    }
                }
            }
        } catch (_: Throwable) {
            // Ignore malformed patch payloads safely
        }
        if (items.size != oldCount) {
            onItemCountChanged(oldCount, items.size)
        }
    }

    private fun parseItemArray(arr: JSONArray): ArrayList<Map<String, Any?>> {
        val list = ArrayList<Map<String, Any?>>(arr.length())
        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i)
            if (obj != null) {
                list.add(NsCollectionViewTemplates.jsonObjectToMap(obj))
            } else {
                val primitive = arr.opt(i)
                list.add(hashMapOf("title" to (primitive?.toString() ?: "")))
            }
        }
        return list
    }

    override fun getItemViewType(position: Int): Int {
        if (templatesByType.size <= 1) return 0
        val item = items[position]
        val key = item[templateKeyField] as? String
        if (key != null) {
            templatesByName[key]?.let { return it.viewType }
        }
        templatesByName[NsCollectionViewTemplates.DEFAULT_TEMPLATE_NAME]?.let { return it.viewType }
        return 0
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): CompiledViewHolder {
        val tpl = templatesByType.getOrNull(viewType) ?: templatesByType[0]
        val holder = NsCollectionViewTemplates.instantiateViewHolder(
            parent = parent,
            template = tpl,
            density = density,
            orientation = orientation,
            uniformRowHeightPx = uniformRowHeightPx,
        )
        holder.itemView.setOnClickListener {
            val pos = holder.bindingAdapterPosition
            if (pos != RecyclerView.NO_POSITION) {
                onItemTap(pos)
            }
        }
        val actions = holder.actionBindings
        for (i in actions.indices) {
            val binding = actions[i]
            val actionName = binding.action
            binding.view.setOnClickListener {
                val pos = holder.bindingAdapterPosition
                if (pos != RecyclerView.NO_POSITION) {
                    onItemAction(pos, actionName)
                }
            }
        }
        return holder
    }

    override fun onBindViewHolder(holder: CompiledViewHolder, position: Int) {
        NsCollectionViewTemplates.bindViewHolder(holder, items[position])
    }

    override fun onViewRecycled(holder: CompiledViewHolder) {
        super.onViewRecycled(holder)
        NsCollectionViewTemplates.recycleViewHolder(holder)
    }
}

/**
 * Stateful native controller attached to a `RecyclerView` instance via view tag.
 * Coordinates LayoutManager selection (Linear vs Grid + dynamic `colWidth` span count),
 * `ItemDecoration`, `loadMoreItems` threshold, opt-in throttled `scroll` events,
 * `scrollToIndex`, and leak-free `destroy()` cleanup.
 */
internal class ScrollLinkEntry(
    val targetNodeId: Int,
    val inputStartDp: Float,
    val inputSpanDp: Float,
    val hasTx: Boolean, val txFromPx: Float, val txDeltaPx: Float,
    val hasTy: Boolean, val tyFromPx: Float, val tyDeltaPx: Float,
    val hasSx: Boolean, val sxFrom: Float, val sxDelta: Float,
    val hasSy: Boolean, val syFrom: Float, val syDelta: Float,
    val hasOpacity: Boolean, val opacityFrom: Float, val opacityDelta: Float,
) {
    var cachedView: View? = null
}

internal class NsCollectionViewController(
    val recyclerView: RecyclerView,
    val nodeId: Int,
    private val emitValueEvent: (eventName: String, value: String) -> Unit,
    private val resolveNodeView: (targetNodeId: Int) -> View? = { null },
) {
    private val density: Float = recyclerView.resources.displayMetrics.density.coerceAtLeast(1f)
    private val itemDecoration = NsCollectionItemDecoration()
    private val adapter: NsCollectionViewAdapter

    private var orientation: Int = RecyclerView.VERTICAL
    private var explicitSpanCount: Int = 0
    private var colWidthDp: Float = 0f
    private var effectiveSpanCount: Int = 1
    private var rowHeightDp: Float = 0f
    private var loadMoreThreshold: Int = 5
    private var loadMoreFiredForCount: Int = -1
    private var scrollEventsEnabled: Boolean = false
    private var scrollThrottleMs: Long = 16L
    private var lastScrollEmitMs: Long = 0L
    private var pendingScrollEmit: Boolean = false
    private var recyclePoolSize: Int = 16
    private var contentInsetTopPx: Int = 0
    private var contentInsetBottomPx: Int = 0
    private var scrollLinks: Array<ScrollLinkEntry> = emptyArray()
    private var destroyed: Boolean = false

    private val layoutChangeListener = View.OnLayoutChangeListener { v, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom ->
        if (destroyed || colWidthDp <= 0f) return@OnLayoutChangeListener
        val oldExtent = if (orientation == RecyclerView.VERTICAL) (oldRight - oldLeft) else (oldBottom - oldTop)
        val newExtent = if (orientation == RecyclerView.VERTICAL) (right - left) else (bottom - top)
        if (newExtent > 0 && newExtent != oldExtent) {
            val extentDp = newExtent / density
            val computed = max(1, floor((extentDp / colWidthDp).toDouble()).toInt())
            if (computed != effectiveSpanCount) {
                v.post {
                    if (!destroyed) {
                        applySpanCount(computed)
                    }
                }
            }
        }
    }

    private val scrollListener = object : RecyclerView.OnScrollListener() {
        override fun onScrolled(rv: RecyclerView, dx: Int, dy: Int) {
            if (destroyed) return
            if (scrollLinks.isNotEmpty()) {
                applyScrollLinks(rv)
            }
            val lm = rv.layoutManager as? LinearLayoutManager ?: return
            val firstVisible = lm.findFirstVisibleItemPosition()
            val lastVisible = lm.findLastVisibleItemPosition()

            // 1. Load-more threshold check (fires once per itemCount; resets when count grows)
            val total = adapter.itemCount
            if (loadMoreThreshold > 0 && total > 0 && lastVisible >= 0 && loadMoreFiredForCount != total) {
                if (lastVisible >= total - loadMoreThreshold) {
                    loadMoreFiredForCount = total
                    emitValueEvent("loadMoreItems", total.toString())
                }
            }

            // 2. Opt-in throttled scroll event
            if (scrollEventsEnabled) {
                val now = SystemClock.uptimeMillis()
                if (now - lastScrollEmitMs >= scrollThrottleMs) {
                    emitScrollSnapshot(rv, firstVisible, lastVisible, now)
                } else {
                    pendingScrollEmit = true
                }
            }
        }

        override fun onScrollStateChanged(rv: RecyclerView, newState: Int) {
            if (destroyed) return
            if (newState == RecyclerView.SCROLL_STATE_IDLE && scrollEventsEnabled && pendingScrollEmit) {
                val lm = rv.layoutManager as? LinearLayoutManager ?: return
                emitScrollSnapshot(
                    rv,
                    lm.findFirstVisibleItemPosition(),
                    lm.findLastVisibleItemPosition(),
                    SystemClock.uptimeMillis(),
                )
            }
        }
    }

    init {
        adapter = NsCollectionViewAdapter(
            density = density,
            onItemTap = { pos ->
                if (!destroyed) {
                    emitValueEvent("itemTap", pos.toString())
                }
            },
            onItemAction = { pos, action ->
                if (!destroyed) {
                    emitValueEvent("itemAction", "$pos:$action")
                }
            },
            onItemCountChanged = { oldCount, newCount ->
                if (newCount > oldCount || newCount == 0) {
                    loadMoreFiredForCount = -1
                }
            },
        )
        recyclerView.addItemDecoration(itemDecoration)
        recyclerView.addOnLayoutChangeListener(layoutChangeListener)
        recyclerView.addOnScrollListener(scrollListener)
        rebuildLayoutManager(spanCount = 1)
        recyclerView.adapter = adapter
    }

    private fun emitScrollSnapshot(rv: RecyclerView, firstVisible: Int, lastVisible: Int, nowMs: Long) {
        lastScrollEmitMs = nowMs
        pendingScrollEmit = false
        val offsetXDp = (rv.computeHorizontalScrollOffset() / density).roundToInt()
        val offsetYDp = (rv.computeVerticalScrollOffset() / density).roundToInt()
        emitValueEvent("scroll", "$offsetXDp,$offsetYDp,$firstVisible,$lastVisible")
    }

    private fun computeDesiredSpanCount(): Int {
        if (explicitSpanCount > 0) return explicitSpanCount
        if (colWidthDp > 0f) {
            val extentPx = if (orientation == RecyclerView.VERTICAL) recyclerView.width else recyclerView.height
            if (extentPx > 0) {
                return max(1, floor(((extentPx / density) / colWidthDp).toDouble()).toInt())
            }
        }
        return 1
    }

    private fun applySpanCount(newSpanCount: Int) {
        val clamped = newSpanCount.coerceAtLeast(1)
        effectiveSpanCount = clamped
        val currentLm = recyclerView.layoutManager
        if (clamped > 1 || adapter.hasAnyCustomSpanSize()) {
            if (currentLm is GridLayoutManager && currentLm.orientation == orientation) {
                if (currentLm.spanCount != clamped) {
                    currentLm.spanCount = clamped
                    currentLm.spanSizeLookup.invalidateSpanIndexCache()
                    currentLm.spanSizeLookup.invalidateSpanGroupIndexCache()
                    recyclerView.invalidateItemDecorations()
                    recyclerView.requestLayout()
                }
            } else {
                rebuildLayoutManager(clamped)
            }
        } else {
            if (currentLm is LinearLayoutManager && currentLm !is GridLayoutManager && currentLm.orientation == orientation) {
                return
            }
            rebuildLayoutManager(1)
        }
    }

    private fun rebuildLayoutManager(spanCount: Int) {
        effectiveSpanCount = spanCount.coerceAtLeast(1)
        val useGrid = effectiveSpanCount > 1 || adapter.hasAnyCustomSpanSize()
        val ctx = recyclerView.context
        val lm: RecyclerView.LayoutManager = if (useGrid) {
            GridLayoutManager(ctx, effectiveSpanCount, orientation, false).apply {
                spanSizeLookup = object : GridLayoutManager.SpanSizeLookup() {
                    override fun getSpanSize(position: Int): Int {
                        return adapter.getSpanSize(position, this@apply.spanCount)
                    }
                }.also {
                    it.isSpanIndexCacheEnabled = true
                    it.isSpanGroupIndexCacheEnabled = true
                }
            }
        } else {
            LinearLayoutManager(ctx, orientation, false)
        }
        recyclerView.layoutManager = lm
        recyclerView.invalidateItemDecorations()
    }

    private fun updateFixedSizeHint() {
        val uniform = rowHeightDp > 0f && effectiveSpanCount >= 1
        recyclerView.setHasFixedSize(uniform)
    }

    private fun syncPoolLimits() {
        val pool = recyclerView.recycledViewPool
        val count = adapter.getTemplateCount().coerceAtLeast(1)
        for (vt in 0 until count) {
            pool.setMaxRecycledViews(vt, recyclePoolSize)
        }
    }

    /* ============================================================================
     * Public Dynamic Property Mutators (called from NsCollectionViewPlugin)
     * ============================================================================ */

    private fun invalidateSpanCaches() {
        val lm = recyclerView.layoutManager as? GridLayoutManager ?: return
        lm.spanSizeLookup.invalidateSpanIndexCache()
        lm.spanSizeLookup.invalidateSpanGroupIndexCache()
    }

    fun setTemplatesJson(json: String) {
        adapter.setTemplatesJson(json)
        invalidateSpanCaches()
        syncPoolLimits()
        applySpanCount(computeDesiredSpanCount())
    }

    fun setItemsJson(json: String) {
        adapter.setItemsJson(json)
        invalidateSpanCaches()
        if (scrollLinks.isNotEmpty()) {
            recyclerView.post {
                if (!destroyed) applyScrollLinks(recyclerView)
            }
        }
    }

    fun applyPatchesJson(json: String) {
        adapter.applyPatchesJson(json)
        invalidateSpanCaches()
    }

    fun setTemplateKeyField(field: String) {
        val trimmed = field.trim()
        if (trimmed.isNotEmpty() && trimmed != adapter.templateKeyField) {
            adapter.templateKeyField = trimmed
            adapter.notifyDataSetChanged()
        }
    }

    fun setOrientation(value: Int) {
        val next = if (value == 1) RecyclerView.HORIZONTAL else RecyclerView.VERTICAL
        if (next == orientation) return
        orientation = next
        adapter.orientation = next
        rebuildLayoutManager(computeDesiredSpanCount())
    }

    fun setSpanCount(count: Int) {
        explicitSpanCount = count.coerceAtLeast(0)
        applySpanCount(computeDesiredSpanCount())
        updateFixedSizeHint()
    }

    fun setColWidthDp(widthDp: Float) {
        colWidthDp = if (widthDp.isFinite() && widthDp > 0f) widthDp else 0f
        applySpanCount(computeDesiredSpanCount())
    }

    fun setRowHeightDp(heightDp: Float) {
        rowHeightDp = if (heightDp.isFinite() && heightDp > 0f) heightDp else 0f
        val px = if (rowHeightDp > 0f) (rowHeightDp * density).roundToInt().coerceAtLeast(1) else 0
        if (px != adapter.uniformRowHeightPx) {
            adapter.uniformRowHeightPx = px
            recyclerView.recycledViewPool.clear()
            adapter.notifyDataSetChanged()
        }
        updateFixedSizeHint()
    }

    fun setItemSpacingDp(spacingDp: Float) {
        val px = if (spacingDp.isFinite() && spacingDp > 0f) (spacingDp * density).roundToInt() else 0
        if (px != itemDecoration.spacingPx) {
            itemDecoration.spacingPx = px
            recyclerView.invalidateItemDecorations()
        }
    }

    fun setLoadMoreThreshold(threshold: Int) {
        loadMoreThreshold = threshold.coerceAtLeast(0)
        if (loadMoreThreshold == 0) {
            loadMoreFiredForCount = -1
        }
    }

    fun setScrollEventsEnabled(enabled: Boolean) {
        scrollEventsEnabled = enabled
        if (!enabled) {
            pendingScrollEmit = false
        }
    }

    fun setScrollThrottleMs(ms: Int) {
        scrollThrottleMs = ms.coerceIn(0, 1000).toLong()
    }

    fun setRecyclePoolSize(size: Int) {
        recyclePoolSize = size.coerceIn(2, 64)
        syncPoolLimits()
    }

    fun setContentInsetTopDp(dp: Float) {
        val px = if (dp.isFinite() && dp > 0f) (dp * density).roundToInt() else 0
        if (px == contentInsetTopPx) return
        val wasAtTop = computeExactScrollYDp(recyclerView) <= 1f
        contentInsetTopPx = px
        recyclerView.setPadding(
            recyclerView.paddingLeft,
            contentInsetTopPx,
            recyclerView.paddingRight,
            contentInsetBottomPx,
        )
        if (wasAtTop && adapter.itemCount > 0) {
            (recyclerView.layoutManager as? LinearLayoutManager)?.scrollToPositionWithOffset(0, 0)
        }
        if (scrollLinks.isNotEmpty()) {
            recyclerView.post {
                if (!destroyed) applyScrollLinks(recyclerView)
            }
        }
    }

    fun setContentInsetBottomDp(dp: Float) {
        val px = if (dp.isFinite() && dp > 0f) (dp * density).roundToInt() else 0
        if (px == contentInsetBottomPx) return
        contentInsetBottomPx = px
        recyclerView.setPadding(
            recyclerView.paddingLeft,
            contentInsetTopPx,
            recyclerView.paddingRight,
            contentInsetBottomPx,
        )
    }

    fun setScrollLinkedJson(json: String) {
        val trimmed = json.trim()
        if (trimmed.isEmpty() || !trimmed.startsWith("[")) {
            scrollLinks = emptyArray()
            return
        }
        try {
            val arr = JSONArray(trimmed)
            val parsed = ArrayList<ScrollLinkEntry>(arr.length())
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val targetId = obj.optInt("targetNodeId", 0)
                if (targetId == 0) continue
                val startDp = obj.optDouble("inputStartDp", 0.0).toFloat()
                val endDp = obj.optDouble("inputEndDp", 1.0).toFloat()
                val spanDp = (endDp - startDp).let { if (it > 0.001f) it else 1f }

                val tx = obj.optJSONArray("translateX")
                val hasTx = tx != null && tx.length() >= 2
                val tx0 = if (hasTx) tx!!.optDouble(0, 0.0).toFloat() * density else 0f
                val tx1 = if (hasTx) tx!!.optDouble(1, 0.0).toFloat() * density else 0f

                val ty = obj.optJSONArray("translateY")
                val hasTy = ty != null && ty.length() >= 2
                val ty0 = if (hasTy) ty!!.optDouble(0, 0.0).toFloat() * density else 0f
                val ty1 = if (hasTy) ty!!.optDouble(1, 0.0).toFloat() * density else 0f

                val sx = obj.optJSONArray("scaleX")
                val hasSx = sx != null && sx.length() >= 2
                val sx0 = if (hasSx) sx!!.optDouble(0, 1.0).toFloat() else 1f
                val sx1 = if (hasSx) sx!!.optDouble(1, 1.0).toFloat() else 1f

                val sy = obj.optJSONArray("scaleY")
                val hasSy = sy != null && sy.length() >= 2
                val sy0 = if (hasSy) sy!!.optDouble(0, 1.0).toFloat() else 1f
                val sy1 = if (hasSy) sy!!.optDouble(1, 1.0).toFloat() else 1f

                val op = obj.optJSONArray("opacity")
                val hasOp = op != null && op.length() >= 2
                val op0 = if (hasOp) op!!.optDouble(0, 1.0).toFloat() else 1f
                val op1 = if (hasOp) op!!.optDouble(1, 1.0).toFloat() else 1f

                parsed.add(
                    ScrollLinkEntry(
                        targetNodeId = targetId,
                        inputStartDp = startDp,
                        inputSpanDp = spanDp,
                        hasTx = hasTx, txFromPx = tx0, txDeltaPx = tx1 - tx0,
                        hasTy = hasTy, tyFromPx = ty0, tyDeltaPx = ty1 - ty0,
                        hasSx = hasSx, sxFrom = sx0, sxDelta = sx1 - sx0,
                        hasSy = hasSy, syFrom = sy0, syDelta = sy1 - sy0,
                        hasOpacity = hasOp, opacityFrom = op0, opacityDelta = op1 - op0,
                    ),
                )
            }
            scrollLinks = parsed.toTypedArray()
        } catch (_: Throwable) {
            scrollLinks = emptyArray()
        }
        if (scrollLinks.isNotEmpty()) {
            applyScrollLinks(recyclerView)
            recyclerView.post {
                if (!destroyed) applyScrollLinks(recyclerView)
            }
        }
    }

    private fun computeExactScrollYDp(rv: RecyclerView): Float {
        if (adapter.itemCount <= 0) return 0f
        val lm = rv.layoutManager as? LinearLayoutManager ?: return 0f
        // Because clipToPadding = false, child 0 stays laid out in [0..rv.height] for the entire
        // header collapse range (all the way down to scrollY = paddingTop + child0.height).
        // Checking findViewByPosition(0) directly avoids findFirstVisibleItemPosition() flipping
        // to 1 while child 0 is still sliding through the top padding region.
        val child0 = lm.findViewByPosition(0)
        if (child0 != null) {
            val scrolledPx = (rv.paddingTop - child0.top).toFloat().coerceAtLeast(0f)
            return scrolledPx / density
        }
        val firstPos = lm.findFirstVisibleItemPosition()
        if (firstPos == RecyclerView.NO_POSITION) return 0f
        val estPx = rv.computeVerticalScrollOffset().toFloat()
        val floorPastItem0Px = rv.paddingTop.toFloat() + 10000f
        return max(estPx, floorPastItem0Px) / density
    }

    private fun applyScrollLinks(rv: RecyclerView) {
        val links = scrollLinks
        if (links.isEmpty()) return
        val scrollYDp = computeExactScrollYDp(rv)
        for (i in links.indices) {
            val link = links[i]
            var target = link.cachedView
            if (target == null || !target.isAttachedToWindow) {
                target = resolveNodeView(link.targetNodeId)
                link.cachedView = target
            }
            if (target == null) continue
            val t = ((scrollYDp - link.inputStartDp) / link.inputSpanDp).coerceIn(0f, 1f)
            if (link.hasTx) target.translationX = link.txFromPx + link.txDeltaPx * t
            if (link.hasTy) target.translationY = link.tyFromPx + link.tyDeltaPx * t
            if (link.hasSx) target.scaleX = link.sxFrom + link.sxDelta * t
            if (link.hasSy) target.scaleY = link.syFrom + link.syDelta * t
            if (link.hasOpacity) target.alpha = link.opacityFrom + link.opacityDelta * t
        }
    }

    fun scrollToIndex(index: Int, animated: Boolean) {
        val count = adapter.itemCount
        if (count <= 0) {
            if (index == 0 && scrollLinks.isNotEmpty()) {
                applyScrollLinks(recyclerView)
            }
            return
        }
        val clamped = index.coerceIn(0, count - 1)
        if (animated) {
            recyclerView.smoothScrollToPosition(clamped)
        } else {
            val lm = recyclerView.layoutManager as? LinearLayoutManager
            if (lm != null) {
                lm.scrollToPositionWithOffset(clamped, 0)
            } else {
                recyclerView.scrollToPosition(clamped)
            }
            if (scrollLinks.isNotEmpty()) {
                recyclerView.post {
                    if (!destroyed) applyScrollLinks(recyclerView)
                }
            }
        }
    }

    fun destroy() {
        if (destroyed) return
        destroyed = true
        scrollLinks = emptyArray()
        // Cancel all active NsHttpHelper image loads on attached ViewHolders and child views
        for (i in 0 until recyclerView.childCount) {
            val child = recyclerView.getChildAt(i)
            val holder = recyclerView.getChildViewHolder(child) as? CompiledViewHolder
            if (holder != null) {
                NsCollectionViewTemplates.recycleViewHolder(holder)
            } else {
                NsCollectionViewTemplates.cancelAllImageLoadsInSubtree(child)
            }
        }
        recyclerView.clearOnScrollListeners()
        recyclerView.removeOnLayoutChangeListener(layoutChangeListener)
        recyclerView.removeItemDecoration(itemDecoration)
        recyclerView.adapter = null
        recyclerView.layoutManager = null
    }
}
