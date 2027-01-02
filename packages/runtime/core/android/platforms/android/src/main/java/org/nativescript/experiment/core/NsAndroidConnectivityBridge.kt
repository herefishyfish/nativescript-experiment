package org.nativescript.experiment.core

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Handler
import android.os.Looper

/**
 * Callback interface invoked on the Android main Looper whenever the active
 * network connection type changes.
 */
interface NsConnectivityCallback {
    fun onConnectionTypeChanged(connectionType: Int)
}

/**
 * Android SDK Connectivity bridge backed by [ConnectivityManager] and
 * [ConnectivityManager.NetworkCallback] (API 24+).
 *
 * Connection type codes match `@ns-experiment/core`'s `connectionType` enum:
 * - `0`: none
 * - `1`: wifi
 * - `2`: mobile (cellular)
 * - `3`: ethernet
 * - `4`: bluetooth
 * - `5`: vpn
 */
object NsAndroidConnectivityBridge {
    const val CONNECTION_NONE = 0
    const val CONNECTION_WIFI = 1
    const val CONNECTION_MOBILE = 2
    const val CONNECTION_ETHERNET = 3
    const val CONNECTION_BLUETOOTH = 4
    const val CONNECTION_VPN = 5

    private val lock = Any()
    private val mainHandler = Handler(Looper.getMainLooper())

    private var activeManager: ConnectivityManager? = null
    private var activeNetworkCallback: ConnectivityManager.NetworkCallback? = null
    private var activeListener: NsConnectivityCallback? = null
    private var lastReportedType: Int = -1

    private fun resolveConnectivityManager(context: Context?): ConnectivityManager? {
        val appCtx = context?.applicationContext ?: context ?: return null
        return appCtx.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
    }

    private fun mapCapabilities(capabilities: NetworkCapabilities?): Int {
        if (capabilities == null) {
            return CONNECTION_NONE
        }
        return when {
            capabilities.hasTransport(NetworkCapabilities.TRANSPORT_VPN) -> CONNECTION_VPN
            capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> CONNECTION_WIFI
            capabilities.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> CONNECTION_MOBILE
            capabilities.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> CONNECTION_ETHERNET
            capabilities.hasTransport(NetworkCapabilities.TRANSPORT_BLUETOOTH) -> CONNECTION_BLUETOOTH
            else -> CONNECTION_NONE
        }
    }

    private fun queryActiveConnectionType(manager: ConnectivityManager): Int {
        return try {
            val activeNetwork = manager.activeNetwork ?: return CONNECTION_NONE
            val capabilities = manager.getNetworkCapabilities(activeNetwork)
            mapCapabilities(capabilities)
        } catch (_: SecurityException) {
            CONNECTION_NONE
        }
    }

    @JvmStatic
    fun getConnectionType(context: Context?): Int {
        val manager = resolveConnectivityManager(context) ?: return CONNECTION_NONE
        return queryActiveConnectionType(manager)
    }

    @JvmStatic
    fun startMonitoring(context: Context?, callback: NsConnectivityCallback?): Boolean {
        if (callback == null) {
            return false
        }
        val manager = resolveConnectivityManager(context) ?: return false

        synchronized(lock) {
            stopMonitoringLocked()

            lastReportedType = queryActiveConnectionType(manager)
            activeManager = manager
            activeListener = callback

            val networkCallback = object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    notifyCurrentState(manager, callback, this)
                }

                override fun onLost(network: Network) {
                    notifyCurrentState(manager, callback, this)
                }

                override fun onCapabilitiesChanged(
                    network: Network,
                    networkCapabilities: NetworkCapabilities,
                ) {
                    val active = try {
                        manager.activeNetwork
                    } catch (_: SecurityException) {
                        null
                    }
                    val nextType = if (active == null || active == network) {
                        mapCapabilities(networkCapabilities)
                    } else {
                        queryActiveConnectionType(manager)
                    }
                    dispatchIfChanged(nextType, callback, this)
                }
            }

            return try {
                manager.registerDefaultNetworkCallback(networkCallback)
                activeNetworkCallback = networkCallback
                true
            } catch (_: SecurityException) {
                stopMonitoringLocked()
                false
            } catch (_: RuntimeException) {
                stopMonitoringLocked()
                false
            }
        }
    }

    @JvmStatic
    fun stopMonitoring() {
        synchronized(lock) {
            stopMonitoringLocked()
        }
    }

    private fun notifyCurrentState(
        manager: ConnectivityManager,
        listener: NsConnectivityCallback,
        owner: ConnectivityManager.NetworkCallback,
    ) {
        val nextType = queryActiveConnectionType(manager)
        dispatchIfChanged(nextType, listener, owner)
    }

    private fun dispatchIfChanged(
        nextType: Int,
        listener: NsConnectivityCallback,
        owner: ConnectivityManager.NetworkCallback,
    ) {
        val shouldDispatch = synchronized(lock) {
            if (activeNetworkCallback !== owner || activeListener !== listener) {
                false
            } else if (nextType == lastReportedType) {
                false
            } else {
                lastReportedType = nextType
                true
            }
        }
        if (!shouldDispatch) {
            return
        }
        mainHandler.post {
            val stillActive = synchronized(lock) {
                activeNetworkCallback === owner && activeListener === listener
            }
            if (stillActive) {
                listener.onConnectionTypeChanged(nextType)
            }
        }
    }

    private fun stopMonitoringLocked() {
        val manager = activeManager
        val callback = activeNetworkCallback
        activeManager = null
        activeNetworkCallback = null
        activeListener = null
        lastReportedType = -1
        if (manager != null && callback != null) {
            try {
                manager.unregisterNetworkCallback(callback)
            } catch (_: IllegalArgumentException) {
                // Already unregistered by the system
            } catch (_: RuntimeException) {
                // Ignore teardown races on process shutdown
            }
        }
    }
}
