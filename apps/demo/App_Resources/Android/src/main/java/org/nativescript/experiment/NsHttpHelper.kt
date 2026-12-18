package org.nativescript.experiment

import android.os.Handler
import android.os.Looper
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/**
 * Callback delivering raw HTTP response bytes back onto the Android Main Looper
 * (so JS/V8 callbacks always execute safely on the V8 UI thread).
 */
interface NsHttpBytesCallback {
    fun onResponse(statusCode: Int, body: ByteArray?, error: String?)
}

/**
 * Minimal pure-Kotlin `HttpURLConnection` background-thread fetcher used when
 * `globalThis.fetch` is unavailable on Android V8 (e.g. `ImageSource.fromUrl`).
 */
object NsHttpHelper {
    private val executor = Executors.newCachedThreadPool()
    private val mainHandler = Handler(Looper.getMainLooper())

    @JvmStatic
    fun fetchBytes(urlString: String, timeoutMs: Int, callback: NsHttpBytesCallback) {
        executor.execute {
            var conn: HttpURLConnection? = null
            try {
                val url = URL(urlString)
                conn = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    instanceFollowRedirects = true
                    val t = if (timeoutMs > 0) timeoutMs else 15000
                    connectTimeout = t
                    readTimeout = t
                }
                val status = conn.responseCode
                val stream = if (status in 200..399) conn.inputStream else conn.errorStream
                val bytes = stream?.use { it.readBytes() } ?: ByteArray(0)
                mainHandler.post {
                    callback.onResponse(status, bytes, null)
                }
            } catch (t: Throwable) {
                val msg = t.message ?: t.toString()
                mainHandler.post {
                    callback.onResponse(0, null, msg)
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
}
