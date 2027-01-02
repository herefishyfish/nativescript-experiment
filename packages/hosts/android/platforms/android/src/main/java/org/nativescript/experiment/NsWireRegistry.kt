package org.nativescript.experiment

import android.content.Context
import android.view.View
import org.json.JSONObject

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
        const val OP_WIDGET_DYNAMIC = 0xFF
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
