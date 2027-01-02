package org.nativescript.experiment.imagecache

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.Drawable
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.widget.ImageView
import androidx.appcompat.content.res.AppCompatResources
import com.bumptech.glide.Glide
import com.bumptech.glide.RequestBuilder
import com.bumptech.glide.load.DataSource
import com.bumptech.glide.load.engine.DiskCacheStrategy
import com.bumptech.glide.load.engine.GlideException
import com.bumptech.glide.load.resource.drawable.DrawableTransitionOptions
import com.bumptech.glide.request.RequestListener
import com.bumptech.glide.request.target.Target
import com.bumptech.glide.signature.ObjectKey
import org.json.JSONArray
import org.json.JSONObject
import org.nativescript.experiment.NsAndroidRuntime
import org.nativescript.experiment.NsImageLoader
import java.io.File
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.roundToInt

/**
 * Callback delivering a JSON string payload back to V8 on the Android Main Looper.
 */
interface NsImageCacheCallback {
    fun onResult(payload: String)
}

/**
 * Glide 4.16.0 backed [NsImageLoader] SPI provider and JS-callable bridge for
 * `@ns-experiment/image-cache`.
 *
 * Auto-discovered via `META-INF/services/org.nativescript.experiment.NsImageLoader` when
 * an app adds `@ns-experiment/image-cache` to its `package.json`, transparently upgrading
 * every `<Image>` and `ns/CollectionView` `cvImage` to persistent disk + memory caching.
 */
class NsGlideImageLoader : NsImageLoader {
    override val loaderName: String = "glide"

    override fun loadInto(view: ImageView, url: String, hintWidthPx: Int, hintHeightPx: Int) {
        NsImageCacheBridge.loadIntoView(
            view = view,
            src = url,
            hintWidthPx = hintWidthPx,
            hintHeightPx = hintHeightPx,
            placeHolder = null,
            errorHolder = null,
            fallback = null,
            transition = NsImageCacheBridge.defaultTransition,
            onStart = null,
            onSuccess = null,
            onError = null,
        )
    }

    override fun cancel(view: ImageView) {
        NsImageCacheBridge.cancelView(view)
    }
}

/**
 * Singleton Glide disk + memory cache controller exposed to JS/V8 via
 * `org.nativescript.experiment.imagecache.NsImageCacheBridge`.
 */
object NsImageCacheBridge {
    private const val PREFS_NAME = "ns_image_cache_generations"
    private const val GLIDE_DISK_CACHE_DIR = "image_manager_disk_cache"

    private val mainHandler = Handler(Looper.getMainLooper())
    private val cacheExecutor = Executors.newFixedThreadPool(2) { runnable ->
        Thread({
            try {
                Process.setThreadPriority(Process.THREAD_PRIORITY_BACKGROUND)
            } catch (_: Throwable) {
                // Ignore if thread priority cannot be adjusted.
            }
            runnable.run()
        }, "ns-img-cache").apply {
            isDaemon = true
        }
    }

    private val memoryHits = AtomicLong(0L)
    private val diskHits = AtomicLong(0L)
    private val networkLoads = AtomicLong(0L)
    private val failedLoads = AtomicLong(0L)
    private val prefetchCount = AtomicLong(0L)

    private val urlGenerations = ConcurrentHashMap<String, Long>()
    private val resIdCache = ConcurrentHashMap<String, Int>()

    @Volatile
    private var generationsLoaded = false

    @Volatile
    internal var defaultTransition: String = "none"

    @Volatile
    private var defaultFadeDurationMs: Int = 150

    @Volatile
    private var cachedAppContext: Context? = null

    private fun resolveAppContext(fallback: Context? = null): Context? {
        cachedAppContext?.let { return it }
        val resolved = fallback?.applicationContext
            ?: NsAndroidRuntime.getInstanceOrNull()?.getHostContext()?.applicationContext
        if (resolved != null) {
            cachedAppContext = resolved
        }
        return resolved
    }

    private fun ensureGenerationsLoaded(ctx: Context) {
        if (generationsLoaded) return
        synchronized(this) {
            if (generationsLoaded) return
            try {
                val prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                for ((k, v) in prefs.all) {
                    val gen = (v as? Number)?.toLong() ?: continue
                    if (gen > 0L) {
                        urlGenerations[k] = gen
                    }
                }
            } catch (_: Throwable) {
                // Ignore shared preferences errors.
            }
            generationsLoaded = true
        }
    }

    private fun generationFor(ctx: Context, url: String): Long {
        ensureGenerationsLoaded(ctx)
        return urlGenerations[url] ?: 0L
    }

    private fun resolveDrawableSpec(ctx: Context, spec: String?): Drawable? {
        val trimmed = spec?.trim() ?: return null
        if (trimmed.isEmpty()) return null
        if (trimmed.startsWith("#")) {
            return try {
                ColorDrawable(Color.parseColor(trimmed))
            } catch (_: Throwable) {
                null
            }
        }
        if (trimmed.startsWith("res://")) {
            val resName = trimmed.removePrefix("res://")
            val key = "${ctx.packageName}:$resName"
            val resId = resIdCache.getOrPut(key) {
                val r = ctx.resources
                val d = r.getIdentifier(resName, "drawable", ctx.packageName)
                if (d != 0) d else r.getIdentifier(resName, "mipmap", ctx.packageName)
            }
            if (resId != 0) {
                return try {
                    AppCompatResources.getDrawable(ctx, resId)
                } catch (_: Throwable) {
                    null
                }
            }
        }
        return null
    }

    private fun computeOverride(view: ImageView, hintWidthPx: Int, hintHeightPx: Int): Pair<Int, Int>? {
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
        if (w > 0 && h > 0) {
            return Pair(w.coerceAtMost(2048), h.coerceAtMost(2048))
        }
        if (w > 0) {
            val capped = w.coerceAtMost(2048)
            return Pair(capped, capped)
        }
        if (h > 0) {
            val capped = h.coerceAtMost(2048)
            return Pair(capped, capped)
        }
        return null
    }

    internal fun cancelView(view: ImageView) {
        val appCtx = resolveAppContext(view.context) ?: return
        try {
            Glide.with(appCtx).clear(view)
        } catch (_: Throwable) {
            // Ignore teardown races.
        }
    }

    private fun isActivityDestroyed(ctx: Context?): Boolean {
        var cur = ctx
        while (cur is ContextWrapper) {
            if (cur is Activity) return cur.isDestroyed || cur.isFinishing
            cur = cur.baseContext
        }
        return (cur as? Activity)?.let { it.isDestroyed || it.isFinishing } ?: false
    }

    internal fun loadIntoView(
        view: ImageView,
        src: String?,
        hintWidthPx: Int,
        hintHeightPx: Int,
        placeHolder: String?,
        errorHolder: String?,
        fallback: String?,
        transition: String,
        onStart: (() -> Unit)?,
        onSuccess: ((String) -> Unit)?,
        onError: ((String) -> Unit)?,
    ) {
        val ctx = view.context ?: return
        if (isActivityDestroyed(ctx)) return
        val appCtx = resolveAppContext(ctx) ?: return
        val rawTrimmed = src?.trim().orEmpty()
        val trimmed = if (rawTrimmed.startsWith("~/")) {
            File(appCtx.filesDir, "app/" + rawTrimmed.substring(2)).absolutePath
        } else {
            rawTrimmed
        }

        if (trimmed.isEmpty()) {
            cancelView(view)
            val fb = resolveDrawableSpec(ctx, fallback) ?: resolveDrawableSpec(ctx, placeHolder)
            view.setImageDrawable(fb)
            return
        }

        // Local Android drawable resource (`res://icon_name`)
        if (trimmed.startsWith("res://")) {
            cancelView(view)
            val drawable = resolveDrawableSpec(ctx, trimmed)
                ?: resolveDrawableSpec(ctx, errorHolder)
                ?: resolveDrawableSpec(ctx, fallback)
            view.setImageDrawable(drawable)
            if (drawable != null) {
                onSuccess?.invoke("local")
            } else {
                onError?.invoke("Resource not found: $trimmed")
            }
            return
        }

        onStart?.invoke()

        var request: RequestBuilder<Drawable> = try {
            Glide.with(appCtx)
                .load(trimmed)
                .diskCacheStrategy(DiskCacheStrategy.ALL)
        } catch (t: Throwable) {
            failedLoads.incrementAndGet()
            onError?.invoke(t.message ?: t.toString())
            return
        }

        val gen = generationFor(appCtx, trimmed)
        if (gen > 0L) {
            request = request.signature(ObjectKey("$trimmed#g$gen"))
        }

        val overrideDims = computeOverride(view, hintWidthPx, hintHeightPx)
        if (overrideDims != null) {
            request = request.override(overrideDims.first, overrideDims.second)
        }

        resolveDrawableSpec(ctx, placeHolder)?.let { request = request.placeholder(it) }
        resolveDrawableSpec(ctx, errorHolder)?.let { request = request.error(it) }
        resolveDrawableSpec(ctx, fallback)?.let { request = request.fallback(it) }

        if (transition.equals("fade", ignoreCase = true)) {
            request = request.transition(DrawableTransitionOptions.withCrossFade(defaultFadeDurationMs))
        } else {
            request = request.dontAnimate()
        }

        request = request.listener(object : RequestListener<Drawable> {
            override fun onLoadFailed(
                e: GlideException?,
                model: Any?,
                target: Target<Drawable>,
                isFirstResource: Boolean,
            ): Boolean {
                failedLoads.incrementAndGet()
                onError?.invoke(e?.message ?: "Image load failed")
                return false
            }

            override fun onResourceReady(
                resource: Drawable,
                model: Any,
                target: Target<Drawable>?,
                dataSource: DataSource,
                isFirstResource: Boolean,
            ): Boolean {
                val sourceLabel = when (dataSource) {
                    DataSource.MEMORY_CACHE -> {
                        memoryHits.incrementAndGet()
                        "memory"
                    }
                    DataSource.DATA_DISK_CACHE, DataSource.RESOURCE_DISK_CACHE -> {
                        diskHits.incrementAndGet()
                        "disk"
                    }
                    DataSource.REMOTE -> {
                        networkLoads.incrementAndGet()
                        "network"
                    }
                    DataSource.LOCAL -> "local"
                }
                onSuccess?.invoke(sourceLabel)
                return false
            }
        })

        try {
            request.into(view)
        } catch (t: Throwable) {
            failedLoads.incrementAndGet()
            onError?.invoke(t.message ?: t.toString())
        }
    }

    @JvmStatic
    fun configure(configJson: String) {
        try {
            val obj = JSONObject(configJson)
            if (obj.has("transition")) {
                val t = obj.optString("transition", "none").trim().lowercase(Locale.US)
                defaultTransition = if (t == "fade") "fade" else "none"
            }
            if (obj.has("fadeDurationMs")) {
                val ms = obj.optInt("fadeDurationMs", 150)
                if (ms in 0..2000) {
                    defaultFadeDurationMs = ms
                }
            }
        } catch (_: Throwable) {
            // Ignore malformed configuration JSON.
        }
    }

    @JvmStatic
    fun prefetch(urlsJson: String, widthDp: Int, heightDp: Int) {
        val appCtx = resolveAppContext() ?: return
        val urls = ArrayList<String>()
        try {
            val arr = JSONArray(urlsJson)
            for (i in 0 until arr.length()) {
                val u = arr.optString(i, "").trim()
                if (u.startsWith("http://") || u.startsWith("https://")) {
                    urls.add(u)
                }
            }
        } catch (_: Throwable) {
            return
        }
        if (urls.isEmpty()) return

        val density = appCtx.resources.displayMetrics.density
        val wPx = if (widthDp > 0) (widthDp * density).roundToInt().coerceAtMost(2048) else 0
        val hPx = if (heightDp > 0) (heightDp * density).roundToInt().coerceAtMost(2048) else 0

        mainHandler.post {
            val manager = try {
                Glide.with(appCtx)
            } catch (_: Throwable) {
                return@post
            }
            for (url in urls) {
                try {
                    var req = manager.load(url).diskCacheStrategy(DiskCacheStrategy.ALL)
                    val gen = generationFor(appCtx, url)
                    if (gen > 0L) {
                        req = req.signature(ObjectKey("$url#g$gen"))
                    }
                    if (wPx > 0 && hPx > 0) {
                        req.preload(wPx, hPx)
                    } else {
                        req.preload()
                    }
                    prefetchCount.incrementAndGet()
                } catch (_: Throwable) {
                    // Best-effort prefetch.
                }
            }
        }
    }

    @JvmStatic
    fun hasItem(url: String, callback: NsImageCacheCallback) {
        val trimmed = url.trim()
        val appCtx = resolveAppContext()
        if (trimmed.isEmpty() || appCtx == null) {
            mainHandler.post { callback.onResult("{\"exists\":false}") }
            return
        }
        cacheExecutor.execute {
            val exists = try {
                var req = Glide.with(appCtx)
                    .downloadOnly()
                    .load(trimmed)
                    .onlyRetrieveFromCache(true)
                val gen = generationFor(appCtx, trimmed)
                if (gen > 0L) {
                    req = req.signature(ObjectKey("$trimmed#g$gen"))
                }
                val file = req.submit().get()
                file != null && file.exists() && file.length() > 0L
            } catch (_: Throwable) {
                false
            }
            val payload = JSONObject().put("exists", exists).toString()
            mainHandler.post { callback.onResult(payload) }
        }
    }

    @JvmStatic
    fun getItem(url: String, callback: NsImageCacheCallback) {
        val trimmed = url.trim()
        val appCtx = resolveAppContext()
        if (trimmed.isEmpty() || appCtx == null) {
            mainHandler.post { callback.onResult("{\"path\":null}") }
            return
        }
        cacheExecutor.execute {
            var path: String? = null
            var error: String? = null
            try {
                var req = Glide.with(appCtx)
                    .downloadOnly()
                    .load(trimmed)
                val gen = generationFor(appCtx, trimmed)
                if (gen > 0L) {
                    req = req.signature(ObjectKey("$trimmed#g$gen"))
                }
                val file = req.submit().get()
                if (file != null && file.exists()) {
                    path = file.absolutePath
                }
            } catch (t: Throwable) {
                error = t.message ?: t.toString()
            }
            val obj = JSONObject()
            if (path != null) obj.put("path", path) else obj.put("path", JSONObject.NULL)
            if (error != null) obj.put("error", error)
            val payload = obj.toString()
            mainHandler.post { callback.onResult(payload) }
        }
    }

    @JvmStatic
    fun deleteItem(url: String, callback: NsImageCacheCallback) {
        val trimmed = url.trim()
        val appCtx = resolveAppContext()
        if (trimmed.isEmpty() || appCtx == null) {
            mainHandler.post { callback.onResult("{\"ok\":true}") }
            return
        }
        ensureGenerationsLoaded(appCtx)
        val nextGen = (urlGenerations[trimmed] ?: 0L) + 1L
        urlGenerations[trimmed] = nextGen
        try {
            appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putLong(trimmed, nextGen)
                .apply()
        } catch (_: Throwable) {
            // Ignore persistence failure.
        }
        mainHandler.post {
            try {
                Glide.get(appCtx).clearMemory()
            } catch (_: Throwable) {
                // Ignore.
            }
            callback.onResult("{\"ok\":true}")
        }
    }

    @JvmStatic
    fun clearMemory() {
        val appCtx = resolveAppContext() ?: return
        if (Looper.myLooper() == Looper.getMainLooper()) {
            try {
                Glide.get(appCtx).clearMemory()
            } catch (_: Throwable) {
                // Ignore.
            }
        } else {
            mainHandler.post {
                try {
                    Glide.get(appCtx).clearMemory()
                } catch (_: Throwable) {
                    // Ignore.
                }
            }
        }
    }

    @JvmStatic
    fun clear(callback: NsImageCacheCallback) {
        val appCtx = resolveAppContext()
        if (appCtx == null) {
            mainHandler.post { callback.onResult("{\"ok\":true}") }
            return
        }
        urlGenerations.clear()
        try {
            appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().clear().apply()
        } catch (_: Throwable) {
            // Ignore.
        }
        memoryHits.set(0L)
        diskHits.set(0L)
        networkLoads.set(0L)
        failedLoads.set(0L)
        prefetchCount.set(0L)

        mainHandler.post {
            try {
                Glide.get(appCtx).clearMemory()
            } catch (_: Throwable) {
                // Ignore.
            }
            cacheExecutor.execute {
                try {
                    Glide.get(appCtx).clearDiskCache()
                } catch (_: Throwable) {
                    // Ignore.
                }
                mainHandler.post { callback.onResult("{\"ok\":true}") }
            }
        }
    }

    @JvmStatic
    fun getStats(callback: NsImageCacheCallback) {
        val appCtx = resolveAppContext()
        cacheExecutor.execute {
            var diskBytes = 0L
            var diskFiles = 0
            if (appCtx != null) {
                val cacheDir = File(appCtx.cacheDir, GLIDE_DISK_CACHE_DIR)
                if (cacheDir.exists() && cacheDir.isDirectory) {
                    val files = cacheDir.listFiles()
                    if (files != null) {
                        for (f in files) {
                            if (f.isFile && f.name != "journal") {
                                diskBytes += f.length()
                                diskFiles++
                            }
                        }
                    }
                }
            }
            val obj = JSONObject()
                .put("engine", "glide")
                .put("diskBytes", diskBytes)
                .put("diskFiles", diskFiles)
                .put("memoryHits", memoryHits.get())
                .put("diskHits", diskHits.get())
                .put("networkLoads", networkLoads.get())
                .put("failedLoads", failedLoads.get())
                .put("prefetchCount", prefetchCount.get())
            val payload = obj.toString()
            mainHandler.post { callback.onResult(payload) }
        }
    }
}
