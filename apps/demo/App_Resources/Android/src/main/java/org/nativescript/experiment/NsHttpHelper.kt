package org.nativescript.experiment

import android.app.Activity
import android.content.ContextWrapper
import android.os.Handler
import android.os.Looper
import android.widget.ImageView
import com.bumptech.glide.Glide
import org.json.JSONArray
import org.json.JSONObject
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
 * Full HTTP callback delivering status, JSON-encoded response headers, body bytes,
 * and optional error onto the Android Main Looper.
 */
interface NsHttpResponseCallback {
    fun onResponse(statusCode: Int, headersJson: String?, body: ByteArray?, error: String?)
}

/**
 * Minimal pure-Kotlin `HttpURLConnection` background-thread fetcher + Glide image loader
 * used when `globalThis.fetch` is unavailable on Android V8.
 */
object NsHttpHelper {
    private val executor = Executors.newCachedThreadPool()
    private val mainHandler = Handler(Looper.getMainLooper())

    @JvmStatic
    fun fetchBytes(urlString: String, timeoutMs: Int, callback: NsHttpBytesCallback) {
        request(urlString, "GET", null, null, null, timeoutMs, true, object : NsHttpResponseCallback {
            override fun onResponse(statusCode: Int, headersJson: String?, body: ByteArray?, error: String?) {
                callback.onResponse(statusCode, body, error)
            }
        })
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

    @JvmStatic
    fun loadImageInto(view: ImageView, url: String) {
        if (url.isBlank()) return
        val ctx = view.context ?: return
        var unwrapped = ctx
        while (unwrapped is ContextWrapper) {
            if (unwrapped is Activity) {
                if (unwrapped.isDestroyed || unwrapped.isFinishing) return
                break
            }
            unwrapped = unwrapped.baseContext
        }
        try {
            Glide.with(view).load(url).into(view)
        } catch (_: Throwable) {
            // Ignore transient lifecycle errors if view detached before Glide request started.
        }
    }
}
