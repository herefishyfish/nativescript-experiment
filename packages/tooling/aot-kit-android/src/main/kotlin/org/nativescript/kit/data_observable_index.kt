// Generated from @nativescript/core by tools/kit: edit core, not this file.
package org.nativescript.kit

import androidx.annotation.AnyThread

class EventData(
    var eventName: String,
    `object`: Observable? = null,
    jsOrder: List<String>? = null,
) : JSDynamic, JSJSONFastSerializable, JSDeletable {
    private var jsOrder: List<String>? = jsOrder
    var `object`: Observable? = `object`
        set(value) {
            field = jsKeySet(field, value, "object")
        }

    private fun <T> jsKeySet(old: T?, value: T?, key: String): T? = value.also {
        val was = old != null || jsNulls?.contains(key) == true || jsUnset?.contains(key) == true
        if (it == null) {
            jsNulls?.remove(key)
            jsUnset = (jsUnset ?: mutableSetOf()).also { s -> s.add(key) }
        } else jsUnset?.remove(key)
        if (!was)
            jsOrder =
                (jsOrder ?: listOf("eventName", "object")).filter { k -> k != key && jsHas(k) } +
                    key
    }

    var jsUnset: MutableSet<String>? = null
    private var jsExtra: Any? = null
    var jsNulls: MutableSet<String>? = null

    companion object {
        fun fromJS(o: Any?): EventData =
            EventData(
                    eventName = jsConvertedString(jsField(o, "eventName"), "eventName"),
                    `object` = (jsField(o, "object") as? Observable),
                    jsOrder = (o as? JSDynamic)?.jsKeys,
                )
                .also {
                    it.jsExtra =
                        if (o is JSDynamic || o is JSFunction || o is Function<*> || o is Class<*>)
                            o
                        else null
                    it.jsNulls = jsNullKeys(o, listOf("object"))
                    it.jsUnset = jsUnsetKeys(o, listOf("object"))
                }
    }

    private fun jsHas(key: String): Boolean =
        when (key) {
            "object" ->
                this.`object` != null ||
                    jsNulls?.contains("object") == true ||
                    jsUnset?.contains("object") == true
            else -> true
        }

    override fun jsDelete(key: String): Boolean =
        when (key) {
            "object" -> {
                this.`object` = null
                jsNulls?.remove("object")
                jsUnset?.remove("object")
                true
            }
            else -> jsExtra?.let { jsDelete(it, key) } ?: true
        }

    override val jsKeys: List<String>
        get() =
            (jsOrder ?: listOf("eventName", "object"))
                .let { order ->
                    order + ((jsExtra as? JSDynamic)?.jsKeys ?: listOf()).filter { it !in order }
                }
                .filter(::jsHas)

    override val jsClassName: String?
        get() = null

    override fun jsGet(key: String): Any? =
        when (key) {
            "eventName" -> this.eventName
            "object" -> jsNullable(jsUnsetIsUndefined { this.`object` }, jsNulls, "object")
            else -> jsExtra?.let { jsField(it, key) }
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "eventName" -> this.eventName = jsConvertedString(value, "eventName")
            "object" -> {
                this.`object` = jsCast(value, Observable::class.java)
                jsNulls = jsNoteNull(jsNulls, "object", value)
            }
            else -> jsSet((jsExtra ?: JSObject().also { jsExtra = it }), key, value)
        }
    }

    override fun jsHasDeclaredSymbol(key: String): Boolean =
        (jsExtra?.let { jsHasKey(it, key) } == true)

    override fun jsHasMember(key: String): Boolean = (jsExtra?.let { jsHasKey(it, key) } == true)

    override val jsCanFastJSON: Boolean
        get() = jsOrder == null && jsExtra == null && jsNulls == null && jsUnset == null

    override fun jsWriteJSONFast(writer: JSJSONFastWriter): Boolean {
        if (!jsCanFastJSON) return false
        val __out = writer.out
        __out.append("{\"eventName\":")
        writer.appendString(this.eventName)
        writer.writeField(",\"object\":", "object", this.`object`)
        __out.append('}')
        return true
    }
}

/**
 * Helper class that is used to fire property change even when real object is the same. By default
 * property change will not be fired for a same object. By wrapping object into a WrappedValue
 * instance `same object restriction` will be passed.
 */
@AnyThread
open class WrappedValue : JSExpando {
    open var wrapped: Any? = null

    constructor(wrapped: Any?) {
        this.wrapped = wrapped
    }

    override var jsExpando: JSObject? = null
    override val jsKeys: List<String>
        get() =
            ArrayList<String>(5).also { __k ->
                if (wrapped != null) __k.add("wrapped")
                jsExpando?.let { __k.addAll(it.jsKeys) }
            }

    override val jsClassName: String?
        get() = "WrappedValue"

    override fun jsGet(key: String): Any? =
        when (key) {
            "wrapped" -> this.wrapped
            else -> jsExpandoGet(this, key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "wrapped" -> this.wrapped = value
            else -> jsExpandoSet(this, key, value)
        }
    }

    companion object {
        /**
         * Gets the real value of previously wrappedValue.
         *
         * @param value - Value that should be unwraped. If there is no wrappedValue property of the
         *   value object then value will be returned.
         */
        fun unwrap(value: Any?): Any? {
            return (if ((value is WrappedValue))
                jsCastCarried(value, WrappedValue::class.java).wrapped
            else value)
        }

        /**
         * Returns an instance of WrappedValue. The actual instance is get from a WrappedValues
         * pool.
         *
         * @param value - Value that should be wrapped.
         */
        fun wrap(value: Any?): Any? {
            val w: WrappedValue? =
                Core_data_observable_index._wrappedValues.element(
                    Core_data_observable_index._wrappedIndex.also {
                        Core_data_observable_index._wrappedIndex = it + 1.0
                    } % 5.0
                )
            (w ?: jsCannotSet("wrapped")).wrapped = value
            return w
        }
    }
}

/**
 * Observable is used when you want to be notified when a change occurs. Use on/off methods to
 * add/remove listener. Please note that should you be using the `new Observable({})` constructor,
 * it is **obsolete** since v3.0, and you have to migrate to the "data/observable" `fromObject({})`
 * or the `fromObjectRecursive({})` functions.
 */
@AnyThread
open class Observable : JSExpando, JSKeysMade {
    var jsMadeBits0: Long = 0L

    fun jsMadeNote0(bit: Long, key: String) {
        if ((jsMadeBits0 and bit) == 0L) {
            jsMadeBits0 = jsMadeBits0 or bit
            jsMadeNote(this, key)
        }
    }

    var jsMadeBits1: Long = 0L

    fun jsMadeNote1(bit: Long, key: String) {
        if ((jsMadeBits1 and bit) == 0L) {
            jsMadeBits1 = jsMadeBits1 or bit
            jsMadeNote(this, key)
        }
    }

    var jsMadeBits2: Long = 0L

    fun jsMadeNote2(bit: Long, key: String) {
        if ((jsMadeBits2 and bit) == 0L) {
            jsMadeBits2 = jsMadeBits2 or bit
            jsMadeNote(this, key)
        }
    }

    override var jsMade: MutableList<String>? = null
    /**
     * Alternative to `instanceof ViewBase`.
     *
     * @private
     */
    @get:JvmName("__get__isViewBase")
    @set:JvmName("__set__isViewBase")
    var _isViewBase: Boolean? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 0, "_isViewBase")
        }

    @JvmField var _observers: JSRecord<JSArray<Any?>>? = null

    /** Gets the value of the specified property. */
    fun get__Observable(name: String?): Any? {
        return jsGet(this, jsToString((name ?: "undefined")))
    }

    /** Gets the value of the specified property. */
    open fun get(name: String?): Any? {
        return jsGet(this, jsToString((name ?: "undefined")))
    }

    /** Updates the specified property with the provided value. */
    fun set__Observable(name: String?, value: Any?) {
        val oldValue: Any? = jsGet(this, jsToString((name ?: "undefined")))
        if (jsStrictEquals(jsGet(this, jsToString((name ?: "undefined"))), value)) {
            return
        }
        val newValue: Any? = WrappedValue.unwrap(value)
        jsSet(this, jsToString((name ?: "undefined")), newValue)
        this.notifyPropertyChange(name, newValue, oldValue)
    }

    /** Updates the specified property with the provided value. */
    open fun set(name: String?, value: Any?) {
        val oldValue: Any? = jsGet(this, jsToString((name ?: "undefined")))
        if (jsStrictEquals(jsGet(this, jsToString((name ?: "undefined"))), value)) {
            return
        }
        val newValue: Any? = WrappedValue.unwrap(value)
        jsSet(this, jsToString((name ?: "undefined")), newValue)
        this.notifyPropertyChange(name, newValue, oldValue)
    }

    /**
     * Updates the specified property with the provided value and raises a property change event and
     * a specific change event based on the property name.
     */
    open fun setProperty_(name: String?, value: Any?) {
        val oldValue: Any? = jsGet(this, jsToString((name ?: "undefined")))
        if (jsStrictEquals(jsGet(this, jsToString((name ?: "undefined"))), value)) {
            return
        }
        jsSet(this, jsToString((name ?: "undefined")), value)
        this.notifyPropertyChange(name, value, oldValue)
        val specificPropertyChangeEventName: String =
            jsToString((name ?: "undefined")) + "Change"
        if (this.hasListeners(specificPropertyChangeEventName)) {
            val eventData: Any? = this._createPropertyChangeData(name, value, oldValue)
            jsSet(eventData, "eventName", specificPropertyChangeEventName)
            this.notify(eventData)
        }
    }

    /**
     * Adds a listener for the specified event name.
     *
     * @param eventName The name of the event.
     * @param callback The event listener to add. Will be called when an event of the given name is
     *   raised.
     * @param thisArg An optional parameter which, when set, will be bound as the `this` context
     *   when the callback is called. Falsy values will be not be bound.
     */
    fun on__Observable(eventName: String?, callback: (EventData) -> Unit, thisArg: Any? = null) {
        this.addEventListener(eventName, callback, thisArg)
    }

    /**
     * Adds a listener for the specified event name.
     *
     * @param eventName The name of the event.
     * @param callback The event listener to add. Will be called when an event of the given name is
     *   raised.
     * @param thisArg An optional parameter which, when set, will be bound as the `this` context
     *   when the callback is called. Falsy values will be not be bound.
     */
    open fun on(eventName: String?, callback: (EventData) -> Unit, thisArg: Any? = null) {
        this.addEventListener(eventName, callback, thisArg)
    }

    /**
     * Adds a listener for the specified event name, which, once fired, will remove itself.
     *
     * @param eventName The name of the event.
     * @param callback The event listener to add. Will be called when an event of the given name is
     *   raised.
     * @param thisArg An optional parameter which, when set, will be bound as the `this` context
     *   when the callback is called. Falsy values will be not be bound.
     */
    open fun once(eventName: String?, callback: (EventData) -> Unit, thisArg: Any? = null) {
        this.addEventListener(eventName, callback, thisArg, true)
    }

    /**
     * Removes the listener(s) for the specified event name.
     *
     * @param eventName The name of the event.
     * @param callback An optional specific event listener to remove (if omitted, all event
     *   listeners by this name will be removed).
     * @param thisArg An optional parameter which, when set, will be used to refine search of the
     *   correct event listener to be removed.
     */
    open fun off(
        eventName: String?,
        callback: ((EventData) -> Unit)? = null,
        thisArg: Any? = null,
    ) {
        this.removeEventListener(eventName, callback, thisArg)
    }

    /**
     * Adds a listener for the specified event name.
     *
     * @param eventName Name of the event to attach to.
     * @param callback A function to be called when some of the specified event(s) is raised.
     * @param thisArg An optional parameter which when set will be used as "this" in callback method
     *   call.
     * @param once An optional parameter which when set will cause the event listener to fire once.
     */
    fun addEventListener__Observable(
        eventName: String?,
        callback: (EventData) -> Unit,
        thisArg: Any? = null,
        once: Boolean? = null,
    ) {
        var thisArg: Any? = thisArg
        var once = once
        once = kotlin.run {
            val __v_1 = once
            if (jsTruthy(__v_1)) __v_1 else false
        }
        thisArg = jsOr(thisArg) { null }
        if (jsTypeof(eventName) != "string") {
            throw JSException(JSTypeError("Event name must be a string."))
        }
        val list: JSArray<Any?>? = this._getEventList(eventName, true)
        if (Observable._indexOfListener(list, callback, thisArg) != -1.0) {
            return
        }
        (list ?: jsCannotRead("push")).push(
            jsObjectOf("callback" to callback, "thisArg" to thisArg, "once" to once)
        )
    }

    /**
     * Adds a listener for the specified event name.
     *
     * @param eventName Name of the event to attach to.
     * @param callback A function to be called when some of the specified event(s) is raised.
     * @param thisArg An optional parameter which when set will be used as "this" in callback method
     *   call.
     * @param once An optional parameter which when set will cause the event listener to fire once.
     */
    open fun addEventListener(
        eventName: String?,
        callback: (EventData) -> Unit,
        thisArg: Any? = null,
        once: Boolean? = null,
    ) {
        var thisArg: Any? = thisArg
        var once = once
        once = kotlin.run {
            val __v_1 = once
            if (jsTruthy(__v_1)) __v_1 else false
        }
        thisArg = jsOr(thisArg) { null }
        if (jsTypeof(eventName) != "string") {
            throw JSException(JSTypeError("Event name must be a string."))
        }
        val list: JSArray<Any?>? = this._getEventList(eventName, true)
        if (Observable._indexOfListener(list, callback, thisArg) != -1.0) {
            return
        }
        (list ?: jsCannotRead("push")).push(
            jsObjectOf("callback" to callback, "thisArg" to thisArg, "once" to once)
        )
    }

    /**
     * Removes listener(s) for the specified event name.
     *
     * @param eventName Name of the event to attach to.
     * @param callback An optional parameter pointing to a specific listener. If not defined, all
     *   listeners for the event names will be removed.
     * @param thisArg An optional parameter which when set will be used to refine search of the
     *   correct callback which will be removed as event listener.
     */
    fun removeEventListener__Observable(
        eventName: String?,
        callback: ((EventData) -> Unit)? = null,
        thisArg: Any? = null,
    ) {
        var thisArg: Any? = thisArg
        thisArg = jsOr(thisArg) { null }
        if (jsTypeof(eventName) != "string") {
            throw JSException(JSTypeError("Events name(s) must be string."))
        }
        if ((jsTruthy(callback) && jsTypeof(callback) != "function")) {
            throw JSException(JSTypeError("callback must be function."))
        }
        val obs = this._observers ?: return
        val entries: JSArray<Any?>? = obs[jsToString((eventName ?: "undefined"))]
        if (!jsTruthy(entries)) {
            return
        }
        Observable.innerRemoveEventListener(entries, callback, thisArg)
        if (!jsTruthy((entries ?: jsCannotRead("length")).length)) {
            obs.delete(
                jsToString((eventName ?: "undefined"))
            )
        }
    }

    /**
     * Removes listener(s) for the specified event name.
     *
     * @param eventName Name of the event to attach to.
     * @param callback An optional parameter pointing to a specific listener. If not defined, all
     *   listeners for the event names will be removed.
     * @param thisArg An optional parameter which when set will be used to refine search of the
     *   correct callback which will be removed as event listener.
     */
    open fun removeEventListener(
        eventName: String?,
        callback: ((EventData) -> Unit)? = null,
        thisArg: Any? = null,
    ) {
        var thisArg: Any? = thisArg
        thisArg = jsOr(thisArg) { null }
        if (jsTypeof(eventName) != "string") {
            throw JSException(JSTypeError("Events name(s) must be string."))
        }
        if ((jsTruthy(callback) && jsTypeof(callback) != "function")) {
            throw JSException(JSTypeError("callback must be function."))
        }
        val obs = this._observers ?: return
        val entries: JSArray<Any?>? = obs[jsToString((eventName ?: "undefined"))]
        if (!jsTruthy(entries)) {
            return
        }
        Observable.innerRemoveEventListener(entries, callback, thisArg)
        if (!jsTruthy((entries ?: jsCannotRead("length")).length)) {
            obs.delete(
                jsToString((eventName ?: "undefined"))
            )
        }
    }

    /**
     * Removes every listener registered on this instance.
     *
     * @internal
     */
    open fun _clearEventListeners() {
        val obs = this._observers ?: return
        for (eventName in jsKeysOf(obs)) {
            obs.delete(eventName)
        }
    }

    open fun _globalNotify(eventClass: String?, eventType: String?, data: Any?) {
        if (
            jsTruthy(
                Core_data_observable_index._globalEventHandlers[
                        jsToString((eventClass ?: "undefined"))]
            )
        ) {
            val eventName: String =
                jsToString(jsConvertedStringOrNull(jsGet(data, "eventName"))) +
                    jsToString((eventType ?: "undefined"))
            val entries: JSArray<Any?>? =
                (Core_data_observable_index._globalEventHandlers[
                        jsToString((eventClass ?: "undefined"))] ?: JSRecord<JSArray<Any?>>())[
                    eventName]
            if (jsTruthy(entries)) {
                Observable._fireEvent(entries, data)
            }
        }
        if (jsTruthy(Core_data_observable_index._globalEventHandlers["*"])) {
            val eventName: String =
                jsToString(jsConvertedStringOrNull(jsGet(data, "eventName"))) +
                    jsToString((eventType ?: "undefined"))
            val entries: JSArray<Any?>? =
                (Core_data_observable_index._globalEventHandlers["*"] ?: JSRecord<JSArray<Any?>>())[
                    eventName]
            if (jsTruthy(entries)) {
                Observable._fireEvent(entries, data)
            }
        }
    }

    /**
     * Notify this Observable instance with some data. This causes all event handlers on the
     * Observable instance to be called, as well as any 'global' event handlers set on the
     * instance's class.
     *
     * @param data an object that satisfies the EventData interface, though with an optional
     *   'object' property. If left undefined, the 'object' property will implicitly be set as this
     *   Observable instance.
     */
    open fun notify(data: Any?) {
        val noGlobal = Core_data_observable_index._globalEventHandlersCount == 0.0
        val obs = this._observers
        if (noGlobal && (obs == null || obs.obj.isEmpty)) {
            return
        }
        if (noGlobal) {
            val evName: String =
                if (data is EventData) data.eventName
                else jsToString(jsConvertedStringOrNull(jsGet(data, "eventName")))
            val observers: JSArray<Any?>? = obs!![evName]
            if (!jsTruthy(observers)) {
                return
            }
            if (data is EventData) {
                if (data.`object` == null) data.`object` = this
                Observable._fireEvent(observers, data)
            } else {
                jsSet(
                    data,
                    "object",
                    kotlin.run {
                        val __v_1: Any? = jsGet(data, "object")
                        if (jsTruthy(__v_1)) __v_1 else this
                    },
                )
                Observable._fireEvent(observers, EventData.fromJS(data))
            }
            return
        }
        jsSet(
            data,
            "object",
            kotlin.run {
                val __v_1: Any? = jsGet(data, "object")
                if (jsTruthy(__v_1)) __v_1 else this
            },
        )
        val dataWithObject: EventData? = EventData.fromJS(data)
        val eventClass: String? = this.javaClass.simpleName
        this._globalNotify(eventClass, "First", dataWithObject)
        val observers: JSArray<Any?>? =
            obs?.get(jsToString(jsConvertedStringOrNull(jsGet(data, "eventName"))))
        if (jsTruthy(observers)) {
            Observable._fireEvent(observers, dataWithObject)
        }
        this._globalNotify(eventClass, "", dataWithObject)
    }

    /** Notifies all the registered listeners for the property change event. */
    open fun notifyPropertyChange(name: String?, value: Any?, oldValue: Any? = null) {
        if (Core_data_observable_index._globalEventHandlersCount == 0.0) {
            val obs = this._observers
            if (obs == null || obs[Observable.propertyChangeEvent] == null) return
        }
        this.notify(this._createPropertyChangeData(name, value, oldValue))
    }

    /**
     * Checks whether a listener is registered for the specified event name.
     *
     * @param eventName The name of the event to check for.
     */
    open fun hasListeners(eventName: String?): Boolean {
        val obs = this._observers ?: return false
        return obs[eventName ?: "undefined"] != null
    }

    /**
     * This method is intended to be overriden by inheritors to provide additional implementation.
     */
    open fun _createPropertyChangeData(
        propertyName: String?,
        value: Any?,
        oldValue: Any? = null,
    ): Any? {
        return jsObjectOf(
            "eventName" to Observable.propertyChangeEvent,
            "object" to this,
            "propertyName" to propertyName,
            "value" to value,
            "oldValue" to oldValue,
        )
    }

    open fun _emit(eventName: String?) {
        if (Core_data_observable_index._globalEventHandlersCount == 0.0) {
            val obs = this._observers
            if (obs == null || obs[eventName ?: "undefined"] == null) return
        }
        this.notify(
            EventData(eventName = eventName ?: "undefined", `object` = this)
        )
    }

    open fun _getEventList(eventName: String?, createIfNeeded: Boolean? = null): JSArray<Any?>? {
        if (eventName.isNullOrEmpty()) {
            throw JSException(JSTypeError("eventName must be a valid string."))
        }
        val key = eventName
        var obs = this._observers
        var list: JSArray<Any?>? = obs?.get(key)
        if (!jsTruthy(list) && jsTruthy(createIfNeeded)) {
            if (obs == null) {
                obs = JSRecord<JSArray<Any?>>()
                this._observers = obs
            }
            list = JSArray<Any?>()
            obs[key] = list
        }
        return list
    }

    override var jsExpando: JSObject? = null
    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(4).also { __k ->
                if (_observers != null) __k.add("_observers")
                if ((jsMadeBits0 and (1L shl 0)) != 0L) __k.add("_isViewBase")
            }

    override val jsKeys: List<String>
        get() = jsMadeKeys(jsMade, jsDeclaredKeys + (jsExpando?.jsKeys ?: listOf()))

    override val jsClassName: String?
        get() = "Observable"

    override fun jsGet(key: String): Any? =
        when (key) {
            "_isViewBase" -> if ((jsMadeBits0 and (1L shl 0)) != 0L) this._isViewBase else null
            "_observers" -> this._observers ?: JSRecord<JSArray<Any?>>().also { this._observers = it }
            "get" -> jsFunction { __a -> this.get(jsConvertedStringOrNull(__a.getOrNull(0))) }
            "set" ->
                jsFunction { __a ->
                    this.set(jsConvertedStringOrNull(__a.getOrNull(0)), __a.getOrNull(1))
                    null
                }
            "setProperty" ->
                jsFunction { __a ->
                    this.setProperty_(jsConvertedStringOrNull(__a.getOrNull(0)), __a.getOrNull(1))
                    null
                }
            "on" ->
                jsFunction { __a ->
                    this.on(
                        jsConvertedStringOrNull(__a.getOrNull(0)),
                        jsFunction1<EventData, Unit>(__a.getOrNull(1)),
                        __a.getOrNull(2),
                    )
                    null
                }
            "once" ->
                jsFunction { __a ->
                    this.once(
                        jsConvertedStringOrNull(__a.getOrNull(0)),
                        jsFunction1<EventData, Unit>(__a.getOrNull(1)),
                        __a.getOrNull(2),
                    )
                    null
                }
            "off" ->
                jsFunction { __a ->
                    this.off(
                        jsConvertedStringOrNull(__a.getOrNull(0)),
                        jsUnlessNullish(__a.getOrNull(1)) { jsFunction1<EventData, Unit>(it) },
                        __a.getOrNull(2),
                    )
                    null
                }
            "addEventListener" ->
                jsFunction { __a ->
                    this.addEventListener(
                        jsConvertedStringOrNull(__a.getOrNull(0)),
                        jsFunction1<EventData, Unit>(__a.getOrNull(1)),
                        __a.getOrNull(2),
                        jsConvertedBooleanOrNull(__a.getOrNull(3)),
                    )
                    null
                }
            "removeEventListener" ->
                jsFunction { __a ->
                    this.removeEventListener(
                        jsConvertedStringOrNull(__a.getOrNull(0)),
                        jsUnlessNullish(__a.getOrNull(1)) { jsFunction1<EventData, Unit>(it) },
                        __a.getOrNull(2),
                    )
                    null
                }
            "_clearEventListeners" ->
                jsFunction {
                    this._clearEventListeners()
                    null
                }
            "_globalNotify" ->
                jsFunction { __a ->
                    this._globalNotify(
                        jsConvertedStringOrNull(__a.getOrNull(0)),
                        jsConvertedStringOrNull(__a.getOrNull(1)),
                        __a.getOrNull(2),
                    )
                    null
                }
            "notify" ->
                jsFunction { __a ->
                    this.notify(__a.getOrNull(0))
                    null
                }
            "notifyPropertyChange" ->
                jsFunction { __a ->
                    this.notifyPropertyChange(
                        jsConvertedStringOrNull(__a.getOrNull(0)),
                        __a.getOrNull(1),
                        __a.getOrNull(2),
                    )
                    null
                }
            "hasListeners" ->
                jsFunction { __a -> this.hasListeners(jsConvertedStringOrNull(__a.getOrNull(0))) }
            "_createPropertyChangeData" ->
                jsFunction { __a ->
                    this._createPropertyChangeData(
                        jsConvertedStringOrNull(__a.getOrNull(0)),
                        __a.getOrNull(1),
                        __a.getOrNull(2),
                    )
                }
            "_emit" ->
                jsFunction { __a ->
                    this._emit(jsConvertedStringOrNull(__a.getOrNull(0)))
                    null
                }
            "_getEventList" ->
                jsFunction { __a ->
                    this._getEventList(
                        jsConvertedStringOrNull(__a.getOrNull(0)),
                        jsConvertedBooleanOrNull(__a.getOrNull(1)),
                    )
                }
            else -> jsExpandoGet(this, key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "_isViewBase" -> this._isViewBase = jsConvertedBooleanOrNull(value, "_isViewBase")
            "_observers" -> this._observers = jsRecordOrNull<JSArray<Any?>>(value)
            else -> jsExpandoSet(this, key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "get",
            "set",
            "setProperty",
            "on",
            "once",
            "off",
            "addEventListener",
            "removeEventListener",
            "_clearEventListeners",
            "_globalNotify",
            "notify",
            "notifyPropertyChange",
            "hasListeners",
            "_createPropertyChangeData",
            "_emit",
            "_getEventList" -> true
            else -> false
        }

    companion object {
        var propertyChangeEvent: String = "propertyChange"

        /**
         * Please avoid using the static event-handling APIs as they will be removed in future.
         *
         * @deprecated
         */
        fun on(
            eventName: String?,
            callback: (EventData) -> Unit,
            thisArg: Any? = null,
            once: Boolean? = null,
        ) {
            (this ?: jsCannotRead("addEventListener")).addEventListener(
                eventName,
                callback,
                thisArg,
                once,
            )
        }

        /**
         * Please avoid using the static event-handling APIs as they will be removed in future.
         *
         * @deprecated
         */
        fun once(eventName: String?, callback: (EventData) -> Unit, thisArg: Any? = null) {
            (this ?: jsCannotRead("addEventListener")).addEventListener(
                eventName,
                callback,
                thisArg,
                true,
            )
        }

        /**
         * Please avoid using the static event-handling APIs as they will be removed in future.
         *
         * @deprecated
         */
        fun off(eventName: String?, callback: ((EventData) -> Unit)? = null, thisArg: Any? = null) {
            (this ?: jsCannotRead("removeEventListener")).removeEventListener(
                eventName,
                callback,
                thisArg,
            )
        }

        fun innerRemoveEventListener(
            entries: JSArray<Any?>?,
            callback: ((EventData) -> Unit)? = null,
            thisArg: Any? = null,
        ) {
            var i: Double = 0.0
            var __first1 = true
            while (true) {
                if (!__first1) {
                    i += 1.0
                }
                __first1 = false
                if (!(i < (entries ?: jsCannotRead("length")).length)) break
                kotlin.run {
                    val entry: Any? = (entries ?: jsCannotRead(js(i))).element(i)
                    if (
                        (jsTruthy(thisArg) &&
                            (!jsStrictEquals(
                                jsUnlessNullish(jsGet(entry, "callback")) {
                                    jsFunction1<EventData, Unit>(it)
                                },
                                callback,
                            ) || !jsStrictEquals(jsGet(entry, "thisArg"), thisArg)))
                    ) {
                        continue
                    }
                    if (
                        (jsTruthy(callback) &&
                            !jsStrictEquals(
                                jsUnlessNullish(jsGet(entry, "callback")) {
                                    jsFunction1<EventData, Unit>(it)
                                },
                                callback,
                            ))
                    ) {
                        continue
                    }
                    jsSet(entry, "_isRemoved", true)
                    (entries ?: jsCannotRead("splice")).splice(i, 1.0)
                    i -= 1.0
                }
            }
        }

        /**
         * Please avoid using the static event-handling APIs as they will be removed in future.
         *
         * @deprecated
         */
        fun removeEventListener(
            eventName: String?,
            callback: ((EventData) -> Unit)? = null,
            thisArg: Any? = null,
        ) {
            var thisArg: Any? = thisArg
            thisArg = jsOr(thisArg) { null }
            if (jsTypeof(eventName) != "string") {
                throw JSException(JSTypeError("Event name must be a string."))
            }
            if ((jsTruthy(callback) && jsTypeof(callback) != "function")) {
                throw JSException(
                    JSTypeError("Callback, if provided, must be function.")
                )
            }
            val eventClass: String =
                (if (jsConvertedStringOrNull(jsGet(this, "name")) == "Observable") "*"
                else (jsConvertedStringOrNull(jsGet(this, "name")) ?: "undefined"))
            val entries: JSArray<Any?>? =
                Core_data_observable_index._globalEventHandlers
                    ?.get(eventClass)
                    ?.get(jsToString((eventName ?: "undefined")))
            if (!jsTruthy(entries)) {
                return
            }
            val countBeforeRemoval: Double = (entries ?: jsCannotRead("length")).length
            Observable.innerRemoveEventListener(entries, callback, thisArg)
            Core_data_observable_index._globalEventHandlersCount -=
                countBeforeRemoval - (entries ?: jsCannotRead("length")).length
            if (!jsTruthy((entries ?: jsCannotRead("length")).length)) {
                (Core_data_observable_index._globalEventHandlers[eventClass]
                        ?: JSRecord<JSArray<Any?>>())
                    .delete(jsToString((eventName ?: "undefined")))
            }
            val keys: JSArray<String>? =
                (Core_data_observable_index._globalEventHandlers[eventClass]
                        ?: JSRecord<JSArray<Any?>>())
                    .keys
            if ((keys ?: jsCannotRead("length")).length == 0.0) {
                Core_data_observable_index._globalEventHandlers.delete(eventClass)
            }
        }

        /**
         * Please avoid using the static event-handling APIs as they will be removed in future.
         *
         * @deprecated
         */
        fun addEventListener(
            eventName: String?,
            callback: (EventData) -> Unit,
            thisArg: Any? = null,
            once: Boolean? = null,
        ) {
            var thisArg: Any? = thisArg
            var once = once
            once = kotlin.run {
                val __v_1 = once
                if (jsTruthy(__v_1)) __v_1 else false
            }
            thisArg = jsOr(thisArg) { null }
            if (jsTypeof(eventName) != "string") {
                throw JSException(JSTypeError("Event name must be a string."))
            }
            val eventClass: String =
                (if (jsConvertedStringOrNull(jsGet(this, "name")) == "Observable") "*"
                else (jsConvertedStringOrNull(jsGet(this, "name")) ?: "undefined"))
            if (
                !jsTruthy(Core_data_observable_index._globalEventHandlers[eventClass])
            ) {
                Core_data_observable_index._globalEventHandlers[eventClass] =
                    JSRecord<JSArray<Any?>>()
            }
            if (
                !jsTruthy(
                    (Core_data_observable_index._globalEventHandlers[eventClass]
                        ?: JSRecord<JSArray<Any?>>())[jsToString((eventName ?: "undefined"))]
                )
            ) {
                (Core_data_observable_index._globalEventHandlers[eventClass]
                    ?: JSRecord<JSArray<Any?>>())[jsToString((eventName ?: "undefined"))] =
                    JSArray<Any?>()
            }
            if (
                Observable._indexOfListener(
                    (Core_data_observable_index._globalEventHandlers[eventClass]
                        ?: JSRecord<JSArray<Any?>>())[jsToString((eventName ?: "undefined"))],
                    callback,
                    thisArg,
                ) != -1.0
            ) {
                return
            }
            ((Core_data_observable_index._globalEventHandlers[eventClass]
                    ?: JSRecord<JSArray<Any?>>())[jsToString((eventName ?: "undefined"))]
                    ?: JSArray<Any?>())
                .push(jsObjectOf("callback" to callback, "thisArg" to thisArg, "once" to once))
            Core_data_observable_index._globalEventHandlersCount += 1.0
        }

        fun _fireEvent(observers: JSArray<Any?>?, data: Any?) {
            val length: Double = (observers ?: jsCannotRead("length")).length
            if (!jsTruthy(length)) {
                return
            }
            if (length == 1.0) {
                (this ?: jsCannotRead("_handleListenerEntry"))._handleListenerEntry(
                    (observers ?: jsCannotRead("0")).element(0.0),
                    observers,
                    data,
                )
            } else {
                val observersCp: JSArray<Any?>? =
                    (observers ?: jsCannotRead("slice")).slice()
                var i: Double = 0.0
                while (i < length) {
                    val entry: Any? = (observersCp ?: jsCannotRead(js(i))).element(i)
                    (this ?: jsCannotRead("_handleListenerEntry"))._handleListenerEntry(
                        entry,
                        observers,
                        data,
                    )
                    i += 1.0
                }
            }
        }

        fun _handleListenerEntry(entry: Any?, observers: JSArray<Any?>?, data: Any?) {
            if (
                (!jsTruthy(entry) || jsTruthy(jsConvertedBooleanOrNull(jsGet(entry, "_isRemoved"))))
            ) {
                return
            }
            if (jsTruthy(jsConvertedBooleanOrNull(jsGet(entry, "once")))) {
                jsSet(entry, "_isRemoved", true)
                val index: Double =
                    (observers ?: jsCannotRead("indexOf")).indexOf(entry)
                if (index != -1.0) {
                    (observers ?: jsCannotRead("splice")).splice(index, 1.0)
                }
            }
            val returnValue: Any? =
                (if (jsTruthy(jsGet(entry, "thisArg")))
                    jsFunction1<EventData, Unit>(jsGet(entry, "callback"))(EventData.fromJS(data))
                else jsBox(jsCallMethod(entry, "callback", data)))
            if ((returnValue is JSPromise<*>)) {
                (jsPromiseOf<Any?>(returnValue) ?: jsCannotRead("catch")).catch(
                    fun(err: Any?): Any? {
                        jsError(err)
                        return null
                    }
                )
            }
        }

        fun _indexOfListener(
            list: JSArray<Any?>?,
            callback: (EventData) -> Unit,
            thisArg: Any? = null,
        ): Double {
            var thisArg: Any? = thisArg
            thisArg = jsOr(thisArg) { null }
            var i: Double = 0.0
            val length: Double = (list ?: jsCannotRead("length")).length
            while (i < length) {
                val entry: Any? = (list ?: jsCannotRead(js(i))).element(i)
                if (
                    jsStrictEquals(
                        jsUnlessNullish(jsGet(entry, "callback")) {
                            jsFunction1<EventData, Unit>(it)
                        },
                        callback,
                    ) && jsStrictEquals(jsGet(entry, "thisArg"), thisArg)
                ) {
                    return i
                }
                i += 1.0
            }
            return -1.0
        }
    }
}

@AnyThread
class ObservableFromObject : Observable {
    init {
        if (jsMade != null) jsMadeLevel(this, listOf("_map"))
    }

    @JvmField var _map: JSRecord<Any?>? = JSRecord<Any?>()

    constructor() : super()

    override fun get(name: String?): Any? {
        return (this._map ?: jsCannotRead(jsToString((name ?: "undefined"))))[
            jsToString((name ?: "undefined"))]
    }

    /** Updates the specified property with the provided value. */
    override fun set(name: String?, value: Any?) {
        val currentValue: Any? =
            (this._map ?: jsCannotRead(jsToString((name ?: "undefined"))))[
                jsToString((name ?: "undefined"))]
        if (jsStrictEquals(currentValue, value)) {
            return
        }
        val newValue: Any? = WrappedValue.unwrap(value)
        (this._map ?: jsCannotSet(jsToString((name ?: "undefined"))))[
            jsToString((name ?: "undefined"))] = newValue
        this.notifyPropertyChange(name, newValue, currentValue)
    }

    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(5).also { __k ->
                __k.addAll(super.jsDeclaredKeys)
                if (_map != null) __k.add("_map")
            }

    override val jsClassName: String?
        get() = "ObservableFromObject"

    override fun jsGet(key: String): Any? =
        when (key) {
            "_map" -> this._map
            "get" -> jsFunction { __a -> this.get(jsConvertedStringOrNull(__a.getOrNull(0))) }
            "set" ->
                jsFunction { __a ->
                    this.set(jsConvertedStringOrNull(__a.getOrNull(0)), __a.getOrNull(1))
                    null
                }
            else -> super.jsGet(key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "_map" -> this._map = jsRecordOrNull<Any?>(value)
            else -> super.jsSet(key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "get",
            "set" -> true
            else -> super<Observable>.jsHasMember(key)
        }
}

@AnyThread
object Core_data_observable_index {
    @JvmField var _wrappedIndex: Double = 0.0
    @JvmField var _wrappedValues: JSArray<WrappedValue> = JSArray<WrappedValue>()
    @JvmField
    val _globalEventHandlers: JSRecord<JSRecord<JSArray<Any?>>> =
        JSRecord<JSRecord<JSArray<Any?>>>()
    @JvmField var _globalEventHandlersCount: Double = 0.0

    fun defineNewProperty(target: ObservableFromObject?, propertyName: String?) {
        jsDefineProperty(
            target,
            jsToString((propertyName ?: "undefined")),
            jsObjectOf(
                "get" to
                    {
                        ((target ?: jsCannotRead("_map"))._map
                            ?: jsCannotRead(jsToString((propertyName ?: "undefined"))))[
                            jsToString((propertyName ?: "undefined"))]
                    },
                "set" to
                    { value: Any? ->
                        (target ?: jsCannotRead("set")).set(propertyName, value)
                    },
                "enumerable" to true,
                "configurable" to true,
            ),
        )
    }

    fun addPropertiesFromObject(
        observable: ObservableFromObject?,
        source: Any?,
        recursive: Boolean = false,
    ) {
        jsObjectKeys(source)
            .forEach({ prop: String? ->
                var value: Any? = jsGet(source, jsToString((prop ?: "undefined")))
                if (
                    kotlin.run {
                        val __v_1 = jsAnd(recursive && !JSArray.isArray(value)) { value }
                        if (jsTruthy(__v_1)) jsTypeof(value) == "object"
                        else jsConvertedBooleanOrFalse(__v_1)
                    } && !((value is Observable))
                ) {
                    value = Core_data_observable_index.fromObjectRecursive(value)
                }
                Core_data_observable_index.defineNewProperty(observable, prop)
                (observable ?: jsCannotRead("set")).set(prop, value)
            })
    }

    /**
     * Creates an Observable instance and sets its properties according to the supplied JavaScript
     * object. param obj - A JavaScript object used to initialize nativescript Observable instance.
     */
    fun fromObject(source: Any?): Observable? {
        val observable: ObservableFromObject = ObservableFromObject()
        Core_data_observable_index.addPropertiesFromObject(observable, source, false)
        return observable
    }

    /**
     * Creates an Observable instance and sets its properties according to the supplied JavaScript
     * object. This function will create new Observable for each nested object (expect arrays and
     * functions) from supplied JavaScript object. param obj - A JavaScript object used to
     * initialize nativescript Observable instance.
     */
    fun fromObjectRecursive(source: Any?): Observable? {
        val observable: ObservableFromObject = ObservableFromObject()
        Core_data_observable_index.addPropertiesFromObject(observable, source, true)
        return observable
    }

    fun __init() {
        try {
            _wrappedValues =
                jsArrayOf<WrappedValue>(
                    WrappedValue(jsNull),
                    WrappedValue(jsNull),
                    WrappedValue(jsNull),
                    WrappedValue(jsNull),
                    WrappedValue(jsNull),
                )
        } catch (__e: Throwable) {
            jsReportThrown(__e)
        }
    }
}
