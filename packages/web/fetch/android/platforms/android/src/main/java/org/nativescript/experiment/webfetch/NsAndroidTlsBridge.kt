package org.nativescript.experiment.webfetch

import java.io.IOException
import java.net.InetSocketAddress
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicLong
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLHandshakeException
import javax.net.ssl.SSLSocket
import javax.net.ssl.SSLSocketFactory

/**
 * Minimal Android TLS TrustStore bridge for `ns_web_fetch_ndk`.
 *
 * Public Android NDK omits `libssl` and system CA TrustStore access; this class
 * ONLY performs TLS socket creation, SNI/hostname verification, and raw
 * encrypted byte stream read/write. All HTTP/1.1 framing, header parsing,
 * chunked decoding, redirect handling, and RFC 6455 WebSocket framing execute
 * 100% inside NDK C++ (`ns_web_fetch_ndk.cpp`).
 */
object NsAndroidTlsBridge {
    private val nextHandle = AtomicLong(1L)
    private val sockets = ConcurrentHashMap<Long, SSLSocket>()

    @JvmStatic
    fun connect(host: String, port: Int, timeoutMs: Int): Long {
        val factory = SSLSocketFactory.getDefault() as SSLSocketFactory
        val sslSocket = factory.createSocket() as SSLSocket
        try {
            val effectiveTimeout = if (timeoutMs > 0) timeoutMs else 30_000
            sslSocket.soTimeout = effectiveTimeout
            sslSocket.connect(InetSocketAddress(host, port), effectiveTimeout)
            sslSocket.startHandshake()

            val verifier = HttpsURLConnection.getDefaultHostnameVerifier()
            if (!verifier.verify(host, sslSocket.session)) {
                throw SSLHandshakeException("TLS hostname verification failed for $host")
            }

            val handle = nextHandle.getAndIncrement()
            sockets[handle] = sslSocket
            return handle
        } catch (err: Throwable) {
            runCatching { sslSocket.close() }
            throw err
        }
    }

    @JvmStatic
    fun write(handle: Long, buffer: ByteArray, length: Int): Int {
        val socket = sockets[handle] ?: throw IOException("Unknown TLS socket handle: $handle")
        if (length <= 0) return 0
        socket.outputStream.write(buffer, 0, length)
        socket.outputStream.flush()
        return length
    }

    @JvmStatic
    fun read(handle: Long, buffer: ByteArray, capacity: Int): Int {
        val socket = sockets[handle] ?: throw IOException("Unknown TLS socket handle: $handle")
        if (capacity <= 0) return 0
        val count = socket.inputStream.read(buffer, 0, capacity)
        return if (count < 0) 0 else count
    }

    @JvmStatic
    fun close(handle: Long) {
        val socket = sockets.remove(handle) ?: return
        runCatching { socket.close() }
    }
}
