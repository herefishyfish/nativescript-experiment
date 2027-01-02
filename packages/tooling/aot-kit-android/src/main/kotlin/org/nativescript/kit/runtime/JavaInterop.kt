package org.nativescript.kit

import java.util.concurrent.ConcurrentHashMap
import java.lang.reflect.Array as JavaArray
import java.lang.reflect.Constructor
import java.lang.reflect.Field
import java.lang.reflect.Method
import java.lang.reflect.Modifier

// Java objects held untyped

/** Properties script added to a Java object the host cannot keep them on, by the object's identity. */
private val javaExpandos = JSWeakIdentityTable<JSObject>()

/**
 * Where the host keeps the properties script adds to a Java object of its own (an Android view, in
 * a view tag): the object's, made when `create` and none is there; null leaves them to the runtime's
 * table. Kept on the object, they go with it even when a value reaches back to it.
 */
@Volatile var jsJavaExpandoHost: ((target: Any, create: Boolean) -> JSObject?)? = null

private fun javaExpando(target: Any): JSObject? {
    jsJavaExpandoHost?.invoke(target, false)?.let { return it }
    return if (javaExpandos.isEmpty) null else javaExpandos.get(target)
}

private fun javaExpandoForWrite(target: Any): JSObject =
    jsJavaExpandoHost?.invoke(target, true) ?: javaExpandos.getOrPut(target) { JSObject() }

/** Sentinel tags for reflection overload cache keys. */
private val NULL_ARG_TAG = Any()
private val CHAR_STRING_TAG = Any()
private val NO_REFLECT_MATCH = Any()

private val JAVA_NUMBER_RANK: Map<Class<*>?, Int> = mapOf(
    Int::class.javaPrimitiveType to 0,
    Long::class.javaPrimitiveType to 1,
    Float::class.javaPrimitiveType to 2,
    Double::class.javaPrimitiveType to 3,
    Short::class.javaPrimitiveType to 4,
    Byte::class.javaPrimitiveType to 5,
)

private fun reflectArgTag(value: Any?): Any = when {
    value == null || value === JSNull || value === Unit -> NULL_ARG_TAG
    value is String && value.length == 1 -> CHAR_STRING_TAG
    else -> value.javaClass
}

private fun reflectArgKey(args: Array<out Any?>): Any = when (args.size) {
    0 -> Unit
    1 -> reflectArgTag(args[0])
    else -> List(args.size) { reflectArgTag(args[it]) }
}

private fun reflectArgKey(args: List<Any?>): Any = when (args.size) {
    0 -> Unit
    1 -> reflectArgTag(args[0])
    else -> List(args.size) { reflectArgTag(args[it]) }
}

private class CachedMethod(val method: Method, val paramTypes: Array<Class<*>>)

private class CachedCtor(val ctor: Constructor<*>, val paramTypes: Array<Class<*>>)

/** Kotlin's synthetic default-argument constructor (`Foo(a, b, mask, DefaultConstructorMarker)`). */
private class DefaultCtor(val ctor: Constructor<*>, val paramCount: Int, val maskCount: Int, val paramTypes: Array<Class<*>>)

private fun defaultCtorOf(k: Constructor<*>): DefaultCtor? {
    val types = k.parameterTypes
    val total = types.size
    if (total < 3 || types[total - 1].name != "kotlin.jvm.internal.DefaultConstructorMarker") return null
    var m = 1
    while (true) {
        val n = total - 1 - m
        if (n < 1) return null
        if ((n + 31) / 32 == m) {
            for (i in 0 until m) if (types[n + i] != Int::class.javaPrimitiveType) return null
            return DefaultCtor(k, n, m, types)
        }
        m++
    }
}

private fun defaultJvmValue(type: Class<*>): Any? = when {
    !type.isPrimitive -> null
    type == Int::class.javaPrimitiveType -> 0
    type == Double::class.javaPrimitiveType -> 0.0
    type == Boolean::class.javaPrimitiveType -> false
    type == Long::class.javaPrimitiveType -> 0L
    type == Float::class.javaPrimitiveType -> 0f
    type == Short::class.javaPrimitiveType -> 0.toShort()
    type == Byte::class.javaPrimitiveType -> 0.toByte()
    type == Char::class.javaPrimitiveType -> '\u0000'
    else -> null
}

private fun hasEnumParam(types: Array<Class<*>>): Boolean {
    for (t in types) if (t.isEnum) return true
    return false
}

/**
 * A class's public members, constructors, and resolved overloads, looked up once: `getMethods()`,
 * `getConstructors()`, and `getDeclaredMethods()` copy and sort arrays on every call, and scoring
 * overloads per invocation is too slow for hot view construction and property access.
 */
private class JavaMembers(private val cls: Class<*>) {
    val methods: Map<String, List<Method>> by lazy { cls.methods.filter { !Modifier.isStatic(it.modifiers) }.groupBy { it.name } }
    val staticMethods: Map<String, List<Method>> by lazy { cls.methods.filter { Modifier.isStatic(it.modifiers) }.groupBy { it.name } }
    val constructors: Array<Constructor<*>> by lazy { cls.constructors }
    val declaredConstructors: Array<Constructor<*>> by lazy { cls.declaredConstructors }
    val defaultConstructors: List<DefaultCtor> by lazy {
        val seen = HashSet<Constructor<*>>()
        val out = ArrayList<DefaultCtor>()
        for (k in constructors) if (seen.add(k)) defaultCtorOf(k)?.let { out.add(it) }
        for (k in declaredConstructors) if (seen.add(k)) defaultCtorOf(k)?.let { it.ctor.isAccessible = true; out.add(it) }
        out
    }
    val declaredMethodsByName: Map<String, List<Method>> by lazy {
        val map = HashMap<String, ArrayList<Method>>()
        var c: Class<*>? = cls
        while (c != null) {
            for (m in c.declaredMethods) map.getOrPut(m.name) { ArrayList() }.add(m)
            c = c.superclass
        }
        map
    }
    private val fields = ConcurrentHashMap<String, Any>()
    @Volatile private var zeroArgCtor: Any? = null
    private val ctorCache = ConcurrentHashMap<Any, Any>()
    private val methodCache = ConcurrentHashMap<Any, Any>()
    private val declaredMethodCache = ConcurrentHashMap<Any, Any>()

    fun field(name: String): Field? = fields.getOrPut(name) {
        try { cls.getField(name).also { it.isAccessible = true } } catch (_: NoSuchFieldException) { Unit }
    } as? Field

    fun resolveMethod(name: String, static: Boolean, candidates: List<Method>, args: List<Any?>): CachedMethod? {
        val cacheKey = Triple(static, name, reflectArgKey(args))
        val cached = methodCache[cacheKey]
        if (cached != null) return if (cached === NO_REFLECT_MATCH) null else cached as CachedMethod
        var best: CachedMethod? = null
        var bestScore = Int.MAX_VALUE
        var anyEnum = false
        for (m in candidates) {
            if (m.parameterCount != args.size) continue
            val types = m.parameterTypes
            if (hasEnumParam(types)) anyEnum = true
            var total = 0
            var ok = true
            for (i in types.indices) {
                val s = javaScore(args[i], types[i])
                if (s == null) { ok = false; break }
                total += s
            }
            if (ok && total < bestScore) {
                bestScore = total
                m.isAccessible = true
                best = CachedMethod(m, types)
            }
        }
        if (!anyEnum) methodCache[cacheKey] = best ?: NO_REFLECT_MATCH
        return best
    }

    fun resolveDeclaredMethod(name: String, args: Array<out Any?>): CachedMethod? {
        val cacheKey = Pair(name, reflectArgKey(args))
        val cached = declaredMethodCache[cacheKey]
        if (cached != null) return if (cached === NO_REFLECT_MATCH) null else cached as CachedMethod
        val candidates = declaredMethodsByName[name] ?: emptyList()
        var found: CachedMethod? = null
        var anyEnum = false
        for (m in candidates) {
            if (m.parameterCount != args.size) continue
            val types = m.parameterTypes
            if (hasEnumParam(types)) anyEnum = true
            var ok = true
            for (i in types.indices) {
                if (javaScore(args[i], types[i]) == null) { ok = false; break }
            }
            if (ok) {
                m.isAccessible = true
                found = CachedMethod(m, types)
                break
            }
        }
        if (!anyEnum) declaredMethodCache[cacheKey] = found ?: NO_REFLECT_MATCH
        return found
    }

    fun resolveConstructor(args: Array<out Any?>): Any? {
        if (args.isEmpty()) {
            zeroArgCtor?.let { return if (it === NO_REFLECT_MATCH) null else it }
            val resolved = pickConstructor(args)
            zeroArgCtor = resolved ?: NO_REFLECT_MATCH
            return resolved
        }
        val cacheKey = reflectArgKey(args)
        val cached = ctorCache[cacheKey]
        if (cached != null) return if (cached === NO_REFLECT_MATCH) null else cached
        var anyEnum = false
        val resolved = pickConstructor(args) { anyEnum = true }
        if (!anyEnum) ctorCache[cacheKey] = resolved ?: NO_REFLECT_MATCH
        return resolved
    }

    private fun pickConstructor(args: Array<out Any?>, onEnum: () -> Unit = {}): Any? {
        fun pickExact(ctors: Array<Constructor<*>>, makeAccessible: Boolean): CachedCtor? {
            var best: CachedCtor? = null
            var bestScore = Int.MAX_VALUE
            for (k in ctors) {
                if (k.parameterCount != args.size) continue
                val types = k.parameterTypes
                if (hasEnumParam(types)) onEnum()
                var total = 0
                var ok = true
                for (i in types.indices) {
                    val s = javaScore(args[i], types[i])
                    if (s == null) { ok = false; break }
                    total += s
                }
                if (ok && total < bestScore) {
                    bestScore = total
                    best = CachedCtor(k, types)
                }
            }
            if (best != null) {
                if (makeAccessible) best.ctor.isAccessible = true else try { best.ctor.isAccessible = true } catch (_: SecurityException) {}
            }
            return best
        }
        pickExact(constructors, false)?.let { return it }
        pickExact(declaredConstructors, true)?.let { return it }
        // Kotlin class constructor with default parameter values (synthetic `DefaultConstructorMarker` overload).
        var bestDefault: DefaultCtor? = null
        var bestScore = Int.MAX_VALUE
        for (dc in defaultConstructors) {
            if (args.size >= dc.paramCount) continue
            if (hasEnumParam(dc.paramTypes)) onEnum()
            var total = 0
            var ok = true
            for (i in args.indices) {
                val s = javaScore(args[i], dc.paramTypes[i])
                if (s == null) { ok = false; break }
                total += s
            }
            if (ok && total < bestScore) {
                bestScore = total
                bestDefault = dc
            }
        }
        return bestDefault
    }
}

private val javaMembers = ConcurrentHashMap<Class<*>, JavaMembers>()

private fun membersOf(cls: Class<*>): JavaMembers = javaMembers.getOrPut(cls) { JavaMembers(cls) }

/** A public field of the object's class, or null. */
private fun javaField(target: Any, name: String, static: Boolean): Field? {
    val cls = if (static && target is Class<*>) target else target.javaClass
    return membersOf(cls).field(name)?.takeIf { Modifier.isStatic(it.modifiers) == static }
}

private fun javaMethods(cls: Class<*>, name: String, static: Boolean): List<Method> =
    membersOf(cls).let { if (static) it.staticMethods else it.methods }[name] ?: emptyList()

/** `key in javaObject`: a public method or field of its class, or a property script added to it. */
fun jsJavaHas(target: Any, key: String): Boolean {
    val static = target is Class<*>
    val cls = if (static) target as Class<*> else target.javaClass
    if (javaExpando(target)?.has(key) == true || javaField(target, key, static) != null || javaMethods(cls, key, static).isNotEmpty()) return true
    // A class's static member script declared (`static tapEvent`): a Kotlin companion's property, its field on the class.
    if (static) {
        var c: Class<*>? = cls
        while (c != null) {
            if (c.declaredFields.any { it.name == key && Modifier.isStatic(it.modifiers) }) return true
            c = c.superclass
        }
    }
    return false
}

/** A Java method read as a value: called later with script arguments, the overload chosen and cached by arg types. */
class JavaMethodRef(private val target: Any?, private val cls: Class<*>, private val name: String, private val methods: List<Method>) {
    fun call(args: List<Any?>): Any? {
        val chosen = membersOf(cls).resolveMethod(name, target == null, methods, args)
            ?: throw JSException(JSTypeError("${cls.name}.$name: no overload takes these ${args.size} arguments"))
        return try {
            val raw = if (args.isEmpty()) {
                chosen.method.invoke(target)
            } else {
                val converted = Array(args.size) { i -> toJavaValue(args[i], chosen.paramTypes[i]) }
                chosen.method.invoke(target, *converted)
            }
            fromJavaResult(chosen.method, raw)
        } catch (e: java.lang.reflect.InvocationTargetException) {
            throw e.targetException
        }
    }
}

/**
 * A Java package read untyped (`(<any>androidx).core.view`): its classes and packages by name. A capitalized name with
 * no class is undefined, so `?.` can test a class is there; the JVM can't list packages, so any other name is one.
 */
class JSJavaPackage(val name: String) : JSDynamic {
    override fun jsGet(key: String): Any? = try { Class.forName("$name.$key") } catch (_: ClassNotFoundException) {
        if (key.firstOrNull()?.isUpperCase() == true) null else JSJavaPackage("$name.$key")
    }
    override fun jsSet(key: String, value: Any?) {}
    override val jsKeys: List<String> get() = listOf()
    override val jsClassName: String? get() = null
}

/** NativeScript's `Array.create(type, n)` called untyped: a Java array of n default elements, of a primitive by its name or of a class. */
fun jsArrayCreate(type: Any?, length: Double): Any {
    val element = when (type) {
        is Class<*> -> type
        "boolean" -> Boolean::class.javaPrimitiveType!!
        "byte" -> Byte::class.javaPrimitiveType!!
        "char" -> Char::class.javaPrimitiveType!!
        "short" -> Short::class.javaPrimitiveType!!
        "int" -> Int::class.javaPrimitiveType!!
        "long" -> Long::class.javaPrimitiveType!!
        "float" -> Float::class.javaPrimitiveType!!
        "double" -> Double::class.javaPrimitiveType!!
        is String -> Class.forName(type)
        else -> throw JSException(JSTypeError("Array.create: ${jsTypeof(type)} is no Java type"))
    }
    return JavaArray.newInstance(element, length.toInt())
}

/** A Java method Kotlin cannot reach from where core calls it (a protected one), found and cached by reflection. */
fun jsCallDeclared(target: Any?, name: String, vararg args: Any?): Any? {
    val receiver = target ?: throw JSException(JSTypeError("Cannot read properties of undefined (reading '$name')"))
    val chosen = membersOf(receiver.javaClass).resolveDeclaredMethod(name, args)
        ?: throw JSException(JSTypeError("${receiver.javaClass.name}.$name: no method takes these ${args.size} arguments"))
    return try {
        val raw = if (args.isEmpty()) {
            chosen.method.invoke(receiver)
        } else {
            val converted = Array(args.size) { i -> toJavaValue(args[i], chosen.paramTypes[i]) }
            chosen.method.invoke(receiver, *converted)
        }
        fromJavaResult(chosen.method, raw)
    } catch (e: java.lang.reflect.InvocationTargetException) {
        throw e.targetException
    }
}

/** `new C(args)` where `C` is a class held as a value: the constructor the arguments fit best, cached by arg types. */
fun jsNew(cls: Any?, vararg args: Any?): Any? {
    if (cls is JSConstructible) return cls.jsConstruct(args)
    if (cls is JSMethod) {
        val obj = JSObject()
        val proto = jsGet(cls, "prototype")
        if (proto != null && proto !== JSNull && (jsTypeof(proto) == "object" || jsIsFunction(proto))) jsSetPrototypeOf(obj, proto)
        if (cls.name.isNotEmpty()) obj.jsClassName = cls.name
        val result = jsBox(cls.call(obj, args))
        return if (result != null && result !== JSNull && (jsTypeof(result) == "object" || jsIsFunction(result))) result else obj
    }
    val c = cls as? Class<*> ?: throw JSException(JSTypeError("${jsTypeof(cls)} is not a constructor"))
    // Zero-arg fast path for core NativeScript view & data classes: bypasses reflection completely.
    if (args.isEmpty()) {
        when (c) {
            StackLayout::class.java -> return StackLayout()
            Label::class.java -> return Label()
            GridLayout::class.java -> return GridLayout()
            FlexboxLayout::class.java -> return FlexboxLayout()
            ScrollView::class.java -> return ScrollView()
            AbsoluteLayout::class.java -> return AbsoluteLayout()
            DockLayout::class.java -> return DockLayout()
            WrapLayout::class.java -> return WrapLayout()
            ContentView::class.java -> return ContentView()
            Button::class.java -> return Button()
            Image::class.java -> return Image()
            ListView::class.java -> return ListView()
            Page::class.java -> return Page()
            Frame::class.java -> return Frame()
            TextField::class.java -> return TextField()
            TextView::class.java -> return TextView()
            Switch::class.java -> return Switch()
            ActivityIndicator::class.java -> return ActivityIndicator()
            Progress::class.java -> return Progress()
            Slider::class.java -> return Slider()
            Span::class.java -> return Span()
            FormattedString::class.java -> return FormattedString()
            Observable::class.java -> return Observable()
            JSObject::class.java -> return JSObject()
        }
    }
    if (JSTypedArray::class.java.isAssignableFrom(c)) {
        val a0 = args.getOrNull(0)
        val a1 = args.getOrNull(1)?.let { if (it === JSNull) 0.0 else jsToNumberThrowing(it) }
        val a2 = args.getOrNull(2)?.let { if (it === JSNull) 0.0 else jsToNumberThrowing(it) }
        return when (c) {
            JSInt8Array::class.java -> if (args.isEmpty()) JSInt8Array() else JSInt8Array.from(a0, a1, a2)
            JSUint8Array::class.java -> if (args.isEmpty()) JSUint8Array() else JSUint8Array.from(a0, a1, a2)
            JSUint8ClampedArray::class.java -> if (args.isEmpty()) JSUint8ClampedArray() else JSUint8ClampedArray.from(a0, a1, a2)
            JSInt16Array::class.java -> if (args.isEmpty()) JSInt16Array() else JSInt16Array.from(a0, a1, a2)
            JSUint16Array::class.java -> if (args.isEmpty()) JSUint16Array() else JSUint16Array.from(a0, a1, a2)
            JSInt32Array::class.java -> if (args.isEmpty()) JSInt32Array() else JSInt32Array.from(a0, a1, a2)
            JSUint32Array::class.java -> if (args.isEmpty()) JSUint32Array() else JSUint32Array.from(a0, a1, a2)
            JSFloat32Array::class.java -> if (args.isEmpty()) JSFloat32Array() else JSFloat32Array.from(a0, a1, a2)
            JSFloat64Array::class.java -> if (args.isEmpty()) JSFloat64Array() else JSFloat64Array.from(a0, a1, a2)
            JSBigInt64Array::class.java -> if (args.isEmpty()) JSBigInt64Array() else JSBigInt64Array.from(a0, a1, a2)
            JSBigUint64Array::class.java -> if (args.isEmpty()) JSBigUint64Array() else JSBigUint64Array.from(a0, a1, a2)
            else -> throw JSException(JSTypeError("${c.name}: no constructor takes these ${args.size} arguments"))
        }
    }
    val chosen = membersOf(c).resolveConstructor(args)
        ?: throw JSException(JSTypeError("${c.name}: no constructor takes these ${args.size} arguments"))
    return try {
        when (chosen) {
            is CachedCtor -> if (args.isEmpty()) {
                chosen.ctor.newInstance()
            } else {
                val converted = Array(args.size) { i -> toJavaValue(args[i], chosen.paramTypes[i]) }
                chosen.ctor.newInstance(*converted)
            }
            is DefaultCtor -> {
                val all = arrayOfNulls<Any?>(chosen.paramTypes.size)
                for (i in args.indices) all[i] = toJavaValue(args[i], chosen.paramTypes[i])
                val masks = IntArray(chosen.maskCount)
                for (i in args.size until chosen.paramCount) {
                    all[i] = defaultJvmValue(chosen.paramTypes[i])
                    masks[i / 32] = masks[i / 32] or (1 shl (i % 32))
                }
                for (m in 0 until chosen.maskCount) all[chosen.paramCount + m] = masks[m]
                all[chosen.paramTypes.size - 1] = null
                chosen.ctor.newInstance(*all)
            }
            else -> throw JSException(JSTypeError("${c.name}: no constructor takes these ${args.size} arguments"))
        }
    } catch (e: java.lang.reflect.InvocationTargetException) {
        throw e.targetException
    }
}

/** `class Name extends Parent {}` inside a function where `Parent` is a runtime value. */
fun jsSubclass(parent: Any?, name: String): JSMethod {
    val fn = JSMethod(name, 0) { _, args ->
        when {
            parent === jsObjectBuiltin -> null
            else -> jsNew(parent, *args)
        }
    }
    val subProto = JSObject()
    val parentProto = try { jsGet(parent, "prototype") } catch (_: Throwable) { null }
    if (parentProto != null && parentProto !== JSNull && (jsTypeof(parentProto) == "object" || jsIsFunction(parentProto))) {
        jsSetPrototypeOf(subProto, parentProto)
    }
    jsSet(fn, "prototype", subProto)
    return fn
}

/** How well a script value fits a Java parameter type: lower is closer, null is not at all. */
private fun javaScore(value: Any?, type: Class<*>): Int? {
    return when (value) {
        // NativeScript passes null to a primitive parameter as its zero, after any overload taking an object.
        null, JSNull, Unit -> if (type.isPrimitive) 60 else 1
        is Double -> JAVA_NUMBER_RANK[type] ?: when {
            type == java.lang.Double::class.java || type == java.lang.Number::class.java -> 9
            type == Any::class.java -> 30
            // A Java enum core's code types as a number (`getNativeRenderingMode(): number`): the kit holds it by its ordinal.
            type.isEnum && value >= 0 && value.toInt() < type.enumConstants!!.size -> 20
            else -> null
        }
        is String -> when {
            type == String::class.java -> 0
            type == CharSequence::class.java -> 1
            type == Char::class.javaPrimitiveType && value.length == 1 -> 3
            type == Any::class.java -> 30
            else -> null
        }
        is Boolean -> when (type) {
            Boolean::class.javaPrimitiveType -> 0
            java.lang.Boolean::class.java -> 1
            Any::class.java -> 30
            else -> null
        }
        is JSArray<*> -> if (type.isArray) 5 else if (type == Any::class.java) 40 else null
        else -> if (type.isPrimitive) null else if (type.isInstance(value)) (if (type == Any::class.java) 50 else 0) else null
    }
}

/** A script value as a Java parameter of `type` takes it. */
/** A script value passed to a Java parameter of an object type: null for JavaScript's null and undefined. */
fun jsJavaArgument(value: Any?): Any? = if (value === JSNull || value === Unit) null else value

fun toJavaValue(value: Any?, type: Class<*>): Any? = when {
    (value == null || value === JSNull || value === Unit) && type.isPrimitive -> JavaArray.get(JavaArray.newInstance(type, 1), 0)
    value == null || value === JSNull || value === Unit -> null
    // Integers through Long: past Int's range a number wraps (ToInt32), as NativeScript converts it.
    value is Double && type.isPrimitive -> when (type) {
        Int::class.javaPrimitiveType -> value.toLong().toInt()
        Long::class.javaPrimitiveType -> value.toLong()
        Float::class.javaPrimitiveType -> value.toFloat()
        Short::class.javaPrimitiveType -> value.toLong().toShort()
        Byte::class.javaPrimitiveType -> value.toLong().toByte()
        Char::class.javaPrimitiveType -> value.toLong().toInt().toChar()
        else -> value
    }
    value is Double && type.isEnum -> type.enumConstants!![value.toInt()]
    value is String && type == Char::class.javaPrimitiveType -> value[0]
    value is JSArray<*> && type.isArray -> {
        val element = type.componentType!!
        val array = JavaArray.newInstance(element, value.storage.size)
        value.storage.forEachIndexed { i, v -> JavaArray.set(array, i, toJavaValue(v, element)) }
        array
    }
    else -> value
}

/**
 * What a Java method gives script: undefined from a void one, and Java's null as script's null, as NativeScript marshals it.
 * The kit's own Kotlin members hold undefined as null, so their null stays undefined.
 */
fun fromJavaResult(method: Method, value: Any?): Any? = if (method.returnType == Void.TYPE) null else fromJavaValue(value) ?: javaNull(method.declaringClass)

private fun javaNull(declaring: Class<*>): Any? = if (declaring.name.startsWith("org.nativescript.kit.")) null else JSNull

/** A Java value as script reads it: numbers are Double, a char is a string, an array is a JSArray. */
fun fromJavaValue(value: Any?): Any? = when (value) {
    null -> null
    is Int -> value.toDouble()
    is Long -> value.toDouble()
    is Float -> value.toDouble()
    is Short -> value.toDouble()
    is Byte -> value.toDouble()
    is Char -> value.toString()
    is CharSequence -> if (value is String) value else value.toString()
    is Unit -> null
    else -> if (value.javaClass.isArray) JSArray((0 until JavaArray.getLength(value)).map { fromJavaValue(JavaArray.get(value, it)) }) else value
}

/** `object.key` on a Java object script holds untyped: its public field, a method by name, or an expando. A Java array has a length and its elements. */
fun jsJavaGet(target: Any, key: String): Any? {
    // Direct typed fast path for CommonLayoutParams (hot in View alignment/margin/size setters).
    if (target is org.nativescript.widgets.CommonLayoutParams) {
        when (key) {
            "gravity" -> return target.gravity.toDouble()
            "width" -> return target.width.toDouble()
            "height" -> return target.height.toDouble()
            "leftMargin" -> return target.leftMargin.toDouble()
            "topMargin" -> return target.topMargin.toDouble()
            "rightMargin" -> return target.rightMargin.toDouble()
            "bottomMargin" -> return target.bottomMargin.toDouble()
            "widthPercent" -> return target.widthPercent.toDouble()
            "heightPercent" -> return target.heightPercent.toDouble()
            "widthOriginal" -> return target.widthOriginal.toDouble()
            "heightOriginal" -> return target.heightOriginal.toDouble()
            "topMarginPercent" -> return target.topMarginPercent.toDouble()
            "leftMarginPercent" -> return target.leftMarginPercent.toDouble()
            "bottomMarginPercent" -> return target.bottomMarginPercent.toDouble()
            "rightMarginPercent" -> return target.rightMarginPercent.toDouble()
            "row" -> return target.row.toDouble()
            "column" -> return target.column.toDouble()
            "rowSpan" -> return target.rowSpan.toDouble()
            "columnSpan" -> return target.columnSpan.toDouble()
            "left" -> return target.left.toDouble()
            "top" -> return target.top.toDouble()
        }
    }
    if (target.javaClass.isArray) {
        val length = JavaArray.getLength(target)
        return if (key == "length") length.toDouble() else jsArrayIndex(key)?.let { if (it < length) fromJavaValue(JavaArray.get(target, it.toInt())) else null }
    }
    javaExpando(target)?.let { if (it.has(key)) return it[key] }
    val static = target is Class<*>
    val cls = if (static) target as Class<*> else target.javaClass
    javaField(target, key, static)?.let { return fromJavaValue(it.get(if (static) null else target)) ?: javaNull(it.declaringClass) }
    val methods = javaMethods(cls, key, static)
    if (methods.isNotEmpty()) return JavaMethodRef(if (static) null else target, cls, key, methods)
    // A static member script declared on a base class (`ListViewBase.knownFunctions` read through ListView): a Kotlin
    // companion's property, its backing field on the declaring class, as jsJavaHas finds it.
    if (static) {
        var c: Class<*>? = cls
        while (c != null) {
            c.declaredFields.firstOrNull { it.name == key && Modifier.isStatic(it.modifiers) }?.let { f ->
                f.isAccessible = true
                return fromJavaValue(f.get(null))
            }
            c = c.superclass
        }
    }
    // A class held as a value is also a `java.lang.Class` (`Class.forName(name).getField(f)`), after its own static members.
    if (static) javaMethods(Class::class.java, key, false).takeIf { it.isNotEmpty() }?.let { return JavaMethodRef(target, Class::class.java, key, it) }
    return null
}

/** `object.key = value` on a Java object script holds untyped: its public field, else an expando. */
fun jsJavaSet(target: Any, key: String, value: Any?) {
    // Direct typed fast path for CommonLayoutParams (hot in View alignment/margin/size setters).
    if (target is org.nativescript.widgets.CommonLayoutParams) {
        when (key) {
            "gravity" -> { target.gravity = jsToNumber(value).toLong().toInt(); return }
            "width" -> { target.width = jsToNumber(value).toLong().toInt(); return }
            "height" -> { target.height = jsToNumber(value).toLong().toInt(); return }
            "leftMargin" -> { target.leftMargin = jsToNumber(value).toLong().toInt(); return }
            "topMargin" -> { target.topMargin = jsToNumber(value).toLong().toInt(); return }
            "rightMargin" -> { target.rightMargin = jsToNumber(value).toLong().toInt(); return }
            "bottomMargin" -> { target.bottomMargin = jsToNumber(value).toLong().toInt(); return }
            "widthPercent" -> { target.widthPercent = jsToNumber(value).toFloat(); return }
            "heightPercent" -> { target.heightPercent = jsToNumber(value).toFloat(); return }
            "widthOriginal" -> { target.widthOriginal = jsToNumber(value).toLong().toInt(); return }
            "heightOriginal" -> { target.heightOriginal = jsToNumber(value).toLong().toInt(); return }
            "topMarginPercent" -> { target.topMarginPercent = jsToNumber(value).toFloat(); return }
            "leftMarginPercent" -> { target.leftMarginPercent = jsToNumber(value).toFloat(); return }
            "bottomMarginPercent" -> { target.bottomMarginPercent = jsToNumber(value).toFloat(); return }
            "rightMarginPercent" -> { target.rightMarginPercent = jsToNumber(value).toFloat(); return }
            "row" -> { target.row = jsToNumber(value).toLong().toInt(); return }
            "column" -> { target.column = jsToNumber(value).toLong().toInt(); return }
            "rowSpan" -> { target.rowSpan = jsToNumber(value).toLong().toInt(); return }
            "columnSpan" -> { target.columnSpan = jsToNumber(value).toLong().toInt(); return }
            "left" -> { target.left = jsToNumber(value).toLong().toInt(); return }
            "top" -> { target.top = jsToNumber(value).toLong().toInt(); return }
        }
    }
    if (target.javaClass.isArray) {
        val index = jsArrayIndex(key) ?: return
        if (index >= JavaArray.getLength(target)) throw JSException(JSRangeError("Index $index out of a Java array of ${JavaArray.getLength(target)}"))
        JavaArray.set(target, index.toInt(), toJavaValue(value, target.javaClass.componentType!!))
        return
    }
    val static = target is Class<*>
    val field = javaField(target, key, static)
    if (field != null && !Modifier.isFinal(field.modifiers)) {
        field.set(if (static) null else target, toJavaValue(value, field.type))
        return
    }
    javaExpandoForWrite(target)[key] = value
}

/** A native-property decorator's getter: the native object's getter method if it has one, else the fallback. */
fun jsNativePropertyGet(native: Any?, getter: String, fallback: Any?): Any? {
    if (native == null || native === JSNull) return fallback
    val methods = javaMethods(native.javaClass, getter, false).filter { it.parameterCount == 0 }
    if (methods.isEmpty()) return fallback
    return JavaMethodRef(native, native.javaClass, getter, methods).call(emptyList())
}

/** A native-property decorator's setter: the native setter called with the value. */
fun jsNativePropertySet(native: Any?, setter: String, value: Any?) {
    if (native == null || native === JSNull) return
    val methods = javaMethods(native.javaClass, setter, false).filter { it.parameterCount == 1 }
    if (methods.isEmpty()) return
    JavaMethodRef(native, native.javaClass, setter, methods).call(listOf(value))
}
