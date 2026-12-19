package org.nativescript.experiment

import android.app.Activity
import android.content.ContextWrapper
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.util.LruCache
import android.widget.ImageView
import org.json.JSONArray
import org.json.JSONObject
import java.lang.ref.WeakReference
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer
import java.nio.charset.StandardCharsets
import java.util.Collections
import java.util.ServiceLoader
import java.util.WeakHashMap
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger

/**
 * Callback delivering raw HTTP response bytes back onto the Android Main Looper
 * (so JS/V8 callbacks always execute safely on the V8 UI thread).
 */
interface NsHttpBytesCallback {
    fun onResponse(statusCode: Int, body: ByteArray?, error: String?)
}

/**
 * Full HTTP callback delivering status, JSON-encoded response headers, body bytes,
 * and optional error onto the Android Main Looper.
 */
interface NsHttpResponseCallback {
    fun onResponse(statusCode: Int, headersJson: String?, body: ByteArray?, error: String?)
}

/**
 * Single-API HTTP callback delivering response payload either as a bulk `DirectByteBuffer`
 * (convertible to V8 `ArrayBuffer` in 1 call via `ArrayBuffer.from`) or a pre-decoded UTF-8
 * `String` (0-copy for text/JSON requests) onto the Android Main Looper.
 */
interface NsHttpDirectCallback {
    fun onResponse(
        statusCode: Int,
        headersJson: String?,
        bodyBuf: ByteBuffer?,
        bodyUtf8: String?,
        error: String?,
    )
}

/**
 * Pluggable image loading and caching Service Provider Interface.
 *
 * Discovered automatically via JVM `ServiceLoader` using
 * `META-INF/services/org.nativescript.experiment.NsImageLoader` (for example from
 * `@ns-experiment/image-cache`), or registered via [NsHttpHelper.setImageLoader].
 * When no provider is installed, [NsHttpHelper] uses its built-in pure-Kotlin
 * downsampled memory-LRU loader with zero external dependencies.
 */
interface NsImageLoader {
    /** Diagnostic engine name (e.g. `"glide"`). */
    val loaderName: String

    /** Loads a remote image [url] into [view] with optional target dimensions in pixels. */
    fun loadInto(view: ImageView, url: String, hintWidthPx: Int, hintHeightPx: Int)

    /** Cancels any pending image load associated with [view]. */
    fun cancel(view: ImageView)
}

/**
 * Minimal pure-Kotlin `HttpURLConnection` background-thread fetcher and LRU-cached bitmap
 * image loader (zero third-party image dependencies) used on Android V8.
 */
object NsHttpHelper {
    private val executor = Executors.newCachedThreadPool()
    private val imageThreadCounter = AtomicInteger(1)
    private val imageExecutor = Executors.newFixedThreadPool(4) { runnable ->
        Thread({
            try {
                Process.setThreadPriority(Process.THREAD_PRIORITY_BACKGROUND)
            } catch (_: Throwable) {
                // Ignore if priority adjustment is unavailable.
            }
            runnable.run()
        }, "ns-img-${imageThreadCounter.getAndIncrement()}").apply {
            isDaemon = true
        }
    }
    private val mainHandler = Handler(Looper.getMainLooper())
    private val imageCache: LruCache<String, Bitmap> = run {
        val maxKb = ((Runtime.getRuntime().maxMemory() / 1024L) / 8L).toInt().coerceIn(8192, 49152)
        object : LruCache<String, Bitmap>(maxKb) {
            override fun sizeOf(key: String, value: Bitmap): Int = (value.byteCount / 1024).coerceAtLeast(1)
        }
    }
    private val activeImageUrls: MutableMap<ImageView, String> =
        Collections.synchronizedMap(WeakHashMap())
    private val inFlightImages = ConcurrentHashMap<String, MutableList<WeakReference<ImageView>>>()

    @Volatile
    private var imageLoaderResolved = false

    @Volatile
    private var discoveredImageLoader: NsImageLoader? = null

    private fun resolveImageLoader(): NsImageLoader? {
        if (imageLoaderResolved) return discoveredImageLoader
        synchronized(this) {
            if (imageLoaderResolved) return discoveredImageLoader
            discoveredImageLoader = try {
                val sl = ServiceLoader.load(
                    NsImageLoader::class.java,
                    NsImageLoader::class.java.classLoader,
                )
                sl.firstOrNull()
            } catch (_: Throwable) {
                null
            }
            imageLoaderResolved = true
            return discoveredImageLoader
        }
    }

    @JvmStatic
    fun setImageLoader(loader: NsImageLoader?) {
        synchronized(this) {
            discoveredImageLoader = loader
            imageLoaderResolved = true
        }
    }

    @JvmStatic
    fun getActiveImageLoaderName(): String = resolveImageLoader()?.loaderName ?: "builtin"

    @JvmStatic
    fun cancelImageLoad(view: ImageView) {
        activeImageUrls.remove(view)
        try {
            resolveImageLoader()?.cancel(view)
        } catch (_: Throwable) {
            // Ignore lifecycle errors when cancelling during view teardown.
        }
    }

    private fun isContextDestroyed(view: ImageView): Boolean {
        var unwrapped = view.context ?: return true
        while (unwrapped is ContextWrapper) {
            if (unwrapped is Activity) {
                return unwrapped.isDestroyed || unwrapped.isFinishing
            }
            unwrapped = unwrapped.baseContext ?: break
        }
        return false
    }

    private fun readBufferBytes(buf: ByteBuffer?, len: Int): ByteArray? {
        if (buf == null || len <= 0) return null
        val dup = buf.duplicate()
        dup.rewind()
        val count = minOf(len, dup.remaining())
        if (count <= 0) return null
        val out = ByteArray(count)
        dup.get(out)
        return out
    }

    @JvmStatic
    fun fetchBytes(urlString: String, timeoutMs: Int, callback: NsHttpBytesCallback) {
        request(urlString, "GET", null, null, null, timeoutMs, true, object : NsHttpResponseCallback {
            override fun onResponse(statusCode: Int, headersJson: String?, body: ByteArray?, error: String?) {
                callback.onResponse(statusCode, body, error)
            }
        })
    }

    @JvmStatic
    fun requestDirect(
        method: String,
        urlString: String,
        headersJson: String?,
        bodyBuf: ByteBuffer?,
        bodyLen: Int,
        timeoutMs: Int,
        callback: NsHttpDirectCallback,
    ) {
        requestDirect(method, urlString, headersJson, bodyBuf, bodyLen, timeoutMs, true, false, callback)
    }

    @JvmStatic
    fun requestDirect(
        method: String,
        urlString: String,
        headersJson: String?,
        bodyBuf: ByteBuffer?,
        bodyLen: Int,
        timeoutMs: Int,
        followRedirects: Boolean,
        decodeUtf8: Boolean,
        callback: NsHttpDirectCallback,
    ) {
        // Copy DirectByteBuffer payload synchronously on the calling thread before hopping threads
        // so V8 GC / mutation cannot invalidate the buffer while the HTTP call is in flight.
        val bodyBytes = readBufferBytes(bodyBuf, bodyLen)
        executor.execute {
            var conn: HttpURLConnection? = null
            try {
                val url = URL(urlString)
                val upperMethod = if (method.isBlank()) "GET" else method.uppercase()
                conn = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = upperMethod
                    instanceFollowRedirects = followRedirects
                    val t = if (timeoutMs > 0) timeoutMs else 15000
                    connectTimeout = t
                    readTimeout = t
                    if (!headersJson.isNullOrBlank()) {
                        val hdrObj = JSONObject(headersJson)
                        val keys = hdrObj.keys()
                        while (keys.hasNext()) {
                            val k = keys.next()
                            setRequestProperty(k, hdrObj.optString(k, ""))
                        }
                    }
                    if (bodyBytes != null && upperMethod != "GET" && upperMethod != "HEAD") {
                        doOutput = true
                        outputStream.use { it.write(bodyBytes) }
                    }
                }
                val status = conn.responseCode
                val headersObj = JSONObject()
                val rawHeaders = conn.headerFields
                if (rawHeaders != null) {
                    for ((k, vals) in rawHeaders) {
                        if (k == null || vals == null || vals.isEmpty()) continue
                        if (vals.size == 1) {
                            headersObj.put(k, vals[0])
                        } else {
                            val arr = JSONArray()
                            for (v in vals) arr.put(v)
                            headersObj.put(k, arr)
                        }
                    }
                }
                val bytes = if (upperMethod == "HEAD") {
                    ByteArray(0)
                } else {
                    val stream = if (status in 200..399) conn.inputStream else conn.errorStream
                    stream?.use { it.readBytes() } ?: ByteArray(0)
                }
                val headersStr = headersObj.toString()
                val responseBuf: ByteBuffer?
                val responseUtf8: String?
                if (decodeUtf8) {
                    responseBuf = null
                    responseUtf8 = if (bytes.isEmpty()) "" else String(bytes, StandardCharsets.UTF_8)
                } else {
                    responseUtf8 = null
                    responseBuf = if (bytes.isEmpty()) {
                        null
                    } else {
                        ByteBuffer.allocateDirect(bytes.size).apply {
                            put(bytes)
                            rewind()
                        }
                    }
                }
                mainHandler.post {
                    callback.onResponse(status, headersStr, responseBuf, responseUtf8, null)
                }
            } catch (t: Throwable) {
                val msg = t.message ?: t.toString()
                mainHandler.post {
                    callback.onResponse(0, null, null, null, msg)
                }
            } finally {
                try {
                    conn?.disconnect()
                } catch (_: Throwable) {
                    // ignore
                }
            }
        }
    }

    @JvmStatic
    fun request(
        urlString: String,
        method: String,
        headerKeys: Array<String>?,
        headerValues: Array<String>?,
        bodyBytes: ByteArray?,
        timeoutMs: Int,
        followRedirects: Boolean,
        callback: NsHttpResponseCallback,
    ) {
        executor.execute {
            var conn: HttpURLConnection? = null
            try {
                val url = URL(urlString)
                val upperMethod = if (method.isBlank()) "GET" else method.uppercase()
                conn = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = upperMethod
                    instanceFollowRedirects = followRedirects
                    val t = if (timeoutMs > 0) timeoutMs else 15000
                    connectTimeout = t
                    readTimeout = t
                    if (headerKeys != null && headerValues != null) {
                        val n = minOf(headerKeys.size, headerValues.size)
                        for (i in 0 until n) {
                            setRequestProperty(headerKeys[i], headerValues[i])
                        }
                    }
                    if (bodyBytes != null && upperMethod != "GET" && upperMethod != "HEAD") {
                        doOutput = true
                        outputStream.use { it.write(bodyBytes) }
                    }
                }
                val status = conn.responseCode
                val headersObj = JSONObject()
                val rawHeaders = conn.headerFields
                if (rawHeaders != null) {
                    for ((k, vals) in rawHeaders) {
                        if (k == null || vals == null || vals.isEmpty()) continue
                        if (vals.size == 1) {
                            headersObj.put(k, vals[0])
                        } else {
                            val arr = JSONArray()
                            for (v in vals) arr.put(v)
                            headersObj.put(k, arr)
                        }
                    }
                }
                val bytes = if (upperMethod == "HEAD") {
                    ByteArray(0)
                } else {
                    val stream = if (status in 200..399) conn.inputStream else conn.errorStream
                    stream?.use { it.readBytes() } ?: ByteArray(0)
                }
                val headersStr = headersObj.toString()
                mainHandler.post {
                    callback.onResponse(status, headersStr, bytes, null)
                }
            } catch (t: Throwable) {
                val msg = t.message ?: t.toString()
                mainHandler.post {
                    callback.onResponse(0, null, null, msg)
                }
            } finally {
                try {
                    conn?.disconnect()
                } catch (_: Throwable) {
                    // ignore
                }
            }
        }
    }

    private fun quantizeTargetBucket(maxDimPx: Int): Int = when {
        maxDimPx <= 0 -> 1080
        maxDimPx <= 160 -> 160
        maxDimPx <= 320 -> 320
        maxDimPx <= 640 -> 640
        else -> 1080
    }

    private fun decodeDownsampled(bytes: ByteArray, targetMaxEdge: Int): Bitmap? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        val outW = bounds.outWidth
        val outH = bounds.outHeight
        if (outW <= 0 || outH <= 0) {
            return BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        }
        var inSampleSize = 1
        val maxSrc = maxOf(outW, outH)
        while ((maxSrc / (inSampleSize * 2)) >= targetMaxEdge) {
            inSampleSize *= 2
        }
        val opts = BitmapFactory.Options().apply {
            this.inSampleSize = inSampleSize
            inPreferredConfig = Bitmap.Config.ARGB_8888
        }
        return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts)?.also { bmp ->
            try {
                bmp.prepareToDraw()
            } catch (_: Throwable) {
                // Best-effort pre-upload hint.
            }
        }
    }

    @JvmStatic
    fun loadImageInto(view: ImageView, url: String) {
        loadImageInto(view, url, 0, 0)
    }

    @JvmStatic
    fun loadImageInto(view: ImageView, url: String, hintWidthPx: Int, hintHeightPx: Int) {
        if (url.isBlank()) return
        if (isContextDestroyed(view)) return
        val externalLoader = resolveImageLoader()
        if (externalLoader != null) {
            activeImageUrls.remove(view)
            externalLoader.loadInto(view, url, hintWidthPx, hintHeightPx)
            return
        }
        val w = when {
            hintWidthPx > 0 -> hintWidthPx
            view.width > 0 -> view.width
            (view.layoutParams?.width ?: 0) > 0 -> view.layoutParams.width
            else -> 0
        }
        val h = when {
            hintHeightPx > 0 -> hintHeightPx
            view.height > 0 -> view.height
            (view.layoutParams?.height ?: 0) > 0 -> view.layoutParams.height
            else -> 0
        }
        val bucket = quantizeTargetBucket(maxOf(w, h))
        val cacheKey = "$url#$bucket"
        activeImageUrls[view] = cacheKey
        val cached = imageCache.get(cacheKey)
        if (cached != null && !cached.isRecycled) {
            view.setImageBitmap(cached)
            return
        }
        // Clear any recycled bitmap immediately so scrolled rows never flash stale avatars/photos.
        view.setImageDrawable(null)
        val viewRef = WeakReference(view)
        var shouldFetch = false
        synchronized(inFlightImages) {
            val existing = inFlightImages[cacheKey]
            if (existing != null) {
                existing.add(viewRef)
            } else {
                inFlightImages[cacheKey] = mutableListOf(viewRef)
                shouldFetch = true
            }
        }
        if (!shouldFetch) return
        imageExecutor.execute {
            var conn: HttpURLConnection? = null
            var decoded: Bitmap? = null
            try {
                conn = (URL(url).openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    instanceFollowRedirects = true
                    connectTimeout = 12000
                    readTimeout = 12000
                }
                val status = conn.responseCode
                if (status in 200..299) {
                    val bytes = conn.inputStream?.use { it.readBytes() }
                    if (bytes != null && bytes.isNotEmpty()) {
                        decoded = decodeDownsampled(bytes, bucket)
                        if (decoded != null) {
                            imageCache.put(cacheKey, decoded)
                        }
                    }
                }
            } catch (_: Throwable) {
                // Ignore transient network/lifecycle errors.
            } finally {
                try {
                    conn?.disconnect()
                } catch (_: Throwable) {
                    // ignore
                }
                val waiters = synchronized(inFlightImages) {
                    inFlightImages.remove(cacheKey)
                }
                val bmp = decoded
                if (bmp != null && !bmp.isRecycled && waiters != null && waiters.isNotEmpty()) {
                    mainHandler.post {
                        if (bmp.isRecycled) return@post
                        for (ref in waiters) {
                            val target = ref.get() ?: continue
                            if (isContextDestroyed(target)) continue
                            if (activeImageUrls[target] == cacheKey) {
                                target.setImageBitmap(bmp)
                            }
                        }
                    }
                }
            }
        }
    }
}
