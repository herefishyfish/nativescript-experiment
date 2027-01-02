package org.nativescript.experiment.core

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray

/**
 * Android SDK ApplicationSettings bridge backed by [SharedPreferences] (`prefs.db`).
 *
 * Numbers are stored using [java.lang.Double.doubleToRawLongBits] so 64-bit IEEE-754
 * precision (including `NaN`, `-0.0`, and `Infinity`) is preserved losslessly, with
 * transparent migration for legacy `Float` entries.
 */
object NsAndroidSettingsBridge {
    private const val PREFS_NAME = "prefs.db"

    @Volatile
    private var cachedPrefs: SharedPreferences? = null

    @JvmStatic
    fun init(context: Context?): Boolean {
        val appCtx = context?.applicationContext ?: context ?: return false
        cachedPrefs = appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return cachedPrefs != null
    }

    @JvmStatic
    fun isInitialized(): Boolean = cachedPrefs != null

    @JvmStatic
    fun hasKey(key: String): Boolean {
        val prefs = cachedPrefs ?: return false
        return prefs.contains(key)
    }

    /**
     * Returns `-1` when the key is absent (or uninitialized), `0` for `false`, and `1` for `true`.
     */
    @JvmStatic
    fun getBoolean(key: String): Int {
        val prefs = cachedPrefs ?: return -1
        if (!prefs.contains(key)) {
            return -1
        }
        return try {
            if (prefs.getBoolean(key, false)) 1 else 0
        } catch (_: ClassCastException) {
            -1
        }
    }

    @JvmStatic
    fun getBoolean(key: String, defaultValue: Boolean): Boolean {
        val prefs = cachedPrefs ?: return defaultValue
        if (!prefs.contains(key)) {
            return defaultValue
        }
        return try {
            prefs.getBoolean(key, defaultValue)
        } catch (_: ClassCastException) {
            defaultValue
        }
    }

    @JvmStatic
    fun setBoolean(key: String, value: Boolean) {
        val prefs = cachedPrefs ?: return
        prefs.edit().putBoolean(key, value).apply()
    }

    @JvmStatic
    fun getString(key: String, defaultValue: String?): String? {
        val prefs = cachedPrefs ?: return defaultValue
        if (!prefs.contains(key)) {
            return defaultValue
        }
        return try {
            prefs.getString(key, defaultValue)
        } catch (_: ClassCastException) {
            defaultValue
        }
    }

    @JvmStatic
    fun setString(key: String, value: String) {
        val prefs = cachedPrefs ?: return
        prefs.edit().putString(key, value).apply()
    }

    /**
     * Returns `null` when the key is absent (or uninitialized); otherwise returns a boxed
     * [Double] decoded from raw 64-bit IEEE-754 bits.
     */
    @JvmStatic
    fun getNumber(key: String): Double? {
        val prefs = cachedPrefs ?: return null
        if (!prefs.contains(key)) {
            return null
        }
        return try {
            val bits = prefs.getLong(key, 0L)
            java.lang.Double.longBitsToDouble(bits)
        } catch (_: ClassCastException) {
            try {
                val legacyFloat = prefs.getFloat(key, 0f).toDouble()
                prefs.edit()
                    .putLong(key, java.lang.Double.doubleToRawLongBits(legacyFloat))
                    .apply()
                legacyFloat
            } catch (_: ClassCastException) {
                null
            }
        }
    }

    @JvmStatic
    fun setNumber(key: String, value: Double) {
        val prefs = cachedPrefs ?: return
        prefs.edit()
            .putLong(key, java.lang.Double.doubleToRawLongBits(value))
            .apply()
    }

    @JvmStatic
    fun remove(key: String) {
        val prefs = cachedPrefs ?: return
        prefs.edit().remove(key).apply()
    }

    @JvmStatic
    fun clear() {
        val prefs = cachedPrefs ?: return
        prefs.edit().clear().apply()
    }

    @JvmStatic
    fun flush(): Boolean {
        val prefs = cachedPrefs ?: return true
        return prefs.edit().commit()
    }

    @JvmStatic
    fun getAllKeysJson(): String {
        val prefs = cachedPrefs ?: return "[]"
        val jsonArray = JSONArray()
        for (key in prefs.all.keys) {
            jsonArray.put(key)
        }
        return jsonArray.toString()
    }
}
