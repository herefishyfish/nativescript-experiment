package org.nativescript.kit

// Values as translated TypeScript holds them: `any`/`unknown` is `Any?`, Kotlin's
// `null` is `undefined`, `jsNull` is `null`, numbers are `Double`, `void` is `Unit`,
// objects are classes compared by identity, functions are Kotlin function values.
// Plain JVM: the differential tests run this package on the host.

/** JavaScript `null`. `undefined` is Kotlin's `null`. */
object JSNull {
    override fun toString(): String = "null"
}

val jsNull: JSNull get() = JSNull

/**
 * A typed slot that may hold undefined, null or a `T`, where the program tells null from undefined (a
 * `T | null | undefined` whose code compares it with either). It holds its value as script does: Kotlin's null is
 * undefined, `jsNull` null.
 */
class JSNullish<out T> private constructor(@JvmField val jsAny: Any?) {
    /** Its value, with null and undefined both Kotlin's null. */
    @Suppress("UNCHECKED_CAST")
    val optional: T? get() = if (jsAny === JSNull) null else jsAny as T?

    /** Its value where a typed use needs one: JavaScript's TypeError reading `key` when it is null or undefined. */
    @Suppress("UNCHECKED_CAST")
    fun present(key: String): T = if (jsAny == null) jsCannotRead(key) else if (jsAny === JSNull) jsCannotReadNull(key) else jsAny as T

    /** Its value where a member of it is set: JavaScript's TypeError setting `key` when it is null or undefined. */
    @Suppress("UNCHECKED_CAST")
    fun presentToSet(key: String): T = if (jsAny == null) jsCannotSet(key) else if (jsAny === JSNull) throw JSException(JSTypeError("Cannot set properties of null (setting '$key')")) else jsAny as T

    /** Strict equality, as `indexOf`, `includes` and a Set's or Map's keys compare: null is only null, undefined only undefined. */
    override fun equals(other: Any?): Boolean = other is JSNullish<*> && jsStrictEquals(jsAny, other.jsAny)

    override fun hashCode(): Int = jsAny?.hashCode() ?: 0

    companion object {
        @JvmField val Undefined: JSNullish<Nothing> = JSNullish(null)
        @JvmField val Null: JSNullish<Nothing> = JSNullish(JSNull)

        /** A typed value whose null is undefined. */
        fun <T> of(value: T?): JSNullish<T> = if (value == null) Undefined else JSNullish(value)

        /** A typed value whose null is JavaScript's null. */
        fun <T> ofNull(value: T?): JSNullish<T> = if (value == null) Null else JSNullish(value)

        /** An untyped value: `jsNull` is null and null undefined; a present one is `present`'s (which throws the TypeError for another type). */
        fun <T> ofAny(value: Any?, present: (Any) -> T): JSNullish<T> {
            val v = jsBox(value)
            return if (v == null) Undefined else if (v === JSNull) Null else JSNullish(present(v))
        }
    }
}

/** A field read untyped: null where the object notes the key as set to null (`jsNulls`), else its value. */
fun jsNullable(value: Any?, nulls: Set<String>?, key: String): Any? = if (value == null && nulls?.contains(key) == true) jsNull else value

/** A value typed `T | null`, which Kotlin holds as a nullable, read untyped: null is JavaScript's null. */
fun jsNulled(value: Any?): Any? = value ?: jsNull

/** A map value of `T | null` values read untyped: a missing one is undefined, a held null null. */
fun <K, V> jsNulledEntry(map: JSMap<K, V>, key: K): Any? = if (map.has(key)) jsNulled(map.get(key)) else null

/** An array element of `T | null` values read untyped: past the end is undefined, a held null null. */
fun <T> jsNulledElement(array: JSArray<T>, index: Double): Any? {
    val k = index.toInt()
    return if (k.toDouble() == index && k >= 0 && k < array.storage.size) jsNulled(array.storage[k]) else null
}

/** The keys of `obj` among `keys` that hold null, for a typed object read from it. */
fun jsNullKeys(obj: Any?, keys: List<String>): MutableSet<String>? {
    val dynamic = obj as? JSDynamic ?: return null
    val nulls = keys.filter { dynamic.jsGet(it) is JSNull }
    return if (nulls.isEmpty()) null else nulls.toMutableSet()
}

/** The keys of `obj` among `keys` that it holds as undefined, for a typed object read from it. */
fun jsUnsetKeys(obj: Any?, keys: List<String>): MutableSet<String>? {
    val dynamic = obj as? JSDynamic ?: return null
    val own = dynamic.jsKeys
    val unset = keys.filter { it in own && dynamic.jsGet(it) == null }
    return if (unset.isEmpty()) null else unset.toMutableSet()
}

/** An object literal's keys that hold null: `known` ones, and those of `values` (untyped values it was given) that are null. */
fun jsNullKeysOf(known: List<String>, vararg values: Pair<String, Any?>): MutableSet<String>? {
    val nulls = known + values.filter { it.second is JSNull }.map { it.first }
    return if (nulls.isEmpty()) null else nulls.toMutableSet()
}

/** A field written untyped: the keys noted as holding null once `value` is written at `key`. */
fun jsNoteNull(nulls: MutableSet<String>?, key: String, value: Any?): MutableSet<String>? =
    if (value is JSNull) (nulls ?: mutableSetOf()).also { it.add(key) } else nulls?.also { it.remove(key) }

/** A string, number or boolean field written untyped, whose storage can only hold its zero: the keys noted as holding undefined (`jsUnset`) once `value` is written at `key`. */
fun jsNoteUnset(unset: MutableSet<String>?, key: String, value: Any?): MutableSet<String>? =
    if (value == null) (unset ?: mutableSetOf()).also { it.add(key) } else unset?.also { it.remove(key) }

/** Such a field read untyped: the null or undefined it notes, else its value. */
fun jsNotedNullish(value: Any?, nulls: Set<String>?, unset: Set<String>?, key: String): Any? =
    if (nulls?.contains(key) == true) jsNull else if (unset?.contains(key) == true) null else value

/** An object literal's optional fields given null or undefined, as its values run: the keys its shape notes (`jsNulls`, `jsUnset`). */
class JSLiteralKeys(var nulls: MutableSet<String>? = null, var unset: MutableSet<String>? = null) {
    /** An untyped value, before it is converted to the field's type, which holds null and undefined both as Kotlin's null. */
    fun untyped(key: String, value: Any?): Any? {
        if (value == null) unset = (unset ?: mutableSetOf()).also { it.add(key) } else if (value is JSNull) nulls = (nulls ?: mutableSetOf()).also { it.add(key) }
        return value
    }

    /** A typed value, whose null is undefined. */
    fun <T> typed(key: String, value: T): T {
        if (value == null) unset = (unset ?: mutableSetOf()).also { it.add(key) }
        return value
    }

    /** A typed value, whose null is null. */
    fun <T> nulled(key: String, value: T): T {
        if (value == null) nulls = (nulls ?: mutableSetOf()).also { it.add(key) }
        return value
    }
}

/**
 * A class's instance whose keys a write can make out of its fields' declared order (assign mode's fields without an
 * initializer, a field deleted and written again): `jsOrder` is null while the keys run in `jsFieldKeys`' order.
 */
interface JSKeyOrdered {
    var jsOrder: List<String>?
    val jsFieldKeys: List<String>
    /** The keys script gave the object (its expando's), which `jsFieldKeys`' order puts after the fields. */
    val jsAddedKeys: List<String> get() = listOf()
}

/** Whether a key made now needs noting: the fields' order alone no longer places it last. */
val JSKeyOrdered.jsKeysNoted: Boolean get() = jsOrder != null || jsAddedKeys.isNotEmpty()

/**
 * `key` made just now: last among the keys. `early`: made before its class's level of the constructor started, so before
 * keys its static place is after.
 */
fun JSKeyOrdered.jsKeyMade(key: String, early: Boolean = false) {
    val keys = jsOrderedKeys(jsOrder, jsFieldKeys + jsAddedKeys)
    if (jsOrder == null && !early && keys.lastOrNull() == key) return
    jsOrder = keys.filter { it != key } + key
}

/**
 * A library class's instance whose fields declared without a value are keys from their first write: a bit each tells which
 * are, and `jsMade` is null until one is written, then lists every key made since, in the order made (such a field, a later
 * constructor level's keys, a key script adds).
 */
interface JSKeysMade {
    var jsMade: MutableList<String>?
    /** Its declared fields' keys present, in the order its constructor makes them. */
    val jsDeclaredKeys: List<String>
}

/** A key made now, last in the record (the class's `jsMadeNote<k>` tells a field's first write). */
fun jsMadeNote(o: JSKeysMade, key: String) {
    val made = o.jsMade
    if (made == null) o.jsMade = ArrayList<String>(4).also { it.add(key) } else made.add(key)
}

/** A key made anew once the record began (a key script adds, maybe again after a delete): last. */
fun jsMadeAgain(o: JSKeysMade, key: String) {
    val made = o.jsMade ?: return
    made.remove(key)
    made.add(key)
}

/** A constructor level's keys, made as it starts: last, where a base level began the record; a key made already keeps its place. */
fun jsMadeLevel(o: JSKeysMade, keys: List<String>) {
    val made = o.jsMade ?: return
    for (k in keys) if (k !in made) made.add(k)
}

/** An object's present keys `keys` (in their static order) with those its record `made` notes last, in the record's order. */
fun jsMadeKeys(made: List<String>?, keys: List<String>): List<String> {
    if (made == null) return keys
    return keys.filter { it !in made } + made.filter { it in keys }
}

/** An object's present field keys `keys` in the order `order` notes, any it lacks after. */
fun jsOrderedKeys(order: List<String>?, keys: List<String>): List<String> {
    if (order == null) return keys
    return order.filter { it in keys } + keys.filter { it !in order }
}

/**
 * An object whose properties dynamic code reaches by name (`o[key]`, JSON, `console.log`):
 * plain objects (`JSObject`) and the classes generated for TypeScript classes and interfaces.
 * A null `jsClassName` prints as a plain object (`{ a: 1 }`), otherwise as `Name { a: 1 }`.
 */
interface JSDynamic {
    fun jsGet(key: String): Any?
    fun jsSet(key: String, value: Any?)
    val jsKeys: List<String>
    val jsClassName: String?
    /** A member the class declares (an accessor, a method), which `in` finds though it is no own key. */
    fun jsHasMember(key: String): Boolean = false
    /** A symbol-keyed field or method the class itself declares (backed by `JSKeyIndex` where present), without allocating lists or closures. */
    fun jsHasDeclaredSymbol(key: String): Boolean = false
}

/** Fast zero-closure native symbol dispatch for hot kit classes (`View`, `LayoutBase`, `FlexboxLayout`, `TextBase`). */
interface JSNativeSymbolDispatch {
    fun jsInvokeSymbol0(key: String, notFound: Any?): Any? = notFound
    fun jsInvokeSymbol1(key: String, value: Any?): Boolean = false
}

/** A class with its own `toString()`, which JavaScript's string conversion calls. */
interface JSStringConvertible

/** A class with its own `valueOf()`, which ToPrimitive calls before `toString()` (arithmetic, comparisons, `+`). */
interface JSValueOf {
    fun jsValueOf(): Any?
}

/** A value as JavaScript sees it: `Unit` (a void result) is undefined, a `JSNullish` the value it holds. */
fun jsBox(value: Any?): Any? = if (value === Unit) null else if (value is JSNullish<*>) value.jsAny else value

/** Whether `value` is a function value. */
fun jsIsFunction(value: Any?): Boolean = value is Function<*> || value is JSFunction || value is JavaMethodRef

/** The numeric value of a JVM number a native API returned. */
fun jsNumeric(value: Any?): Double? = when (value) {
    is Double -> value
    is Int -> value.toDouble()
    is Float -> value.toDouble()
    is Long -> value.toDouble()
    is Short -> value.toDouble()
    is Byte -> value.toDouble()
    else -> null
}

/** `a < b` for strings: UTF-16 code unit order, which Kotlin's `compareTo` is. */
fun jsStringLess(a: String, b: String): Boolean = a < b

/** The array index a property key names (`"0"`…`"4294967294"`), if it names one. */
fun jsArrayIndex(key: String): Long? {
    val n = key.length
    if (n == 0 || n > 10) return null
    val first = key[0]
    if (first !in '0'..'9') return null
    if (first == '0') return if (n == 1) 0L else null
    var v = 0L
    for (c in key) {
        if (c !in '0'..'9') return null
        v = v * 10 + (c - '0')
    }
    return if (v < 4_294_967_295L) v else null
}

// Plain objects

/** An object literal `{ k: v, … }`: its keys defined in the order given. */
fun jsObjectOf(vararg entries: Pair<String, Any?>): JSObject = JSObject(*entries)

/**
 * A plain JavaScript object. Own keys enumerate in JavaScript order: array-index keys
 * ascending, then the other keys in insertion order.
 */
class JSObject() : JSDynamic, JSSymbolKeyed, JSAccessorKeyed, JSReactiveConvertible {
    private var _storage: HashMap<String, Any?>? = null
    private var indexKeys: ArrayList<Long>? = null
    private var _namedKeys: ArrayList<String>? = null
    internal val storage: Map<String, Any?> get() = _storage ?: emptyMap()
    internal val namedKeys: List<String> get() = _namedKeys ?: emptyList()
    /** Properties that are accessors or not plain writable, enumerable, configurable data. */
    private var slots: HashMap<String, JSPropertySlot>? = null
    internal var hasSymbols = false
    internal var isPrototype = false
    var extensible = true
        private set
    var jsTracker: JSTracker? = null

    /** Created without a prototype (`Object.create(null)`, a match's `groups`): inspect prints `[Object: null prototype]`. */
    var jsNullPrototype = false

    /** What weak collections hold for this object as their key. */
    internal var weakSlots: JSWeakSlots? = null

    /** True when this object has only plain enumerable string keys, no prototype, and no reactive tracker. */
    internal val isPlainFast: Boolean
        get() = indexKeys == null && !hasSymbols && slots == null && jsPrototype == null && jsTracker == null

    /** True when this object holds zero own keys. */
    internal val isEmpty: Boolean
        get() = _storage == null || _storage!!.isEmpty()

    /** Direct raw lookup on `_storage` for internal symbol keys (never accessors or array indices). */
    internal fun hasDirect(key: String): Boolean = _storage?.containsKey(key) == true

    internal fun getDirect(key: String): Any? = _storage?.get(key)

    internal fun setDirect(key: String, value: Any?) {
        var st = _storage
        if (st == null) {
            st = HashMap(4)
            _storage = st
        }
        val existed = st.containsKey(key)
        st[key] = value
        if (!existed) {
            if (jsIsSymbolKey(key)) hasSymbols = true
            var nk = _namedKeys
            if (nk == null) {
                nk = ArrayList(4)
                _namedKeys = nk
            }
            nk.add(key)
        }
        if (isPrototype) JSPrototypes.onPrototypeMutated()
    }

    internal fun deleteDirect(key: String): Boolean {
        val st = _storage ?: return true
        if (!st.containsKey(key)) return true
        st.remove(key)
        _namedKeys?.remove(key)
        if (isPrototype) JSPrototypes.onPrototypeMutated()
        return true
    }

    /** Snapshot of own symbol key strings, or null if this object holds no symbols. */
    internal fun copySymbolKeys(): ArrayList<String>? {
        if (!hasSymbols) return null
        val nk = _namedKeys ?: return null
        var out: ArrayList<String>? = null
        var i = 0
        val n = nk.size
        while (i < n) {
            val k = nk[i]
            if (jsIsSymbolKey(k)) {
                if (out == null) out = ArrayList(4)
                out.add(k)
            }
            i++
        }
        return out
    }

    constructor(entries: List<Pair<String, Any?>>) : this() {
        for ((k, v) in entries) define(k, v)
    }

    constructor(vararg entries: Pair<String, Any?>) : this() {
        for ((k, v) in entries) define(k, v)
    }

    /** The prototype `Object.create(proto)` gave: a key the object lacks is read from it. */
    var jsPrototype: Any? = null

    operator fun get(key: String): Any? {
        val s = slots
        if (s != null && s.isNotEmpty()) s[key]?.get?.let { return it(this) }
        val st = _storage
        jsPrototype?.let { proto -> if (st == null || !st.containsKey(key)) return jsBox(proto).let { p -> if (p is JSObject) p.get(key, this) else jsGet(p, key) } }
        val tracker = jsTracker ?: return st?.get(key)
        tracker.track()
        return jsReactiveAny(st?.get(key))
    }

    /** `object[key]` read for `receiver`, which an accessor sees as `this` (an instance reading its prototype's). */
    fun get(key: String, receiver: Any?): Any? {
        val s = slots
        if (s != null && s.isNotEmpty()) s[key]?.let { if (it.isAccessor) return it.get?.invoke(receiver) }
        val proto = jsBox(jsPrototype)
        if (proto is JSObject && (_storage == null || !_storage!!.containsKey(key))) return proto.get(key, receiver)
        return this[key]
    }

    /** The object of the prototype chain that has `key`, the object itself excluded. */
    private fun inheritedHolder(key: String): JSObject? {
        var p = jsBox(jsPrototype)
        while (p is JSObject) {
            if (p._storage?.containsKey(key) == true) return p
            p = jsBox(p.jsPrototype)
        }
        return null
    }

    /** The getter of an accessor property; it takes the receiver as `this`. */
    fun getter(key: String): ((Any?) -> Any?)? = slots?.get(key)?.takeIf { it.isAccessor }?.get

    /** The setter of an accessor property; it takes the receiver as `this`. */
    fun setter(key: String): ((Any?, Any?) -> Unit)? = slots?.get(key)?.takeIf { it.isAccessor }?.set

    operator fun set(key: String, value: Any?) = put(key, value)

    /** Fast property insertion for `JSON.parse` / `JSRecord` on a freshly created object. */
    internal fun defineParsed(key: String, value: Any?) {
        if (key.isEmpty() || key[0] !in '0'..'9') {
            val st = _storage ?: HashMap<String, Any?>(4).also { _storage = it }
            val existed = st.containsKey(key)
            st[key] = value
            if (!existed) {
                val nk = _namedKeys ?: ArrayList<String>(4).also { _namedKeys = it }
                nk.add(key)
                if (jsIsSymbolKey(key)) hasSymbols = true
            }
        } else {
            define(key, value)
        }
    }

    /**
     * `object[key] = value` in strict code: a read-only property, a getter without a setter
     * or a new key on an object that is not extensible throws a TypeError.
     */
    fun put(key: String, value: Any?) {
        val slot = slots?.get(key)
        if (slot != null) {
            if (slot.isAccessor) {
                val setter = slot.set ?: throw JSException(JSTypeError("Cannot set property $key of #<Object> which has only a getter"))
                return setter(this, value)
            }
            if (!slot.writable) throw JSException(JSTypeError("Cannot assign to read only property '$key' of object '#<Object>'"))
        } else if (_storage == null || !_storage!!.containsKey(key)) {
            // OrdinarySet: an inherited accessor runs with this object as `this`; an inherited read-only value refuses.
            if (jsPrototype != null) {
                inheritedHolder(key)?.slots?.get(key)?.let { inherited ->
                    if (inherited.isAccessor) {
                        val setter = inherited.set ?: throw JSException(JSTypeError("Cannot set property $key of #<Object> which has only a getter"))
                        return setter(this, value)
                    }
                    if (!inherited.writable) throw JSException(JSTypeError("Cannot assign to read only property '$key' of object '#<Object>'"))
                }
            }
            if (!extensible) throw JSException(JSTypeError("Cannot add property $key, object is not extensible"))
        }
        val tracker = jsTracker
        if (tracker == null) { define(key, value); return }
        val had = _storage?.containsKey(key) == true
        val old = _storage?.get(key)
        define(key, value)
        if (had && jsSameValue(old, value)) return
        tracker.trigger()
    }

    /** `Object.defineProperty(object, key, descriptor)`; attributes the descriptor leaves out are false for a new property. */
    fun defineProperty(key: String, d: JSPropertyDescriptor) {
        val st = _storage
        val exists = st != null && st.containsKey(key)
        val slot = slots?.get(key) ?: JSPropertySlot(enumerable = exists, writable = exists, configurable = exists)
        if (!exists && !extensible) throw JSException(JSTypeError("Cannot define property $key, object is not extensible"))
        if (exists && !slot.configurable) {
            val changes = d.get != null || d.set != null || d.configurable == true || (d.enumerable != null && d.enumerable != slot.enumerable) ||
                (!slot.writable && (d.writable == true || (d.hasValue && !jsSameValue(d.value, st!![key]))))
            if (changes) throw JSException(JSTypeError("Cannot redefine property: $key"))
        }
        if (d.get != null || d.set != null) {
            slot.get = d.get; slot.set = d.set; slot.rawGet = d.rawGet; slot.rawSet = d.rawSet; slot.isAccessor = true; slot.writable = false
        } else if (d.hasValue || d.writable != null) {
            if (slot.isAccessor) { slot.get = null; slot.set = null; slot.rawGet = null; slot.rawSet = null; slot.isAccessor = false }
        }
        d.enumerable?.let { slot.enumerable = it }
        d.writable?.let { slot.writable = it }
        d.configurable?.let { slot.configurable = it }
        define(key, if (slot.isAccessor) null else if (d.hasValue) d.value else st?.get(key))
        if (slot.isPlain) slots?.remove(key) else (slots ?: HashMap<String, JSPropertySlot>(4).also { slots = it })[key] = slot
        if (isPrototype) JSPrototypes.onPrototypeMutated()
        jsTracker?.trigger()
    }

    /** `Object.getOwnPropertyDescriptor(object, key)`. */
    fun descriptor(key: String): JSObject? {
        val st = _storage ?: return null
        if (!st.containsKey(key)) return null
        val slot = slots?.get(key) ?: JSPropertySlot()
        if (slot.isAccessor) {
            val g = slot.get
            val s = slot.set
            return JSObject(listOf(
                Pair("get", slot.rawGet ?: g?.let { JSMethod(0) { self, _ -> it(self) } }),
                Pair("set", slot.rawSet ?: s?.let { JSMethod(1) { self, args -> it(self, args.getOrNull(0)); null } }),
                Pair("enumerable", slot.enumerable), Pair("configurable", slot.configurable)))
        }
        return JSObject(listOf(Pair("value", st[key]), Pair("writable", slot.writable), Pair("enumerable", slot.enumerable), Pair("configurable", slot.configurable)))
    }

    /** `Object.freeze`, `Object.seal`, `Object.preventExtensions`. */
    fun restrict(sealed: Boolean, frozen: Boolean) {
        extensible = false
        if (!sealed && !frozen) return
        val st = _storage ?: return
        val s = slots ?: HashMap<String, JSPropertySlot>(st.size).also { slots = it }
        val idx = indexKeys
        if (idx != null) {
            for (n in idx) {
                val key = n.toString()
                val slot = s[key] ?: JSPropertySlot()
                slot.configurable = false
                if (frozen && !slot.isAccessor) slot.writable = false
                s[key] = slot
            }
        }
        val nk = _namedKeys
        if (nk != null) {
            for (key in nk) {
                val slot = s[key] ?: JSPropertySlot()
                slot.configurable = false
                if (frozen && !slot.isAccessor) slot.writable = false
                s[key] = slot
            }
        }
    }

    val isSealed: Boolean get() = !extensible && (_storage == null || _storage!!.keys.all { !(slots?.get(it) ?: JSPropertySlot()).configurable })
    val isFrozen: Boolean get() = !extensible && (_storage == null || _storage!!.keys.all { val s = slots?.get(it) ?: JSPropertySlot(); !s.configurable && (s.isAccessor || !s.writable) })

    override fun jsAccessorKind(key: String): String? {
        val slot = slots?.get(key) ?: return null
        if (!slot.isAccessor) return null
        return if (slot.get != null && slot.set != null) "Getter/Setter" else if (slot.get != null) "Getter" else "Setter"
    }

    /** `Object.getOwnPropertyNames(object)`: string keys, enumerable or not. */
    val ownPropertyNames: List<String>
        get() {
            val idx = indexKeys
            val nk = _namedKeys ?: emptyList()
            if (idx == null && !hasSymbols) return nk
            val names = if (hasSymbols) nk.filter { !jsIsSymbolKey(it) } else nk
            return if (idx == null || idx.isEmpty()) names else idx.map { it.toString() } + names
        }

    private fun define(key: String, value: Any?) {
        val st = _storage ?: HashMap<String, Any?>(4).also { _storage = it }
        if (st.containsKey(key)) { st[key] = value; return }
        st[key] = value
        val index = if (key.isNotEmpty() && key[0] in '0'..'9') jsArrayIndex(key) else null
        if (index != null) {
            val idx = indexKeys ?: ArrayList<Long>(4).also { indexKeys = it }
            var low = 0
            var high = idx.size
            while (low < high) {
                val mid = (low + high) / 2
                if (idx[mid] < index) low = mid + 1 else high = mid
            }
            idx.add(low, index)
        } else {
            if (jsIsSymbolKey(key)) hasSymbols = true
            val nk = _namedKeys ?: ArrayList<String>(4).also { _namedKeys = it }
            nk.add(key)
        }
        if (isPrototype) JSPrototypes.onPrototypeMutated()
    }

    /** `key in object` for own keys. */
    fun has(key: String): Boolean {
        jsTracker?.track()
        return _storage?.containsKey(key) == true
    }

    /** `delete object[key]`. */
    fun delete(key: String): Boolean {
        slots?.get(key)?.let { if (!it.configurable) return false }
        slots?.remove(key)
        val st = _storage ?: return true
        if (!st.containsKey(key)) return true
        st.remove(key)
        val index = if (key.isNotEmpty() && key[0] in '0'..'9') jsArrayIndex(key) else null
        if (index != null) indexKeys?.remove(index) else _namedKeys?.remove(key)
        if (isPrototype) JSPrototypes.onPrototypeMutated()
        jsTracker?.trigger()
        return true
    }

    val keys: List<String>
        get() {
            jsTracker?.track()
            val nk = _namedKeys
            val idx = indexKeys
            val s = slots
            if ((idx == null || idx.isEmpty()) && !hasSymbols && (s == null || s.isEmpty())) {
                return if (nk == null || nk.isEmpty()) emptyList() else nk.toList()
            }
            val names = if (nk == null) emptyList() else if (hasSymbols) nk.filter { !jsIsSymbolKey(it) } else nk
            val all = if (idx == null || idx.isEmpty()) names else idx.map { it.toString() } + names
            return if (s == null || s.isEmpty()) all else all.filter { s[it]?.enumerable ?: true }
        }

    /** Fast non-copying key list when this object is plain and only read for iteration. */
    internal fun fastKeysView(): List<String> {
        jsTracker?.track()
        val nk = _namedKeys
        val idx = indexKeys
        val s = slots
        if ((idx == null || idx.isEmpty()) && !hasSymbols && (s == null || s.isEmpty())) {
            return if (nk == null || nk.isEmpty()) emptyList() else nk
        }
        return keys
    }

    override val jsSymbolKeys: List<String>
        get() {
            jsTracker?.track()
            val nk = _namedKeys
            return if (!hasSymbols || nk == null) emptyList() else nk.filter { jsIsSymbolKey(it) }
        }

    override fun jsCollectSymbolKeys(out: MutableList<String>) {
        jsTracker?.track()
        if (!hasSymbols) return
        val nk = _namedKeys ?: return
        for (i in 0 until nk.size) {
            val k = nk[i]
            if (jsIsSymbolKey(k)) out.add(k)
        }
    }

    override fun jsHasDeclaredSymbol(key: String): Boolean = has(key)

    override fun jsGet(key: String): Any? = this[key]
    override fun jsSet(key: String, value: Any?) { this[key] = value }
    override val jsKeys: List<String> get() = keys
    override var jsClassName: String? = null

    override fun jsMakeReactive() {
        if (jsTracker == null) jsTracker = JSTracker()
    }

    override fun toString(): String = jsInspect(this)
}
