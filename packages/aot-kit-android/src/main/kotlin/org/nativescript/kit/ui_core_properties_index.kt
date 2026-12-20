// Generated from @nativescript/core by tools/kit: edit core, not this file.
package org.nativescript.kit

import androidx.annotation.UiThread

private fun fastSymHas(target: Any?, key: String): Boolean =
    if (target is JSExpando) target.jsExpando?.hasDirect(key) == true else jsHasKey(target, key)

private fun fastSymGet(target: Any?, key: String): Any? =
    if (target is JSExpando) target.jsExpando?.getDirect(key) else jsGet(target, key)

private fun fastSymSet(target: Any?, key: String, value: Any?) {
    if (target is JSExpando) {
        val exp = target.jsExpando ?: JSObject().also { target.jsExpando = it }
        exp.setDirect(key, value)
    } else {
        jsSet(target, key, value)
    }
}

private fun fastSymDelete(target: Any?, key: String) {
    if (target is JSExpando) {
        target.jsExpando?.deleteDirect(key)
    } else if (target != null) {
        jsDelete(target, key)
    }
}

private fun isBoxedWrapped(boxedValue: Any?): Boolean =
    when (boxedValue) {
        null, is String, is Number, is Boolean -> false
        is WrappedValue -> jsTruthy(boxedValue.wrapped)
        else -> jsTruthy(jsGet(boxedValue, "wrapped"))
    }

private fun hasListenersFast(target: Any?, eventName: String): Boolean =
    if (target is Observable) target.hasListeners(eventName)
    else jsConvertedBooleanOrFalse(jsCallMethod(target, "hasListeners", eventName))

private fun viewOfStyle(target: Any?): ViewBase? =
    if (target is Style) target.viewRef?.get()
    else (jsUnchecked<JSWeakRef<ViewBase>>(jsJavaArgument(jsGet(target, "viewRef"))) ?: jsCannotRead("get")).get()

private fun isSuspendedView(target: Any?): Boolean =
    if (target is ViewBase) jsTruthy(target._suspendNativeUpdatesCount)
    else jsTruthy(jsConvertedNumberOrNull(jsGet(target, "_suspendNativeUpdatesCount")))

private fun recordSuspendedUpdate(view: Any?, propertyName: String?, property: Any?) {
    if (view is ViewBase) {
        view._suspendedUpdates?.set(propertyName ?: "undefined", property)
    } else {
        val su = jsRecordOrNull<Any?>(jsGet(view, "_suspendedUpdates"))
        if (su != null) su[propertyName ?: "undefined"] = property
    }
}

object ValueSource {
    const val Default: Double = 0.0
    const val Inherited: Double = 1.0
    const val Css: Double = 2.0
    const val Local: Double = 3.0
    const val Keyframe: Double = 4.0
    val jsEnumObject: JSObject by kotlin.lazy {
        jsObjectOf(
            "Default" to 0.0,
            "0" to "Default",
            "Inherited" to 1.0,
            "1" to "Inherited",
            "Css" to 2.0,
            "2" to "Css",
            "Local" to 3.0,
            "3" to "Local",
            "Keyframe" to 4.0,
            "4" to "Keyframe",
        )
    }
}

/**
 * Placeholder cascaded for each longhand of a shorthand that cannot be split while parsing - a
 * single `var()` may substitute several longhands at once, so the shorthand is only parsed once its
 * expression is resolved per view.
 *
 * @see https://drafts.csswg.org/css-variables/#variables-in-shorthands
 */
@UiThread
open class CssPendingSubstitution : JSStringConvertible, JSExpando {
    open var shorthand: String? = null
    open var value: String? = null

    constructor(shorthand: String?, value: String?) {
        this.shorthand = shorthand
        this.value = value
    }

    override fun toString(): String {
        return ((this.value ?: "undefined") ?: "undefined")
    }

    override var jsExpando: JSObject? = null
    override val jsKeys: List<String>
        get() =
            ArrayList<String>(6).also { __k ->
                if (shorthand != null) __k.add("shorthand")
                if (value != null) __k.add("value")
                jsExpando?.let { __k.addAll(it.jsKeys) }
            }

    override val jsClassName: String?
        get() = "CssPendingSubstitution"

    override fun jsGet(key: String): Any? =
        when (key) {
            "shorthand" -> this.shorthand
            "value" -> this.value
            else -> jsExpandoGet(this, key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "shorthand" -> this.shorthand = jsConvertedStringOrNull(value, "shorthand")
            "value" -> this.value = jsConvertedStringOrNull(value, "value")
            else -> jsExpandoSet(this, key, value)
        }
    }
}

@UiThread
open class Property : JSExpando, JSKeysMade {
    var jsMadeBits0: Long = 0L

    fun jsMadeNote0(bit: Long, key: String) {
        if ((jsMadeBits0 and bit) == 0L) {
            jsMadeBits0 = jsMadeBits0 or bit
            jsMadeNote(this, key)
        }
    }

    override var jsMade: MutableList<String>? = null
    @get:JvmName("__get_registered")
    @set:JvmName("__set_registered")
    var registered: Boolean? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 0, "registered")
        }

    @JvmField var name: String? = null
    @JvmField var key: JSSymbol? = null
    @JvmField var getDefault: JSSymbol? = null
    @JvmField var setNative: JSSymbol? = null
    @JvmField var defaultValueKey: JSSymbol? = null
    @JvmField var defaultValue: Any? = null
    @get:JvmName("__get_nativeValueChange")
    @set:JvmName("__set_nativeValueChange")
    var nativeValueChange: ((Any?, Any?) -> Unit)? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 1, "nativeValueChange")
        }

    @get:JvmName("__get_isStyleProperty")
    @set:JvmName("__set_isStyleProperty")
    var isStyleProperty: Boolean? = false
        set(value) {
            field = value
            jsMadeNote0(1L shl 2, "isStyleProperty")
        }

    @get:JvmName("__get_get")
    @set:JvmName("__set_get")
    var get: Any? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 3, "get")
        }

    @get:JvmName("__get_set")
    @set:JvmName("__set_set")
    var set: Any? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 4, "set")
        }

    @JvmField var overrideHandlers: ((Any?) -> Unit)? = null
    @JvmField var enumerable: Boolean = true
    @JvmField var configurable: Boolean = true

    constructor(options: Any?) {
        val propertyName: String? = jsConvertedStringOrNull(jsGet(options, "name"))
        this.name = propertyName
        val key: JSSymbol = jsSymbol(jsToString(propertyName) + ":propertyKey")
        this.key = key
        val getDefault: JSSymbol = jsSymbol(jsToString(propertyName) + ":getDefault")
        this.getDefault = getDefault
        val setNative: JSSymbol = jsSymbol(jsToString(propertyName) + ":setNative")
        this.setNative = setNative
        val defaultValueKey: JSSymbol =
            jsSymbol(jsToString(propertyName) + ":nativeDefaultValue")
        this.defaultValueKey = defaultValueKey
        val defaultValue: Any? = jsGet(options, "defaultValue")
        this.defaultValue = defaultValue
        val eventName: String = jsToString(propertyName) + "Change"
        var equalityComparer: ((Any?, Any?) -> Boolean)? =
            jsUnlessNullish(jsGet(options, "equalityComparer")) {
                jsFunction2<Any?, Any?, Boolean>(it)
            }
        var affectsLayout: Boolean? =
            jsConvertedBooleanOrNull(jsGet(options, "affectsLayout"))
        var valueChanged: ((Any?, Any?, Any?) -> Unit)? =
            jsUnlessNullish(jsGet(options, "valueChanged")) {
                jsFunction3<Any?, Any?, Any?, Unit>(it)
            }
        var valueConverter: ((String) -> Any?)? =
            jsUnlessNullish(jsGet(options, "valueConverter")) { jsFunction1<String, Any?>(it) }
        var overrideConverter: Boolean = false
        this.overrideHandlers = { options: Any? ->
            if (
                jsTypeof(
                    jsUnlessNullish(jsGet(options, "equalityComparer")) {
                        jsFunction2<Any?, Any?, Boolean>(it)
                    }
                ) != "undefined"
            ) {
                equalityComparer =
                    jsUnlessNullish(jsGet(options, "equalityComparer")) {
                        jsFunction2<Any?, Any?, Boolean>(it)
                    }
            }
            if (
                jsTypeof(jsConvertedBooleanOrNull(jsGet(options, "affectsLayout"))) != "undefined"
            ) {
                affectsLayout =
                    jsConvertedBooleanOrNull(jsGet(options, "affectsLayout"))
            }
            if (
                jsTypeof(
                    jsUnlessNullish(jsGet(options, "valueChanged")) {
                        jsFunction3<Any?, Any?, Any?, Unit>(it)
                    }
                ) != "undefined"
            ) {
                valueChanged =
                    jsUnlessNullish(jsGet(options, "valueChanged")) {
                        jsFunction3<Any?, Any?, Any?, Unit>(it)
                    }
            }
            if (
                jsTypeof(
                    jsUnlessNullish(jsGet(options, "valueConverter")) {
                        jsFunction1<String, Any?>(it)
                    }
                ) != "undefined"
            ) {
                valueConverter =
                    jsUnlessNullish(jsGet(options, "valueConverter")) {
                        jsFunction1<String, Any?>(it)
                    }
                overrideConverter = true
            }
        }
        val property: Property? = this
        this.set = JSMethod.binary { __self, __a0, __a1 ->
            val __this: Any? = __self
            val boxedValue: Any? = __a0
            val origin: String = jsConvertedStringOrEmpty(__a1)
            val reset: Boolean =
                Core_ui_core_properties_property_shared.isResetValue(boxedValue)
            var value: Any?
            val wrapped: Boolean
            if (reset) {
                value = defaultValue
                wrapped = false
            } else {
                wrapped = isBoxedWrapped(boxedValue)
                value = if (wrapped) WrappedValue.unwrap(boxedValue) else boxedValue
                val conv = valueConverter
                if (conv != null && value is String) {
                    value = conv(value)
                }
            }
            val keyStr = key.key
            val oldValue: Any? =
                if (fastSymHas(__this, keyStr)) fastSymGet(__this, keyStr) else defaultValue
            val eq = equalityComparer
            val changed: Boolean =
                if (eq != null) !eq(oldValue, value) else !jsStrictEquals(oldValue, value)
            if (wrapped || changed) {
                if (affectsLayout == true) {
                    if (__this is ViewBase) __this.requestLayout() else jsCallMethod(__this, "requestLayout")
                }
                val setNativeKey = setNative.key
                val defaultValueKeyStr = defaultValueKey.key
                if (reset) {
                    fastSymDelete(__this, keyStr)
                    valueChanged?.invoke(__this, oldValue, value)
                    if (JSPrototypes.hasHandler(__this, setNativeKey)) {
                        if (isSuspendedView(__this)) {
                            recordSuspendedUpdate(__this, propertyName, property)
                        } else if (fastSymHas(__this, defaultValueKeyStr)) {
                            JSPrototypes.invokeNative1(__this, setNativeKey, fastSymGet(__this, defaultValueKeyStr))
                            fastSymDelete(__this, defaultValueKeyStr)
                        } else {
                            JSPrototypes.invokeNative1(__this, setNativeKey, defaultValue)
                        }
                    }
                } else {
                    fastSymSet(__this, keyStr, value)
                    valueChanged?.invoke(__this, oldValue, value)
                    if (JSPrototypes.hasHandler(__this, setNativeKey)) {
                        if (isSuspendedView(__this)) {
                            recordSuspendedUpdate(__this, propertyName, property)
                        } else {
                            if (!fastSymHas(__this, defaultValueKeyStr)) {
                                fastSymSet(
                                    __this,
                                    defaultValueKeyStr,
                                    JSPrototypes.invokeNative0(__this, getDefault.key, defaultValue),
                                )
                            }
                            JSPrototypes.invokeNative1(__this, setNativeKey, value)
                        }
                    }
                }
                if (hasListenersFast(__this, eventName)) {
                    jsCallMethod(
                        __this,
                        "notify",
                        jsObjectOf(
                            "object" to __this,
                            "eventName" to eventName,
                            "propertyName" to propertyName,
                            "value" to value,
                            "oldValue" to oldValue,
                            "origin" to (if (origin.isNotEmpty()) origin else "script"),
                        ),
                    )
                }
                val dn = if (__this is ViewBase) __this.domNode else jsGet(__this, "domNode")
                if (dn != null) {
                    if (reset) {
                        jsCallMethod(dn, "attributeRemoved", propertyName)
                    } else {
                        jsCallMethod(dn, "attributeModified", propertyName, value)
                    }
                }
            }
        }
        this.get = JSMethod.nullary { __self ->
            val keyStr = key.key
            if (fastSymHas(__self, keyStr)) fastSymGet(__self, keyStr) else defaultValue
        }
        this.nativeValueChange = { owner: Any?, value: Any? ->
            val oldValue: Any? =
                ((if (jsHasKey(owner, key.key)) jsGet(owner, key.key) else defaultValue))
            val changed: Boolean =
                (if (jsTruthy(equalityComparer))
                    !((equalityComparer ?: jsNotAFunction("equalityComparer"))(oldValue, value))
                else !jsStrictEquals(oldValue, value))
            if (changed) {
                jsSet(owner, key.key, value)
                if (jsTruthy(valueChanged)) {
                    (valueChanged ?: jsNotAFunction("valueChanged"))(
                        owner,
                        oldValue,
                        value,
                    )
                }
                if (
                    (jsTruthy(jsGet(owner, "nativeViewProtected")) &&
                        !(jsHasKey(owner, defaultValueKey.key)))
                ) {
                    jsSet(
                        owner,
                        defaultValueKey.key,
                        (if (jsTruthy(jsGet(owner, getDefault.key)))
                            jsCallMethod(owner, getDefault.key)
                        else defaultValue),
                    )
                }
                if (
                    jsConvertedBooleanOrFalse(jsCallMethod(owner, "hasListeners", eventName))
                ) {
                    jsCallMethod(
                        owner,
                        "notify",
                        jsObjectOf(
                            "object" to owner,
                            "eventName" to eventName,
                            "propertyName" to propertyName,
                            "value" to value,
                            "oldValue" to oldValue,
                            "origin" to "native",
                        ),
                    )
                }
                if (jsTruthy(affectsLayout)) {
                    jsCallMethod(owner, "requestLayout")
                }
                if (jsTruthy(jsGet(owner, "domNode"))) {
                    jsCallMethod(
                        jsGet(owner, "domNode"),
                        "attributeModified",
                        propertyName,
                        value,
                    )
                }
            }
        }
        jsSet(Core_ui_core_properties_index.symbolPropertyMap, key.key, this)
        Core_ui_core_properties_index.fastSymbolPropertyMap[key.key] = this
    }

    open fun register(cls: Any?) {
        if (jsTruthy(this.registered)) {
            throw JSException(
                JSError("Property ${jsToString((this.name ?: "undefined"))} already registered.")
            )
        }
        this.registered = true
        jsDefineProperty(
            jsGet(cls, "prototype"),
            jsToString((this.name ?: "undefined")),
            this,
        )
    }

    open fun isSet(instance: Any?): Boolean {
        return fastSymHas(instance, (this.key?.key ?: "undefined"))
    }

    override var jsExpando: JSObject? = null
    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(14).also { __k ->
                __k.add("enumerable")
                __k.add("configurable")
                if (name != null) __k.add("name")
                if (key != null) __k.add("key")
                if (getDefault != null) __k.add("getDefault")
                if (setNative != null) __k.add("setNative")
                if (defaultValueKey != null) __k.add("defaultValueKey")
                if (defaultValue != null) __k.add("defaultValue")
                if (overrideHandlers != null) __k.add("overrideHandlers")
                if ((jsMadeBits0 and (1L shl 0)) != 0L) __k.add("registered")
                if ((jsMadeBits0 and (1L shl 1)) != 0L) __k.add("nativeValueChange")
                if ((jsMadeBits0 and (1L shl 2)) != 0L) __k.add("isStyleProperty")
                if ((jsMadeBits0 and (1L shl 3)) != 0L) __k.add("get")
                if ((jsMadeBits0 and (1L shl 4)) != 0L) __k.add("set")
            }

    override val jsKeys: List<String>
        get() = jsMadeKeys(jsMade, jsDeclaredKeys + (jsExpando?.jsKeys ?: listOf()))

    override val jsClassName: String?
        get() = "Property"

    override fun jsGet(key: String): Any? =
        when (key) {
            "registered" -> if ((jsMadeBits0 and (1L shl 0)) != 0L) this.registered else null
            "name" -> this.name
            "key" -> this.key
            "getDefault" -> this.getDefault
            "setNative" -> this.setNative
            "defaultValueKey" -> this.defaultValueKey
            "defaultValue" -> this.defaultValue
            "nativeValueChange" ->
                if ((jsMadeBits0 and (1L shl 1)) != 0L) this.nativeValueChange else null
            "isStyleProperty" -> this.isStyleProperty
            "get" -> if ((jsMadeBits0 and (1L shl 3)) != 0L) this.get else null
            "set" -> if ((jsMadeBits0 and (1L shl 4)) != 0L) this.set else null
            "overrideHandlers" -> this.overrideHandlers
            "enumerable" -> this.enumerable
            "configurable" -> this.configurable
            "register" ->
                jsFunction { __a ->
                    this.register(__a.getOrNull(0))
                    null
                }
            "isSet" -> jsFunction { __a -> this.isSet(__a.getOrNull(0)) }
            else -> jsExpandoGet(this, key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "registered" -> this.registered = jsConvertedBooleanOrNull(value, "registered")
            "name" -> this.name = jsConvertedStringOrNull(value, "name")
            "key" -> this.key = jsCast(value, JSSymbol::class.java)
            "getDefault" -> this.getDefault = jsCast(value, JSSymbol::class.java)
            "setNative" -> this.setNative = jsCast(value, JSSymbol::class.java)
            "defaultValueKey" -> this.defaultValueKey = jsCast(value, JSSymbol::class.java)
            "defaultValue" -> this.defaultValue = value
            "nativeValueChange" ->
                this.nativeValueChange =
                    jsUnlessNullish(value) { jsFunction2<Any?, Any?, Unit>(it) }
            "isStyleProperty" ->
                this.isStyleProperty = jsConvertedBooleanOrNull(value, "isStyleProperty")
            "get" -> this.get = value
            "set" -> this.set = value
            "overrideHandlers" ->
                this.overrideHandlers = jsUnlessNullish(value) { jsFunction1<Any?, Unit>(it) }
            "enumerable" -> this.enumerable = jsConvertedBoolean(value, "enumerable")
            "configurable" -> this.configurable = jsConvertedBoolean(value, "configurable")
            else -> jsExpandoSet(this, key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "register",
            "isSet",
            "isStyleProperty" -> true
            else -> false
        }
}

@UiThread
open class CoercibleProperty : Property {
    @get:JvmName("__get_coerce")
    @set:JvmName("__set_coerce")
    var coerce: ((Any?) -> Unit)? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 5, "coerce")
        }

    constructor(options: Any?) : super(options) {
        val propertyName: String? = jsConvertedStringOrNull(jsGet(options, "name"))
        val key: JSSymbol? = this.key
        val getDefault: JSSymbol? = this.getDefault
        val setNative: JSSymbol? = this.setNative
        val defaultValueKey: JSSymbol? = this.defaultValueKey
        val defaultValue: Any? = this.defaultValue
        val coerceKey: JSSymbol = jsSymbol(jsToString(propertyName) + ":coerceKey")
        val eventName: String = jsToString(propertyName) + "Change"
        var affectsLayout: Boolean? =
            jsConvertedBooleanOrNull(jsGet(options, "affectsLayout"))
        var equalityComparer: ((Any?, Any?) -> Boolean)? =
            jsUnlessNullish(jsGet(options, "equalityComparer")) {
                jsFunction2<Any?, Any?, Boolean>(it)
            }
        var valueChanged: ((Any?, Any?, Any?) -> Unit)? =
            jsUnlessNullish(jsGet(options, "valueChanged")) {
                jsFunction3<Any?, Any?, Any?, Unit>(it)
            }
        var valueConverter: ((String) -> Any?)? =
            jsUnlessNullish(jsGet(options, "valueConverter")) { jsFunction1<String, Any?>(it) }
        var coerceCallback: ((Any?, Any?) -> Any?)? =
            jsUnlessNullish(jsGet(options, "coerceValue")) { jsFunction2<Any?, Any?, Any?>(it) }
        var overrideConverter: Boolean = false
        val property: CoercibleProperty? = this
        this.overrideHandlers = { options: Any? ->
            if (
                jsTypeof(
                    jsUnlessNullish(jsGet(options, "equalityComparer")) {
                        jsFunction2<Any?, Any?, Boolean>(it)
                    }
                ) != "undefined"
            ) {
                equalityComparer =
                    jsUnlessNullish(jsGet(options, "equalityComparer")) {
                        jsFunction2<Any?, Any?, Boolean>(it)
                    }
            }
            if (
                jsTypeof(jsConvertedBooleanOrNull(jsGet(options, "affectsLayout"))) != "undefined"
            ) {
                affectsLayout =
                    jsConvertedBooleanOrNull(jsGet(options, "affectsLayout"))
            }
            if (
                jsTypeof(
                    jsUnlessNullish(jsGet(options, "valueChanged")) {
                        jsFunction3<Any?, Any?, Any?, Unit>(it)
                    }
                ) != "undefined"
            ) {
                valueChanged =
                    jsUnlessNullish(jsGet(options, "valueChanged")) {
                        jsFunction3<Any?, Any?, Any?, Unit>(it)
                    }
            }
            if (
                jsTypeof(
                    jsUnlessNullish(jsGet(options, "valueConverter")) {
                        jsFunction1<String, Any?>(it)
                    }
                ) != "undefined"
            ) {
                valueConverter =
                    jsUnlessNullish(jsGet(options, "valueConverter")) {
                        jsFunction1<String, Any?>(it)
                    }
                overrideConverter = true
            }
            if (
                jsTypeof(
                    jsUnlessNullish(jsGet(options, "coerceValue")) {
                        jsFunction2<Any?, Any?, Any?>(it)
                    }
                ) != "undefined"
            ) {
                coerceCallback =
                    jsUnlessNullish(jsGet(options, "coerceValue")) {
                        jsFunction2<Any?, Any?, Any?>(it)
                    }
            }
        }
        this.coerce = { target: Any? ->
            val originalValue: Any? =
                ((if (jsHasKey(target, coerceKey.key)) jsGet(target, coerceKey.key)
                else defaultValue))
            jsSet(target, jsToString(propertyName), originalValue)
        }
        this.set = JSMethod.unary { __self, __a0 ->
            val __this: Any? = __self
            val boxedValue: Any? = __a0
            val reset: Boolean =
                Core_ui_core_properties_property_shared.isResetValue(boxedValue)
            var value: Any?
            val wrapped: Boolean
            val coerceKeyStr = coerceKey.key
            if (reset) {
                value = defaultValue
                wrapped = false
                fastSymDelete(__this, coerceKeyStr)
            } else {
                wrapped = isBoxedWrapped(boxedValue)
                value = if (wrapped) WrappedValue.unwrap(boxedValue) else boxedValue
                val conv = valueConverter
                if (conv != null && value is String) {
                    value = conv(value)
                }
                fastSymSet(__this, coerceKeyStr, value)
                value = (coerceCallback ?: jsNotAFunction("coerceCallback"))(__this, value)
            }
            val keyStr = key?.key ?: "undefined"
            val oldValue: Any? =
                if (fastSymHas(__this, keyStr)) fastSymGet(__this, keyStr) else defaultValue
            val eq = equalityComparer
            val changed: Boolean =
                if (eq != null) !eq(oldValue, value) else !jsStrictEquals(oldValue, value)
            if (wrapped || changed) {
                val setNativeKey = setNative?.key ?: "undefined"
                val defaultValueKeyStr = defaultValueKey?.key ?: "undefined"
                if (reset) {
                    fastSymDelete(__this, keyStr)
                    valueChanged?.invoke(__this, oldValue, value)
                    if (JSPrototypes.hasHandler(__this, setNativeKey)) {
                        if (isSuspendedView(__this)) {
                            recordSuspendedUpdate(__this, propertyName, property)
                        } else if (fastSymHas(__this, defaultValueKeyStr)) {
                            JSPrototypes.invokeNative1(__this, setNativeKey, fastSymGet(__this, defaultValueKeyStr))
                            fastSymDelete(__this, defaultValueKeyStr)
                        } else {
                            JSPrototypes.invokeNative1(__this, setNativeKey, defaultValue)
                        }
                    }
                } else {
                    fastSymSet(__this, keyStr, value)
                    valueChanged?.invoke(__this, oldValue, value)
                    if (JSPrototypes.hasHandler(__this, setNativeKey)) {
                        if (isSuspendedView(__this)) {
                            recordSuspendedUpdate(__this, propertyName, property)
                        } else {
                            if (!fastSymHas(__this, defaultValueKeyStr)) {
                                fastSymSet(
                                    __this,
                                    defaultValueKeyStr,
                                    JSPrototypes.invokeNative0(__this, getDefault?.key ?: "undefined", defaultValue),
                                )
                            }
                            JSPrototypes.invokeNative1(__this, setNativeKey, value)
                        }
                    }
                }
                if (hasListenersFast(__this, eventName)) {
                    jsCallMethod(
                        __this,
                        "notify",
                        jsObjectOf(
                            "object" to __this,
                            "eventName" to eventName,
                            "propertyName" to propertyName,
                            "value" to value,
                            "oldValue" to oldValue,
                            "origin" to "script",
                        ),
                    )
                }
                if (affectsLayout == true) {
                    if (__this is ViewBase) __this.requestLayout() else jsCallMethod(__this, "requestLayout")
                }
                val dn = if (__this is ViewBase) __this.domNode else jsGet(__this, "domNode")
                if (dn != null) {
                    if (reset) {
                        jsCallMethod(dn, "attributeRemoved", propertyName)
                    } else {
                        jsCallMethod(dn, "attributeModified", propertyName, value)
                    }
                }
            }
        }
    }

    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(5).also { __k ->
                __k.addAll(super.jsDeclaredKeys)
                if ((jsMadeBits0 and (1L shl 5)) != 0L) __k.add("coerce")
            }

    override val jsClassName: String?
        get() = "CoercibleProperty"

    override fun jsGet(key: String): Any? =
        when (key) {
            "coerce" -> if ((jsMadeBits0 and (1L shl 5)) != 0L) this.coerce else null
            else -> super.jsGet(key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "coerce" -> this.coerce = jsUnlessNullish(value) { jsFunction1<Any?, Unit>(it) }
            else -> super.jsSet(key, value)
        }
    }
}

@UiThread
open class InheritedProperty : Property {
    @get:JvmName("__get_sourceKey")
    @set:JvmName("__set_sourceKey")
    var sourceKey: JSSymbol? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 5, "sourceKey")
        }

    @get:JvmName("__get_setInheritedValue")
    @set:JvmName("__set_setInheritedValue")
    var setInheritedValue: Any? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 6, "setInheritedValue")
        }

    constructor(options: Any?) : super(options) {
        var setInheritedValue: Any? = null
        val name: String? = jsConvertedStringOrNull(jsGet(options, "name"))
        val key: JSSymbol? = this.key
        val defaultValue: Any? = jsGet(options, "defaultValue")
        val sourceKey: JSSymbol = jsSymbol(jsToString(name) + ":valueSourceKey")
        this.sourceKey = sourceKey
        val setBase: Any? = this.set
        var setFunc: Any? = null
        setFunc = kotlin.run {
            val __f = { valueSource: Double ->
                JSMethod.unary { __self, __a0 ->
                    val __this: Any? = __self
                    val value: Any? = __a0
                    (fun() {
                        val that: Any? = __this
                        val unboxedValue: Any?
                        val newValueSource: Double
                        if (
                            Core_ui_core_properties_property_shared.isResetValue(value)
                        ) {
                            val parent: ViewBase? =
                                jsCast(jsGet(that, "parent"), ViewBase::class.java)
                            if (
                                ((!jsStrictEquals(value, "initial") && jsTruthy(parent)) &&
                                    !jsStrictEquals(
                                        jsGet(parent, sourceKey.key),
                                        ValueSource.Default,
                                    ))
                            ) {
                                unboxedValue = jsGet(parent, jsToString(name))
                                newValueSource = ValueSource.Inherited
                            } else {
                                unboxedValue = defaultValue
                                newValueSource = ValueSource.Default
                            }
                        } else {
                            unboxedValue = value
                            newValueSource = valueSource
                        }
                        val currentValue: Any? = jsGet(that, (key?.key ?: "undefined"))
                        jsCallMethod(
                            setBase,
                            "call",
                            that,
                            unboxedValue,
                            (if (valueSource == ValueSource.Local) "script" else "inherited"),
                        )
                        val newValue: Any? = jsGet(that, (key?.key ?: "undefined"))
                        jsSet(that, sourceKey.key, newValueSource)
                        if (!jsStrictEquals(currentValue, newValue)) {
                            val reset: Boolean = newValueSource == ValueSource.Default
                            jsCallMethod(
                                that,
                                "eachChild",
                                { child: ViewBase? ->
                                    val childValueSource: Any? =
                                        jsOr(jsGet(child, sourceKey.key)) { ValueSource.Default }
                                    if (reset) {
                                        if (
                                            jsStrictEquals(childValueSource, ValueSource.Inherited)
                                        ) {
                                            jsCallMethod(
                                                setFunc,
                                                "call",
                                                child,
                                                Core_ui_core_properties_property_shared.unsetValue,
                                            )
                                        }
                                    } else {
                                        if (
                                            jsLessOrEqualThrowing(
                                                childValueSource,
                                                ValueSource.Inherited,
                                            )
                                        ) {
                                            jsCallMethod(
                                                setInheritedValue,
                                                "call",
                                                child,
                                                newValue,
                                            )
                                        }
                                    }
                                    true
                                },
                            )
                        }
                    })()
                }
            };
            { __u0: Any? -> __f(jsConvertedNumberOrZero(__u0)) }
        }
        setInheritedValue = jsCall(setFunc, ValueSource.Inherited)
        this.setInheritedValue = setInheritedValue
        this.set = jsCall(setFunc, ValueSource.Local)
        Core_ui_core_properties_index.inheritableProperties.push(this)
    }

    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(6).also { __k ->
                __k.addAll(super.jsDeclaredKeys)
                if ((jsMadeBits0 and (1L shl 5)) != 0L) __k.add("sourceKey")
                if ((jsMadeBits0 and (1L shl 6)) != 0L) __k.add("setInheritedValue")
            }

    override val jsClassName: String?
        get() = "InheritedProperty"

    override fun jsGet(key: String): Any? =
        when (key) {
            "sourceKey" -> if ((jsMadeBits0 and (1L shl 5)) != 0L) this.sourceKey else null
            "setInheritedValue" ->
                if ((jsMadeBits0 and (1L shl 6)) != 0L) this.setInheritedValue else null
            else -> super.jsGet(key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "sourceKey" -> this.sourceKey = jsCast(value, JSSymbol::class.java)
            "setInheritedValue" -> this.setInheritedValue = value
            else -> super.jsSet(key, value)
        }
    }
}

@UiThread
open class CssProperty : JSExpando, JSKeysMade {
    var jsMadeBits0: Long = 0L

    fun jsMadeNote0(bit: Long, key: String) {
        if ((jsMadeBits0 and bit) == 0L) {
            jsMadeBits0 = jsMadeBits0 or bit
            jsMadeNote(this, key)
        }
    }

    override var jsMade: MutableList<String>? = null
    @get:JvmName("__get_registered")
    @set:JvmName("__set_registered")
    var registered: Boolean? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 0, "registered")
        }

    @JvmField var name: String? = null
    @JvmField var cssName: String? = null
    @JvmField var cssLocalName: String? = null
    @get:JvmName("__get_cssValueDescriptor")
    @set:JvmName("__set_cssValueDescriptor")
    var cssValueDescriptor: Any? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 1, "cssValueDescriptor")
        }

    @get:JvmName("__get_localValueDescriptor")
    @set:JvmName("__set_localValueDescriptor")
    var localValueDescriptor: Any? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 2, "localValueDescriptor")
        }

    @get:JvmName("__get_isStyleProperty")
    @set:JvmName("__set_isStyleProperty")
    var isStyleProperty: Boolean? = true
        set(value) {
            field = value
            jsMadeNote0(1L shl 3, "isStyleProperty")
        }

    @JvmField var key: JSSymbol? = null
    @JvmField var getDefault: JSSymbol? = null
    @JvmField var setNative: JSSymbol? = null
    @JvmField var sourceKey: JSSymbol? = null
    @JvmField var defaultValueKey: JSSymbol? = null
    @JvmField var defaultValue: Any? = null
    @JvmField var overrideHandlers: ((Any?) -> Unit)? = null

    constructor(options: Any?) {
        lateinit var key: JSSymbol
        var defaultValue: Any? = null
        fun get(__this: Any?): Any? {
            val k = key.key
            return if (fastSymHas(__this, k)) fastSymGet(__this, k) else defaultValue
        }
        val propertyName: String? = jsConvertedStringOrNull(jsGet(options, "name"))
        this.name = propertyName
        if (jsTruthy(jsConvertedStringOrNull(jsGet(options, "cssName")))) {
            Core_ui_core_properties_index.cssPropertyNames.push(
                (jsConvertedStringOrNull(jsGet(options, "cssName")) ?: "undefined")
            )
        }
        this.cssName =
            "css:${jsToString(jsConvertedStringOrNull(jsGet(options, "cssName")))}"
        this.cssLocalName = jsConvertedStringOrNull(jsGet(options, "cssName"))
        key = jsSymbol(jsToString(propertyName) + ":propertyKey")
        this.key = key
        val sourceKey: JSSymbol =
            jsSymbol(jsToString(propertyName) + ":valueSourceKey")
        this.sourceKey = sourceKey
        val getDefault: JSSymbol = jsSymbol(jsToString(propertyName) + ":getDefault")
        this.getDefault = getDefault
        val setNative: JSSymbol = jsSymbol(jsToString(propertyName) + ":setNative")
        this.setNative = setNative
        val defaultValueKey: JSSymbol =
            jsSymbol(jsToString(propertyName) + ":nativeDefaultValue")
        this.defaultValueKey = defaultValueKey
        defaultValue = jsGet(options, "defaultValue")
        this.defaultValue = defaultValue
        val eventName: String = jsToString(propertyName) + "Change"
        var affectsLayout: Boolean? =
            jsConvertedBooleanOrNull(jsGet(options, "affectsLayout"))
        var equalityComparer: ((Any?, Any?) -> Boolean)? =
            jsUnlessNullish(jsGet(options, "equalityComparer")) {
                jsFunction2<Any?, Any?, Boolean>(it)
            }
        var valueChanged: ((Any?, Any?, Any?) -> Unit)? =
            jsUnlessNullish(jsGet(options, "valueChanged")) {
                jsFunction3<Any?, Any?, Any?, Unit>(it)
            }
        var valueConverter: ((String) -> Any?)? =
            jsUnlessNullish(jsGet(options, "valueConverter")) { jsFunction1<String, Any?>(it) }
        var overrideConverter: Boolean = false
        this.overrideHandlers = { options: Any? ->
            if (
                jsTypeof(
                    jsUnlessNullish(jsGet(options, "equalityComparer")) {
                        jsFunction2<Any?, Any?, Boolean>(it)
                    }
                ) != "undefined"
            ) {
                equalityComparer =
                    jsUnlessNullish(jsGet(options, "equalityComparer")) {
                        jsFunction2<Any?, Any?, Boolean>(it)
                    }
            }
            if (
                jsTypeof(jsConvertedBooleanOrNull(jsGet(options, "affectsLayout"))) != "undefined"
            ) {
                affectsLayout =
                    jsConvertedBooleanOrNull(jsGet(options, "affectsLayout"))
            }
            if (
                jsTypeof(
                    jsUnlessNullish(jsGet(options, "valueChanged")) {
                        jsFunction3<Any?, Any?, Any?, Unit>(it)
                    }
                ) != "undefined"
            ) {
                valueChanged =
                    jsUnlessNullish(jsGet(options, "valueChanged")) {
                        jsFunction3<Any?, Any?, Any?, Unit>(it)
                    }
            }
            if (
                jsTypeof(
                    jsUnlessNullish(jsGet(options, "valueConverter")) {
                        jsFunction1<String, Any?>(it)
                    }
                ) != "undefined"
            ) {
                valueConverter =
                    jsUnlessNullish(jsGet(options, "valueConverter")) {
                        jsFunction1<String, Any?>(it)
                    }
                overrideConverter = true
            }
        }
        val property: CssProperty? = this
        fun setLocalValue(__this: Any?, newValue: Any?) {
            var newValue: Any? = newValue
            val view: ViewBase? = viewOfStyle(__this)
            if (view == null) {
                org.nativescript.kit.Trace.write(
                    "${jsToStringThrowing(newValue)} not set to view because \".viewRef\" is cleared",
                    org.nativescript.kit.Trace.categories.Style,
                    org.nativescript.kit.Trace.messageType.warn,
                )
                return
            }
            var reset: Boolean =
                Core_ui_core_properties_property_shared.isResetValue(newValue) ||
                    jsStrictEquals(newValue, "")
            var valueSource: Double = ValueSource.Local
            val value: Any?
            if (reset) {
                val cssValue: Any? =
                    Core_ui_core_properties_index.cascadedCssValue(
                        view,
                        property?.cssLocalName,
                    )
                if (!jsStrictEquals(cssValue, null)) {
                    newValue = cssValue
                    valueSource = ValueSource.Css
                    reset = false
                }
            }
            val sourceKeyStr = sourceKey.key
            if (reset) {
                value = defaultValue
                fastSymDelete(__this, sourceKeyStr)
            } else {
                val conv = valueConverter
                value = if (conv != null && newValue is String) conv(newValue) else newValue
                fastSymSet(__this, sourceKeyStr, valueSource)
            }
            if (__this is Style) {
                __this._localValueVersion = (__this._localValueVersion ?: 0.0) + 1.0
            } else {
                jsSet(__this, "_localValueVersion", jsToNumber(jsGet(__this, "_localValueVersion")) + 1.0)
            }
            val keyStr = key.key
            val oldValue: Any? =
                if (fastSymHas(__this, keyStr)) fastSymGet(__this, keyStr) else defaultValue
            val eq = equalityComparer
            val changed: Boolean =
                if (eq != null) !eq(oldValue, value) else !jsStrictEquals(oldValue, value)
            if (changed) {
                val setNativeKey = setNative.key
                val defaultValueKeyStr = defaultValueKey.key
                if (reset) {
                    fastSymDelete(__this, keyStr)
                    valueChanged?.invoke(__this, oldValue, value)
                    if (JSPrototypes.hasHandler(view, setNativeKey)) {
                        if (jsTruthy(view._suspendNativeUpdatesCount)) {
                            view._suspendedUpdates?.set(propertyName ?: "undefined", property)
                        } else if (fastSymHas(__this, defaultValueKeyStr)) {
                            JSPrototypes.invokeNative1(view, setNativeKey, fastSymGet(__this, defaultValueKeyStr))
                            fastSymDelete(__this, defaultValueKeyStr)
                        } else {
                            JSPrototypes.invokeNative1(view, setNativeKey, defaultValue)
                        }
                    }
                } else {
                    fastSymSet(__this, keyStr, value)
                    valueChanged?.invoke(__this, oldValue, value)
                    if (JSPrototypes.hasHandler(view, setNativeKey)) {
                        if (jsTruthy(view._suspendNativeUpdatesCount)) {
                            view._suspendedUpdates?.set(propertyName ?: "undefined", property)
                        } else {
                            if (!fastSymHas(__this, defaultValueKeyStr)) {
                                fastSymSet(
                                    __this,
                                    defaultValueKeyStr,
                                    JSPrototypes.invokeNative0(view, getDefault.key, defaultValue),
                                )
                            }
                            JSPrototypes.invokeNative1(view, setNativeKey, value)
                        }
                    }
                }
                if (hasListenersFast(__this, eventName)) {
                    jsCallMethod(
                        __this,
                        "notify",
                        jsObjectOf(
                            "object" to __this,
                            "eventName" to eventName,
                            "propertyName" to propertyName,
                            "value" to value,
                            "oldValue" to oldValue,
                            "origin" to "script",
                        ),
                    )
                }
                if (affectsLayout == true) {
                    view.requestLayout()
                }
            }
        }
        fun setCssValue(__this: Any?, newValue: Any?) {
            val view: ViewBase? = viewOfStyle(__this)
            if (view == null) {
                org.nativescript.kit.Trace.write(
                    "${jsToStringThrowing(newValue)} not set to view because \".viewRef\" is cleared",
                    org.nativescript.kit.Trace.categories.Style,
                    org.nativescript.kit.Trace.messageType.warn,
                )
                return
            }
            val sourceKeyStr = sourceKey.key
            val currentSourceRaw = fastSymGet(__this, sourceKeyStr)
            if (currentSourceRaw is Double && currentSourceRaw == ValueSource.Local) {
                return
            }
            val reset: Boolean =
                Core_ui_core_properties_property_shared.isResetValue(newValue) ||
                    jsStrictEquals(newValue, "")
            val value: Any?
            if (reset) {
                value = defaultValue
                fastSymDelete(__this, sourceKeyStr)
            } else {
                val conv = valueConverter
                value = if (conv != null && newValue is String) conv(newValue) else newValue
                fastSymSet(__this, sourceKeyStr, ValueSource.Css)
            }
            val keyStr = key.key
            val oldValue: Any? =
                if (fastSymHas(__this, keyStr)) fastSymGet(__this, keyStr) else defaultValue
            val eq = equalityComparer
            val changed: Boolean =
                if (eq != null) !eq(oldValue, value) else !jsStrictEquals(oldValue, value)
            if (changed) {
                val setNativeKey = setNative.key
                val defaultValueKeyStr = defaultValueKey.key
                if (reset) {
                    fastSymDelete(__this, keyStr)
                    valueChanged?.invoke(__this, oldValue, value)
                    if (JSPrototypes.hasHandler(view, setNativeKey)) {
                        if (jsTruthy(view._suspendNativeUpdatesCount)) {
                            view._suspendedUpdates?.set(propertyName ?: "undefined", property)
                        } else if (fastSymHas(__this, defaultValueKeyStr)) {
                            JSPrototypes.invokeNative1(view, setNativeKey, fastSymGet(__this, defaultValueKeyStr))
                            fastSymDelete(__this, defaultValueKeyStr)
                        } else {
                            JSPrototypes.invokeNative1(view, setNativeKey, defaultValue)
                        }
                    }
                } else {
                    fastSymSet(__this, keyStr, value)
                    valueChanged?.invoke(__this, oldValue, value)
                    if (JSPrototypes.hasHandler(view, setNativeKey)) {
                        if (jsTruthy(view._suspendNativeUpdatesCount)) {
                            view._suspendedUpdates?.set(propertyName ?: "undefined", property)
                        } else {
                            if (!fastSymHas(__this, defaultValueKeyStr)) {
                                fastSymSet(
                                    __this,
                                    defaultValueKeyStr,
                                    JSPrototypes.invokeNative0(view, getDefault.key, defaultValue),
                                )
                            }
                            JSPrototypes.invokeNative1(view, setNativeKey, value)
                        }
                    }
                }
                if (hasListenersFast(__this, eventName)) {
                    jsCallMethod(
                        __this,
                        "notify",
                        jsObjectOf(
                            "object" to __this,
                            "eventName" to eventName,
                            "propertyName" to propertyName,
                            "value" to value,
                            "oldValue" to oldValue,
                            "origin" to "css",
                        ),
                    )
                }
                if (affectsLayout == true) {
                    view.requestLayout()
                }
            }
        }
        this.cssValueDescriptor =
            jsObjectOf(
                "enumerable" to true,
                "configurable" to true,
                "get" to JSMethod(0) { __self, _ -> get(__self) },
                "set" to JSMethod(1) { __self, __a -> setCssValue(__self, __a.getOrNull(0)) },
            )
        this.localValueDescriptor =
            jsObjectOf(
                "enumerable" to true,
                "configurable" to true,
                "get" to JSMethod(0) { __self, _ -> get(__self) },
                "set" to
                    Core_ui_core_properties_index.localCssExpressionSetter(
                        kotlin.run {
                            val __v_4 = jsConvertedStringOrNull(jsGet(options, "cssName"))
                            if (jsTruthy(__v_4)) __v_4 else (propertyName ?: "undefined")
                        },
                        { __r0: Any?, __r1: Any? -> setLocalValue(__r0, __r1) },
                    ),
            )
        jsSet(Core_ui_core_properties_index.cssSymbolPropertyMap, key.key, this)
        Core_ui_core_properties_index.fastCssSymbolPropertyMap[key.key] = this
    }

    open fun register(cls: Any?) {
        if (jsTruthy(this.registered)) {
            throw JSException(
                JSError("Property ${jsToString((this.name ?: "undefined"))} already registered.")
            )
        }
        this.registered = true
        jsDefineProperty(
            jsGet(cls, "prototype"),
            jsToString((this.name ?: "undefined")),
            this.localValueDescriptor,
        )
        jsDefineProperty(
            jsGet(cls, "prototype"),
            jsToString((this.cssName ?: "undefined")),
            this.cssValueDescriptor,
        )
        if (this.cssLocalName != this.cssName) {
            jsDefineProperty(
                jsGet(cls, "prototype"),
                jsToString((this.cssLocalName ?: "undefined")),
                this.localValueDescriptor,
            )
        }
        (Core_ui_core_properties_index.cssValueSourceKeys
            ?: jsCannotSet(jsToString((this.cssLocalName ?: "undefined"))))[
            jsToString((this.cssLocalName ?: "undefined"))] = (this.sourceKey ?: jsObjectRequired())
    }

    open fun isSet(instance: Any?): Boolean {
        return fastSymHas(instance, (this.key?.key ?: "undefined"))
    }

    override var jsExpando: JSObject? = null
    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(14).also { __k ->
                if (name != null) __k.add("name")
                if (cssName != null) __k.add("cssName")
                if (cssLocalName != null) __k.add("cssLocalName")
                if (key != null) __k.add("key")
                if (sourceKey != null) __k.add("sourceKey")
                if (getDefault != null) __k.add("getDefault")
                if (setNative != null) __k.add("setNative")
                if (defaultValueKey != null) __k.add("defaultValueKey")
                if (defaultValue != null) __k.add("defaultValue")
                if (overrideHandlers != null) __k.add("overrideHandlers")
                if ((jsMadeBits0 and (1L shl 0)) != 0L) __k.add("registered")
                if ((jsMadeBits0 and (1L shl 1)) != 0L) __k.add("cssValueDescriptor")
                if ((jsMadeBits0 and (1L shl 2)) != 0L) __k.add("localValueDescriptor")
                if ((jsMadeBits0 and (1L shl 3)) != 0L) __k.add("isStyleProperty")
            }

    override val jsKeys: List<String>
        get() = jsMadeKeys(jsMade, jsDeclaredKeys + (jsExpando?.jsKeys ?: listOf()))

    override val jsClassName: String?
        get() = "CssProperty"

    override fun jsGet(key: String): Any? =
        when (key) {
            "registered" -> if ((jsMadeBits0 and (1L shl 0)) != 0L) this.registered else null
            "name" -> this.name
            "cssName" -> this.cssName
            "cssLocalName" -> this.cssLocalName
            "cssValueDescriptor" ->
                if ((jsMadeBits0 and (1L shl 1)) != 0L) this.cssValueDescriptor else null
            "localValueDescriptor" ->
                if ((jsMadeBits0 and (1L shl 2)) != 0L) this.localValueDescriptor else null
            "isStyleProperty" -> this.isStyleProperty
            "key" -> this.key
            "getDefault" -> this.getDefault
            "setNative" -> this.setNative
            "sourceKey" -> this.sourceKey
            "defaultValueKey" -> this.defaultValueKey
            "defaultValue" -> this.defaultValue
            "overrideHandlers" -> this.overrideHandlers
            "register" ->
                jsFunction { __a ->
                    this.register(__a.getOrNull(0))
                    null
                }
            "isSet" -> jsFunction { __a -> this.isSet(__a.getOrNull(0)) }
            else -> jsExpandoGet(this, key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "registered" -> this.registered = jsConvertedBooleanOrNull(value, "registered")
            "name" -> this.name = jsConvertedStringOrNull(value, "name")
            "cssName" -> this.cssName = jsConvertedStringOrNull(value, "cssName")
            "cssLocalName" -> this.cssLocalName = jsConvertedStringOrNull(value, "cssLocalName")
            "cssValueDescriptor" -> this.cssValueDescriptor = value
            "localValueDescriptor" -> this.localValueDescriptor = value
            "isStyleProperty" ->
                this.isStyleProperty = jsConvertedBooleanOrNull(value, "isStyleProperty")
            "key" -> this.key = jsCast(value, JSSymbol::class.java)
            "getDefault" -> this.getDefault = jsCast(value, JSSymbol::class.java)
            "setNative" -> this.setNative = jsCast(value, JSSymbol::class.java)
            "sourceKey" -> this.sourceKey = jsCast(value, JSSymbol::class.java)
            "defaultValueKey" -> this.defaultValueKey = jsCast(value, JSSymbol::class.java)
            "defaultValue" -> this.defaultValue = value
            "overrideHandlers" ->
                this.overrideHandlers = jsUnlessNullish(value) { jsFunction1<Any?, Unit>(it) }
            else -> jsExpandoSet(this, key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "register",
            "isSet",
            "isStyleProperty" -> true
            else -> false
        }
}

@UiThread
open class CssAnimationProperty : JSExpando, JSKeysMade {
    var jsMadeBits0: Long = 0L

    fun jsMadeNote0(bit: Long, key: String) {
        if ((jsMadeBits0 and bit) == 0L) {
            jsMadeBits0 = jsMadeBits0 or bit
            jsMadeNote(this, key)
        }
    }

    override var jsMade: MutableList<String>? = null
    @JvmField var name: String? = null
    @get:JvmName("__get_cssName")
    @set:JvmName("__set_cssName")
    var cssName: String? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 0, "cssName")
        }

    @get:JvmName("__get_cssLocalName")
    @set:JvmName("__set_cssLocalName")
    var cssLocalName: String? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 1, "cssLocalName")
        }

    @get:JvmName("__get_getDefault")
    @set:JvmName("__set_getDefault")
    var getDefault: JSSymbol? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 2, "getDefault")
        }

    @get:JvmName("__get_setNative")
    @set:JvmName("__set_setNative")
    var setNative: JSSymbol? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 3, "setNative")
        }

    @get:JvmName("__get_register")
    @set:JvmName("__set_register")
    var register: ((Any?) -> Unit)? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 4, "register")
        }

    @get:JvmName("__get_keyframe")
    @set:JvmName("__set_keyframe")
    var keyframe: String? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 5, "keyframe")
        }

    @get:JvmName("__get_defaultValueKey")
    @set:JvmName("__set_defaultValueKey")
    var defaultValueKey: JSSymbol? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 6, "defaultValueKey")
        }

    @get:JvmName("__get_key")
    @set:JvmName("__set_key")
    var key: JSSymbol? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 7, "key")
        }

    @get:JvmName("__get_source")
    @set:JvmName("__set_source")
    var source: JSSymbol? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 8, "source")
        }

    @get:JvmName("__get_defaultValue")
    @set:JvmName("__set_defaultValue")
    var defaultValue: Any? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 9, "defaultValue")
        }

    @get:JvmName("__get_isStyleProperty")
    @set:JvmName("__set_isStyleProperty")
    var isStyleProperty: Boolean? = true
        set(value) {
            field = value
            jsMadeNote0(1L shl 10, "isStyleProperty")
        }

    @get:JvmName("__get__valueConverter")
    @set:JvmName("__set__valueConverter")
    var _valueConverter: ((String) -> Any?)? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 11, "_valueConverter")
        }

    constructor(options: Any?) {
        val propertyName: String? = jsConvertedStringOrNull(jsGet(options, "name"))
        this.name = propertyName
        if (jsTruthy(jsConvertedStringOrNull(jsGet(options, "cssName")))) {
            Core_ui_core_properties_index.cssPropertyNames.push(
                (jsConvertedStringOrNull(jsGet(options, "cssName")) ?: "undefined")
            )
        }
        (CssAnimationProperty.properties ?: jsCannotSet(jsToString(propertyName)))[
            jsToString(propertyName)] = this
        if (
            (jsTruthy(jsConvertedStringOrNull(jsGet(options, "cssName"))) &&
                jsConvertedStringOrNull(jsGet(options, "cssName")) != propertyName)
        ) {
            (CssAnimationProperty.properties
                ?: jsCannotSet(jsToString(jsConvertedStringOrNull(jsGet(options, "cssName")))))[
                jsToString(jsConvertedStringOrNull(jsGet(options, "cssName")))] = this
        }
        this._valueConverter =
            jsUnlessNullish(jsGet(options, "valueConverter")) { jsFunction1<String, Any?>(it) }
        val cssLocalName: String? = kotlin.run {
            val __v_5 = jsConvertedStringOrNull(jsGet(options, "cssName"))
            if (jsTruthy(__v_5)) __v_5 else propertyName
        }
        this.cssLocalName = cssLocalName
        val cssName: String = "css:" + jsToString((cssLocalName ?: "undefined"))
        this.cssName = cssName
        val keyframeName: String = "keyframe:" + jsToString(propertyName)
        this.keyframe = keyframeName
        val defaultName: String = "default:" + jsToString(propertyName)
        val defaultValueKey: JSSymbol = jsSymbol(defaultName)
        this.defaultValueKey = defaultValueKey
        this.defaultValue = jsGet(options, "defaultValue")
        val cssValue: JSSymbol = jsSymbol(cssName)
        val styleValue: JSSymbol = jsSymbol("local:${jsToString(propertyName)}")
        val keyframeValue: JSSymbol = jsSymbol(keyframeName)
        val computedValue: JSSymbol =
            jsSymbol("computed-value:" + jsToString(propertyName))
        this.key = computedValue
        val computedSource: JSSymbol =
            jsSymbol("computed-source:" + jsToString(propertyName))
        this.source = computedSource
        this.getDefault = jsSymbol(jsToString(propertyName) + ":getDefault")
        val getDefault: JSSymbol? = this.getDefault
        val setNative: JSSymbol =
            (kotlin.run {
                val __assigned1: JSSymbol = jsSymbol(jsToString(propertyName) + ":setNative")
                this.setNative = __assigned1
                __assigned1
            })
        val eventName: String = jsToString(propertyName) + "Change"
        val property: CssAnimationProperty? = this
        val defaultVal: Any? = this.defaultValue
        val valueConverter: ((String) -> Any?)? = this._valueConverter
        val equalityComparer: ((Any?, Any?) -> Boolean)? =
            jsUnlessNullish(jsGet(options, "equalityComparer")) {
                jsFunction2<Any?, Any?, Boolean>(it)
            }
        val valueChanged: ((Any?, Any?, Any?) -> Unit)? =
            jsUnlessNullish(jsGet(options, "valueChanged")) {
                jsFunction3<Any?, Any?, Any?, Unit>(it)
            }
        val computedValueKey = computedValue.key
        val computedSourceKey = computedSource.key
        val styleValueKey = styleValue.key
        val cssValueKey = cssValue.key
        val defaultValueKeyStr = defaultValueKey.key
        val setNativeKey = setNative.key
        val getDefaultKey = getDefault?.key ?: "undefined"
        val unsetSentinel = Core_ui_core_properties_property_shared.unsetValue
        fun descriptor(
            symbol: JSSymbol,
            propertySource: Double,
            enumerable: Boolean,
            configurable: Boolean,
            getsComputed: Boolean,
        ): Any? {
            val origin: String =
                (if (propertySource == ValueSource.Keyframe) "animation"
                else (if (propertySource == ValueSource.Css) "css" else "script"))
            val symKey = symbol.key
            return kotlin.run {
                val __o_1 = JSObject()
                __o_1["enumerable"] = enumerable
                __o_1["configurable"] = configurable
                __o_1["get"] =
                    (if (getsComputed)
                        JSMethod.nullary { __self ->
                            if (fastSymHas(__self, computedValueKey)) fastSymGet(__self, computedValueKey)
                            else defaultVal
                        }
                    else
                        JSMethod.nullary { __self ->
                            if (fastSymHas(__self, symKey)) fastSymGet(__self, symKey)
                            else if (symKey == defaultValueKeyStr) null
                            else unsetSentinel
                        })
                __o_1["set"] = JSMethod.unary { __this, __a0 ->
                    var boxedValue: Any? = __a0
                    val view: ViewBase? = viewOfStyle(__this)
                    if (view == null) {
                        org.nativescript.kit.Trace.write(
                            "${jsToStringThrowing(boxedValue)} not set to view because \".viewRef\" is cleared",
                            org.nativescript.kit.Trace.categories.Animation,
                            org.nativescript.kit.Trace.messageType.warn,
                        )
                        return@unary null
                    }
                    val oldValue: Any? =
                        if (fastSymHas(__this, computedValueKey)) fastSymGet(__this, computedValueKey)
                        else defaultVal
                    val oldSourceRaw = fastSymGet(__this, computedSourceKey)
                    val oldSource: Double =
                        if (oldSourceRaw is Double) oldSourceRaw else ValueSource.Default
                    val wasSet: Boolean = oldSource != ValueSource.Default
                    val reset: Boolean =
                        Core_ui_core_properties_property_shared.isResetValue(boxedValue) ||
                            jsStrictEquals(boxedValue, "")
                    if (reset) {
                        fastSymSet(__this, symKey, boxedValue)
                        if (oldSource == propertySource) {
                            val localVal =
                                if (fastSymHas(__this, styleValueKey)) fastSymGet(__this, styleValueKey)
                                else unsetSentinel
                            if (!Core_ui_core_properties_property_shared.isResetValue(localVal)) {
                                fastSymSet(__this, computedSourceKey, ValueSource.Local)
                                fastSymSet(__this, computedValueKey, localVal)
                            } else {
                                val cssVal =
                                    if (fastSymHas(__this, cssValueKey)) fastSymGet(__this, cssValueKey)
                                    else unsetSentinel
                                if (!Core_ui_core_properties_property_shared.isResetValue(cssVal)) {
                                    fastSymSet(__this, computedSourceKey, ValueSource.Css)
                                    fastSymSet(__this, computedValueKey, cssVal)
                                } else {
                                    fastSymDelete(__this, computedSourceKey)
                                    fastSymDelete(__this, computedValueKey)
                                }
                            }
                        }
                    } else {
                        if (valueConverter != null && boxedValue is String) {
                            boxedValue = valueConverter(boxedValue)
                        }
                        fastSymSet(__this, symKey, boxedValue)
                        if (oldSource <= propertySource) {
                            fastSymSet(__this, computedSourceKey, propertySource)
                            fastSymSet(__this, computedValueKey, boxedValue)
                        }
                    }
                    if (propertySource == ValueSource.Local) {
                        if (__this is Style) {
                            __this._localValueVersion = (__this._localValueVersion ?: 0.0) + 1.0
                        } else {
                            jsSet(__this, "_localValueVersion", jsToNumber(jsGet(__this, "_localValueVersion")) + 1.0)
                        }
                    }
                    val value: Any? =
                        if (fastSymHas(__this, computedValueKey)) fastSymGet(__this, computedValueKey)
                        else defaultVal
                    val sourceRaw = fastSymGet(__this, computedSourceKey)
                    val source: Double =
                        if (sourceRaw is Double) sourceRaw else ValueSource.Default
                    val isSet: Boolean = source != ValueSource.Default
                    val computedValueChanged: Boolean =
                        !jsStrictEquals(oldValue, value) &&
                            (equalityComparer == null || !equalityComparer(oldValue, value))
                    if (computedValueChanged && valueChanged != null) {
                        valueChanged(__this, oldValue, value)
                    }
                    if (
                        (computedValueChanged || isSet != wasSet) &&
                            JSPrototypes.hasHandler(view, setNativeKey)
                    ) {
                        if (jsTruthy(view._suspendNativeUpdatesCount)) {
                            view._suspendedUpdates?.set(propertyName ?: "undefined", property)
                        } else {
                            if (isSet) {
                                if (!wasSet && !fastSymHas(__this, defaultValueKeyStr)) {
                                    fastSymSet(
                                        __this,
                                        defaultValueKeyStr,
                                        JSPrototypes.invokeNative0(view, getDefaultKey, defaultVal),
                                    )
                                }
                                JSPrototypes.invokeNative1(view, setNativeKey, value)
                            } else if (wasSet) {
                                if (fastSymHas(__this, defaultValueKeyStr)) {
                                    JSPrototypes.invokeNative1(view, setNativeKey, fastSymGet(__this, defaultValueKeyStr))
                                } else {
                                    JSPrototypes.invokeNative1(view, setNativeKey, defaultVal)
                                }
                            }
                        }
                    }
                    if (computedValueChanged && hasListenersFast(__this, eventName)) {
                        jsCallMethod(
                            __this,
                            "notify",
                            jsObjectOf(
                                "object" to __this,
                                "eventName" to eventName,
                                "propertyName" to propertyName,
                                "value" to value,
                                "oldValue" to oldValue,
                                "origin" to origin,
                            ),
                        )
                    }
                    null
                }
                __o_1
            }
        }
        val defaultPropertyDescriptor: Any? =
            descriptor(defaultValueKey, ValueSource.Default, false, false, false)
        val cssPropertyDescriptor: Any? =
            descriptor(cssValue, ValueSource.Css, false, false, false)
        val stylePropertyDescriptor: Any? =
            descriptor(styleValue, ValueSource.Local, true, true, true)
        jsSet(
            stylePropertyDescriptor,
            "set",
            Core_ui_core_properties_index.localCssExpressionSetter(
                cssLocalName,
                kotlin.run {
                    val __f = jsGet(stylePropertyDescriptor, "set")
                    jsAs<(Any?, Any?) -> Unit>(jsThisFunction(__f, 2, false))
                },
            ),
        )
        val keyframePropertyDescriptor: Any? =
            descriptor(keyframeValue, ValueSource.Keyframe, false, false, false)
        jsSet(Core_ui_core_properties_index.symbolPropertyMap, computedValue.key, this)
        Core_ui_core_properties_index.fastSymbolPropertyMap[computedValue.key] = this
        jsSet(
            Core_ui_core_properties_index.cssSymbolPropertyMap,
            computedValue.key,
            this,
        )
        Core_ui_core_properties_index.fastCssSymbolPropertyMap[computedValue.key] = this
        this.register = { cls: Any? ->
            jsSet(
                jsGet(cls, "prototype"),
                computedValue.key,
                jsGet(options, "defaultValue"),
            )
            jsSet(jsGet(cls, "prototype"), computedSource.key, ValueSource.Default)
            jsSet(
                jsGet(cls, "prototype"),
                cssValue.key,
                Core_ui_core_properties_property_shared.unsetValue,
            )
            jsSet(
                jsGet(cls, "prototype"),
                styleValue.key,
                Core_ui_core_properties_property_shared.unsetValue,
            )
            jsSet(
                jsGet(cls, "prototype"),
                keyframeValue.key,
                Core_ui_core_properties_property_shared.unsetValue,
            )
            jsDefineProperty(
                jsGet(cls, "prototype"),
                defaultName,
                defaultPropertyDescriptor,
            )
            jsDefineProperty(jsGet(cls, "prototype"), cssName, cssPropertyDescriptor)
            jsDefineProperty(
                jsGet(cls, "prototype"),
                jsToString(propertyName),
                stylePropertyDescriptor,
            )
            if (
                (jsTruthy(jsConvertedStringOrNull(jsGet(options, "cssName"))) &&
                    jsConvertedStringOrNull(jsGet(options, "cssName")) !=
                        jsConvertedStringOrNull(jsGet(options, "name")))
            ) {
                jsDefineProperty(
                    jsGet(cls, "prototype"),
                    jsToString(jsConvertedStringOrNull(jsGet(options, "cssName"))),
                    stylePropertyDescriptor,
                )
            }
            jsDefineProperty(
                jsGet(cls, "prototype"),
                keyframeName,
                keyframePropertyDescriptor,
            )
        }
    }

    open fun _initDefaultNativeValue(target: Any?) {
        val view: ViewBase? =
            (jsUnchecked<JSWeakRef<ViewBase>>(jsJavaArgument(jsGet(target, "viewRef")))
                    ?: jsCannotRead("get"))
                .get()
        if (!jsTruthy(view)) {
            org.nativescript.kit.Trace.write(
                "_initDefaultNativeValue not executed to view because \".viewRef\" is cleared",
                org.nativescript.kit.Trace.categories.Animation,
                org.nativescript.kit.Trace.messageType.warn,
            )
            return
        }
        val defaultValueKey: JSSymbol? = this.defaultValueKey
        if (!(jsHasKey(target, (defaultValueKey?.key ?: "undefined")))) {
            val getDefault: JSSymbol? = this.getDefault
            jsSet(
                target,
                (defaultValueKey?.key ?: "undefined"),
                (if (jsTruthy(jsGet(view, (getDefault?.key ?: "undefined"))))
                    jsCallMethod(view, (getDefault?.key ?: "undefined"))
                else this.defaultValue),
            )
        }
    }

    open fun isSet(instance: Any?): Boolean {
        val raw = fastSymGet(instance, (this.source?.key ?: "undefined"))
        return raw is Double && raw != ValueSource.Default
    }

    override var jsExpando: JSObject? = null
    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(13).also { __k ->
                if (name != null) __k.add("name")
                if ((jsMadeBits0 and (1L shl 0)) != 0L) __k.add("cssName")
                if ((jsMadeBits0 and (1L shl 1)) != 0L) __k.add("cssLocalName")
                if ((jsMadeBits0 and (1L shl 2)) != 0L) __k.add("getDefault")
                if ((jsMadeBits0 and (1L shl 3)) != 0L) __k.add("setNative")
                if ((jsMadeBits0 and (1L shl 4)) != 0L) __k.add("register")
                if ((jsMadeBits0 and (1L shl 5)) != 0L) __k.add("keyframe")
                if ((jsMadeBits0 and (1L shl 6)) != 0L) __k.add("defaultValueKey")
                if ((jsMadeBits0 and (1L shl 7)) != 0L) __k.add("key")
                if ((jsMadeBits0 and (1L shl 8)) != 0L) __k.add("source")
                if ((jsMadeBits0 and (1L shl 9)) != 0L) __k.add("defaultValue")
                if ((jsMadeBits0 and (1L shl 10)) != 0L) __k.add("isStyleProperty")
                if ((jsMadeBits0 and (1L shl 11)) != 0L) __k.add("_valueConverter")
            }

    override val jsKeys: List<String>
        get() = jsMadeKeys(jsMade, jsDeclaredKeys + (jsExpando?.jsKeys ?: listOf()))

    override val jsClassName: String?
        get() = "CssAnimationProperty"

    override fun jsGet(key: String): Any? =
        when (key) {
            "name" -> this.name
            "cssName" -> if ((jsMadeBits0 and (1L shl 0)) != 0L) this.cssName else null
            "cssLocalName" -> if ((jsMadeBits0 and (1L shl 1)) != 0L) this.cssLocalName else null
            "getDefault" -> if ((jsMadeBits0 and (1L shl 2)) != 0L) this.getDefault else null
            "setNative" -> if ((jsMadeBits0 and (1L shl 3)) != 0L) this.setNative else null
            "register" -> if ((jsMadeBits0 and (1L shl 4)) != 0L) this.register else null
            "keyframe" -> if ((jsMadeBits0 and (1L shl 5)) != 0L) this.keyframe else null
            "defaultValueKey" ->
                if ((jsMadeBits0 and (1L shl 6)) != 0L) this.defaultValueKey else null
            "key" -> if ((jsMadeBits0 and (1L shl 7)) != 0L) this.key else null
            "source" -> if ((jsMadeBits0 and (1L shl 8)) != 0L) this.source else null
            "defaultValue" -> if ((jsMadeBits0 and (1L shl 9)) != 0L) this.defaultValue else null
            "isStyleProperty" -> this.isStyleProperty
            "_valueConverter" ->
                if ((jsMadeBits0 and (1L shl 11)) != 0L) this._valueConverter else null
            "_initDefaultNativeValue" ->
                jsFunction { __a ->
                    this._initDefaultNativeValue(__a.getOrNull(0))
                    null
                }
            "isSet" -> jsFunction { __a -> this.isSet(__a.getOrNull(0)) }
            else -> jsExpandoGet(this, key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "name" -> this.name = jsConvertedStringOrNull(value, "name")
            "cssName" -> this.cssName = jsConvertedStringOrNull(value, "cssName")
            "cssLocalName" -> this.cssLocalName = jsConvertedStringOrNull(value, "cssLocalName")
            "getDefault" -> this.getDefault = jsCast(value, JSSymbol::class.java)
            "setNative" -> this.setNative = jsCast(value, JSSymbol::class.java)
            "register" -> this.register = jsUnlessNullish(value) { jsFunction1<Any?, Unit>(it) }
            "keyframe" -> this.keyframe = jsConvertedStringOrNull(value, "keyframe")
            "defaultValueKey" -> this.defaultValueKey = jsCast(value, JSSymbol::class.java)
            "key" -> this.key = jsCast(value, JSSymbol::class.java)
            "source" -> this.source = jsCast(value, JSSymbol::class.java)
            "defaultValue" -> this.defaultValue = value
            "isStyleProperty" ->
                this.isStyleProperty = jsConvertedBooleanOrNull(value, "isStyleProperty")
            "_valueConverter" ->
                this._valueConverter = jsUnlessNullish(value) { jsFunction1<String, Any?>(it) }
            else -> jsExpandoSet(this, key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "_initDefaultNativeValue",
            "isSet",
            "isStyleProperty" -> true
            else -> false
        }

    companion object {
        var properties: JSRecord<CssAnimationProperty>? = JSRecord<CssAnimationProperty>()

        fun _getByCssName(name: String?): CssAnimationProperty? {
            return (this.properties
                ?: jsCannotRead(jsToString((name ?: "undefined"))))[
                jsToString((name ?: "undefined"))]
        }

        fun _getPropertyNames(): JSArray<String>? {
            return (CssAnimationProperty.properties ?: jsObjectRequired()).keys
        }
    }
}

@UiThread
open class InheritedCssProperty : CssProperty {
    @get:JvmName("__get_setInheritedValue")
    @set:JvmName("__set_setInheritedValue")
    var setInheritedValue: Any? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 4, "setInheritedValue")
        }

    constructor(options: Any?) : super(options) {
        lateinit var setDefaultFunc: (Any?, Any?) -> Unit
        var setInheritedFunc: Any? = null
        val propertyName: String? = jsConvertedStringOrNull(jsGet(options, "name"))
        val key: JSSymbol? = this.key
        val sourceKey: JSSymbol? = this.sourceKey
        val getDefault: JSSymbol? = this.getDefault
        val setNative: JSSymbol? = this.setNative
        val defaultValueKey: JSSymbol? = this.defaultValueKey
        val cssLocalName: String? = this.cssLocalName
        val eventName: String = jsToString(propertyName) + "Change"
        val defaultValue: Any? = jsGet(options, "defaultValue")
        var affectsLayout: Boolean? =
            jsConvertedBooleanOrNull(jsGet(options, "affectsLayout"))
        var equalityComparer: ((Any?, Any?) -> Boolean)? =
            jsUnlessNullish(jsGet(options, "equalityComparer")) {
                jsFunction2<Any?, Any?, Boolean>(it)
            }
        var valueChanged: ((Any?, Any?, Any?) -> Unit)? =
            jsUnlessNullish(jsGet(options, "valueChanged")) {
                jsFunction3<Any?, Any?, Any?, Unit>(it)
            }
        var valueConverter: ((String) -> Any?)? =
            jsUnlessNullish(jsGet(options, "valueConverter")) { jsFunction1<String, Any?>(it) }
        var overrideConverter: Boolean = false
        val property: InheritedCssProperty? = this
        this.overrideHandlers = { options: Any? ->
            if (
                jsTypeof(
                    jsUnlessNullish(jsGet(options, "equalityComparer")) {
                        jsFunction2<Any?, Any?, Boolean>(it)
                    }
                ) != "undefined"
            ) {
                equalityComparer =
                    jsUnlessNullish(jsGet(options, "equalityComparer")) {
                        jsFunction2<Any?, Any?, Boolean>(it)
                    }
            }
            if (
                jsTypeof(jsConvertedBooleanOrNull(jsGet(options, "affectsLayout"))) != "undefined"
            ) {
                affectsLayout =
                    jsConvertedBooleanOrNull(jsGet(options, "affectsLayout"))
            }
            if (
                jsTypeof(
                    jsUnlessNullish(jsGet(options, "valueChanged")) {
                        jsFunction3<Any?, Any?, Any?, Unit>(it)
                    }
                ) != "undefined"
            ) {
                valueChanged =
                    jsUnlessNullish(jsGet(options, "valueChanged")) {
                        jsFunction3<Any?, Any?, Any?, Unit>(it)
                    }
            }
            if (
                jsTypeof(
                    jsUnlessNullish(jsGet(options, "valueConverter")) {
                        jsFunction1<String, Any?>(it)
                    }
                ) != "undefined"
            ) {
                valueConverter =
                    jsUnlessNullish(jsGet(options, "valueConverter")) {
                        jsFunction1<String, Any?>(it)
                    }
                overrideConverter = true
            }
        }
        val setFunc: Any? = kotlin.run {
            val __f = { valueSource: Double ->
                val isLocalWrite: Boolean = valueSource == ValueSource.Local
                val origin: String =
                    (if (isLocalWrite) "script"
                    else (if (valueSource == ValueSource.Css) "css" else "inherited"))
                JSMethod.unary { __self, __a0 ->
                    val __this: Any? = __self
                    var boxedValue: Any? = __a0
                    val view: ViewBase? = viewOfStyle(__this)
                    if (view == null) {
                        org.nativescript.kit.Trace.write(
                            "${jsToStringThrowing(boxedValue)} not set to view's property because \".viewRef\" is cleared",
                            org.nativescript.kit.Trace.categories.Style,
                            org.nativescript.kit.Trace.messageType.warn,
                        )
                        return@unary null
                    }
                    var reset: Boolean =
                        Core_ui_core_properties_property_shared.isResetValue(boxedValue) ||
                            jsStrictEquals(boxedValue, "")
                    var newValueSource: Double = valueSource
                    if (reset && isLocalWrite) {
                        val cssValue: Any? =
                            Core_ui_core_properties_index.cascadedCssValue(view, cssLocalName)
                        if (!jsStrictEquals(cssValue, null)) {
                            boxedValue = cssValue
                            newValueSource = ValueSource.Css
                            reset = false
                        }
                    }
                    val sourceKeyStr = sourceKey?.key ?: "undefined"
                    val currentSourceRaw = fastSymGet(__this, sourceKeyStr)
                    val currentValueSource: Double =
                        if (currentSourceRaw is Double) currentSourceRaw else ValueSource.Default
                    if (reset) {
                        if (
                            valueSource == ValueSource.Css &&
                                currentValueSource == ValueSource.Local
                        ) {
                            return@unary null
                        }
                    } else {
                        if (currentValueSource > valueSource) {
                            return@unary null
                        }
                    }
                    val keyStr = key?.key ?: "undefined"
                    val oldValue: Any? =
                        if (fastSymHas(__this, keyStr)) fastSymGet(__this, keyStr) else defaultValue
                    val value: Any?
                    var unsetNativeValue: Boolean = false
                    if (reset) {
                        val parentStyle: Style? = view.parent?.style
                        val parentSource =
                            if (parentStyle != null) fastSymGet(parentStyle, sourceKeyStr) else null
                        if (
                            !jsStrictEquals(boxedValue, "initial") &&
                                parentStyle != null &&
                                parentSource is Double &&
                                parentSource > ValueSource.Default
                        ) {
                            value =
                                if (fastSymHas(parentStyle, keyStr)) fastSymGet(parentStyle, keyStr)
                                else jsGet(parentStyle, jsToString(propertyName))
                            fastSymSet(__this, sourceKeyStr, ValueSource.Inherited)
                            fastSymSet(__this, keyStr, value)
                        } else {
                            value = defaultValue
                            fastSymDelete(__this, sourceKeyStr)
                            fastSymDelete(__this, keyStr)
                            unsetNativeValue = true
                        }
                    } else {
                        val conv = valueConverter
                        value = if (conv != null && boxedValue is String) conv(boxedValue) else boxedValue
                        fastSymSet(__this, sourceKeyStr, newValueSource)
                        fastSymSet(__this, keyStr, value)
                    }
                    if (isLocalWrite) {
                        if (__this is Style) {
                            __this._localValueVersion = (__this._localValueVersion ?: 0.0) + 1.0
                        } else {
                            jsSet(__this, "_localValueVersion", jsToNumber(jsGet(__this, "_localValueVersion")) + 1.0)
                        }
                    }
                    val eq = equalityComparer
                    val changed: Boolean =
                        if (eq != null) !eq(oldValue, value) else !jsStrictEquals(oldValue, value)
                    if (changed) {
                        valueChanged?.invoke(__this, oldValue, value)
                        val setNativeKey = setNative?.key ?: "undefined"
                        val defaultValueKeyStr = defaultValueKey?.key ?: "undefined"
                        if (JSPrototypes.hasHandler(view, setNativeKey)) {
                            if (jsTruthy(view._suspendNativeUpdatesCount)) {
                                view._suspendedUpdates?.set(propertyName ?: "undefined", property)
                            } else if (unsetNativeValue) {
                                if (fastSymHas(__this, defaultValueKeyStr)) {
                                    JSPrototypes.invokeNative1(view, setNativeKey, fastSymGet(__this, defaultValueKeyStr))
                                    fastSymDelete(__this, defaultValueKeyStr)
                                } else {
                                    JSPrototypes.invokeNative1(view, setNativeKey, defaultValue)
                                }
                            } else {
                                if (!fastSymHas(__this, defaultValueKeyStr)) {
                                    fastSymSet(
                                        __this,
                                        defaultValueKeyStr,
                                        JSPrototypes.invokeNative0(view, getDefault?.key ?: "undefined", defaultValue),
                                    )
                                }
                                JSPrototypes.invokeNative1(view, setNativeKey, value)
                            }
                        }
                        if (hasListenersFast(__this, eventName)) {
                            jsCallMethod(
                                __this,
                                "notify",
                                jsObjectOf(
                                    "object" to __this,
                                    "eventName" to eventName,
                                    "propertyName" to propertyName,
                                    "value" to value,
                                    "oldValue" to oldValue,
                                    "origin" to origin,
                                ),
                            )
                        }
                        if (affectsLayout == true) {
                            view.requestLayout()
                        }
                        view.eachChild({ child: ViewBase ->
                            val childStyle: Style = child.style ?: return@eachChild true
                            val childSourceRaw = fastSymGet(childStyle, sourceKeyStr)
                            val childValueSource: Double =
                                if (childSourceRaw is Double) childSourceRaw else ValueSource.Default
                            if (reset) {
                                if (childValueSource == ValueSource.Inherited) {
                                    setDefaultFunc(
                                        childStyle,
                                        Core_ui_core_properties_property_shared.unsetValue,
                                    )
                                }
                            } else {
                                if (childValueSource <= ValueSource.Inherited) {
                                    val inhFn = setInheritedFunc
                                    if (inhFn is JSMethod) inhFn.invoke1(childStyle, value)
                                    else jsCallMethod(inhFn, "call", childStyle, value)
                                }
                            }
                            true
                        })
                    }
                }
            };
            { __u0: Any? -> __f(jsConvertedNumberOrZero(__u0)) }
        }
        setDefaultFunc = kotlin.run {
            val __f = jsCall(setFunc, ValueSource.Default)
            jsAs<(Any?, Any?) -> Unit>(jsThisFunction(__f, 2))
        }
        setInheritedFunc = jsCall(setFunc, ValueSource.Inherited)
        this.setInheritedValue = setInheritedFunc
        jsSet(this.cssValueDescriptor, "set", jsCall(setFunc, ValueSource.Css))
        jsSet(
            this.localValueDescriptor,
            "set",
            Core_ui_core_properties_index.localCssExpressionSetter(
                kotlin.run {
                    val __v_8 = jsConvertedStringOrNull(jsGet(options, "cssName"))
                    if (jsTruthy(__v_8)) __v_8 else (propertyName ?: "undefined")
                },
                kotlin.run {
                    val __f = jsCall(setFunc, ValueSource.Local)
                    jsAs<(Any?, Any?) -> Unit>(jsThisFunction(__f, 2))
                },
            ),
        )
        Core_ui_core_properties_index.inheritableCssProperties.push(this)
    }

    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(5).also { __k ->
                __k.addAll(super.jsDeclaredKeys)
                if ((jsMadeBits0 and (1L shl 4)) != 0L) __k.add("setInheritedValue")
            }

    override val jsClassName: String?
        get() = "InheritedCssProperty"

    override fun jsGet(key: String): Any? =
        when (key) {
            "setInheritedValue" ->
                if ((jsMadeBits0 and (1L shl 4)) != 0L) this.setInheritedValue else null
            else -> super.jsGet(key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "setInheritedValue" -> this.setInheritedValue = value
            else -> super.jsSet(key, value)
        }
    }
}

@UiThread
open class ShorthandProperty : JSExpando, JSKeysMade {
    var jsMadeBits0: Long = 0L

    fun jsMadeNote0(bit: Long, key: String) {
        if ((jsMadeBits0 and bit) == 0L) {
            jsMadeBits0 = jsMadeBits0 or bit
            jsMadeNote(this, key)
        }
    }

    override var jsMade: MutableList<String>? = null
    @get:JvmName("__get_registered")
    @set:JvmName("__set_registered")
    var registered: Boolean? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 0, "registered")
        }

    @JvmField var key: JSSymbol? = null
    @JvmField var name: String? = null
    @JvmField var cssName: String? = null
    @JvmField var cssLocalName: String? = null
    @get:JvmName("__get_cssValueDescriptor")
    @set:JvmName("__set_cssValueDescriptor")
    var cssValueDescriptor: Any? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 1, "cssValueDescriptor")
        }

    @get:JvmName("__get_localValueDescriptor")
    @set:JvmName("__set_localValueDescriptor")
    var localValueDescriptor: Any? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 2, "localValueDescriptor")
        }

    @get:JvmName("__get_sourceKey")
    @set:JvmName("__set_sourceKey")
    var sourceKey: JSSymbol? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 3, "sourceKey")
        }

    constructor(options: Any?) {
        this.name = jsConvertedStringOrNull(jsGet(options, "name"))
        val key: JSSymbol =
            jsSymbol(jsToString((this.name ?: "undefined")) + ":propertyKey")
        this.key = key
        this.cssName =
            "css:${jsToString(jsConvertedStringOrNull(jsGet(options, "cssName")))}"
        this.cssLocalName =
            jsToString(jsConvertedStringOrNull(jsGet(options, "cssName")))
        Core_ui_core_properties_index.cssShorthandConverters.set(
            (jsConvertedStringOrNull(jsGet(options, "cssName")) ?: "undefined"),
            jsFunction1<Any?, JSArray<Pair<Any?, Any?>>>(jsGet(options, "converter")),
        )
        Core_ui_core_properties_index.cssShorthandsVersion += 1.0
        val converter: ((Any?) -> JSArray<Pair<Any?, Any?>>)? =
            jsUnlessNullish(jsGet(options, "converter")) {
                jsFunction1<Any?, JSArray<Pair<Any?, Any?>>>(it)
            }
        val cssLocalName: String? = this.cssLocalName
        fun setLocalValue(__this: Any?, value: Any?) {
            var value: Any? = value
            val view: ViewBase? = viewOfStyle(__this)
            if (view == null) {
                org.nativescript.kit.Trace.write(
                    "setLocalValue not executed to view because \".viewRef\" is cleared",
                    org.nativescript.kit.Trace.categories.Animation,
                    org.nativescript.kit.Trace.messageType.warn,
                )
                return
            }
            val isExpr = Core_ui_core_properties_index.hasCssExpression(value)
            if (isExpr) {
                val pendingLonghands: JSArray<Pair<String, CssPendingSubstitution>>? =
                    Core_ui_core_properties_index._pendingCssShorthandSubstitution(
                        cssLocalName,
                        jsConvertedString(value),
                    )
                if (pendingLonghands != null) {
                    val pending: CssPendingSubstitution? =
                        pendingLonghands.element(0.0)?.second
                    val shorthand: Any? =
                        Core_ui_core_properties_index._substituteCssShorthand(view, pending)
                    view._suspendNativeUpdates(SuspendType.Incremental)
                    try {
                        for (__item1 in pendingLonghands) {
                            Core_ui_core_properties_index._setLocalCssShorthandValue(
                                jsCast(__this, Style::class.java),
                                __item1.first,
                                pending,
                                shorthand,
                            )
                        }
                    } finally {
                        view._resumeNativeUpdates(SuspendType.Incremental)
                    }
                    return
                }
                value =
                    Core_ui_core_properties_index._evaluateCssExpressions(
                        view,
                        cssLocalName,
                        jsConvertedString(value),
                    )
            }
            val pairs = (converter ?: jsNotAFunction("converter"))(value).storage
            view._suspendNativeUpdates(SuspendType.Incremental)
            try {
                var i = 0
                val n = pairs.size
                while (i < n) {
                    val pair = pairs[i]
                    val p = pair.first
                    val pName =
                        when (p) {
                            is CssProperty -> p.name ?: "undefined"
                            is CssAnimationProperty -> p.name ?: "undefined"
                            else -> jsPropertyKey(jsGet(p, "name"))
                        }
                    jsSet(__this, pName, pair.second)
                    i++
                }
            } finally {
                view._resumeNativeUpdates(SuspendType.Incremental)
            }
            val localExprs =
                if (__this is Style) __this._localCssExpressions
                else jsAs<JSMap<String, Any?>?>(jsJavaArgument(jsGet(__this, "_localCssExpressions")))
            if (localExprs != null) {
                val longhands: JSArray<String>? =
                    Core_ui_core_properties_index.getCssShorthandLonghands(cssLocalName)
                if (longhands != null) {
                    val list = longhands.storage
                    var i = 0
                    val n = list.size
                    while (i < n) {
                        Core_ui_core_properties_index.releaseLocalCssExpression(
                            jsCast(__this, Style::class.java),
                            list[i],
                        )
                        i++
                    }
                }
            }
        }
        fun setCssValue(__this: Any?, value: String?) {
            val view: ViewBase? = viewOfStyle(__this)
            if (view == null) {
                org.nativescript.kit.Trace.write(
                    "setCssValue not executed to view because \".viewRef\" is cleared",
                    org.nativescript.kit.Trace.categories.Animation,
                    org.nativescript.kit.Trace.messageType.warn,
                )
                return
            }
            val pairs = (converter ?: jsNotAFunction("converter"))(value).storage
            view._suspendNativeUpdates(SuspendType.Incremental)
            try {
                var i = 0
                val n = pairs.size
                while (i < n) {
                    val pair = pairs[i]
                    val p = pair.first
                    val pCssName =
                        when (p) {
                            is CssProperty -> p.cssName ?: "undefined"
                            is CssAnimationProperty -> p.cssName ?: "undefined"
                            else -> jsPropertyKey(jsGet(p, "cssName"))
                        }
                    jsSet(__this, pCssName, pair.second)
                    i++
                }
            } finally {
                view._resumeNativeUpdates(SuspendType.Incremental)
            }
        }
        this.cssValueDescriptor =
            jsObjectOf(
                "enumerable" to true,
                "configurable" to true,
                "get" to jsGet(options, "getter"),
                "set" to
                    JSMethod(1) { __self, __a ->
                        setCssValue(__self, jsConvertedStringOrNull(__a.getOrNull(0)))
                    },
            )
        this.localValueDescriptor =
            jsObjectOf(
                "enumerable" to true,
                "configurable" to true,
                "get" to jsGet(options, "getter"),
                "set" to JSMethod(1) { __self, __a -> setLocalValue(__self, __a.getOrNull(0)) },
            )
        jsSet(Core_ui_core_properties_index.cssSymbolPropertyMap, key.key, this)
        Core_ui_core_properties_index.fastCssSymbolPropertyMap[key.key] = this
    }

    open fun register(cls: Any?) {
        if (jsTruthy(this.registered)) {
            throw JSException(
                JSError("Property ${jsToString((this.name ?: "undefined"))} already registered.")
            )
        }
        this.registered = true
        jsDefineProperty(
            jsGet(cls, "prototype"),
            jsToString((this.name ?: "undefined")),
            this.localValueDescriptor,
        )
        jsDefineProperty(
            jsGet(cls, "prototype"),
            jsToString((this.cssName ?: "undefined")),
            this.cssValueDescriptor,
        )
        if (this.cssLocalName != this.cssName) {
            jsDefineProperty(
                jsGet(cls, "prototype"),
                jsToString((this.cssLocalName ?: "undefined")),
                this.localValueDescriptor,
            )
        }
    }

    override var jsExpando: JSObject? = null
    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(8).also { __k ->
                if (name != null) __k.add("name")
                if (key != null) __k.add("key")
                if (cssName != null) __k.add("cssName")
                if (cssLocalName != null) __k.add("cssLocalName")
                if ((jsMadeBits0 and (1L shl 0)) != 0L) __k.add("registered")
                if ((jsMadeBits0 and (1L shl 1)) != 0L) __k.add("cssValueDescriptor")
                if ((jsMadeBits0 and (1L shl 2)) != 0L) __k.add("localValueDescriptor")
                if ((jsMadeBits0 and (1L shl 3)) != 0L) __k.add("sourceKey")
            }

    override val jsKeys: List<String>
        get() = jsMadeKeys(jsMade, jsDeclaredKeys + (jsExpando?.jsKeys ?: listOf()))

    override val jsClassName: String?
        get() = "ShorthandProperty"

    override fun jsGet(key: String): Any? =
        when (key) {
            "registered" -> if ((jsMadeBits0 and (1L shl 0)) != 0L) this.registered else null
            "key" -> this.key
            "name" -> this.name
            "cssName" -> this.cssName
            "cssLocalName" -> this.cssLocalName
            "cssValueDescriptor" ->
                if ((jsMadeBits0 and (1L shl 1)) != 0L) this.cssValueDescriptor else null
            "localValueDescriptor" ->
                if ((jsMadeBits0 and (1L shl 2)) != 0L) this.localValueDescriptor else null
            "sourceKey" -> if ((jsMadeBits0 and (1L shl 3)) != 0L) this.sourceKey else null
            "register" ->
                jsFunction { __a ->
                    this.register(__a.getOrNull(0))
                    null
                }
            else -> jsExpandoGet(this, key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "registered" -> this.registered = jsConvertedBooleanOrNull(value, "registered")
            "key" -> this.key = jsCast(value, JSSymbol::class.java)
            "name" -> this.name = jsConvertedStringOrNull(value, "name")
            "cssName" -> this.cssName = jsConvertedStringOrNull(value, "cssName")
            "cssLocalName" -> this.cssLocalName = jsConvertedStringOrNull(value, "cssLocalName")
            "cssValueDescriptor" -> this.cssValueDescriptor = value
            "localValueDescriptor" -> this.localValueDescriptor = value
            "sourceKey" -> this.sourceKey = jsCast(value, JSSymbol::class.java)
            else -> jsExpandoSet(this, key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "register" -> true
            else -> false
        }
}

@UiThread
object Core_ui_core_properties_index {
    @JvmField val cssPropertyNames: JSArray<String> = JSArray<String>()
    @JvmField
    val cssShorthandConverters: JSMap<String, (Any?) -> JSArray<Pair<Any?, Any?>>> =
        JSMap<String, (Any?) -> JSArray<Pair<Any?, Any?>>>()
    @JvmField
    val cssShorthandLonghands: JSMap<String, JSArray<String>> = JSMap<String, JSArray<String>>()
    @JvmField var cssShorthandsVersion: Double = 0.0
    @JvmField var HAS_OWN: Any? = null
    @JvmField val symbolPropertyMap: Any? = jsObjectOf()
    @JvmField val cssSymbolPropertyMap: Any? = jsObjectOf()
    @JvmField val fastSymbolPropertyMap: HashMap<String, Any> = HashMap(64)
    @JvmField val fastCssSymbolPropertyMap: HashMap<String, Any> = HashMap(128)
    @JvmField var CSS_VARIABLE_NAME_RE: JSRegExp? = null
    @JvmField var DIP_RE: JSRegExp? = null
    @JvmField var UNSET_RE: JSRegExp? = null
    @JvmField val UNRESOLVED_VAR: String = "\u0000"
    @JvmField var INFINITY_RE: JSRegExp? = null
    @JvmField var inheritableProperties: JSArray<InheritedProperty> = JSArray<InheritedProperty>()
    @JvmField
    var inheritableCssProperties: JSArray<InheritedCssProperty> = JSArray<InheritedCssProperty>()
    @JvmField var cssValueSourceKeys: JSRecord<JSSymbol>? = null

    /**
     * Whether the style still carries what the cascade last wrote for the property. A `CssProperty`
     * keeps one value: a local value both suppresses the css write and takes the slot, so the style
     * can stop carrying what the cascade recorded. The cascade has to write it again rather than
     * skip it as unchanged.
     */
    fun _isCssValueStillApplied(style: Any?, cssLocalName: String?, value: Any?): Boolean {
        val sourceKey: JSSymbol? =
            (Core_ui_core_properties_index.cssValueSourceKeys
                ?: jsCannotRead(jsToString((cssLocalName ?: "undefined"))))[
                jsToString((cssLocalName ?: "undefined"))]
        if (sourceKey == null) {
            return true
        }
        return jsStrictEquals(
            jsGet(style, (sourceKey?.key ?: "undefined")),
            ((if (Core_ui_core_properties_property_shared.isResetValue(value)) Double.NaN
            else ValueSource.Css)),
        )
    }

    /**
     * What a released local value falls back to: the value the cascade last resolved for the
     * property, or `undefined` when it resolved none.
     */
    fun cascadedCssValue(view: ViewBase?, cssLocalName: String?): Any? {
        val value: Any? =
            (view ?: jsCannotRead("_cssState"))._cssState?._getAppliedPropertyValue(cssLocalName)
        return (if (
            jsStrictEquals(value, "") || Core_ui_core_properties_property_shared.isResetValue(value)
        )
            null
        else value)
    }

    fun print(map: Any?) {
        val symbols: JSArray<JSSymbol>? = jsOwnPropertySymbols(map)
        for (symbol in ((symbols ?: jsObjectRequired()) ?: jsObjectRequired())) {
            val prop: Any? = jsGet(map, symbol.key)
            if (!jsTruthy(jsGet(prop, "registered"))) {
                jsLog(
                    "Property ${jsToStringThrowing(jsGet(prop, "name"))} not Registered!!!!!"
                )
            }
        }
    }

    fun _printUnregisteredProperties() {
        Core_ui_core_properties_index.print(
            Core_ui_core_properties_index.symbolPropertyMap
        )
        Core_ui_core_properties_index.print(
            Core_ui_core_properties_index.cssSymbolPropertyMap
        )
    }

    fun _getProperties(): JSArray<Property>? {
        return jsArrayFrom(
            Core_ui_core_properties_index.getPropertiesFromMap(
                Core_ui_core_properties_index.symbolPropertyMap
            )
        ) {
            jsCastCarried(it, Property::class.java)
        }
    }

    fun _getStyleProperties(): JSArray<CssProperty>? {
        return jsArrayFrom(
            Core_ui_core_properties_index.getPropertiesFromMap(
                Core_ui_core_properties_index.cssSymbolPropertyMap
            )
        ) {
            jsCastCarried(it, CssProperty::class.java)
        }
    }

    fun _isCssPendingSubstitution(value: Any?): Boolean {
        return (value is CssPendingSubstitution)
    }

    /**
     * The longhands a shorthand expands into, probed from its converter on first use - the longhand
     * properties a converter closes over are not initialized yet while the shorthand itself is
     * being registered.
     */
    fun getCssShorthandLonghands(cssName: String?): JSArray<String>? {
        val known: JSArray<String>? =
            Core_ui_core_properties_index.cssShorthandLonghands.get(
                ((cssName ?: "undefined") ?: "undefined")
            )
        if (jsTruthy(known)) {
            return known
        }
        val converter: ((Any?) -> JSArray<Pair<Any?, Any?>>)? =
            Core_ui_core_properties_index.cssShorthandConverters.get(
                ((cssName ?: "undefined") ?: "undefined")
            )
        if (!jsTruthy(converter)) {
            return null
        }
        try {
            val probed: JSArray<Pair<Any?, Any?>>? =
                (converter ?: jsNotAFunction("converter"))(
                    Core_ui_core_properties_property_shared.unsetValue
                )
            if (!jsTruthy(probed?.length)) {
                return null
            }
            val longhands: JSArray<String> = JSArray<String>()
            var i: Double = 0.0
            val length: Double = (probed ?: jsCannotRead("length")).length
            while (i < length) {
                longhands.push(
                    jsConvertedStringOrEmpty(
                        jsGet(
                            ((probed ?: jsCannotRead(js(i))).element(i) ?: jsCannotRead("0")).first,
                            "cssLocalName",
                        )
                    )
                )
                i += 1.0
            }
            Core_ui_core_properties_index.cssShorthandLonghands.set(
                ((cssName ?: "undefined") ?: "undefined"),
                longhands,
            )
            return longhands
        } catch (__e_1: Throwable) {
            val e: Any? = jsCaught(__e_1)
            org.nativescript.kit.Trace.write(
                "Could not determine the longhands of shorthand [${jsToString((cssName ?: "undefined"))}]. ${jsToStringThrowing(e)}",
                org.nativescript.kit.Trace.categories.Style,
                org.nativescript.kit.Trace.messageType.warn,
            )
            return null
        }
    }

    /**
     * One pending-substitution value per longhand of the shorthand, or `undefined` when the
     * longhands cannot be determined.
     */
    fun _pendingCssShorthandSubstitution(
        cssName: String?,
        value: String?,
    ): JSArray<Pair<String, CssPendingSubstitution>>? {
        val longhands: JSArray<String>? =
            Core_ui_core_properties_index.getCssShorthandLonghands(cssName)
        if (!jsTruthy(longhands)) {
            return null
        }
        val pending: CssPendingSubstitution = CssPendingSubstitution(cssName, value)
        val declarations: JSArray<Pair<String, CssPendingSubstitution>> =
            JSArray<Pair<String, CssPendingSubstitution>>()
        var i: Double = 0.0
        val length: Double = (longhands ?: jsCannotRead("length")).length
        while (i < length) {
            declarations.push(
                Pair(((longhands ?: jsCannotRead(js(i))).element(i) ?: "undefined"), pending)
            )
            i += 1.0
        }
        return declarations
    }

    /** Changes whenever a shorthand is registered. */
    fun _getCssShorthandsVersion(): Double {
        return Core_ui_core_properties_index.cssShorthandsVersion
    }

    /** Whether `cssName` is a registered shorthand. */
    fun _isCssShorthand(cssName: String?): Boolean {
        return Core_ui_core_properties_index.cssShorthandConverters.has(
            ((cssName ?: "undefined") ?: "undefined")
        )
    }

    /**
     * Expand a shorthand declaration into its longhand declarations, or `undefined` when the
     * property is not a shorthand, the value still has to be evaluated per view (`var()`/`calc()`),
     * or it does not parse.
     */
    fun _expandCssShorthand(cssName: String?, value: String?): JSArray<Pair<String, Any?>>? {
        val converter: ((Any?) -> JSArray<Pair<Any?, Any?>>)? =
            Core_ui_core_properties_index.cssShorthandConverters.get(
                ((cssName ?: "undefined") ?: "undefined")
            )
        if (!jsTruthy(converter)) {
            return null
        }
        if (
            jsTypeof(value) == "string" &&
                (Core_ui_core_properties_index.isCssVariableExpression(value) ||
                    Core_ui_core_properties_index.isCssCalcExpression(value))
        ) {
            return null
        }
        try {
            val converted: JSArray<Pair<Any?, Any?>>? =
                (converter ?: jsNotAFunction("converter"))(value)
            val expanded: JSArray<Pair<String, Any?>> = JSArray<Pair<String, Any?>>()
            var i: Double = 0.0
            val length: Double = (converted ?: jsCannotRead("length")).length
            while (i < length) {
                expanded.push(
                    jsUnchecked<Pair<String, Any?>>(
                        Pair(
                            jsConvertedStringOrEmpty(
                                jsGet(
                                    ((converted ?: jsCannotRead(js(i))).element(i)
                                            ?: jsCannotRead("0"))
                                        .first,
                                    "cssLocalName",
                                )
                            ),
                            ((converted ?: jsCannotRead(js(i))).element(i) ?: jsCannotRead("1"))
                                .second,
                        )
                    )
                )
                i += 1.0
            }
            return expanded
        } catch (__e_1: Throwable) {
            val e: Any? = jsCaught(__e_1)
            org.nativescript.kit.Trace.write(
                "Failed to expand shorthand [${jsToString((cssName ?: "undefined"))}] with value [${jsToString((value ?: "undefined"))}]. ${jsToStringThrowing(e)}",
                org.nativescript.kit.Trace.categories.Style,
                org.nativescript.kit.Trace.messageType.warn,
            )
            return null
        }
    }

    fun isCssVariable(property: String?): Boolean {
        if (property == null || property.length <= 2 || property[0] != '-' || property[1] != '-') {
            return false
        }
        var i = 2
        val n = property.length
        while (i < n) {
            val c = property[i]
            if (c == ',' || c.isWhitespace()) return false
            i++
        }
        return true
    }

    fun isCssCalcExpression(value: String?): Boolean {
        return value != null && value.contains("calc(")
    }

    fun isCssVariableExpression(value: String?): Boolean {
        return value != null && value.contains("var(--")
    }

    /**
     * Substitute the css-variables in a value.
     *
     * @param reads Collects every variable looked up, with the value the lookup returned.
     */
    fun _evaluateCssVariableExpression(
        view: ViewBase?,
        cssName: String?,
        value: String?,
        reads: JSMap<String, String>? = null,
    ): String {
        if (jsTypeof(value) != "string") {
            return jsConvertedStringOrEmpty(value)
        }
        if (!Core_ui_core_properties_index.isCssVariableExpression(value)) {
            return ((value ?: "undefined") ?: "undefined")
        }
        var output: String =
            jsTrim(((value ?: jsCannotRead("trim")) ?: jsCannotRead("trim")))
        var lastValue: String? = null
        while (lastValue != output) {
            lastValue = output
            val idx: Double = jsLastIndexOf(output, "var(")
            if (idx == -1.0) {
                continue
            }
            val endIdx: Double =
                Core_ui_core_properties_index.findClosingParenthesis(output, idx + 3.0)
            if (endIdx == -1.0) {
                continue
            }
            val body: String = jsSubstring(output, idx + 4.0, endIdx)
            val commaIdx: Double = jsIndexOf(body, ",")
            val cssVariableName: String =
                jsTrim(((if (commaIdx == -1.0) body else jsSubstring(body, 0.0, commaIdx))))
            val fallback: String =
                (if (commaIdx == -1.0) "" else jsTrim(jsSubstring(body, commaIdx + 1.0)))
            var cssVariableValue: String? =
                ((view ?: jsCannotRead("style")).style ?: jsCannotRead("getCssVariable"))
                    .getCssVariable(cssVariableName)
            if (jsTruthy(reads)) {
                (reads ?: jsCannotRead("set")).set(
                    cssVariableName,
                    ((cssVariableValue ?: "undefined") ?: "undefined"),
                )
            }
            if (
                jsTypeof(cssVariableValue) == "string" &&
                    jsTrim(
                        (((cssVariableValue ?: "undefined") ?: jsCannotRead("trim"))
                            ?: jsCannotRead("trim"))
                    ) == "initial"
            ) {
                cssVariableValue = null
            }
            if ((cssVariableValue == null && !fallback.isNullOrEmpty())) {
                cssVariableValue =
                    Core_ui_core_properties_index._evaluateCssVariableExpression(
                        view,
                        cssName,
                        fallback,
                        reads,
                    )
            }
            if (cssVariableValue.isNullOrEmpty() || cssVariableValue == "unset") {
                cssVariableValue = Core_ui_core_properties_index.UNRESOLVED_VAR
            }
            output =
                "${jsSubstring(output, 0.0, idx)}${jsToString((cssVariableValue ?: "undefined"))}${jsSubstring(output, endIdx + 1.0)}"
        }
        return (if (jsIncludes(output, Core_ui_core_properties_index.UNRESOLVED_VAR))
            "unset"
        else output)
    }

    fun findClosingParenthesis(value: String?, openIdx: Double): Double {
        var depth: Double = 0.0
        var i: Double = openIdx
        while (i < (value ?: "undefined").length.toDouble()) {
            val ch: String? = jsCharAtOrNull((value ?: "undefined"), i)
            if (ch == "(") {
                depth += 1.0
            } else if (
                ch == ")" &&
                    kotlin.run {
                        depth -= 1.0
                        depth
                    } == 0.0
            ) {
                return i
            }
            i += 1.0
        }
        return -1.0
    }

    fun _evaluateCssCalcExpression(value: String?): Any? {
        if (jsTypeof(value) != "string") {
            return value
        }
        if (Core_ui_core_properties_index.isCssCalcExpression(value)) {
            return jsCall(
                CorePackages.calc,
                Core_ui_core_properties_index._replaceKeywordsWithValues(
                    Core_ui_core_properties_index._replaceDip(value)
                ),
            )
        } else {
            return value
        }
    }

    fun _replaceDip(value: String?): String {
        return jsReplace(
            ((value ?: jsCannotRead("replace")) ?: jsCannotRead("replace")),
            (Core_ui_core_properties_index.DIP_RE ?: jsObjectRequired()),
            "\$1",
        )
    }

    fun _replaceKeywordsWithValues(value: String?): String {
        var cssValue: String? = value
        if (
            jsIncludes(
                (((cssValue ?: "undefined") ?: jsCannotRead("includes"))
                    ?: jsCannotRead("includes")),
                "unset",
            )
        ) {
            cssValue =
                jsReplace(
                    (((cssValue ?: "undefined") ?: jsCannotRead("replace"))
                        ?: jsCannotRead("replace")),
                    (Core_ui_core_properties_index.UNSET_RE ?: jsObjectRequired()),
                    "0",
                )
        }
        if (
            jsIncludes(
                (((cssValue ?: "undefined") ?: jsCannotRead("includes"))
                    ?: jsCannotRead("includes")),
                "infinity",
            )
        ) {
            cssValue =
                jsReplace(
                    (((cssValue ?: "undefined") ?: jsCannotRead("replace"))
                        ?: jsCannotRead("replace")),
                    (Core_ui_core_properties_index.INFINITY_RE ?: jsObjectRequired()),
                    "999999",
                )
        }
        return ((cssValue ?: "undefined") ?: "undefined")
    }

    fun hasCssExpression(value: Any?): Boolean {
        return value is String && (value.contains("var(--") || value.contains("calc("))
    }

    /**
     * Evaluate the css-variable and css-calc expressions of a value against the view, or
     * `unsetValue` when they do not resolve.
     */
    fun _evaluateCssExpressions(
        view: ViewBase?,
        property: String?,
        value: String?,
        reads: JSMap<String, String>? = null,
    ): Any? {
        val newValue: String =
            Core_ui_core_properties_index._evaluateCssVariableExpression(
                view,
                property,
                value,
                reads,
            )
        if (newValue == "unset") {
            return Core_ui_core_properties_property_shared.unsetValue
        }
        try {
            return Core_ui_core_properties_index._evaluateCssCalcExpression(newValue)
        } catch (__e_1: Throwable) {
            val e: Any? = jsCaught(__e_1)
            org.nativescript.kit.Trace.write(
                "Failed to evaluate css-calc for property [${jsToString((property ?: "undefined"))}] for expression [${newValue}] to ${jsToStringThrowing(view)}. ${jsToStringThrowing(jsGet(e, "stack"))}",
                org.nativescript.kit.Trace.categories.Error,
                org.nativescript.kit.Trace.messageType.error,
            )
            return Core_ui_core_properties_property_shared.unsetValue
        }
    }

    @JvmField var NO_LONGHAND_VALUES: JSRecord<Any?>? = null

    fun expandSubstitutedShorthand(
        view: ViewBase?,
        shorthand: String?,
        substituted: Any?,
    ): JSRecord<Any?>? {
        if (
            jsStrictEquals(substituted, Core_ui_core_properties_property_shared.unsetValue)
        ) {
            return Core_ui_core_properties_index.NO_LONGHAND_VALUES
        }
        val expanded: JSArray<Pair<String, Any?>>? =
            Core_ui_core_properties_index._expandCssShorthand(
                shorthand,
                jsConvertedString(substituted),
            )
        if (!jsTruthy(expanded)) {
            org.nativescript.kit.Trace.write(
                "Failed to expand shorthand [${jsToString((shorthand ?: "undefined"))}] resolved to [${jsToStringThrowing(substituted)}] for ${jsToStringThrowing(view)}.",
                org.nativescript.kit.Trace.categories.Style,
                org.nativescript.kit.Trace.messageType.warn,
            )
            return Core_ui_core_properties_index.NO_LONGHAND_VALUES
        }
        val values: JSRecord<Any?> = JSRecord<Any?>()
        var i: Double = 0.0
        val length: Double = (expanded ?: jsCannotRead("length")).length
        while (i < length) {
            values[
                ((expanded ?: jsCannotRead(js(i))).element(i) ?: jsCannotRead("0")).first] =
                ((expanded ?: jsCannotRead(js(i))).element(i) ?: jsCannotRead("1")).second
            i += 1.0
        }
        return values
    }

    fun cssVariablesUnchanged(view: ViewBase?, reads: Any?): Boolean {
        kotlin.run {
            val __it1 = jsIteratorOf(reads)
            try {
                while (__it1.jsAdvance()) {
                    val name: String? = jsConvertedStringOrEmpty(jsField(__it1.jsCurrent, "0"))
                    val value: String? = jsConvertedStringOrEmpty(jsField(__it1.jsCurrent, "1"))
                    kotlin.run {
                        if (
                            ((view ?: jsCannotRead("style")).style
                                    ?: jsCannotRead("getCssVariable"))
                                .getCssVariable(name) != value
                        ) {
                            return false
                        }
                    }
                }
            } catch (__thrown: Throwable) {
                __it1.jsClose()
                throw __thrown
            } finally {
                __it1.jsCloseChecked()
            }
        }
        return true
    }

    /**
     * Evaluate a pending-substitution shorthand against the view and parse it; a value that does
     * not survive evaluation expands to no longhands.
     */
    fun _substituteCssShorthand(view: ViewBase?, pending: CssPendingSubstitution?): Any? {
        val reads: Any? = JSMap<Any?, Any?>()
        val substituted: Any? =
            Core_ui_core_properties_index._evaluateCssExpressions(
                view,
                (pending ?: jsCannotRead("shorthand")).shorthand,
                (pending ?: jsCannotRead("value")).value,
                jsAs<JSMap<String, String>?>(jsJavaArgument(reads)),
            )
        return jsObjectOf(
            "substituted" to substituted,
            "values" to
                Core_ui_core_properties_index.expandSubstitutedShorthand(
                    view,
                    (pending ?: jsCannotRead("shorthand")).shorthand,
                    substituted,
                ),
            "reads" to reads,
        )
    }

    /** The longhand values a pending-substitution shorthand expands to against the view. */
    fun _expandPendingCssShorthand(
        view: ViewBase?,
        pending: CssPendingSubstitution?,
    ): JSRecord<Any?>? {
        return Core_ui_core_properties_index.expandSubstitutedShorthand(
            view,
            (pending ?: jsCannotRead("shorthand")).shorthand,
            Core_ui_core_properties_index._evaluateCssExpressions(
                view,
                (pending ?: jsCannotRead("shorthand")).shorthand,
                (pending ?: jsCannotRead("value")).value,
            ),
        )
    }

    @JvmField
    val localCssValueSetters: JSMap<String, (Style, Any?) -> Unit> =
        JSMap<String, (Style, Any?) -> Unit>()

    fun keepLocalCssExpression(style: Style?, cssName: String?, expression: Any?) {
        if (
            !jsTruthy((style ?: jsCannotRead("_localCssExpressions"))._localCssExpressions)
        ) {
            (style ?: jsCannotSet("_localCssExpressions"))._localCssExpressions =
                JSMap<String, Any?>()
        }
        ((style ?: jsCannotRead("_localCssExpressions"))._localCssExpressions
                ?: jsCannotRead("set"))
            .set(((cssName ?: "undefined") ?: "undefined"), expression)
    }

    fun releaseLocalCssExpression(style: Style?, cssName: String?) {
        val expressions: JSMap<String, Any?>? =
            (style ?: jsCannotRead("_localCssExpressions"))._localCssExpressions
        if (
            (jsTruthy(expressions) &&
                (expressions ?: jsCannotRead("delete")).delete(
                    ((cssName ?: "undefined") ?: "undefined")
                )) && (expressions ?: jsCannotRead("size")).size == 0.0
        ) {
            (style ?: jsCannotSet("_localCssExpressions"))._localCssExpressions = null
        }
    }

    fun releaseIfKept(style: Style?, cssName: String?, expression: Any?) {
        if (
            jsStrictEquals(
                (style ?: jsCannotRead("_localCssExpressions"))
                    ._localCssExpressions
                    ?.get(((cssName ?: "undefined") ?: "undefined")),
                expression,
            )
        ) {
            Core_ui_core_properties_index.releaseLocalCssExpression(style, cssName)
        }
    }

    fun writeLocalCssExpression(style: Style?, cssName: String?, expression: Any?, value: Any?) {
        val set: ((Style, Any?) -> Unit)? =
            Core_ui_core_properties_index.localCssValueSetters.get(
                ((cssName ?: "undefined") ?: "undefined")
            )
        val previous: Any? =
            (style ?: jsCannotRead("_localCssExpressions"))
                ._localCssExpressions
                ?.get(((cssName ?: "undefined") ?: "undefined"))
        Core_ui_core_properties_index.keepLocalCssExpression(
            style,
            cssName,
            expression,
        )
        val version: Double? =
            (style ?: jsCannotRead("_localValueVersion"))._localValueVersion
        try {
            (set ?: jsCannotRead("call"))((style ?: jsObjectRequired()), value)
            return
        } catch (__e_1: Throwable) {
            val e: Any? = jsCaught(__e_1)
            val rejected: Boolean =
                (style ?: jsCannotRead("_localValueVersion"))._localValueVersion == version
            if (
                !rejected ||
                    !jsTruthy(jsConvertedNumberOrNull(jsGet(jsGet(expression, "reads"), "size")))
            ) {
                if ((rejected && jsTruthy(previous))) {
                    Core_ui_core_properties_index.keepLocalCssExpression(
                        style,
                        cssName,
                        previous,
                    )
                } else {
                    Core_ui_core_properties_index.releaseIfKept(
                        style,
                        cssName,
                        expression,
                    )
                }
                throw JSException(e)
            }
            org.nativescript.kit.Trace.write(
                "Property [${jsToString((cssName ?: "undefined"))}] rejected [${jsToStringThrowing(value)}], substituted from [${jsToStringThrowing(jsGet(expression, "specified"))}], and is unset until its variables change. ${jsToStringThrowing(e)}",
                org.nativescript.kit.Trace.categories.Style,
                org.nativescript.kit.Trace.messageType.warn,
            )
        }
        try {
            (set ?: jsCannotRead("call"))(
                (style ?: jsObjectRequired()),
                Core_ui_core_properties_property_shared.unsetValue,
            )
        } catch (__e_2: Throwable) {
            val e: Any? = jsCaught(__e_2)
            Core_ui_core_properties_index.releaseIfKept(style, cssName, expression)
            throw JSException(e)
        }
    }

    fun localCssExpressionSetter(cssName: String?, set: (Any?, Any?) -> Unit): Any? {
        val cssKey = cssName ?: "undefined"
        Core_ui_core_properties_index.localCssValueSetters.set(
            cssKey,
            jsUnchecked<(Style, Any?) -> Unit>(set),
        )
        return JSMethod.unary { __self, __a0 ->
            val __this: Any? = __self
            val value: Any? = __a0
            if (value is String && (value.contains("var(--") || value.contains("calc("))) {
                val view: ViewBase? = viewOfStyle(__this)
                if (view != null) {
                    val reads: Any? = JSMap<Any?, Any?>()
                    val substituted: Any? =
                        Core_ui_core_properties_index._evaluateCssExpressions(
                            view,
                            cssName,
                            value,
                            jsAs<JSMap<String, String>?>(jsJavaArgument(reads)),
                        )
                    Core_ui_core_properties_index.writeLocalCssExpression(
                        jsCast(__this, Style::class.java),
                        cssName,
                        jsObjectOf(
                            "specified" to value,
                            "substituted" to substituted,
                            "reads" to reads,
                        ),
                        substituted,
                    )
                    return@unary null
                }
            }
            val exprs: JSMap<String, Any?>? =
                if (__this is Style) __this._localCssExpressions
                else jsAsOrNull<JSMap<String, Any?>>(jsGet(__this, "_localCssExpressions"))
            val kept: Any? = exprs?.get(cssKey)
            if (kept == null) {
                set(__this, value)
                return@unary null
            }
            Core_ui_core_properties_index.releaseLocalCssExpression(
                jsCast(__this, Style::class.java),
                cssName,
            )
            val version: Double? =
                if (__this is Style) __this._localValueVersion
                else jsConvertedNumberOrNull(jsGet(__this, "_localValueVersion"))
            try {
                set(__this, value)
            } catch (__e_1: Throwable) {
                val e: Any? = jsCaught(__e_1)
                val curVer =
                    if (__this is Style) __this._localValueVersion
                    else jsConvertedNumberOrNull(jsGet(__this, "_localValueVersion"))
                val curExprs =
                    if (__this is Style) __this._localCssExpressions
                    else jsAsOrNull<JSMap<String, Any?>>(jsGet(__this, "_localCssExpressions"))
                if (curVer == version && curExprs?.has(cssKey) != true) {
                    Core_ui_core_properties_index.keepLocalCssExpression(
                        jsCast(__this, Style::class.java),
                        cssName,
                        kept,
                    )
                }
                throw JSException(e)
            }
        }
    }

    /**
     * Write a longhand's share of a pending-substitution shorthand as a local value, kept for the
     * cascade to substitute again.
     */
    fun _setLocalCssShorthandValue(
        style: Style?,
        longhand: String?,
        pending: CssPendingSubstitution?,
        shorthand: Any?,
    ) {
        Core_ui_core_properties_index.writeLocalCssExpression(
            style,
            longhand,
            jsObjectOf(
                "specified" to pending,
                "substituted" to jsGet(shorthand, "substituted"),
                "reads" to jsGet(shorthand, "reads"),
            ),
            (if (jsHasKey(jsGet(shorthand, "values"), jsToString((longhand ?: "undefined"))))
                (jsRecordOrNull<Any?>(jsGet(shorthand, "values")) ?: JSRecord<Any?>())[
                    jsToString((longhand ?: "undefined"))]
            else Core_ui_core_properties_property_shared.unsetValue),
        )
    }

    /**
     * Substitute the kept local var()/calc() values again, writing only those whose substitution
     * changed since they were last written.
     */
    fun _reevaluateLocalCssExpressions(view: ViewBase?) {
        val style: Style? = (view ?: jsCannotRead("style")).style
        val expressions: JSMap<String, Any?>? =
            (style ?: jsCannotRead("_localCssExpressions"))._localCssExpressions
        if (!jsTruthy(expressions)) {
            return
        }
        var stale: JSArray<Pair<String, Any?>>? = null
        (expressions ?: jsCannotRead("forEach")).forEach({
            expression: Any?,
            cssName: String? ->
            if (
                (jsTruthy(
                    (jsAsOrNull<JSMap<String, String>>(jsGet(expression, "reads"))
                            ?: JSMap<String, String>())
                        .size
                ) &&
                    !Core_ui_core_properties_index.cssVariablesUnchanged(
                        view,
                        jsGet(expression, "reads"),
                    ))
            ) {
                if (!jsTruthy(stale)) {
                    stale = JSArray<Pair<String, Any?>>()
                }
                (stale ?: jsCannotRead("push")).push(
                    Pair(((cssName ?: "undefined") ?: "undefined"), expression)
                )
            }
        })
        if (!jsTruthy(stale)) {
            return
        }
        var shorthands: JSMap<CssPendingSubstitution, Any?>? = null
        var i: Double = 0.0
        val length: Double = (stale ?: jsCannotRead("length")).length
        var __first1 = true
        while (true) {
            if (!__first1) {
                i += 1.0
            }
            __first1 = false
            if (!(i < length)) break
            kotlin.run {
                val __d_1: Pair<String, Any?> =
                    ((stale ?: jsCannotRead(js(i))).element(i) ?: jsObjectRequired())
                val cssName: String? = __d_1.first
                val expression: Any? = __d_1.second
                if (
                    !jsStrictEquals(
                        (style ?: jsCannotRead("_localCssExpressions"))
                            ._localCssExpressions
                            ?.get(((cssName ?: "undefined") ?: "undefined")),
                        expression,
                    )
                ) {
                    continue
                }
                val specified: Any? = jsGet(expression, "specified")
                val substituted: Any?
                var reads: Any?
                val value: Any?
                if ((specified is CssPendingSubstitution)) {
                    if (!jsTruthy(shorthands)) {
                        shorthands = JSMap<CssPendingSubstitution, Any?>()
                    }
                    var shorthand: Any? =
                        (shorthands ?: jsCannotRead("get")).get(
                            jsUnchecked<CssPendingSubstitution>(
                                jsCastCarried(specified, CssPendingSubstitution::class.java)
                            )
                        )
                    if (!jsTruthy(shorthand)) {
                        reads = JSMap<Any?, Any?>()
                        shorthand =
                            jsObjectOf(
                                "substituted" to
                                    Core_ui_core_properties_index._evaluateCssExpressions(
                                        view,
                                        jsCastCarried(specified, CssPendingSubstitution::class.java)
                                            .shorthand,
                                        jsCastCarried(specified, CssPendingSubstitution::class.java)
                                            .value,
                                        jsAs<JSMap<String, String>?>(jsJavaArgument(reads)),
                                    ),
                                "values" to null,
                                "reads" to reads,
                            )
                        (shorthands ?: jsCannotRead("set")).set(
                            jsUnchecked<CssPendingSubstitution>(
                                jsCastCarried(specified, CssPendingSubstitution::class.java)
                            ),
                            shorthand,
                        )
                    }
                    substituted = jsGet(shorthand, "substituted")
                    reads = jsGet(shorthand, "reads")
                    if (
                        jsStrictEquals(substituted, jsGet(expression, "substituted"))
                    ) {
                        jsSet(expression, "reads", reads)
                        continue
                    }
                    if (!jsTruthy(jsRecordOrNull<Any?>(jsGet(shorthand, "values")))) {
                        jsSet(
                            shorthand,
                            "values",
                            Core_ui_core_properties_index.expandSubstitutedShorthand(
                                view,
                                jsCastCarried(specified, CssPendingSubstitution::class.java)
                                    .shorthand,
                                substituted,
                            ),
                        )
                    }
                    value =
                        (if (
                            jsHasKey(
                                jsGet(shorthand, "values"),
                                jsToString((cssName ?: "undefined")),
                            )
                        )
                            (jsRecordOrNull<Any?>(jsGet(shorthand, "values")) ?: JSRecord<Any?>())[
                                jsToString((cssName ?: "undefined"))]
                        else Core_ui_core_properties_property_shared.unsetValue)
                } else {
                    reads = JSMap<Any?, Any?>()
                    substituted =
                        Core_ui_core_properties_index._evaluateCssExpressions(
                            view,
                            cssName,
                            jsConvertedString(specified),
                            jsAs<JSMap<String, String>?>(jsJavaArgument(reads)),
                        )
                    if (
                        jsStrictEquals(substituted, jsGet(expression, "substituted"))
                    ) {
                        jsSet(expression, "reads", reads)
                        continue
                    }
                    value = substituted
                }
                try {
                    Core_ui_core_properties_index.writeLocalCssExpression(
                        style,
                        cssName,
                        jsObjectOf(
                            "specified" to specified,
                            "substituted" to substituted,
                            "reads" to reads,
                        ),
                        value,
                    )
                } catch (__e_1: Throwable) {
                    val e: Any? = jsCaught(__e_1)
                    org.nativescript.kit.Trace.write(
                        "Failed to apply property [${jsToString((cssName ?: "undefined"))}] with value [${jsToStringThrowing(value)}] to ${jsToStringThrowing(view)}. ${jsToStringThrowing(jsGet(e, "stack"))}",
                        org.nativescript.kit.Trace.categories.Error,
                        org.nativescript.kit.Trace.messageType.error,
                    )
                }
            }
        }
    }

    fun getPropertiesFromMap(map: Any?): Any? {
        val symbols: JSArray<JSSymbol>? = jsOwnPropertySymbols(map)
        val len: Double = (symbols ?: jsCannotRead("length")).length
        val props: JSArray<Any?> = jsArrayOfHoles<Any?>(len)
        var i: Double = 0.0
        while (i < len) {
            props[i] =
                jsGet(map, ((symbols ?: jsCannotRead(js(i))).element(i)?.key ?: "undefined"))
            i += 1.0
        }
        return props
    }

    fun inheritablePropertyValuesOn(view: ViewBase?): JSArray<Any?>? {
        val array: JSArray<Any?> = JSArray<Any?>()
        for (prop in Core_ui_core_properties_index.inheritableProperties) {
            val sourceKey: JSSymbol? = (prop ?: jsCannotRead("sourceKey")).sourceKey
            val valueSource: Double =
                jsConvertedNumberOrZero(
                    jsOr(jsGet(view, (sourceKey?.key ?: "undefined"))) { ValueSource.Default }
                )
            if (valueSource != ValueSource.Default) {
                array.push(
                    jsObjectOf(
                        "property" to prop,
                        "value" to
                            jsGet(
                                view,
                                jsToString(((prop ?: jsCannotRead("name")).name ?: "undefined")),
                            ),
                    )
                )
            }
        }
        return array
    }

    fun inheritableCssPropertyValuesOn(style: Style?): JSArray<Any?>? {
        val array: JSArray<Any?> = JSArray<Any?>()
        for (prop in Core_ui_core_properties_index.inheritableCssProperties) {
            val sourceKey: JSSymbol? = (prop ?: jsCannotRead("sourceKey")).sourceKey
            val valueSource: Double =
                jsConvertedNumberOrZero(
                    jsOr(jsGet(style, (sourceKey?.key ?: "undefined"))) { ValueSource.Default }
                )
            if (valueSource != ValueSource.Default) {
                array.push(
                    jsObjectOf(
                        "property" to prop,
                        "value" to
                            jsGet(
                                style,
                                jsToString(((prop ?: jsCannotRead("name")).name ?: "undefined")),
                            ),
                    )
                )
            }
        }
        return array
    }

    @JvmField var initNativeView: Any? = null
    private var defaultInitNativeView: Any? = null

    internal fun runInitNativeView(view: ViewBase) {
        val fn = Core_ui_core_properties_index.initNativeView
        if (fn === Core_ui_core_properties_index.defaultInitNativeView) {
            val su = view._suspendedUpdates
            if (su != null) {
                Core_ui_core_properties_index.applyPendingNativeSetters(view)
            } else {
                Core_ui_core_properties_index.applyAllNativeSetters(view)
            }
            view._suspendedUpdates = JSRecord<Any?>()
        } else {
            jsCall(fn, view, null, null)
        }
    }

    fun applyPendingNativeSetters(view: ViewBase?) {
        if (view == null) return
        val suspendedUpdates: JSRecord<Any?> = view._suspendedUpdates ?: return
        if (suspendedUpdates.obj.isEmpty) return
        val style: Style? = view.style
        val keys = ArrayList(suspendedUpdates.obj.namedKeys)
        var i = 0
        val n = keys.size
        while (i < n) {
            val propertyName = keys[i]
            val property: Any? = suspendedUpdates.obj.getDirect(propertyName)
            when (property) {
                is CssProperty -> {
                    val setNativeKey = property.setNative?.key ?: "undefined"
                    if (JSPrototypes.hasHandler(view, setNativeKey)) {
                        val defaultValueKeyStr = property.defaultValueKey?.key ?: "undefined"
                        val keyStr = property.key?.key ?: "undefined"
                        val value: Any? =
                            if (fastSymHas(style, keyStr)) {
                                if (!fastSymHas(style, defaultValueKeyStr)) {
                                    fastSymSet(
                                        style,
                                        defaultValueKeyStr,
                                        JSPrototypes.invokeNative0(view, property.getDefault?.key ?: "undefined", property.defaultValue),
                                    )
                                }
                                fastSymGet(style, keyStr)
                            } else {
                                fastSymGet(style, defaultValueKeyStr)
                            }
                        JSPrototypes.invokeNative1(view, setNativeKey, value)
                    }
                }
                is Property -> {
                    val setNativeKey = property.setNative?.key ?: "undefined"
                    if (JSPrototypes.hasHandler(view, setNativeKey)) {
                        val defaultValueKeyStr = property.defaultValueKey?.key ?: "undefined"
                        val keyStr = property.key?.key ?: "undefined"
                        val value: Any? =
                            if (fastSymHas(view, keyStr)) {
                                if (!fastSymHas(view, defaultValueKeyStr)) {
                                    fastSymSet(
                                        view,
                                        defaultValueKeyStr,
                                        JSPrototypes.invokeNative0(view, property.getDefault?.key ?: "undefined", property.defaultValue),
                                    )
                                }
                                fastSymGet(view, keyStr)
                            } else {
                                fastSymGet(view, defaultValueKeyStr)
                            }
                        JSPrototypes.invokeNative1(view, setNativeKey, value)
                    }
                }
                is CssAnimationProperty -> {
                    val setNativeKey = property.setNative?.key ?: "undefined"
                    if (JSPrototypes.hasHandler(view, setNativeKey)) {
                        val defaultValueKeyStr = property.defaultValueKey?.key ?: "undefined"
                        val value: Any? =
                            if (property.isSet(style)) {
                                if (!fastSymHas(style, defaultValueKeyStr)) {
                                    fastSymSet(
                                        style,
                                        defaultValueKeyStr,
                                        JSPrototypes.invokeNative0(view, property.getDefault?.key ?: "undefined", property.defaultValue),
                                    )
                                }
                                jsGet(style, propertyName)
                            } else {
                                fastSymGet(style, defaultValueKeyStr)
                            }
                        JSPrototypes.invokeNative1(view, setNativeKey, value)
                    }
                }
                else -> if (property != null) {
                    val setNative: JSSymbol =
                        jsCastPresent(jsGet(property, "setNative"), JSSymbol::class.java)
                    if (JSPrototypes.hasHandler(view, setNative.key)) {
                        val getDefault: JSSymbol =
                            jsCastPresent(jsGet(property, "getDefault"), JSSymbol::class.java)
                        val isStyleProperty: Boolean = jsConvertedBoolean(jsGet(property, "isStyleProperty"))
                        val defaultValueKey: JSSymbol =
                            jsCastPresent(jsGet(property, "defaultValueKey"), JSSymbol::class.java)
                        val defaultValue: Any? = jsGet(property, "defaultValue")
                        val targetObj: Any? = if (isStyleProperty) style else view
                        val value: Any? =
                            if (jsConvertedBooleanOrFalse(jsCallMethod(property, "isSet", targetObj))) {
                                if (!fastSymHas(targetObj, defaultValueKey.key)) {
                                    fastSymSet(
                                        targetObj,
                                        defaultValueKey.key,
                                        JSPrototypes.invokeNative0(view, getDefault.key, defaultValue),
                                    )
                                }
                                jsGet(targetObj, propertyName)
                            } else {
                                fastSymGet(targetObj, defaultValueKey.key)
                            }
                        JSPrototypes.invokeNative1(view, setNative.key, value)
                    }
                }
            }
            i++
        }
    }

    fun applyAllNativeSetters(view: ViewBase?) {
        if (view == null) return
        val viewExp = view.jsExpando
        val viewSymKeys = viewExp?.copySymbolKeys()
        if (viewSymKeys != null) {
            val map = Core_ui_core_properties_index.fastSymbolPropertyMap
            var i = 0
            val n = viewSymKeys.size
            while (i < n) {
                val symKey = viewSymKeys[i]
                val property = map[symKey] as? Property
                if (property != null) {
                    val setNativeKey = property.setNative?.key ?: "undefined"
                    if (JSPrototypes.hasHandler(view, setNativeKey)) {
                        val defaultValueKeyStr = property.defaultValueKey?.key ?: "undefined"
                        if (!viewExp.hasDirect(defaultValueKeyStr)) {
                            viewExp.setDirect(
                                defaultValueKeyStr,
                                JSPrototypes.invokeNative0(view, property.getDefault?.key ?: "undefined", property.defaultValue),
                            )
                        }
                        val value: Any? = viewExp.getDirect(symKey)
                        JSPrototypes.invokeNative1(view, setNativeKey, value)
                    }
                }
                i++
            }
        }
        val style: Style = view.style ?: return
        val styleExp = style.jsExpando ?: return
        val styleSymKeys = styleExp.copySymbolKeys() ?: return
        val cssMap = Core_ui_core_properties_index.fastCssSymbolPropertyMap
        var j = 0
        val m = styleSymKeys.size
        while (j < m) {
            val symKey = styleSymKeys[j]
            val property = cssMap[symKey]
            when (property) {
                is CssProperty -> {
                    val setNativeKey = property.setNative?.key ?: "undefined"
                    if (JSPrototypes.hasHandler(view, setNativeKey)) {
                        val defaultValueKeyStr = property.defaultValueKey?.key ?: "undefined"
                        if (!styleExp.hasDirect(defaultValueKeyStr)) {
                            styleExp.setDirect(
                                defaultValueKeyStr,
                                JSPrototypes.invokeNative0(view, property.getDefault?.key ?: "undefined", property.defaultValue),
                            )
                        }
                        val value: Any? = styleExp.getDirect(symKey)
                        JSPrototypes.invokeNative1(view, setNativeKey, value)
                    }
                }
                is CssAnimationProperty -> {
                    val setNativeKey = property.setNative?.key ?: "undefined"
                    if (JSPrototypes.hasHandler(view, setNativeKey)) {
                        val defaultValueKeyStr = property.defaultValueKey?.key ?: "undefined"
                        if (!styleExp.hasDirect(defaultValueKeyStr)) {
                            styleExp.setDirect(
                                defaultValueKeyStr,
                                JSPrototypes.invokeNative0(view, property.getDefault?.key ?: "undefined", property.defaultValue),
                            )
                        }
                        val value: Any? = styleExp.getDirect(symKey)
                        JSPrototypes.invokeNative1(view, setNativeKey, value)
                    }
                }
                else -> if (property != null) {
                    val setNativeSym = jsCastPresent(jsGet(property, "setNative"), JSSymbol::class.java)
                    if (JSPrototypes.hasHandler(view, setNativeSym.key)) {
                        val defaultValueKey =
                            jsCastPresent(jsGet(property, "defaultValueKey"), JSSymbol::class.java)
                        if (!styleExp.hasDirect(defaultValueKey.key)) {
                            val getDefaultSym =
                                jsCastPresent(jsGet(property, "getDefault"), JSSymbol::class.java)
                            styleExp.setDirect(
                                defaultValueKey.key,
                                JSPrototypes.invokeNative0(view, getDefaultSym.key, jsGet(property, "defaultValue")),
                            )
                        }
                        val value: Any? = styleExp.getDirect(symKey)
                        JSPrototypes.invokeNative1(view, setNativeSym.key, value)
                    }
                }
            }
            j++
        }
    }

    fun resetNativeView(view: ViewBase?) {
        if (view == null) return
        val viewExp = view.jsExpando
        val viewSymKeys = viewExp?.copySymbolKeys()
        if (viewSymKeys != null) {
            val map = Core_ui_core_properties_index.fastSymbolPropertyMap
            var i = 0
            val n = viewSymKeys.size
            while (i < n) {
                val property = map[viewSymKeys[i]] as? Property
                if (property != null) {
                    val setNativeKey = property.setNative?.key ?: "undefined"
                    if (JSPrototypes.hasHandler(view, setNativeKey)) {
                        val defaultValueKeyStr = property.defaultValueKey?.key ?: "undefined"
                        if (viewExp.hasDirect(defaultValueKeyStr)) {
                            JSPrototypes.invokeNative1(view, setNativeKey, viewExp.getDirect(defaultValueKeyStr))
                            viewExp.deleteDirect(defaultValueKeyStr)
                        } else {
                            JSPrototypes.invokeNative1(view, setNativeKey, property.defaultValue)
                        }
                    }
                }
                i++
            }
        }
        val style: Style = view.style ?: return
        val styleExp = style.jsExpando ?: return
        val styleSymKeys = styleExp.copySymbolKeys() ?: return
        val cssMap = Core_ui_core_properties_index.fastCssSymbolPropertyMap
        var j = 0
        val m = styleSymKeys.size
        while (j < m) {
            val property = cssMap[styleSymKeys[j]]
            when (property) {
                is CssProperty -> {
                    val setNativeKey = property.setNative?.key ?: "undefined"
                    if (JSPrototypes.hasHandler(view, setNativeKey)) {
                        val defaultValueKeyStr = property.defaultValueKey?.key ?: "undefined"
                        if (styleExp.hasDirect(defaultValueKeyStr)) {
                            JSPrototypes.invokeNative1(view, setNativeKey, styleExp.getDirect(defaultValueKeyStr))
                            styleExp.deleteDirect(defaultValueKeyStr)
                        } else {
                            JSPrototypes.invokeNative1(view, setNativeKey, property.defaultValue)
                        }
                    }
                }
                is CssAnimationProperty -> {
                    val setNativeKey = property.setNative?.key ?: "undefined"
                    if (JSPrototypes.hasHandler(view, setNativeKey)) {
                        val defaultValueKeyStr = property.defaultValueKey?.key ?: "undefined"
                        if (styleExp.hasDirect(defaultValueKeyStr)) {
                            JSPrototypes.invokeNative1(view, setNativeKey, styleExp.getDirect(defaultValueKeyStr))
                            styleExp.deleteDirect(defaultValueKeyStr)
                        } else {
                            JSPrototypes.invokeNative1(view, setNativeKey, property.defaultValue)
                        }
                    }
                }
                else -> if (property != null) {
                    val setNativeKey = jsCastPresent(jsGet(property, "setNative"), JSSymbol::class.java).key
                    if (JSPrototypes.hasHandler(view, setNativeKey)) {
                        val defaultValueKey =
                            jsCastPresent(jsGet(property, "defaultValueKey"), JSSymbol::class.java)
                        if (styleExp.hasDirect(defaultValueKey.key)) {
                            JSPrototypes.invokeNative1(view, setNativeKey, styleExp.getDirect(defaultValueKey.key))
                            styleExp.deleteDirect(defaultValueKey.key)
                        } else {
                            JSPrototypes.invokeNative1(view, setNativeKey, jsGet(property, "defaultValue"))
                        }
                    }
                }
            }
            j++
        }
    }

    fun clearInheritedProperties(view: ViewBase?) {
        if (view == null) return
        val viewExp = view.jsExpando
        if (viewExp != null && viewExp.hasSymbols) {
            val props = Core_ui_core_properties_index.inheritableProperties.storage
            var i = 0
            val n = props.size
            while (i < n) {
                val prop = props[i]
                val sourceKeyStr = prop.sourceKey?.key ?: "undefined"
                if (viewExp.getDirect(sourceKeyStr) == ValueSource.Inherited) {
                    val setFn = prop.set
                    if (setFn is JSMethod) setFn.invoke1(view, Core_ui_core_properties_property_shared.unsetValue)
                    else jsCallMethod(setFn, "call", view, Core_ui_core_properties_property_shared.unsetValue)
                }
                i++
            }
        }
        val style: Style = view.style ?: return
        val styleExp = style.jsExpando
        if (styleExp != null && styleExp.hasSymbols) {
            val props = Core_ui_core_properties_index.inheritableCssProperties.storage
            var i = 0
            val n = props.size
            while (i < n) {
                val prop = props[i]
                val sourceKeyStr = prop.sourceKey?.key ?: "undefined"
                if (styleExp.getDirect(sourceKeyStr) == ValueSource.Inherited) {
                    val setFn = prop.setInheritedValue
                    if (setFn is JSMethod) setFn.invoke1(style, Core_ui_core_properties_property_shared.unsetValue)
                    else jsCallMethod(setFn, "call", style, Core_ui_core_properties_property_shared.unsetValue)
                }
                i++
            }
        }
    }

    fun resetCSSProperties(style: Style?) {
        val symbols: JSArray<JSSymbol>? = jsOwnPropertySymbols(style)
        for (symbol in ((symbols ?: jsObjectRequired()) ?: jsObjectRequired())) {
            var cssProperty: Any? = null
            if (
                jsTruthy(
                    (kotlin.run {
                        val __assigned1: Any? =
                            jsGet(Core_ui_core_properties_index.cssSymbolPropertyMap, symbol.key)
                        cssProperty = __assigned1
                        __assigned1
                    })
                )
            ) {
                jsSet(
                    style,
                    jsPropertyKey(jsGet(cssProperty, "cssName")),
                    Core_ui_core_properties_property_shared.unsetValue,
                )
                if ((cssProperty is CssAnimationProperty)) {
                    jsSet(
                        style,
                        jsToString(
                            (jsCastCarried(cssProperty, CssAnimationProperty::class.java).keyframe
                                ?: "undefined")
                        ),
                        Core_ui_core_properties_property_shared.unsetValue,
                    )
                }
            }
        }
    }

    fun propagateInheritableProperties(view: ViewBase?, child: ViewBase?) {
        if (view == null || child == null) return
        val viewExp = view.jsExpando ?: return
        if (!viewExp.hasSymbols) return
        val props = Core_ui_core_properties_index.inheritableProperties.storage
        val childExp = child.jsExpando
        var i = 0
        val n = props.size
        while (i < n) {
            val prop = props[i]
            val sourceKeyStr = prop.sourceKey?.key ?: "undefined"
            val parentSource = viewExp.getDirect(sourceKeyStr)
            if (parentSource is Double && parentSource != ValueSource.Default) {
                val childSourceRaw = childExp?.getDirect(sourceKeyStr)
                val currentValueSource =
                    if (childSourceRaw is Double) childSourceRaw else ValueSource.Default
                if (currentValueSource <= ValueSource.Inherited) {
                    val keyStr = prop.key?.key ?: "undefined"
                    val parentVal =
                        if (viewExp.hasDirect(keyStr)) viewExp.getDirect(keyStr) else prop.defaultValue
                    val setFn = prop.setInheritedValue
                    if (setFn is JSMethod) setFn.invoke1(child, parentVal)
                    else jsCallMethod(setFn, "call", child, parentVal)
                }
            }
            i++
        }
    }

    fun propagateInheritableCssProperties(parentStyle: Style?, childStyle: Style?) {
        if (parentStyle == null || childStyle == null) return
        val parentExp = parentStyle.jsExpando ?: return
        if (!parentExp.hasSymbols) return
        val props = Core_ui_core_properties_index.inheritableCssProperties.storage
        val childExp = childStyle.jsExpando
        var i = 0
        val n = props.size
        while (i < n) {
            val prop = props[i]
            val sourceKeyStr = prop.sourceKey?.key ?: "undefined"
            val parentSource = parentExp.getDirect(sourceKeyStr)
            if (parentSource is Double && parentSource != ValueSource.Default) {
                val childSourceRaw = childExp?.getDirect(sourceKeyStr)
                val currentValueSource =
                    if (childSourceRaw is Double) childSourceRaw else ValueSource.Default
                if (currentValueSource <= ValueSource.Inherited) {
                    val keyStr = prop.key?.key ?: "undefined"
                    val parentVal =
                        if (parentExp.hasDirect(keyStr)) parentExp.getDirect(keyStr) else prop.defaultValue
                    val setFn = prop.setInheritedValue
                    if (setFn is JSMethod) setFn.invoke1(childStyle, parentVal)
                    else jsCallMethod(setFn, "call", childStyle, parentVal, ValueSource.Inherited)
                }
            }
            i++
        }
    }

    fun getSetProperties(view: ViewBase?): JSArray<Pair<String, Any?>>? {
        val result: JSArray<Any?> = JSArray<Any?>()
        val ownProps: JSArray<String>? = jsOwnPropertyNames(view)
        var i: Double = 0.0
        while (i < (ownProps ?: jsCannotRead("length")).length) {
            val prop: String? = (ownProps ?: jsCannotRead(js(i))).element(i)
            result.push(jsArrayOf<Any?>(prop, jsGet(view, jsToString(prop))))
            i += 1.0
        }
        val symbols: JSArray<JSSymbol>? = jsOwnPropertySymbols(view)
        for (symbol in ((symbols ?: jsObjectRequired()) ?: jsObjectRequired())) {
            val property: Any? =
                jsGet(Core_ui_core_properties_index.symbolPropertyMap, symbol.key)
            if (!jsTruthy(property)) {
                continue
            }
            val value: Any? = jsGet(view, jsPropertyKey(jsGet(property, "key")))
            result.push(jsArrayOf<Any?>(jsGet(property, "name"), value))
        }
        return (if (jsIsNullish(result)) null
        else
            jsArrayFrom(result) {
                kotlin.run {
                    val __a = it
                    Pair(jsConvertedString(jsField(__a, "0")), jsField(__a, "1"))
                }
            })
    }

    fun getComputedCssValues(view: ViewBase?): JSArray<Pair<String, Any?>>? {
        val result: JSArray<Any?> = JSArray<Any?>()
        val style: Style? = (view ?: jsCannotRead("style")).style
        for (prop in Core_ui_core_properties_index.cssPropertyNames) {
            if (!jsIsNullish(prop)) {
                result.push(jsArrayOf<Any?>(prop, jsGet(style, prop)))
            }
        }
        result.push(jsArrayOf<Any?>("top", "auto"))
        result.push(jsArrayOf<Any?>("left", "auto"))
        result.push(jsArrayOf<Any?>("bottom", "auto"))
        result.push(jsArrayOf<Any?>("right", "auto"))
        return (if (jsIsNullish(result)) null
        else
            jsArrayFrom(result) {
                kotlin.run {
                    val __a = it
                    Pair(jsConvertedString(jsField(__a, "0")), jsField(__a, "1"))
                }
            })
    }

    fun __init() {
        try {
            HAS_OWN = jsGet(JSPrototypes.objectPrototype, "hasOwnProperty")
            CSS_VARIABLE_NAME_RE = jsRegExpLiteral("^--[^,\\s]+?\$", "")
            DIP_RE = jsRegExpLiteral("([0-9]+(\\.[0-9]+)?)dip\\b", "g")
            UNSET_RE = jsRegExpLiteral("unset", "g")
            INFINITY_RE = jsRegExpLiteral("infinity", "g")
            inheritableProperties = JSArray<InheritedProperty>()
            inheritableCssProperties = JSArray<InheritedCssProperty>()
            cssValueSourceKeys = jsRecordOrNull<JSSymbol>(jsObjectCreate(jsNull))
            NO_LONGHAND_VALUES = jsRecordOrNull<Any?>(jsFreeze(jsObjectOf()))
            initNativeView =
                Core_profiling_index.profile(
                    "\"properties\".initNativeView",
                    { view: ViewBase? ->
                        if (
                            jsTruthy((view ?: jsCannotRead("_suspendedUpdates"))._suspendedUpdates)
                        ) {
                            Core_ui_core_properties_index.applyPendingNativeSetters(
                                view
                            )
                        } else {
                            Core_ui_core_properties_index.applyAllNativeSetters(view)
                        }
                        (view ?: jsCannotSet("_suspendedUpdates"))._suspendedUpdates =
                            JSRecord<Any?>()
                    },
                )
            defaultInitNativeView = initNativeView
        } catch (__e: Throwable) {
            jsReportThrown(__e)
        }
    }
}
