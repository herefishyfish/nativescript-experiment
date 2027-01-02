package org.nativescript.experiment

import android.app.Activity
import android.content.Context
import android.content.SharedPreferences
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.Rect
import android.graphics.Typeface
import android.graphics.drawable.BitmapDrawable
import android.media.ExifInterface
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Base64
import android.util.Base64OutputStream
import android.util.TypedValue
import android.view.View
import android.view.inputmethod.InputMethodManager
import android.widget.ImageView
import androidx.appcompat.content.res.AppCompatResources
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedOutputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.nio.charset.Charset
import java.nio.charset.StandardCharsets
import java.util.concurrent.ConcurrentHashMap

/**
 * Callback invoked on the Android Main Looper when a timer scheduled via [NsTimerHelper] fires.
 */
interface NsTimerCallback {
    fun onTick(id: Int)
}

/**
 * Single-API Kotlin FileSystem helper eliminating per-byte and per-entry JNI loops.
 * Pure Android SDK / Kotlin stdlib (zero Mason/layout dependencies).
 */
object NsFileSystemHelper {
    private fun resolveCharset(encoding: String?): Charset {
        if (encoding.isNullOrBlank()) return StandardCharsets.UTF_8
        return try {
            Charset.forName(encoding)
        } catch (_: Throwable) {
            StandardCharsets.UTF_8
        }
    }

    @JvmStatic
    fun initKnownDirsJson(ctx: Context): String {
        val filesDir = ctx.filesDir
        val cacheDir = ctx.cacheDir ?: File(filesDir, "cache")
        val extDir = ctx.getExternalFilesDir(null) ?: filesDir
        val appDir = File(filesDir, "app")
        if (!filesDir.exists()) filesDir.mkdirs()
        if (!cacheDir.exists()) cacheDir.mkdirs()
        if (!extDir.exists()) extDir.mkdirs()
        if (!appDir.exists()) appDir.mkdirs()
        val obj = JSONObject()
        obj.put("documents", filesDir.absolutePath)
        obj.put("externalDocuments", extDir.absolutePath)
        obj.put("temp", cacheDir.absolutePath)
        obj.put("currentApp", appDir.absolutePath)
        return obj.toString()
    }

    @JvmStatic
    fun readBytesDirect(path: String): ByteBuffer? {
        val f = File(path)
        if (!f.exists() || !f.isFile) return null
        val lenLong = f.length()
        if (lenLong <= 0L || lenLong > Int.MAX_VALUE.toLong()) return null
        val len = lenLong.toInt()
        val buf = ByteBuffer.allocateDirect(len)
        return try {
            FileInputStream(f).use { fis ->
                val channel = fis.channel
                while (buf.hasRemaining()) {
                    val read = channel.read(buf)
                    if (read <= 0) break
                }
            }
            buf.flip()
            if (buf.remaining() == 0) null else buf
        } catch (_: Throwable) {
            null
        }
    }

    @JvmStatic
    fun writeBytesDirect(path: String, buf: ByteBuffer?, len: Int): Boolean {
        return writeBytesDirect(path, buf, len, false)
    }

    @JvmStatic
    fun writeBytesDirect(path: String, buf: ByteBuffer?, len: Int, append: Boolean): Boolean {
        return try {
            val f = File(path)
            f.parentFile?.let { if (!it.exists()) it.mkdirs() }
            FileOutputStream(f, append).use { fos ->
                if (buf != null && len > 0) {
                    val dup = buf.duplicate()
                    dup.rewind()
                    val count = minOf(len, dup.remaining())
                    if (count > 0) {
                        dup.limit(count)
                        val channel = fos.channel
                        while (dup.hasRemaining()) {
                            channel.write(dup)
                        }
                    }
                }
            }
            true
        } catch (_: Throwable) {
            false
        }
    }

    @JvmStatic
    fun readText(path: String, encoding: String): String? {
        val f = File(path)
        if (!f.exists() || !f.isFile) return null
        return try {
            f.readText(resolveCharset(encoding))
        } catch (_: Throwable) {
            null
        }
    }

    @JvmStatic
    fun writeText(path: String, text: String, encoding: String): Boolean {
        return try {
            val f = File(path)
            f.parentFile?.let { if (!it.exists()) it.mkdirs() }
            f.writeText(text, resolveCharset(encoding))
            true
        } catch (_: Throwable) {
            false
        }
    }

    @JvmStatic
    fun appendText(path: String, text: String, encoding: String): Boolean {
        return try {
            val f = File(path)
            f.parentFile?.let { if (!it.exists()) it.mkdirs() }
            f.appendText(text, resolveCharset(encoding))
            true
        } catch (_: Throwable) {
            false
        }
    }

    @JvmStatic
    fun copyFile(src: String, dst: String): Boolean {
        return try {
            val srcFile = File(src)
            if (!srcFile.exists() || !srcFile.isFile) return false
            val dstFile = File(dst)
            dstFile.parentFile?.let { if (!it.exists()) it.mkdirs() }
            srcFile.copyTo(dstFile, overwrite = true)
            true
        } catch (_: Throwable) {
            false
        }
    }

    @JvmStatic
    fun deleteRecursive(path: String): Boolean {
        return try {
            val f = File(path)
            if (!f.exists()) return true
            f.deleteRecursively()
        } catch (_: Throwable) {
            false
        }
    }

    @JvmStatic
    fun clearFolder(path: String): Boolean {
        return try {
            val dir = File(path)
            if (!dir.exists() || !dir.isDirectory) return true
            val children = dir.listFiles() ?: return true
            var ok = true
            for (child in children) {
                if (!child.deleteRecursively()) {
                    ok = false
                }
            }
            ok
        } catch (_: Throwable) {
            false
        }
    }

    @JvmStatic
    fun listEntriesJson(path: String): String {
        val dir = File(path)
        if (!dir.exists() || !dir.isDirectory) return "[]"
        val children = dir.listFiles() ?: return "[]"
        val arr = JSONArray()
        for (child in children) {
            val obj = JSONObject()
            obj.put("name", child.name)
            obj.put("path", child.absolutePath)
            obj.put("isDirectory", child.isDirectory)
            arr.put(obj)
        }
        return arr.toString()
    }

    /**
     * Returns a 5-element LongArray: `[exists(0/1), isDir(0/1), isFile(0/1), size, lastModified]`.
     */
    @JvmStatic
    fun statPacked(path: String): LongArray {
        val f = File(path)
        val exists = f.exists()
        if (!exists) {
            return longArrayOf(0L, 0L, 0L, 0L, 0L)
        }
        val isDir = f.isDirectory
        val isFile = f.isFile
        val size = if (isFile) f.length() else 0L
        val lastModified = f.lastModified()
        return longArrayOf(
            1L,
            if (isDir) 1L else 0L,
            if (isFile) 1L else 0L,
            size,
            lastModified,
        )
    }

    @JvmStatic
    fun ensureFile(path: String): Boolean {
        return try {
            val f = File(path)
            if (!f.exists()) {
                f.parentFile?.let { if (!it.exists()) it.mkdirs() }
                f.createNewFile()
            }
            true
        } catch (_: Throwable) {
            false
        }
    }

    @JvmStatic
    fun ensureDir(path: String): Boolean {
        return try {
            val f = File(path)
            if (f.exists()) f.isDirectory else f.mkdirs()
        } catch (_: Throwable) {
            false
        }
    }

    @JvmStatic
    fun rename(src: String, dst: String): Boolean {
        return try {
            val srcFile = File(src)
            val dstFile = File(dst)
            dstFile.parentFile?.let { if (!it.exists()) it.mkdirs() }
            srcFile.renameTo(dstFile)
        } catch (_: Throwable) {
            false
        }
    }
}

/**
 * Single-API Kotlin `SharedPreferences` helper replacing 3–5 JNI calls per read/write
 * and `3 + 2*N` JNI calls in `getAllKeys()`. Preserves exact IEEE-754 double bit storage
 * (including `NaN`, `-0.0`, `Infinity`) and legacy `Float` migration.
 */
object NsAppSettingsHelper {
    private const val PREFS_NAME = "prefs.db"

    @Volatile
    private var cachedPrefs: SharedPreferences? = null

    @JvmStatic
    fun init(ctx: Context) {
        val appCtx = ctx.applicationContext ?: ctx
        cachedPrefs = appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    }

    private fun requirePrefs(): SharedPreferences? = cachedPrefs

    @JvmStatic
    fun hasKey(key: String): Boolean {
        val p = requirePrefs() ?: return false
        return p.contains(key)
    }

    /**
     * Returns `-1` when key is absent, `0` for `false`, `1` for `true`.
     */
    @JvmStatic
    fun getBoolean(key: String): Int {
        val p = requirePrefs() ?: return -1
        if (!p.contains(key)) return -1
        return if (p.getBoolean(key, false)) 1 else 0
    }

    @JvmStatic
    fun getBoolean(key: String, defaultValue: Boolean): Boolean {
        val p = requirePrefs() ?: return defaultValue
        return if (p.contains(key)) p.getBoolean(key, defaultValue) else defaultValue
    }

    @JvmStatic
    fun setBoolean(key: String, value: Boolean) {
        val p = requirePrefs() ?: return
        p.edit().putBoolean(key, value).apply()
    }

    @JvmStatic
    fun getString(key: String, defaultValue: String?): String? {
        val p = requirePrefs() ?: return defaultValue
        if (!p.contains(key)) return defaultValue
        return p.getString(key, defaultValue)
    }

    @JvmStatic
    fun setString(key: String, value: String) {
        val p = requirePrefs() ?: return
        p.edit().putString(key, value).apply()
    }

    /**
     * Returns `null` when key is absent; otherwise returns boxed [Double] preserving exact
     * IEEE-754 64-bit representation (so stored `Double.NaN` is distinct from missing keys).
     */
    @JvmStatic
    fun getNumber(key: String): Double? {
        val p = requirePrefs() ?: return null
        if (!p.contains(key)) return null
        return try {
            val bits = p.getLong(key, 0L)
            java.lang.Double.longBitsToDouble(bits)
        } catch (_: ClassCastException) {
            // Legacy migration fallback if previously stored as float
            val oldVal = p.getFloat(key, 0f).toDouble()
            p.edit().putLong(key, java.lang.Double.doubleToRawLongBits(oldVal)).apply()
            oldVal
        }
    }

    @JvmStatic
    fun setNumber(key: String, value: Double) {
        val p = requirePrefs() ?: return
        p.edit().putLong(key, java.lang.Double.doubleToRawLongBits(value)).apply()
    }

    @JvmStatic
    fun remove(key: String) {
        val p = requirePrefs() ?: return
        p.edit().remove(key).apply()
    }

    @JvmStatic
    fun clear() {
        val p = requirePrefs() ?: return
        p.edit().clear().apply()
    }

    @JvmStatic
    fun flush(): Boolean {
        val p = requirePrefs() ?: return true
        return p.edit().commit()
    }

    @JvmStatic
    fun getAllKeysJson(): String {
        val p = requirePrefs() ?: return "[]"
        val arr = JSONArray()
        for (k in p.all.keys) {
            arr.put(k)
        }
        return arr.toString()
    }
}

/**
 * Single-API Kotlin `Handler` timer scheduler.
 * `setInterval` (`repeatMs >= 0`) executes its monotonic non-drifting repeat loop natively
 * in Kotlin with ZERO JS->JNI calls per tick. `setTimeout` passes `repeatMs < 0`.
 */
object NsTimerHelper {
    private val mainHandler = Handler(Looper.getMainLooper())

    private class TimerTask(
        val id: Int,
        val repeatMs: Long,
        val callback: NsTimerCallback,
        var nextDueUptimeMs: Long,
        @Volatile var cancelled: Boolean = false,
    ) {
        lateinit var runnable: Runnable
    }

    private val activeTasks = ConcurrentHashMap<Int, TimerTask>()

    @JvmStatic
    fun schedule(id: Int, delayMs: Int, repeatMs: Int, callback: NsTimerCallback) {
        cancel(id)
        val safeDelay = if (delayMs < 0) 0L else delayMs.toLong()
        val period = if (repeatMs >= 0) repeatMs.toLong() else -1L
        val startDue = SystemClock.uptimeMillis() + safeDelay
        val task = TimerTask(
            id = id,
            repeatMs = period,
            callback = callback,
            nextDueUptimeMs = startDue,
        )
        val runnable = object : Runnable {
            override fun run() {
                if (task.cancelled || activeTasks[id] !== task) {
                    return
                }
                if (task.repeatMs < 0L) {
                    activeTasks.remove(id, task)
                    task.callback.onTick(id)
                    return
                }
                task.callback.onTick(id)
                if (task.cancelled || activeTasks[id] !== task) {
                    return
                }
                val now = SystemClock.uptimeMillis()
                val p = task.repeatMs
                var due = task.nextDueUptimeMs + p
                if (p > 0L && due <= now) {
                    val missed = (now - due) / p
                    due += (missed + 1L) * p
                } else if (p == 0L) {
                    due = now
                }
                task.nextDueUptimeMs = due
                val nextDelay = (due - now).coerceAtLeast(0L)
                mainHandler.postDelayed(this, nextDelay)
            }
        }
        task.runnable = runnable
        activeTasks[id] = task
        mainHandler.postDelayed(runnable, safeDelay)
    }

    @JvmStatic
    fun cancel(id: Int) {
        val removed = activeTasks.remove(id) ?: return
        removed.cancelled = true
        mainHandler.removeCallbacks(removed.runnable)
    }

    @JvmStatic
    fun clearAll() {
        val snapshot = activeTasks.values.toList()
        activeTasks.clear()
        for (task in snapshot) {
            task.cancelled = true
            mainHandler.removeCallbacks(task.runnable)
        }
    }
}

/**
 * Single-API Kotlin Image helper usable by both `@ns-experiment/core` and `@ns-experiment/compat`.
 */
object NsImageHelper {
    private val drawableIdCache = ConcurrentHashMap<String, Int>()

    private fun cleanResourceName(resName: String): String {
        val trimmed = resName.trim()
        return if (trimmed.startsWith("res://")) trimmed.substring(6) else trimmed
    }

    private fun resolveDrawableId(ctx: Context, resName: String): Int {
        val clean = cleanResourceName(resName)
        if (clean.isEmpty()) return 0
        val pkg = ctx.packageName ?: ""
        val key = "$pkg:$clean"
        drawableIdCache[key]?.let { return it }
        val id = ctx.resources.getIdentifier(clean, "drawable", pkg)
        if (id != 0) {
            drawableIdCache[key] = id
        }
        return id
    }

    private fun toCompressFormat(format: String?): Bitmap.CompressFormat {
        return when (format?.lowercase()) {
            "jpeg", "jpg" -> Bitmap.CompressFormat.JPEG
            else -> Bitmap.CompressFormat.PNG
        }
    }

    @JvmStatic
    fun loadResourceInto(view: ImageView, resName: String): Boolean {
        NsHttpHelper.cancelImageLoad(view)
        val ctx = view.context ?: return false
        val id = resolveDrawableId(ctx, resName)
        if (id == 0) return false
        return try {
            val drawable = AppCompatResources.getDrawable(ctx, id) ?: return false
            view.setImageDrawable(drawable)
            true
        } catch (_: Throwable) {
            false
        }
    }

    @JvmStatic
    fun setTint(view: ImageView, argb: Int) {
        view.setColorFilter(argb, PorterDuff.Mode.SRC_IN)
    }

    @JvmStatic
    fun clearTint(view: ImageView) {
        view.clearColorFilter()
    }

    @JvmStatic
    fun loadResourceBitmap(ctx: Context, resName: String): Bitmap? {
        val id = resolveDrawableId(ctx, resName)
        if (id == 0) return null
        return try {
            val drawable = AppCompatResources.getDrawable(ctx, id) ?: return null
            if (drawable is BitmapDrawable && drawable.bitmap != null) {
                return drawable.bitmap
            }
            val w = if (drawable.intrinsicWidth > 0) drawable.intrinsicWidth else 1
            val h = if (drawable.intrinsicHeight > 0) drawable.intrinsicHeight else 1
            val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(bmp)
            drawable.setBounds(0, 0, w, h)
            drawable.draw(canvas)
            bmp
        } catch (_: Throwable) {
            null
        }
    }

    @JvmStatic
    fun decodeFileWithExif(path: String): Bitmap? {
        val bmp = try {
            BitmapFactory.decodeFile(path)
        } catch (_: Throwable) {
            null
        } ?: return null

        val angle = try {
            val ei = ExifInterface(path)
            when (ei.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
                ExifInterface.ORIENTATION_ROTATE_90 -> 90f
                ExifInterface.ORIENTATION_ROTATE_180 -> 180f
                ExifInterface.ORIENTATION_ROTATE_270 -> 270f
                else -> 0f
            }
        } catch (_: Throwable) {
            0f
        }

        if (angle == 0f) return bmp
        return try {
            val matrix = Matrix()
            matrix.postRotate(angle)
            val rotated = Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, matrix, true)
            if (rotated !== bmp) {
                bmp.recycle()
            }
            rotated
        } catch (_: Throwable) {
            bmp
        }
    }

    @JvmStatic
    fun decodeBytesDirect(buf: ByteBuffer?, len: Int): Bitmap? {
        if (buf == null || len <= 0) return null
        return try {
            val dup = buf.duplicate()
            dup.rewind()
            val count = minOf(len, dup.remaining())
            if (count <= 0) return null
            val bytes = ByteArray(count)
            dup.get(bytes)
            BitmapFactory.decodeByteArray(bytes, 0, count)
        } catch (_: Throwable) {
            null
        }
    }

    @JvmStatic
    fun decodeBase64(source: String): Bitmap? {
        return try {
            val cleaned = if (source.startsWith("data:")) {
                val comma = source.indexOf(',')
                if (comma >= 0) source.substring(comma + 1) else source
            } else {
                source
            }
            val bytes = Base64.decode(cleaned, Base64.DEFAULT)
            if (bytes.isEmpty()) null else BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        } catch (_: Throwable) {
            null
        }
    }

    @JvmStatic
    fun renderFontIcon(text: String, typeface: Typeface?, fontSizePx: Float, colorArgb: Int): Bitmap {
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        if (typeface != null) {
            paint.typeface = typeface
        }
        paint.color = colorArgb
        if (fontSizePx > 0f && fontSizePx.isFinite()) {
            paint.textSize = fontSizePx
        }
        val bounds = Rect()
        paint.getTextBounds(text, 0, text.length, bounds)
        val padding = 1
        val w = (bounds.width() + padding * 2).coerceAtLeast(1)
        val h = (bounds.height() + padding * 2).coerceAtLeast(1)
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        canvas.drawText(text, (-bounds.left + padding).toFloat(), (-bounds.top + padding).toFloat(), paint)
        return bmp
    }

    @JvmStatic
    fun saveBitmap(bmp: Bitmap, path: String, format: String, quality: Int): Boolean {
        return try {
            val f = File(path)
            f.parentFile?.let { if (!it.exists()) it.mkdirs() }
            val cf = toCompressFormat(format)
            val q = quality.coerceIn(0, 100)
            BufferedOutputStream(FileOutputStream(f)).use { out ->
                bmp.compress(cf, q, out)
            }
        } catch (_: Throwable) {
            false
        }
    }

    @JvmStatic
    fun bitmapToBase64(bmp: Bitmap, format: String, quality: Int): String {
        val cf = toCompressFormat(format)
        val q = quality.coerceIn(0, 100)
        val baos = ByteArrayOutputStream()
        val b64 = Base64OutputStream(baos, Base64.NO_WRAP)
        try {
            bmp.compress(cf, q, b64)
        } finally {
            b64.close()
            baos.close()
        }
        return baos.toString("UTF-8")
    }
}

/**
 * Single-API Kotlin Android utilities helper for cached resource lookup, theme attribute resolution,
 * and soft keyboard toggling.
 */
object NsAndroidUtils {
    private val resIdCache = ConcurrentHashMap<String, Int>()

    @JvmStatic
    fun getResourceId(ctx: Context, name: String, defType: String?): Int {
        val pkg = ctx.packageName ?: ""
        val typeKey = defType ?: ""
        val cacheKey = "$pkg|$typeKey|$name"
        resIdCache[cacheKey]?.let { return it }
        val res = ctx.resources ?: return 0
        val id = when {
            name.startsWith(":") -> res.getIdentifier("$pkg$name", null, null)
            name.contains(":") -> res.getIdentifier(name, null, null)
            else -> res.getIdentifier(name, defType ?: "id", pkg)
        }
        if (id != 0) {
            resIdCache[cacheKey] = id
        }
        return id
    }

    @JvmStatic
    fun getPaletteColor(ctx: Context, name: String): Int? {
        val attrId = getResourceId(ctx, ":attr/$name", null)
        if (attrId == 0) return null
        val tv = TypedValue()
        return if (ctx.theme.resolveAttribute(attrId, tv, true)) tv.data else null
    }

    @JvmStatic
    fun setSoftInputVisible(view: View?, visible: Boolean) {
        if (view == null) return
        val imm = view.context?.getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager ?: return
        if (visible) {
            imm.showSoftInput(view, InputMethodManager.SHOW_IMPLICIT)
        } else {
            val token = view.windowToken ?: return
            imm.hideSoftInputFromWindow(token, 0)
        }
    }

    @JvmStatic
    fun dismissSoftInputForActivity(activity: Activity?) {
        val focus = activity?.currentFocus ?: return
        setSoftInputVisible(focus, false)
    }
}
