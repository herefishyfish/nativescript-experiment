package org.nativescript.experiment.webfetch

import android.os.Handler
import android.os.Looper
import okhttp3.Call
import okhttp3.Callback
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import okio.ByteString.Companion.toByteString
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.nio.charset.StandardCharsets
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Callback delivering async OkHttp fetch responses back onto the Android Main Looper
 * so NativeScript V8 JS callbacks always execute safely on the UI/V8 thread.
 */
interface NsOkHttpFetchCallback {
    fun onResponse(
        requestId: Int,
        status: Int,
        statusText: String,
        finalUrl: String,
        redirected: Boolean,
        headersJson: String,
        body: ByteArray?,
    )

    fun onError(
        requestId: Int,
        errorMessage: String,
        isCancelled: Boolean,
    )
}

/**
 * Callback delivering async OkHttp WebSocket lifecycle and frame events back onto
 * the Android Main Looper for NativeScript V8 JS consumers.
 */
interface NsOkHttpWebSocketCallback {
    fun onOpen(wsId: Int, protocol: String, extensions: String)
    fun onTextMessage(wsId: Int, text: String)
    fun onBinaryMessage(wsId: Int, bytes: ByteArray)
    fun onClosing(wsId: Int, code: Int, reason: String)
    fun onClosed(wsId: Int, code: Int, reason: String)
    fun onFailure(wsId: Int, errorMessage: String, statusCode: Int)
}

/**
 * NativeScript Android Fetch & WebSocket bridge backed by OkHttp 4.12.0.
 *
 * Uses a shared singleton [OkHttpClient] (HTTP/2 multiplexing, connection pooling,
 * Conscrypt TLS + Android system CA TrustStore, system proxy, transparent gzip,
 * redirects, cancellation via [Call.cancel], and native RFC 6455 WebSockets).
 */
object NsOkHttpFetchBridge {
    private const val DEFAULT_TIMEOUT_MS = 30_000L

    private val NULL_BODY_STATUSES = setOf(101, 204, 205, 304)
    private val REDIRECT_STATUSES = setOf(301, 302, 303, 307, 308)
    private val METHODS_FORBIDDING_BODY = setOf("GET", "HEAD")
    private val METHODS_REQUIRING_BODY = setOf("POST", "PUT", "PATCH", "PROPPATCH", "REPORT")

    private val mainHandler: Handler? by lazy {
        val looper = Looper.getMainLooper()
        if (looper != null) Handler(looper) else null
    }

    private val sharedClient: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .followRedirects(true)
            .followSslRedirects(true)
            .connectTimeout(DEFAULT_TIMEOUT_MS, TimeUnit.MILLISECONDS)
            .readTimeout(DEFAULT_TIMEOUT_MS, TimeUnit.MILLISECONDS)
            .writeTimeout(DEFAULT_TIMEOUT_MS, TimeUnit.MILLISECONDS)
            .build()
    }

    private val noRedirectClient: OkHttpClient by lazy {
        sharedClient.newBuilder()
            .followRedirects(false)
            .followSslRedirects(false)
            .build()
    }

    private val inFlightCalls = ConcurrentHashMap<Int, Call>()
    private val activeWebSockets = ConcurrentHashMap<Int, WebSocket>()

    private fun dispatchToMain(block: () -> Unit) {
        val handler = mainHandler
        if (handler != null) {
            handler.post(block)
        } else {
            block()
        }
    }

    private fun resolveClient(redirectMode: String, timeoutMs: Int): OkHttpClient {
        val follow = redirectMode == "follow"
        val base = if (follow) sharedClient else noRedirectClient
        if (timeoutMs <= 0) {
            return base
        }
        val timeout = timeoutMs.toLong()
        return base.newBuilder()
            .connectTimeout(timeout, TimeUnit.MILLISECONDS)
            .readTimeout(timeout, TimeUnit.MILLISECONDS)
            .writeTimeout(timeout, TimeUnit.MILLISECONDS)
            .build()
    }

    private fun normalizeRedirectMode(redirect: String?): String {
        return when (redirect?.lowercase()) {
            "manual" -> "manual"
            "error" -> "error"
            else -> "follow"
        }
    }

    private fun applyHeadersJson(builder: Request.Builder, headersJson: String?): String? {
        if (headersJson.isNullOrBlank()) return null
        val trimmed = headersJson.trim()
        var contentType: String? = null
        if (trimmed.startsWith("[")) {
            val arr = JSONArray(trimmed)
            for (i in 0 until arr.length()) {
                val pair = arr.optJSONArray(i) ?: continue
                if (pair.length() < 2) continue
                val name = pair.optString(0, "")
                val value = pair.optString(1, "")
                if (name.isEmpty()) continue
                builder.addHeader(name, value)
                if (name.equals("content-type", ignoreCase = true)) {
                    contentType = value
                }
            }
        } else if (trimmed.startsWith("{")) {
            val obj = JSONObject(trimmed)
            val keys = obj.keys()
            while (keys.hasNext()) {
                val name = keys.next()
                if (name.isEmpty()) continue
                val rawVal = obj.opt(name)
                if (rawVal is JSONArray) {
                    for (j in 0 until rawVal.length()) {
                        val value = rawVal.optString(j, "")
                        builder.addHeader(name, value)
                        if (name.equals("content-type", ignoreCase = true)) {
                            contentType = value
                        }
                    }
                } else if (rawVal != null && rawVal != JSONObject.NULL) {
                    val value = rawVal.toString()
                    builder.addHeader(name, value)
                    if (name.equals("content-type", ignoreCase = true)) {
                        contentType = value
                    }
                }
            }
        }
        return contentType
    }

    private fun buildRequestBody(
        upperMethod: String,
        bodyBytes: ByteArray?,
        contentType: String?,
    ): RequestBody? {
        if (upperMethod in METHODS_FORBIDDING_BODY) {
            return null
        }
        val mediaType = contentType?.toMediaTypeOrNull()
        if (bodyBytes != null) {
            return bodyBytes.toRequestBody(mediaType, 0, bodyBytes.size)
        }
        if (upperMethod in METHODS_REQUIRING_BODY) {
            return ByteArray(0).toRequestBody(mediaType, 0, 0)
        }
        return null
    }

    private fun serializeResponseHeaders(response: Response): String {
        val result = JSONArray()
        val headers = response.headers
        for (i in 0 until headers.size) {
            val pair = JSONArray()
            pair.put(headers.name(i))
            pair.put(headers.value(i))
            result.put(pair)
        }
        return result.toString()
    }

    /**
     * Executes an async HTTP request via the shared [OkHttpClient] with default timeouts.
     */
    @JvmStatic
    fun fetch(
        requestId: Int,
        url: String,
        method: String,
        headersJson: String?,
        body: ByteArray?,
        redirect: String?,
        callback: NsOkHttpFetchCallback,
    ) {
        fetch(requestId, url, method, headersJson, body, redirect, 0, callback)
    }

    /**
     * Executes an async HTTP request with a UTF-8 string body convenience overload.
     */
    @JvmStatic
    fun fetchWithTextBody(
        requestId: Int,
        url: String,
        method: String,
        headersJson: String?,
        bodyText: String?,
        redirect: String?,
        callback: NsOkHttpFetchCallback,
    ) {
        val bodyBytes = bodyText?.toByteArray(StandardCharsets.UTF_8)
        fetch(requestId, url, method, headersJson, bodyBytes, redirect, 0, callback)
    }

    /**
     * Executes an async HTTP request via OkHttp supporting HTTP/2, system TrustStore TLS,
     * redirect modes (`follow` / `manual` / `error`), cancellation via [cancelRequest],
     * and raw [ByteArray] response delivery with zero base64 overhead.
     */
    @JvmStatic
    fun fetch(
        requestId: Int,
        url: String,
        method: String,
        headersJson: String?,
        body: ByteArray?,
        redirect: String?,
        timeoutMs: Int,
        callback: NsOkHttpFetchCallback,
    ) {
        val redirectMode = normalizeRedirectMode(redirect)
        val normalizedMethod = if (method.isBlank()) "GET" else method.trim()
        val upperMethod = normalizedMethod.uppercase()
        val bodySnapshot = body?.copyOf()

        val call: Call = try {
            val builder = Request.Builder().url(url)
            val contentType = applyHeadersJson(builder, headersJson)
            val requestBody = buildRequestBody(upperMethod, bodySnapshot, contentType)
            builder.method(upperMethod, requestBody)
            val client = resolveClient(redirectMode, timeoutMs)
            client.newCall(builder.build())
        } catch (t: Throwable) {
            val msg = t.message ?: t.toString()
            dispatchToMain { callback.onError(requestId, msg, false) }
            return
        }

        inFlightCalls[requestId] = call
        call.enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) {
                inFlightCalls.remove(requestId, call)
                val cancelled = call.isCanceled()
                val msg = e.message ?: e.toString()
                dispatchToMain { callback.onError(requestId, msg, cancelled) }
            }

            override fun onResponse(call: Call, response: Response) {
                inFlightCalls.remove(requestId, call)
                try {
                    response.use { res ->
                        val status = res.code
                        if (redirectMode == "error" && status in REDIRECT_STATUSES) {
                            dispatchToMain {
                                callback.onError(
                                    requestId,
                                    "Redirect mode is 'error' (HTTP $status)",
                                    false,
                                )
                            }
                            return
                        }

                        val statusText = res.message
                        val finalUrl = res.request.url.toString()
                        val redirected = res.priorResponse != null
                        val resHeadersJson = serializeResponseHeaders(res)
                        val responseBytes: ByteArray? =
                            if (upperMethod == "HEAD" || status in NULL_BODY_STATUSES) {
                                null
                            } else {
                                val raw = res.body?.bytes()
                                if (raw != null && raw.isNotEmpty()) raw else null
                            }

                        dispatchToMain {
                            callback.onResponse(
                                requestId,
                                status,
                                statusText,
                                finalUrl,
                                redirected,
                                resHeadersJson,
                                responseBytes,
                            )
                        }
                    }
                } catch (t: Throwable) {
                    val cancelled = call.isCanceled()
                    val msg = t.message ?: t.toString()
                    dispatchToMain { callback.onError(requestId, msg, cancelled) }
                }
            }
        })
    }

    /**
     * Cancels an in-flight HTTP request by [requestId] via [Call.cancel].
     */
    @JvmStatic
    fun cancelRequest(requestId: Int): Boolean {
        val call = inFlightCalls.remove(requestId) ?: return false
        call.cancel()
        return true
    }

    /**
     * Opens a native RFC 6455 WebSocket connection via [OkHttpClient.newWebSocket].
     */
    @JvmStatic
    fun wsConnect(
        id: Int,
        url: String,
        protocols: Array<String>?,
        headersJson: String?,
        callback: NsOkHttpWebSocketCallback,
    ) {
        val request: Request = try {
            val builder = Request.Builder().url(url)
            applyHeadersJson(builder, headersJson)
            if (protocols != null && protocols.isNotEmpty()) {
                val validProtocols = protocols.filter { it.isNotBlank() }
                if (validProtocols.isNotEmpty()) {
                    builder.header("Sec-WebSocket-Protocol", validProtocols.joinToString(", "))
                }
            }
            builder.build()
        } catch (t: Throwable) {
            val msg = t.message ?: t.toString()
            dispatchToMain { callback.onFailure(id, msg, 0) }
            return
        }

        val terminated = AtomicBoolean(false)
        val listener = object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                val negotiatedProtocol = response.header("Sec-WebSocket-Protocol") ?: ""
                val negotiatedExtensions = response.header("Sec-WebSocket-Extensions") ?: ""
                dispatchToMain {
                    callback.onOpen(id, negotiatedProtocol, negotiatedExtensions)
                }
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                dispatchToMain {
                    callback.onTextMessage(id, text)
                }
            }

            override fun onMessage(webSocket: WebSocket, bytes: ByteString) {
                val raw = bytes.toByteArray()
                dispatchToMain {
                    callback.onBinaryMessage(id, raw)
                }
            }

            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                val ackCode = if (code == 1000 || code in 3000..4999) code else 1000
                runCatching { webSocket.close(ackCode, reason) }
                dispatchToMain {
                    callback.onClosing(id, code, reason)
                }
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                terminated.set(true)
                activeWebSockets.remove(id, webSocket)
                dispatchToMain {
                    callback.onClosed(id, code, reason)
                }
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                terminated.set(true)
                activeWebSockets.remove(id, webSocket)
                val msg = t.message ?: t.toString()
                val statusCode = response?.code ?: 0
                dispatchToMain {
                    callback.onFailure(id, msg, statusCode)
                }
            }
        }

        try {
            val webSocket = sharedClient.newWebSocket(request, listener)
            activeWebSockets[id] = webSocket
            if (terminated.get()) {
                activeWebSockets.remove(id, webSocket)
            }
        } catch (t: Throwable) {
            val msg = t.message ?: t.toString()
            dispatchToMain { callback.onFailure(id, msg, 0) }
        }
    }

    /**
     * Sends a UTF-8 text frame on an active WebSocket.
     */
    @JvmStatic
    fun wsSendText(id: Int, text: String): Boolean {
        val ws = activeWebSockets[id] ?: return false
        return ws.send(text)
    }

    /**
     * Sends a raw binary frame on an active WebSocket (zero base64 overhead).
     */
    @JvmStatic
    fun wsSendBinary(id: Int, bytes: ByteArray): Boolean {
        val ws = activeWebSockets[id] ?: return false
        return ws.send(bytes.toByteString(0, bytes.size))
    }

    /**
     * Initiates a clean WebSocket close handshake with [code] and optional [reason].
     */
    @JvmStatic
    fun wsClose(id: Int, code: Int, reason: String?): Boolean {
        val ws = activeWebSockets[id] ?: return false
        val validCode = if (code == 1000 || code in 3000..4999) code else 1000
        return ws.close(validCode, reason)
    }
}
