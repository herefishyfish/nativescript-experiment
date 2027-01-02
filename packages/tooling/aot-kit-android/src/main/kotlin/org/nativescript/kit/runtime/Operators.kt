package org.nativescript.kit

import kotlin.contracts.ExperimentalContracts
import kotlin.contracts.contract

// Operators

/** `typeof value`. */
fun jsTypeof(value: Any?): String = when (value) {
    null, Unit -> "undefined"
    // A Java char is a one-character string, as NativeScript marshals it.
    is String, is Char -> "string"
    is Boolean -> "boolean"
    JSNull -> "object"
    is Function<*>, is JSFunction, is JavaMethodRef, is Class<*> -> "function"
    is JSSymbol -> "symbol"
    is JSBigInt -> "bigint"
    else -> if (jsNumeric(value) != null) "number" else "object"
}

/**
 * `value === undefined || value === null`. Undefined has two forms: `null`, and `Unit`, which a `void` function's
 * result is when read untyped. A test for undefined accepts both, as `jsBox` folds them into one.
 */
fun jsIsNullish(value: Any?): Boolean = value == null || value === JSNull || value === Unit

/** `value || otherwise`: the value where it is truthy, else what `otherwise` gives, run only then. */
inline fun <T> jsOr(value: T, otherwise: () -> T): T = if (jsTruthy(value)) value else otherwise()

/** `value && then`: what `then` gives where the value is truthy, run only then, else the value. */
inline fun <T> jsAnd(value: T, then: () -> T): T = if (jsTruthy(value)) then() else value

/** JavaScript truthiness: false for undefined, null, false, 0, -0, NaN and "". Where it holds, the value is not null, so Kotlin smart-casts a tested local. */
@OptIn(ExperimentalContracts::class)
fun jsTruthy(value: Any?): Boolean {
    contract { returns(true) implies (value != null) }
    return when (value) {
        null, Unit, JSNull -> false
        is JSNonCallable -> jsTruthy(value.original)
        is Boolean -> value
        is Double -> value != 0.0 && !value.isNaN()
        is String -> value.isNotEmpty()
        is JSBigInt -> !value.isZero
        else -> jsNumeric(value)?.let { it != 0.0 && !it.isNaN() } ?: true
    }
}

/** `a === b`: numbers by value (NaN unequal to itself, -0 equal to +0), strings by code units, objects by identity. */
fun jsStrictEquals(a: Any?, b: Any?): Boolean {
    val p = jsBox(a)
    val q = jsBox(b)
    if (p == null || q == null) return p == null && q == null
    if (p is String && q is String) return p == q
    if (p is Boolean && q is Boolean) return p == q
    if (p is JSBigInt || q is JSBigInt) return p == q
    val m = jsNumeric(p)
    val n = jsNumeric(q)
    if (m != null || n != null) return m != null && n != null && m == n
    val x = jsIdentity(p)!!
    val y = jsIdentity(q)!!
    if (x is JSAdapted || y is JSAdapted) return jsSameFunction(jsUnadapted(x), jsUnadapted(y))
    if (x is JSFunction || y is JSFunction || x is kotlin.reflect.KCallable<*>) return jsSameFunction(x, y)
    return x === y
}

/** Whether two function values are one function: a wrapper is its original's, and references to one function are equal. */
internal fun jsSameFunction(a: Any, b: Any): Boolean {
    val f = (a as? JSFunction)?.original ?: a
    val g = (b as? JSFunction)?.original ?: b
    return f === g || (f is kotlin.reflect.KCallable<*> && f == g)
}

/** SameValueZero (`includes`, `Map` and `Set` keys): `===` except NaN equals NaN. */
fun jsSameValueZero(a: Any?, b: Any?): Boolean {
    val m = jsNumeric(a)
    val n = jsNumeric(b)
    if (m != null && n != null && m.isNaN() && n.isNaN()) return true
    return jsStrictEquals(a, b)
}

/** SameValue (`Object.is`): `===` except NaN equals NaN and -0 differs from +0. */
fun jsSameValue(a: Any?, b: Any?): Boolean {
    val m = jsNumeric(a)
    val n = jsNumeric(b)
    if (m != null && n != null) {
        if (m.isNaN() && n.isNaN()) return true
        return m == n && (1.0 / m).sign == (1.0 / n).sign
    }
    return jsStrictEquals(a, b)
}

private val Double.sign: Double get() = Math.signum(this)

/** `a == b`: null equals undefined; primitives compare after conversion; an object against a primitive through its string form. */
fun jsLooseEquals(a: Any?, b: Any?): Boolean {
    val x = jsBox(a)
    val y = jsBox(b)
    val xNullish = x == null || x === JSNull
    val yNullish = y == null || y === JSNull
    if (xNullish || yNullish) return xNullish && yNullish
    x!!; y!!
    // ToPrimitive leaves a primitive as it is, and a symbol equals no primitive but itself.
    if (x is JSSymbol || y is JSSymbol) return jsStrictEquals(jsToPrimitive(x), jsToPrimitive(y))
    if (x is JSBigInt) return jsBigIntLooseEquals(x, y)
    if (y is JSBigInt) return jsBigIntLooseEquals(y, x)
    val m = jsNumeric(x)
    val n = jsNumeric(y)
    if (m != null && n != null) return m == n
    if (x is String && y is String) return x == y
    if (x is Boolean && y is Boolean) return x == y
    if (x is Boolean) return jsLooseEquals(jsToNumber(x), y)
    if (y is Boolean) return jsLooseEquals(x, jsToNumber(y))
    if (m != null && y is String) return m == jsNumberFromString(y)
    if (x is String && n != null) return jsNumberFromString(x) == n
    val xPrimitive = x is String || m != null
    val yPrimitive = y is String || n != null
    if (!xPrimitive && yPrimitive) return jsLooseEquals(jsToPrimitive(x), y)
    if (xPrimitive && !yPrimitive) return jsLooseEquals(x, jsToPrimitive(y))
    return jsStrictEquals(x, y)
}

/** ToPrimitive: `hint` is "default", "number" or "string"; a date is its time only for "number". */
fun jsToPrimitive(value: Any?, hint: String = "default"): Any? {
    val v = jsBox(value)
    if (v is JSObject) jsExoticPrimitive(v, hint).let { if (it !== jsNotPrimitive) return it }
    return when (v) {
        null, is String, is Boolean, JSNull, is JSSymbol, is JSBigInt -> v
        is JSToPrimitive -> jsUserPrimitive(v, hint)
        is JSDate -> if (hint == "number") v.valueOf() else jsToString(v)
        is JSObject -> jsOrdinaryToPrimitive(hint, jsMethodOf(v, "valueOf"), jsMethodOf(v, "toString") ?: { jsObjectToString(v) })
        else -> jsNumeric(v) ?: (if (hint == "string") jsNotPrimitive else jsOwnValueOf(v)).let { if (it === jsNotPrimitive) jsToString(v) else it }
    }
}

private val jsNotPrimitive = Any()

/** An untyped object's `[Symbol.toPrimitive]` method called with the hint; `jsNotPrimitive` when it has none. */
private fun jsExoticPrimitive(v: JSObject, hint: String): Any? {
    val exotic = jsBox(v.jsGet(JSSymbol.toPrimitive.key))
    if (exotic == null || exotic === JSNull) return jsNotPrimitive
    if (!jsIsFunction(exotic)) throw JSException(JSTypeError("${jsInspect(exotic)} is not a function"))
    val result = jsCallValue(exotic, v, false, hint)
    if (result == null || result is String || result is Boolean || result === JSNull || result is JSSymbol || result is JSBigInt || jsNumeric(result) != null) return result
    throw JSException(JSTypeError("Cannot convert object to primitive value"))
}

/**
 * OrdinaryToPrimitive over an object literal's own `valueOf` and `toString`, in the order the hint asks; null stands for
 * Object.prototype's (a `valueOf` giving the object itself, a `toString` giving "[object Object]").
 */
fun jsOrdinaryToPrimitive(hint: String, valueOf: (() -> Any?)?, toString: (() -> Any?)?): Any? {
    val inherited: () -> Any? = { "[object Object]" }
    for (method in if (hint == "string") listOf(toString ?: inherited, valueOf) else listOf(valueOf, toString ?: inherited)) {
        val result = jsBox((method ?: continue)())
        if (result == null || result is String || result is Boolean || result === JSNull || result is JSSymbol || result is JSBigInt || jsNumeric(result) != null) return result
    }
    throw JSException(JSTypeError("Cannot convert object to primitive value"))
}

/** A plain object's method `name` (own or inherited), called with it as `this`; null where it has none. */
private fun jsMethodOf(v: JSObject, name: String): (() -> Any?)? = jsBox(v[name]).takeIf { jsIsFunction(it) }?.let { f -> { jsCallValue(f, v, false) } }

/** What a class's own `valueOf()` gives, when that is a primitive; else `jsNotPrimitive`. */
private fun jsOwnValueOf(v: Any): Any? {
    val result = when (v) {
        is JSValueOf -> jsBox(v.jsValueOf())
        else -> return jsNotPrimitive
    }
    return if (result == null || result is String || result is Boolean || result === JSNull || result is JSSymbol || result is JSBigInt || jsNumeric(result) != null) result else jsNotPrimitive
}

/** `a < b` (the Abstract Relational Comparison): two strings by UTF-16 code units, anything else as numbers, false where either is NaN. */
fun jsLess(a: Any?, b: Any?): Boolean {
    val x = jsToPrimitive(a, "number")
    val y = jsToPrimitive(b, "number")
    return if (x is String && y is String) x < y else jsToNumber(x) < jsToNumber(y)
}

fun jsLessOrEqual(a: Any?, b: Any?): Boolean {
    val x = jsToPrimitive(a, "number")
    val y = jsToPrimitive(b, "number")
    return if (x is String && y is String) x <= y else jsToNumber(x) <= jsToNumber(y)
}

fun jsGreater(a: Any?, b: Any?): Boolean {
    val x = jsToPrimitive(a, "number")
    val y = jsToPrimitive(b, "number")
    return if (x is String && y is String) x > y else jsToNumber(x) > jsToNumber(y)
}

fun jsGreaterOrEqual(a: Any?, b: Any?): Boolean {
    val x = jsToPrimitive(a, "number")
    val y = jsToPrimitive(b, "number")
    return if (x is String && y is String) x >= y else jsToNumber(x) >= jsToNumber(y)
}

/** A `+` operand beside a string: ToString(ToPrimitive(value, default)). */
fun jsToStringDefault(value: Any?): String = jsToString(jsToPrimitive(value))

/** `Number(value)` / unary `+`. */
fun jsToNumber(value: Any?): Double = when (val v = jsBox(value)) {
    null -> Double.NaN
    is Double -> v
    is String -> jsNumberFromString(v)
    is Boolean -> if (v) 1.0 else 0.0
    JSNull -> 0.0
    is JSDate -> v.valueOf()
    is JSBigInt -> v.toDouble()
    is Function<*>, is JSFunction -> Double.NaN
    is JSSymbol -> throw JSException(JSTypeError("Cannot convert a Symbol value to a number"))
    is JSToPrimitive -> jsToNumber(jsUserPrimitive(v, "number"))
    is JSValueOf, is JSObject -> jsToNumber(jsToPrimitive(v, "number"))
    else -> jsNumeric(v) ?: jsNumberFromString(jsToString(v))
}

/** An untyped value where code declares a number: a string as `==` and arithmetic read it; anything else not a number, 0. */
fun jsNumberOrZero(value: Any?): Double = when (value) {
    is Double -> value
    is String -> jsNumberFromString(value)
    // A boxed Java number (a callback's `java.lang.Integer` context) is a number to script.
    is Number -> value.toDouble()
    else -> 0.0
}

/** An untyped value where code declares a string: a number or boolean as its string; undefined, null or anything else not a string, "". */
fun jsStringOrEmpty(value: Any?): String = when (value) {
    is String -> value
    is Double, is Boolean -> jsToString(value)
    else -> ""
}

/** As `jsStringOrEmpty`, with undefined and null kept apart from "" for code that tests for them. */
fun jsStringOrNull(value: Any?): String? = when (value) {
    is String -> value
    is Double, is Boolean -> jsToString(value)
    else -> null
}

/** A string, number or boolean where code declares a number, converted as `Number(value)`; null for anything else. */
fun jsNumberOrNull(value: Any?): Double? = when (value) {
    is Double -> value
    is String -> jsNumberFromString(value)
    is Boolean -> if (value) 1.0 else 0.0
    else -> jsNumeric(value)
}

/** A string, number or boolean where code declares a boolean, converted as `Boolean(value)`; null for anything else. */
fun jsBooleanOrNull(value: Any?): Boolean? = when (value) {
    is Boolean -> value
    is String, is Double -> jsTruthy(value)
    else -> null
}

/** As `jsBooleanOrNull`, false for anything else. */
fun jsBooleanOrFalse(value: Any?): Boolean = jsBooleanOrNull(value) ?: false

// A value asserted to a string, number or boolean (`x as boolean`), an assertion script erases: converted as JavaScript
// converts it where the type is needed (undefined and null are "" as a string), never refused.
fun jsAssertedString(value: Any?): String = value as? String ?: if (jsIsNullish(value)) "" else jsToString(value)

fun jsAssertedNumber(value: Any?): Double = value as? Double ?: jsToNumber(value)

fun jsAssertedBoolean(value: Any?): Boolean = value as? Boolean ?: jsTruthy(value)

// As the three above, where the place takes undefined: undefined and null stay null.
fun jsAssertedStringOrNull(value: Any?): String? = if (jsIsNullish(value)) null else jsAssertedString(value)

fun jsAssertedNumberOrNull(value: Any?): Double? = if (jsIsNullish(value)) null else jsAssertedNumber(value)

fun jsAssertedBooleanOrNull(value: Any?): Boolean? = if (jsIsNullish(value)) null else jsAssertedBoolean(value)

/**
 * An untyped value asserted to a string, number or boolean: a value `jsTypeof` calls that type passes, in
 * whatever representation it has (an `Int`, a `Char`), an empty state reads as `jsAssertedString`/`jsAssertedNumber`/
 * `jsAssertedBoolean` read it, and any other value is JavaScript's TypeError there rather than a converted one.
 */
fun jsCheckedString(value: Any?): String = when (val v = jsBox(value)) {
    is String -> v
    is Char -> v.toString()
    else -> if (jsIsNullish(v)) "" else jsCheckedFailure(v, "string")
}

fun jsCheckedNumber(value: Any?): Double {
    val v = jsBox(value)
    return jsNumeric(v) ?: if (jsIsNullish(v)) jsToNumber(v) else jsCheckedFailure(v, "number")
}

fun jsCheckedBoolean(value: Any?): Boolean {
    val v = jsBox(value)
    return v as? Boolean ?: if (jsIsNullish(v)) false else jsCheckedFailure(v, "boolean")
}

fun jsCheckedStringOrNull(value: Any?): String? = if (jsIsNullish(value)) null else jsCheckedString(value)

fun jsCheckedNumberOrNull(value: Any?): Double? = if (jsIsNullish(value)) null else jsCheckedNumber(value)

fun jsCheckedBooleanOrNull(value: Any?): Boolean? = if (jsIsNullish(value)) null else jsCheckedBoolean(value)

/** As `jsCheckedNumberOrNull` and `jsAssertedNumberOrNull` for a built-in's optional number parameter: null only where the value is undefined, since JavaScript's null converts (to 0). */
fun jsCheckedNumberOrUndefined(value: Any?): Double? = if (value == null || value === Unit) null else jsCheckedNumber(value)

fun jsAssertedNumberOrUndefined(value: Any?): Double? = if (value == null || value === Unit) null else jsAssertedNumber(value)

/**
 * An untyped value asserted to an array of strings, numbers or booleans: an array's elements each checked by
 * `element`, an empty state read as `jsArrayFrom` reads it, and any other value JavaScript's TypeError there.
 */
fun <T> jsCheckedArray(value: Any?, element: (Any?) -> T): JSArray<T> {
    if (jsIsNullish(value) || value is JSArray<*> || value!!.javaClass.isArray) return jsArrayFrom(value, element)
    throw JSException(JSTypeError("${jsTypeof(value)} is not an array"))
}

private fun jsCheckedFailure(value: Any?, type: String): Nothing = throw JSException(JSTypeError("${jsTypeof(value)} is not a $type"))

private val joinGuards = object : ThreadLocal<ArrayList<Any>>() {
    override fun initialValue() = ArrayList<Any>()
}

/** The arrays the calling thread is turning into strings: one met again inside itself is "". */
internal val jsJoinGuard: ArrayList<Any> get() = joinGuards.get()!!

/** `String(value)`: arrays join with ",", plain objects are "[object Object]", errors "Name: message". */
fun jsToString(value: Any?): String = when (val v = jsBox(value)) {
    null -> "undefined"
    is String -> v
    is Double -> jsNumberToString(v)
    is Boolean -> if (v) "true" else "false"
    JSNull -> "null"
    is JSToPrimitive -> jsToString(jsUserPrimitive(v, "string"))
    is JSStringConvertible -> v.toString()
    is JSSymbol -> v.toString()
    is JSBigInt -> v.toString()
    is JSToStringTag -> "[object ${v.jsToStringTag}]"
    is JSError -> v.jsErrorString
    is JSArray<*> -> jsJoin(v.storage, ",", v)
    is Pair<*, *> -> jsJoin(listOf(v.first, v.second), ",", v)
    is Triple<*, *, *> -> jsJoin(listOf(v.first, v.second, v.third), ",", v)
    is JSMap<*, *> -> "[object Map]"
    is JSSet<*> -> "[object Set]"
    is JSThenable -> "[object Promise]"
    is Function<*>, is JSFunction -> "function () { [native code] }"
    is JSObject -> jsToString(jsToPrimitive(v, "string"))
    else -> jsNumeric(v)?.let { jsNumberToString(it) } ?: if (v is JSDynamic) jsObjectToString(v) else v.toString()
}

internal fun jsJoin(elements: List<Any?>, separator: String, owner: Any): String {
    val guard = jsJoinGuard
    if (guard.any { it === owner }) return ""
    guard.add(owner)
    try {
        val out = StringBuilder()
        elements.forEachIndexed { i, element ->
            if (i > 0) out.append(separator)
            val e = jsBox(element)
            if (e != null && e !== JSNull) out.append(jsToString(e))
        }
        return out.toString()
    } finally {
        guard.removeAt(guard.size - 1)
    }
}

/** `a + b` for untyped operands: concatenation when either side is (or converts to) a string, else addition. */
fun jsAdd(a: Any?, b: Any?): Any? {
    val x = jsToPrimitive(a)
    val y = jsToPrimitive(b)
    if (x is String || y is String) return jsToString(x) + jsToString(y)
    return jsToNumber(x) + jsToNumber(y)
}

// What an operator converts where the compiler holds an operand untyped (the Swift kit's throwing conversions, one name
// each on both kits): JavaScript's TypeErrors for a BigInt beside a number and a Symbol as a number or string.

/** ToNumeric: a BigInt as it is, anything else its number. */
private fun jsNumericOf(value: Any?): Any = when (val p = jsToPrimitive(value, "number")) {
    is JSBigInt -> p
    else -> jsToNumber(p)
}

private fun jsMixedBigInt() = JSException(JSTypeError("Cannot mix BigInt and other types, use explicit conversions"))

/** `a + b`: as `jsAdd`; two BigInts add as BigInts, and a BigInt beside a number is a TypeError. */
fun jsAddThrowing(a: Any?, b: Any?): Any? {
    val x = jsToPrimitive(a)
    val y = jsToPrimitive(b)
    if (x is String || y is String) return jsToStringThrowing(x) + jsToStringThrowing(y)
    val m = jsNumericOf(x)
    val n = jsNumericOf(y)
    if (m is JSBigInt && n is JSBigInt) return m + n
    if (m is JSBigInt || n is JSBigInt) throw jsMixedBigInt()
    return jsToNumber(m) + jsToNumber(n)
}

/** `op` on two operands' numbers: two BigInts give `op` of their numbers, and a BigInt beside a number is a TypeError. */
private inline fun jsNumericThrowing(a: Any?, b: Any?, op: (Double, Double) -> Double): Double {
    val m = jsNumericOf(a)
    val n = jsNumericOf(b)
    if (m is JSBigInt && n is JSBigInt) return op(m.toDouble(), n.toDouble())
    if (m is JSBigInt || n is JSBigInt) throw jsMixedBigInt()
    return op(jsToNumber(m), jsToNumber(n))
}

/** The numeric and bitwise operators where an operand is held untyped. */
fun jsSubtractThrowing(a: Any?, b: Any?): Double = jsNumericThrowing(a, b) { x, y -> x - y }
fun jsMultiplyThrowing(a: Any?, b: Any?): Double = jsNumericThrowing(a, b) { x, y -> x * y }
fun jsDivideThrowing(a: Any?, b: Any?): Double = jsNumericThrowing(a, b) { x, y -> x / y }
fun jsRemainderThrowing(a: Any?, b: Any?): Double = jsNumericThrowing(a, b) { x, y -> x % y }
fun jsExponentThrowing(a: Any?, b: Any?): Double = jsNumericThrowing(a, b, ::jsPow)
fun jsBitAndThrowing(a: Any?, b: Any?): Double = jsNumericThrowing(a, b, ::jsBitAnd)
fun jsBitOrThrowing(a: Any?, b: Any?): Double = jsNumericThrowing(a, b, ::jsBitOr)
fun jsBitXorThrowing(a: Any?, b: Any?): Double = jsNumericThrowing(a, b, ::jsBitXor)
fun jsShiftLeftThrowing(a: Any?, b: Any?): Double = jsNumericThrowing(a, b, ::jsShiftLeft)
fun jsShiftRightThrowing(a: Any?, b: Any?): Double = jsNumericThrowing(a, b, ::jsShiftRight)
fun jsShiftRightUnsignedThrowing(a: Any?, b: Any?): Double = jsNumericThrowing(a, b, ::jsShiftRightUnsigned)

/** `op` where its value is held untyped: two BigInts give `big` of them, and a BigInt beside a number is a TypeError. */
private inline fun jsNumericUntypedThrowing(a: Any?, b: Any?, op: (Double, Double) -> Double, big: (JSBigInt, JSBigInt) -> JSBigInt): Any? {
    val m = jsNumericOf(a)
    val n = jsNumericOf(b)
    if (m is JSBigInt && n is JSBigInt) return big(m, n)
    if (m is JSBigInt || n is JSBigInt) throw jsMixedBigInt()
    return op(jsToNumber(m), jsToNumber(n))
}

/** The numeric and bitwise operators where both operands are held untyped or BigInts and the value is held untyped. */
fun jsSubtractUntypedThrowing(a: Any?, b: Any?): Any? = jsNumericUntypedThrowing(a, b, { x, y -> x - y }) { x, y -> x - y }
fun jsMultiplyUntypedThrowing(a: Any?, b: Any?): Any? = jsNumericUntypedThrowing(a, b, { x, y -> x * y }) { x, y -> x * y }
fun jsDivideUntypedThrowing(a: Any?, b: Any?): Any? = jsNumericUntypedThrowing(a, b, { x, y -> x / y }, { x, y -> JSBigInt.divide(x, y) })
fun jsRemainderUntypedThrowing(a: Any?, b: Any?): Any? = jsNumericUntypedThrowing(a, b, { x, y -> x % y }, { x, y -> JSBigInt.remainder(x, y) })
fun jsExponentUntypedThrowing(a: Any?, b: Any?): Any? = jsNumericUntypedThrowing(a, b, ::jsPow, { x, y -> JSBigInt.power(x, y) })
fun jsBitAndUntypedThrowing(a: Any?, b: Any?): Any? = jsNumericUntypedThrowing(a, b, ::jsBitAnd) { x, y -> x and y }
fun jsBitOrUntypedThrowing(a: Any?, b: Any?): Any? = jsNumericUntypedThrowing(a, b, ::jsBitOr) { x, y -> x or y }
fun jsBitXorUntypedThrowing(a: Any?, b: Any?): Any? = jsNumericUntypedThrowing(a, b, ::jsBitXor) { x, y -> x xor y }
fun jsShiftLeftUntypedThrowing(a: Any?, b: Any?): Any? = jsNumericUntypedThrowing(a, b, ::jsShiftLeft, { x, y -> JSBigInt.shiftLeft(x, y) })
fun jsShiftRightUntypedThrowing(a: Any?, b: Any?): Any? = jsNumericUntypedThrowing(a, b, ::jsShiftRight, { x, y -> JSBigInt.shiftRight(x, y) })
fun jsShiftRightUnsignedUntypedThrowing(a: Any?, b: Any?): Any? =
    jsNumericUntypedThrowing(a, b, ::jsShiftRightUnsigned) { _, _ -> throw JSException(JSTypeError("BigInts have no unsigned right shift, use >> instead")) }

/** Unary `+`: ToNumber, a TypeError for a BigInt. */
fun jsToNumberThrowing(value: Any?): Double {
    val n = jsNumericOf(value)
    if (n is JSBigInt) throw JSException(JSTypeError("Cannot convert a BigInt value to a number"))
    return jsToNumber(n)
}

/** `n += value` for a number `n`: ToNumeric of value, a BigInt beside the number a TypeError. */
fun jsNumberAddendThrowing(value: Any?): Double = jsNumericOf(value).let { if (it is JSBigInt) throw jsMixedBigInt() else jsToNumber(it) }

/** Unary `-` and `~`: ToNumeric, a BigInt as its number. */
fun jsToNumericThrowing(value: Any?): Double = jsNumericOf(value).let { if (it is JSBigInt) it.toDouble() else jsToNumber(it) }

/** A `+` operand beside a string: ToString(ToPrimitive(value, default)). */
fun jsToStringDefaultThrowing(value: Any?): String = jsToStringThrowing(jsToPrimitive(value))

/** A template literal's substitution: ToString, a TypeError for a Symbol. */
fun jsToStringThrowing(value: Any?): String {
    val v = jsBox(value)
    if (v is JSSymbol) throw JSException(JSTypeError("Cannot convert a Symbol value to a string"))
    return jsToString(v)
}

/** `String(value)`: a Symbol its description, anything else ToString (`jsToStringThrowing`). */
fun jsStringThrowing(value: Any?): String = jsBox(value).let { if (it is JSSymbol) jsToString(it) else jsToStringThrowing(it) }

/**
 * IsLessThan(a, b): ToPrimitive (number) of `a` then `b` where `leftFirst`, else `b` then `a`; two strings by UTF-16 code
 * units, anything else as numbers (a Symbol a TypeError). Null where either is NaN.
 */
private fun jsLessThanThrowing(a: Any?, b: Any?, leftFirst: Boolean): Boolean? {
    val x: Any?
    val y: Any?
    if (leftFirst) {
        x = jsToPrimitive(a, "number")
        y = jsToPrimitive(b, "number")
    } else {
        y = jsToPrimitive(b, "number")
        x = jsToPrimitive(a, "number")
    }
    if (x is String && y is String) return x < y
    if (x is JSSymbol || y is JSSymbol) throw JSException(JSTypeError("Cannot convert a Symbol value to a number"))
    val m = jsToNumber(x)
    val n = jsToNumber(y)
    return if (m.isNaN() || n.isNaN()) null else m < n
}

/** The relational operators where an operand's conversion may throw. */
fun jsLessThrowing(a: Any?, b: Any?): Boolean = jsLessThanThrowing(a, b, true) == true
fun jsGreaterThrowing(a: Any?, b: Any?): Boolean = jsLessThanThrowing(b, a, false) == true
fun jsLessOrEqualThrowing(a: Any?, b: Any?): Boolean = jsLessThanThrowing(b, a, false) == false
fun jsGreaterOrEqualThrowing(a: Any?, b: Any?): Boolean = jsLessThanThrowing(a, b, true) == false

/** `a ?? b` for an untyped value: null and undefined both give way. */
inline fun jsNullishCoalesce(a: Any?, b: () -> Any?): Any? = if (jsIsNullish(a)) b() else a

/** A number as JavaScript prints it: `4`, not `4.0`. */
fun js(value: Double): String = jsNumberToString(value)
fun js(value: Int): String = value.toString()
fun js(value: Boolean): String = if (value) "true" else "false"
fun js(value: String): String = value
fun js(value: Any?): String = jsToString(value)

/** `Object.is` for a signal's writes: objects by identity. */
fun jsSame(a: Any?, b: Any?): Boolean = jsSameValue(a, b)
