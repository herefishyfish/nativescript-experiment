package org.nativescript.experiment

import android.content.Context
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import org.json.JSONObject
import kotlin.math.roundToInt

/**
 * Service Provider Interface for zero-opcode dynamic widget plugins.
 *
 * Discovered automatically via standard JVM `ServiceLoader` using
 * `META-INF/services/org.nativescript.experiment.NsWidgetPlugin`, or registered
 * programmatically via [NsAndroidRuntime.registerWidgetPlugin].
 *
 * Implementations MUST provide a public no-arg constructor and register their widgets
 * through [NsWireRegistry.registerWidget] with zero hardcoded opcode numbers.
 */
interface NsWidgetPlugin {
    /** Diagnostic plugin identifier (e.g. `"standard-widgets"`, `"lottie"`). */
    val pluginName: String

    /** Registers this plugin's widgets and typed property handlers into [registry]. */
    fun register(registry: NsWireRegistry)
}

/** Factory creating a native Android [View] for a dynamically registered widget type. */
fun interface NsDynamicViewFactory {
    fun create(context: Context, nodeId: Int, createFlags: Int): View
}

/** Cleanup hook invoked before a dynamic widget node's [View] is detached and destroyed. */
fun interface NsDynamicDestroyHook {
    fun onDestroy(view: View)
}

/** Zero-boxing hot-path handler for scalar / color / bool / f32-bit dynamic props. */
fun interface NsDynamicIntPropHandler {
    fun apply(view: View, arg0: Int, arg1: Int)
}

/** Hot-path handler for UTF-8 slab string / JSON dynamic props. */
fun interface NsDynamicStrPropHandler {
    fun apply(view: View, value: String)
}

/**
 * Immutable compiled descriptor for one registered dynamic widget type.
 *
 * All hot-path dispatch tables ([intPropHandlers], [strPropHandlers]) are dense arrays
 * indexed directly by 1-based `propId` (`1..65535`) so `executeBatch` performs zero
 * `HashMap` or `String` lookups.
 */
internal class DynamicWidgetDescriptor(
    val widgetTypeId: Int,
    val qualifiedName: String,
    val backendId: Int,
    val factory: NsDynamicViewFactory,
    val destroyHook: NsDynamicDestroyHook?,
    val propIdsByName: Map<String, Int>,
    val intPropHandlers: Array<NsDynamicIntPropHandler?>,
    val strPropHandlers: Array<NsDynamicStrPropHandler?>,
)

/**
 * Fluent builder DSL passed to [NsWireRegistry.registerWidget] so plugin authors define
 * native Android widgets with zero boilerplate and zero static opcode numbers.
 */
class NsWidgetBuilder internal constructor(
    private val qualifiedName: String,
    private val hostProvider: () -> NsBackendHost?,
) {
    private var factory: NsDynamicViewFactory? = null
    private var destroyHook: NsDynamicDestroyHook? = null
    private val propIdsByName = LinkedHashMap<String, Int>()
    private val intHandlers = ArrayList<NsDynamicIntPropHandler?>()
    private val strHandlers = ArrayList<NsDynamicStrPropHandler?>()

    init {
        // Index 0 is reserved (valid propIds are 1..65535)
        intHandlers.add(null)
        strHandlers.add(null)
    }

    /** Current display density scale factor from the active host runtime. */
    val density: Float
        get() = hostProvider()?.getDensity() ?: 1f

    /** Resolves any active native [View] in the runtime by its [nodeId] (cross-backend safe). */
    fun resolveNodeView(nodeId: Int): View? =
        if (nodeId != 0) hostProvider()?.resolveNodeView(nodeId) else null

    /** Emits a named UI event (e.g. `"tap"`) for [nodeId] to JS via `NsUiEventListener`. */
    fun emitEvent(nodeId: Int, eventName: String) {
        if (nodeId != 0) {
            hostProvider()?.emitNodeEvent(nodeId, eventName)
        }
    }

    /** Emits a named UI event (e.g. `"tap"`) for a dynamic widget [view] (using `view.id`). */
    fun emitEvent(view: View, eventName: String) {
        val nodeId = view.id
        if (nodeId != View.NO_ID && nodeId != 0) {
            hostProvider()?.emitNodeEvent(nodeId, eventName)
        }
    }

    /** Emits a value-bearing UI event for [nodeId] to JS via `NsUiEventListener`. */
    fun emitValueEvent(nodeId: Int, eventName: String, value: String) {
        if (nodeId != 0) {
            hostProvider()?.emitNodeValueEvent(nodeId, eventName, value)
        }
    }

    /** Emits a value-bearing UI event for a dynamic widget [view] (using `view.id`). */
    fun emitValueEvent(view: View, eventName: String, value: String) {
        val nodeId = view.id
        if (nodeId != View.NO_ID && nodeId != 0) {
            hostProvider()?.emitNodeValueEvent(nodeId, eventName, value)
        }
    }

    /** Registers the native [View] factory for this widget type. Required. */
    fun create(block: (ctx: Context, nodeId: Int, flags: Int) -> View) {
        factory = NsDynamicViewFactory(block)
    }

    /** Registers an optional cleanup callback invoked when a node of this widget is destroyed. */
    fun onDestroy(block: (view: View) -> Unit) {
        destroyHook = NsDynamicDestroyHook(block)
    }

    /** Registers a 32-bit integer property handler (`arg0`). */
    fun onI32Prop(name: String, handler: (view: View, value: Int) -> Unit) {
        val pid = allocatePropId(name)
        intHandlers[pid] = NsDynamicIntPropHandler { view, arg0, _ -> handler(view, arg0) }
    }

    /** Registers a two-word integer property handler (`arg0`, `arg1`). */
    fun onI32PairProp(name: String, handler: (view: View, arg0: Int, arg1: Int) -> Unit) {
        val pid = allocatePropId(name)
        intHandlers[pid] = NsDynamicIntPropHandler(handler)
    }

    /** Registers a boolean property handler (`arg0 != 0`). */
    fun onBoolProp(name: String, handler: (view: View, value: Boolean) -> Unit) {
        val pid = allocatePropId(name)
        intHandlers[pid] = NsDynamicIntPropHandler { view, arg0, _ -> handler(view, arg0 != 0) }
    }

    /** Registers a 32-bit float property handler (`Float.fromBits(arg0)`). */
    fun onF32Prop(name: String, handler: (view: View, value: Float) -> Unit) {
        val pid = allocatePropId(name)
        intHandlers[pid] = NsDynamicIntPropHandler { view, arg0, _ ->
            handler(view, Float.fromBits(arg0))
        }
    }

    /** Registers an Android ARGB `ColorInt` property handler (`arg0`). */
    fun onColorProp(name: String, handler: (view: View, argb: Int) -> Unit) {
        val pid = allocatePropId(name)
        intHandlers[pid] = NsDynamicIntPropHandler { view, arg0, _ -> handler(view, arg0) }
    }

    /** Registers a packed `0xRRGGBBAA` color property handler converted to Android ARGB `ColorInt`. */
    fun onRgbaColorProp(name: String, handler: (view: View, argb: Int) -> Unit) {
        val pid = allocatePropId(name)
        intHandlers[pid] = NsDynamicIntPropHandler { view, arg0, _ ->
            handler(view, NsAndroidRuntime.rgbaToAndroidColor(arg0))
        }
    }

    /** Registers a UTF-8 string / JSON property handler delivered from the zero-copy SAB slab. */
    fun onStrProp(name: String, handler: (view: View, value: String) -> Unit) {
        val pid = allocatePropId(name)
        strHandlers[pid] = NsDynamicStrPropHandler(handler)
    }

    private fun allocatePropId(name: String): Int {
        val trimmed = name.trim()
        require(trimmed.isNotEmpty()) {
            "Property name for widget '$qualifiedName' must not be blank"
        }
        val existing = propIdsByName[trimmed]
        if (existing != null) return existing
        val nextId = propIdsByName.size + 1
        require(nextId <= NsWireRegistry.MAX_PROP_ID) {
            "Widget '$qualifiedName' exceeded max dynamic prop count (${NsWireRegistry.MAX_PROP_ID})"
        }
        propIdsByName[trimmed] = nextId
        intHandlers.add(null)
        strHandlers.add(null)
        return nextId
    }

    internal fun build(widgetTypeId: Int, backendId: Int): DynamicWidgetDescriptor {
        val viewFactory = requireNotNull(factory) {
            "Widget '$qualifiedName' must define a create { ctx, nodeId, flags -> ... } factory"
        }
        return DynamicWidgetDescriptor(
            widgetTypeId = widgetTypeId,
            qualifiedName = qualifiedName,
            backendId = backendId,
            factory = viewFactory,
            destroyHook = destroyHook,
            propIdsByName = LinkedHashMap(propIdsByName),
            intPropHandlers = intHandlers.toTypedArray(),
            strPropHandlers = strHandlers.toTypedArray(),
        )
    }
}

/**
 * Dynamic Wire Registry mapping qualified widget names (`"standard/Badge"`, `"lottie/Animation"`)
 * and property names to compact 16-bit wire IDs (`1..65535`) at boot time, backed by dense
 * O(1) dispatch arrays on the frame hot path.
 */
class NsWireRegistry(
    private val hostProvider: () -> NsBackendHost?,
    private val onChanged: (() -> Unit)? = null,
) {
    companion object {
        const val MAX_WIDGET_TYPE_ID = 65535
        const val MAX_PROP_ID = 65535
    }

    private val lock = Any()

    // Dense 1-indexed widget descriptor table; swapped atomically on resize for lock-free O(1) reads
    @Volatile
    private var descriptorsById: Array<DynamicWidgetDescriptor?> = arrayOfNulls(32)

    // Cold-path boot/handshake registration order index (NEVER touched during executeBatch)
    private val widgetIdsByName = LinkedHashMap<String, Int>()
    private var nextWidgetTypeId = 1

    /**
     * Registers a dynamic widget under [qualifiedName] (e.g. `"standard/Badge"`) using
     * [NsWidgetBuilder] DSL and returns its assigned `widgetTypeId` (`1..65535`).
     */
    fun registerWidget(
        qualifiedName: String,
        backendId: Int = NsDynamicWidgetBackend.BACKEND_ID,
        configure: NsWidgetBuilder.() -> Unit,
    ): Int {
        val name = qualifiedName.trim()
        require(name.isNotEmpty()) { "Dynamic widget qualifiedName must not be blank" }
        val builder = NsWidgetBuilder(name, hostProvider)
        builder.configure()

        val assignedId: Int
        synchronized(lock) {
            val existingId = widgetIdsByName[name]
            assignedId = if (existingId != null) {
                existingId
            } else {
                val id = nextWidgetTypeId
                require(id <= MAX_WIDGET_TYPE_ID) {
                    "Dynamic wire registry exceeded max widget count ($MAX_WIDGET_TYPE_ID)"
                }
                nextWidgetTypeId = id + 1
                widgetIdsByName[name] = id
                id
            }

            val descriptor = builder.build(assignedId, backendId)
            var table = descriptorsById
            if (assignedId >= table.size) {
                var newSize = table.size
                while (newSize <= assignedId) {
                    newSize = newSize shl 1
                }
                table = table.copyOf(newSize)
            }
            table[assignedId] = descriptor
            // Volatile store AFTER slot write guarantees safe publication to lock-free ARM64 readers
            descriptorsById = table
        }
        onChanged?.invoke()
        return assignedId
    }

    /** Cold-path lookup returning the assigned `widgetTypeId` for [qualifiedName], or `0`. */
    fun getWidgetTypeId(qualifiedName: String): Int = synchronized(lock) {
        widgetIdsByName[qualifiedName] ?: 0
    }

    /** Cold-path lookup returning the assigned `propId` for `(qualifiedName, propName)`, or `0`. */
    fun getPropId(qualifiedName: String, propName: String): Int = synchronized(lock) {
        val id = widgetIdsByName[qualifiedName] ?: return 0
        descriptorsById[id]?.propIdsByName?.get(propName) ?: 0
    }

    /** Returns the number of registered dynamic widget types. */
    fun getWidgetCount(): Int = synchronized(lock) { widgetIdsByName.size }

    /** Lock-free O(1) hot-path descriptor lookup by `widgetTypeId` (`1..65535`). */
    internal fun getDescriptor(widgetTypeId: Int): DynamicWidgetDescriptor? {
        val table = descriptorsById
        if (widgetTypeId <= 0 || widgetTypeId >= table.size) return null
        return table[widgetTypeId]
    }

    /** Serializes all registered dynamic widgets and their prop tables into the boot handshake format. */
    internal fun toWidgetsJsonObject(): JSONObject = synchronized(lock) {
        val widgetsObj = JSONObject()
        val table = descriptorsById
        for ((name, id) in widgetIdsByName) {
            if (id <= 0 || id >= table.size) continue
            val desc = table[id] ?: continue
            val entryObj = JSONObject()
            entryObj.put("id", desc.widgetTypeId)
            entryObj.put("backendId", desc.backendId)
            val propsObj = JSONObject()
            for ((propName, propId) in desc.propIdsByName) {
                propsObj.put(propName, propId)
            }
            entryObj.put("props", propsObj)
            widgetsObj.put(name, entryObj)
        }
        widgetsObj
    }
}

/**
 * Lightweight CSS flex/positioning metadata attached via [NsDynamicWidgetBackend.TAG_KEY_DYNAMIC_LAYOUT_META]
 * onto dynamic widget views (e.g. `"ns/FragmentHost"`, `"ns/ActionBar"`, `"ns/CollectionView"`) so
 * parent layout backends (`NsStandardBackend`/`NsFlexboxLayout` and `NsMasonBackend`/`NsHostedViewBox`)
 * honor `position: absolute`, `left`/`top`/`right`/`bottom` insets, `flexGrow`, and `flexShrink`
 * without coupling `NsWireRegistry` to any concrete layout backend.
 */
class NsDynamicLayoutMeta {
    var positionAbsolute: Boolean = false
    var insetLeftPx: Int = Int.MIN_VALUE
    var insetTopPx: Int = Int.MIN_VALUE
    var insetRightPx: Int = Int.MIN_VALUE
    var insetBottomPx: Int = Int.MIN_VALUE
    var hasFlexItem: Boolean = false
    var flexGrow: Float = 0f
    var flexShrink: Float = 1f
    var version: Int = 0
}

/**
 * O(1) dynamic widget backend (`BACKEND_DYNAMIC = 15`) executing `NS_BATCH_CREATE_DYNAMIC`
 * and `OP_WIDGET_DYNAMIC (0xFF)` props with zero `HashMap` or `String` lookups on the hot path.
 *
 * Implements [NsLayoutBackend], [NsHostOpBackend], [NsWidgetOpBackend], [NsLayoutOpBackend],
 * and [NsDirectRectBackend] so dynamically registered widgets interoperate seamlessly inside
 * ANY container (`NsStandardBackend`, `NsMasonBackend`, `NsYogaBackend`, or another dynamic
 * `ViewGroup` widget) and support host ops (`0x60..0x65`) and layout ops (`0x20..0x23`).
 */
class NsDynamicWidgetBackend(
    val registry: NsWireRegistry,
) : NsLayoutBackend,
    NsHostOpBackend,
    NsWidgetOpBackend,
    NsLayoutOpBackend,
    NsDirectRectBackend {

    companion object {
        const val BACKEND_ID = 15
        const val BACKEND_NAME = "dynamic"
        const val OP_WIDGET_DYNAMIC = 0xFF

        /** Positive app-namespace View tag key holding optional [NsDynamicLayoutMeta]. */
        const val TAG_KEY_DYNAMIC_LAYOUT_META = 0x7F0D1A70

        // Universal StyleProp IDs matching packages/runtime/kernel/src/abi.ts
        private const val STYLE_DISPLAY = 1
        private const val STYLE_POSITION_TYPE = 7
        private const val STYLE_WIDTH = 10
        private const val STYLE_HEIGHT = 11
        private const val STYLE_MIN_WIDTH = 12
        private const val STYLE_MIN_HEIGHT = 13
        private const val STYLE_FLEX_GROW = 16
        private const val STYLE_FLEX_SHRINK = 17
        private const val STYLE_MARGIN = 30
        private const val STYLE_PADDING = 31
        private const val STYLE_INSET = 33

        // Universal PositionType.ABSOLUTE matching packages/runtime/kernel/src/abi.ts
        private const val POSITION_ABSOLUTE = 1

        // Universal StyleUnit matching packages/runtime/kernel/src/abi.ts
        private const val UNIT_AUTO = 0
        private const val UNIT_POINTS = 1
        private const val UNIT_PERCENT = 2

        // Universal DisplayMode.NONE
        private const val DISPLAY_NONE = 2

        // Non-colliding compat layout prop IDs (used when driven by compat styles)
        private const val COMPAT_WIDTH = 1
        private const val COMPAT_HEIGHT = 2
        private const val COMPAT_MIN_WIDTH = 3
        private const val COMPAT_MIN_HEIGHT = 4
        private const val COMPAT_EDGES_MARGIN = 5
        private const val COMPAT_EDGES_PADDING = 9
        private const val COMPAT_UNIT_DIP = 0
        private const val COMPAT_UNIT_PERCENT = 1
        private const val COMPAT_UNIT_AUTO = 2
        private const val COMPAT_UNIT_PX = 3

        private const val DIRTY_LP = 1 shl 0
        private const val DIRTY_PADDING = 1 shl 1
    }

    private class DynamicNodeRecord(
        val nodeId: Int,
        val descriptor: DynamicWidgetDescriptor,
        val view: View,
    ) {
        var dirtyFlags: Int = 0
        var hasCustomLp: Boolean = false
        var widthPx: Int = ViewGroup.LayoutParams.WRAP_CONTENT
        var heightPx: Int = ViewGroup.LayoutParams.WRAP_CONTENT
        var minWidthPx: Int = 0
        var minHeightPx: Int = 0
        var marginLeftPx: Int = 0
        var marginTopPx: Int = 0
        var marginRightPx: Int = 0
        var marginBottomPx: Int = 0
        var padLeftPx: Int = 0
        var padTopPx: Int = 0
        var padRightPx: Int = 0
        var padBottomPx: Int = 0
        var hostVisibility: Int = View.VISIBLE
        var displayNone: Boolean = false
        var tapManagedByRuntime: Boolean = false
        var layoutMeta: NsDynamicLayoutMeta? = null
    }

    private fun ensureLayoutMeta(rec: DynamicNodeRecord): NsDynamicLayoutMeta {
        rec.layoutMeta?.let { return it }
        val meta = NsDynamicLayoutMeta()
        rec.layoutMeta = meta
        rec.view.setTag(TAG_KEY_DYNAMIC_LAYOUT_META, meta)
        return meta
    }

    override val backendId: Int = BACKEND_ID
    override val backendName: String = BACKEND_NAME

    // Never preempt concrete layout backends (Standard=100, Mason=200) for CREATE_NODE default selection.
    override val defaultPriority: Int = Int.MIN_VALUE

    private lateinit var host: NsBackendHost
    private val nodes = NodeTable<DynamicNodeRecord>(256)
    private val dirtyNodes = ArrayList<DynamicNodeRecord>(32)

    // Single-entry hot-path lookup cache (sequential props target the same nodeId)
    private var cachedId: Int = 0
    private var cachedRec: DynamicNodeRecord? = null

    override fun initialize(host: NsBackendHost) {
        this.host = host
    }

    private fun lookup(nodeId: Int): DynamicNodeRecord? {
        if (nodeId == cachedId && cachedRec != null) return cachedRec
        val rec = nodes[nodeId]
        cachedId = nodeId
        cachedRec = rec
        return rec
    }

    private fun markDirty(rec: DynamicNodeRecord, flag: Int, inBatch: Boolean) {
        if (inBatch) {
            if (rec.dirtyFlags == 0) {
                dirtyNodes.add(rec)
            }
            rec.dirtyFlags = rec.dirtyFlags or flag
        } else {
            rec.dirtyFlags = rec.dirtyFlags or flag
            flushRecord(rec)
        }
    }

    /**
     * Fast direct creation path invoked by `NsAndroidRuntime.executeBatch` for
     * `NS_BATCH_CREATE_DYNAMIC (15)`.
     */
    fun createDynamicView(
        nodeId: Int,
        widgetTypeId: Int,
        createFlags: Int,
        @Suppress("UNUSED_PARAMETER") inBatch: Boolean,
    ): View? {
        val desc = registry.getDescriptor(widgetTypeId) ?: return null
        val ctx = host.getContext()
        val view = desc.factory.create(ctx, nodeId, createFlags)
        if (view.id == View.NO_ID) {
            view.id = nodeId
        }
        val rec = DynamicNodeRecord(nodeId = nodeId, descriptor = desc, view = view)
        rec.padLeftPx = view.paddingLeft
        rec.padTopPx = view.paddingTop
        rec.padRightPx = view.paddingRight
        rec.padBottomPx = view.paddingBottom
        nodes[nodeId] = rec
        cachedId = nodeId
        cachedRec = rec
        return view
    }

    /**
     * Fallback [NsNodeBackend.createView] supporting `OP_WIDGET_DYNAMIC (0xFF)` when a caller
     * uses the legacy `create_view` vtable fallback (`flags = (widgetTypeId << 16) | createFlags`).
     */
    override fun createView(nodeId: Int, widgetOpcode: Int, flags: Int, inBatch: Boolean): View? {
        if ((widgetOpcode and 0xFF) != OP_WIDGET_DYNAMIC) return null
        val widgetTypeId = (flags ushr 16) and 0xFFFF
        val createFlags = flags and 0xFFFF
        return createDynamicView(nodeId, widgetTypeId, createFlags, inBatch)
    }

    override fun destroyView(nodeId: Int) {
        if (cachedId == nodeId) {
            cachedId = 0
            cachedRec = null
        }
        val rec = nodes.remove(nodeId) ?: return
        rec.dirtyFlags = 0
        val view = rec.view
        try {
            rec.descriptor.destroyHook?.onDestroy(view)
        } catch (_: Throwable) {
            // Isolate plugin cleanup failures from teardown
        }
        if (rec.tapManagedByRuntime) {
            view.setOnClickListener(null)
            rec.tapManagedByRuntime = false
        }
        if (rec.layoutMeta != null) {
            view.setTag(TAG_KEY_DYNAMIC_LAYOUT_META, null)
            rec.layoutMeta = null
        }
        val parent = view.parent
        if (parent is ViewGroup) {
            parent.removeView(view)
        }
    }

    override fun attachChild(parentId: Int, childId: Int, index: Int) {
        val parentRec = lookup(parentId) ?: return
        val childRec = nodes[childId] ?: return
        val parentGroup = parentRec.view as? ViewGroup ?: return
        attachViewToGroup(parentGroup, childRec.view, index)
        if (childRec.hasCustomLp) {
            syncLayoutParams(childRec)
        }
    }

    override fun detachChild(parentId: Int, childId: Int) {
        val parentRec = lookup(parentId) ?: return
        val childRec = nodes[childId] ?: return
        val parentGroup = parentRec.view as? ViewGroup ?: return
        parentGroup.removeView(childRec.view)
    }

    override fun attachExternalChild(parentId: Int, childView: View, index: Int) {
        val parentRec = lookup(parentId) ?: return
        val parentGroup = parentRec.view as? ViewGroup ?: return
        attachViewToGroup(parentGroup, childView, index)
    }

    override fun detachExternalChild(parentId: Int, childView: View) {
        val parentRec = lookup(parentId) ?: return
        val parentGroup = parentRec.view as? ViewGroup ?: return
        parentGroup.removeView(childView)
    }

    override fun onNodeAttachedToExternalParent(nodeId: Int) {
        val rec = lookup(nodeId) ?: return
        if (rec.hasCustomLp) {
            syncLayoutParams(rec)
        }
    }

    private fun attachViewToGroup(parentGroup: ViewGroup, childView: View, index: Int) {
        if (parentGroup === childView) return
        val existingParent = childView.parent
        if (existingParent is ViewGroup) {
            existingParent.removeView(childView)
        }
        val count = parentGroup.childCount
        if (index < 0 || index >= count) {
            parentGroup.addView(childView)
        } else {
            parentGroup.addView(childView, index)
        }
    }

    override fun getNativeView(nodeId: Int): View? = lookup(nodeId)?.view

    override fun getNodeCount(): Int = nodes.size

    override fun onBatchEnd(isUiRoot: Boolean, rootNodeId: Int) {
        if (dirtyNodes.isEmpty()) return
        val count = dirtyNodes.size
        for (i in 0 until count) {
            val rec = dirtyNodes[i]
            if (rec.dirtyFlags != 0) {
                flushRecord(rec)
            }
        }
        dirtyNodes.clear()
    }

    override fun onAccessibilityServiceChanged(enabled: Boolean) {
        if (!enabled) return
        val delegate = host.getSharedAccessibilityDelegate()
        for (rec in nodes.values) {
            if (rec.view.accessibilityDelegate !== delegate) {
                host.attachA11yDelegateIfNeeded(rec.nodeId, rec.view)
            }
        }
    }

    override fun onNodeClickableChanged(nodeId: Int, clickable: Boolean) {
        val rec = lookup(nodeId) ?: return
        val view = rec.view
        if (clickable) {
            rec.tapManagedByRuntime = true
            view.isClickable = true
            view.setOnClickListener {
                host.emitNodeEvent(rec.nodeId, "tap")
            }
        } else if (rec.tapManagedByRuntime) {
            rec.tapManagedByRuntime = false
            view.setOnClickListener(null)
            view.isClickable = false
        }
    }

    /* ============================================================================
     * O(1) Widget Prop Dispatch (OP_WIDGET_DYNAMIC = 0xFF, 16-bit propId 1..65535)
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
        val handlers = rec.descriptor.intPropHandlers
        val pid = propId and 0xFFFF
        if (pid <= 0 || pid >= handlers.size) return
        handlers[pid]?.apply(rec.view, arg0, arg1)
    }

    override fun dispatchWidgetStr(
        opcode: Int,
        nodeId: Int,
        propId: Int,
        value: String,
        inBatch: Boolean,
    ) {
        val rec = lookup(nodeId) ?: return
        val handlers = rec.descriptor.strPropHandlers
        val pid = propId and 0xFFFF
        if (pid <= 0 || pid >= handlers.size) return
        handlers[pid]?.apply(rec.view, value)
    }

    /* ============================================================================
     * Host Ops (0x60..0x63; lazy a11y 0x64..0x65 handled directly by NsAndroidRuntime)
     * ============================================================================ */

    override fun dispatchHostOp(
        opcode: Int,
        propId: Int,
        nodeId: Int,
        arg0: Int,
        arg1: Int,
        inBatch: Boolean,
    ) {
        val rec = lookup(nodeId) ?: return
        when (opcode and 0xFF) {
            NsAndroidRuntime.OP_HOST_SET_BG_COLOR -> {
                rec.view.setBackgroundColor(NsAndroidRuntime.rgbaToAndroidColor(arg0))
            }
            NsAndroidRuntime.OP_HOST_SET_OPACITY -> {
                rec.view.alpha = Float.fromBits(arg0).coerceIn(0f, 1f)
            }
            NsAndroidRuntime.OP_HOST_SET_VISIBILITY -> {
                val vis = when (arg0) {
                    1 -> View.INVISIBLE
                    2 -> View.GONE
                    else -> View.VISIBLE
                }
                rec.hostVisibility = vis
                rec.view.visibility = if (rec.displayNone) View.GONE else vis
            }
            NsAndroidRuntime.OP_HOST_SET_CLIP -> {
                val clip = arg0 != 0
                val v = rec.view
                if (v is ViewGroup) {
                    v.clipChildren = clip
                    v.clipToPadding = clip
                }
                v.clipToOutline = clip
            }
        }
    }

    /* ============================================================================
     * Layout Ops (0x20..0x23: width/height/minWidth/minHeight/margin/padding)
     * ============================================================================ */

    private fun universalDimensionToPx(value: Float, unit: Int, d: Float): Int = when {
        unit == UNIT_AUTO || !value.isFinite() -> ViewGroup.LayoutParams.WRAP_CONTENT
        unit == UNIT_PERCENT -> {
            if (value >= 0.999f) ViewGroup.LayoutParams.MATCH_PARENT
            else ViewGroup.LayoutParams.WRAP_CONTENT
        }
        else -> (value * d).roundToInt().coerceAtLeast(0)
    }

    private fun compatDimensionToPx(value: Float, unit: Int, d: Float): Int = when {
        unit == COMPAT_UNIT_AUTO || !value.isFinite() -> ViewGroup.LayoutParams.WRAP_CONTENT
        unit == COMPAT_UNIT_PERCENT -> {
            if (value >= 0.999f) ViewGroup.LayoutParams.MATCH_PARENT
            else ViewGroup.LayoutParams.WRAP_CONTENT
        }
        unit == COMPAT_UNIT_PX -> value.roundToInt().coerceAtLeast(0)
        else -> (value * d).roundToInt().coerceAtLeast(0)
    }

    override fun setStyleF32(nodeId: Int, propId: Int, value: Float, unit: Int, inBatch: Boolean) {
        val rec = lookup(nodeId) ?: return
        val d = host.getDensity()
        when (propId) {
            STYLE_WIDTH -> {
                rec.hasCustomLp = true
                rec.widthPx = universalDimensionToPx(value, unit, d)
                markDirty(rec, DIRTY_LP, inBatch)
            }
            STYLE_HEIGHT -> {
                rec.hasCustomLp = true
                rec.heightPx = universalDimensionToPx(value, unit, d)
                markDirty(rec, DIRTY_LP, inBatch)
            }
            STYLE_MIN_WIDTH -> {
                rec.hasCustomLp = true
                rec.minWidthPx = if (unit == UNIT_AUTO || !value.isFinite()) 0 else (value * d).roundToInt().coerceAtLeast(0)
                markDirty(rec, DIRTY_LP, inBatch)
            }
            STYLE_MIN_HEIGHT -> {
                rec.hasCustomLp = true
                rec.minHeightPx = if (unit == UNIT_AUTO || !value.isFinite()) 0 else (value * d).roundToInt().coerceAtLeast(0)
                markDirty(rec, DIRTY_LP, inBatch)
            }
            STYLE_FLEX_GROW -> {
                rec.hasCustomLp = true
                val meta = ensureLayoutMeta(rec)
                meta.hasFlexItem = true
                meta.flexGrow = if (value.isFinite() && value >= 0f) value else 0f
                meta.version++
                markDirty(rec, DIRTY_LP, inBatch)
            }
            STYLE_FLEX_SHRINK -> {
                rec.hasCustomLp = true
                val meta = ensureLayoutMeta(rec)
                meta.hasFlexItem = true
                meta.flexShrink = if (value.isFinite() && value >= 0f) value else 1f
                meta.version++
                markDirty(rec, DIRTY_LP, inBatch)
            }
            COMPAT_WIDTH -> {
                rec.hasCustomLp = true
                rec.widthPx = compatDimensionToPx(value, unit, d)
                markDirty(rec, DIRTY_LP, inBatch)
            }
            COMPAT_HEIGHT -> {
                rec.hasCustomLp = true
                rec.heightPx = compatDimensionToPx(value, unit, d)
                markDirty(rec, DIRTY_LP, inBatch)
            }
            COMPAT_MIN_WIDTH -> {
                rec.hasCustomLp = true
                rec.minWidthPx = if (unit == COMPAT_UNIT_AUTO || !value.isFinite()) 0 else {
                    if (unit == COMPAT_UNIT_PX) value.roundToInt().coerceAtLeast(0) else (value * d).roundToInt().coerceAtLeast(0)
                }
                markDirty(rec, DIRTY_LP, inBatch)
            }
            COMPAT_MIN_HEIGHT -> {
                rec.hasCustomLp = true
                rec.minHeightPx = if (unit == COMPAT_UNIT_AUTO || !value.isFinite()) 0 else {
                    if (unit == COMPAT_UNIT_PX) value.roundToInt().coerceAtLeast(0) else (value * d).roundToInt().coerceAtLeast(0)
                }
                markDirty(rec, DIRTY_LP, inBatch)
            }
        }
    }

    override fun setStyleI32(nodeId: Int, propId: Int, value: Int, inBatch: Boolean) {
        val rec = lookup(nodeId) ?: return
        when (propId) {
            STYLE_DISPLAY -> {
                rec.displayNone = (value == DISPLAY_NONE)
                rec.view.visibility = if (rec.displayNone) View.GONE else rec.hostVisibility
            }
            STYLE_POSITION_TYPE -> {
                rec.hasCustomLp = true
                val meta = ensureLayoutMeta(rec)
                meta.positionAbsolute = (value == POSITION_ABSOLUTE)
                meta.version++
                markDirty(rec, DIRTY_LP, inBatch)
            }
        }
    }

    override fun setStyleEdgesF32(
        nodeId: Int,
        propId: Int,
        value: Float,
        edgeMask: Int,
        inBatch: Boolean,
    ) {
        val rec = lookup(nodeId) ?: return
        val d = host.getDensity()
        val mask = if (edgeMask == 0) 0x0F else edgeMask
        when (propId) {
            STYLE_MARGIN -> {
                // Universal EdgeMask: bit0=TOP, bit1=RIGHT, bit2=BOTTOM, bit3=LEFT
                rec.hasCustomLp = true
                val px = if (value.isFinite()) (value * d).roundToInt() else 0
                if ((mask and 1) != 0) rec.marginTopPx = px
                if ((mask and 2) != 0) rec.marginRightPx = px
                if ((mask and 4) != 0) rec.marginBottomPx = px
                if ((mask and 8) != 0) rec.marginLeftPx = px
                markDirty(rec, DIRTY_LP, inBatch)
            }
            STYLE_PADDING -> {
                val px = if (value.isFinite() && value > 0f) (value * d).roundToInt().coerceAtLeast(0) else 0
                if ((mask and 1) != 0) rec.padTopPx = px
                if ((mask and 2) != 0) rec.padRightPx = px
                if ((mask and 4) != 0) rec.padBottomPx = px
                if ((mask and 8) != 0) rec.padLeftPx = px
                markDirty(rec, DIRTY_PADDING, inBatch)
            }
            STYLE_INSET -> {
                // Universal EdgeMask: bit0=TOP, bit1=RIGHT, bit2=BOTTOM, bit3=LEFT
                rec.hasCustomLp = true
                val meta = ensureLayoutMeta(rec)
                val px = if (value.isFinite()) (value * d).roundToInt() else Int.MIN_VALUE
                if ((mask and 1) != 0) meta.insetTopPx = px
                if ((mask and 2) != 0) meta.insetRightPx = px
                if ((mask and 4) != 0) meta.insetBottomPx = px
                if ((mask and 8) != 0) meta.insetLeftPx = px
                meta.version++
                markDirty(rec, DIRTY_LP, inBatch)
            }
            COMPAT_EDGES_MARGIN -> {
                // Canonical EdgeMask: bit0=TOP, bit1=RIGHT, bit2=BOTTOM, bit3=LEFT
                rec.hasCustomLp = true
                val px = if (value.isFinite()) (value * d).roundToInt() else 0
                if ((mask and 1) != 0) rec.marginTopPx = px
                if ((mask and 2) != 0) rec.marginRightPx = px
                if ((mask and 4) != 0) rec.marginBottomPx = px
                if ((mask and 8) != 0) rec.marginLeftPx = px
                markDirty(rec, DIRTY_LP, inBatch)
            }
            COMPAT_EDGES_PADDING -> {
                // Canonical EdgeMask: bit0=TOP, bit1=RIGHT, bit2=BOTTOM, bit3=LEFT
                val px = if (value.isFinite() && value > 0f) (value * d).roundToInt().coerceAtLeast(0) else 0
                if ((mask and 1) != 0) rec.padTopPx = px
                if ((mask and 2) != 0) rec.padRightPx = px
                if ((mask and 4) != 0) rec.padBottomPx = px
                if ((mask and 8) != 0) rec.padLeftPx = px
                markDirty(rec, DIRTY_PADDING, inBatch)
            }
        }
    }

    override fun resetStyle(nodeId: Int, inBatch: Boolean) {
        val rec = lookup(nodeId) ?: return
        rec.hasCustomLp = true
        rec.widthPx = ViewGroup.LayoutParams.WRAP_CONTENT
        rec.heightPx = ViewGroup.LayoutParams.WRAP_CONTENT
        rec.minWidthPx = 0
        rec.minHeightPx = 0
        rec.marginLeftPx = 0
        rec.marginTopPx = 0
        rec.marginRightPx = 0
        rec.marginBottomPx = 0
        rec.padLeftPx = 0
        rec.padTopPx = 0
        rec.padRightPx = 0
        rec.padBottomPx = 0
        rec.displayNone = false
        rec.view.visibility = rec.hostVisibility
        rec.layoutMeta?.let { meta ->
            meta.positionAbsolute = false
            meta.insetLeftPx = Int.MIN_VALUE
            meta.insetTopPx = Int.MIN_VALUE
            meta.insetRightPx = Int.MIN_VALUE
            meta.insetBottomPx = Int.MIN_VALUE
            meta.hasFlexItem = false
            meta.flexGrow = 0f
            meta.flexShrink = 1f
            meta.version++
        }
        markDirty(rec, DIRTY_LP or DIRTY_PADDING, inBatch)
    }

    override fun computeLayout(rootId: Int, availableWidth: Float, availableHeight: Float) {
        val rec = lookup(rootId) ?: return
        if (dirtyNodes.isNotEmpty()) {
            onBatchEnd(isUiRoot = false, rootNodeId = rootId)
        }
        val view = rec.view
        val d = host.getDensity()
        val wSpec = if (availableWidth.isFinite() && availableWidth > 0f) {
            View.MeasureSpec.makeMeasureSpec((availableWidth * d).roundToInt(), View.MeasureSpec.AT_MOST)
        } else {
            View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
        }
        val hSpec = if (availableHeight.isFinite() && availableHeight > 0f) {
            View.MeasureSpec.makeMeasureSpec((availableHeight * d).roundToInt(), View.MeasureSpec.AT_MOST)
        } else {
            View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
        }
        view.measure(wSpec, hSpec)
        view.layout(0, 0, view.measuredWidth, view.measuredHeight)
    }

    override fun getRect(nodeId: Int): NsRect? {
        val v = lookup(nodeId)?.view ?: return null
        val d = host.getDensity()
        return NsRect(v.left / d, v.top / d, v.width / d, v.height / d)
    }

    override fun writeRectDp(nodeId: Int, outRect: FloatArray): Boolean {
        val v = lookup(nodeId)?.view ?: return false
        val d = host.getDensity()
        outRect[0] = v.left / d
        outRect[1] = v.top / d
        outRect[2] = v.width / d
        outRect[3] = v.height / d
        return true
    }

    private fun flushRecord(rec: DynamicNodeRecord) {
        val flags = rec.dirtyFlags
        rec.dirtyFlags = 0
        if ((flags and DIRTY_PADDING) != 0) {
            rec.view.setPadding(rec.padLeftPx, rec.padTopPx, rec.padRightPx, rec.padBottomPx)
        }
        if ((flags and DIRTY_LP) != 0) {
            syncLayoutParams(rec)
        }
    }

    private fun syncLayoutParams(rec: DynamicNodeRecord) {
        val view = rec.view
        val existing = view.layoutParams
        val lp: ViewGroup.LayoutParams = when (existing) {
            is ViewGroup.MarginLayoutParams -> {
                existing.width = rec.widthPx
                existing.height = rec.heightPx
                existing.setMargins(rec.marginLeftPx, rec.marginTopPx, rec.marginRightPx, rec.marginBottomPx)
                existing
            }
            null -> {
                ViewGroup.MarginLayoutParams(rec.widthPx, rec.heightPx).apply {
                    setMargins(rec.marginLeftPx, rec.marginTopPx, rec.marginRightPx, rec.marginBottomPx)
                }
            }
            else -> {
                existing.width = rec.widthPx
                existing.height = rec.heightPx
                existing
            }
        }
        view.layoutParams = lp
        if (rec.minWidthPx > 0 || view.minimumWidth != rec.minWidthPx) {
            view.minimumWidth = rec.minWidthPx
        }
        if (rec.minHeightPx > 0 || view.minimumHeight != rec.minHeightPx) {
            view.minimumHeight = rec.minHeightPx
        }
    }

    /* ============================================================================
     * Diagnostics & Verification
     * ============================================================================ */

    override fun verifyRenderedNodes(): NsBackendVerifyResult {
        var hasView = false
        var hasText = false
        val d = host.getDensity()
        for (rec in nodes.values) {
            val v = rec.view
            val w = v.width / d
            val h = v.height / d
            if (w < 0f || h < 0f) return NsBackendVerifyResult(valid = false)
            if (v.visibility == View.GONE || (w <= 0f && h <= 0f)) continue
            hasView = true
            if (v is TextView && !v.text.isNullOrEmpty()) {
                hasText = true
            }
        }
        return NsBackendVerifyResult(valid = true, hasView = hasView, hasText = hasText)
    }

    override fun collectNodeSnapshots(out: MutableList<NsNodeSnapshot>) {
        val d = host.getDensity()
        for (rec in nodes.values) {
            val v = rec.view
            val name = rec.descriptor.qualifiedName
                .replace("\\", "\\\\")
                .replace("\"", "\\\"")
            out.add(
                NsNodeSnapshot(
                    nodeId = rec.nodeId,
                    backendName = backendName,
                    widgetOpcode = OP_WIDGET_DYNAMIC,
                    view = v,
                    rect = NsRect(v.left / d, v.top / d, v.width / d, v.height / d),
                    text = (v as? TextView)?.text?.toString(),
                    extraJson = "\"widgetType\":\"$name\",\"widgetTypeId\":${rec.descriptor.widgetTypeId}",
                    extraLogInfo = " type=${rec.descriptor.qualifiedName}#${rec.descriptor.widgetTypeId}",
                ),
            )
        }
    }
}
