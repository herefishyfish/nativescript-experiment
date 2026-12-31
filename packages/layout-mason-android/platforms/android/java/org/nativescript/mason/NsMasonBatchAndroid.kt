package org.nativescript.mason

import android.content.Context
import android.view.View
import org.nativescript.mason.masonkit.BatchEventListener
import org.nativescript.mason.masonkit.GlideMasonImageLoader
import org.nativescript.mason.masonkit.Mason
import org.nativescript.mason.masonkit.MasonBatchExecutor
import org.nativescript.mason.masonkit.MasonImageLoader
import org.nativescript.mason.masonkit.Node
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * Thin Android adapter bridging NativeScript Next runtime batch flushes onto modular MasonKit's
 * `MASON_BATCH_PROTOCOL v1` [MasonBatchExecutor] and pluggable [MasonImageLoader].
 *
 * Coexists cleanly alongside the existing `org.nativescript.experiment.mason.NsMasonBackend` /
 * `NsMasonViews` stack so apps can opt into modular MasonKit incrementally.
 */
class NsMasonBatchAndroid(
    private val executor: MasonBatchExecutor = MasonBatchExecutor.shared,
    private val mason: Mason = Mason.shared,
) {
    /**
     * Executes a `MASON_BATCH_PROTOCOL v1` binary command buffer + UTF-8 string slab against
     * the backing [MasonBatchExecutor].
     *
     * Returns the number of commands executed (`>= 0`) or a negative `MasonBatchExecutor.ERR_*`
     * status code on protocol error.
     */
    fun exec(
        context: Context,
        cmdBuf: ByteBuffer,
        cmdLen: Int = cmdBuf.limit(),
        strBuf: ByteBuffer? = null,
        strLen: Int = strBuf?.limit() ?: 0,
    ): Int {
        if (executor === MasonBatchExecutor.shared) {
            return MasonBatchExecutor.exec(context, mason, cmdBuf, cmdLen, strBuf, strLen)
        }
        return executor.execute(context, mason, cmdBuf, cmdLen, strBuf, strLen)
    }

    /**
     * Convenience overload accepting `ByteArray` command/string payloads (for JNI / JS TypedArray
     * callers that do not hold direct `ByteBuffer`s).
     */
    fun execBytes(
        context: Context,
        cmdBytes: ByteArray,
        cmdLen: Int = cmdBytes.size,
        strBytes: ByteArray? = null,
        strLen: Int = strBytes?.size ?: 0,
    ): Int {
        val cmdBuf = ByteBuffer.wrap(cmdBytes).order(ByteOrder.LITTLE_ENDIAN)
        val strBuf = strBytes?.let { ByteBuffer.wrap(it).order(ByteOrder.LITTLE_ENDIAN) }
        return exec(context, cmdBuf, cmdLen, strBuf, strLen)
    }

    /** Returns the Android [View] registered for [nodeId], or `null` if absent or non-View. */
    fun getView(nodeId: Int): View? = executor.getView(nodeId)

    /** Returns the underlying Mason [Node] for [nodeId], if present. */
    fun getNode(nodeId: Int): Node? = executor.getNode(nodeId)

    /** Registers an externally created native Android [View] (foreign widget) at [nodeId]. */
    fun registerForeignView(nodeId: Int, view: View) {
        executor.registerForeignView(nodeId, view)
    }

    /**
     * Copies `[x, y, width, height]` for [nodeId] into [out] (length >= 4).
     * Returns `true` if the node exists and [out] was populated.
     */
    fun getRect(nodeId: Int, out: FloatArray): Boolean = executor.getRect(nodeId, out)

    /** Returns a fresh `[x, y, width, height]` array for [nodeId], or `null` if missing. */
    fun getRectArray(nodeId: Int): FloatArray? {
        val rect = FloatArray(4)
        return if (executor.getRect(nodeId, rect)) rect else null
    }

    /** Sets or clears the unified event callback for events gated by `OP_SET_EVENT_MASK`. */
    fun setEventListener(listener: BatchEventListener?) {
        executor.setEventListener(listener)
    }

    /**
     * Installs a pluggable [MasonImageLoader] (e.g. Coil, Fresco, Picasso, or custom pipeline).
     * Passing `null` restores MasonKit's default [GlideMasonImageLoader].
     */
    fun setImageLoader(loader: MasonImageLoader?) {
        Mason.imageLoader = loader ?: GlideMasonImageLoader
    }

    /** Returns the currently active [MasonImageLoader]. */
    fun getImageLoader(): MasonImageLoader = Mason.imageLoader

    /** Configures the app root folder used for resolving `~/` asset URLs. */
    fun setAppFolder(path: String?) {
        mason.appFolder = path
    }

    /** Updates the device display density scale on the backing [Mason] instance. */
    fun setDeviceScale(scale: Float) {
        if (scale > 0f && scale.isFinite()) {
            mason.setDeviceScale(scale)
        }
    }

    /** Detaches event listeners and empties the executor's node table. */
    fun clear() {
        executor.clear()
    }

    companion object {
        const val PROTOCOL_VERSION: Int = MasonBatchExecutor.VERSION
        const val MAGIC: Int = MasonBatchExecutor.MAGIC

        @JvmStatic
        val shared: NsMasonBatchAndroid = NsMasonBatchAndroid(
            executor = MasonBatchExecutor.shared,
            mason = Mason.shared,
        )

        @JvmStatic
        @JvmOverloads
        fun exec(
            context: Context,
            cmdBuf: ByteBuffer,
            cmdLen: Int = cmdBuf.limit(),
            strBuf: ByteBuffer? = null,
            strLen: Int = strBuf?.limit() ?: 0,
        ): Int = MasonBatchExecutor.exec(context, Mason.shared, cmdBuf, cmdLen, strBuf, strLen)

        @JvmStatic
        @JvmOverloads
        fun execBytes(
            context: Context,
            cmdBytes: ByteArray,
            cmdLen: Int = cmdBytes.size,
            strBytes: ByteArray? = null,
            strLen: Int = strBytes?.size ?: 0,
        ): Int = shared.execBytes(context, cmdBytes, cmdLen, strBytes, strLen)

        @JvmStatic
        fun getView(nodeId: Int): View? = shared.getView(nodeId)

        @JvmStatic
        fun getNode(nodeId: Int): Node? = shared.getNode(nodeId)

        @JvmStatic
        fun registerForeignView(nodeId: Int, view: View) = shared.registerForeignView(nodeId, view)

        @JvmStatic
        fun getRect(nodeId: Int, out: FloatArray): Boolean = shared.getRect(nodeId, out)

        @JvmStatic
        fun getRectArray(nodeId: Int): FloatArray? = shared.getRectArray(nodeId)

        @JvmStatic
        fun setEventListener(listener: BatchEventListener?) = shared.setEventListener(listener)

        @JvmStatic
        fun setImageLoader(loader: MasonImageLoader?) = shared.setImageLoader(loader)

        @JvmStatic
        fun getImageLoader(): MasonImageLoader = shared.getImageLoader()

        @JvmStatic
        fun resetImageLoader() {
            Mason.imageLoader = GlideMasonImageLoader
        }

        @JvmStatic
        fun setAppFolder(path: String?) = shared.setAppFolder(path)

        @JvmStatic
        fun setDeviceScale(scale: Float) = shared.setDeviceScale(scale)

        @JvmStatic
        fun clear() = shared.clear()
    }
}
