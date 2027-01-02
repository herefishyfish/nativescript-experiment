// Generated from @nativescript/core by tools/kit: edit core, not this file.
package org.nativescript.kit

import androidx.annotation.UiThread

object Specificity {
    const val Inline: Double = 1000.0
    const val Id: Double = 100.0
    const val Attribute: Double = 10.0
    const val Class: Double = 10.0
    const val PseudoClass: Double = 10.0
    const val Type: Double = 1.0
    const val Universal: Double = 0.0
    const val Invalid: Double = 0.0
    const val Zero: Double = 0.0
    const val SelectorListHighest: Double = -1.0
    val jsEnumObject: JSObject by kotlin.lazy {
        jsObjectOf(
            "Inline" to 1000.0,
            "1000" to "Inline",
            "Id" to 100.0,
            "100" to "Id",
            "Attribute" to 10.0,
            "10" to "Attribute",
            "Class" to 10.0,
            "10" to "Class",
            "PseudoClass" to 10.0,
            "10" to "PseudoClass",
            "Type" to 1.0,
            "1" to "Type",
            "Universal" to 0.0,
            "0" to "Universal",
            "Invalid" to 0.0,
            "0" to "Invalid",
            "Zero" to 0.0,
            "0" to "Zero",
            "SelectorListHighest" to -1.0,
            "-1" to "SelectorListHighest",
        )
    }
}

object Rarity {
    const val Invalid: Double = 4.0
    const val Id: Double = 3.0
    const val Class: Double = 2.0
    const val Type: Double = 1.0
    const val PseudoClass: Double = 0.0
    const val Attribute: Double = 0.0
    const val Universal: Double = 0.0
    const val Inline: Double = 0.0
    val jsEnumObject: JSObject by kotlin.lazy {
        jsObjectOf(
            "Invalid" to 4.0,
            "4" to "Invalid",
            "Id" to 3.0,
            "3" to "Id",
            "Class" to 2.0,
            "2" to "Class",
            "Type" to 1.0,
            "1" to "Type",
            "PseudoClass" to 0.0,
            "0" to "PseudoClass",
            "Attribute" to 0.0,
            "0" to "Attribute",
            "Universal" to 0.0,
            "0" to "Universal",
            "Inline" to 0.0,
            "0" to "Inline",
        )
    }
}

object PseudoClassSelectorList {
    const val Regular: Double = 0.0
    const val Forgiving: Double = 1.0
    const val Relative: Double = 2.0
    val jsEnumObject: JSObject by kotlin.lazy {
        jsObjectOf(
            "Regular" to 0.0,
            "0" to "Regular",
            "Forgiving" to 1.0,
            "1" to "Forgiving",
            "Relative" to 2.0,
            "2" to "Relative",
        )
    }
}

object Combinator {
    const val descendant: String = " "
    const val child: String = ">"
    const val adjacent: String = "+"
    const val sibling: String = "~"
    const val parent: String = "<"
    const val _column_combinator_: String = "||"
    val jsEnumObject: JSObject by kotlin.lazy {
        jsObjectOf(
            "descendant" to " ",
            "child" to ">",
            "adjacent" to "+",
            "sibling" to "~",
            "parent" to "<",
            "'column-combinator'" to "||",
        )
    }
}

object AttributeSelectorOperator {
    const val exists: String = ""
    const val equals: String = "="
    const val start: String = "^="
    const val end: String = "\$="
    const val any: String = "*="
    const val element: String = "~="
    const val hyphen: String = "|="
    val jsEnumObject: JSObject by kotlin.lazy {
        jsObjectOf(
            "exists" to "",
            "equals" to "=",
            "start" to "^=",
            "end" to "\$=",
            "any" to "*=",
            "element" to "~=",
            "hyphen" to "|=",
        )
    }
}

object SelectorTier {
    const val Application: Double = 0.0
    const val Local: Double = 1.0
    val jsEnumObject: JSObject by kotlin.lazy {
        jsObjectOf("Application" to 0.0, "0" to "Application", "Local" to 1.0, "1" to "Local")
    }
}

object Match {
    @JvmField val Dynamic: Boolean = true
    @JvmField val Static: Boolean = false
}

@UiThread
abstract class SelectorBase : JSExpando, JSKeysMade {
    var jsMadeBits0: Long = 0L

    fun jsMadeNote0(bit: Long, key: String) {
        if ((jsMadeBits0 and bit) == 0L) {
            jsMadeBits0 = jsMadeBits0 or bit
            jsMadeNote(this, key)
        }
    }

    override var jsMade: MutableList<String>? = null
    /** Dynamic selectors depend on attributes and pseudo classes. */
    private var __own_dynamic: Boolean? = null
    private var __own_dynamic_set = false
    open var dynamic: Boolean?
        get() {
            if (__own_dynamic_set) return __own_dynamic
            val v = jsConvertedBooleanOrNull(JSPrototypes.value(this.javaClass, "dynamic", this))
            __own_dynamic = v
            __own_dynamic_set = true
            return v
        }
        set(value) {
            __own_dynamic = value
            __own_dynamic_set = true
            jsMadeNote0(1L shl 0, "dynamic")
        }

    /**
     * Selector contains an adjacent sibling ('+') combinator, so its match depends on the direct
     * previous sibling.
     */
    private var __own_hasAdjacentCombinator: Boolean? = null
    private var __own_hasAdjacentCombinator_set = false
    open var hasAdjacentCombinator: Boolean?
        get() =
            if (__own_hasAdjacentCombinator_set) __own_hasAdjacentCombinator
            else
                jsConvertedBooleanOrNull(
                    JSPrototypes.value(this.javaClass, "hasAdjacentCombinator", this)
                )
        set(value) {
            __own_hasAdjacentCombinator = value
            __own_hasAdjacentCombinator_set = true
            jsMadeNote0(1L shl 1, "hasAdjacentCombinator")
        }

    /**
     * Selector contains a general sibling ('~') combinator, so its match depends on all previous
     * siblings.
     */
    private var __own_hasSiblingCombinator: Boolean? = null
    private var __own_hasSiblingCombinator_set = false
    open var hasSiblingCombinator: Boolean?
        get() =
            if (__own_hasSiblingCombinator_set) __own_hasSiblingCombinator
            else
                jsConvertedBooleanOrNull(
                    JSPrototypes.value(this.javaClass, "hasSiblingCombinator", this)
                )
        set(value) {
            __own_hasSiblingCombinator = value
            __own_hasSiblingCombinator_set = true
            jsMadeNote0(1L shl 2, "hasSiblingCombinator")
        }

    abstract fun match(node: Any?): Boolean

    abstract fun mayMatch(node: Any?): Boolean

    abstract fun trackChanges(node: Any?, map: Any?)

    override var jsExpando: JSObject? = null
    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(4).also { __k ->
                if ((jsMadeBits0 and (1L shl 0)) != 0L) __k.add("dynamic")
                if ((jsMadeBits0 and (1L shl 1)) != 0L) __k.add("hasAdjacentCombinator")
                if ((jsMadeBits0 and (1L shl 2)) != 0L) __k.add("hasSiblingCombinator")
            }

    override val jsKeys: List<String>
        get() = jsMadeKeys(jsMade, jsDeclaredKeys + (jsExpando?.jsKeys ?: listOf()))

    override val jsClassName: String?
        get() = "SelectorBase"

    override fun jsGet(key: String): Any? =
        when (key) {
            "dynamic" -> this.dynamic
            "hasAdjacentCombinator" -> this.hasAdjacentCombinator
            "hasSiblingCombinator" -> this.hasSiblingCombinator
            else -> jsExpandoGet(this, key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "dynamic" -> this.dynamic = jsConvertedBooleanOrNull(value, "dynamic")
            "hasAdjacentCombinator" ->
                this.hasAdjacentCombinator =
                    jsConvertedBooleanOrNull(value, "hasAdjacentCombinator")
            "hasSiblingCombinator" ->
                this.hasSiblingCombinator = jsConvertedBooleanOrNull(value, "hasSiblingCombinator")
            else -> jsExpandoSet(this, key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "dynamic",
            "hasAdjacentCombinator",
            "hasSiblingCombinator" -> true
            else -> false
        }
}

@UiThread
abstract class SelectorCore : SelectorBase {
    @get:JvmName("__get_pos")
    @set:JvmName("__set_pos")
    var pos: Double? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 3, "pos")
        }

    private var __own_tier: Double? = null
    private var __own_tier_set = false
    open var tier: Double?
        get() {
            if (__own_tier_set) return __own_tier
            val v = jsConvertedNumberOrNull(JSPrototypes.value(this.javaClass, "tier", this))
            __own_tier = v
            __own_tier_set = true
            return v
        }
        set(value) {
            __own_tier = value
            __own_tier_set = true
            jsMadeNote0(1L shl 4, "tier")
        }

    private var __own_specificity: Double? = null
    private var __own_specificity_set = false
    open var specificity: Double?
        get() {
            if (__own_specificity_set) return __own_specificity
            val v = jsConvertedNumberOrNull(JSPrototypes.value(this.javaClass, "specificity", this))
            __own_specificity = v
            __own_specificity_set = true
            return v
        }
        set(value) {
            __own_specificity = value
            __own_specificity_set = true
            jsMadeNote0(1L shl 5, "specificity")
        }

    private var __own_rarity: Double? = null
    private var __own_rarity_set = false
    open var rarity: Double?
        get() {
            if (__own_rarity_set) return __own_rarity
            val v = jsConvertedNumberOrNull(JSPrototypes.value(this.javaClass, "rarity", this))
            __own_rarity = v
            __own_rarity_set = true
            return v
        }
        set(value) {
            __own_rarity = value
            __own_rarity_set = true
            jsMadeNote0(1L shl 6, "rarity")
        }

    private var __own_combinator: String? = null
    private var __own_combinator_set = false
    open var combinator: String?
        get() =
            if (__own_combinator_set) __own_combinator
            else jsConvertedStringOrNull(JSPrototypes.value(this.javaClass, "combinator", this))
        set(value) {
            __own_combinator = value
            __own_combinator_set = true
            jsMadeNote0(1L shl 7, "combinator")
        }

    @get:JvmName("__get_ruleset")
    @set:JvmName("__set_ruleset")
    var ruleset: RuleSet? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 8, "ruleset")
        }

    constructor() : super()

    abstract fun accumulateChanges(node: Any?, map: Any?): Boolean

    fun lookupSort__SelectorCore(sorter: Any?, base: SelectorCore? = null) {
        jsCallMethod(
            sorter,
            "sortAsUniversal",
            kotlin.run {
                val __v_1: Any? = base
                if (jsTruthy(__v_1)) __v_1 else this
            },
        )
    }

    open fun lookupSort(sorter: Any?, base: SelectorCore? = null) {
        jsCallMethod(
            sorter,
            "sortAsUniversal",
            kotlin.run {
                val __v_1: Any? = base
                if (jsTruthy(__v_1)) __v_1 else this
            },
        )
    }

    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(10).also { __k ->
                __k.addAll(super.jsDeclaredKeys)
                if ((jsMadeBits0 and (1L shl 3)) != 0L) __k.add("pos")
                if ((jsMadeBits0 and (1L shl 4)) != 0L) __k.add("tier")
                if ((jsMadeBits0 and (1L shl 5)) != 0L) __k.add("specificity")
                if ((jsMadeBits0 and (1L shl 6)) != 0L) __k.add("rarity")
                if ((jsMadeBits0 and (1L shl 7)) != 0L) __k.add("combinator")
                if ((jsMadeBits0 and (1L shl 8)) != 0L) __k.add("ruleset")
            }

    override val jsClassName: String?
        get() = "SelectorCore"

    override fun jsGet(key: String): Any? =
        when (key) {
            "pos" -> if ((jsMadeBits0 and (1L shl 3)) != 0L) this.pos else null
            "tier" -> this.tier
            "specificity" -> this.specificity
            "rarity" -> this.rarity
            "combinator" -> this.combinator
            "ruleset" -> if ((jsMadeBits0 and (1L shl 8)) != 0L) this.ruleset else null
            "lookupSort" ->
                jsFunction { __a ->
                    this.lookupSort(
                        __a.getOrNull(0),
                        jsCast(__a.getOrNull(1), SelectorCore::class.java),
                    )
                    null
                }
            else -> super.jsGet(key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "pos" -> this.pos = jsConvertedNumberOrNull(value, "pos")
            "tier" -> this.tier = jsConvertedNumberOrNull(value, "tier")
            "specificity" -> this.specificity = jsConvertedNumberOrNull(value, "specificity")
            "rarity" -> this.rarity = jsConvertedNumberOrNull(value, "rarity")
            "combinator" -> this.combinator = jsConvertedStringOrNull(value, "combinator")
            "ruleset" -> this.ruleset = jsCast(value, RuleSet::class.java)
            else -> super.jsSet(key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "lookupSort",
            "tier",
            "specificity",
            "rarity",
            "combinator" -> true
            else -> super<SelectorBase>.jsHasMember(key)
        }
}

@UiThread
abstract class SimpleSelector : SelectorCore {
    constructor() : super()

    override fun accumulateChanges(node: Any?, map: Any?): Boolean {
        if (!jsTruthy(this.dynamic)) {
            return this.match(node)
        } else if (this.mayMatch(node)) {
            this.trackChanges(node, map)
            return true
        }
        return false
    }

    fun mayMatch__SimpleSelector(node: Any?): Boolean {
        return this.match(node)
    }

    override fun mayMatch(node: Any?): Boolean {
        return this.match(node)
    }

    fun trackChanges__SimpleSelector(node: Any?, map: Any?) {}

    override fun trackChanges(node: Any?, map: Any?) {}

    override val jsClassName: String?
        get() = "SimpleSelector"

    override fun jsGet(key: String): Any? =
        when (key) {
            "accumulateChanges" ->
                jsFunction { __a -> this.accumulateChanges(__a.getOrNull(0), __a.getOrNull(1)) }
            "mayMatch" -> jsFunction { __a -> this.mayMatch(__a.getOrNull(0)) }
            "trackChanges" ->
                jsFunction { __a ->
                    this.trackChanges(__a.getOrNull(0), __a.getOrNull(1))
                    null
                }
            else -> super.jsGet(key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            else -> super.jsSet(key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "accumulateChanges",
            "mayMatch",
            "trackChanges" -> true
            else -> super<SelectorCore>.jsHasMember(key)
        }
}

@UiThread
open class InvalidSelector : SimpleSelector, JSStringConvertible {
    init {
        if (jsMade != null) jsMadeLevel(this, listOf("e"))
    }

    open var e: JSError? = null

    constructor(e: JSError?) : super() {
        this.e = e
    }

    override fun toString(): String {
        return "<${jsToString(this.e)}>"
    }

    override fun match(node: Any?): Boolean {
        return false
    }

    override fun lookupSort(sorter: Any?, base: SelectorCore?) {}

    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(5).also { __k ->
                __k.addAll(super.jsDeclaredKeys)
                if (e != null) __k.add("e")
            }

    override val jsClassName: String?
        get() = "InvalidSelector"

    override fun jsGet(key: String): Any? =
        when (key) {
            "e" -> this.e
            "match" -> jsFunction { __a -> this.match(__a.getOrNull(0)) }
            "lookupSort" ->
                jsFunction { __a ->
                    this.lookupSort(
                        __a.getOrNull(0),
                        jsCast(__a.getOrNull(1), SelectorCore::class.java),
                    )
                    null
                }
            else -> super.jsGet(key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "e" -> this.e = jsCast(value, JSError::class.java)
            else -> super.jsSet(key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "match",
            "lookupSort" -> true
            else -> super<SimpleSelector>.jsHasMember(key)
        }
}

@UiThread
open class UniversalSelector : SimpleSelector, JSStringConvertible {
    constructor() : super()

    override fun toString(): String {
        return "*${Core_ui_styling_css_selector.wrap(this.combinator)}"
    }

    override fun match(node: Any?): Boolean {
        return true
    }

    override val jsClassName: String?
        get() = "UniversalSelector"

    override fun jsGet(key: String): Any? =
        when (key) {
            "match" -> jsFunction { __a -> this.match(__a.getOrNull(0)) }
            else -> super.jsGet(key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            else -> super.jsSet(key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "match" -> true
            else -> super<SimpleSelector>.jsHasMember(key)
        }
}

@UiThread
open class IdSelector : SimpleSelector, JSStringConvertible {
    init {
        if (jsMade != null) jsMadeLevel(this, listOf("id"))
    }

    open var id: String? = null

    constructor(id: String?) : super() {
        this.id = id
    }

    override fun toString(): String {
        return "#${jsToString((this.id ?: "undefined"))}${Core_ui_styling_css_selector.wrap(this.combinator)}"
    }

    override fun match(node: Any?): Boolean {
        if (node is ViewBase) return node.id == this.id
        return jsConvertedStringOrNull(jsGet(node, "id")) == this.id
    }

    override fun lookupSort(sorter: Any?, base: SelectorCore?) {
        jsCallMethod(sorter, "sortById", this.id, jsOr(base) { this })
    }

    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(5).also { __k ->
                __k.addAll(super.jsDeclaredKeys)
                if (id != null) __k.add("id")
            }

    override val jsClassName: String?
        get() = "IdSelector"

    override fun jsGet(key: String): Any? =
        when (key) {
            "id" -> this.id
            "match" -> jsFunction { __a -> this.match(__a.getOrNull(0)) }
            "lookupSort" ->
                jsFunction { __a ->
                    this.lookupSort(
                        __a.getOrNull(0),
                        jsCast(__a.getOrNull(1), SelectorCore::class.java),
                    )
                    null
                }
            else -> super.jsGet(key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "id" -> this.id = jsConvertedStringOrNull(value, "id")
            else -> super.jsSet(key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "match",
            "lookupSort" -> true
            else -> super<SimpleSelector>.jsHasMember(key)
        }
}

@UiThread
open class TypeSelector : SimpleSelector, JSStringConvertible {
    init {
        if (jsMade != null) jsMadeLevel(this, listOf("cssType"))
    }

    open var cssType: String? = null

    constructor(cssType: String?) : super() {
        this.cssType = cssType
    }

    override fun toString(): String {
        return "${jsToString((this.cssType ?: "undefined"))}${Core_ui_styling_css_selector.wrap(this.combinator)}"
    }

    override fun match(node: Any?): Boolean {
        if (node is ViewBase) return node.cssType == this.cssType
        return jsConvertedStringOrNull(jsGet(node, "cssType")) == this.cssType
    }

    override fun lookupSort(sorter: Any?, base: SelectorCore?) {
        jsCallMethod(sorter, "sortByType", this.cssType, jsOr(base) { this })
    }

    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(5).also { __k ->
                __k.addAll(super.jsDeclaredKeys)
                if (cssType != null) __k.add("cssType")
            }

    override val jsClassName: String?
        get() = "TypeSelector"

    override fun jsGet(key: String): Any? =
        when (key) {
            "cssType" -> this.cssType
            "match" -> jsFunction { __a -> this.match(__a.getOrNull(0)) }
            "lookupSort" ->
                jsFunction { __a ->
                    this.lookupSort(
                        __a.getOrNull(0),
                        jsCast(__a.getOrNull(1), SelectorCore::class.java),
                    )
                    null
                }
            else -> super.jsGet(key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "cssType" -> this.cssType = jsConvertedStringOrNull(value, "cssType")
            else -> super.jsSet(key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "match",
            "lookupSort" -> true
            else -> super<SimpleSelector>.jsHasMember(key)
        }
}

@UiThread
open class ClassSelector : SimpleSelector, JSStringConvertible {
    init {
        if (jsMade != null) jsMadeLevel(this, listOf("cssClass"))
    }

    open var cssClass: String? = null

    constructor(cssClass: String?) : super() {
        this.cssClass = cssClass
    }

    override fun toString(): String {
        return ".${jsToString((this.cssClass ?: "undefined"))}${Core_ui_styling_css_selector.wrap(this.combinator)}"
    }

    override fun match(node: Any?): Boolean {
        if (node is ViewBase) {
            val cc = node.cssClasses ?: return false
            return cc.size > 0.0 && cc.has(this.cssClass ?: "undefined")
        }
        val cc = jsAsOrNull<JSSet<String>>(jsGet(node, "cssClasses")) ?: return false
        return cc.has(this.cssClass ?: "undefined")
    }

    override fun lookupSort(sorter: Any?, base: SelectorCore?) {
        jsCallMethod(sorter, "sortByClass", this.cssClass, jsOr(base) { this })
    }

    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(5).also { __k ->
                __k.addAll(super.jsDeclaredKeys)
                if (cssClass != null) __k.add("cssClass")
            }

    override val jsClassName: String?
        get() = "ClassSelector"

    override fun jsGet(key: String): Any? =
        when (key) {
            "cssClass" -> this.cssClass
            "match" -> jsFunction { __a -> this.match(__a.getOrNull(0)) }
            "lookupSort" ->
                jsFunction { __a ->
                    this.lookupSort(
                        __a.getOrNull(0),
                        jsCast(__a.getOrNull(1), SelectorCore::class.java),
                    )
                    null
                }
            else -> super.jsGet(key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "cssClass" -> this.cssClass = jsConvertedStringOrNull(value, "cssClass")
            else -> super.jsSet(key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "match",
            "lookupSort" -> true
            else -> super<SimpleSelector>.jsHasMember(key)
        }
}

@UiThread
open class AttributeSelector : SimpleSelector, JSStringConvertible {
    init {
        if (jsMade != null) jsMadeLevel(this, listOf("attribute", "test", "value", "ignoreCase"))
    }

    open var attribute: String? = null
    open var test: String? = null
    open var value: String? = null
    open var ignoreCase: Boolean = false

    constructor(attribute: String?, test: String?, value: String?, ignoreCase: Boolean) : super() {
        this.attribute = attribute
        this.test = test
        this.value = value
        this.ignoreCase = ignoreCase
        if ((ignoreCase && !value.isNullOrEmpty())) {
            this.value =
                jsLowerCase(
                    (((value ?: "undefined") ?: jsCannotRead("toLowerCase"))
                        ?: jsCannotRead("toLowerCase"))
                )
        }
    }

    override fun toString(): String {
        return "[${jsToString((this.attribute ?: "undefined"))}${Core_ui_styling_css_selector.wrap((jsConvertedString(AttributeSelectorOperator.jsEnumObject.jsGet(jsToString((this.test ?: "undefined")))) ?: (this.test ?: "undefined")))}${kotlin.run { val __v_1 = this.value
 if (jsTruthy(__v_1)) __v_1 else "" }}]${Core_ui_styling_css_selector.wrap(this.combinator)}"
    }

    override fun match(node: Any?): Boolean {
        var attr: Any? = jsGet(node, jsToString((this.attribute ?: "undefined")))
        if (this.test == "exists") {
            return !Core_utils_types.isNullOrUndefined(attr)
        }
        if (this.value.isNullOrEmpty()) {
            return false
        }
        attr = jsAddThrowing(attr, "")
        if (this.ignoreCase) {
            attr = jsCallMethod(attr, "toLowerCase")
        }
        if (this.test == "equals") {
            return jsStrictEquals(attr, this.value)
        }
        if (this.test == "start") {
            return jsConvertedBooleanOrFalse(
                jsCallMethod(attr, "startsWith", this.value)
            )
        }
        if (this.test == "end") {
            return jsConvertedBooleanOrFalse(
                jsCallMethod(attr, "endsWith", this.value)
            )
        }
        if (this.test == "any") {
            return !jsStrictEquals(jsCallMethod(attr, "indexOf", this.value), -1.0)
        }
        if (this.test == "element") {
            val words: Any? = jsCallMethod(attr, "split", " ")
            return jsConvertedBooleanOrFalse(
                kotlin.run {
                    val __v_1 = words
                    if (jsTruthy(__v_1))
                        !jsStrictEquals(jsCallMethod(words, "indexOf", this.value), -1.0)
                    else jsConvertedBooleanOrFalse(__v_1)
                }
            )
        }
        if (this.test == "hyphen") {
            return jsConvertedBooleanOrFalse(
                jsOr(jsStrictEquals(attr, this.value)) {
                    jsCallMethod(attr, "startsWith", jsToString((this.value ?: "undefined")) + "-")
                }
            )
        }
        return false
    }

    override fun mayMatch(node: Any?): Boolean {
        return true
    }

    override fun trackChanges(node: Any?, map: Any?) {
        if (
            Core_ui_styling_css_selector.attributeNotifiesChanges(node, this.attribute)
        ) {
            jsCallMethod(map, "addAttribute", node, this.attribute)
        }
    }

    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(8).also { __k ->
                __k.addAll(super.jsDeclaredKeys)
                if (attribute != null) __k.add("attribute")
                if (test != null) __k.add("test")
                if (value != null) __k.add("value")
                __k.add("ignoreCase")
            }

    override val jsClassName: String?
        get() = "AttributeSelector"

    override fun jsGet(key: String): Any? =
        when (key) {
            "attribute" -> this.attribute
            "test" -> this.test
            "value" -> this.value
            "ignoreCase" -> this.ignoreCase
            "match" -> jsFunction { __a -> this.match(__a.getOrNull(0)) }
            "mayMatch" -> jsFunction { __a -> this.mayMatch(__a.getOrNull(0)) }
            "trackChanges" ->
                jsFunction { __a ->
                    this.trackChanges(__a.getOrNull(0), __a.getOrNull(1))
                    null
                }
            else -> super.jsGet(key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "attribute" -> this.attribute = jsConvertedStringOrNull(value, "attribute")
            "test" -> this.test = jsConvertedStringOrNull(value, "test")
            "value" -> this.value = jsConvertedStringOrNull(value, "value")
            "ignoreCase" -> this.ignoreCase = jsConvertedBoolean(value, "ignoreCase")
            else -> super.jsSet(key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "match",
            "mayMatch",
            "trackChanges" -> true
            else -> super<SimpleSelector>.jsHasMember(key)
        }
}

@UiThread
open class PseudoClassSelector : SimpleSelector, JSStringConvertible {
    init {
        if (jsMade != null) jsMadeLevel(this, listOf("cssPseudoClass"))
    }

    open var cssPseudoClass: String? = null

    constructor(cssPseudoClass: String?) : super() {
        this.cssPseudoClass = cssPseudoClass
    }

    override fun toString(): String {
        return ":${jsToString((this.cssPseudoClass ?: "undefined"))}${Core_ui_styling_css_selector.wrap(this.combinator)}"
    }

    fun match__PseudoClassSelector(node: Any?): Boolean {
        return jsConvertedBooleanOrFalse(
            (jsTruthy(jsAs<JSSet<String>?>(jsJavaArgument(jsGet(node, "cssPseudoClasses")))) &&
                ((jsAsOrNull<JSSet<String>>(jsGet(node, "cssPseudoClasses")) ?: JSSet<String>())
                        ?: jsCannotRead("has"))
                    .has(((this.cssPseudoClass ?: "undefined") ?: "undefined")))
        )
    }

    override fun match(node: Any?): Boolean {
        return jsConvertedBooleanOrFalse(
            (jsTruthy(jsAs<JSSet<String>?>(jsJavaArgument(jsGet(node, "cssPseudoClasses")))) &&
                ((jsAsOrNull<JSSet<String>>(jsGet(node, "cssPseudoClasses")) ?: JSSet<String>())
                        ?: jsCannotRead("has"))
                    .has(((this.cssPseudoClass ?: "undefined") ?: "undefined")))
        )
    }

    fun mayMatch__PseudoClassSelector(node: Any?): Boolean {
        return true
    }

    override fun mayMatch(node: Any?): Boolean {
        return true
    }

    fun trackChanges__PseudoClassSelector(node: Any?, map: Any?) {
        jsCallMethod(map, "addPseudoClass", node, this.cssPseudoClass)
    }

    override fun trackChanges(node: Any?, map: Any?) {
        jsCallMethod(map, "addPseudoClass", node, this.cssPseudoClass)
    }

    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(5).also { __k ->
                __k.addAll(super.jsDeclaredKeys)
                if (cssPseudoClass != null) __k.add("cssPseudoClass")
            }

    override val jsClassName: String?
        get() = "PseudoClassSelector"

    override fun jsGet(key: String): Any? =
        when (key) {
            "cssPseudoClass" -> this.cssPseudoClass
            "match" -> jsFunction { __a -> this.match(__a.getOrNull(0)) }
            "mayMatch" -> jsFunction { __a -> this.mayMatch(__a.getOrNull(0)) }
            "trackChanges" ->
                jsFunction { __a ->
                    this.trackChanges(__a.getOrNull(0), __a.getOrNull(1))
                    null
                }
            else -> super.jsGet(key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "cssPseudoClass" ->
                this.cssPseudoClass = jsConvertedStringOrNull(value, "cssPseudoClass")
            else -> super.jsSet(key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "match",
            "mayMatch",
            "trackChanges" -> true
            else -> super<SimpleSelector>.jsHasMember(key)
        }
}

@UiThread
abstract class FunctionalPseudoClassSelector : PseudoClassSelector {
    @get:JvmName("__get_selectors")
    @set:JvmName("__set_selectors")
    var selectors: JSArray<Any?>? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 9, "selectors")
        }

    @get:JvmName("__get_selectorListType")
    @set:JvmName("__set_selectorListType")
    var selectorListType: Double? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 10, "selectorListType")
        }

    constructor(cssPseudoClass: String?, dataType: Any?) : super(cssPseudoClass) {
        val selectors: JSArray<Any?> = JSArray<Any?>()
        val needsHighestSpecificity: Boolean =
            this.specificity == Specificity.SelectorListHighest
        var specificity: Double = 0.0
        if (JSArray.isArray(dataType)) {
            for (asts in
                (jsArrayFrom(dataType) { jsArrayFrom(it) { it } } ?: jsObjectRequired())) {
                val selector: Any? =
                    Core_ui_styling_css_selector.createSelectorFromAst(asts)
                if ((selector is InvalidSelector)) {
                    if (this.selectorListType != PseudoClassSelectorList.Forgiving) {
                        selectors.splice(0.0)
                        specificity = 0.0
                        break
                    }
                    continue
                }
                if (
                    needsHighestSpecificity &&
                        jsConvertedNumberOrZero(jsGet(selector, "specificity")) > specificity
                ) {
                    specificity =
                        (jsConvertedNumberOrNull(jsGet(selector, "specificity")) ?: Double.NaN)
                }
                selectors.push(selector)
            }
        }
        this.selectors = selectors
        this.specificity = specificity
        this.dynamic =
            (this.selectors ?: jsCannotRead("some")).some({ sel: Any? ->
                (jsConvertedBooleanOrNull(jsGet(sel, "dynamic")) ?: false)
            })
        this.hasAdjacentCombinator =
            (this.selectors ?: jsCannotRead("some")).some({ sel: Any? ->
                (jsConvertedBooleanOrNull(jsGet(sel, "hasAdjacentCombinator"))
                    ?: false)
            })
        this.hasSiblingCombinator =
            (this.selectors ?: jsCannotRead("some")).some({ sel: Any? ->
                (jsConvertedBooleanOrNull(jsGet(sel, "hasSiblingCombinator")) ?: false)
            })
    }

    override fun toString(): String {
        return ":${jsToString((this.cssPseudoClass ?: "undefined"))}(${(this.selectors ?: jsCannotRead("join")).join(", ")})${Core_ui_styling_css_selector.wrap(this.combinator)}"
    }

    fun match__FunctionalPseudoClassSelector(node: Any?): Boolean {
        return false
    }

    override fun match(node: Any?): Boolean {
        return false
    }

    override fun mayMatch(node: Any?): Boolean {
        return true
    }

    override fun trackChanges(node: Any?, map: Any?) {
        (this.selectors ?: jsCannotRead("forEach")).forEach({ sel: Any? ->
            jsCallMethod(sel, "trackChanges", node, map)
        })
    }

    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(6).also { __k ->
                __k.addAll(super.jsDeclaredKeys)
                if ((jsMadeBits0 and (1L shl 9)) != 0L) __k.add("selectors")
                if ((jsMadeBits0 and (1L shl 10)) != 0L) __k.add("selectorListType")
            }

    override val jsClassName: String?
        get() = "FunctionalPseudoClassSelector"

    override fun jsGet(key: String): Any? =
        when (key) {
            "selectors" -> if ((jsMadeBits0 and (1L shl 9)) != 0L) this.selectors else null
            "selectorListType" ->
                if ((jsMadeBits0 and (1L shl 10)) != 0L) this.selectorListType else null
            "match" -> jsFunction { __a -> this.match(__a.getOrNull(0)) }
            "mayMatch" -> jsFunction { __a -> this.mayMatch(__a.getOrNull(0)) }
            "trackChanges" ->
                jsFunction { __a ->
                    this.trackChanges(__a.getOrNull(0), __a.getOrNull(1))
                    null
                }
            else -> super.jsGet(key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "selectors" ->
                this.selectors = (if (jsIsNullish(value)) null else jsArrayFrom(value) { it })
            "selectorListType" ->
                this.selectorListType = jsConvertedNumberOrNull(value, "selectorListType")
            else -> super.jsSet(key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "match",
            "mayMatch",
            "trackChanges" -> true
            else -> super<PseudoClassSelector>.jsHasMember(key)
        }
}

@UiThread
open class NotFunctionalPseudoClassSelector : FunctionalPseudoClassSelector {
    constructor(cssPseudoClass: String?, dataType: Any?) : super(cssPseudoClass, dataType)

    override fun match(node: Any?): Boolean {
        return !((this.selectors ?: jsCannotRead("some")).some({ sel: Any? ->
            jsConvertedBooleanOrFalse(jsCallMethod(sel, "match", node))
        }))
    }

    override val jsClassName: String?
        get() = "NotFunctionalPseudoClassSelector"

    override fun jsGet(key: String): Any? =
        when (key) {
            "match" -> jsFunction { __a -> this.match(__a.getOrNull(0)) }
            else -> super.jsGet(key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            else -> super.jsSet(key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "match" -> true
            else -> super<FunctionalPseudoClassSelector>.jsHasMember(key)
        }
}

@UiThread
open class IsFunctionalPseudoClassSelector : FunctionalPseudoClassSelector {
    constructor(cssPseudoClass: String?, dataType: Any?) : super(cssPseudoClass, dataType)

    override fun match(node: Any?): Boolean {
        return (this.selectors ?: jsCannotRead("some")).some({ sel: Any? ->
            jsConvertedBooleanOrFalse(jsCallMethod(sel, "match", node))
        })
    }

    override fun lookupSort(sorter: Any?, base: SelectorCore?) {
        if ((this.selectors ?: jsCannotRead("length")).length == 1.0) {
            jsCallMethod(
                (this.selectors ?: jsCannotRead("0")).element(0.0),
                "lookupSort",
                sorter,
                jsOr(base) { this },
            )
        } else {
            super.lookupSort(
                sorter,
                jsCast(jsOr(base) { this }, SelectorCore::class.java),
            )
        }
    }

    override val jsClassName: String?
        get() = "IsFunctionalPseudoClassSelector"

    override fun jsGet(key: String): Any? =
        when (key) {
            "match" -> jsFunction { __a -> this.match(__a.getOrNull(0)) }
            "lookupSort" ->
                jsFunction { __a ->
                    this.lookupSort(
                        __a.getOrNull(0),
                        jsCast(__a.getOrNull(1), SelectorCore::class.java),
                    )
                    null
                }
            else -> super.jsGet(key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            else -> super.jsSet(key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "match",
            "lookupSort" -> true
            else -> super<FunctionalPseudoClassSelector>.jsHasMember(key)
        }
}

@UiThread
open class WhereFunctionalPseudoClassSelector : FunctionalPseudoClassSelector {
    constructor(cssPseudoClass: String?, dataType: Any?) : super(cssPseudoClass, dataType)

    override fun match(node: Any?): Boolean {
        return (this.selectors ?: jsCannotRead("some")).some({ sel: Any? ->
            jsConvertedBooleanOrFalse(jsCallMethod(sel, "match", node))
        })
    }

    override fun lookupSort(sorter: Any?, base: SelectorCore?) {
        if ((this.selectors ?: jsCannotRead("length")).length == 1.0) {
            jsCallMethod(
                (this.selectors ?: jsCannotRead("0")).element(0.0),
                "lookupSort",
                sorter,
                jsOr(base) { this },
            )
        } else {
            super.lookupSort(
                sorter,
                jsCast(jsOr(base) { this }, SelectorCore::class.java),
            )
        }
    }

    override val jsClassName: String?
        get() = "WhereFunctionalPseudoClassSelector"

    override fun jsGet(key: String): Any? =
        when (key) {
            "match" -> jsFunction { __a -> this.match(__a.getOrNull(0)) }
            "lookupSort" ->
                jsFunction { __a ->
                    this.lookupSort(
                        __a.getOrNull(0),
                        jsCast(__a.getOrNull(1), SelectorCore::class.java),
                    )
                    null
                }
            else -> super.jsGet(key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            else -> super.jsSet(key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "match",
            "lookupSort" -> true
            else -> super<FunctionalPseudoClassSelector>.jsHasMember(key)
        }
}

@UiThread
open class SimpleSelectorSequence : SimpleSelector, JSStringConvertible {
    init {
        if (jsMade != null) jsMadeLevel(this, listOf("selectors"))
    }

    open var selectors: JSArray<SimpleSelector>? = null
    @get:JvmName("__get_head")
    @set:JvmName("__set_head")
    var head: SimpleSelector? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 9, "head")
        }

    constructor(selectors: JSArray<SimpleSelector>?) : super() {
        this.selectors = selectors
        this.specificity =
            (selectors ?: jsCannotRead("reduce")).reduce(
                { sum: Double, sel: SimpleSelector? ->
                    ((sel ?: jsCannotRead("specificity")).specificity ?: Double.NaN) +
                        sum
                },
                0.0,
            )
        this.head =
            (selectors ?: jsCannotRead("reduce")).reduce(
                { prev: SimpleSelector?, curr: SimpleSelector? ->
                    ((if (
                        !jsTruthy(prev) ||
                            ((curr ?: jsCannotRead("rarity")).rarity ?: Double.NaN) >
                                ((prev ?: jsCannotRead("rarity")).rarity ?: Double.NaN)
                    )
                        (curr ?: jsObjectRequired())
                    else (prev ?: jsObjectRequired())))
                },
                null,
            )
        this.dynamic =
            (selectors ?: jsCannotRead("some")).some({ sel: SimpleSelector? ->
                (((sel ?: jsCannotRead("dynamic")).dynamic ?: false) ?: false)
            })
        this.hasAdjacentCombinator =
            (selectors ?: jsCannotRead("some")).some({ sel: SimpleSelector? ->
                (((sel ?: jsCannotRead("hasAdjacentCombinator")).hasAdjacentCombinator
                    ?: false) ?: false)
            })
        this.hasSiblingCombinator =
            (selectors ?: jsCannotRead("some")).some({ sel: SimpleSelector? ->
                (((sel ?: jsCannotRead("hasSiblingCombinator")).hasSiblingCombinator
                    ?: false) ?: false)
            })
    }

    override fun toString(): String {
        return "${(this.selectors ?: jsCannotRead("join")).join("")}${Core_ui_styling_css_selector.wrap(this.combinator)}"
    }

    override fun match(node: Any?): Boolean {
        val selectors: JSArray<SimpleSelector>? = this.selectors
        var i: Double = 0.0
        val length: Double = (selectors ?: jsCannotRead("length")).length
        while (i < length) {
            if (
                !(((selectors ?: jsCannotRead(js(i))).element(i) ?: jsCannotRead("match")).match(
                    node
                ))
            ) {
                return false
            }
            i += 1.0
        }
        return true
    }

    override fun mayMatch(node: Any?): Boolean {
        val selectors: JSArray<SimpleSelector>? = this.selectors
        var i: Double = 0.0
        val length: Double = (selectors ?: jsCannotRead("length")).length
        while (i < length) {
            if (
                !(((selectors ?: jsCannotRead(js(i))).element(i) ?: jsCannotRead("mayMatch"))
                    .mayMatch(node))
            ) {
                return false
            }
            i += 1.0
        }
        return true
    }

    override fun trackChanges(node: Any?, map: Any?) {
        val selectors: JSArray<SimpleSelector>? = this.selectors
        var i: Double = 0.0
        val length: Double = (selectors ?: jsCannotRead("length")).length
        while (i < length) {
            ((selectors ?: jsCannotRead(js(i))).element(i)
                    ?: jsCannotRead("trackChanges"))
                .trackChanges(node, map)
            i += 1.0
        }
    }

    override fun lookupSort(sorter: Any?, base: SelectorCore?) {
        (this.head ?: jsCannotRead("lookupSort")).lookupSort(
            sorter,
            jsCast(jsOr(base) { this }, SelectorCore::class.java),
        )
    }

    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(6).also { __k ->
                __k.addAll(super.jsDeclaredKeys)
                if (selectors != null) __k.add("selectors")
                if ((jsMadeBits0 and (1L shl 9)) != 0L) __k.add("head")
            }

    override val jsClassName: String?
        get() = "SimpleSelectorSequence"

    override fun jsGet(key: String): Any? =
        when (key) {
            "selectors" -> this.selectors
            "head" -> if ((jsMadeBits0 and (1L shl 9)) != 0L) this.head else null
            "match" -> jsFunction { __a -> this.match(__a.getOrNull(0)) }
            "mayMatch" -> jsFunction { __a -> this.mayMatch(__a.getOrNull(0)) }
            "trackChanges" ->
                jsFunction { __a ->
                    this.trackChanges(__a.getOrNull(0), __a.getOrNull(1))
                    null
                }
            "lookupSort" ->
                jsFunction { __a ->
                    this.lookupSort(
                        __a.getOrNull(0),
                        jsCast(__a.getOrNull(1), SelectorCore::class.java),
                    )
                    null
                }
            else -> super.jsGet(key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "selectors" ->
                this.selectors =
                    (if (jsIsNullish(value)) null
                    else jsArrayFrom(value) { jsCastCarried(it, SimpleSelector::class.java) })
            "head" -> this.head = jsCast(value, SimpleSelector::class.java)
            else -> super.jsSet(key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "match",
            "mayMatch",
            "trackChanges",
            "lookupSort" -> true
            else -> super<SimpleSelector>.jsHasMember(key)
        }
}

@UiThread
open class ComplexSelector : SelectorCore, JSStringConvertible {
    init {
        if (jsMade != null) jsMadeLevel(this, listOf("selectors"))
    }

    open var selectors: JSArray<SimpleSelector>? = null
    @get:JvmName("__get_groups")
    @set:JvmName("__set_groups")
    var groups: JSArray<org.nativescript.kit.Selector.ChildGroup>? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 9, "groups")
        }

    @get:JvmName("__get_last")
    @set:JvmName("__set_last")
    var last: SelectorCore? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 10, "last")
        }

    constructor(selectors: JSArray<SimpleSelector>?) : super() {
        this.selectors = selectors
        var siblingsToGroup: JSArray<SimpleSelector>? = null
        var currentGroup: JSArray<JSArray<SimpleSelector>>? = null
        val groups: JSArray<JSArray<JSArray<SimpleSelector>>> =
            JSArray<JSArray<JSArray<SimpleSelector>>>()
        this.specificity = 0.0
        this.dynamic = false
        this.hasAdjacentCombinator = false
        this.hasSiblingCombinator = false
        var i: Double = (selectors ?: jsCannotRead("length")).length - 1.0
        while (i >= 0.0) {
            val sel: SimpleSelector? = (selectors ?: jsCannotRead(js(i))).element(i)
            when (
                val __switch1: String? = (sel ?: jsCannotRead("combinator")).combinator
            ) {
                null,
                Combinator.descendant -> {
                    siblingsToGroup = JSArray<SimpleSelector>()
                    currentGroup =
                        jsArrayOf<JSArray<SimpleSelector>>((siblingsToGroup ?: jsObjectRequired()))
                    groups.push((currentGroup ?: jsObjectRequired()))
                }
                Combinator.child -> {
                    siblingsToGroup = JSArray<SimpleSelector>()
                    (currentGroup ?: jsCannotRead("push")).push(
                        (siblingsToGroup ?: jsObjectRequired())
                    )
                }
                Combinator.adjacent -> {
                    this.hasAdjacentCombinator = true
                }
                Combinator.sibling -> {
                    this.hasSiblingCombinator = true
                }
                else -> {
                    throw JSException(
                        JSError(
                            "Unsupported combinator \"${jsToString(((sel ?: jsCannotRead("combinator")).combinator ?: "undefined"))}\" for selector ${jsToString(sel)}."
                        )
                    )
                }
            }
            this.specificity =
                (this.specificity ?: Double.NaN) +
                    (((sel ?: jsCannotRead("specificity")).specificity ?: Double.NaN))
            if (jsTruthy((sel ?: jsCannotRead("dynamic")).dynamic)) {
                this.dynamic = true
            }
            if (
                jsTruthy((sel ?: jsCannotRead("hasAdjacentCombinator")).hasAdjacentCombinator)
            ) {
                this.hasAdjacentCombinator = true
            }
            if (
                jsTruthy((sel ?: jsCannotRead("hasSiblingCombinator")).hasSiblingCombinator)
            ) {
                this.hasSiblingCombinator = true
            }
            (siblingsToGroup ?: jsCannotRead("push")).push((sel ?: jsObjectRequired()))
            i -= 1.0
        }
        this.groups =
            groups.map({ g: JSArray<JSArray<SimpleSelector>>? ->
                org.nativescript.kit.Selector.ChildGroup(
                    jsArrayFrom(
                        (g ?: jsCannotRead("map")).map({ selectors: JSArray<SimpleSelector>? ->
                            ((if ((selectors ?: jsCannotRead("length")).length > 1.0)
                                org.nativescript.kit.Selector.SiblingGroup(
                                    (selectors ?: jsObjectRequired())
                                )
                            else (selectors ?: jsCannotRead("0")).element(0.0)))
                        })
                    ) {
                        jsCastCarried(it, SelectorBase::class.java)
                    }
                )
            })
        this.last =
            (selectors ?: jsCannotRead("selectors.length - 1")).element(
                (selectors ?: jsCannotRead("length")).length - 1.0
            )
    }

    override fun toString(): String {
        return (this.selectors ?: jsCannotRead("join")).join("")
    }

    override fun match(node: Any?): Boolean {
        var node: Any? = node
        val groups: JSArray<org.nativescript.kit.Selector.ChildGroup>? = this.groups
        var i: Double = 0.0
        val length: Double = (groups ?: jsCannotRead("length")).length
        while (i < length) {
            val group: org.nativescript.kit.Selector.ChildGroup? =
                (groups ?: jsCannotRead(js(i))).element(i)
            if (i == 0.0) {
                node =
                    (group ?: jsCannotRead("getMatchingNode")).getMatchingNode(node, true)
                if (!jsTruthy(node)) {
                    return false
                }
            } else {
                var ancestor: Any? = node
                var matched: Boolean = false
                while (
                    jsTruthy(
                        (kotlin.run {
                            val __assigned1: Any? =
                                jsNullishCoalesce(jsGet(ancestor, "parent")) {
                                    jsGet(ancestor, "_modalParent")
                                }
                            ancestor = __assigned1
                            __assigned1
                        })
                    )
                ) {
                    if (
                        jsTruthy(
                            (kotlin.run {
                                val __assigned2: Any? =
                                    (group ?: jsCannotRead("getMatchingNode")).getMatchingNode(
                                        ancestor,
                                        true,
                                    )
                                node = __assigned2
                                __assigned2
                            })
                        )
                    ) {
                        matched = true
                        break
                    }
                }
                if (!matched) {
                    return false
                }
            }
            i += 1.0
        }
        return true
    }

    override fun mayMatch(node: Any?): Boolean {
        return false
    }

    override fun trackChanges(node: Any?, map: Any?) {
        val selectors: JSArray<SimpleSelector>? = this.selectors
        var i: Double = 0.0
        val length: Double = (selectors ?: jsCannotRead("length")).length
        while (i < length) {
            ((selectors ?: jsCannotRead(js(i))).element(i)
                    ?: jsCannotRead("trackChanges"))
                .trackChanges(node, map)
            i += 1.0
        }
    }

    override fun lookupSort(sorter: Any?, base: SelectorCore?) {
        (this.last ?: jsCannotRead("lookupSort")).lookupSort(
            sorter,
            jsCast(jsOr(base) { this }, SelectorCore::class.java),
        )
    }

    override fun accumulateChanges(node: Any?, map: Any?): Boolean {
        var node: Any? = node
        if (!jsTruthy(this.dynamic)) {
            return this.match(node)
        }
        val bounds: JSArray<Any?> = JSArray<Any?>()
        val mayMatch: Boolean =
            (this.groups ?: jsCannotRead("every")).every(
                fun(group: org.nativescript.kit.Selector.ChildGroup?, i: Double): Boolean {
                    if (i == 0.0) {
                        val nextNode: Any? =
                            (group ?: jsCannotRead("getMatchingNode")).getMatchingNode(node, false)
                        bounds.push(jsObjectOf("left" to node, "right" to node))
                        node = nextNode
                        return jsTruthy(node)
                    } else {
                        var ancestor: Any? = node
                        while (
                            jsTruthy(
                                (kotlin.run {
                                    val __assigned1: Any? = jsGet(ancestor, "parent")
                                    ancestor = jsGet(ancestor, "parent")
                                    __assigned1
                                })
                            )
                        ) {
                            val nextNode: Any? =
                                (group ?: jsCannotRead("getMatchingNode")).getMatchingNode(
                                    ancestor,
                                    false,
                                )
                            if (jsTruthy(nextNode)) {
                                bounds.push(
                                    jsObjectOf("left" to ancestor, "right" to jsNull)
                                )
                                node = nextNode
                                return true
                            }
                        }
                        return false
                    }
                }
            )
        if (!mayMatch) {
            return false
        }
        if (!jsTruthy(map)) {
            return mayMatch
        }
        var i: Double = 0.0
        var __first1 = true
        while (true) {
            if (!__first1) {
                i += 1.0
            }
            __first1 = false
            if (!(i < (this.groups ?: jsCannotRead("length")).length)) break
            kotlin.run {
                val group: org.nativescript.kit.Selector.ChildGroup? =
                    (this.groups ?: jsCannotRead(js(i))).element(i)
                if (!jsTruthy((group ?: jsCannotRead("dynamic")).dynamic)) {
                    continue
                }
                val bound: Any? = bounds.element(i)
                var node: Any? = jsGet(bound, "left")
                do {
                    if ((group ?: jsCannotRead("mayMatch")).mayMatch(node)) {
                        (group ?: jsCannotRead("trackChanges")).trackChanges(node, map)
                    }
                } while (
                    (!jsStrictEquals(node, jsGet(bound, "right")) &&
                        jsTruthy(
                            (kotlin.run {
                                val __assigned2: Any? = jsGet(node, "parent")
                                node = jsGet(node, "parent")
                                __assigned2
                            })
                        ))
                )
            }
        }
        return mayMatch
    }

    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(7).also { __k ->
                __k.addAll(super.jsDeclaredKeys)
                if (selectors != null) __k.add("selectors")
                if ((jsMadeBits0 and (1L shl 9)) != 0L) __k.add("groups")
                if ((jsMadeBits0 and (1L shl 10)) != 0L) __k.add("last")
            }

    override val jsClassName: String?
        get() = "ComplexSelector"

    override fun jsGet(key: String): Any? =
        when (key) {
            "selectors" -> this.selectors
            "groups" -> if ((jsMadeBits0 and (1L shl 9)) != 0L) this.groups else null
            "last" -> if ((jsMadeBits0 and (1L shl 10)) != 0L) this.last else null
            "match" -> jsFunction { __a -> this.match(__a.getOrNull(0)) }
            "mayMatch" -> jsFunction { __a -> this.mayMatch(__a.getOrNull(0)) }
            "trackChanges" ->
                jsFunction { __a ->
                    this.trackChanges(__a.getOrNull(0), __a.getOrNull(1))
                    null
                }
            "lookupSort" ->
                jsFunction { __a ->
                    this.lookupSort(
                        __a.getOrNull(0),
                        jsCast(__a.getOrNull(1), SelectorCore::class.java),
                    )
                    null
                }
            "accumulateChanges" ->
                jsFunction { __a -> this.accumulateChanges(__a.getOrNull(0), __a.getOrNull(1)) }
            else -> super.jsGet(key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "selectors" ->
                this.selectors =
                    (if (jsIsNullish(value)) null
                    else jsArrayFrom(value) { jsCastCarried(it, SimpleSelector::class.java) })
            "groups" ->
                this.groups =
                    (if (jsIsNullish(value)) null
                    else
                        jsArrayFrom(value) {
                            jsCastCarried(it, org.nativescript.kit.Selector.ChildGroup::class.java)
                        })
            "last" -> this.last = jsCast(value, SelectorCore::class.java)
            else -> super.jsSet(key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "match",
            "mayMatch",
            "trackChanges",
            "lookupSort",
            "accumulateChanges" -> true
            else -> super<SelectorCore>.jsHasMember(key)
        }
}

object Selector {
    @UiThread
    open class ChildGroup : SelectorBase {
        init {
            if (jsMade != null) jsMadeLevel(this, listOf("selectors"))
        }

        open var selectors: JSArray<SelectorBase>? = null

        constructor(selectors: JSArray<SelectorBase>?) : super() {
            this.selectors = selectors
            this.dynamic =
                (selectors ?: jsCannotRead("some")).some({ sel: SelectorBase? ->
                    (((sel ?: jsCannotRead("dynamic")).dynamic ?: false) ?: false)
                })
        }

        open fun getMatchingNode(node: Any?, strict: Boolean): Any? {
            var node: Any? = node
            val selectors: JSArray<SelectorBase>? = this.selectors
            var i: Double = 0.0
            val length: Double = (selectors ?: jsCannotRead("length")).length
            while (i < length) {
                if (i != 0.0) {
                    node = jsGet(node, "parent")
                }
                if (!jsTruthy(node)) {
                    return jsNull
                }
                val sel: SelectorBase? = (selectors ?: jsCannotRead(js(i))).element(i)
                if (
                    !((if (strict) (sel ?: jsCannotRead("match")).match(node)
                    else (sel ?: jsCannotRead("mayMatch")).mayMatch(node)))
                ) {
                    return jsNull
                }
                i += 1.0
            }
            return node
        }

        override fun match(node: Any?): Boolean {
            return !jsIsNullish(this.getMatchingNode(node, true))
        }

        override fun mayMatch(node: Any?): Boolean {
            return !jsIsNullish(this.getMatchingNode(node, false))
        }

        override fun trackChanges(node: Any?, map: Any?) {
            var node: Any? = node
            (this.selectors ?: jsCannotRead("forEach")).forEach({
                sel: SelectorBase?,
                i: Double ->
                if (i == 0.0) {
                    kotlin.run {
                        val __v_1 = node
                        if (jsTruthy(__v_1))
                            (sel ?: jsCannotRead("trackChanges")).trackChanges(node, map)
                        else Unit
                    }
                } else {
                    node = jsGet(node, "parent")
                    if (
                        (jsTruthy(node) && (sel ?: jsCannotRead("mayMatch")).mayMatch(node))
                    ) {
                        (sel ?: jsCannotRead("trackChanges")).trackChanges(node, map)
                    }
                }
            })
        }

        override val jsDeclaredKeys: List<String>
            get() =
                ArrayList<String>(5).also { __k ->
                    __k.addAll(super.jsDeclaredKeys)
                    if (selectors != null) __k.add("selectors")
                }

        override val jsClassName: String?
            get() = "ChildGroup"

        override fun jsGet(key: String): Any? =
            when (key) {
                "selectors" -> this.selectors
                "getMatchingNode" ->
                    jsFunction { __a ->
                        this.getMatchingNode(
                            __a.getOrNull(0),
                            jsConvertedBooleanOrFalse(__a.getOrNull(1)),
                        )
                    }
                "match" -> jsFunction { __a -> this.match(__a.getOrNull(0)) }
                "mayMatch" -> jsFunction { __a -> this.mayMatch(__a.getOrNull(0)) }
                "trackChanges" ->
                    jsFunction { __a ->
                        this.trackChanges(__a.getOrNull(0), __a.getOrNull(1))
                        null
                    }
                else -> super.jsGet(key)
            }

        override fun jsSet(key: String, value: Any?) {
            when (key) {
                "selectors" ->
                    this.selectors =
                        (if (jsIsNullish(value)) null
                        else jsArrayFrom(value) { jsCastCarried(it, SelectorBase::class.java) })
                else -> super.jsSet(key, value)
            }
        }

        override fun jsHasMember(key: String): Boolean =
            when (key) {
                "getMatchingNode",
                "match",
                "mayMatch",
                "trackChanges" -> true
                else -> super<SelectorBase>.jsHasMember(key)
            }
    }

    @UiThread
    open class SiblingGroup : SelectorBase {
        init {
            if (jsMade != null) jsMadeLevel(this, listOf("selectors"))
        }

        open var selectors: JSArray<SimpleSelector>? = null

        constructor(selectors: JSArray<SimpleSelector>?) : super() {
            this.selectors = selectors
            this.dynamic =
                (selectors ?: jsCannotRead("some")).some({ sel: SimpleSelector? ->
                    (((sel ?: jsCannotRead("dynamic")).dynamic ?: false) ?: false)
                })
        }

        override fun match(node: Any?): Boolean {
            var node: Any? = node
            return (this.selectors ?: jsCannotRead("every")).every(
                fn1@{ sel: SimpleSelector?, i: Double ->
                    if (i == 0.0) {
                        return@fn1 jsConvertedBooleanOrFalse(
                            kotlin.run {
                                val __v_1 = node
                                if (jsTruthy(__v_1)) (sel ?: jsCannotRead("match")).match(node)
                                else jsConvertedBooleanOrFalse(__v_1)
                            }
                        )
                    }
                    if (
                        (sel ?: jsCannotRead("combinator")).combinator == Combinator.adjacent
                    ) {
                        node =
                            Core_ui_styling_css_selector.getNodePreviousDirectSibling(node)
                        return@fn1 jsConvertedBooleanOrFalse(
                            kotlin.run {
                                val __v_2 = node
                                if (jsTruthy(__v_2)) (sel ?: jsCannotRead("match")).match(node)
                                else jsConvertedBooleanOrFalse(__v_2)
                            }
                        )
                    }
                    var isMatching: Boolean = false
                    Core_ui_styling_css_selector.eachNodePreviousGeneralSibling(
                        node,
                        { sibling: Any? ->
                            isMatching = (sel ?: jsCannotRead("match")).match(sibling)
                            !isMatching
                        },
                    )
                    isMatching
                }
            )
        }

        override fun mayMatch(node: Any?): Boolean {
            var node: Any? = node
            return (this.selectors ?: jsCannotRead("every")).every(
                fn1@{ sel: SimpleSelector?, i: Double ->
                    if (i == 0.0) {
                        return@fn1 jsConvertedBooleanOrFalse(
                            kotlin.run {
                                val __v_1 = node
                                if (jsTruthy(__v_1))
                                    (sel ?: jsCannotRead("mayMatch")).mayMatch(node)
                                else jsConvertedBooleanOrFalse(__v_1)
                            }
                        )
                    }
                    if (
                        (sel ?: jsCannotRead("combinator")).combinator == Combinator.adjacent
                    ) {
                        node =
                            Core_ui_styling_css_selector.getNodePreviousDirectSibling(node)
                        return@fn1 jsConvertedBooleanOrFalse(
                            kotlin.run {
                                val __v_2 = node
                                if (jsTruthy(__v_2))
                                    (sel ?: jsCannotRead("mayMatch")).mayMatch(node)
                                else jsConvertedBooleanOrFalse(__v_2)
                            }
                        )
                    }
                    var isMatching: Boolean = false
                    Core_ui_styling_css_selector.eachNodePreviousGeneralSibling(
                        node,
                        { sibling: Any? ->
                            isMatching =
                                (sel ?: jsCannotRead("mayMatch")).mayMatch(sibling)
                            !isMatching
                        },
                    )
                    isMatching
                }
            )
        }

        override fun trackChanges(node: Any?, map: Any?) {
            var node: Any? = node
            (this.selectors ?: jsCannotRead("forEach")).forEach({
                sel: SimpleSelector?,
                i: Double ->
                if (i == 0.0) {
                    if (jsTruthy(node)) {
                        (sel ?: jsCannotRead("trackChanges")).trackChanges(node, map)
                    }
                } else {
                    if (
                        (sel ?: jsCannotRead("combinator")).combinator == Combinator.adjacent
                    ) {
                        node =
                            Core_ui_styling_css_selector.getNodePreviousDirectSibling(node)
                        if (
                            (jsTruthy(node) && (sel ?: jsCannotRead("mayMatch")).mayMatch(node))
                        ) {
                            (sel ?: jsCannotRead("trackChanges")).trackChanges(
                                node,
                                map,
                            )
                        }
                    } else {
                        var matchingSibling: Any? = null
                        Core_ui_styling_css_selector.eachNodePreviousGeneralSibling(
                            node,
                            { sibling: Any? ->
                                val isMatching: Boolean =
                                    (sel ?: jsCannotRead("mayMatch")).mayMatch(sibling)
                                if (isMatching) {
                                    matchingSibling = sibling
                                }
                                !isMatching
                            },
                        )
                        if (jsTruthy(matchingSibling)) {
                            (sel ?: jsCannotRead("trackChanges")).trackChanges(
                                matchingSibling,
                                map,
                            )
                        }
                    }
                }
            })
        }

        override val jsDeclaredKeys: List<String>
            get() =
                ArrayList<String>(5).also { __k ->
                    __k.addAll(super.jsDeclaredKeys)
                    if (selectors != null) __k.add("selectors")
                }

        override val jsClassName: String?
            get() = "SiblingGroup"

        override fun jsGet(key: String): Any? =
            when (key) {
                "selectors" -> this.selectors
                "match" -> jsFunction { __a -> this.match(__a.getOrNull(0)) }
                "mayMatch" -> jsFunction { __a -> this.mayMatch(__a.getOrNull(0)) }
                "trackChanges" ->
                    jsFunction { __a ->
                        this.trackChanges(__a.getOrNull(0), __a.getOrNull(1))
                        null
                    }
                else -> super.jsGet(key)
            }

        override fun jsSet(key: String, value: Any?) {
            when (key) {
                "selectors" ->
                    this.selectors =
                        (if (jsIsNullish(value)) null
                        else jsArrayFrom(value) { jsCastCarried(it, SimpleSelector::class.java) })
                else -> super.jsSet(key, value)
            }
        }

        override fun jsHasMember(key: String): Boolean =
            when (key) {
                "match",
                "mayMatch",
                "trackChanges" -> true
                else -> super<SelectorBase>.jsHasMember(key)
            }
    }
}

@UiThread
open class RuleSet : JSStringConvertible, JSExpando, JSKeysMade {
    var jsMadeBits0: Long = 0L

    fun jsMadeNote0(bit: Long, key: String) {
        if ((jsMadeBits0 and bit) == 0L) {
            jsMadeBits0 = jsMadeBits0 or bit
            jsMadeNote(this, key)
        }
    }

    override var jsMade: MutableList<String>? = null
    @JvmField var selectors: JSArray<SelectorCore>? = null
    @JvmField var declarations: JSArray<Any?>? = null
    @get:JvmName("__get_mediaQueryString")
    @set:JvmName("__set_mediaQueryString")
    var mediaQueryString: Any? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 0, "mediaQueryString")
        }

    @get:JvmName("__get_tag")
    @set:JvmName("__set_tag")
    var tag: Any? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 1, "tag")
        }

    @get:JvmName("__get_scopedTag")
    @set:JvmName("__set_scopedTag")
    var scopedTag: String? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 2, "scopedTag")
        }

    @get:JvmName("__get_layerPath")
    @set:JvmName("__set_layerPath")
    var layerPath: JSArray<Any?>? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 3, "layerPath")
        }

    @JvmField
    var shorthandsVersion: Double = Core_ui_core_properties_index._getCssShorthandsVersion()

    constructor(selectors: JSArray<SelectorCore>?, declarations: JSArray<Any?>?) {
        this.selectors = selectors
        this.declarations = declarations
        (this.selectors ?: jsCannotRead("forEach")).forEach({ sel: SelectorCore? ->
            kotlin.run {
                (sel ?: jsCannotSet("ruleset")).ruleset = this
                (sel ?: jsCannotSet("ruleset")).ruleset
            }
        })
    }

    /** Expands, once, shorthands registered after this rule was parsed (e.g. by a plugin). */
    open fun expandLateShorthands() {
        val version: Double = Core_ui_core_properties_index._getCssShorthandsVersion()
        if (this.shorthandsVersion == version) {
            return
        }
        this.shorthandsVersion = version
        val declarations: JSArray<Any?>? = this.declarations
        var expanded: JSArray<Any?>? = null
        var i: Double = 0.0
        val length: Double = (declarations ?: jsCannotRead("length")).length
        var __first1 = true
        while (true) {
            if (!__first1) {
                i += 1.0
            }
            __first1 = false
            if (!(i < length)) break
            kotlin.run {
                val declaration: Any? =
                    (declarations ?: jsCannotRead(js(i))).element(i)
                if (
                    !jsTruthy(expanded) &&
                        jsTypeof(jsGet(declaration, "value")) == "string" &&
                        Core_ui_core_properties_index._isCssShorthand(
                            jsConvertedStringOrNull(jsGet(declaration, "property"))
                        )
                ) {
                    expanded = (declarations ?: jsCannotRead("slice")).slice(0.0, i)
                }
                if (!jsTruthy(expanded)) {
                    continue
                }
                if (jsTypeof(jsGet(declaration, "value")) == "string") {
                    Core_ui_styling_css_selector.pushDeclaration(
                        expanded,
                        jsConvertedStringOrNull(jsGet(declaration, "property")),
                        jsConvertedStringOrNull(jsGet(declaration, "value")),
                    )
                } else {
                    (expanded ?: jsCannotRead("push")).push(declaration)
                }
            }
        }
        if (jsTruthy(expanded)) {
            this.declarations = expanded
        }
    }

    override fun toString(): String {
        var desc: String =
            "${(this.selectors ?: jsCannotRead("join")).join(", ")} {${(this.declarations ?: jsCannotRead("map")).map({ d: Any?, i: Double ->
           "${(if (i == 0.0) " " else "")}${jsToString(jsConvertedStringOrNull(jsGet(d, "property")))}: ${jsToStringThrowing(jsGet(d, "value"))}"
        }).join("; ")} }"
        if (jsTruthy(this.mediaQueryString)) {
            desc = "@media ${jsToStringThrowing(this.mediaQueryString)} { ${desc} }"
        }
        return desc
    }

    open fun lookupSort(sorter: Any?) {
        (this.selectors ?: jsCannotRead("forEach")).forEach({ sel: SelectorCore? ->
            (sel ?: jsCannotRead("lookupSort")).lookupSort(sorter)
        })
    }

    override var jsExpando: JSObject? = null
    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(7).also { __k ->
                __k.add("shorthandsVersion")
                if (selectors != null) __k.add("selectors")
                if (declarations != null) __k.add("declarations")
                if ((jsMadeBits0 and (1L shl 0)) != 0L) __k.add("mediaQueryString")
                if ((jsMadeBits0 and (1L shl 1)) != 0L) __k.add("tag")
                if ((jsMadeBits0 and (1L shl 2)) != 0L) __k.add("scopedTag")
                if ((jsMadeBits0 and (1L shl 3)) != 0L) __k.add("layerPath")
            }

    override val jsKeys: List<String>
        get() = jsMadeKeys(jsMade, jsDeclaredKeys + (jsExpando?.jsKeys ?: listOf()))

    override val jsClassName: String?
        get() = "RuleSet"

    override fun jsGet(key: String): Any? =
        when (key) {
            "selectors" -> this.selectors
            "declarations" -> this.declarations
            "mediaQueryString" ->
                if ((jsMadeBits0 and (1L shl 0)) != 0L) this.mediaQueryString else null
            "tag" -> if ((jsMadeBits0 and (1L shl 1)) != 0L) this.tag else null
            "scopedTag" -> if ((jsMadeBits0 and (1L shl 2)) != 0L) this.scopedTag else null
            "layerPath" -> if ((jsMadeBits0 and (1L shl 3)) != 0L) this.layerPath else null
            "shorthandsVersion" -> this.shorthandsVersion
            "expandLateShorthands" ->
                jsFunction {
                    this.expandLateShorthands()
                    null
                }
            "lookupSort" ->
                jsFunction { __a ->
                    this.lookupSort(__a.getOrNull(0))
                    null
                }
            else -> jsExpandoGet(this, key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "selectors" ->
                this.selectors =
                    (if (jsIsNullish(value)) null
                    else jsArrayFrom(value) { jsCastCarried(it, SelectorCore::class.java) })
            "declarations" ->
                this.declarations = (if (jsIsNullish(value)) null else jsArrayFrom(value) { it })
            "mediaQueryString" -> this.mediaQueryString = value
            "tag" -> this.tag = value
            "scopedTag" -> this.scopedTag = jsConvertedStringOrNull(value, "scopedTag")
            "layerPath" ->
                this.layerPath = (if (jsIsNullish(value)) null else jsArrayFrom(value) { it })
            "shorthandsVersion" ->
                this.shorthandsVersion = jsConvertedNumber(value, "shorthandsVersion")
            else -> jsExpandoSet(this, key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "expandLateShorthands",
            "lookupSort" -> true
            else -> false
        }
}

@UiThread
abstract class SelectorScope : JSExpando, JSKeysMade {
    var jsMadeBits0: Long = 0L

    fun jsMadeNote0(bit: Long, key: String) {
        if ((jsMadeBits0 and bit) == 0L) {
            jsMadeBits0 = jsMadeBits0 or bit
            jsMadeNote(this, key)
        }
    }

    override var jsMade: MutableList<String>? = null
    private var _idRecord: JSRecord<JSArray<SelectorCore>>? = JSRecord<JSArray<SelectorCore>>()
    open var id: JSRecord<JSArray<SelectorCore>>?
        get() = _idRecord
        set(value) {
            _idRecord = value
        }

    @JvmField var `class`: JSRecord<JSArray<SelectorCore>>? = JSRecord<JSArray<SelectorCore>>()
    @JvmField var type: JSRecord<JSArray<SelectorCore>>? = JSRecord<JSArray<SelectorCore>>()
    @JvmField var universal: JSArray<SelectorCore>? = JSArray<SelectorCore>()
    @JvmField var position: Double = 0.0
    @JvmField var tier: Double = SelectorTier.Application
    /** True when any selector in the scope contains an adjacent sibling ('+') combinator. */
    @JvmField var hasAdjacentCombinatorSelectors: Boolean = false
    /** True when any selector in the scope contains a general sibling ('~') combinator. */
    @JvmField var hasSiblingCombinatorSelectors: Boolean = false

    open fun getSelectorCandidates(
        node: Any?,
        candidates: JSArray<SelectorCore>? = null,
    ): JSArray<SelectorCore>? {
        val candidates: JSArray<SelectorCore> = candidates ?: JSArray<SelectorCore>()
        val cssClasses: JSSet<String>?
        val id: String
        val cssType: String
        if (node is ViewBase) {
            cssClasses = node.cssClasses
            id = node.id
            cssType = node.cssType
        } else {
            cssClasses = jsUnchecked<JSSet<String>>(jsJavaArgument(jsGet(node, "cssClasses")))
            id = jsConvertedString(jsGet(node, "id"))
            cssType = jsConvertedString(jsGet(node, "cssType"))
        }
        val univ = this.universal
        if (univ != null && univ.storage.isNotEmpty()) {
            Core_ui_styling_css_selector.appendSelectorCandidates(candidates, univ)
        }
        if (id.isNotEmpty()) {
            val idMap = this._idRecord
            if (idMap != null && !idMap.obj.isEmpty) {
                Core_ui_styling_css_selector.appendSelectorCandidates(candidates, idMap[id])
            }
        }
        if (cssType.isNotEmpty()) {
            val typeMap = this.type
            if (typeMap != null && !typeMap.obj.isEmpty) {
                Core_ui_styling_css_selector.appendSelectorCandidates(candidates, typeMap[cssType])
            }
        }
        if (cssClasses != null && cssClasses.size > 0.0) {
            val classSelectors = this.`class`
            if (classSelectors != null && !classSelectors.obj.isEmpty) {
                for (cssClass in cssClasses) {
                    Core_ui_styling_css_selector.appendSelectorCandidates(
                        candidates,
                        classSelectors[cssClass],
                    )
                }
            }
        }
        return candidates
    }

    open fun sortById(id: String?, sel: SelectorCore?) {
        this.addToMap(this.id, id, sel)
    }

    open fun sortByClass(cssClass: String?, sel: SelectorCore?) {
        this.addToMap(this.`class`, cssClass, sel)
    }

    open fun sortByType(cssType: String?, sel: SelectorCore?) {
        this.addToMap(this.type, cssType, sel)
    }

    open fun sortAsUniversal(sel: SelectorCore?) {
        (this.universal ?: jsCannotRead("push")).push(
            (this.makeDocSelector(sel) ?: jsObjectRequired())
        )
    }

    open fun addToMap(map: JSRecord<JSArray<SelectorCore>>?, head: String?, sel: SelectorCore?) {
        if (
            !jsTruthy(
                (map ?: jsCannotRead(jsToString((head ?: "undefined"))))[
                    jsToString((head ?: "undefined"))]
            )
        ) {
            (map ?: jsCannotSet(jsToString((head ?: "undefined"))))[
                jsToString((head ?: "undefined"))] = JSArray<SelectorCore>()
        }
        ((map ?: jsCannotRead(jsToString((head ?: "undefined"))))[
                jsToString((head ?: "undefined"))] ?: JSArray<SelectorCore>())
            .push((this.makeDocSelector(sel) ?: jsObjectRequired()))
    }

    open fun makeDocSelector(sel: SelectorCore?): SelectorCore? {
        if (
            jsTruthy((sel ?: jsCannotRead("hasAdjacentCombinator")).hasAdjacentCombinator)
        ) {
            this.hasAdjacentCombinatorSelectors = true
        }
        if (
            jsTruthy((sel ?: jsCannotRead("hasSiblingCombinator")).hasSiblingCombinator)
        ) {
            this.hasSiblingCombinatorSelectors = true
        }
        (sel ?: jsCannotSet("pos")).pos =
            this.position.also { this.position = it + 1.0 }
        (sel ?: jsCannotSet("tier")).tier = this.tier
        return sel
    }

    override var jsExpando: JSObject? = null
    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(7).also { __k ->
                if (`class` != null) __k.add("class")
                if (type != null) __k.add("type")
                if (universal != null) __k.add("universal")
                __k.add("position")
                __k.add("tier")
                __k.add("hasAdjacentCombinatorSelectors")
                __k.add("hasSiblingCombinatorSelectors")
            }

    override val jsKeys: List<String>
        get() = jsMadeKeys(jsMade, jsDeclaredKeys + (jsExpando?.jsKeys ?: listOf()))

    override val jsClassName: String?
        get() = "SelectorScope"

    override fun jsGet(key: String): Any? =
        when (key) {
            "id" -> this.id
            "class" -> this.`class`
            "type" -> this.type
            "universal" -> this.universal
            "position" -> this.position
            "tier" -> this.tier
            "hasAdjacentCombinatorSelectors" -> this.hasAdjacentCombinatorSelectors
            "hasSiblingCombinatorSelectors" -> this.hasSiblingCombinatorSelectors
            "getSelectorCandidates" ->
                jsFunction { __a ->
                    this.getSelectorCandidates(
                        __a.getOrNull(0),
                        (if (jsIsNullish(__a.getOrNull(1))) null
                        else
                            jsArrayFrom(__a.getOrNull(1)) {
                                jsCastCarried(it, SelectorCore::class.java)
                            }),
                    )
                }
            "sortById" ->
                jsFunction { __a ->
                    this.sortById(
                        jsConvertedStringOrNull(__a.getOrNull(0)),
                        jsCast(__a.getOrNull(1), SelectorCore::class.java),
                    )
                    null
                }
            "sortByClass" ->
                jsFunction { __a ->
                    this.sortByClass(
                        jsConvertedStringOrNull(__a.getOrNull(0)),
                        jsCast(__a.getOrNull(1), SelectorCore::class.java),
                    )
                    null
                }
            "sortByType" ->
                jsFunction { __a ->
                    this.sortByType(
                        jsConvertedStringOrNull(__a.getOrNull(0)),
                        jsCast(__a.getOrNull(1), SelectorCore::class.java),
                    )
                    null
                }
            "sortAsUniversal" ->
                jsFunction { __a ->
                    this.sortAsUniversal(jsCast(__a.getOrNull(0), SelectorCore::class.java))
                    null
                }
            "addToMap" ->
                jsFunction { __a ->
                    this.addToMap(
                        jsRecordOrNull<JSArray<SelectorCore>>(__a.getOrNull(0)),
                        jsConvertedStringOrNull(__a.getOrNull(1)),
                        jsCast(__a.getOrNull(2), SelectorCore::class.java),
                    )
                    null
                }
            "makeDocSelector" ->
                jsFunction { __a ->
                    this.makeDocSelector(jsCast(__a.getOrNull(0), SelectorCore::class.java))
                }
            else -> jsExpandoGet(this, key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "id" -> this.id = jsRecordOrNull<JSArray<SelectorCore>>(value)
            "class" -> this.`class` = jsRecordOrNull<JSArray<SelectorCore>>(value)
            "type" -> this.type = jsRecordOrNull<JSArray<SelectorCore>>(value)
            "universal" ->
                this.universal =
                    (if (jsIsNullish(value)) null
                    else jsArrayFrom(value) { jsCastCarried(it, SelectorCore::class.java) })
            "position" -> this.position = jsConvertedNumber(value, "position")
            "tier" -> this.tier = jsConvertedNumber(value, "tier")
            "hasAdjacentCombinatorSelectors" ->
                this.hasAdjacentCombinatorSelectors =
                    jsConvertedBoolean(value, "hasAdjacentCombinatorSelectors")
            "hasSiblingCombinatorSelectors" ->
                this.hasSiblingCombinatorSelectors =
                    jsConvertedBoolean(value, "hasSiblingCombinatorSelectors")
            else -> jsExpandoSet(this, key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "getSelectorCandidates",
            "sortById",
            "sortByClass",
            "sortByType",
            "sortAsUniversal",
            "addToMap",
            "makeDocSelector" -> true
            else -> false
        }
}

@UiThread
open class MediaQuerySelectorScope : SelectorScope {
    init {
        if (jsMade != null) jsMadeLevel(this, listOf("_mediaQueryString"))
    }

    @JvmField var _mediaQueryString: Any? = null

    constructor(mediaQueryString: Any?, tier: Double) : super() {
        this._mediaQueryString = mediaQueryString
        this.tier = tier
    }

    open val mediaQueryString: Any?
        get() {
            return this._mediaQueryString
        }

    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(5).also { __k ->
                __k.addAll(super.jsDeclaredKeys)
                if (_mediaQueryString != null) __k.add("_mediaQueryString")
            }

    override val jsClassName: String?
        get() = "MediaQuerySelectorScope"

    override fun jsGet(key: String): Any? =
        when (key) {
            "_mediaQueryString" -> this._mediaQueryString
            "mediaQueryString" -> this.mediaQueryString
            else -> super.jsGet(key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "_mediaQueryString" -> this._mediaQueryString = value
            else -> super.jsSet(key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "mediaQueryString" -> true
            else -> super<SelectorScope>.jsHasMember(key)
        }
}

@UiThread
open class StyleSheetSelectorScope : SelectorScope {
    @get:JvmName("__get_mediaQuerySelectorScopes")
    @set:JvmName("__set_mediaQuerySelectorScopes")
    var mediaQuerySelectorScopes: JSArray<MediaQuerySelectorScope>? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 0, "mediaQuerySelectorScopes")
        }

    @JvmOverloads
    constructor(rulesets: JSArray<RuleSet>?, tier: Double? = null) : super() {
        val tier: Double = tier.let {
            if (it == null || it.isNaN()) SelectorTier.Application else it
        }
        this.tier = tier
        this.lookupRulesets(rulesets)
    }

    /**
     * Index rulesets added after this scope was built; the rules already indexed keep their
     * positions.
     */
    open fun appendRulesets(rulesets: JSArray<RuleSet>?, from: Double) {
        this.lookupRulesets(rulesets, from)
    }

    open fun createMediaQuerySelectorScope(mediaQueryString: Any?): MediaQuerySelectorScope? {
        val selectorScope: MediaQuerySelectorScope =
            MediaQuerySelectorScope(mediaQueryString, this.tier)
        selectorScope.position = this.position
        if (jsTruthy(this.mediaQuerySelectorScopes)) {
            (this.mediaQuerySelectorScopes ?: jsCannotRead("push")).push(selectorScope)
        } else {
            this.mediaQuerySelectorScopes =
                jsArrayOf<MediaQuerySelectorScope>(selectorScope)
        }
        return selectorScope
    }

    open fun lookupRulesets(rulesets: JSArray<RuleSet>?, from: Double = 0.0) {
        var lastMediaSelectorScope: MediaQuerySelectorScope? = null
        var i: Double = from
        val length: Double = (rulesets ?: jsCannotRead("length")).length
        while (i < length) {
            val ruleset: RuleSet? = (rulesets ?: jsCannotRead(js(i))).element(i)
            if (
                (jsTruthy(lastMediaSelectorScope) &&
                    !jsStrictEquals(
                        (lastMediaSelectorScope ?: jsCannotRead("mediaQueryString"))
                            .mediaQueryString,
                        (ruleset ?: jsCannotRead("mediaQueryString")).mediaQueryString,
                    ))
            ) {
                this.position =
                    (lastMediaSelectorScope ?: jsCannotRead("position")).position
                lastMediaSelectorScope = null
            }
            if (
                jsTruthy((ruleset ?: jsCannotRead("mediaQueryString")).mediaQueryString)
            ) {
                if (!jsTruthy(lastMediaSelectorScope)) {
                    lastMediaSelectorScope =
                        this.createMediaQuerySelectorScope(
                            (ruleset ?: jsCannotRead("mediaQueryString")).mediaQueryString
                        )
                }
                (ruleset ?: jsCannotRead("lookupSort")).lookupSort(
                    lastMediaSelectorScope
                )
            } else {
                (ruleset ?: jsCannotRead("lookupSort")).lookupSort(this)
            }
            i += 1.0
        }
        if (jsTruthy(lastMediaSelectorScope)) {
            this.position =
                (lastMediaSelectorScope ?: jsCannotRead("position")).position
            lastMediaSelectorScope = null
        }
        if (jsTruthy(this.mediaQuerySelectorScopes)) {
            for (selectorScope in
                ((this.mediaQuerySelectorScopes ?: jsObjectRequired()) ?: jsObjectRequired())) {
                if (
                    (selectorScope ?: jsCannotRead("hasAdjacentCombinatorSelectors"))
                        .hasAdjacentCombinatorSelectors
                ) {
                    this.hasAdjacentCombinatorSelectors = true
                }
                if (
                    (selectorScope ?: jsCannotRead("hasSiblingCombinatorSelectors"))
                        .hasSiblingCombinatorSelectors
                ) {
                    this.hasSiblingCombinatorSelectors = true
                }
            }
        }
    }

    /**
     * Append every selector that could match the node, matching media query scopes included, for
     * `matchSelectorCandidates` to resolve.
     */
    open fun collectCandidates(
        node: Any?,
        candidates: JSArray<SelectorCore>? = null,
    ): JSArray<SelectorCore>? {
        val candidates: JSArray<SelectorCore>? = candidates ?: JSArray<SelectorCore>()
        this.getSelectorCandidates(node, candidates)
        if (jsTruthy(this.mediaQuerySelectorScopes)) {
            val validatedMediaQueries: JSArray<String> = JSArray<String>()
            var i: Double = 0.0
            val length: Double = (this.mediaQuerySelectorScopes ?: jsCannotRead("length")).length
            while (i < length) {
                val selectorScope: MediaQuerySelectorScope? =
                    (this.mediaQuerySelectorScopes ?: jsCannotRead(js(i))).element(i)
                val isMatchingAllQueries: Boolean =
                    Core_ui_styling_css_selector.matchMediaQueryString(
                        (selectorScope ?: jsCannotRead("mediaQueryString")).mediaQueryString,
                        validatedMediaQueries,
                    )
                if (isMatchingAllQueries) {
                    (selectorScope ?: jsCannotRead("getSelectorCandidates"))
                        .getSelectorCandidates(node, candidates)
                }
                i += 1.0
            }
        }
        return candidates
    }

    open fun query(node: Any?): SelectorsMatch? {
        return Core_ui_styling_css_selector.matchSelectorCandidates(
            node,
            this.collectCandidates(node),
        )
    }

    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(5).also { __k ->
                __k.addAll(super.jsDeclaredKeys)
                if ((jsMadeBits0 and (1L shl 0)) != 0L) __k.add("mediaQuerySelectorScopes")
            }

    override val jsClassName: String?
        get() = "StyleSheetSelectorScope"

    override fun jsGet(key: String): Any? =
        when (key) {
            "mediaQuerySelectorScopes" ->
                if ((jsMadeBits0 and (1L shl 0)) != 0L) this.mediaQuerySelectorScopes else null
            "appendRulesets" ->
                jsFunction { __a ->
                    this.appendRulesets(
                        (if (jsIsNullish(__a.getOrNull(0))) null
                        else
                            jsArrayFrom(__a.getOrNull(0)) {
                                jsCastCarried(it, RuleSet::class.java)
                            }),
                        jsConvertedNumberOrZero(__a.getOrNull(1)),
                    )
                    null
                }
            "createMediaQuerySelectorScope" ->
                jsFunction { __a -> this.createMediaQuerySelectorScope(__a.getOrNull(0)) }
            "lookupRulesets" ->
                jsFunction { __a ->
                    this.lookupRulesets(
                        (if (jsIsNullish(__a.getOrNull(0))) null
                        else
                            jsArrayFrom(__a.getOrNull(0)) {
                                jsCastCarried(it, RuleSet::class.java)
                            }),
                        jsConvertedNumberOrZero(__a.getOrNull(1)),
                    )
                    null
                }
            "collectCandidates" ->
                jsFunction { __a ->
                    this.collectCandidates(
                        __a.getOrNull(0),
                        (if (jsIsNullish(__a.getOrNull(1))) null
                        else
                            jsArrayFrom(__a.getOrNull(1)) {
                                jsCastCarried(it, SelectorCore::class.java)
                            }),
                    )
                }
            "query" -> jsFunction { __a -> this.query(__a.getOrNull(0)) }
            else -> super.jsGet(key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "mediaQuerySelectorScopes" ->
                this.mediaQuerySelectorScopes =
                    (if (jsIsNullish(value)) null
                    else
                        jsArrayFrom(value) {
                            jsCastCarried(it, MediaQuerySelectorScope::class.java)
                        })
            else -> super.jsSet(key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "appendRulesets",
            "createMediaQuerySelectorScope",
            "lookupRulesets",
            "collectCandidates",
            "query" -> true
            else -> super<SelectorScope>.jsHasMember(key)
        }
}

@UiThread
open class SelectorsMatch : JSExpando, JSKeysMade {
    var jsMadeBits0: Long = 0L

    fun jsMadeNote0(bit: Long, key: String) {
        if ((jsMadeBits0 and bit) == 0L) {
            jsMadeBits0 = jsMadeBits0 or bit
            jsMadeNote(this, key)
        }
    }

    override var jsMade: MutableList<String>? = null
    @JvmField var changeMap: Any? = Core_ui_styling_css_selector.emptyChangeMap
    @get:JvmName("__get_selectors")
    @set:JvmName("__set_selectors")
    var selectors: JSArray<SelectorCore>? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 0, "selectors")
        }

    constructor()

    constructor(@Suppress("UNUSED_PARAMETER") __literal: Unit)

    open fun addAttribute(node: Any?, attribute: String?) {
        val deps: Any? = kotlin.run {
            val __own1 = jsOwnProperty(this, "properties")
            if (__own1 != null) jsCallValue(__own1.value, this, false, node)
            else this.properties(node)
        }
        if (
            !jsTruthy(jsAs<JSSet<String>?>(jsJavaArgument(jsGet(deps, "attributes"))))
        ) {
            jsSet(deps, "attributes", JSSet<String>())
        }
        ((jsAsOrNull<JSSet<String>>(jsGet(deps, "attributes")) ?: JSSet<String>())
                ?: jsCannotRead("add"))
            .add(((attribute ?: "undefined") ?: "undefined"))
    }

    open fun addPseudoClass(node: Any?, pseudoClass: String?) {
        val deps: Any? = kotlin.run {
            val __own1 = jsOwnProperty(this, "properties")
            if (__own1 != null) jsCallValue(__own1.value, this, false, node)
            else this.properties(node)
        }
        if (
            !jsTruthy(jsAs<JSSet<String>?>(jsJavaArgument(jsGet(deps, "pseudoClasses"))))
        ) {
            jsSet(deps, "pseudoClasses", JSSet<String>())
        }
        ((jsAsOrNull<JSSet<String>>(jsGet(deps, "pseudoClasses")) ?: JSSet<String>())
                ?: jsCannotRead("add"))
            .add(((pseudoClass ?: "undefined") ?: "undefined"))
    }

    open fun properties(node: Any?): Any? {
        var changeMap: Any? = this.changeMap
        if (jsStrictEquals(changeMap, Core_ui_styling_css_selector.emptyChangeMap)) {
            this.changeMap = kotlin.run {
                val __assigned1: JSMap<Any?, Any?> = JSMap<Any?, Any?>()
                changeMap = __assigned1
                __assigned1
            }
        }
        var set: Any? = jsCallMethod(changeMap, "get", node)
        if (!jsTruthy(set)) {
            jsCallMethod(
                changeMap,
                "set",
                node,
                (kotlin.run {
                    val __assigned2: Any? = jsObjectOf()
                    set = __assigned2
                    __assigned2
                }),
            )
        }
        return set
    }

    override var jsExpando: JSObject? = null
    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(4).also { __k ->
                if (changeMap != null) __k.add("changeMap")
                if ((jsMadeBits0 and (1L shl 0)) != 0L) __k.add("selectors")
            }

    override val jsKeys: List<String>
        get() = jsMadeKeys(jsMade, jsDeclaredKeys + (jsExpando?.jsKeys ?: listOf()))

    override val jsClassName: String?
        get() = "SelectorsMatch"

    override fun jsGet(key: String): Any? =
        when (key) {
            "changeMap" -> this.changeMap
            "selectors" -> if ((jsMadeBits0 and (1L shl 0)) != 0L) this.selectors else null
            "addAttribute" ->
                (jsOwnProperty(this, "addAttribute")
                        ?: JSFound(
                            jsFunction { __a ->
                                this.addAttribute(
                                    __a.getOrNull(0),
                                    jsConvertedStringOrNull(__a.getOrNull(1)),
                                )
                                null
                            }
                        ))
                    .value
            "addPseudoClass" ->
                (jsOwnProperty(this, "addPseudoClass")
                        ?: JSFound(
                            jsFunction { __a ->
                                this.addPseudoClass(
                                    __a.getOrNull(0),
                                    jsConvertedStringOrNull(__a.getOrNull(1)),
                                )
                                null
                            }
                        ))
                    .value
            "properties" ->
                (jsOwnProperty(this, "properties")
                        ?: JSFound(jsFunction { __a -> this.properties(__a.getOrNull(0)) }))
                    .value
            else -> jsExpandoGet(this, key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "changeMap" -> this.changeMap = value
            "selectors" ->
                this.selectors =
                    (if (jsIsNullish(value)) null
                    else jsArrayFrom(value) { jsCastCarried(it, SelectorCore::class.java) })
            else -> jsExpandoSet(this, key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "addAttribute",
            "addPseudoClass",
            "properties" -> true
            else -> false
        }
}

@UiThread
object Core_ui_styling_css_selector {
    init {
        jsLexical("notifyingAttributes")
    }

    fun eachNodePreviousGeneralSibling(node: Any?, callback: (Any?) -> Boolean) {
        if (
            !jsTruthy(jsGet(node, "parent")) ||
                !jsTruthy(
                    jsUnlessNullish(jsGet(jsGet(node, "parent"), "getChildIndex")) {
                        jsFunction1<Any?, Double>(it)
                    }
                ) ||
                !jsTruthy(
                    jsUnlessNullish(jsGet(jsGet(node, "parent"), "getChildAt")) {
                        jsFunction1<Double, Any?>(it)
                    }
                ) ||
                !jsTruthy(
                    jsUnlessNullish(jsGet(jsGet(node, "parent"), "getChildrenCount")) {
                        jsFunction0<Double>(it)
                    }
                )
        ) {
            return
        }
        val nodeIndex: Double =
            jsConvertedNumberOrZero(jsCallMethod(jsGet(node, "parent"), "getChildIndex", node))
        if (nodeIndex == 0.0) {
            return
        }
        val count: Double =
            jsConvertedNumberOrZero(jsCallMethod(jsGet(node, "parent"), "getChildrenCount"))
        var retVal: Boolean = true
        var i: Double = nodeIndex - 1.0
        while (i >= 0.0 && retVal) {
            val sibling: Any? = jsCallMethod(jsGet(node, "parent"), "getChildAt", i)
            retVal = callback(sibling)
            i -= 1.0
        }
    }

    fun getNodePreviousDirectSibling(node: Any?): Any? {
        if (
            !jsTruthy(jsGet(node, "parent")) ||
                !jsTruthy(
                    jsUnlessNullish(jsGet(jsGet(node, "parent"), "getChildIndex")) {
                        jsFunction1<Any?, Double>(it)
                    }
                ) ||
                !jsTruthy(
                    jsUnlessNullish(jsGet(jsGet(node, "parent"), "getChildAt")) {
                        jsFunction1<Double, Any?>(it)
                    }
                )
        ) {
            return jsNull
        }
        val nodeIndex: Double =
            jsConvertedNumberOrZero(jsCallMethod(jsGet(node, "parent"), "getChildIndex", node))
        if (nodeIndex == 0.0) {
            return jsNull
        }
        return jsCallMethod(jsGet(node, "parent"), "getChildAt", nodeIndex - 1.0)
    }

    @get:JvmName("__get_notifyingAttributes")
    @set:JvmName("__set_notifyingAttributes")
    lateinit var notifyingAttributes: JSWeakMap<Any?, JSMap<String, Boolean>>

    fun attributeNotifiesChanges(node: Any?, attribute: String?): Boolean {
        val prototype: Any? = jsGetPrototypeOf(node)
        if (!jsTruthy(prototype)) {
            return false
        }
        var cache: JSMap<String, Boolean>? =
            Core_ui_styling_css_selector.notifyingAttributes.get(prototype)
        if (jsTruthy(cache)) {
            val cached: Boolean? =
                (cache ?: jsCannotRead("get")).get(((attribute ?: "undefined") ?: "undefined"))
            if (cached != null) {
                return (cached ?: false)
            }
        } else {
            cache = JSMap<String, Boolean>()
            Core_ui_styling_css_selector.notifyingAttributes.set(
                prototype,
                jsUnchecked<JSMap<String, Boolean>>(cache),
            )
        }
        var notifies: Boolean = false
        var current: Any? = prototype
        while (jsTruthy(current)) {
            val descriptor: Any? =
                jsOwnPropertyDescriptor(current, jsToString((attribute ?: "undefined")))
            if (jsTruthy(descriptor)) {
                notifies =
                    jsTruthy(
                        jsUnlessNullish(jsGet(descriptor, "set")) { jsFunction1<Any?, Unit>(it) }
                    )
                break
            }
            current = jsGetPrototypeOf(current)
        }
        (cache ?: jsCannotRead("set")).set(
            ((attribute ?: "undefined") ?: "undefined"),
            notifies,
        )
        return notifies
    }

    fun SelectorProperties(
        specificity: Double,
        rarity: Double,
        dynamic: Boolean = false,
    ): (Any?) -> Any? {
        return { cls: Any? ->
            jsSet(jsGet(cls, "prototype"), "specificity", specificity)
            jsSet(jsGet(cls, "prototype"), "rarity", rarity)
            jsSet(jsGet(cls, "prototype"), "combinator", null)
            jsSet(jsGet(cls, "prototype"), "dynamic", dynamic)
            jsSet(jsGet(cls, "prototype"), "hasAdjacentCombinator", false)
            jsSet(jsGet(cls, "prototype"), "hasSiblingCombinator", false)
            jsSet(jsGet(cls, "prototype"), "tier", SelectorTier.Application)
            cls
        }
    }

    fun FunctionalPseudoClassProperties(
        specificity: Double,
        rarity: Double,
        pseudoSelectorListType: Double,
    ): (Any?) -> Any? {
        return { cls: Any? ->
            jsSet(jsGet(cls, "prototype"), "specificity", specificity)
            jsSet(jsGet(cls, "prototype"), "rarity", rarity)
            jsSet(jsGet(cls, "prototype"), "combinator", null)
            jsSet(jsGet(cls, "prototype"), "dynamic", false)
            jsSet(jsGet(cls, "prototype"), "hasAdjacentCombinator", false)
            jsSet(jsGet(cls, "prototype"), "hasSiblingCombinator", false)
            jsSet(
                jsGet(cls, "prototype"),
                "pseudoSelectorListType",
                pseudoSelectorListType,
            )
            cls
        }
    }

    fun wrap(text: String?): String {
        return (if (!text.isNullOrEmpty()) " ${jsToString((text ?: "undefined"))} "
        else "")
    }

    fun fromAstNode(astRule: Any?): RuleSet? {
        val declarations: JSArray<Any?> = JSArray<Any?>()
        val nodes: Any? = jsGet(astRule, "declarations")
        var i: Double = 0.0
        val length: Any? = jsGet(nodes, "length")
        while (jsLessThrowing(i, length)) {
            val node: Any? = jsGet(nodes, js(i))
            if (Core_ui_styling_css_selector.isDeclaration(node)) {
                Core_ui_styling_css_selector.appendDeclaration(declarations, node)
            }
            i += 1.0
        }
        val selectors: Any? =
            jsCallMethod(
                jsGet(astRule, "selectors"),
                "map",
                { __v0: Any? -> Core_ui_styling_css_selector.createSelector((__v0 as? String)) },
            )
        return RuleSet(
            ((if (jsIsNullish(selectors)) null
            else jsArrayFrom(selectors) { jsCastCarried(it, SelectorCore::class.java) })
                ?: JSArray<SelectorCore>()),
            declarations,
        )
    }

    fun appendDeclaration(declarations: JSArray<Any?>?, decl: Any?) {
        val property: Any? =
            (if (
                Core_ui_core_properties_index.isCssVariable(
                    jsConvertedStringOrNull(jsGet(decl, "property"))
                )
            )
                jsGet(decl, "property")
            else jsCallMethod(jsGet(decl, "property"), "toLowerCase"))
        Core_ui_styling_css_selector.pushDeclaration(
            declarations,
            jsConvertedStringOrNull(property),
            Core_ui_styling_css_utils.cleanupImportantFlags(
                jsGet(decl, "value"),
                jsConvertedStringOrNull(jsGet(decl, "property")),
            ),
        )
    }

    fun pushDeclaration(declarations: JSArray<Any?>?, property: String?, value: String?) {
        val expanded: JSArray<Pair<String, Any?>>? =
            Core_ui_core_properties_index._expandCssShorthand(property, value)
        if (jsTruthy(expanded)) {
            var i: Double = 0.0
            val length: Double = (expanded ?: jsCannotRead("length")).length
            while (i < length) {
                (declarations ?: jsCannotRead("push")).push(
                    jsObjectOf(
                        "property" to
                            ((expanded ?: jsCannotRead(js(i))).element(i) ?: jsCannotRead("0"))
                                .first,
                        "value" to
                            ((expanded ?: jsCannotRead(js(i))).element(i) ?: jsCannotRead("1"))
                                .second,
                    )
                )
                i += 1.0
            }
            return
        }
        val pending: JSArray<Pair<String, CssPendingSubstitution>>? =
            Core_ui_core_properties_index._pendingCssShorthandSubstitution(property, value)
        if (jsTruthy(pending)) {
            var i: Double = 0.0
            val length: Double = (pending ?: jsCannotRead("length")).length
            while (i < length) {
                (declarations ?: jsCannotRead("push")).push(
                    jsObjectOf(
                        "property" to
                            ((pending ?: jsCannotRead(js(i))).element(i) ?: jsCannotRead("0"))
                                .first,
                        "value" to
                            ((pending ?: jsCannotRead(js(i))).element(i) ?: jsCannotRead("1"))
                                .second,
                    )
                )
                i += 1.0
            }
            return
        }
        (declarations ?: jsCannotRead("push")).push(
            jsObjectOf("property" to property, "value" to value)
        )
    }

    fun createSimpleSelectorFromAst(ast: Any?): SimpleSelector? {
        if (jsConvertedStringOrNull(jsGet(ast, "type")) == "attribute") {
            if (jsConvertedStringOrNull(jsGet(ast, "name")) == "class") {
                return ClassSelector(jsConvertedStringOrNull(jsGet(ast, "value")))
            }
            if (jsConvertedStringOrNull(jsGet(ast, "name")) == "id") {
                return IdSelector(jsConvertedStringOrNull(jsGet(ast, "value")))
            }
            return AttributeSelector(
                jsConvertedStringOrNull(jsGet(ast, "name")),
                jsConvertedStringOrNull(jsGet(ast, "action")),
                jsConvertedStringOrNull(jsGet(ast, "value")),
                jsTruthy(jsGet(ast, "ignoreCase")),
            )
        }
        if (jsConvertedStringOrNull(jsGet(ast, "type")) == "tag") {
            return TypeSelector(
                jsLowerCase(jsReplace(jsConvertedStringOrEmpty(jsGet(ast, "name")), "-", ""))
            )
        }
        if (jsConvertedStringOrNull(jsGet(ast, "type")) == "pseudo") {
            if (jsConvertedStringOrNull(jsGet(ast, "name")) == "is") {
                return IsFunctionalPseudoClassSelector(
                    jsConvertedStringOrNull(jsGet(ast, "name")),
                    jsGet(ast, "data"),
                )
            }
            if (jsConvertedStringOrNull(jsGet(ast, "name")) == "where") {
                return WhereFunctionalPseudoClassSelector(
                    jsConvertedStringOrNull(jsGet(ast, "name")),
                    jsGet(ast, "data"),
                )
            }
            if (jsConvertedStringOrNull(jsGet(ast, "name")) == "not") {
                return NotFunctionalPseudoClassSelector(
                    jsConvertedStringOrNull(jsGet(ast, "name")),
                    jsGet(ast, "data"),
                )
            }
            return PseudoClassSelector(jsConvertedStringOrNull(jsGet(ast, "name")))
        }
        if (jsConvertedStringOrNull(jsGet(ast, "type")) == "universal") {
            return UniversalSelector()
        }
        return InvalidSelector(
            JSError(jsToString(jsConvertedStringOrNull(jsGet(ast, "type"))))
        )
    }

    fun createSimpleSelectorSequenceFromAst(asts: JSArray<Any?>?): SimpleSelector? {
        if ((asts ?: jsCannotRead("length")).length == 0.0) {
            return InvalidSelector(JSError("Empty simple selector sequence."))
        }
        if ((asts ?: jsCannotRead("length")).length == 1.0) {
            return Core_ui_styling_css_selector.createSimpleSelectorFromAst(
                (asts ?: jsCannotRead("0")).element(0.0)
            )
        }
        val sequenceSelectors: JSArray<SimpleSelector> = JSArray<SimpleSelector>()
        for (ast in ((asts ?: jsObjectRequired()) ?: jsObjectRequired())) {
            val selector: SimpleSelector? =
                Core_ui_styling_css_selector.createSimpleSelectorFromAst(ast)
            if ((selector is InvalidSelector)) {
                return (selector as InvalidSelector)
            }
            sequenceSelectors.push((selector ?: jsObjectRequired()))
        }
        return SimpleSelectorSequence(sequenceSelectors)
    }

    fun createSelectorFromAst(asts: JSArray<Any?>?): Any? {
        val result: Any?
        if ((asts ?: jsCannotRead("length")).length == 0.0) {
            return InvalidSelector(JSError("Empty selector."))
        }
        if ((asts ?: jsCannotRead("length")).length == 1.0) {
            return Core_ui_styling_css_selector.createSimpleSelectorFromAst(
                (asts ?: jsCannotRead("0")).element(0.0)
            )
        }
        val simpleSelectorSequences: JSArray<SimpleSelector> =
            JSArray<SimpleSelector>()
        var sequenceAsts: JSArray<Any?>? = JSArray<Any?>()
        var combinatorCount: Double = 0.0
        for (ast in ((asts ?: jsObjectRequired()) ?: jsObjectRequired())) {
            val combinator: Any? =
                Combinator.jsEnumObject.jsGet(
                    jsToString(jsConvertedStringOrNull(jsGet(ast, "type")))
                )
            if (!jsIsNullish(combinator)) {
                val selector: SimpleSelector? =
                    Core_ui_styling_css_selector.createSimpleSelectorSequenceFromAst(sequenceAsts)
                if ((selector is InvalidSelector)) {
                    return (selector as InvalidSelector)
                }
                (selector ?: jsCannotSet("combinator")).combinator =
                    jsConvertedStringOrNull(combinator)
                simpleSelectorSequences.push((selector ?: jsObjectRequired()))
                combinatorCount += 1.0
                sequenceAsts = JSArray<Any?>()
            } else {
                (sequenceAsts ?: jsCannotRead("push")).push(ast)
            }
        }
        if (combinatorCount > 0.0) {
            if (jsTruthy((sequenceAsts ?: jsCannotRead("length")).length)) {
                val selector: SimpleSelector? =
                    Core_ui_styling_css_selector.createSimpleSelectorSequenceFromAst(sequenceAsts)
                if ((selector is InvalidSelector)) {
                    return (selector as InvalidSelector)
                }
                simpleSelectorSequences.push((selector ?: jsObjectRequired()))
            }
            return ComplexSelector(simpleSelectorSequences)
        }
        return Core_ui_styling_css_selector.createSimpleSelectorSequenceFromAst(
            sequenceAsts
        )
    }

    fun createSelector(sel: String?): Any? {
        try {
            val result: JSArray<JSArray<Any?>>? = Package_css_what_src_parse.parse(sel)
            if (!jsTruthy(result?.length)) {
                return InvalidSelector(JSError("Empty selector"))
            }
            return Core_ui_styling_css_selector.createSelectorFromAst(
                (result ?: jsCannotRead("0")).element(0.0)
            )
        } catch (__e_1: Throwable) {
            val e: Any? = jsCaught(__e_1)
            return InvalidSelector(jsUnchecked<JSError>(jsJavaArgument(e)))
        }
    }

    fun isDeclaration(node: Any?): Boolean {
        return jsStrictEquals(jsGet(node, "type"), "declaration")
    }

    fun matchMediaQueryString(mediaQueryString: Any?, cachedQueries: JSArray<String>?): Boolean {
        if (!jsTruthy(mediaQueryString)) {
            return false
        }
        if (jsTypeof(mediaQueryString) == "string") {
            if (
                (cachedQueries ?: jsCannotRead("includes")).includes(
                    jsConvertedString(mediaQueryString)
                )
            ) {
                return true
            }
            val result: Boolean =
                Core_media_query_list_index.checkIfMediaQueryMatches(
                    jsConvertedString(mediaQueryString)
                )
            if (result) {
                (cachedQueries ?: jsCannotRead("push")).push(
                    jsConvertedString(mediaQueryString)
                )
                return result
            }
            return false
        }
        var i: Double = 0.0
        val length: Double = jsArrayFrom(mediaQueryString) { jsConvertedString(it) }.length
        var __first1 = true
        while (true) {
            if (!__first1) {
                i += 1.0
            }
            __first1 = false
            if (!(i < length)) break
            kotlin.run {
                val mq: String? =
                    jsArrayFrom(mediaQueryString) { jsConvertedString(it) }.element(i)
                if ((cachedQueries ?: jsCannotRead("includes")).includes(mq)) {
                    continue
                }
                if (!Core_media_query_list_index.checkIfMediaQueryMatches(mq)) {
                    return false
                }
                (cachedQueries ?: jsCannotRead("push")).push((mq ?: "undefined"))
            }
        }
        return true
    }

    fun appendSelectorCandidates(
        candidates: JSArray<SelectorCore>?,
        selectors: JSArray<SelectorCore>?,
    ) {
        if (selectors != null && candidates != null) {
            val src = selectors.storage
            val n = src.size
            if (n > 0) {
                val dst = candidates.storage
                var i = 0
                while (i < n) {
                    dst.add(src[i])
                    i++
                }
            }
        }
    }

    fun compareSelectors(a: SelectorCore?, b: SelectorCore?): Double {
        val diffSpec = (a!!.specificity ?: Double.NaN) - (b!!.specificity ?: Double.NaN)
        if (diffSpec != 0.0) return diffSpec
        val diffTier = (a.tier ?: Double.NaN) - (b.tier ?: Double.NaN)
        if (diffTier != 0.0) return diffTier
        return (a.pos ?: Double.NaN) - (b.pos ?: Double.NaN)
    }

    /**
     * Resolve collected candidates against a node, compacting the array in place. `scopedTags`
     * filters out rules registered on behalf of a stylesheet this scope never loaded; pass it only
     * when such rules exist - it costs a lookup per candidate.
     */
    fun matchSelectorCandidates(
        node: Any?,
        candidates: JSArray<SelectorCore>?,
        scopedTags: JSSet<String>? = null,
        layerRanks: JSMap<JSArray<Any?>, JSArray<Double>>? = null,
    ): SelectorsMatch? {
        val list = candidates?.storage
        val length = list?.size ?: 0
        if (length == 0) return CssState.emptyMatch
        val selectorsMatch = SelectorsMatch()
        var matched = 0
        var i = 0
        while (i < length) {
            val selector = list!![i]
            if (scopedTags != null) {
                val scopedTag = selector.ruleset?.scopedTag
                if (!scopedTag.isNullOrEmpty() && !scopedTags.has(scopedTag)) {
                    i++
                    continue
                }
            }
            if (selector.accumulateChanges(node, selectorsMatch)) {
                list[matched++] = selector
            }
            i++
        }
        if (matched == 0 && selectorsMatch.changeMap === Core_ui_styling_css_selector.emptyChangeMap) {
            return CssState.emptyMatch
        }
        if (matched < length) {
            list!!.subList(matched, length).clear()
        }
        if (matched > 1) {
            selectorsMatch.selectors =
                candidates!!.sort(
                    if (layerRanks != null) {
                        { a: SelectorCore?, b: SelectorCore? ->
                            val lr =
                                Core_css_cascade_layer.compareLayerRanks(
                                    layerRanks.get(jsUnchecked<JSArray<Any?>>(a?.ruleset?.layerPath)),
                                    layerRanks.get(jsUnchecked<JSArray<Any?>>(b?.ruleset?.layerPath)),
                                )
                            if (lr != 0.0) lr else Core_ui_styling_css_selector.compareSelectors(a, b)
                        }
                    } else {
                        { a: SelectorCore, b: SelectorCore ->
                            Core_ui_styling_css_selector.compareSelectors(a, b)
                        }
                    }
                )
        } else {
            selectorsMatch.selectors = candidates
        }
        return selectorsMatch
    }

    @JvmField val emptyChangeMap: Any? = JSMap<Any?, Any?>()
    @JvmField
    val CSSHelper: Object_createSelector_SelectorCore_SimpleSelector_InvalidSelecto_18 =
        Object_createSelector_SelectorCore_SimpleSelector_InvalidSelecto_18(
            createSelector = { __r0: String -> Core_ui_styling_css_selector.createSelector(__r0) },
            SelectorCore = SelectorCore::class.java,
            SimpleSelector = SimpleSelector::class.java,
            InvalidSelector = InvalidSelector::class.java,
            UniversalSelector = UniversalSelector::class.java,
            TypeSelector = TypeSelector::class.java,
            ClassSelector = ClassSelector::class.java,
            AttributeSelector = AttributeSelector::class.java,
            PseudoClassSelector = PseudoClassSelector::class.java,
            SimpleSelectorSequence = SimpleSelectorSequence::class.java,
            Selector = Selector,
            RuleSet = RuleSet::class.java,
            SelectorScope = SelectorScope::class.java,
            MediaQuerySelectorScope = MediaQuerySelectorScope::class.java,
            StyleSheetSelectorScope = StyleSheetSelectorScope::class.java,
            fromAstNode = { __r0: Any? ->
                (Core_ui_styling_css_selector.fromAstNode(__r0) ?: jsObjectRequired())
            },
            SelectorsMatch = SelectorsMatch::class.java,
            matchSelectorCandidates = {
                __r0: Any?,
                __r1: JSArray<SelectorCore>,
                __r2: JSSet<String>?,
                __r3: JSMap<JSArray<Any?>, JSArray<Double>>? ->
                (Core_ui_styling_css_selector.matchSelectorCandidates(__r0, __r1, __r2, __r3)
                    ?: jsObjectRequired())
            },
        )

    fun __init() {
        try {
            notifyingAttributes = JSWeakMap<Any?, JSMap<String, Boolean>>()
            jsDecorate(
                SelectorCore::class.java,
                listOf(
                    Core_ui_styling_css_selector.SelectorProperties(
                        Specificity.Universal,
                        Rarity.Universal,
                        org.nativescript.kit.Match.Static,
                    )
                ),
            )
            jsDecorate(
                InvalidSelector::class.java,
                listOf(
                    Core_ui_styling_css_selector.SelectorProperties(
                        Specificity.Invalid,
                        Rarity.Invalid,
                        org.nativescript.kit.Match.Static,
                    )
                ),
            )
            jsDecorate(
                UniversalSelector::class.java,
                listOf(
                    Core_ui_styling_css_selector.SelectorProperties(
                        Specificity.Universal,
                        Rarity.Universal,
                        org.nativescript.kit.Match.Static,
                    )
                ),
            )
            jsDecorate(
                IdSelector::class.java,
                listOf(
                    Core_ui_styling_css_selector.SelectorProperties(
                        Specificity.Id,
                        Rarity.Id,
                        org.nativescript.kit.Match.Static,
                    )
                ),
            )
            jsDecorate(
                TypeSelector::class.java,
                listOf(
                    Core_ui_styling_css_selector.SelectorProperties(
                        Specificity.Type,
                        Rarity.Type,
                        org.nativescript.kit.Match.Static,
                    )
                ),
            )
            jsDecorate(
                ClassSelector::class.java,
                listOf(
                    Core_ui_styling_css_selector.SelectorProperties(
                        Specificity.Class,
                        Rarity.Class,
                        org.nativescript.kit.Match.Static,
                    )
                ),
            )
            jsDecorate(
                AttributeSelector::class.java,
                listOf(
                    Core_ui_styling_css_selector.SelectorProperties(
                        Specificity.Attribute,
                        Rarity.Attribute,
                        org.nativescript.kit.Match.Dynamic,
                    )
                ),
            )
            jsDecorate(
                PseudoClassSelector::class.java,
                listOf(
                    Core_ui_styling_css_selector.SelectorProperties(
                        Specificity.PseudoClass,
                        Rarity.PseudoClass,
                        org.nativescript.kit.Match.Dynamic,
                    )
                ),
            )
            jsDecorate(
                NotFunctionalPseudoClassSelector::class.java,
                listOf(
                    Core_ui_styling_css_selector.FunctionalPseudoClassProperties(
                        Specificity.SelectorListHighest,
                        Rarity.PseudoClass,
                        PseudoClassSelectorList.Regular,
                    )
                ),
            )
            jsDecorate(
                IsFunctionalPseudoClassSelector::class.java,
                listOf(
                    Core_ui_styling_css_selector.FunctionalPseudoClassProperties(
                        Specificity.SelectorListHighest,
                        Rarity.PseudoClass,
                        PseudoClassSelectorList.Forgiving,
                    )
                ),
            )
            jsDecorate(
                WhereFunctionalPseudoClassSelector::class.java,
                listOf(
                    Core_ui_styling_css_selector.FunctionalPseudoClassProperties(
                        Specificity.Zero,
                        Rarity.PseudoClass,
                        PseudoClassSelectorList.Forgiving,
                    )
                ),
            )
        } catch (__e: Throwable) {
            jsReportThrown(__e)
        }
    }
}
