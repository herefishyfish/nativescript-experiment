package org.nativescript.kit

import java.lang.reflect.Modifier

// JavaScript's object operations on values translated code holds untyped:
// what plugins written against loose types do with options bags, event
// payloads and the views they decorate, and with Java objects they hold as
// `any`, whose fields and methods NativeScript's runtime reaches by name.

/**
 * A function script holds untyped: called with whatever arguments it is given. `original` is the function it wraps
 * (`::fn`), where there is one: a wrapper is made wherever the function is read untyped, and they all are that function.
 */
class JSFunction(val body: (List<Any?>) -> Any?) {
    /** `fn.length`: the parameters before the first optional one, as script declares them. */
    var length = 0
    /** `fn.name`: the script-visible name of this function, when explicitly assigned. */
    var name: String? = null
        internal set
    var original: Any? = null
        internal set
    /** `original` takes its arguments packed (a rest parameter's function, or one reading `arguments`): it is this function's typed form only where a rest goes. */
    var packs = false
        internal set
    operator fun invoke(vararg args: Any?): Any? = body(args.toList())
}

fun jsFunction(body: (List<Any?>) -> Any?): JSFunction = JSFunction(body)

fun jsFunction(length: Int, body: (List<Any?>) -> Any?): JSFunction = JSFunction(body).also { it.length = length }

fun jsFunction(name: String, length: Int, body: (List<Any?>) -> Any?): JSFunction = JSFunction(body).also { it.name = name; it.length = length }

fun jsFunction(length: Int, original: Any, body: (List<Any?>) -> Any?): JSFunction = JSFunction(body).also { it.length = length; it.original = original }

fun jsFunction(length: Int, original: Any, packs: Boolean, body: (List<Any?>) -> Any?): JSFunction = JSFunction(body).also { it.length = length; it.original = original; it.packs = packs }

/** A value where a collection's element type goes, null included, as script stores it (the element type is erased). */
@Suppress("UNCHECKED_CAST")
fun <T> jsUnchecked(value: Any?): T = value as T

/**
 * `value as T` where T has type arguments or is a function type: the class is checked, as Kotlin's `as` checks it;
 * the type arguments, which neither script nor the JVM keeps, are the TypeScript declaration's.
 */
inline fun <reified T> jsAs(value: Any?): T = value as T

/** `value is T` where the value's own type already decides it in Kotlin's eyes: an unset value (null) still fails it. */
inline fun <reified T> jsIs(value: Any?): Boolean = value is T

/** As jsAs, null where `value` is not of T's class. */
inline fun <reified T> jsAsOrNull(value: Any?): T? = value as? T

// An untyped value where code declares a string, number, boolean or class: the value when it is one, else a
// TypeError. A wrong value is never converted (`jsToNumber`), which would hide the bug that put it there; JavaScript
// stores it as it is, so this is a documented difference. `name` is the field or variable it goes to.
// Not inline: each cast stays one call in the dex.

fun jsAsString(value: Any?): String = value as? String ?: throw jsNotA(value, "string")

fun jsAsString(value: Any?, name: String): String = value as? String ?: throw jsCannotAssign(value, name, "string")

fun jsAsNumber(value: Any?): Double = value as? Double ?: jsNumeric(value) ?: throw jsNotA(value, "number")

fun jsAsNumber(value: Any?, name: String): Double = value as? Double ?: jsNumeric(value) ?: throw jsCannotAssign(value, name, "number")

fun jsAsBoolean(value: Any?): Boolean = value as? Boolean ?: throw jsNotA(value, "boolean")

fun jsAsBoolean(value: Any?, name: String): Boolean = value as? Boolean ?: throw jsCannotAssign(value, name, "boolean")

// Core's own code (the kit) given another primitive where it declares a string, number or boolean (a binding's number
// for a string field) converts it as String(), Number() and Boolean() do, as JavaScript reads it where it is used; an
// empty marker (`jsEmptyMarker`) is the type's empty value ("", NaN, false). Anything else is a TypeError.

fun jsConvertedString(value: Any?): String {
    if (value is String) return value
    return if (jsIsEmptyMarker(value)) "" else jsPrimitiveString(value) ?: throw jsNotA(value, "string")
}

fun jsConvertedString(value: Any?, name: String): String {
    if (value is String) return value
    return if (jsIsEmptyMarker(value)) "" else jsPrimitiveString(value) ?: throw jsCannotAssign(value, name, "string")
}

fun jsConvertedNumber(value: Any?): Double {
    if (value is Double) return value
    return if (jsIsEmptyMarker(value)) Double.NaN else jsPrimitiveNumber(value) ?: throw jsNotA(value, "number")
}

fun jsConvertedNumber(value: Any?, name: String): Double {
    if (value is Double) return value
    return if (jsIsEmptyMarker(value)) Double.NaN else jsPrimitiveNumber(value) ?: throw jsCannotAssign(value, name, "number")
}

fun jsConvertedBoolean(value: Any?): Boolean {
    if (value is Boolean) return value
    return if (jsIsEmptyMarker(value)) false else jsPrimitiveBoolean(value) ?: throw jsNotA(value, "boolean")
}

fun jsConvertedBoolean(value: Any?, name: String): Boolean {
    if (value is Boolean) return value
    return if (jsIsEmptyMarker(value)) false else jsPrimitiveBoolean(value) ?: throw jsCannotAssign(value, name, "boolean")
}

// As the three above where the place takes undefined: undefined, null and an empty marker are null.

fun jsConvertedStringOrNull(value: Any?): String? {
    if (value is String) return value
    if (jsIsNullish(value) || jsIsEmptyMarker(value)) return null
    return jsPrimitiveString(value) ?: throw jsNotA(value, "string")
}

fun jsConvertedStringOrNull(value: Any?, name: String): String? {
    if (value is String) return value
    if (jsIsNullish(value) || jsIsEmptyMarker(value)) return null
    return jsPrimitiveString(value) ?: throw jsCannotAssign(value, name, "string")
}

fun jsConvertedNumberOrNull(value: Any?): Double? {
    if (value is Double) return value
    if (jsIsNullish(value) || jsIsEmptyMarker(value)) return null
    return jsPrimitiveNumber(value) ?: throw jsNotA(value, "number")
}

fun jsConvertedNumberOrNull(value: Any?, name: String): Double? {
    if (value is Double) return value
    if (jsIsNullish(value) || jsIsEmptyMarker(value)) return null
    return jsPrimitiveNumber(value) ?: throw jsCannotAssign(value, name, "number")
}

fun jsConvertedBooleanOrNull(value: Any?): Boolean? {
    if (value is Boolean) return value
    if (jsIsNullish(value) || jsIsEmptyMarker(value)) return null
    return jsPrimitiveBoolean(value) ?: throw jsNotA(value, "boolean")
}

fun jsConvertedBooleanOrNull(value: Any?, name: String): Boolean? {
    if (value is Boolean) return value
    if (jsIsNullish(value) || jsIsEmptyMarker(value)) return null
    return jsPrimitiveBoolean(value) ?: throw jsCannotAssign(value, name, "boolean")
}

// Where the place reads undefined as its type's zero (an argument of a method called by name): "", 0 and false.

fun jsConvertedStringOrEmpty(value: Any?): String {
    if (value is String) return value
    if (jsIsNullish(value) || jsIsEmptyMarker(value)) return ""
    return jsPrimitiveString(value) ?: throw jsNotA(value, "string")
}

fun jsConvertedNumberOrZero(value: Any?): Double {
    if (value is Double) return value
    if (jsIsNullish(value) || jsIsEmptyMarker(value)) return 0.0
    return jsPrimitiveNumber(value) ?: throw jsNotA(value, "number")
}

fun jsConvertedBooleanOrFalse(value: Any?): Boolean {
    if (value is Boolean) return value
    if (jsIsNullish(value) || jsIsEmptyMarker(value)) return false
    return jsPrimitiveBoolean(value) ?: throw jsNotA(value, "boolean")
}

private fun jsPrimitiveString(value: Any?): String? = when (value) {
    is String -> value
    is Double, is Boolean, is JSSymbol, is JSBigInt -> jsToString(value)
    else -> null
}

private fun jsPrimitiveNumber(value: Any?): Double? = when (value) {
    is JSSymbol -> throw JSException(JSTypeError("Cannot convert a Symbol value to a number"))
    is JSBigInt -> value.toDouble()
    else -> jsNumberOrNull(value)
}

private fun jsPrimitiveBoolean(value: Any?): Boolean? = when (value) {
    is JSSymbol -> true
    is JSBigInt -> !value.isZero
    else -> jsBooleanOrNull(value)
}

// Read on every checked conversion: an array replaced whole, so a read neither locks nor allocates.
@Volatile private var jsEmptyMarkers: Array<Any> = emptyArray()
private val jsEmptyMarkersLock = Any()

/** A value core makes only to be told apart by identity (`unsetValue`), which its checked converts read as an empty value. */
fun <T> jsEmptyMarker(value: T): T {
    if (value != null) synchronized(jsEmptyMarkersLock) { jsEmptyMarkers += (value as Any) }
    return value
}

private fun jsIsEmptyMarker(value: Any?): Boolean {
    if (value == null || value is String || value is Double || value is Boolean) return false
    val markers = jsEmptyMarkers
    for (m in markers) if (m === value) return true
    return false
}

private fun jsUnmarked(value: Any?): Any? = if (jsIsEmptyMarker(value)) null else value

/** `value` as an instance of `type`, JavaScript's null and undefined, and an empty marker, as null. */
fun <T : Any> jsCast(value: Any?, type: Class<T>): T? {
    if (value == null || value === JSNull || value === Unit) return null
    @Suppress("UNCHECKED_CAST")
    if (type.isInstance(value)) return value as T
    if (jsIsEmptyMarker(value)) return null
    val root = jsIdentity(value)
    @Suppress("UNCHECKED_CAST")
    if (root !== value && type.isInstance(root)) return root as T
    throw jsNotA(value, jsTypeName(type))
}

/**
 * As jsCast, where Kotlin's type has no null but core's code, unchecked for null, may give one: the null is carried
 * into the non-null type, as script carries it, and only an instance of another class is refused.
 */
fun <T : Any> jsCastCarried(value: Any?, type: Class<T>): T = jsUnchecked(jsCast(value, type))

/** As jsCast, where the declared type has no null either: undefined and null are refused too. */
fun <T : Any> jsCastPresent(value: Any?, type: Class<T>): T = jsCast(value, type) ?: throw jsNotA(value, jsTypeName(type))

/**
 * As jsCast, for a parameter whose code only reads public fields of `type`: a script object in an instance's place
 * (`{ top, right, bottom, left }` for a Rect) is read as script reads it, into a new instance holding the object's values
 * of those fields. A class with no public no-argument constructor still refuses it.
 */
fun <T : Any> jsCastReadingFields(value: Any?, type: Class<T>): T? {
    @Suppress("UNCHECKED_CAST")
    if (type.isInstance(value)) return value as T
    if (value is JSObject && !jsIsEmptyMarker(value)) jsInstanceOfFields(value, type)?.let { return it }
    return jsCast(value, type)
}

private fun <T : Any> jsInstanceOfFields(source: JSObject, type: Class<T>): T? {
    val made = try { type.getConstructor().newInstance() } catch (_: ReflectiveOperationException) { return null }
    for (f in type.fields) {
        if (Modifier.isStatic(f.modifiers) || Modifier.isFinal(f.modifiers)) continue
        val v = jsBox(jsGet(source, f.name)) ?: continue
        when (f.type) {
            Int::class.javaPrimitiveType -> f.setInt(made, jsToInt32(jsToNumber(v)))
            Long::class.javaPrimitiveType -> f.setLong(made, jsToNumber(v).let { if (it.isNaN()) 0L else it.toLong() })
            Float::class.javaPrimitiveType -> f.setFloat(made, jsToNumber(v).toFloat())
            Double::class.javaPrimitiveType -> f.setDouble(made, jsToNumber(v))
            Boolean::class.javaPrimitiveType -> f.setBoolean(made, jsTruthy(v))
            String::class.java -> f.set(made, if (v === JSNull) null else jsToString(v))
            else -> jsIdentity(v).let { if (v === JSNull) f.set(made, null) else if (f.type.isInstance(it)) f.set(made, it) }
        }
    }
    return made
}

/** A class as script names it: a class core declares twice is `Font__font_android` to Kotlin. */
private fun jsTypeName(type: Class<*>): String = type.simpleName.substringBefore("__")

private fun jsValueDescription(value: Any?): String = when {
    value == null || jsIsNullish(value) -> jsToString(value)
    jsTypeof(value) != "object" -> jsTypeof(value)
    value is JSArray<*> -> "an array"
    value is JSDynamic -> value.jsClassName?.let { "an instance of $it" } ?: "an object"
    else -> "an instance of " + jsTypeName(value.javaClass)
}

private fun jsArticle(type: String) = if (type.first() in "AEIOUaeiou") "an $type" else "a $type"

private fun jsNotA(value: Any?, type: String) = JSException(JSTypeError("${jsValueDescription(value)} is not ${jsArticle(type)}"))

private fun jsCannotAssign(value: Any?, name: String, type: String) = JSException(JSTypeError("Cannot assign ${jsValueDescription(value)} to '$name', ${jsArticle(type)}"))

/** An untyped value used as a property key: a symbol's own key, anything else as its string. */
fun jsPropertyKey(value: Any?): String = if (value is JSSymbol) value.key else jsToString(value)

/** `value instanceof type` of a class held in a value (a Java class an alias names, a class passed in). */
fun jsInstanceOf(value: Any?, type: Any?): Boolean {
    if (type == null || type === JSNull) return false
    val hi = try { jsGet(type, JSSymbol.hasInstance.key) } catch (_: Throwable) { null }
    if (hi != null && jsIsFunction(hi)) return jsTruthy(jsCallValue(hi, type, false, value))
    val v = jsIdentity(jsBox(value))
    if (v == null || v === JSNull) return false
    if (type is Class<*>) return type.isInstance(v)
    val proto = try { jsGet(type, "prototype") } catch (_: Throwable) { null }
    if (proto != null && proto !== JSNull && (jsTypeof(proto) == "object" || jsIsFunction(proto))) {
        var cur = try { jsGetPrototypeOf(v) } catch (_: Throwable) { null }
        var hops = 0
        while (cur != null && cur !== JSNull && hops < 64) {
            if (jsStrictEquals(cur, proto)) return true
            cur = try { jsGetPrototypeOf(cur) } catch (_: Throwable) { null }
            hops++
        }
    }
    return false
}

/** `value instanceof Object`: an object or function whose prototype chain reaches Object.prototype (`Object.create(null)`'s does not). */
fun jsInstanceOfObject(value: Any?): Boolean {
    val v = jsBox(jsIdentity(jsBox(value)))
    if (v is JSPrimitiveRoot || jsTypeof(v).let { it != "object" && it != "function" } || v === JSNull) return false
    var o: Any? = v
    while (o is JSObject) {
        if (o.jsNullPrototype) return false
        o = jsBox(jsIdentity(jsBox(o.jsPrototype)))
    }
    return true
}

/**
 * A function value taken where another signature is wanted (`() -> Unit` passed as an `(EventData) -> Unit`
 * listener): equal to every adaptation of the same function, as script compares the function itself
 * (`off(name, handler)` removing what `on(name, handler)` added).
 */
abstract class JSAdapted(val original: Any) {
    override fun equals(other: Any?): Boolean = other is JSAdapted && jsUnadapted(other) == jsUnadapted(this)
    override fun hashCode(): Int = jsUnadapted(this).hashCode()
}
/** The function an adaptation (or an adaptation of one) was made from. */
internal fun jsUnadapted(f: Any): Any { var g = f; while (g is JSAdapted) g = g.original; return g }
class JSAdapted0<R>(original: Any, private val body: () -> R) : JSAdapted(original), () -> R { override fun invoke(): R = body() }
class JSAdapted1<A, R>(original: Any, private val body: (A) -> R) : JSAdapted(original), (A) -> R { override fun invoke(a: A): R = body(a) }
class JSAdapted2<A, B, R>(original: Any, private val body: (A, B) -> R) : JSAdapted(original), (A, B) -> R { override fun invoke(a: A, b: B): R = body(a, b) }
class JSAdapted3<A, B, C, R>(original: Any, private val body: (A, B, C) -> R) : JSAdapted(original), (A, B, C) -> R { override fun invoke(a: A, b: B, c: C): R = body(a, b, c) }
class JSAdapted4<A, B, C, D, R>(original: Any, private val body: (A, B, C, D) -> R) : JSAdapted(original), (A, B, C, D) -> R { override fun invoke(a: A, b: B, c: C, d: D): R = body(a, b, c, d) }

fun <R> jsAdapt0(original: Any, body: () -> R): () -> R = JSAdapted0(original, body)
fun <A, R> jsAdapt1(original: Any, body: (A) -> R): (A) -> R = JSAdapted1(original, body)
fun <A, B, R> jsAdapt2(original: Any, body: (A, B) -> R): (A, B) -> R = JSAdapted2(original, body)
fun <A, B, C, R> jsAdapt3(original: Any, body: (A, B, C) -> R): (A, B, C) -> R = JSAdapted3(original, body)
fun <A, B, C, D, R> jsAdapt4(original: Any, body: (A, B, C, D) -> R): (A, B, C, D) -> R = JSAdapted4(original, body)

/** The function an untyped wrapper stands for (`jsFunction(n, ::f)`), so that it reads back typed as that function. */
private fun jsWrapped(f: Any?): Any? = (f as? JSFunction)?.takeUnless { it.packs }?.original ?: f

/** A non-function value wrapped in a typed Kotlin function slot (e.g. `false` from `cond && fn`), keeping its JS truthiness. */
@PublishedApi internal interface JSNonCallable { val original: Any? }
fun jsCheckCallable(f: Any?) {
    if (f is JSNonCallable) throw JSException(JSTypeError("${jsInspect(f.original)} is not a function"))
}
inline fun <R> jsWithCallable(f: Any?, body: (Any?) -> R): R {
    if (!jsIsFunction(f) && f !is Class<*> && f !is JSMethod) throw JSException(JSTypeError("${jsInspect(f)} is not a function"))
    return body(f)
}
private class JSNonCallable0(override val original: Any?) : Function0<Any?>, JSNonCallable { override fun invoke(): Any? = jsCall(original) }
private class JSNonCallable1(override val original: Any?) : Function1<Any?, Any?>, JSNonCallable { override fun invoke(a: Any?): Any? = jsCall(original, a) }
private class JSNonCallable2(override val original: Any?) : Function2<Any?, Any?, Any?>, JSNonCallable { override fun invoke(a: Any?, b: Any?): Any? = jsCall(original, a, b) }

// A function value held untyped, as the Kotlin function type its TypeScript declaration gives. A Kotlin function's
// parameter and result types are erased: the declaration is the contract, as it is in script.
@Suppress("UNCHECKED_CAST")
fun <R> jsFunction0(f: Any?): () -> R = (when {
    f is JSMethod -> JSMethodAs0(f)
    !jsIsFunction(f) && f !is Class<*> -> JSNonCallable0(f)
    else -> jsWrapped(f) as? Function0<Any?> ?: { jsCall(f) }
}) as () -> R
@Suppress("UNCHECKED_CAST")
fun <A, R> jsFunction1(f: Any?): (A) -> R = (when {
    f is JSMethod -> JSMethodAs1(f)
    !jsIsFunction(f) && f !is Class<*> -> JSNonCallable1(f)
    else -> jsWrapped(f) as? Function1<Any?, Any?> ?: { a: Any? -> jsCall(f, a) }
}) as (A) -> R
@Suppress("UNCHECKED_CAST")
fun <A, B, R> jsFunction2(f: Any?): (A, B) -> R = (when {
    f is JSMethod -> JSMethodAs2(f)
    !jsIsFunction(f) && f !is Class<*> -> JSNonCallable2(f)
    else -> jsWrapped(f) as? Function2<Any?, Any?, Any?> ?: { a: Any?, b: Any? -> jsCall(f, a, b) }
}) as (A, B) -> R
@Suppress("UNCHECKED_CAST")
fun <A, B, C, R> jsFunction3(f: Any?): (A, B, C) -> R =
    (jsWrapped(f) as? Function3<Any?, Any?, Any?, Any?> ?: { a: Any?, b: Any?, c: Any? -> jsCall(f, a, b, c) }) as (A, B, C) -> R
@Suppress("UNCHECKED_CAST")
fun <A, B, C, D, R> jsFunction4(f: Any?): (A, B, C, D) -> R =
    (jsWrapped(f) as? Function4<Any?, Any?, Any?, Any?, Any?> ?: { a: Any?, b: Any?, c: Any?, d: Any? -> jsCall(f, a, b, c, d) }) as (A, B, C, D) -> R
@Suppress("UNCHECKED_CAST")
fun <A, B, C, D, E, R> jsFunction5(f: Any?): (A, B, C, D, E) -> R =
    (jsWrapped(f) as? Function5<Any?, Any?, Any?, Any?, Any?, Any?> ?: { a: Any?, b: Any?, c: Any?, d: Any?, e: Any? -> jsCall(f, a, b, c, d, e) }) as (A, B, C, D, E) -> R
@Suppress("UNCHECKED_CAST")
fun <A, B, C, D, E, F, R> jsFunction6(f: Any?): (A, B, C, D, E, F) -> R =
    (jsWrapped(f) as? Function6<Any?, Any?, Any?, Any?, Any?, Any?, Any?> ?: { a: Any?, b: Any?, c: Any?, d: Any?, e: Any?, g: Any? -> jsCall(f, a, b, c, d, e, g) }) as (A, B, C, D, E, F) -> R
@Suppress("UNCHECKED_CAST")
fun <A, B, C, D, E, F, G, R> jsFunction7(f: Any?): (A, B, C, D, E, F, G) -> R =
    (jsWrapped(f) as? Function7<Any?, Any?, Any?, Any?, Any?, Any?, Any?, Any?> ?: { a: Any?, b: Any?, c: Any?, d: Any?, e: Any?, g: Any?, h: Any? -> jsCall(f, a, b, c, d, e, g, h) }) as (A, B, C, D, E, F, G) -> R

// A function value held untyped, as the Kotlin function type of a TypeScript signature ending in a rest parameter: its last
// parameter the arguments from there on, packed. `spread` false: the type may also be one ending in an array parameter, so
// a wrapper reads back as the function it wraps, whichever it is.
/** The function a wrapper stands for where it takes the slot's `arity` parameters, else the wrapper, which takes script's arguments. */
private fun jsPacked(f: Any?, spread: Boolean, arity: Int): Any? =
    if (f is JSFunction && (f.packs || !spread)) f.original?.takeIf { it !is Function<*> || jsFunctionArity(it) == arity } ?: f else f
@Suppress("UNCHECKED_CAST")
fun <A, R> jsRestFunction1(f: Any?, spread: Boolean = true): (A) -> R = when (val g = jsPacked(f, spread, 1)) {
    is JSFunction -> if (spread) { xs: Any? -> g(*(if (xs is JSArray<*>) xs.storage.toTypedArray() else arrayOf(xs))) } else jsFunction1<A, R>(g)
    is JSMethod -> if (spread) JSMethodRest1(g) else jsFunction1<A, R>(g)
    else -> jsFunction1<A, R>(g)
} as (A) -> R
@Suppress("UNCHECKED_CAST")
fun <A, B, R> jsRestFunction2(f: Any?, spread: Boolean = true): (A, B) -> R = when (val g = jsPacked(f, spread, 2)) {
    is JSFunction -> if (spread) { a: Any?, xs: Any? -> g(a, *(if (xs is JSArray<*>) xs.storage.toTypedArray() else arrayOf(xs))) } else jsFunction2<A, B, R>(g)
    is JSMethod -> if (spread) JSMethodRest2(g) else jsFunction2<A, B, R>(g)
    else -> jsFunction2<A, B, R>(g)
} as (A, B) -> R
@Suppress("UNCHECKED_CAST")
fun <A, B, C, R> jsRestFunction3(f: Any?, spread: Boolean = true): (A, B, C) -> R = when (val g = jsPacked(f, spread, 3)) {
    is JSFunction -> if (spread) { a: Any?, b: Any?, xs: Any? -> g(a, b, *(if (xs is JSArray<*>) xs.storage.toTypedArray() else arrayOf(xs))) } else jsFunction3<A, B, C, R>(g)
    is JSMethod -> if (spread) JSMethodRest3(g) else jsFunction3<A, B, C, R>(g)
    else -> jsFunction3<A, B, C, R>(g)
} as (A, B, C) -> R

/**
 * A method (`Object.prototype.hasOwnProperty`) held as a typed function: called as one, its `this` is undefined, and
 * `call`, `apply` and `bind` (jsCallMethod) still give it the receiver they name.
 */
interface JSMethodHolder {
    val method: JSMethod
}

private class JSMethodAs0(override val method: JSMethod) : JSMethodHolder, () -> Any? {
    override fun invoke(): Any? = method.call(null, arrayOf())
}

private class JSMethodAs1(override val method: JSMethod) : JSMethodHolder, (Any?) -> Any? {
    override fun invoke(a: Any?): Any? = method.call(null, arrayOf(a))
}

private class JSMethodAs2(override val method: JSMethod) : JSMethodHolder, (Any?, Any?) -> Any? {
    override fun invoke(a: Any?, b: Any?): Any? = method.call(null, arrayOf(a, b))
}

private class JSMethodRest1(override val method: JSMethod) : JSMethodHolder, (Any?) -> Any? {
    override fun invoke(xs: Any?): Any? = method.call(null, if (xs is JSArray<*>) xs.storage.toTypedArray() else arrayOf(xs))
}

private class JSMethodRest2(override val method: JSMethod) : JSMethodHolder, (Any?, Any?) -> Any? {
    override fun invoke(a: Any?, xs: Any?): Any? = method.call(null, arrayOf(a, *(if (xs is JSArray<*>) xs.storage.toTypedArray() else arrayOf(xs))))
}

private class JSMethodRest3(override val method: JSMethod) : JSMethodHolder, (Any?, Any?, Any?) -> Any? {
    override fun invoke(a: Any?, b: Any?, xs: Any?): Any? = method.call(null, arrayOf(a, b, *(if (xs is JSArray<*>) xs.storage.toTypedArray() else arrayOf(xs))))
}

/** `value` read by `read`, or null when it is undefined or null. */
inline fun <T> jsUnlessNullish(value: Any?, read: (Any?) -> T): T? = if (jsIsNullish(value)) null else read(value)

/** A function value held untyped, as a Kotlin function taking its `this` first: a JSMethod gets it as its receiver. */
fun jsThisFunction(f: Any?, arity: Int, hasThis: Boolean = true): Any {
    val m = when (f) {
        is JSMethod -> f
        is JSMethodHolder -> f.method
        else -> null
    }
    if (m != null) return when (arity) {
        1 -> { a: Any? -> m.call(a, arrayOf()) }
        2 -> { a: Any?, b: Any? -> m.call(a, arrayOf(b)) }
        3 -> { a: Any?, b: Any?, c: Any? -> m.call(a, arrayOf(b, c)) }
        4 -> { a: Any?, b: Any?, c: Any?, d: Any? -> m.call(a, arrayOf(b, c, d)) }
        else -> { a: Any?, b: Any?, c: Any?, d: Any?, e: Any? -> m.call(a, arrayOf(b, c, d, e)) }
    }
    if (!hasThis) return when (arity) {
        1 -> { _: Any? -> jsCall(f) }
        2 -> { _: Any?, b: Any? -> jsCall(f, b) }
        3 -> { _: Any?, b: Any?, c: Any? -> jsCall(f, b, c) }
        4 -> { _: Any?, b: Any?, c: Any?, d: Any? -> jsCall(f, b, c, d) }
        else -> { _: Any?, b: Any?, c: Any?, d: Any?, e: Any? -> jsCall(f, b, c, d, e) }
    }
    return when (arity) {
        1 -> jsFunction1<Any?, Any?>(f)
        2 -> jsFunction2<Any?, Any?, Any?>(f)
        3 -> jsFunction3<Any?, Any?, Any?, Any?>(f)
        4 -> jsFunction4<Any?, Any?, Any?, Any?, Any?>(f)
        else -> jsFunction5<Any?, Any?, Any?, Any?, Any?, Any?>(f)
    }
}

/** Argument `index` of a dynamic call; a missing one is undefined. */
fun jsArg(args: List<Any?>, index: Int): Any? = args.getOrNull(index)

/** An object that can lose an own property (`delete o.x`). */
interface JSDeletable {
    fun jsDelete(key: String): Boolean
}

private fun jsToObject(value: Any?): Any {
    if (value == null || value === Unit || value === JSNull) {
        throw JSException(JSTypeError("Cannot convert undefined or null to object"))
    }
    if (value !is String && value !is Number && value !is Boolean && value !is JSSymbol && value !is JSBigInt) return value
    val boxed = JSObject()
    boxed.defineProperty("valueOf", JSPropertyDescriptor(value = jsFunction(0) { value }, hasValue = true, enumerable = false, writable = true, configurable = true))
    boxed.defineProperty("toString", JSPropertyDescriptor(value = jsFunction(0) { jsToString(value) }, hasValue = true, enumerable = false, writable = true, configurable = true))
    if (value is String) {
        for (i in value.indices) {
            boxed.defineProperty(i.toString(), JSPropertyDescriptor(value = value[i].toString(), hasValue = true, enumerable = true, writable = false, configurable = false))
        }
        boxed.defineProperty("length", JSPropertyDescriptor(value = value.length.toDouble(), hasValue = true, enumerable = false, writable = false, configurable = false))
    }
    return boxed
}

/** `Object.assign(target, ...sources)` onto any value: each source's own enumerable string and symbol keys written in order. */
fun jsAssign(target: Any?, vararg sources: Any?): Any? {
    val to = jsToObject(target)
    for (source in sources) {
        when (source) {
            is JSDynamic -> {
                for (key in source.jsKeys.toList()) jsSet(to, key, source.jsGet(key))
                if (source is JSSymbolKeyed) for (key in source.jsSymbolKeys.toList()) jsSet(to, key, source.jsGet(key))
            }
            is JSArray<*>, is String -> for (key in jsKeysOf(source)) jsSet(to, key, jsField(source, key))
            else -> {}
        }
    }
    return to
}

/** `unescape(text)`: `%XX` and `%uXXXX` sequences as the characters they name. */
fun jsUnescape(text: String): String {
    val out = StringBuilder()
    var i = 0
    while (i < text.length) {
        val c = text[i]
        if (c == '%') {
            if (i + 6 <= text.length && text[i + 1] == 'u') {
                val code = text.substring(i + 2, i + 6).toIntOrNull(16)
                if (code != null) { out.append(code.toChar()); i += 6; continue }
            }
            if (i + 3 <= text.length) {
                val code = text.substring(i + 1, i + 3).toIntOrNull(16)
                if (code != null) { out.append(code.toChar()); i += 3; continue }
            }
        }
        out.append(c)
        i++
    }
    return out.toString()
}

/** `a || b` on untyped values. */
fun jsOr(a: Any?, b: Any?): Any? = if (jsTruthy(a)) a else b

/** A global the platform does not define (an iOS API in an Android build): reading it throws, as in JavaScript. */
fun jsUndefinedGlobal(name: String): Nothing = throw JSException(JSReferenceError("$name is not defined"))

/** `getClass(value)` from core's utils/types: the class name script sees for a value. */
fun getClass(value: Any?): String = when (value) {
    null, Unit -> "undefined"
    JSNull -> "null"
    is String -> "String"
    is Boolean -> "Boolean"
    is Double -> "Number"
    is JSArray<*> -> "Array"
    is JSDate -> "Date"
    is JSDynamic -> value.jsClassName ?: "Object"
    else -> value.javaClass.simpleName
}

/**
 * An untyped value read as a type parameter a call instantiates with an object class: the class's object for it (its `fromJS`).
 * Read as a nullable one (`T?`), script's null is Kotlin's.
 */
inline fun <reified T> jsCastTo(value: Any?): T = if (value is T) value else if (value === JSNull && null is T) null as T else jsConvertTo(value, T::class.java) as T

fun jsConvertTo(value: Any?, cls: Class<*>): Any? {
    if (value == null || cls.isInstance(value)) return value
    if (cls == JSDate::class.java) return jsDateFrom(value)
    val companion = try { cls.getField("Companion").get(null) } catch (_: Exception) { null } ?: return value
    val fromJS = companion.javaClass.methods.firstOrNull { it.name == "fromJS" && it.parameterCount == 1 } ?: return value
    return fromJS.invoke(companion, value)
}
