package org.nativescript.mason

import android.content.Context
import android.view.View
import org.nativescript.mason.masonkit.AppFonts
import org.nativescript.mason.masonkit.BatchEventListener
import org.nativescript.mason.masonkit.GlideMasonImageLoader
import org.nativescript.mason.masonkit.Mason
import org.nativescript.mason.masonkit.MasonBatchExecutor
import org.nativescript.mason.masonkit.MasonImageLoader
import org.nativescript.mason.masonkit.Node
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * Canonical Android Mason adapter bridging NativeScript Next runtime batch flushes onto modular
 * MasonKit's `MASON_BATCH_PROTOCOL v1` [MasonBatchExecutor] and pluggable [MasonImageLoader].
 */
class NsMasonBatchAndroid(
    private val executor: MasonBatchExecutor = MasonBatchExecutor.shared,
    private val mason: Mason = Mason.shared,
) {
    @Volatile private var initialized: Boolean = false

    internal fun ensureInitialized(context: Context) {
        if (!initialized) {
            initialized = true
            mason.preflight = true
            runCatching { mason.watchViewport(context) }.onFailure {
                val d = context.resources?.displayMetrics?.density ?: 0f
                if (d > 0f && d.isFinite() && mason.scale != d) mason.setDeviceScale(d)
            }
        }
        if (mason.appFolder == null || AppFonts.fontsDirectory == null) {
            runCatching {
                val appDir = java.io.File(context.filesDir, "app")
                if (mason.appFolder == null && appDir.isDirectory) mason.appFolder = appDir.absolutePath
                val fontsDir = java.io.File(appDir, "fonts")
                if (AppFonts.fontsDirectory == null && fontsDir.isDirectory) AppFonts.fontsDirectory = fontsDir.absolutePath
            }
        }
    }

    /** Executes a `MASON_BATCH_PROTOCOL v1` command buffer + UTF-8 string slab. */
    @JvmName("execInstance")
    fun exec(
        context: Context,
        cmdBuf: ByteBuffer,
        cmdLen: Int = cmdBuf.limit(),
        strBuf: ByteBuffer? = null,
        strLen: Int = strBuf?.limit() ?: 0,
    ): Int {
        ensureInitialized(context)
        return if (executor === MasonBatchExecutor.shared) {
            MasonBatchExecutor.exec(context, mason, cmdBuf, cmdLen, strBuf, strLen)
        } else {
            executor.execute(context, mason, cmdBuf, cmdLen, strBuf, strLen)
        }
    }

    /** Convenience `ByteArray` overload for callers without direct `ByteBuffer`s. */
    @JvmName("execBytesInstance")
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

    @JvmName("getViewInstance")
    fun getView(nodeId: Int): View? = executor.getView(nodeId)

    @JvmName("getNodeInstance")
    fun getNode(nodeId: Int): Node? = executor.getNode(nodeId)

    @JvmName("registerForeignViewInstance")
    fun registerForeignView(nodeId: Int, view: View) = executor.registerForeignView(nodeId, view)

    @JvmName("getRectInstance")
    fun getRect(nodeId: Int, out: FloatArray): Boolean = executor.getRect(nodeId, out)

    @JvmName("getRectArrayInstance")
    fun getRectArray(nodeId: Int): FloatArray? = FloatArray(4).takeIf { executor.getRect(nodeId, it) }

    @JvmName("setEventListenerInstance")
    fun setEventListener(listener: BatchEventListener?) = executor.setEventListener(listener)

    @JvmName("setImageLoaderInstance")
    fun setImageLoader(loader: MasonImageLoader?) { Mason.imageLoader = loader ?: GlideMasonImageLoader }

    @JvmName("getImageLoaderInstance")
    fun getImageLoader(): MasonImageLoader = Mason.imageLoader

    @JvmName("setAppFolderInstance")
    fun setAppFolder(path: String?) { mason.appFolder = path }

    @JvmName("setDeviceScaleInstance")
    fun setDeviceScale(scale: Float) { if (scale > 0f && scale.isFinite()) mason.setDeviceScale(scale) }

    @JvmName("clearInstance")
    fun clear() = executor.clear()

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
        ): Int {
            shared.ensureInitialized(context)
            return MasonBatchExecutor.exec(context, Mason.shared, cmdBuf, cmdLen, strBuf, strLen)
        }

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
