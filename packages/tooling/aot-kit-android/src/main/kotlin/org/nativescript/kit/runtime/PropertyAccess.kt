package org.nativescript.kit

// Property access

/** `object?.key`: undefined when the object is undefined or null. */
fun jsGetOptional(target: Any?, key: String): Any? = if (target == null || target === JSNull) null else jsGet(target, key)

/** `object[key]` / `object.key` on a dynamic value. Reading from undefined or null throws a TypeError. */
/** `Object.create(proto)`. */
fun jsObjectCreate(proto: Any?): JSObject = JSObject().also { if (jsBox(proto) === JSNull) it.jsNullPrototype = true else it.jsPrototype = proto }

/** `Object.create(proto, propertiesObject)`. */
fun jsObjectCreate(proto: Any?, props: Any?): JSObject {
    val obj = jsObjectCreate(proto)
    if (!jsIsNullish(props)) jsDefineProperties(obj, props)
    return obj
}

fun jsGet(target: Any?, key: String): Any? = if (key == "constructor" && target != null && target !== JSNull && target !is JSObject && target !is Class<*> && !(target is JSTypedArray<*, *> && target.isPrototype)) jsConstructorOf(target) else when (target) {
    null -> throw JSException(JSTypeError("Cannot read properties of undefined (reading '$key')"))
    JSNull -> throw JSException(JSTypeError("Cannot read properties of null (reading '$key')"))
    // What every object inherits (`{}.toString`), where the object has nothing of that name.
    is JSObject -> target.jsGet(key) ?: if (!target.has(key) && !target.jsNullPrototype) (if (JSPrototypes.objectPrototype.has(key)) JSPrototypes.objectPrototype.get(key, target) else if (key == "constructor") jsObjectBuiltin else null) else null
    is JSDynamic -> target.jsGet(key) ?: if (key == "toString" && target is JSStringConvertible) JSMethod { r, _ -> (r as? JSStringConvertible)?.toString() ?: jsToString(r) } else if (target !is JSExpando && !target.jsHasMember(key) && key !in target.jsKeys) JSPrototypes.value(target.javaClass, key, target) else null
    is JSArray<*> -> when {
        key == "length" -> target.size.toDouble()
        key == "raw" -> jsTemplateRawIfPresent(target) ?: target.jsProperties?.takeIf { it.has(key) }?.get(key, target)
        // A named or descriptor-backed property set on the array (`arr.label = …`, Object.defineProperty) before index/methods.
        target.jsProperties?.has(key) == true -> target.jsProperties?.get(key, target)
        else -> {
            val idx = jsArrayIndex(key)
            if (idx != null) { if (idx < target.size) target.storage[idx.toInt()] else null }
            else jsArrayMethod(target, key) ?: jsArrayGenericMethod(key)
        }
    }
    is String -> when {
        key == "length" -> target.length.toDouble()
        else -> jsArrayIndex(key)?.let { if (it < target.length) target[it.toInt()].toString() else null } ?: jsStringMethod(target, key)
    }
    is Pair<*, *> -> when (key) { "0" -> target.first; "1" -> target.second; "length" -> 2.0; else -> null }
    is Triple<*, *, *> -> when (key) { "0" -> target.first; "1" -> target.second; "2" -> target.third; "length" -> 3.0; else -> null }
    is JSMap<*, *> -> if (key == "size") target.size else jsMapMethod(target, key)
    is JSSet<*> -> if (key == "size") target.size else jsSetMethod(target, key)
    is JSFunction, is JSMethod, is Function<*> -> jsFunctionGet(target, key)
    is Double -> jsNumberMethod(target, key)
    is Boolean -> jsBooleanMethod(target, key)
    is JSBigInt -> jsBigIntMethod(target, key)
    is JSSymbol, Unit -> null
    is Class<*> -> jsClassGet(target, key)
    else -> jsJavaGet(target, key)
}

/** `object[key] = value` on a dynamic value. Writing to undefined or null throws a TypeError. */
fun jsSet(target: Any?, key: String, value: Any?) {
    when (target) {
        null -> throw JSException(JSTypeError("Cannot set properties of undefined (setting '$key')"))
        JSNull -> throw JSException(JSTypeError("Cannot set properties of null (setting '$key')"))
        is JSObject -> target.put(key, value)
        is JSDynamic -> {
            val level = jsRestriction(target)
            if (level > 0) {
                if (key !in target.jsKeys) throw JSException(JSTypeError("Cannot add property $key, object is not extensible"))
                if (level == 3) throw JSException(JSTypeError("Cannot assign to read only property '$key' of object '#<Object>'"))
            }
            if (target !is JSExpando && !target.jsHasMember(key)) {
                val protoSet = JSPrototypes.setter(target.javaClass, key)
                if (protoSet != null && key !in target.jsKeys) { protoSet(target, value); return }
            }
            target.jsSet(key, value)
        }
        is JSArray<*> -> {
            @Suppress("UNCHECKED_CAST") val array = target as JSArray<Any?>
            if (key == "length") {
                val length = jsToNumber(value)
                if (length < 0 || length > 4_294_967_295.0 || length != Math.floor(length)) throw JSException(JSRangeError("Invalid array length"))
                array.setLength(length.toInt())
            } else if (array.jsProperties?.has(key) == true) {
                val props = array.jsProperties
                props?.put(key, value)
                jsArrayIndex(key)?.let { array.setAt(it.toInt(), value) }
            } else jsArrayIndex(key)?.let { array.setAt(it.toInt(), value) }
                ?: run { (array.jsProperties ?: JSObject().also { array.jsProperties = it }).put(key, value) }
        }
        // A function's own `length` and `name` are read-only.
        is Function<*>, is JSFunction -> if ((key == "length" || key == "name") && jsFunctionProperties(target, false)?.has(key) != true)
            throw JSException(JSTypeError("Cannot assign to read only property '$key' of function '${jsToString(target)}'"))
        else jsFunctionProperties(target, true)!!.put(key, value)
        is Class<*> -> if ((key == "BYTES_PER_ELEMENT" || key == "prototype") && jsTypedArrayClassBytesPerElement(target) != null) throw JSException(JSTypeError("Cannot assign to read only property '$key'")) else JSPrototypes.declareStatics(target, listOf(key to { value }))
        is String, is Double, is Boolean, is JSSymbol, is JSBigInt, Unit -> {}
        else -> jsJavaSet(target, key, value)
    }
}

internal val JS_EMPTY_ARGS: Array<Any?> = emptyArray()

/** Zero-vararg exact-arity fast paths for `jsCall` (0–3 arguments), avoiding `Object[]` allocation per call. */
@Suppress("UNCHECKED_CAST")
fun jsCall(function: Any?): Any? {
    val result = when (function) {
        is Function0<*> -> (function as () -> Any?)()
        is Function1<*, *> -> (function as (Any?) -> Any?)(null)
        is Function2<*, *, *> -> (function as (Any?, Any?) -> Any?)(null, null)
        is Function3<*, *, *, *> -> (function as (Any?, Any?, Any?) -> Any?)(null, null, null)
        is JSFunction -> function.body(emptyList())
        is JSMethod -> function.call(null, JS_EMPTY_ARGS)
        is JavaMethodRef -> function.call(emptyList())
        else -> return jsCall(function, *JS_EMPTY_ARGS)
    }
    return jsBox(result)
}

@Suppress("UNCHECKED_CAST")
fun jsCall(function: Any?, a0: Any?): Any? {
    val result = when (function) {
        is Function0<*> -> (function as () -> Any?)()
        is Function1<*, *> -> (function as (Any?) -> Any?)(a0)
        is Function2<*, *, *> -> (function as (Any?, Any?) -> Any?)(a0, null)
        is Function3<*, *, *, *> -> (function as (Any?, Any?, Any?) -> Any?)(a0, null, null)
        is JSFunction -> function.body(listOf(a0))
        is JSMethod -> function.call(null, arrayOf(a0))
        is JavaMethodRef -> function.call(listOf(a0))
        else -> return jsCall(function, *arrayOf(a0))
    }
    return jsBox(result)
}

@Suppress("UNCHECKED_CAST")
fun jsCall(function: Any?, a0: Any?, a1: Any?): Any? {
    val result = when (function) {
        is Function0<*> -> (function as () -> Any?)()
        is Function1<*, *> -> (function as (Any?) -> Any?)(a0)
        is Function2<*, *, *> -> (function as (Any?, Any?) -> Any?)(a0, a1)
        is Function3<*, *, *, *> -> (function as (Any?, Any?, Any?) -> Any?)(a0, a1, null)
        is JSFunction -> function.body(listOf(a0, a1))
        is JSMethod -> function.call(null, arrayOf(a0, a1))
        is JavaMethodRef -> function.call(listOf(a0, a1))
        else -> return jsCall(function, *arrayOf(a0, a1))
    }
    return jsBox(result)
}

@Suppress("UNCHECKED_CAST")
fun jsCall(function: Any?, a0: Any?, a1: Any?, a2: Any?): Any? {
    val result = when (function) {
        is Function0<*> -> (function as () -> Any?)()
        is Function1<*, *> -> (function as (Any?) -> Any?)(a0)
        is Function2<*, *, *> -> (function as (Any?, Any?) -> Any?)(a0, a1)
        is Function3<*, *, *, *> -> (function as (Any?, Any?, Any?) -> Any?)(a0, a1, a2)
        is JSFunction -> function.body(listOf(a0, a1, a2))
        is JSMethod -> function.call(null, arrayOf(a0, a1, a2))
        is JavaMethodRef -> function.call(listOf(a0, a1, a2))
        else -> return jsCall(function, *arrayOf(a0, a1, a2))
    }
    return jsBox(result)
}

/** Calls a function stored in a dynamic value with JavaScript's argument rules. Anything else throws a TypeError. */
@Suppress("UNCHECKED_CAST")
fun jsCall(function: Any?, vararg args: Any?): Any? {
    val a = { i: Int -> if (i < args.size) args[i] else null }
    val result = when (function) {
        is Function0<*> -> (function as () -> Any?)()
        is Function1<*, *> -> (function as (Any?) -> Any?)(a(0))
        is Function2<*, *, *> -> (function as (Any?, Any?) -> Any?)(a(0), a(1))
        is Function3<*, *, *, *> -> (function as (Any?, Any?, Any?) -> Any?)(a(0), a(1), a(2))
        is Function4<*, *, *, *, *> -> (function as (Any?, Any?, Any?, Any?) -> Any?)(a(0), a(1), a(2), a(3))
        is Function5<*, *, *, *, *, *> -> (function as (Any?, Any?, Any?, Any?, Any?) -> Any?)(a(0), a(1), a(2), a(3), a(4))
        is Function6<*, *, *, *, *, *, *> -> (function as (Any?, Any?, Any?, Any?, Any?, Any?) -> Any?)(a(0), a(1), a(2), a(3), a(4), a(5))
        is Function7<*, *, *, *, *, *, *, *> -> (function as (Any?, Any?, Any?, Any?, Any?, Any?, Any?) -> Any?)(a(0), a(1), a(2), a(3), a(4), a(5), a(6))
        is JSFunction -> function.body(args.toList())
        is JSMethod -> function.call(null, args)
        is JavaMethodRef -> function.call(args.toList())
        else -> throw JSException(JSTypeError("${jsInspect(function)} is not a function"))
    }
    return jsBox(result)
}

/** `f?.(args)` on an untyped value: undefined when `f` is undefined or null. */
fun jsCallOptional(function: Any?, vararg args: Any?): Any? = if (jsIsNullish(function)) null else jsCall(function, *args)

/** `Object.keys` for what translated code holds: a typed object, an untyped one, an array. */
fun jsKeysOf(value: Any?): List<String> = when (value) {
    is JSRecord<*> -> value.obj.keys
    is JSObject -> value.keys
    is String -> value.indices.map { it.toString() }
    is JSDynamic -> value.jsKeys.toList()
    is Function<*>, is JSFunction -> jsFunctionProperties(value, false)?.jsKeys ?: emptyList()
    is JSArray<*> -> (0 until value.size).filter { value.jsHoles?.get(it) != true }.map { it.toString() } + (value.jsProperties?.jsKeys ?: emptyList())
    else -> emptyList()
}

fun jsObjectKeys(value: Any?): JSArray<String> = JSArray(jsKeysOf(value))

fun jsObjectValues(value: Any?): JSArray<Any?> = when (value) {
    is JSDynamic -> JSArray(value.jsKeys.toList().map { value.jsGet(it) })
    is JSArray<*> -> JSArray(jsKeysOf(value).map { jsField(value, it) })
    else -> JSArray()
}

fun jsObjectEntries(value: Any?): JSArray<Pair<String, Any?>> = when (value) {
    is JSDynamic -> JSArray(value.jsKeys.toList().map { Pair(it, value.jsGet(it)) })
    is JSArray<*> -> JSArray(jsKeysOf(value).map { Pair(it, jsField(value, it)) })
    else -> JSArray()
}

/** `Object.assign(target, ...sources)`. */
fun <T : JSDynamic> jsObjectAssign(target: T, vararg sources: Any?): T {
    for (source in sources) {
        when (source) {
            is JSDynamic -> for (key in source.jsKeys.toList()) target.jsSet(key, source.jsGet(key))
            is JSArray<*>, is String -> for (key in jsKeysOf(source)) target.jsSet(key, jsField(source, key))
            else -> {}
        }
    }
    return target
}

/** `key in object`. A field given a descriptor is the object's own even where hidden from `jsKeys`. */
fun jsHasKey(target: Any?, key: String): Boolean = jsHasKeyOf(jsIdentity(target), key)
private fun jsHasKeyOf(target: Any?, key: String): Boolean = if (target is JSError && (key == "message" || key == "name" || jsErrorOwns(target, key) || target.hasOwnProp(key))) true else if (target is JSDefinable && !jsIsSymbolKey(key) && target.jsDefined?.has(key) == true) true else when (target) {
    is JSObject -> target.has(key) || when (val p = jsBox(target.jsPrototype) ?: JSPrototypes.prototypeOf(target)) {
        JSNull -> false
        else -> jsHasKeyOf(jsIdentity(p), key)
    }
    is JSRecord<*> -> jsHasKeyOf(target.obj, key)
    // A symbol is no key a class declares: check expando storage, class-declared symbol keys/methods (cached per class), and prototypes without allocating key lists or function closures.
    is JSExpando -> if (jsIsSymbolKey(key)) target.jsExpando?.has(key) == true || JSPrototypes.hasDeclaredSymbol(target, key) || target.jsSymbolMethod(key) != null || ViewMixinHooks.nativeSetterMethod(key) != null || JSPrototypes.hasSymbol(target.javaClass, key) else jsExpandoHas(target, key) || target.jsHasMember(key) || key in target.jsKeys || JSPrototypes.objectPrototype.has(key)
    is JSDynamic -> if (jsIsSymbolKey(key)) target.jsHasDeclaredSymbol(key) || JSPrototypes.hasSymbol(target.javaClass, key) else key in target.jsKeys || target.jsHasMember(key) || JSPrototypes.objectPrototype.has(key)
    is JSArray<*> -> key == "length" || (jsArrayIndex(key)?.let { it < target.size && target.jsHoles?.get(it.toInt()) != true } ?: (target.jsProperties?.has(key) == true))
    is Function<*>, is JSFunction -> key == "length" || key == "name" || (key == "prototype" && target is JSMethod && target.constructible) || jsFunctionProperties(target, false)?.has(key) == true || JSPrototypes.customPrototypeOf(target).let { p -> p != null && p !== JSNull && jsHasKeyOf(jsIdentity(p), key) }
    null, JSNull, is String, is Number, is Boolean -> false
    // A Java object (a native view): its methods and fields, as NativeScript's runtime exposes them.
    else -> !jsIsSymbolKey(key) && ((target is Class<*> && JSPrototypes.staticMember(target, key) != null) || (!target.javaClass.name.startsWith("org.nativescript.kit.") && jsJavaHas(target, key)))
}

/** A member of an untyped object, or undefined; reading a typed object from JSON never throws. */
fun jsField(target: Any?, key: String): Any? = if (target == null || target === JSNull) null else jsGet(target, key)

/**
 * The key order of an object literal with spreads (`{ ...a, b: 1 }`): each spread source's keys as it holds
 * them, then the literal's own, a key keeping its first position; integer keys first; only the `fields` it has.
 */
fun jsLiteralKeyOrder(parts: List<List<String>>, fields: List<String>): List<String> {
    val keys = LinkedHashSet<String>()
    for (part in parts) for (key in part) if (key in fields) keys.add(key)
    val index = { k: String -> k.length <= 10 && (k == "0" || (k[0] != '0' && k.all(Char::isDigit))) && k.toLong() < 4294967295L }
    return keys.filter(index).sortedBy { it.toLong() } + keys.filter { !index(it) }
}

/** `globalThis` of the running realm: a worker thread's own, else the app's. */
val jsGlobalThis: JSObject get() = JSRealm.current().global

/** `Promise` held as a value (a `PromiseConstructorLike` passed around): `new` through it makes a JSPromise, as the
 * global Promise is the only promise constructor a compiled program has. */
object JSPromiseConstructor

val jsDateBuiltin: JSObject = JSObject().also { it["now"] = jsFunction(0) { JSDate.now() } }

val jsStringConstructor: JSFunction by lazy {
    jsFunction(1) { a -> if (a.isEmpty()) "" else jsToString(a[0]) }.also {
        jsFunctionProperties(it, true)!!.put("name", "String")
    }
}
val jsNumberConstructor: JSFunction by lazy {
    jsFunction(1) { a -> if (a.isEmpty()) 0.0 else jsToNumber(a[0]) }.also {
        jsFunctionProperties(it, true)!!.put("name", "Number")
    }
}
val jsBooleanConstructor: JSFunction by lazy {
    jsFunction(1) { a -> jsTruthy(a.getOrNull(0)) }.also {
        jsFunctionProperties(it, true)!!.put("name", "Boolean")
    }
}

val jsFunctionCallMethod: JSMethod by lazy { JSMethod(1) { self, a -> jsCallMethod(self, "call", *a) }.also { it.constructible = false } }
val jsFunctionApplyMethod: JSMethod by lazy { JSMethod(2) { self, a -> jsCallMethod(self, "apply", *a) }.also { it.constructible = false } }
val jsFunctionBindMethod: JSMethod by lazy { JSMethod(1) { self, a -> jsCallMethod(self, "bind", *a) }.also { it.constructible = false } }

/** `value.constructor` of a typed object: its own member of that name, else its class. */
fun jsConstructorOf(target: Any?): Any? = when (target) {
    null -> throw JSException(JSTypeError("Cannot read properties of undefined (reading 'constructor')"))
    JSNull -> throw JSException(JSTypeError("Cannot read properties of null (reading 'constructor')"))
    is JSRecord<*> -> jsConstructorOf(target.backing ?: target.obj)
    is JSObject -> target.jsGet("constructor") ?: if (target.jsNullPrototype) null else jsObjectBuiltin
    is JSArray<*> -> jsArrayBuiltin
    is JSDynamic -> target.jsGet("constructor") ?: if (target.jsClassName == null) jsObjectBuiltin else target.javaClass
    is String -> jsStringConstructor
    is Double -> jsNumberConstructor
    is Boolean -> jsBooleanConstructor
    is Function<*>, is JSFunction -> null
    else -> target.javaClass
}

/** A Map's method read by name (`changeMap.forEach(…)` on an untyped map). */
@Suppress("UNCHECKED_CAST")
private fun jsMapMethod(target: JSMap<*, *>, key: String): Any? {
    val map = target as JSMap<Any?, Any?>
    return when (key) {
        "get" -> JSMethod { _, a -> map.get(a.getOrNull(0)) }
        "set" -> JSMethod { _, a -> map.set(a.getOrNull(0), a.getOrNull(1)) }
        "has" -> JSMethod { _, a -> map.has(a.getOrNull(0)) }
        "delete" -> JSMethod { _, a -> map.delete(a.getOrNull(0)) }
        "clear" -> JSMethod { _, _ -> map.clear(); null }
        "keys" -> JSMethod { _, _ -> map.keys() }
        "values" -> JSMethod { _, _ -> map.values() }
        "entries" -> JSMethod { _, _ -> map.entries() }
        "forEach" -> JSMethod { _, a -> val f = a.getOrNull(0); if (!jsIsFunction(f)) throw JSException(JSTypeError("${jsInspect(f)} is not a function")); map.forEach { v: Any?, k: Any? -> jsCall(f, v, k, map) }; null }
        else -> null
    }
}

/** A Set's method read by name. */
@Suppress("UNCHECKED_CAST")
private fun jsSetMethod(target: JSSet<*>, key: String): Any? {
    val set = target as JSSet<Any?>
    return when (key) {
        "add" -> JSMethod { _, a -> set.add(a.getOrNull(0)) }
        "has" -> JSMethod { _, a -> set.has(a.getOrNull(0)) }
        "delete" -> JSMethod { _, a -> set.delete(a.getOrNull(0)) }
        "clear" -> JSMethod { _, _ -> set.clear(); null }
        "keys", "values" -> JSMethod { _, _ -> set.values() }
        "entries" -> JSMethod { _, _ -> set.entries() }
        "forEach" -> JSMethod { _, a -> val f = a.getOrNull(0); if (!jsIsFunction(f)) throw JSException(JSTypeError("${jsInspect(f)} is not a function")); set.forEach { v: Any?, k: Any? -> jsCall(f, v, k, set) }; null }
        else -> null
    }
}

/** A Kotlin function's parameter count (script's `fn.length`), where its class says. */
/**
 * The properties script gives a function value (`fn.tag = …`, `Object.defineProperty(fn, …)`), which Kotlin's function
 * objects cannot hold. A function reference (`::fn`) is made anew where it is read, equal to every other of the same
 * function: those are keyed by equality and held strongly, one per declaration. Any other function is keyed by identity
 * and held weakly.
 */
private val referenceProperties = java.util.concurrent.ConcurrentHashMap<Any, JSObject>()
private val functionProperties = JSWeakIdentityTable<JSObject>()

internal fun jsFunctionProperties(function: Any, create: Boolean): JSObject? {
    val f = (function as? JSFunction)?.original ?: function
    if (f is kotlin.reflect.KCallable<*>) return if (create) referenceProperties.getOrPut(f) { JSObject() } else referenceProperties[f]
    if (!create) return if (functionProperties.isEmpty) null else functionProperties.get(f)
    synchronized(functionProperties) { return functionProperties.get(f) ?: JSObject().also { functionProperties.set(f, it) } }
}

private fun jsArrayFromDynamic(args: List<Any?>): JSArray<Any?> {
    val items = jsBox(jsArg(args, 0)) ?: throw JSException(JSTypeError("Cannot convert undefined or null to object"))
    if (items === JSNull) throw JSException(JSTypeError("Cannot convert undefined or null to object"))
    val mapFn = jsBox(jsArg(args, 1))
    if (mapFn != null && !jsIsFunction(mapFn)) throw JSException(JSTypeError("Array.from mapFn is not a function"))
    val thisArg = jsArg(args, 2)
    val raw: List<Any?> = when {
        items is String -> jsIteratorOf(items).jsCollect()
        else -> jsIteratedValues(items) ?: run {
            val len = maxOf(0.0, jsToIntegerOrInfinity(jsToNumber(jsGet(items, "length")))).clampToInt()
            List(len) { jsGet(items, it.toString()) }
        }
    }
    if (mapFn == null) return JSArray(ArrayList(raw))
    val mapped = ArrayList<Any?>(raw.size)
    for (i in raw.indices) mapped.add(jsCallValue(mapFn, thisArg, false, raw[i], i.toDouble()))
    return JSArray(mapped)
}

// After the function-property table they write into: a file's top-level values initialize in order.
/** `Array` held as a value: callable without `new` (`Array(3)`), as script's is. */
val jsArrayBuiltin: JSFunction = jsFunction(1) { a -> jsArrayConstruct(a) }.also {
    jsFunctionProperties(it, true)!!.apply {
        put("isArray", jsFunction(1) { a -> JSArray.isArray(jsArg(a, 0)) })
        put("from", jsFunction(1) { a -> jsArrayFromDynamic(a) })
        put("of", jsFunction(0) { a -> JSArray(ArrayList(a)) })
    }
}

/** `Function` held as a value: throws `EvalError` when invoked or constructed, matching strict CSP environments. */
val jsFunctionConstructor: JSMethod = JSMethod(length = 1, name = "Function") { _, _ -> throw JSException(JSEvalError("Code generation from strings disallowed for this context")) }

/** `Object` held as a value (`const { keys } = Object`): its functions over objects, called as script calls them. */
val jsObjectBuiltin: JSFunction = jsFunction(1) { a -> jsArg(a, 0).let { v -> if (jsIsNullish(v)) JSObject() else v } }.also {
    jsFunctionProperties(it, true)!!.apply {
        put("name", "Object")
        put("keys", jsFunction(1) { a -> jsObjectKeys(jsArg(a, 0)) })
        put("values", jsFunction(1) { a -> jsObjectValues(jsArg(a, 0)) })
        put("entries", jsFunction(1) { a -> JSArray.from<Any?>(jsObjectEntries(jsArg(a, 0)).map { (k, v) -> JSArray.of<Any?>(k, v) }) })
        put("assign", jsFunction(2) { a -> jsAssign(jsArg(a, 0), *a.drop(1).toTypedArray()) })
        put("create", jsFunction(2) { a -> jsObjectCreate(jsArg(a, 0), if (a.size > 1) jsArg(a, 1) else null) })
        put("getOwnPropertyDescriptors", jsFunction(1) { a -> jsOwnPropertyDescriptors(jsArg(a, 0)) })
        put("getPrototypeOf", jsFunction(1) { a -> jsGetPrototypeOf(jsArg(a, 0)) })
        put("setPrototypeOf", jsFunction(2) { a -> jsSetPrototypeOf(jsArg(a, 0), jsArg(a, 1)) })
        put("defineProperty", jsFunction(3) { a -> jsDefineProperty(jsArg(a, 0), jsPropertyKey(jsArg(a, 1)), jsArg(a, 2)) })
        put("hasOwn", jsFunction(2) { a -> jsHasOwn(jsArg(a, 0), jsPropertyKey(jsArg(a, 1))) })
        put("fromEntries", jsFunction(1) { a -> jsObjectFromEntries(jsMapEntries(jsArg(a, 0)).map { Pair(jsPropertyKey(it.first), it.second) }) })
        put("is", jsFunction(2) { a -> jsSameValue(jsArg(a, 0), jsArg(a, 1)) })
        put("prototype", JSPrototypes.objectPrototype)
    }
}

private val jsDeletedFunctionBuiltins = java.util.WeakHashMap<Any, MutableSet<String>>()

internal fun jsFunctionIsDeleted(f: Any, key: String): Boolean = synchronized(jsDeletedFunctionBuiltins) {
    jsDeletedFunctionBuiltins[f]?.contains(key) == true
}

internal fun jsFunctionDelete(f: Any, key: String): Boolean {
    val props = jsFunctionProperties(f, false)
    if (props != null && props.has(key)) {
        if (!props.delete(key)) throw JSException(JSTypeError("Cannot delete property '$key' of #<Function>"))
        if (key == "name" || key == "length") synchronized(jsDeletedFunctionBuiltins) {
            jsDeletedFunctionBuiltins.getOrPut(f) { HashSet() }.add(key)
        }
        return true
    }
    if (key == "name" || key == "length") {
        synchronized(jsDeletedFunctionBuiltins) {
            jsDeletedFunctionBuiltins.getOrPut(f) { HashSet() }.add(key)
        }
        return true
    }
    if (key == "prototype" && f is JSMethod && f.constructible) {
        throw JSException(JSTypeError("Cannot delete property 'prototype' of #<Function>"))
    }
    return true
}

/** `fn.key` of a function value: what script set on it, else its `length`. */
internal fun jsFunctionGet(f: Any, key: String): Any? {
    jsFunctionProperties(f, false)?.let { if (it.has(key)) return it.get(key, f) }
    if (jsFunctionIsDeleted(f, key)) return null
    // A declared function's reference (`::f`) carries its name; a lambda carries empty string.
    if (key == "name") return (f as? JSFunction)?.name ?: ((f as? JSFunction)?.original ?: f).let { (it as? JSMethod)?.name ?: (it as? kotlin.reflect.KCallable<*>)?.name ?: "" }
    if (key == "prototype" && f is JSMethod && f.constructible) {
        val proto = JSObject()
        proto.defineProperty("constructor", JSPropertyDescriptor(value = f, hasValue = true, enumerable = false, writable = true, configurable = true))
        jsFunctionProperties(f, true)?.defineProperty("prototype", JSPropertyDescriptor(value = proto, hasValue = true, enumerable = false, writable = true, configurable = false))
        return proto
    }
    if (key == "call") return jsFunctionCallMethod
    if (key == "apply") return jsFunctionApplyMethod
    if (key == "bind") return jsFunctionBindMethod
    if (key != "length") return JSPrototypes.customPrototypeOf(f)?.let { p -> if (p !== JSNull) jsField(p, key) else null }
    return when (f) {
        is JSFunction -> f.length.toDouble()
        is JSMethod -> f.length.toDouble()
        is Function<*> -> jsFunctionArity(f)?.toDouble()
        else -> null
    }
}

fun jsFunctionArity(f: Function<*>): Int? = when (f) {
    is Function0<*> -> 0
    is Function1<*, *> -> 1
    is Function2<*, *, *> -> 2
    is Function3<*, *, *, *> -> 3
    is Function4<*, *, *, *, *> -> 4
    is Function5<*, *, *, *, *, *> -> 5
    else -> null
}
