package org.nativescript.experiment

import android.app.Activity
import android.util.Log
import org.json.JSONObject
import java.util.ServiceLoader

/**
 * Owns the 256-slot backend capability dispatch tables, `ServiceLoader` SPI discovery for
 * [NsLayoutBackend] and [NsWidgetPlugin], default backend resolution, and cached wire-registry
 * boot handshake JSON.
 */
internal class NsRuntimeBackendRegistry(
    private val host: NsBackendHost,
    private val getHostActivity: () -> Activity?,
    private val getViewportWidthDp: () -> Float,
    private val getViewportHeightDp: () -> Float,
    private val getDensity: () -> Float,
) {
    val backends = arrayOfNulls<NsNodeBackend>(NsBackendIds.MAX_BACKENDS)
    val hostBackends = arrayOfNulls<NsHostOpBackend>(NsBackendIds.MAX_BACKENDS)
    val widgetBackends = arrayOfNulls<NsWidgetOpBackend>(NsBackendIds.MAX_BACKENDS)
    val layoutBackends = arrayOfNulls<NsLayoutOpBackend>(NsBackendIds.MAX_BACKENDS)
    val directRectBackends = arrayOfNulls<NsDirectRectBackend>(NsBackendIds.MAX_BACKENDS)
    val rootBackends = arrayOfNulls<NsRootLayoutBackend>(NsBackendIds.MAX_BACKENDS)

    @Volatile
    var batchDrainBackend: NsBatchDrainBackend? = null

    @Volatile
    var activeBackends: Array<NsNodeBackend> = emptyArray()

    @Volatile
    var defaultBackendId: Int = 0
        private set

    @Volatile
    private var explicitDefaultBackendId: Int = 0

    val wireRegistry = NsWireRegistry(
        hostProvider = { host },
        onChanged = { invalidateWireRegistryJson() },
    )
    val dynamicBackend = NsDynamicWidgetBackend(wireRegistry)

    @Volatile
    private var cachedWireRegistryJson: String? = null

    fun discoverAndInitialize() {
        discoverCompiledBackends()
        registerBackend(dynamicBackend)
        discoverCompiledWidgetPlugins()
    }

    private fun discoverCompiledBackends() {
        try {
            val iter = ServiceLoader.load(
                NsLayoutBackend::class.java,
                NsAndroidRuntime::class.java.classLoader,
            ).iterator()
            while (iter.hasNext()) {
                try {
                    registerBackend(iter.next())
                } catch (err: Throwable) {
                    Log.w(
                        NsAndroidRuntime.VERIFY_TAG,
                        "[BACKEND_SPI] Failed instantiating service backend: ${err.message}",
                    )
                }
            }
        } catch (err: Throwable) {
            Log.w(NsAndroidRuntime.VERIFY_TAG, "[BACKEND_SPI] ServiceLoader scan failed: ${err.message}")
        }
    }

    private fun discoverCompiledWidgetPlugins() {
        try {
            val iter = ServiceLoader.load(
                NsWidgetPlugin::class.java,
                NsAndroidRuntime::class.java.classLoader,
            ).iterator()
            while (iter.hasNext()) {
                try {
                    registerWidgetPlugin(iter.next())
                } catch (err: Throwable) {
                    Log.w(
                        NsAndroidRuntime.VERIFY_TAG,
                        "[WIDGET_SPI] Failed instantiating service widget plugin: ${err.message}",
                    )
                }
            }
        } catch (err: Throwable) {
            Log.w(NsAndroidRuntime.VERIFY_TAG, "[WIDGET_SPI] ServiceLoader scan failed: ${err.message}")
        }
    }

    @Synchronized
    fun registerBackend(backend: NsNodeBackend) {
        val bid = backend.backendId
        require(bid in 1 until NsBackendIds.MAX_BACKENDS) {
            "Backend ID must be in 1..${NsBackendIds.MAX_BACKENDS - 1}, got $bid (${backend.backendName})"
        }
        backend.initialize(host)
        backends[bid] = backend
        hostBackends[bid] = backend as? NsHostOpBackend
        widgetBackends[bid] = backend as? NsWidgetOpBackend
        layoutBackends[bid] = backend as? NsLayoutOpBackend
        directRectBackends[bid] = backend as? NsDirectRectBackend
        rootBackends[bid] = backend as? NsRootLayoutBackend
        if (backend is NsBatchDrainBackend) {
            batchDrainBackend = backend
        }

        val list = ArrayList<NsNodeBackend>(4)
        var bestId = 0
        var bestPriority = Int.MIN_VALUE
        for (i in 1 until NsBackendIds.MAX_BACKENDS) {
            val b = backends[i] ?: continue
            list.add(b)
            if (b.defaultPriority > bestPriority) {
                bestPriority = b.defaultPriority
                bestId = i
            }
        }
        activeBackends = list.toTypedArray()
        val pinned = explicitDefaultBackendId
        defaultBackendId = if (pinned != 0 && backends[pinned] != null) pinned else bestId

        getHostActivity()?.let { backend.onActivityAttached(it) }
        val vw = getViewportWidthDp()
        val vh = getViewportHeightDp()
        if (vw > 0f && vh > 0f) {
            backend.onViewportChanged(vw, vh, getDensity())
        }
        invalidateWireRegistryJson()
        Log.i(
            NsAndroidRuntime.VERIFY_TAG,
            "[BACKEND] Registered id=$bid name=${backend.backendName} priority=${backend.defaultPriority} default=$defaultBackendId",
        )
    }

    @Synchronized
    fun registerWidgetPlugin(plugin: NsWidgetPlugin) {
        plugin.register(wireRegistry)
        invalidateWireRegistryJson()
        Log.i(
            NsAndroidRuntime.VERIFY_TAG,
            "[WIDGET_PLUGIN] Registered name=${plugin.pluginName} totalWidgets=${wireRegistry.getWidgetCount()}",
        )
    }

    private fun invalidateWireRegistryJson() {
        cachedWireRegistryJson = null
    }

    fun getWireRegistryJson(): String {
        cachedWireRegistryJson?.let { return it }
        synchronized(this) {
            cachedWireRegistryJson?.let { return it }
            val root = JSONObject()
            root.put("version", 1)
            val backendsObj = JSONObject()
            for (i in 1 until NsBackendIds.MAX_BACKENDS) {
                val b = backends[i] ?: continue
                backendsObj.put(b.backendName, b.backendId)
            }
            root.put("backends", backendsObj)
            root.put("widgets", wireRegistry.toWidgetsJsonObject())
            val json = root.toString()
            cachedWireRegistryJson = json
            return json
        }
    }

    @Synchronized
    fun setDefaultBackend(backendId: Int): Boolean {
        if (backendId == NsBackendIds.BACKEND_DEFAULT) {
            explicitDefaultBackendId = 0
            var bestId = 0
            var bestPriority = Int.MIN_VALUE
            for (i in 1 until NsBackendIds.MAX_BACKENDS) {
                val b = backends[i] ?: continue
                if (b.defaultPriority > bestPriority) {
                    bestPriority = b.defaultPriority
                    bestId = i
                }
            }
            defaultBackendId = bestId
            Log.i(NsAndroidRuntime.VERIFY_TAG, "[BACKEND] Default backend reset to auto (active=$defaultBackendId)")
            return true
        }
        if (backendId !in 1 until NsBackendIds.MAX_BACKENDS || backends[backendId] == null) {
            Log.w(NsAndroidRuntime.VERIFY_TAG, "[BACKEND] Cannot set default backend to unregistered id=$backendId")
            return false
        }
        explicitDefaultBackendId = backendId
        defaultBackendId = backendId
        Log.i(
            NsAndroidRuntime.VERIFY_TAG,
            "[BACKEND] Default backend set to id=$backendId name=${backends[backendId]?.backendName}",
        )
        return true
    }

    fun hasBackend(backendId: Int): Boolean =
        backendId in 1 until NsBackendIds.MAX_BACKENDS && backends[backendId] != null

    fun getRegisteredBackendNames(): Array<String> {
        val list = activeBackends
        return Array(list.size) { idx -> list[idx].backendName }
    }

    fun resolveBackendIdForCreate(flags: Int): Int {
        val requested = flags and 0xFF
        if (requested != NsBackendIds.BACKEND_DEFAULT) {
            return if (requested in 1 until NsBackendIds.MAX_BACKENDS && backends[requested] != null) requested else 0
        }
        return defaultBackendId
    }
}
