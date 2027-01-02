// Generated from @nativescript/core by tools/kit: edit core, not this file.
package org.nativescript.kit

import androidx.annotation.UiThread

object PercentLength {
    fun parse(fromValue: Any?): Any? {
        if (fromValue is Double) return fromValue
        if (fromValue == "auto") return "auto"
        if (fromValue is String) {
            val stringValue: String = fromValue.trim()
            val len = stringValue.length
            if (len == 0) {
                throw JSException(JSError("Invalid value: $fromValue"))
            }
            val last = stringValue[len - 1]
            if (last == '%') {
                if (len == 1 || stringValue.indexOf('%') != len - 1) {
                    throw JSException(JSError("Invalid value: $fromValue"))
                }
                val numStr = stringValue.substring(0, len - 1).trim()
                val raw = numStr.toDoubleOrNull() ?: jsParseFloat(numStr)
                val value = raw / 100.0
                if (value.isNaN() || !value.isFinite()) {
                    throw JSException(JSError("Invalid value: $fromValue"))
                }
                return jsObjectOf("unit" to "%", "value" to value)
            }
            if (len >= 3 && stringValue.endsWith("rem")) {
                return Core_ui_styling_length_shared.parseRem(stringValue)
            }
            val pxIdx = stringValue.indexOf("px")
            if (pxIdx != -1) {
                val stripped = stringValue.replace("px", "").trim()
                val value = stripped.toDoubleOrNull() ?: jsParseFloat(stripped)
                if (value.isNaN() || !value.isFinite()) {
                    throw JSException(JSError("Invalid value: $fromValue"))
                }
                return jsObjectOf("unit" to "px", "value" to value)
            }
            val value = stringValue.toDoubleOrNull() ?: jsParseFloat(stringValue)
            if (value.isNaN() || !value.isFinite()) {
                throw JSException(JSError("Invalid value: $fromValue"))
            }
            return value
        }
        return fromValue
    }

    @JvmField val equals: (Any?, Any?) -> Boolean = Core_ui_styling_length_shared::equalsCommon
    @JvmField
    val toDevicePixels: (Any?, Double, Double) -> Double =
        { __r0: Any?, __r1: Double, __r2: Double ->
            Core_ui_styling_length_shared.toDevicePixelsCommon(__r0, __r1, __r2)
        }
    @JvmField
    val convertToString: (Any?) -> String = Core_ui_styling_length_shared::convertToStringCommon
}

object FixedLength {
    fun parse(fromValue: Any?): Any? {
        if (fromValue is Double) return fromValue
        if (fromValue is String) {
            val stringValue: String = fromValue.trim()
            if (stringValue.length >= 3 && stringValue.endsWith("rem")) {
                return Core_ui_styling_length_shared.parseRem(stringValue)
            }
            if (stringValue.indexOf("px") != -1) {
                val stripped = stringValue.replace("px", "").trim()
                val value = stripped.toDoubleOrNull() ?: jsParseFloat(stripped)
                if (value.isNaN() || !value.isFinite()) {
                    throw JSException(JSError("Invalid value: $stripped"))
                }
                return jsObjectOf("unit" to "px", "value" to value)
            }
            val value = stringValue.toDoubleOrNull() ?: jsParseFloat(stringValue)
            if (value.isNaN() || !value.isFinite()) {
                throw JSException(JSError("Invalid value: $stringValue"))
            }
            return value
        }
        return fromValue
    }

    @JvmField val equals: (Any?, Any?) -> Boolean = Core_ui_styling_length_shared::equalsCommon
    @JvmField
    val toDevicePixels: (Any?) -> Double = { __a0: Any? ->
        Core_ui_styling_length_shared.toDevicePixelsCommon(__a0)
    }
    @JvmField
    val convertToString: (Any?) -> String = Core_ui_styling_length_shared::convertToStringCommon
}

object Length {
    fun parse(fromValue: Any?): Any? {
        if (jsLooseEquals(fromValue, "auto")) {
            return "auto"
        }
        return org.nativescript.kit.FixedLength.parse(fromValue)
    }

    @JvmField val equals: (Any?, Any?) -> Boolean = Core_ui_styling_length_shared::equalsCommon
    @JvmField
    val toDevicePixels: (Any?, Double?) -> Double = { __a0: Any?, __a1: Double? ->
        Core_ui_styling_length_shared.toDevicePixelsCommon(__a0, __a1)
    }
    @JvmField
    val convertToString: (Any?) -> String = Core_ui_styling_length_shared::convertToStringCommon

    fun getRootFontSize(): Double {
        return Core_ui_styling_length_shared.rootFontSize
    }

    fun setRootFontSize(size: Double) {
        if (size > 0.0 && jsIsFinite(size)) {
            Core_ui_styling_length_shared.rootFontSize = size
        }
    }
}

@UiThread
object Core_ui_styling_length_shared {
    @JvmField var rootFontSize: Double = 16.0

    fun parseRem(value: String?): Double {
        if (
            !jsEndsWith(
                (((value ?: "undefined") ?: jsCannotRead("endsWith")) ?: jsCannotRead("endsWith")),
                "rem",
            )
        ) {
            return Double.NaN
        }
        val rem: Double =
            jsParseFloat(
                jsSubstring(
                    (((value ?: "undefined") ?: jsCannotRead("substring"))
                        ?: jsCannotRead("substring")),
                    0.0,
                    (value ?: "undefined").length.toDouble() - 3.0,
                )
            )
        if (rem.isNaN() || !jsIsFinite(rem)) {
            throw JSException(
                JSError("Invalid value: ${jsToString((value ?: "undefined"))}")
            )
        }
        return rem * Core_ui_styling_length_shared.rootFontSize
    }

    fun equalsCommon(a: Any?, b: Any?): Boolean {
        if (a is Double && b is Double) return a == b
        if (a === b) return true
        if (
            jsLooseEquals(a, "auto") || Core_ui_core_properties_property_shared.isCssWideKeyword(a)
        ) {
            return jsLooseEquals(b, "auto") ||
                Core_ui_core_properties_property_shared.isCssWideKeyword(b)
        }
        if (
            jsLooseEquals(b, "auto") || Core_ui_core_properties_property_shared.isCssWideKeyword(b)
        ) {
            return false
        }
        if (a is Double) {
            if (b == null || b === JSNull) return false
            if (b is JSObject) {
                return b.getDirect("unit") == "dip" && jsLooseEquals(a, b.getDirect("value"))
            }
            return jsConvertedStringOrNull(jsGet(b, "unit")) == "dip" &&
                jsLooseEquals(a, jsGet(b, "value"))
        }
        if (b is Double) {
            if (a == null || a === JSNull) return false
            if (a is JSObject) {
                return a.getDirect("unit") == "dip" && jsLooseEquals(a.getDirect("value"), b)
            }
            return jsConvertedStringOrNull(jsGet(a, "unit")) == "dip" &&
                jsLooseEquals(jsGet(a, "value"), b)
        }
        if (!jsTruthy(a) || !jsTruthy(b)) {
            return false
        }
        if (a is JSObject && b is JSObject) {
            return jsConvertedNumberOrNull(a.getDirect("value")) ==
                jsConvertedNumberOrNull(b.getDirect("value")) &&
                jsConvertedStringOrNull(a.getDirect("unit")) ==
                    jsConvertedStringOrNull(b.getDirect("unit"))
        }
        return jsConvertedNumberOrNull(jsGet((a), "value")) ==
            jsConvertedNumberOrNull(jsGet((b), "value")) &&
            jsConvertedStringOrNull(jsGet((a), "unit")) ==
                jsConvertedStringOrNull(jsGet((b), "unit"))
    }

    fun convertToStringCommon(length: Any?): String {
        if (
            jsLooseEquals(length, "auto") ||
                Core_ui_core_properties_property_shared.isCssWideKeyword(length)
        ) {
            return "auto"
        }
        if (jsTypeof(length) == "number") {
            return js((jsConvertedNumber(length) ?: jsCannotRead("toString")))
        }
        var `val`: Double? = jsConvertedNumberOrNull(jsGet((length), "value"))
        if (jsConvertedStringOrNull(jsGet((length), "unit")) == "%") {
            `val` = (`val` ?: Double.NaN) * (100.0)
        }
        return jsToString(`val`) +
            jsToString(jsConvertedStringOrNull(jsGet((length), "unit")))
    }

    fun toDevicePixelsCommon(
        length: Any?,
        auto: Double? = null,
        parentAvailableWidth: Double? = null,
    ): Double {
        if (length is Double) {
            return org.nativescript.kit.layout.round(
                org.nativescript.kit.layout.toDevicePixels(length)
            )
        }
        val autoVal: Double = if (auto == null || auto.isNaN()) Double.NaN else auto
        if (
            length == null ||
                length === JSNull ||
                length == "auto" ||
                Core_ui_core_properties_property_shared.isCssWideKeyword(length)
        ) {
            return autoVal
        }
        if (length is Number) {
            return org.nativescript.kit.layout.round(
                org.nativescript.kit.layout.toDevicePixels(length.toDouble())
            )
        }
        val unit: Any? = if (length is JSObject) length.getDirect("unit") else jsGet(length, "unit")
        val rawVal: Any? = if (length is JSObject) length.getDirect("value") else jsGet(length, "value")
        return when (unit) {
            "px" -> org.nativescript.kit.layout.round(jsConvertedNumberOrZero(rawVal))
            "%" -> {
                val paw = if (parentAvailableWidth == null || parentAvailableWidth.isNaN()) Double.NaN else parentAvailableWidth
                org.nativescript.kit.layout.round(paw * jsConvertedNumberOrZero(rawVal))
            }
            else -> org.nativescript.kit.layout.round(
                org.nativescript.kit.layout.toDevicePixels(jsConvertedNumberOrZero(rawVal))
            )
        }
    }
}
