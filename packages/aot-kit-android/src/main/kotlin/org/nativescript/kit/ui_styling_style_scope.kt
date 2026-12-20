// Generated from @nativescript/core by tools/kit: edit core, not this file.
package org.nativescript.kit

import androidx.annotation.UiThread

@UiThread
class CSSSource : JSStringConvertible, JSExpando {
    var _ast: Any?
    var _url: String?
    var _file: String?
    var _source: String?
    var _layer: JSArray<Any?>?
    @JvmField var _selectors: JSArray<RuleSet>? = JSArray<RuleSet>()
    @JvmField var _keyframes: JSArray<Any?>? = JSArray<Any?>()
    @JvmField var layers: JSArray<Any?>? = JSArray<Any?>()

    @JvmOverloads
    constructor(
        _ast: Any?,
        _url: String?,
        _file: String?,
        _source: String?,
        _layer: JSArray<Any?>? = null,
    ) {
        this._ast = _ast
        this._url = _url
        this._file = _file
        this._source = _source
        this._layer = _layer
        this.parse()
    }

    val selectors: JSArray<RuleSet>?
        get() {
            return this._selectors
        }

    val keyframes: JSArray<Any?>?
        get() {
            return this._keyframes
        }

    val source: String
        get() {
            return ((this._source ?: "undefined") ?: "undefined")
        }

    fun load() {
        val file: File? = File.fromPath(this._file)
        this._source = (file ?: jsCannotRead("readTextSync")).readTextSync()
    }

    fun parse() {
        try {
            if (!jsTruthy(this._ast)) {
                if ((this._source.isNullOrEmpty() && !this._file.isNullOrEmpty())) {
                    this.load()
                }
                if (
                    (!this._source.isNullOrEmpty() && this.source != "[object Object]")
                ) {
                    this.parseCSSAst()
                }
            }
            if (jsTruthy(this._ast)) {
                this.createSelectorsAndKeyframes()
            } else {
                this._selectors = JSArray<RuleSet>()
            }
        } catch (__e_1: Throwable) {
            val e: Any? = jsCaught(__e_1)
            if (org.nativescript.kit.Trace.isEnabled()) {
                org.nativescript.kit.Trace.write(
                    "Css styling failed: " + jsToStringDefaultThrowing(e),
                    org.nativescript.kit.Trace.categories.Style,
                    org.nativescript.kit.Trace.messageType.error,
                )
            }
            this._selectors = JSArray<RuleSet>()
        }
    }

    fun parseCSSAst() {
        if (!this._source.isNullOrEmpty()) {
            kotlin.run {
                val cssparser: CSS3Parser = CSS3Parser(this._source)
                val stylesheet: Any? = cssparser.parseAStylesheet()
                val cssNS: CSSNativeScript = CSSNativeScript()
                this._ast = cssNS.parseStylesheet(stylesheet)
            }
        }
    }

    fun createSelectorsAndKeyframes() {
        if (jsTruthy(this._ast)) {
            val nodes: Any? = jsGet(jsGet(this._ast, "stylesheet"), "rules")
            val rulesets: JSArray<RuleSet> = JSArray<RuleSet>()
            val keyframes: JSArray<Any?> = JSArray<Any?>()
            Core_ui_styling_style_scope._populateRules(
                (if (jsIsNullish(nodes)) null else jsArrayFrom(nodes) { it }),
                rulesets,
                keyframes,
                null,
                this._layer,
                this.layers,
            )
            if ((jsTruthy(rulesets) && jsTruthy(rulesets.length))) {
                rulesets.forEach({ rule: RuleSet? ->
                    jsSet(
                        rule,
                        Core_ui_styling_style_scope.animationsSymbol.key,
                        CssAnimationParser.keyframeAnimationsFromCSSDeclarations(
                            (rule ?: jsCannotRead("declarations")).declarations
                        ),
                    )
                    if (
                        (jsTruthy(jsGet(rule, Core_ui_styling_style_scope.animationsSymbol.key)) &&
                            ((rule ?: jsCannotRead("declarations")).declarations
                                    ?: jsCannotRead("some"))
                                .some({ declaration: Any? ->
                                    Core_ui_styling_style_scope
                                        .isAnimationDeclaration(declaration) &&
                                        Core_ui_core_properties_index.isCssVariableExpression(
                                            jsConvertedStringOrNull(jsGet(declaration, "value"))
                                        )
                                }))
                    ) {
                        jsSet(
                            rule,
                            Core_ui_styling_style_scope.animationVariablesSymbol.key,
                            true,
                        )
                    }
                })
            }
            this._selectors = rulesets
            this._keyframes = keyframes
        }
    }

    override fun toString(): String {
        return kotlin.run {
            val __v_1 = kotlin.run {
                val __v_2 = this._file
                if (jsTruthy(__v_2)) __v_2 else (this._url ?: "undefined")
            }
            if (jsTruthy(__v_1)) __v_1 else "(in-memory)"
        }
    }

    override var jsExpando: JSObject? = null
    override val jsKeys: List<String>
        get() =
            ArrayList<String>(12).also { __k ->
                if (_ast != null) __k.add("_ast")
                if (_url != null) __k.add("_url")
                if (_file != null) __k.add("_file")
                if (_source != null) __k.add("_source")
                if (_layer != null) __k.add("_layer")
                if (_selectors != null) __k.add("_selectors")
                if (_keyframes != null) __k.add("_keyframes")
                if (layers != null) __k.add("layers")
                jsExpando?.let { __k.addAll(it.jsKeys) }
            }

    override val jsClassName: String?
        get() = "CSSSource"

    override fun jsGet(key: String): Any? =
        when (key) {
            "_ast" -> this._ast
            "_url" -> this._url
            "_file" -> this._file
            "_source" -> this._source
            "_layer" -> this._layer
            "_selectors" -> this._selectors
            "_keyframes" -> this._keyframes
            "layers" -> this.layers
            "selectors" -> this.selectors
            "keyframes" -> this.keyframes
            "source" -> this.source
            "load" ->
                jsFunction {
                    this.load()
                    null
                }
            "parse" ->
                jsFunction {
                    this.parse()
                    null
                }
            "parseCSSAst" ->
                jsFunction {
                    this.parseCSSAst()
                    null
                }
            "createSelectorsAndKeyframes" ->
                jsFunction {
                    this.createSelectorsAndKeyframes()
                    null
                }
            else -> jsExpandoGet(this, key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "_ast" -> this._ast = value
            "_url" -> this._url = jsConvertedStringOrNull(value, "_url")
            "_file" -> this._file = jsConvertedStringOrNull(value, "_file")
            "_source" -> this._source = jsConvertedStringOrNull(value, "_source")
            "_layer" -> this._layer = (if (jsIsNullish(value)) null else jsArrayFrom(value) { it })
            "_selectors" ->
                this._selectors =
                    (if (jsIsNullish(value)) null
                    else jsArrayFrom(value) { jsCastCarried(it, RuleSet::class.java) })
            "_keyframes" ->
                this._keyframes = (if (jsIsNullish(value)) null else jsArrayFrom(value) { it })
            "layers" -> this.layers = (if (jsIsNullish(value)) null else jsArrayFrom(value) { it })
            else -> jsExpandoSet(this, key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "selectors",
            "keyframes",
            "source",
            "load",
            "parse",
            "parseCSSAst",
            "createSelectorsAndKeyframes" -> true
            else -> false
        }

    companion object {
        fun fromDetect(
            cssOrAst: Any?,
            fileName: String? = null,
            layer: JSArray<Any?>? = null,
        ): CSSSource? {
            var cssOrAst: Any? = cssOrAst
            if (jsTypeof(cssOrAst) == "string") {
                return CSSSource.fromSource(
                    jsConvertedString(cssOrAst),
                    fileName,
                    layer,
                )
            } else if (jsTypeof(cssOrAst) == "object") {
                if (jsTruthy(jsGet(cssOrAst, "default"))) {
                    cssOrAst = jsGet(cssOrAst, "default")
                }
                if (
                    ((jsStrictEquals(jsGet(cssOrAst, "type"), "stylesheet") &&
                        jsTruthy(jsGet(cssOrAst, "stylesheet"))) &&
                        jsTruthy(jsGet(jsGet(cssOrAst, "stylesheet"), "rules")))
                ) {
                    return CSSSource.fromAST(cssOrAst, fileName, layer)
                }
            }
            return CSSSource.fromSource(
                jsConvertedStringOrNull(jsCallMethod(cssOrAst, "toString")),
                fileName,
                layer,
            )
        }

        fun fromURI(uri: String?, layer: JSArray<Any?>? = null): CSSSource? {
            val appRelativeUri: String = CSSSource.pathRelativeToApp(uri)
            val sanitizedModuleName: String =
                Core_utils_common.sanitizeModuleName(appRelativeUri)
            val resolvedModuleName: String? =
                Core_module_name_resolver_index.resolveModuleName(sanitizedModuleName, "css")
            try {
                val cssOrAst: Any? =
                    jsCallMethod(jsGlobalThis, "loadModule", resolvedModuleName, true)
                if (jsTruthy(cssOrAst)) {
                    return CSSSource.fromDetect(cssOrAst, resolvedModuleName, layer)
                }
            } catch (__e_1: Throwable) {
                val e: Any? = jsCaught(__e_1)
                if (org.nativescript.kit.Trace.isEnabled()) {
                    org.nativescript.kit.Trace.write(
                        "Could not load CSS from ${jsToString((uri ?: "undefined"))}: ${jsToStringThrowing(e)}",
                        org.nativescript.kit.Trace.categories.Error,
                        org.nativescript.kit.Trace.messageType.warn,
                    )
                }
            }
            return CSSSource.fromFile(appRelativeUri, layer)
        }

        fun pathRelativeToApp(uri: String?): String {
            if (
                !jsStartsWith(
                    ((uri ?: jsCannotRead("startsWith")) ?: jsCannotRead("startsWith")),
                    "/",
                )
            ) {
                return ((uri ?: "undefined") ?: "undefined")
            }
            val appPath: String =
                (org.nativescript.kit.knownFolders.currentApp() ?: jsCannotRead("path")).path
            if (
                !jsStartsWith(
                    ((uri ?: jsCannotRead("startsWith")) ?: jsCannotRead("startsWith")),
                    appPath,
                )
            ) {
                org.nativescript.kit.Trace.write(
                    "${jsToString((uri ?: "undefined"))} does not start with ${appPath}",
                    org.nativescript.kit.Trace.categories.Error,
                    org.nativescript.kit.Trace.messageType.error,
                )
                return ((uri ?: "undefined") ?: "undefined")
            }
            val relativeUri: String =
                ".${jsSubstring(((uri ?: jsCannotRead("substring")) ?: jsCannotRead("substring")), appPath.length.toDouble())}"
            return relativeUri
        }

        fun fromFile(url: String?, layer: JSArray<Any?>? = null): CSSSource? {
            val cssFileUrl: String =
                jsReplace(
                    ((url ?: jsCannotRead("replace")) ?: jsCannotRead("replace")),
                    jsRegExpLiteral("\\..\\w+\$", ""),
                    ".css",
                )
            if (cssFileUrl != url) {
                val cssFile: String = CSSSource.resolveCSSPathFromURL(cssFileUrl)
                if (!cssFile.isNullOrEmpty()) {
                    return CSSSource(null, url, cssFile, null, layer)
                }
            }
            val file: String = CSSSource.resolveCSSPathFromURL(url)
            return CSSSource(null, url, file, null, layer)
        }

        fun fromFileImport(
            url: String?,
            importSource: String?,
            layer: JSArray<Any?>? = null,
        ): CSSSource? {
            val file: String = CSSSource.resolveCSSPathFromURL(url, importSource)
            return CSSSource(null, url, file, null, layer)
        }

        fun resolveCSSPathFromURL(url: String?, importSource: String? = null): String {
            val app: String =
                (org.nativescript.kit.knownFolders.currentApp() ?: jsCannotRead("path")).path
            val file: String =
                Core_ui_styling_style_scope.resolveFileNameFromUrl(
                    url,
                    app,
                    { __s0: String? -> File.exists(__s0) },
                    importSource,
                )
            return file
        }

        fun fromSource(
            source: String?,
            url: String? = null,
            layer: JSArray<Any?>? = null,
        ): CSSSource? {
            return CSSSource(null, url, null, source, layer)
        }

        fun fromAST(ast: Any?, url: String? = null, layer: JSArray<Any?>? = null): CSSSource? {
            return CSSSource(ast, url, null, null, layer)
        }
    }
}

@UiThread
open class CssState : JSStringConvertible, JSExpando, JSKeysMade {
    var jsMadeBits0: Long = 0L

    fun jsMadeNote0(bit: Long, key: String) {
        if ((jsMadeBits0 and bit) == 0L) {
            jsMadeBits0 = jsMadeBits0 or bit
            jsMadeNote(this, key)
        }
    }

    override var jsMade: MutableList<String>? = null
    open var viewRef: JSWeakRef<ViewBase>? = null
    @get:JvmName("__get__onDynamicStateChangeHandler")
    @set:JvmName("__set__onDynamicStateChangeHandler")
    var _onDynamicStateChangeHandler: (() -> Unit)? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 0, "_onDynamicStateChangeHandler")
        }

    private var __own__appliedChangeMap: Any? = null
    private var __own__appliedChangeMap_set = false
    open var _appliedChangeMap: Any?
        get() =
            if (__own__appliedChangeMap_set) __own__appliedChangeMap
            else JSPrototypes.value(this.javaClass, "_appliedChangeMap", this)
        set(value) {
            __own__appliedChangeMap = value
            __own__appliedChangeMap_set = true
            jsMadeNote0(1L shl 1, "_appliedChangeMap")
        }

    @JvmField var _appliedPropertyValues: JSRecord<Any?>? = CssState.emptyPropertyBag
    @JvmField var _appliedLocalValueVersion: Double = -1.0
    private var __own__appliedAnimations: JSArray<KeyframeAnimation>? = null
    private var __own__appliedAnimations_set = false
    open var _appliedAnimations: JSArray<KeyframeAnimation>?
        get() =
            if (__own__appliedAnimations_set) __own__appliedAnimations
            else
                jsUnlessNullish(JSPrototypes.value(this.javaClass, "_appliedAnimations", this)) {
                    jsArrayFrom(it) { jsCastCarried(it, KeyframeAnimation::class.java) }
                }
        set(value) {
            __own__appliedAnimations = value
            __own__appliedAnimations_set = true
            jsMadeNote0(1L shl 2, "_appliedAnimations")
        }

    @get:JvmName("__get__appliedSelectorsVersion")
    @set:JvmName("__set__appliedSelectorsVersion")
    var _appliedSelectorsVersion: Double? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 3, "_appliedSelectorsVersion")
        }

    @get:JvmName("__get__match")
    @set:JvmName("__set__match")
    var _match: SelectorsMatch? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 4, "_match")
        }

    @get:JvmName("__get__matchInvalid")
    @set:JvmName("__set__matchInvalid")
    var _matchInvalid: Boolean? = true
        set(value) {
            field = value
            jsMadeNote0(1L shl 5, "_matchInvalid")
        }

    @get:JvmName("__get__playsKeyframeAnimations")
    @set:JvmName("__set__playsKeyframeAnimations")
    var _playsKeyframeAnimations: Boolean? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 6, "_playsKeyframeAnimations")
        }

    constructor(viewRef: JSWeakRef<ViewBase>?) {
        this.viewRef = viewRef
        this._onDynamicStateChangeHandler = {
            this.updateDynamicState()
        }
    }

    /**
     * Called when a change had occurred that may invalidate the statically matching selectors
     * (class, id, ancestor selectors). As a result, at some point in time, the selectors matched
     * have to be requerried from the style scope and applied to the view.
     */
    open fun onChange() {
        val view: ViewBase? = (this.viewRef ?: jsCannotRead("get")).get()
        if ((jsTruthy(view) && (view ?: jsCannotRead("isLoaded")).isLoaded)) {
            this.updateMatch()
            if (
                !Core_ui_styling_style_scope.changeMapsEqual(
                    this._appliedChangeMap,
                    (this._match ?: jsCannotRead("changeMap")).changeMap,
                )
            ) {
                this.unsubscribeFromDynamicUpdates()
                this.subscribeForDynamicUpdates()
            }
            this.updateDynamicState()
        } else {
            this._matchInvalid = true
        }
    }

    /** Checks whether style scope and CSS state selectors are in sync. */
    open fun isSelectorsLatestVersionApplied(): Boolean {
        val view: ViewBase? = (this.viewRef ?: jsCannotRead("get")).get()
        if (!jsTruthy(view)) {
            org.nativescript.kit.Trace.write(
                "isSelectorsLatestVersionApplied returns default value \"false\" because \"this.viewRef\" cleared.",
                org.nativescript.kit.Trace.categories.Style,
                org.nativescript.kit.Trace.messageType.warn,
            )
            return false
        }
        return (((this.viewRef ?: jsCannotRead("get")).get()
                    ?: jsCannotRead("_styleScope"))
                ._styleScope ?: jsCannotRead("getSelectorsVersion"))
            .getSelectorsVersion() == this._appliedSelectorsVersion
    }

    /**
     * The value the cascade last resolved for a longhand, `undefined` if it resolved none. Recorded
     * even while a local value suppresses the write.
     */
    open fun _getAppliedPropertyValue(property: String?): Any? {
        return (this._appliedPropertyValues
            ?: jsCannotRead(jsToString((property ?: "undefined"))))[
            jsToString((property ?: "undefined"))]
    }

    open fun onLoaded() {
        if (jsTruthy(this._matchInvalid)) {
            this.updateMatch()
        }
        this.subscribeForDynamicUpdates()
        this.updateDynamicState()
    }

    open fun onUnloaded() {
        this.unsubscribeFromDynamicUpdates()
        this.stopKeyframeAnimations()
    }

    open fun updateMatch() {
        val view: ViewBase? = (this.viewRef ?: jsCannotRead("get")).get()
        if (
            (jsTruthy(view) && jsTruthy((view ?: jsCannotRead("_styleScope"))._styleScope))
        ) {
            this._match =
                (((view ?: jsCannotRead("_styleScope"))._styleScope
                        ?: jsCannotRead("matchSelectors"))
                    .matchSelectors(view) ?: CssState.emptyMatch)
            this._appliedSelectorsVersion =
                ((view ?: jsCannotRead("_styleScope"))._styleScope
                        ?: jsCannotRead("getSelectorsVersion"))
                    .getSelectorsVersion()
        } else {
            this._match = CssState.emptyMatch
        }
        this._matchInvalid = false
    }

    open fun updateDynamicState() {
        val view: ViewBase? = (this.viewRef ?: jsCannotRead("get")).get()
        if (view == null) {
            org.nativescript.kit.Trace.write(
                "updateDynamicState not executed to view because \".viewRef\" is cleared",
                org.nativescript.kit.Trace.categories.Style,
                org.nativescript.kit.Trace.messageType.warn,
            )
            return
        }
        val selectors: JSArray<SelectorCore>? = this._match?.selectors
        val selList = selectors?.storage
        val selCount = selList?.size ?: 0
        if (selCount == 0) {
            val oldProps = this._appliedPropertyValues
            val style = view.style
            if (
                !jsTruthy(this._playsKeyframeAnimations) &&
                    (oldProps == null || oldProps === CssState.emptyPropertyBag || oldProps.obj.isEmpty) &&
                    style?._localCssExpressions == null
            ) {
                style?.resetScopedCssVariables()
                this._appliedLocalValueVersion = style?._localValueVersion ?: Double.NaN
                return
            }
            view._suspendNativeUpdates(SuspendType.Incremental)
            try {
                this.stopKeyframeAnimations()
                this.setPropertyValues(selectors)
            } finally {
                view._resumeNativeUpdates(SuspendType.Incremental)
            }
            return
        }
        var hasDynamic = false
        var di = 0
        while (di < selCount) {
            if (selList!![di].dynamic == true) {
                hasDynamic = true
                break
            }
            di++
        }
        val matchingSelectors: JSArray<SelectorCore>
        if (!hasDynamic) {
            matchingSelectors = selectors!!
        } else {
            matchingSelectors = JSArray<SelectorCore>()
            val dst = matchingSelectors.storage
            var i = 0
            while (i < selCount) {
                val sel = selList!![i]
                if (sel.dynamic != true || sel.match(view)) {
                    dst.add(sel)
                }
                i++
            }
        }
        view._suspendNativeUpdates(SuspendType.Incremental)
        try {
            this.stopKeyframeAnimations()
            this.setPropertyValues(matchingSelectors)
            this.playKeyframeAnimations(matchingSelectors)
        } finally {
            view._resumeNativeUpdates(SuspendType.Incremental)
        }
    }

    open fun playKeyframeAnimations(matchingSelectors: JSArray<SelectorCore>?) {
        val list = matchingSelectors?.storage
        val n = list?.size ?: 0
        if (n == 0) {
            this._playsKeyframeAnimations = false
            return
        }
        val animKey = Core_ui_styling_style_scope.animationsSymbol.key
        var anyAnim = false
        var k = 0
        while (k < n) {
            val rs = list!![k].ruleset
            if (rs != null && rs.jsExpando?.getDirect(animKey) != null) {
                anyAnim = true
                break
            }
            k++
        }
        if (!anyAnim) {
            this._playsKeyframeAnimations = false
            return
        }
        val animations: JSArray<KeyframeAnimation> = JSArray<KeyframeAnimation>()
        var i = 0
        while (i < n) {
            val ruleset: RuleSet? = list!![i].ruleset
            var ruleAnimations: JSArray<KeyframeAnimationInfo>? =
                jsUnlessNullish(ruleset?.jsExpando?.getDirect(animKey)) {
                    jsArrayFrom(it) { jsCastCarried(it, KeyframeAnimationInfo::class.java) }
                }
            if (
                ruleAnimations != null &&
                    jsTruthy(
                        ruleset?.jsExpando?.getDirect(
                            Core_ui_styling_style_scope.animationVariablesSymbol.key
                        )
                    )
            ) {
                ruleAnimations = this.resolveAnimationVariables(ruleset)
            }
            if (ruleAnimations != null) {
                for (item in ruleAnimations) {
                    var animationInfo: KeyframeAnimationInfo? = item
                    if (
                        jsTruthy(
                            jsGet(
                                animationInfo,
                                Core_ui_styling_style_scope.keyframeVariablesSymbol.key,
                            )
                        )
                    ) {
                        animationInfo = this.resolveKeyframeVariables(animationInfo)
                    }
                    val animation: KeyframeAnimation? =
                        KeyframeAnimation.keyframeAnimationFromInfo(animationInfo)
                    if (animation != null) {
                        animations.push(animation)
                    }
                }
            }
            i++
        }
        if (
            (kotlin.run {
                val __assigned1: Boolean = animations.length > 0.0
                this._playsKeyframeAnimations = __assigned1
                __assigned1
            })
        ) {
            val view: ViewBase? = (this.viewRef ?: jsCannotRead("get")).get()
            if (!jsTruthy(view)) {
                org.nativescript.kit.Trace.write(
                    "KeyframeAnimations cannot play because \".viewRef\" is cleared",
                    org.nativescript.kit.Trace.categories.Animation,
                    org.nativescript.kit.Trace.messageType.warn,
                )
                return
            }
            animations.map({ animation: KeyframeAnimation? ->
                ((animation ?: jsCannotRead("play")).play((view as? View))
                    ?: jsObjectRequired())
            })
            jsFreeze(animations)
            this._appliedAnimations = animations
        }
    }

    open fun resolveAnimationVariables(ruleset: RuleSet?): JSArray<KeyframeAnimationInfo>? {
        val view: ViewBase? = (this.viewRef ?: jsCannotRead("get")).get()
        val scope: StyleScope? = view?._styleScope
        if (!jsTruthy(scope)) {
            return null
        }
        val declarations: JSArray<Any?>? =
            ((ruleset ?: jsCannotRead("declarations")).declarations ?: jsCannotRead("filter"))
                .filter(Core_ui_styling_style_scope::isAnimationDeclaration)
                .map(
                    fun(__p0: Any?): Any? {
                        jsDestructurable(__p0, "property")
                        val property: String = jsConvertedString(jsGet(__p0, "property"))
                        val value: Any? = jsGet(__p0, "value")
                        return (jsObjectOf(
                            "property" to property,
                            "value" to
                                Core_ui_core_properties_index._evaluateCssVariableExpression(
                                    view,
                                    property,
                                    jsConvertedStringOrNull(value),
                                ),
                        ))
                    }
                )
        val animations: JSArray<KeyframeAnimationInfo>? =
            CssAnimationParser.keyframeAnimationsFromCSSDeclarations(declarations)
        if (jsTruthy(animations)) {
            for (animation in
                ((animations ?: jsObjectRequired()) ?: jsObjectRequired())) {
                (scope ?: jsCannotRead("_applyKeyframes"))._applyKeyframes(animation)
            }
        }
        return animations
    }

    open fun resolveKeyframeVariables(animation: KeyframeAnimationInfo?): KeyframeAnimationInfo? {
        val view: ViewBase? = (this.viewRef ?: jsCannotRead("get")).get()
        val resolved: KeyframeAnimationInfo? =
            jsCastCarried(
                jsAssign(KeyframeAnimationInfo(), animation),
                KeyframeAnimationInfo::class.java,
            )
        (resolved ?: jsCannotSet("keyframes")).keyframes =
            (if (jsTruthy(view))
                Core_ui_styling_style_scope.keyframesArrayFromCSS(
                    jsGet(animation, Core_ui_styling_style_scope.keyframeVariablesSymbol.key),
                    view,
                )
            else null)
        return resolved
    }

    open fun stopKeyframeAnimations() {
        if (!jsTruthy(this._playsKeyframeAnimations)) {
            return
        }
        (this._appliedAnimations ?: jsCannotRead("filter"))
            .filter({ animation: KeyframeAnimation? ->
                (animation ?: jsCannotRead("isPlaying")).isPlaying
            })
            .forEach({ animation: KeyframeAnimation? ->
                (animation ?: jsCannotRead("cancel")).cancel()
            })
        this._appliedAnimations = CssState.emptyAnimationArray
        val view: ViewBase? = (this.viewRef ?: jsCannotRead("get")).get()
        if (jsTruthy(view)) {
            jsSet(
                (view ?: jsCannotRead("style")).style,
                "keyframe:rotate",
                Core_ui_core_properties_property_shared.unsetValue,
            )
            jsSet(
                (view ?: jsCannotRead("style")).style,
                "keyframe:rotateX",
                Core_ui_core_properties_property_shared.unsetValue,
            )
            jsSet(
                (view ?: jsCannotRead("style")).style,
                "keyframe:rotateY",
                Core_ui_core_properties_property_shared.unsetValue,
            )
            jsSet(
                (view ?: jsCannotRead("style")).style,
                "keyframe:scaleX",
                Core_ui_core_properties_property_shared.unsetValue,
            )
            jsSet(
                (view ?: jsCannotRead("style")).style,
                "keyframe:scaleY",
                Core_ui_core_properties_property_shared.unsetValue,
            )
            jsSet(
                (view ?: jsCannotRead("style")).style,
                "keyframe:translateX",
                Core_ui_core_properties_property_shared.unsetValue,
            )
            jsSet(
                (view ?: jsCannotRead("style")).style,
                "keyframe:translateY",
                Core_ui_core_properties_property_shared.unsetValue,
            )
            jsSet(
                (view ?: jsCannotRead("style")).style,
                "keyframe:backgroundColor",
                Core_ui_core_properties_property_shared.unsetValue,
            )
            jsSet(
                (view ?: jsCannotRead("style")).style,
                "keyframe:opacity",
                Core_ui_core_properties_property_shared.unsetValue,
            )
        } else {
            org.nativescript.kit.Trace.write(
                "KeyframeAnimations cannot be stopped because \".viewRef\" is cleared",
                org.nativescript.kit.Trace.categories.Animation,
                org.nativescript.kit.Trace.messageType.warn,
            )
        }
        this._playsKeyframeAnimations = false
    }

    /**
     * Calculate the difference between the previously applied property values, and the new set of
     * property values that have to be applied for the provided selectors. Apply the values and
     * ensure each property setter is called at most once to avoid excessive change notifications.
     *
     * @param matchingSelectors
     */
    open fun setPropertyValues(matchingSelectors: JSArray<SelectorCore>?) {
        val view: ViewBase? = (this.viewRef ?: jsCannotRead("get")).get()
        if (view == null) {
            org.nativescript.kit.Trace.write(
                "${jsToString(matchingSelectors)} not set to view's property because \".viewRef\" is cleared",
                org.nativescript.kit.Trace.categories.Style,
                org.nativescript.kit.Trace.messageType.warn,
            )
            return
        }
        val style: Style = view.style ?: jsCannotRead("style")
        val selList = matchingSelectors?.storage
        val selLen = selList?.size ?: 0
        val oldProperties: JSRecord<Any?>? = this._appliedPropertyValues
        if (
            selLen == 0 &&
                (oldProperties == null || oldProperties === CssState.emptyPropertyBag || oldProperties.obj.isEmpty) &&
                style._localCssExpressions == null
        ) {
            style.resetScopedCssVariables()
            this._appliedPropertyValues = CssState.emptyPropertyBag
            this._appliedLocalValueVersion = style._localValueVersion ?: Double.NaN
            return
        }
        val newPropertyValues: JSRecord<Any?> =
            if (selLen == 0) CssState.emptyPropertyBag!! else JSRecord<Any?>()
        var i = 0
        while (i < selLen) {
            val ruleset: RuleSet = selList!![i].ruleset ?: jsCannotRead("ruleset")
            if (ruleset.shorthandsVersion != Core_ui_core_properties_index.cssShorthandsVersion) {
                ruleset.expandLateShorthands()
            }
            val decls = ruleset.declarations?.storage
            if (decls != null) {
                var j = 0
                val count = decls.size
                while (j < count) {
                    val decl = decls[j]
                    val propKey =
                        if (decl is JSObject) decl.getDirect("property") as? String ?: jsToString(decl["property"])
                        else jsToString(jsConvertedStringOrNull(jsGet(decl, "property")))
                    val propVal =
                        if (decl is JSObject) decl.getDirect("value")
                        else jsGet(decl, "value")
                    newPropertyValues[propKey] = propVal
                    j++
                }
            }
            i++
        }
        val localValueVersion: Double? = style._localValueVersion
        val verifyApplied: Boolean = localValueVersion != this._appliedLocalValueVersion
        style.resetScopedCssVariables()
        var valuesToApply: JSRecord<Any?>? = null
        var cssExpsProperties: JSRecord<String>? = null
        var pendingProperties: JSRecord<CssPendingSubstitution>? = null
        val oldNotEmpty = oldProperties != null && !oldProperties.obj.isEmpty
        if (!newPropertyValues.obj.isEmpty) {
            for (property in ArrayList(newPropertyValues.obj.namedKeys)) {
                val value: Any? = newPropertyValues.obj.getDirect(property)
                if (value is CssPendingSubstitution) {
                    if (pendingProperties == null) pendingProperties = JSRecord<CssPendingSubstitution>()
                    pendingProperties[property] = value
                    continue
                }
                if (value is String && (value.contains("var(--") || value.contains("calc("))) {
                    if (cssExpsProperties == null) cssExpsProperties = JSRecord<String>()
                    cssExpsProperties[property] = value
                    continue
                }
                val hadOldValue: Boolean = oldNotEmpty && oldProperties!!.obj.hasDirect(property)
                val unchanged: Boolean =
                    hadOldValue &&
                        jsStrictEquals(oldProperties!!.obj.getDirect(property), value) &&
                        (!verifyApplied ||
                            Core_ui_core_properties_index._isCssValueStillApplied(
                                style,
                                property,
                                value,
                            ))
                if (hadOldValue) {
                    oldProperties!!.delete(property)
                }
                if (Core_ui_core_properties_index.isCssVariable(property)) {
                    style.setScopedCssVariable(property, jsConvertedStringOrNull(value))
                    newPropertyValues.delete(property)
                    continue
                }
                if (unchanged) {
                    continue
                }
                if (valuesToApply == null) valuesToApply = JSRecord<Any?>()
                valuesToApply[property] = value
            }
        }
        if (cssExpsProperties != null) {
            Core_ui_styling_style_scope.settleCssVariables(view, cssExpsProperties)
            for (property in jsKeysOf(cssExpsProperties)) {
                val hadOldValue: Boolean = oldNotEmpty && oldProperties!!.obj.hasDirect(property)
                val oldValue: Any? =
                    if (hadOldValue) oldProperties!!.obj.getDirect(property) else null
                if (hadOldValue) {
                    oldProperties!!.delete(property)
                }
                if (Core_ui_core_properties_index.isCssVariable(property)) {
                    newPropertyValues.delete(property)
                    continue
                }
                val value: Any? =
                    Core_ui_core_properties_index._evaluateCssExpressions(
                        view,
                        property,
                        cssExpsProperties[property],
                    )
                if (jsStrictEquals(value, Core_ui_core_properties_property_shared.unsetValue)) {
                    newPropertyValues.delete(property)
                } else {
                    newPropertyValues[property] = value
                }
                if (
                    hadOldValue &&
                        jsStrictEquals(oldValue, value) &&
                        (!verifyApplied ||
                            Core_ui_core_properties_index._isCssValueStillApplied(
                                style,
                                property,
                                value,
                            ))
                ) {
                    continue
                }
                if (valuesToApply == null) valuesToApply = JSRecord<Any?>()
                valuesToApply[property] = value
            }
        }
        if (pendingProperties != null) {
            var resolvedShorthands: JSMap<CssPendingSubstitution, JSRecord<Any?>>? = null
            for (property in jsKeysOf(pendingProperties)) {
                val pending: CssPendingSubstitution? = pendingProperties[property]
                if (resolvedShorthands == null) {
                    resolvedShorthands = JSMap<CssPendingSubstitution, JSRecord<Any?>>()
                }
                var resolved: JSRecord<Any?>? =
                    resolvedShorthands.get(jsUnchecked<CssPendingSubstitution>(pending))
                if (resolved == null) {
                    resolved =
                        Core_ui_core_properties_index._expandPendingCssShorthand(view, pending)
                    resolvedShorthands.set(
                        jsUnchecked<CssPendingSubstitution>(pending),
                        jsUnchecked<JSRecord<Any?>>(resolved),
                    )
                }
                val value: Any? =
                    if (jsHasKey(resolved, property)) resolved!![property]
                    else Core_ui_core_properties_property_shared.unsetValue
                val hadOldValue: Boolean = oldNotEmpty && oldProperties!!.obj.hasDirect(property)
                val oldValue: Any? =
                    if (hadOldValue) oldProperties!!.obj.getDirect(property) else null
                if (hadOldValue) {
                    oldProperties!!.delete(property)
                }
                if (jsStrictEquals(value, Core_ui_core_properties_property_shared.unsetValue)) {
                    newPropertyValues.delete(property)
                } else {
                    newPropertyValues[property] = value
                }
                if (
                    hadOldValue &&
                        jsStrictEquals(oldValue, value) &&
                        (!verifyApplied ||
                            Core_ui_core_properties_index._isCssValueStillApplied(
                                style,
                                property,
                                value,
                            ))
                ) {
                    continue
                }
                if (valuesToApply == null) valuesToApply = JSRecord<Any?>()
                valuesToApply[property] = value
            }
        }
        if (oldNotEmpty && !oldProperties!!.obj.isEmpty) {
            for (property in ArrayList(oldProperties.obj.namedKeys)) {
                if (CssState.isStylePropertyCached(style, property)) {
                    jsSet(
                        style,
                        CssState.cssSetterName(property),
                        Core_ui_core_properties_property_shared.unsetValue,
                    )
                } else {
                    jsSet(
                        view,
                        CssState.camelCaseCached(property),
                        Core_ui_core_properties_property_shared.unsetValue,
                    )
                }
            }
        }
        if (valuesToApply != null && !valuesToApply.obj.isEmpty) {
            val applyKeys = valuesToApply.obj.namedKeys
            var ai = 0
            val an = applyKeys.size
            while (ai < an) {
                val property = applyKeys[ai]
                val value: Any? = valuesToApply.obj.getDirect(property)
                val inStyle: Boolean = CssState.isStylePropertyCached(style, property)
                val camelCasedProperty: String? =
                    if (inStyle) null else CssState.camelCaseCached(property)
                try {
                    if (inStyle) {
                        jsSet(style, CssState.cssSetterName(property), value)
                    } else {
                        jsSet(view, camelCasedProperty!!, value)
                    }
                } catch (__e_1: Throwable) {
                    val e: Any? = jsCaught(__e_1)
                    org.nativescript.kit.Trace.write(
                        "Failed to apply property [${property}] with value [${jsToStringThrowing(value)}] to ${jsToStringThrowing(view)}. ${jsToStringThrowing(jsGet(e, "stack"))}",
                        org.nativescript.kit.Trace.categories.Error,
                        org.nativescript.kit.Trace.messageType.error,
                    )
                    newPropertyValues.delete(property)
                    try {
                        if (inStyle) {
                            jsSet(
                                style,
                                CssState.cssSetterName(property),
                                Core_ui_core_properties_property_shared.unsetValue,
                            )
                        } else {
                            jsSet(
                                view,
                                camelCasedProperty!!,
                                Core_ui_core_properties_property_shared.unsetValue,
                            )
                        }
                    } catch (__e_2: Throwable) {
                        val e2: Any? = jsCaught(__e_2)
                        org.nativescript.kit.Trace.write(
                            "Failed to unset property [${property}] on ${jsToStringThrowing(view)}. ${jsToStringThrowing(jsGet(e2, "stack"))}",
                            org.nativescript.kit.Trace.categories.Error,
                            org.nativescript.kit.Trace.messageType.error,
                        )
                    }
                }
                ai++
            }
        }
        this._appliedPropertyValues = newPropertyValues
        this._appliedLocalValueVersion = style._localValueVersion ?: Double.NaN
        if (style._localCssExpressions != null) {
            Core_ui_core_properties_index._reevaluateLocalCssExpressions(view)
        }
    }

    open fun subscribeForDynamicUpdates() {
        val changeMap: Any? = (this._match ?: jsCannotRead("changeMap")).changeMap
        if (
            changeMap === CssState.emptyChangeMap ||
                (changeMap is JSMap<*, *> && changeMap.size == 0.0)
        ) {
            this._appliedChangeMap = changeMap
            return
        }
        jsCallMethod(
            changeMap,
            "forEach",
            { changes: Any?, view: ViewBase? ->
                if (
                    jsTruthy(jsAs<JSSet<String>?>(jsJavaArgument(jsGet(changes, "attributes"))))
                ) {
                    ((jsAsOrNull<JSSet<String>>(jsGet(changes, "attributes"))
                            ?: JSSet<String>()) ?: jsCannotRead("forEach"))
                        .forEach({ attribute: String?, _: String? ->
                            (view ?: jsCannotRead("addEventListener"))
                                .addEventListener(
                                    jsToString((attribute ?: "undefined")) + "Change",
                                    (this._onDynamicStateChangeHandler ?: jsObjectRequired()).let {
                                        __f ->
                                        jsAdapt1<EventData, Unit>(__f) { __a0: EventData -> __f() }
                                    },
                                )
                        })
                }
                if (
                    jsTruthy(jsAs<JSSet<String>?>(jsJavaArgument(jsGet(changes, "pseudoClasses"))))
                ) {
                    ((jsAsOrNull<JSSet<String>>(jsGet(changes, "pseudoClasses"))
                            ?: JSSet<String>()) ?: jsCannotRead("forEach"))
                        .forEach({ pseudoClass: String?, _: String? ->
                            val eventName: String =
                                ":" + jsToString((pseudoClass ?: "undefined"))
                            (view ?: jsCannotRead("addEventListener"))
                                .addEventListener(
                                    ":" + jsToString((pseudoClass ?: "undefined")),
                                    (this._onDynamicStateChangeHandler ?: jsObjectRequired()).let {
                                        __f ->
                                        jsAdapt1<EventData, Unit>(__f) { __a0: EventData -> __f() }
                                    },
                                )
                            if (jsTruthy(jsGet(view, eventName))) {
                                jsCall(jsGet(view, eventName), true)
                            }
                        })
                }
            },
        )
        this._appliedChangeMap = changeMap
    }

    open fun unsubscribeFromDynamicUpdates() {
        val currentMap = this._appliedChangeMap
        if (
            currentMap == null ||
                currentMap === CssState.emptyChangeMap ||
                (currentMap is JSMap<*, *> && currentMap.size == 0.0)
        ) {
            this._appliedChangeMap = CssState.emptyChangeMap
            return
        }
        jsCallMethod(
            currentMap,
            "forEach",
            { changes: Any?, view: ViewBase? ->
                if (
                    jsTruthy(jsAs<JSSet<String>?>(jsJavaArgument(jsGet(changes, "attributes"))))
                ) {
                    ((jsAsOrNull<JSSet<String>>(jsGet(changes, "attributes"))
                            ?: JSSet<String>()) ?: jsCannotRead("forEach"))
                        .forEach({ attribute: String?, _: String? ->
                            (view ?: jsCannotRead("removeEventListener"))
                                .removeEventListener(
                                    jsToString((attribute ?: "undefined")) + "Change",
                                    this._onDynamicStateChangeHandler?.let { __f ->
                                        jsAdapt1<EventData, Unit>(__f) { __a0: EventData -> __f() }
                                    },
                                )
                        })
                }
                if (
                    jsTruthy(jsAs<JSSet<String>?>(jsJavaArgument(jsGet(changes, "pseudoClasses"))))
                ) {
                    ((jsAsOrNull<JSSet<String>>(jsGet(changes, "pseudoClasses"))
                            ?: JSSet<String>()) ?: jsCannotRead("forEach"))
                        .forEach({ pseudoClass: String?, _: String? ->
                            val eventName: String =
                                ":" + jsToString((pseudoClass ?: "undefined"))
                            (view ?: jsCannotRead("removeEventListener"))
                                .removeEventListener(
                                    eventName,
                                    this._onDynamicStateChangeHandler?.let { __f ->
                                        jsAdapt1<EventData, Unit>(__f) { __a0: EventData -> __f() }
                                    },
                                )
                            if (jsTruthy(jsGet(view, eventName))) {
                                jsCall(jsGet(view, eventName), false)
                            }
                        })
                }
            },
        )
        this._appliedChangeMap = CssState.emptyChangeMap
    }

    override fun toString(): String {
        val view: ViewBase? = (this.viewRef ?: jsCannotRead("get")).get()
        if (!jsTruthy(view)) {
            org.nativescript.kit.Trace.write(
                "toString() of CssState cannot execute correctly because \".viewRef\" is cleared",
                org.nativescript.kit.Trace.categories.Animation,
                org.nativescript.kit.Trace.messageType.warn,
            )
            return ""
        }
        return "${jsToStringThrowing(view)}._cssState"
    }

    override var jsExpando: JSObject? = null
    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(10).also { __k ->
                if (viewRef != null) __k.add("viewRef")
                if (_appliedPropertyValues != null) __k.add("_appliedPropertyValues")
                __k.add("_appliedLocalValueVersion")
                if ((jsMadeBits0 and (1L shl 0)) != 0L) __k.add("_onDynamicStateChangeHandler")
                if ((jsMadeBits0 and (1L shl 1)) != 0L) __k.add("_appliedChangeMap")
                if ((jsMadeBits0 and (1L shl 2)) != 0L) __k.add("_appliedAnimations")
                if ((jsMadeBits0 and (1L shl 3)) != 0L) __k.add("_appliedSelectorsVersion")
                if ((jsMadeBits0 and (1L shl 4)) != 0L) __k.add("_match")
                if ((jsMadeBits0 and (1L shl 5)) != 0L) __k.add("_matchInvalid")
                if ((jsMadeBits0 and (1L shl 6)) != 0L) __k.add("_playsKeyframeAnimations")
            }

    override val jsKeys: List<String>
        get() = jsMadeKeys(jsMade, jsDeclaredKeys + (jsExpando?.jsKeys ?: listOf()))

    override val jsClassName: String?
        get() = "CssState"

    override fun jsGet(key: String): Any? =
        when (key) {
            "viewRef" -> this.viewRef
            "_onDynamicStateChangeHandler" ->
                if ((jsMadeBits0 and (1L shl 0)) != 0L) this._onDynamicStateChangeHandler else null
            "_appliedChangeMap" -> this._appliedChangeMap
            "_appliedPropertyValues" -> this._appliedPropertyValues
            "_appliedLocalValueVersion" -> this._appliedLocalValueVersion
            "_appliedAnimations" -> this._appliedAnimations
            "_appliedSelectorsVersion" ->
                if ((jsMadeBits0 and (1L shl 3)) != 0L) this._appliedSelectorsVersion else null
            "_match" -> if ((jsMadeBits0 and (1L shl 4)) != 0L) this._match else null
            "_matchInvalid" -> this._matchInvalid
            "_playsKeyframeAnimations" ->
                if ((jsMadeBits0 and (1L shl 6)) != 0L) this._playsKeyframeAnimations else null
            "onChange" ->
                jsFunction {
                    this.onChange()
                    null
                }
            "isSelectorsLatestVersionApplied" ->
                jsFunction { this.isSelectorsLatestVersionApplied() }
            "_getAppliedPropertyValue" ->
                jsFunction { __a ->
                    this._getAppliedPropertyValue(jsConvertedStringOrNull(__a.getOrNull(0)))
                }
            "onLoaded" ->
                jsFunction {
                    this.onLoaded()
                    null
                }
            "onUnloaded" ->
                jsFunction {
                    this.onUnloaded()
                    null
                }
            "updateMatch" ->
                jsFunction {
                    this.updateMatch()
                    null
                }
            "updateDynamicState" ->
                jsFunction {
                    this.updateDynamicState()
                    null
                }
            "playKeyframeAnimations" ->
                jsFunction { __a ->
                    this.playKeyframeAnimations(
                        (if (jsIsNullish(__a.getOrNull(0))) null
                        else
                            jsArrayFrom(__a.getOrNull(0)) {
                                jsCastCarried(it, SelectorCore::class.java)
                            })
                    )
                    null
                }
            "resolveAnimationVariables" ->
                jsFunction { __a ->
                    this.resolveAnimationVariables(jsCast(__a.getOrNull(0), RuleSet::class.java))
                }
            "resolveKeyframeVariables" ->
                jsFunction { __a ->
                    this.resolveKeyframeVariables(
                        jsCast(__a.getOrNull(0), KeyframeAnimationInfo::class.java)
                    )
                }
            "stopKeyframeAnimations" ->
                jsFunction {
                    this.stopKeyframeAnimations()
                    null
                }
            "setPropertyValues" ->
                jsFunction { __a ->
                    this.setPropertyValues(
                        (if (jsIsNullish(__a.getOrNull(0))) null
                        else
                            jsArrayFrom(__a.getOrNull(0)) {
                                jsCastCarried(it, SelectorCore::class.java)
                            })
                    )
                    null
                }
            "subscribeForDynamicUpdates" ->
                jsFunction {
                    this.subscribeForDynamicUpdates()
                    null
                }
            "unsubscribeFromDynamicUpdates" ->
                jsFunction {
                    this.unsubscribeFromDynamicUpdates()
                    null
                }
            else -> jsExpandoGet(this, key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "viewRef" -> this.viewRef = jsAs<JSWeakRef<ViewBase>?>(jsJavaArgument(value))
            "_onDynamicStateChangeHandler" ->
                this._onDynamicStateChangeHandler = jsUnlessNullish(value) { jsFunction0<Unit>(it) }
            "_appliedChangeMap" -> this._appliedChangeMap = value
            "_appliedPropertyValues" -> this._appliedPropertyValues = jsRecordOrNull<Any?>(value)
            "_appliedLocalValueVersion" ->
                this._appliedLocalValueVersion =
                    jsConvertedNumber(value, "_appliedLocalValueVersion")
            "_appliedAnimations" ->
                this._appliedAnimations =
                    (if (jsIsNullish(value)) null
                    else jsArrayFrom(value) { jsCastCarried(it, KeyframeAnimation::class.java) })
            "_appliedSelectorsVersion" ->
                this._appliedSelectorsVersion =
                    jsConvertedNumberOrNull(value, "_appliedSelectorsVersion")
            "_match" -> this._match = jsCast(value, SelectorsMatch::class.java)
            "_matchInvalid" -> this._matchInvalid = jsConvertedBooleanOrNull(value, "_matchInvalid")
            "_playsKeyframeAnimations" ->
                this._playsKeyframeAnimations =
                    jsConvertedBooleanOrNull(value, "_playsKeyframeAnimations")
            else -> jsExpandoSet(this, key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "onChange",
            "isSelectorsLatestVersionApplied",
            "_getAppliedPropertyValue",
            "onLoaded",
            "onUnloaded",
            "updateMatch",
            "updateDynamicState",
            "playKeyframeAnimations",
            "resolveAnimationVariables",
            "resolveKeyframeVariables",
            "stopKeyframeAnimations",
            "setPropertyValues",
            "subscribeForDynamicUpdates",
            "unsubscribeFromDynamicUpdates",
            "_appliedChangeMap",
            "_appliedAnimations",
            "_matchInvalid" -> true
            else -> false
        }

    companion object {
        private val cssSetterNameCache = HashMap<String, String>(64)
        private val inStyleTrueCache = HashSet<String>(64)
        private val camelCaseCache = HashMap<String, String>(32)

        internal fun cssSetterName(property: String): String =
            cssSetterNameCache.getOrPut(property) { "css:$property" }

        internal fun isStylePropertyCached(style: Style, property: String): Boolean {
            if (inStyleTrueCache.contains(property)) return true
            val found = jsHasKey(style, property)
            if (found) inStyleTrueCache.add(property)
            return found
        }

        internal fun camelCaseCached(property: String): String =
            camelCaseCache.getOrPut(property) {
                val dashIdx = property.indexOf('-')
                if (dashIdx < 0) property
                else {
                    val sb = StringBuilder(property.length)
                    var i = 0
                    val n = property.length
                    while (i < n) {
                        val c = property[i]
                        if (c == '-' && i + 1 < n && property[i + 1] in 'a'..'z') {
                            sb.append(property[i + 1].uppercaseChar())
                            i += 2
                        } else {
                            sb.append(c)
                            i++
                        }
                    }
                    sb.toString()
                }
            }

        var emptyChangeMap: Any? = null
        var emptyPropertyBag: JSRecord<Any?>? = JSRecord<Any?>()
        var emptyAnimationArray: JSArray<KeyframeAnimation>? = null
        var emptyMatch: SelectorsMatch? =
            object : SelectorsMatch(Unit) {
                override fun addAttribute(node: Any?, attribute: String?) =
                    ({ _: Any?, _: String? -> })(node, attribute)

                override fun addPseudoClass(node: Any?, pseudoClass: String?) =
                    ({ _: Any?, _: String? -> })(node, pseudoClass)

                override fun properties(node: Any?): Any? =
                    throw JSException(JSTypeError("properties is not a function"))

                init {
                    this.selectors = JSArray<SelectorCore>()
                    this.changeMap = JSMap<Any?, Any?>()
                }
            }
    }
}

@UiThread
open class StyleScope : JSExpando, JSKeysMade {
    var jsMadeBits0: Long = 0L

    fun jsMadeNote0(bit: Long, key: String) {
        if ((jsMadeBits0 and bit) == 0L) {
            jsMadeBits0 = jsMadeBits0 or bit
            jsMadeNote(this, key)
        }
    }

    override var jsMade: MutableList<String>? = null
    @get:JvmName("__get__localSelectorScope")
    @set:JvmName("__set__localSelectorScope")
    var _localSelectorScope: StyleSheetSelectorScope? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 0, "_localSelectorScope")
        }

    @JvmField var _css: String = ""
    @JvmField var _hasSelectors: Boolean = false
    @get:JvmName("__get__mergedCssKeyframes")
    @set:JvmName("__set__mergedCssKeyframes")
    var _mergedCssKeyframes: JSArray<Any?>? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 1, "_mergedCssKeyframes")
        }

    @JvmField var _localCssSelectors: JSArray<RuleSet>? = JSArray<RuleSet>()
    @JvmField var _localCssKeyframes: JSArray<Any?>? = JSArray<Any?>()
    @JvmField var _localCssLayers: JSArray<Any?>? = JSArray<Any?>()
    @get:JvmName("__get__conditionalCssLayers")
    @set:JvmName("__set__conditionalCssLayers")
    var _conditionalCssLayers: JSArray<Any?>? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 2, "_conditionalCssLayers")
        }

    @get:JvmName("__get__layerRanks")
    @set:JvmName("__set__layerRanks")
    var _layerRanks: JSMap<JSArray<Any?>, JSArray<Double>>? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 3, "_layerRanks")
        }

    @JvmField var _localCssSelectorVersion: Double = 0.0
    @JvmField var _localCssSelectorsAppliedVersion: Double = 0.0
    @JvmField var _applicationCssSelectorsAppliedVersion: Double = 0.0
    @JvmField var _cssFiles: JSSet<String>? = JSSet<String>()
    open var css: String
        get() {
            return this._css
        }
        set(value) {
            this.setCss_(value)
        }

    open val hasAdjacentCombinatorSelectors: Boolean
        get() {
            this.ensureSelectors()
            return jsTruthy(
                Core_ui_styling_style_scope.applicationSelectorScope?.hasAdjacentCombinatorSelectors
            ) || jsTruthy(this._localSelectorScope?.hasAdjacentCombinatorSelectors)
        }

    open val hasSiblingCombinatorSelectors: Boolean
        get() {
            this.ensureSelectors()
            return jsTruthy(
                Core_ui_styling_style_scope.applicationSelectorScope?.hasSiblingCombinatorSelectors
            ) || jsTruthy(this._localSelectorScope?.hasSiblingCombinatorSelectors)
        }

    open fun addCss(cssString: String?, cssFileName: String? = null) {
        this.appendCss(cssString, cssFileName)
    }

    open fun addCssFile(cssFileName: String?) {
        this.appendCss(null, cssFileName)
    }

    open fun changeCssFile(cssFileName: String?) {
        if (cssFileName.isNullOrEmpty()) {
            return
        }
        (this._cssFiles ?: jsCannotRead("add")).add(
            ((cssFileName ?: "undefined") ?: "undefined")
        )
        Core_ui_styling_style_scope.currentScopeTag =
            ((cssFileName ?: "undefined") ?: "undefined")
        val cssFile: CSSSource? = CSSSource.fromURI(cssFileName)
        Core_ui_styling_style_scope.currentScopeTag = ""
        this._css = (cssFile ?: jsCannotRead("source")).source
        this._localCssSelectors = (cssFile ?: jsCannotRead("selectors")).selectors
        this._localCssKeyframes = (cssFile ?: jsCannotRead("keyframes")).keyframes
        this._localCssLayers = (cssFile ?: jsCannotRead("layers")).layers
        this._localCssSelectorVersion += 1.0
        this.ensureSelectors()
    }

    open fun setCss_(cssString: String?, cssFileName: Any? = null) {
        this._css = ((cssString ?: "undefined") ?: "undefined")
        val cssFile: CSSSource? =
            CSSSource.fromSource(cssString, jsConvertedStringOrNull(cssFileName))
        this._localCssSelectors = (cssFile ?: jsCannotRead("selectors")).selectors
        this._localCssKeyframes = (cssFile ?: jsCannotRead("keyframes")).keyframes
        this._localCssLayers = (cssFile ?: jsCannotRead("layers")).layers
        this._localCssSelectorVersion += 1.0
        this.ensureSelectors()
    }

    open fun appendCss(cssString: String?, cssFileName: Any? = null) {
        if (cssString.isNullOrEmpty() && !jsTruthy(cssFileName)) {
            return
        }
        if (jsTruthy(cssFileName)) {
            (this._cssFiles ?: jsCannotRead("add")).add(
                jsConvertedStringOrEmpty(cssFileName)
            )
            Core_ui_styling_style_scope.currentScopeTag =
                jsConvertedStringOrEmpty(cssFileName)
        }
        val cssFile: CSSSource? =
            (if (!cssString.isNullOrEmpty())
                CSSSource.fromSource(cssString, jsConvertedStringOrNull(cssFileName))
            else CSSSource.fromURI(jsConvertedStringOrNull(cssFileName)))
        Core_ui_styling_style_scope.currentScopeTag = ""
        this._css = this._css + (cssFile ?: jsCannotRead("source")).source
        (this._localCssSelectors ?: jsCannotRead("push")).pushAll(
            JSArray<RuleSet>(
                ((((cssFile ?: jsCannotRead("selectors")).selectors ?: jsObjectRequired())
                        ?: jsObjectRequired()))
                    .toList()
            )
        )
        (this._localCssKeyframes ?: jsCannotRead("push")).pushAll(
            JSArray<Any?>(
                ((((cssFile ?: jsCannotRead("keyframes")).keyframes ?: jsObjectRequired())
                        ?: jsObjectRequired()))
                    .toList()
            )
        )
        (this._localCssLayers ?: jsCannotRead("push")).pushAll(
            JSArray<Any?>(
                ((((cssFile ?: jsCannotRead("layers")).layers ?: jsObjectRequired())
                        ?: jsObjectRequired()))
                    .toList()
            )
        )
        this._localCssSelectorVersion += 1.0
        this.ensureSelectors()
    }

    open fun getKeyframeAnimationWithName(animationName: String?): KeyframeAnimationInfo? {
        this.ensureSelectors()
        if (!jsTruthy(this._mergedCssKeyframes)) {
            return null
        }
        val keyframeRule: Any? = this.findKeyframeRule(animationName)
        val animation: KeyframeAnimationInfo = KeyframeAnimationInfo()
        animation.keyframes =
            (if (jsTruthy(keyframeRule))
                Core_ui_styling_style_scope.keyframesArrayFromCSS(keyframeRule)
            else null)
        return animation
    }

    open fun ensureSelectors(): Double {
        if (
            !this.isApplicationCssSelectorsLatestVersionApplied() ||
                !this.isLocalCssSelectorsLatestVersionApplied()
        ) {
            this._createSelectors()
        }
        return this.getSelectorsVersion()
    }

    /** Increase the application CSS selector version. */
    open fun _increaseApplicationCssSelectorVersion() {
        Core_ui_styling_style_scope.applicationCssSelectorVersion += 1.0
    }

    open fun isApplicationCssSelectorsLatestVersionApplied(): Boolean {
        return this._applicationCssSelectorsAppliedVersion ==
            Core_ui_styling_style_scope.applicationCssSelectorVersion
    }

    open fun isLocalCssSelectorsLatestVersionApplied(): Boolean {
        return this._localCssSelectorsAppliedVersion == this._localCssSelectorVersion
    }

    open fun _createSelectors() {
        val cssFiles: JSSet<String>? = this._cssFiles
        val applicationScope: StyleSheetSelectorScope? =
            Core_ui_styling_style_scope.getApplicationSelectorScope()
        this._applicationCssSelectorsAppliedVersion =
            Core_ui_styling_style_scope.applicationCssSelectorVersion
        if (
            !this.isLocalCssSelectorsLatestVersionApplied() ||
                (!jsTruthy(this._localSelectorScope) &&
                    (this._localCssSelectors ?: jsCannotRead("length")).length > 0.0)
        ) {
            this._localSelectorScope =
                (if ((this._localCssSelectors ?: jsCannotRead("length")).length > 0.0)
                    StyleSheetSelectorScope(this._localCssSelectors, SelectorTier.Local)
                else null)
        }
        this._localCssSelectorsAppliedVersion = this._localCssSelectorVersion
        this._hasSelectors =
            jsTruthy(applicationScope) || jsTruthy(this._localSelectorScope)
        val toMergeKeyframes: JSArray<Any?> = JSArray<Any?>()
        val applicationKeyframes: JSArray<Any?>? =
            Core_ui_styling_style_scope.getMergedApplicationCssKeyframes()
        kotlin.run {
            var i: Double = 0.0
            val length: Double = (applicationKeyframes ?: jsCannotRead("length")).length
            while (i < length) {
                val keyframe: Any? =
                    (applicationKeyframes ?: jsCannotRead(js(i))).element(i)
                if (
                    !jsTruthy(jsConvertedStringOrNull(jsGet(keyframe, "scopedTag"))) ||
                        (cssFiles ?: jsCannotRead("has")).has(
                            (jsConvertedStringOrNull(jsGet(keyframe, "scopedTag")) ?: "undefined")
                        )
                ) {
                    toMergeKeyframes.push(keyframe)
                }
                i += 1.0
            }
        }
        val localKeyframes: JSArray<Any?>? = this._localCssKeyframes
        kotlin.run {
            var i: Double = 0.0
            val length: Double = (localKeyframes ?: jsCannotRead("length")).length
            while (i < length) {
                toMergeKeyframes.push(
                    (localKeyframes ?: jsCannotRead(js(i))).element(i)
                )
                i += 1.0
            }
        }
        this._mergedCssKeyframes =
            (if (toMergeKeyframes.length > 0.0) toMergeKeyframes else null)
        val declarations: JSArray<Any?> =
            JSArray<Any?>(
                (((Core_ui_styling_style_scope.applicationCssLayers ?: jsObjectRequired())
                        ?: jsObjectRequired()))
                    .toList()
            )
        for (source in Core_ui_styling_style_scope.applicationAdditionalStylesheets) {
            if (
                !jsTruthy(jsConvertedStringOrNull(jsGet(source, "scopedTag"))) ||
                    (cssFiles ?: jsCannotRead("has")).has(
                        (jsConvertedStringOrNull(jsGet(source, "scopedTag")) ?: "undefined")
                    )
            ) {
                declarations.pushAll(
                    JSArray<Any?>(
                        (((jsUnlessNullish(jsGet(source, "layers")) { jsArrayFrom(it) { it } }
                                ?: JSArray<Any?>()) ?: jsObjectRequired()))
                            .toList()
                    )
                )
            }
        }
        declarations.pushAll(
            JSArray<Any?>(
                (((this._localCssLayers ?: jsObjectRequired()) ?: jsObjectRequired())).toList()
            )
        )
        this._conditionalCssLayers =
            (if (
                declarations.some({ declaration: Any? ->
                    jsConvertedBooleanOrFalse(jsGet(declaration, "mediaQuery"))
                })
            )
                declarations
            else null)
        this._layerRanks =
            (if ((jsTruthy(declarations.length) && !jsTruthy(this._conditionalCssLayers)))
                Core_css_cascade_layer.rankLayers(declarations)
            else null)
    }

    open fun getLayerRanks(): JSMap<JSArray<Any?>, JSArray<Double>>? {
        if (!jsTruthy(this._conditionalCssLayers)) {
            return this._layerRanks
        }
        val matchedQueries: JSArray<String> = JSArray<String>()
        return Core_css_cascade_layer.rankLayers(
            this._conditionalCssLayers,
            { query: Any? ->
                Core_ui_styling_css_selector.matchMediaQueryString(
                    query,
                    matchedQueries,
                )
            },
        )
    }

    open fun matchSelectors(view: Any?): SelectorsMatch? {
        this.ensureSelectors()
        if (!this._hasSelectors) {
            return null
        }
        val candidates: JSArray<SelectorCore> = JSArray<SelectorCore>()
        Core_ui_styling_style_scope.applicationSelectorScope?.collectCandidates(
            view,
            candidates,
        )
        this._localSelectorScope?.collectCandidates(view, candidates)
        if (candidates.storage.isEmpty()) {
            return CssState.emptyMatch
        }
        val match: SelectorsMatch? =
            Core_ui_styling_css_selector.matchSelectorCandidates(
                view,
                candidates,
                (if (Core_ui_styling_style_scope.applicationSelectorsHaveScopedTags) this._cssFiles
                else null),
                this.getLayerRanks(),
            )
        val matchedSelectors = match?.selectors
        if (matchedSelectors != null && matchedSelectors.storage.isNotEmpty()) {
            this._applyKeyframesToSelectors(matchedSelectors)
        }
        return match
    }

    open fun query(node: Any?): JSArray<SelectorCore>? {
        this.ensureSelectors()
        val match: SelectorsMatch? = this.matchSelectors(node)
        return (if (jsTruthy(match)) (match ?: jsCannotRead("selectors")).selectors
        else JSArray<SelectorCore>())
    }

    open fun getSelectorsVersion(): Double {
        return 100000.0 * this._applicationCssSelectorsAppliedVersion +
            this._localCssSelectorsAppliedVersion
    }

    open fun _applyKeyframesToSelectors(selectors: JSArray<SelectorCore>?) {
        val list = selectors?.storage
        if (list == null || list.isEmpty()) {
            return
        }
        val animKey = Core_ui_styling_style_scope.animationsSymbol.key
        var i = list.size - 1
        while (i >= 0) {
            val ruleset: RuleSet? = list[i].ruleset
            val rawAnims = ruleset?.jsExpando?.getDirect(animKey)
            if (rawAnims != null) {
                val animations: JSArray<KeyframeAnimationInfo>? =
                    jsUnlessNullish(rawAnims) {
                        jsArrayFrom(it) { jsCastCarried(it, KeyframeAnimationInfo::class.java) }
                    }
                if (animations != null && animations.storage.isNotEmpty()) {
                    for (animation in animations) {
                        this._applyKeyframes(animation)
                    }
                }
            }
            i--
        }
    }

    open fun _applyKeyframes(animation: KeyframeAnimationInfo?) {
        val keyframeRule: Any? =
            this.findKeyframeRule((animation ?: jsCannotRead("name")).name)
        if (
            (jsTruthy(keyframeRule) &&
                Core_ui_styling_style_scope.keyframesUseVariables(keyframeRule))
        ) {
            jsSet(
                animation,
                Core_ui_styling_style_scope.keyframeVariablesSymbol.key,
                keyframeRule,
            )
            (animation ?: jsCannotSet("keyframes")).keyframes = null
        } else {
            jsSet(
                animation,
                Core_ui_styling_style_scope.keyframeVariablesSymbol.key,
                null,
            )
            (animation ?: jsCannotSet("keyframes")).keyframes =
                (if (jsTruthy(keyframeRule))
                    Core_ui_styling_style_scope.keyframesArrayFromCSS(keyframeRule)
                else null)
        }
    }

    open fun getAnimations_(ruleset: RuleSet?): JSArray<KeyframeAnimationInfo>? {
        return jsUnlessNullish(
            jsGet(ruleset, Core_ui_styling_style_scope.animationsSymbol.key)
        ) {
            jsArrayFrom(it) { jsCastCarried(it, KeyframeAnimationInfo::class.java) }
        }
    }

    open fun findKeyframeRule(animationName: String?): Any? {
        if (!jsTruthy(this._mergedCssKeyframes)) {
            return jsNull
        }
        val matchedQueries: JSArray<String> = JSArray<String>()
        val ranks: JSMap<JSArray<Any?>, JSArray<Double>>? = this.getLayerRanks()
        var winner: Any? = jsNull
        var i: Double =
            (this._mergedCssKeyframes ?: jsCannotRead("length")).length - 1.0
        var __first1 = true
        while (true) {
            if (!__first1) {
                i -= 1.0
            }
            __first1 = false
            if (!(i >= 0.0)) break
            kotlin.run {
                val rule: Any? =
                    (this._mergedCssKeyframes ?: jsCannotRead(js(i))).element(i)
                if (
                    jsConvertedStringOrNull(jsGet(rule, "name")) != animationName ||
                        (kotlin.run {
                            val __v_1 = jsGet(rule, "mediaQueryString")
                            if (jsTruthy(__v_1))
                                !Core_ui_styling_css_selector.matchMediaQueryString(
                                    jsGet(rule, "mediaQueryString"),
                                    matchedQueries,
                                )
                            else jsConvertedBooleanOrFalse(__v_1)
                        })
                ) {
                    continue
                }
                if (
                    !jsTruthy(jsUnlessNullish(jsGet(rule, "layerPath")) { jsArrayFrom(it) { it } })
                ) {
                    return rule
                }
                if (
                    !jsTruthy(winner) ||
                        Core_css_cascade_layer.compareLayerRanks(
                            ranks?.get(
                                jsUnchecked<JSArray<Any?>>(
                                    jsUnlessNullish(jsGet(rule, "layerPath")) {
                                        jsArrayFrom(it) { it }
                                    }
                                )
                            ),
                            ranks?.get(
                                jsUnchecked<JSArray<Any?>>(
                                    jsUnlessNullish(jsGet(winner, "layerPath")) {
                                        jsArrayFrom(it) { it }
                                    }
                                )
                            ),
                        ) > 0.0
                ) {
                    winner = rule
                }
            }
        }
        return winner
    }

    override var jsExpando: JSObject? = null
    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(13).also { __k ->
                __k.add("_css")
                __k.add("_hasSelectors")
                if (_localCssSelectors != null) __k.add("_localCssSelectors")
                if (_localCssKeyframes != null) __k.add("_localCssKeyframes")
                if (_localCssLayers != null) __k.add("_localCssLayers")
                __k.add("_localCssSelectorVersion")
                __k.add("_localCssSelectorsAppliedVersion")
                __k.add("_applicationCssSelectorsAppliedVersion")
                if (_cssFiles != null) __k.add("_cssFiles")
                if ((jsMadeBits0 and (1L shl 0)) != 0L) __k.add("_localSelectorScope")
                if ((jsMadeBits0 and (1L shl 1)) != 0L) __k.add("_mergedCssKeyframes")
                if ((jsMadeBits0 and (1L shl 2)) != 0L) __k.add("_conditionalCssLayers")
                if ((jsMadeBits0 and (1L shl 3)) != 0L) __k.add("_layerRanks")
            }

    override val jsKeys: List<String>
        get() = jsMadeKeys(jsMade, jsDeclaredKeys + (jsExpando?.jsKeys ?: listOf()))

    override val jsClassName: String?
        get() = "StyleScope"

    override fun jsGet(key: String): Any? =
        when (key) {
            "_localSelectorScope" ->
                if ((jsMadeBits0 and (1L shl 0)) != 0L) this._localSelectorScope else null
            "_css" -> this._css
            "_hasSelectors" -> this._hasSelectors
            "_mergedCssKeyframes" ->
                if ((jsMadeBits0 and (1L shl 1)) != 0L) this._mergedCssKeyframes else null
            "_localCssSelectors" -> this._localCssSelectors
            "_localCssKeyframes" -> this._localCssKeyframes
            "_localCssLayers" -> this._localCssLayers
            "_conditionalCssLayers" ->
                if ((jsMadeBits0 and (1L shl 2)) != 0L) this._conditionalCssLayers else null
            "_layerRanks" -> if ((jsMadeBits0 and (1L shl 3)) != 0L) this._layerRanks else null
            "_localCssSelectorVersion" -> this._localCssSelectorVersion
            "_localCssSelectorsAppliedVersion" -> this._localCssSelectorsAppliedVersion
            "_applicationCssSelectorsAppliedVersion" -> this._applicationCssSelectorsAppliedVersion
            "_cssFiles" -> this._cssFiles
            "css" -> this.css
            "hasAdjacentCombinatorSelectors" -> this.hasAdjacentCombinatorSelectors
            "hasSiblingCombinatorSelectors" -> this.hasSiblingCombinatorSelectors
            "addCss" ->
                jsFunction { __a ->
                    this.addCss(
                        jsConvertedStringOrNull(__a.getOrNull(0)),
                        jsConvertedStringOrNull(__a.getOrNull(1)),
                    )
                    null
                }
            "addCssFile" ->
                jsFunction { __a ->
                    this.addCssFile(jsConvertedStringOrNull(__a.getOrNull(0)))
                    null
                }
            "changeCssFile" ->
                jsFunction { __a ->
                    this.changeCssFile(jsConvertedStringOrNull(__a.getOrNull(0)))
                    null
                }
            "setCss" ->
                jsFunction { __a ->
                    this.setCss_(jsConvertedStringOrNull(__a.getOrNull(0)), __a.getOrNull(1))
                    null
                }
            "appendCss" ->
                jsFunction { __a ->
                    this.appendCss(jsConvertedStringOrNull(__a.getOrNull(0)), __a.getOrNull(1))
                    null
                }
            "getKeyframeAnimationWithName" ->
                jsFunction { __a ->
                    this.getKeyframeAnimationWithName(jsConvertedStringOrNull(__a.getOrNull(0)))
                }
            "ensureSelectors" -> jsFunction { this.ensureSelectors() }
            "_increaseApplicationCssSelectorVersion" ->
                jsFunction {
                    this._increaseApplicationCssSelectorVersion()
                    null
                }
            "isApplicationCssSelectorsLatestVersionApplied" ->
                jsFunction { this.isApplicationCssSelectorsLatestVersionApplied() }
            "isLocalCssSelectorsLatestVersionApplied" ->
                jsFunction { this.isLocalCssSelectorsLatestVersionApplied() }
            "_createSelectors" ->
                jsFunction {
                    this._createSelectors()
                    null
                }
            "getLayerRanks" -> jsFunction { this.getLayerRanks() }
            "matchSelectors" -> jsFunction { __a -> this.matchSelectors(__a.getOrNull(0)) }
            "query" -> jsFunction { __a -> this.query(__a.getOrNull(0)) }
            "getSelectorsVersion" -> jsFunction { this.getSelectorsVersion() }
            "_applyKeyframesToSelectors" ->
                jsFunction { __a ->
                    this._applyKeyframesToSelectors(
                        (if (jsIsNullish(__a.getOrNull(0))) null
                        else
                            jsArrayFrom(__a.getOrNull(0)) {
                                jsCastCarried(it, SelectorCore::class.java)
                            })
                    )
                    null
                }
            "_applyKeyframes" ->
                jsFunction { __a ->
                    this._applyKeyframes(
                        jsCast(__a.getOrNull(0), KeyframeAnimationInfo::class.java)
                    )
                    null
                }
            "getAnimations" ->
                jsFunction { __a ->
                    this.getAnimations_(jsCast(__a.getOrNull(0), RuleSet::class.java))
                }
            "findKeyframeRule" ->
                jsFunction { __a ->
                    this.findKeyframeRule(jsConvertedStringOrNull(__a.getOrNull(0)))
                }
            else -> jsExpandoGet(this, key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "_localSelectorScope" ->
                this._localSelectorScope = jsCast(value, StyleSheetSelectorScope::class.java)
            "_css" -> this._css = jsConvertedString(value, "_css")
            "_hasSelectors" -> this._hasSelectors = jsConvertedBoolean(value, "_hasSelectors")
            "_mergedCssKeyframes" ->
                this._mergedCssKeyframes =
                    (if (jsIsNullish(value)) null else jsArrayFrom(value) { it })
            "_localCssSelectors" ->
                this._localCssSelectors =
                    (if (jsIsNullish(value)) null
                    else jsArrayFrom(value) { jsCastCarried(it, RuleSet::class.java) })
            "_localCssKeyframes" ->
                this._localCssKeyframes =
                    (if (jsIsNullish(value)) null else jsArrayFrom(value) { it })
            "_localCssLayers" ->
                this._localCssLayers = (if (jsIsNullish(value)) null else jsArrayFrom(value) { it })
            "_conditionalCssLayers" ->
                this._conditionalCssLayers =
                    (if (jsIsNullish(value)) null else jsArrayFrom(value) { it })
            "_layerRanks" ->
                this._layerRanks =
                    jsAs<JSMap<JSArray<Any?>, JSArray<Double>>?>(jsJavaArgument(value))
            "_localCssSelectorVersion" ->
                this._localCssSelectorVersion = jsConvertedNumber(value, "_localCssSelectorVersion")
            "_localCssSelectorsAppliedVersion" ->
                this._localCssSelectorsAppliedVersion =
                    jsConvertedNumber(value, "_localCssSelectorsAppliedVersion")
            "_applicationCssSelectorsAppliedVersion" ->
                this._applicationCssSelectorsAppliedVersion =
                    jsConvertedNumber(value, "_applicationCssSelectorsAppliedVersion")
            "_cssFiles" -> this._cssFiles = jsAs<JSSet<String>?>(jsJavaArgument(value))
            "css" -> this.css = jsConvertedStringOrEmpty(value)
            else -> jsExpandoSet(this, key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "css",
            "hasAdjacentCombinatorSelectors",
            "hasSiblingCombinatorSelectors",
            "addCss",
            "addCssFile",
            "changeCssFile",
            "setCss",
            "appendCss",
            "getKeyframeAnimationWithName",
            "ensureSelectors",
            "_increaseApplicationCssSelectorVersion",
            "isApplicationCssSelectorsLatestVersionApplied",
            "isLocalCssSelectorsLatestVersionApplied",
            "_createSelectors",
            "getLayerRanks",
            "matchSelectors",
            "query",
            "getSelectorsVersion",
            "_applyKeyframesToSelectors",
            "_applyKeyframes",
            "getAnimations",
            "findKeyframeRule" -> true
            else -> false
        }
}

@UiThread
object Core_ui_styling_style_scope {
    init {
        jsLexical(
            "animationsSymbol",
            "animationVariablesSymbol",
            "keyframeVariablesSymbol",
            "inlineStyleProperties",
        )
    }

    @JvmField var parser: String = "css-tree"
    @JvmField var applicationCssLayers: JSArray<Any?>? = JSArray<Any?>()
    @JvmField val applicationAdditionalStylesheets: JSArray<Any?> = JSArray<Any?>()
    @JvmField var mergedApplicationCssSelectors: JSArray<RuleSet>? = JSArray<RuleSet>()
    @JvmField var applicationCssSelectors: JSArray<RuleSet>? = JSArray<RuleSet>()
    @JvmField var mergedApplicationCssSelectorsInvalid: Boolean = false
    @JvmField var mergedApplicationCssKeyframes: JSArray<Any?>? = JSArray<Any?>()
    @JvmField var applicationCssKeyframes: JSArray<Any?>? = JSArray<Any?>()
    @JvmField var mergedApplicationCssKeyframesInvalid: Boolean = false
    @JvmField var applicationCssSelectorVersion: Double = 0.0
    @JvmField var applicationSelectorScope: StyleSheetSelectorScope? = null
    @JvmField var applicationSelectorScopeVersion: Double = -1.0
    @JvmField var applicationSelectorScopeRuleCount: Double = 0.0
    @JvmField var applicationSelectorsHaveScopedTags: Boolean = false
    @JvmField var applicationSelectorsResetVersion: Double = 0.0
    @JvmField var applicationSelectorScopeResetVersion: Double = -1.0
    @JvmField val tagToScopeTag: JSMap<Any?, String> = JSMap<Any?, String>()
    @JvmField var currentScopeTag: String = ""
    @get:JvmName("__get_animationsSymbol")
    @set:JvmName("__set_animationsSymbol")
    lateinit var animationsSymbol: JSSymbol
    @get:JvmName("__get_animationVariablesSymbol")
    @set:JvmName("__set_animationVariablesSymbol")
    lateinit var animationVariablesSymbol: JSSymbol
    @get:JvmName("__get_keyframeVariablesSymbol")
    @set:JvmName("__set_keyframeVariablesSymbol")
    lateinit var keyframeVariablesSymbol: JSSymbol

    fun isAnimationDeclaration(declaration: Any?): Boolean {
        return jsStartsWith(
            jsConvertedStringOrEmpty(jsGet(declaration, "property")),
            "animation",
        )
    }

    fun keyframesUseVariables(keyframes: Any?): Boolean {
        return ((jsUnlessNullish(jsGet(keyframes, "keyframes")) {
                jsArrayFrom(it) { it }
            } ?: JSArray<Any?>()) ?: jsCannotRead("some"))
            .some({ keyframe: Any? ->
                ((jsUnlessNullish(jsGet(keyframe, "declarations")) {
                        jsArrayFrom(it) { it }
                    } ?: JSArray<Any?>()) ?: jsCannotRead("some"))
                    .some({ declaration: Any? ->
                        jsTypeof(jsGet(declaration, "value")) == "string" &&
                            Core_ui_core_properties_index.isCssVariableExpression(
                                jsConvertedStringOrNull(jsGet(declaration, "value"))
                            )
                    })
            })
    }

    fun keyframesArrayFromCSS(keyframes: Any?, view: ViewBase? = null): JSArray<KeyframeInfo>? {
        var unparsed: JSArray<Any?>? =
            jsUnlessNullish(jsGet(keyframes, "keyframes")) { jsArrayFrom(it) { it } }
        if (jsTruthy(view)) {
            unparsed =
                (unparsed ?: jsCannotRead("map")).map({ keyframe: Any? ->
                    (jsObjectOf(
                        "values" to jsGet(keyframe, "values"),
                        "declarations" to
                            ((jsUnlessNullish(jsGet(keyframe, "declarations")) {
                                    jsArrayFrom(it) { it }
                                } ?: JSArray<Any?>()) ?: jsCannotRead("map"))
                                .map(
                                    fun(__p0: Any?): Any? {
                                        jsDestructurable(__p0, "property")
                                        val property: String =
                                            jsConvertedString(jsGet(__p0, "property"))
                                        val value: Any? = jsGet(__p0, "value")
                                        return (jsObjectOf(
                                            "property" to property,
                                            "value" to
                                                Core_ui_core_properties_index
                                                    ._evaluateCssVariableExpression(
                                                        view,
                                                        property,
                                                        jsConvertedStringOrNull(value),
                                                    ),
                                        ))
                                    }
                                ),
                    ))
                })
        }
        try {
            return CssAnimationParser.keyframesArrayFromCSS(unparsed)
        } catch (__e_1: Throwable) {
            val e: Any? = jsCaught(__e_1)
            org.nativescript.kit.Trace.write(
                "Failed to parse keyframes [${jsToString(jsConvertedStringOrNull(jsGet(keyframes, "name")))}]${(if (jsTruthy(view)) " for ${jsToStringThrowing(view)}" else "")}. ${jsToStringThrowing(e)}",
                org.nativescript.kit.Trace.categories.Animation,
                org.nativescript.kit.Trace.messageType.warn,
            )
            return null
        }
    }

    @JvmField var kebabCasePattern: JSRegExp? = null
    @JvmField
    val kebabCaseReplacementFunc: (String) -> String = { g: String? ->
        jsUpperCase(
            (jsCharAtOrNull((g ?: "undefined"), 1.0) ?: jsCannotRead("toUpperCase"))
        )
    }

    fun evaluateCssVariable(view: ViewBase?, name: String?, value: String?): String? {
        val evaluated: Any? =
            Core_ui_core_properties_index._evaluateCssExpressions(view, name, value)
        return (if (
            jsStrictEquals(evaluated, Core_ui_core_properties_property_shared.unsetValue)
        )
            null
        else jsConvertedStringOrNull(evaluated))
    }

    fun settleCssVariables(view: ViewBase?, cssExpsProperties: JSRecord<String>?) {
        var names: JSArray<String>? = null
        for (property in jsKeysOf(cssExpsProperties)) {
            if (Core_ui_core_properties_index.isCssVariable(property)) {
                if (!jsTruthy(names)) {
                    names = JSArray<String>()
                }
                (names ?: jsCannotRead("push")).push(property)
                ((view ?: jsCannotRead("style")).style
                        ?: jsCannotRead("setScopedCssVariable"))
                    .setScopedCssVariable(
                        property,
                        Core_ui_styling_style_scope.evaluateCssVariable(
                            view,
                            property,
                            (cssExpsProperties ?: jsCannotRead(property))[property],
                        ),
                    )
            }
        }
        if (
            !jsTruthy(names) ||
                (names ?: jsCannotRead("length")).length < 2.0 ||
                !Core_ui_styling_style_scope.hasForwardCssVariableReference(
                    names,
                    cssExpsProperties,
                )
        ) {
            return
        }
        var pass: Double = 1.0
        while (pass < (names ?: jsCannotRead("length")).length) {
            var changed: Boolean = false
            for (name in ((names ?: jsObjectRequired()) ?: jsObjectRequired())) {
                val value: String? =
                    Core_ui_styling_style_scope.evaluateCssVariable(
                        view,
                        name,
                        (cssExpsProperties ?: jsCannotRead(name))[name],
                    )
                if (
                    value !=
                        ((view ?: jsCannotRead("style")).style ?: jsCannotRead("getCssVariable"))
                            .getCssVariable(name)
                ) {
                    ((view ?: jsCannotRead("style")).style
                            ?: jsCannotRead("setScopedCssVariable"))
                        .setScopedCssVariable(name, value)
                    changed = true
                }
            }
            if (!changed) {
                return
            }
            pass += 1.0
        }
    }

    fun hasForwardCssVariableReference(
        names: JSArray<String>?,
        values: JSRecord<String>?,
    ): Boolean {
        var i: Double = 0.0
        while (i < (names ?: jsCannotRead("length")).length) {
            val value: String? =
                (values ?: jsCannotRead(jsToString((names ?: jsCannotRead(js(i))).element(i))))[
                    jsToString((names ?: jsCannotRead(js(i))).element(i))]
            var j: Double = i + 1.0
            while (j < (names ?: jsCannotRead("length")).length) {
                val ref: String =
                    "var(${jsToString((names ?: jsCannotRead(js(j))).element(j))}"
                var at: Double =
                    jsIndexOf(((value ?: jsCannotRead("indexOf")) ?: jsCannotRead("indexOf")), ref)
                while (at != -1.0) {
                    val next: String? =
                        jsCharAtOrNull(
                            (value ?: jsCannotRead("at + ref.length")),
                            at + ref.length.toDouble(),
                        )
                    if (next == ")" || next == "," || next == " " || next == null) {
                        return true
                    }
                    at =
                        jsIndexOf(
                            ((value ?: jsCannotRead("indexOf")) ?: jsCannotRead("indexOf")),
                            ref,
                            at + 1.0,
                        )
                }
                j += 1.0
            }
            i += 1.0
        }
        return false
    }

    /**
     * Only marks the merged list dirty - it is rebuilt on next read, since frameworks register
     * stylesheets one call at a time.
     */
    fun mergeCssSelectors() {
        Core_ui_styling_style_scope.mergedApplicationCssSelectorsInvalid = true
    }

    fun mergeCssKeyframes() {
        Core_ui_styling_style_scope.mergedApplicationCssKeyframesInvalid = true
    }

    fun getMergedApplicationCssSelectors(): JSArray<RuleSet>? {
        if (Core_ui_styling_style_scope.mergedApplicationCssSelectorsInvalid) {
            Core_ui_styling_style_scope.mergedApplicationCssSelectorsInvalid = false
            Core_ui_styling_style_scope.mergedApplicationCssSelectors =
                jsAs<JSArray<RuleSet>>(
                    Core_ui_styling_style_scope.mergeAdditionalCss(
                        jsAs<JSArray<Any?>?>(Core_ui_styling_style_scope.applicationCssSelectors),
                        { stylesheet: Any? ->
                            jsAs<JSArray<Any?>>(
                                (jsUnlessNullish(jsGet(stylesheet, "selectors")) {
                                    jsArrayFrom(it) { jsCastCarried(it, RuleSet::class.java) }
                                } ?: JSArray<RuleSet>())
                            )
                        },
                    )
                )
        }
        return Core_ui_styling_style_scope.mergedApplicationCssSelectors
    }

    fun getMergedApplicationCssKeyframes(): JSArray<Any?>? {
        if (Core_ui_styling_style_scope.mergedApplicationCssKeyframesInvalid) {
            Core_ui_styling_style_scope.mergedApplicationCssKeyframesInvalid = false
            Core_ui_styling_style_scope.mergedApplicationCssKeyframes =
                jsAs<JSArray<Any?>>(
                    Core_ui_styling_style_scope.mergeAdditionalCss(
                        Core_ui_styling_style_scope.applicationCssKeyframes,
                        { stylesheet: Any? ->
                            (jsUnlessNullish(jsGet(stylesheet, "keyframes")) {
                                jsArrayFrom(it) { it }
                            } ?: JSArray<Any?>())
                        },
                    )
                )
        }
        return Core_ui_styling_style_scope.mergedApplicationCssKeyframes
    }

    fun getApplicationSelectorScope(): StyleSheetSelectorScope? {
        if (
            Core_ui_styling_style_scope.applicationSelectorScopeVersion ==
                Core_ui_styling_style_scope.applicationCssSelectorVersion
        ) {
            return Core_ui_styling_style_scope.applicationSelectorScope
        }
        val rulesets: JSArray<RuleSet>? =
            Core_ui_styling_style_scope.getMergedApplicationCssSelectors()
        val canAppend: Boolean? =
            (jsTruthy(Core_ui_styling_style_scope.applicationSelectorScope) &&
                Core_ui_styling_style_scope.applicationSelectorScopeResetVersion ==
                    Core_ui_styling_style_scope.applicationSelectorsResetVersion) &&
                (rulesets ?: jsCannotRead("length")).length >=
                    Core_ui_styling_style_scope.applicationSelectorScopeRuleCount
        if (jsTruthy(canAppend)) {
            (Core_ui_styling_style_scope.applicationSelectorScope
                    ?: jsCannotRead("appendRulesets"))
                .appendRulesets(
                    rulesets,
                    Core_ui_styling_style_scope.applicationSelectorScopeRuleCount,
                )
        } else {
            Core_ui_styling_style_scope.applicationSelectorScope =
                (if ((rulesets ?: jsCannotRead("length")).length > 0.0)
                    StyleSheetSelectorScope(rulesets, SelectorTier.Application)
                else null)
            Core_ui_styling_style_scope.applicationSelectorsHaveScopedTags = false
            Core_ui_styling_style_scope.applicationSelectorScopeRuleCount = 0.0
        }
        var i: Double = Core_ui_styling_style_scope.applicationSelectorScopeRuleCount
        val length: Double = (rulesets ?: jsCannotRead("length")).length
        while (i < length) {
            if (
                !((((rulesets ?: jsCannotRead(js(i))).element(i) ?: jsCannotRead("scopedTag"))
                        .scopedTag)
                    .isNullOrEmpty())
            ) {
                Core_ui_styling_style_scope.applicationSelectorsHaveScopedTags = true
                break
            }
            i += 1.0
        }
        Core_ui_styling_style_scope.applicationSelectorScopeRuleCount =
            (rulesets ?: jsCannotRead("length")).length
        Core_ui_styling_style_scope.applicationSelectorScopeVersion =
            Core_ui_styling_style_scope.applicationCssSelectorVersion
        Core_ui_styling_style_scope.applicationSelectorScopeResetVersion =
            Core_ui_styling_style_scope.applicationSelectorsResetVersion
        return Core_ui_styling_style_scope.applicationSelectorScope
    }

    fun mergeAdditionalCss(base: JSArray<Any?>?, select: (Any?) -> JSArray<Any?>): JSArray<Any?>? {
        val merged: JSArray<Any?>? = (base ?: jsCannotRead("slice")).slice()
        for (stylesheet in
            Core_ui_styling_style_scope.applicationAdditionalStylesheets) {
            for (item in select(stylesheet)) {
                (merged ?: jsCannotRead("push")).push(item)
            }
        }
        return merged
    }

    fun _populateRules(
        nodes: JSArray<Any?>?,
        rulesets: JSArray<RuleSet>?,
        keyframes: JSArray<Any?>?,
        mediaQueryString: Any? = null,
        layerPath: JSArray<Any?>? = null,
        layers: JSArray<Any?>? = null,
        topLevel: Boolean = true,
    ) {
        val layers: JSArray<Any?>? = layers ?: JSArray<Any?>()
        for (node in ((nodes ?: jsObjectRequired()) ?: jsObjectRequired())) {
            if (!jsTruthy(node)) {
                continue
            }
            if (jsStrictEquals(jsGet(node, "type"), "import") && topLevel) {
                val imported: Any? =
                    Core_css_cascade_layer.parseLayerImport(
                        jsConvertedStringOrNull(jsGet((node), "import"))
                    )
                if (
                    !jsTruthy(jsConvertedStringOrNull(jsGetOptional(imported, "url")))
                ) {
                    continue
                }
                val childPath: JSArray<Any?>? =
                    (if (
                        jsTruthy(
                            jsUnlessNullish(jsGet(imported, "layer")) { jsArrayFrom(it) { it } }
                        )
                    )
                        JSArray<Any?>(
                            (((layerPath ?: JSArray<Any?>()))).toList() +
                                (((jsUnlessNullish(jsGet(imported, "layer")) {
                                        jsArrayFrom(it) { it }
                                    } ?: JSArray<Any?>()) ?: jsObjectRequired()))
                                    .toList()
                        )
                    else layerPath)
                if (
                    jsTruthy(jsUnlessNullish(jsGet(imported, "layer")) { jsArrayFrom(it) { it } })
                ) {
                    (layers ?: jsCannotRead("push")).push(
                        jsObjectOf("path" to childPath, "mediaQuery" to mediaQueryString)
                    )
                }
                val source: Any? = jsGetOptional(jsGet((node), "position"), "source")
                val sheet: CSSSource? =
                    (if (jsTruthy(source))
                        CSSSource.fromFileImport(
                            jsConvertedStringOrNull(jsGet(imported, "url")),
                            jsConvertedStringOrNull(source),
                            childPath,
                        )
                    else
                        CSSSource.fromURI(
                            jsConvertedStringOrNull(jsGet(imported, "url")),
                            childPath,
                        ))
                (rulesets ?: jsCannotRead("push")).pushAll(
                    JSArray<RuleSet>(
                        ((((sheet ?: jsCannotRead("selectors")).selectors ?: jsObjectRequired())
                                ?: jsObjectRequired()))
                            .toList()
                    )
                )
                (keyframes ?: jsCannotRead("push")).pushAll(
                    JSArray<Any?>(
                        ((((sheet ?: jsCannotRead("keyframes")).keyframes ?: jsObjectRequired())
                                ?: jsObjectRequired()))
                            .toList()
                    )
                )
                (layers ?: jsCannotRead("push")).pushAll(
                    JSArray<Any?>(
                        ((((sheet ?: jsCannotRead("layers")).layers ?: jsObjectRequired())
                                ?: jsObjectRequired()))
                            .toList()
                    )
                )
            } else if (Core_ui_styling_style_scope.isKeyframe(node)) {
                val keyframeRule: Any? =
                    jsObjectOf(
                        "name" to jsGet(node, "name"),
                        "keyframes" to jsGet(node, "keyframes"),
                        "mediaQueryString" to mediaQueryString,
                        "layerPath" to layerPath,
                    )
                (keyframes ?: jsCannotRead("push")).push(keyframeRule)
            } else if (Core_ui_styling_style_scope.isMedia(node)) {
                if (
                    !Core_css_mediaquery_index.isEvaluableMediaQuery(
                        jsConvertedStringOrNull(jsGet(node, "media"))
                    )
                ) {
                    org.nativescript.kit.Trace.write(
                        "Dropping '@media ${jsToStringThrowing(jsGet(node, "media"))}': the runtime cannot evaluate it",
                        org.nativescript.kit.Trace.categories.MediaQuery,
                        org.nativescript.kit.Trace.messageType.warn,
                    )
                    continue
                }
                val compositeMediaQuery: Any? =
                    (if (jsTruthy(mediaQueryString))
                        JSArray<Any?>(
                            (((if (JSArray.isArray(mediaQueryString))
                                    jsArrayFrom(mediaQueryString) { jsConvertedString(it) }
                                else jsArrayOf<String>(jsConvertedString(mediaQueryString)))))
                                .toList() + listOf<Any?>(jsGet(node, "media"))
                        )
                    else jsGet(node, "media"))
                Core_ui_styling_style_scope._populateRules(
                    jsUnlessNullish(jsGet(node, "rules")) { jsArrayFrom(it) { it } },
                    rulesets,
                    keyframes,
                    compositeMediaQuery,
                    layerPath,
                    layers,
                    false,
                )
            } else if (Core_ui_styling_style_scope.isLayer(node)) {
                val names: JSArray<JSArray<String>>? =
                    Core_css_cascade_layer.parseLayerNames(
                        jsConvertedStringOrNull(jsNullishCoalesce(jsGet(node, "layer")) { "" })
                    )
                if (
                    !jsTruthy(names) ||
                        (kotlin.run {
                            val __v_1 = jsGet(node, "rules")
                            if (jsTruthy(__v_1)) (names ?: jsCannotRead("length")).length > 1.0
                            else jsConvertedBooleanOrFalse(__v_1)
                        })
                ) {
                    continue
                }
                if (jsTruthy(jsGet(node, "rules"))) {
                    val childPath: JSArray<Any?> =
                        JSArray<Any?>(
                            (((layerPath ?: JSArray<Any?>()))).toList() +
                                (jsIteratorOf(
                                            (jsNullishCoalesce(
                                                (names ?: jsCannotRead("0")).element(0.0)
                                            ) {
                                                jsArrayOf<JSSymbol>(jsSymbol(null))
                                            })
                                        )
                                        .jsCollect())
                                    .toList()
                        )
                    (layers ?: jsCannotRead("push")).push(
                        jsObjectOf("path" to childPath, "mediaQuery" to mediaQueryString)
                    )
                    Core_ui_styling_style_scope._populateRules(
                        jsUnlessNullish(jsGet(node, "rules")) { jsArrayFrom(it) { it } },
                        rulesets,
                        keyframes,
                        mediaQueryString,
                        childPath,
                        layers,
                        false,
                    )
                } else {
                    for (name in
                        ((names ?: jsObjectRequired()) ?: jsObjectRequired())) {
                        (layers ?: jsCannotRead("push")).push(
                            jsObjectOf(
                                "path" to
                                    JSArray<Any?>(
                                        (((layerPath ?: JSArray<Any?>()))).toList() +
                                            (((name ?: jsObjectRequired()) ?: jsObjectRequired()))
                                                .toList()
                                    ),
                                "mediaQuery" to mediaQueryString,
                            )
                        )
                    }
                }
            } else if (Core_ui_styling_style_scope.isRule(node)) {
                val ruleset: RuleSet? = Core_ui_styling_css_selector.fromAstNode(node)
                (ruleset ?: jsCannotSet("mediaQueryString")).mediaQueryString =
                    mediaQueryString
                if (jsTruthy(layerPath?.length)) {
                    (ruleset ?: jsCannotSet("layerPath")).layerPath = layerPath
                }
                (rulesets ?: jsCannotRead("push")).push(
                    (ruleset ?: jsObjectRequired())
                )
            }
        }
    }

    fun removeTaggedStylesheets(tag: Any?): Double {
        var index: Double = -1.0
        var i: Double =
            Core_ui_styling_style_scope.applicationAdditionalStylesheets.length - 1.0
        while (i >= 0.0) {
            if (
                jsStrictEquals(
                    jsGet(
                        Core_ui_styling_style_scope.applicationAdditionalStylesheets.element(i),
                        "tag",
                    ),
                    tag,
                )
            ) {
                Core_ui_styling_style_scope.applicationAdditionalStylesheets.splice(
                    i,
                    1.0,
                )
                index = i
            }
            i -= 1.0
        }
        return index
    }

    fun invalidateAdditionalCss(reset: Boolean) {
        if (reset) {
            Core_ui_styling_style_scope.applicationSelectorsResetVersion += 1.0
        }
        Core_ui_styling_style_scope.mergeCssSelectors()
        Core_ui_styling_style_scope.mergeCssKeyframes()
        Core_ui_styling_style_scope.applicationCssSelectorVersion += 1.0
    }

    fun removeTaggedAdditionalCSS(tag: Any?): Boolean {
        val removed: Boolean =
            Core_ui_styling_style_scope.removeTaggedStylesheets(tag) != -1.0
        if (removed) {
            Core_ui_styling_style_scope.invalidateAdditionalCss(true)
        }
        return removed
    }

    fun registerAdditionalStylesheet(
        sheet: CSSSource?,
        tag: Any? = null,
        replace: Boolean = false,
    ): Boolean {
        val __d_1: CSSSource = (sheet ?: jsObjectRequired())
        val selectors: JSArray<RuleSet>? = __d_1.selectors
        val keyframes: JSArray<Any?>? = __d_1.keyframes
        val layers: JSArray<Any?>? = __d_1.layers
        val index: Double =
            (if (replace) Core_ui_styling_style_scope.removeTaggedStylesheets(tag) else -1.0)
        val hasContent: Boolean =
            (selectors ?: jsCannotRead("length")).length > 0.0 ||
                (keyframes ?: jsCannotRead("length")).length > 0.0 ||
                (layers ?: jsCannotRead("length")).length > 0.0
        if (hasContent) {
            val scopedTag: String = kotlin.run {
                val __v_1 = Core_ui_styling_style_scope.currentScopeTag
                if (jsTruthy(__v_1)) __v_1
                else (Core_ui_styling_style_scope.tagToScopeTag.get(tag) ?: "undefined")
            }
            if ((!scopedTag.isNullOrEmpty() && !jsIsNullish(tag))) {
                Core_ui_styling_style_scope.tagToScopeTag.set(tag, scopedTag)
            }
            for (entry in ((selectors ?: jsObjectRequired()) ?: jsObjectRequired())) {
                (entry ?: jsCannotSet("tag")).tag = tag
                (entry ?: jsCannotSet("scopedTag")).scopedTag = scopedTag
            }
            for (entry in ((keyframes ?: jsObjectRequired()) ?: jsObjectRequired())) {
                jsSet(entry, "tag", tag)
                jsSet(entry, "scopedTag", scopedTag)
            }
            val stylesheet: Object_selectors_keyframes_layers_tag_scopedTag =
                Object_selectors_keyframes_layers_tag_scopedTag(
                    selectors = (selectors ?: jsObjectRequired()),
                    keyframes = (keyframes ?: jsObjectRequired()),
                    layers = (layers ?: jsObjectRequired()),
                    tag = tag,
                    scopedTag = scopedTag,
                )
            Core_ui_styling_style_scope.applicationAdditionalStylesheets.splice(
                (if (index == -1.0)
                    Core_ui_styling_style_scope.applicationAdditionalStylesheets.length
                else index),
                0.0,
                stylesheet,
            )
        }
        if (hasContent || index != -1.0) {
            Core_ui_styling_style_scope.invalidateAdditionalCss(index != -1.0)
            return true
        }
        return false
    }

    fun addTaggedAdditionalCSS(cssText: String?, tag: Any? = null): Boolean {
        return Core_ui_styling_style_scope.registerAdditionalStylesheet(
            CSSSource.fromDetect(cssText),
            tag,
        )
    }

    /** Replace a tagged stylesheet at its existing cascade position. */
    fun replaceTaggedAdditionalCSS(css: Any?, tag: Any?): Boolean {
        return Core_ui_styling_style_scope.registerAdditionalStylesheet(
            CSSSource.fromDetect(css),
            tag,
            true,
        )
    }

    @JvmField var onCssChanged: Any? = null

    fun onLiveSync(args: Any?) {
        jsCall(
            Core_ui_styling_style_scope.loadCss,
            Core_application_application.Application.getCssFileName(),
            jsNull,
            jsNull,
        )
    }

    @JvmField var loadCss: Any? = null
    @JvmField var loadAppCSS: Any? = null

    fun trackedNamesEqual(a: JSSet<String>?, b: JSSet<String>?): Boolean {
        if (a === b) {
            return true
        }
        if (
            !jsTruthy(a) ||
                !jsTruthy(b) ||
                (a ?: jsCannotRead("size")).size != (b ?: jsCannotRead("size")).size
        ) {
            return false
        }
        for (name in ((a ?: jsObjectRequired()) ?: jsObjectRequired())) {
            if (!((b ?: jsCannotRead("has")).has(name))) {
                return false
            }
        }
        return true
    }

    /** Two empty maps compare equal even when they are different objects. */
    fun changeMapsEqual(applied: Any?, current: Any?): Boolean {
        if (jsStrictEquals(applied, current)) {
            return true
        }
        if (
            jsConvertedNumberOrNull(jsGet(applied, "size")) !=
                jsConvertedNumberOrNull(jsGet(current, "size"))
        ) {
            return false
        }
        kotlin.run {
            val __it1 = jsIteratorOf(applied)
            try {
                while (__it1.jsAdvance()) {
                    val view: ViewBase =
                        jsCastCarried(jsField(__it1.jsCurrent, "0"), ViewBase::class.java)
                    val changes: Any? = jsField(__it1.jsCurrent, "1")
                    kotlin.run {
                        val currentChanges: Any? = jsCallMethod(current, "get", view)
                        if (
                            !jsTruthy(currentChanges) ||
                                !Core_ui_styling_style_scope.trackedNamesEqual(
                                    jsAs<JSSet<String>?>(
                                        jsJavaArgument(jsGet(changes, "attributes"))
                                    ),
                                    jsAs<JSSet<String>?>(
                                        jsJavaArgument(jsGet(currentChanges, "attributes"))
                                    ),
                                ) ||
                                !Core_ui_styling_style_scope.trackedNamesEqual(
                                    jsAs<JSSet<String>?>(
                                        jsJavaArgument(jsGet(changes, "pseudoClasses"))
                                    ),
                                    jsAs<JSSet<String>?>(
                                        jsJavaArgument(jsGet(currentChanges, "pseudoClasses"))
                                    ),
                                )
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

    fun resolveFileNameFromUrl(
        url: String?,
        appDirectory: String?,
        fileExists: (String) -> Boolean,
        importSource: String? = null,
    ): String {
        var fileName: String =
            (if (jsTypeof(url) == "string")
                jsTrim((((url ?: "undefined") ?: jsCannotRead("trim")) ?: jsCannotRead("trim")))
            else "")
        fileName =
            jsConvertedStringOrEmpty((Core_utils_file_url.appRelativePath(fileName) ?: fileName))
        val isAbsolutePath: Boolean = jsIndexOf(fileName, "/") == 0.0
        val absolutePath: String =
            (if (isAbsolutePath) fileName
            else
                org.nativescript.kit.path.join(
                    JSArray<String>(
                        listOf<String>(((appDirectory ?: "undefined") ?: "undefined"), fileName)
                    )
                ))
        if (fileExists(absolutePath)) {
            return absolutePath
        }
        if (!isAbsolutePath) {
            if (
                (jsCharAtOrNull(fileName, 0.0) ?: "undefined") == "~" &&
                    (jsCharAtOrNull(fileName, 1.0) ?: "undefined") != "/" &&
                    (jsCharAtOrNull(fileName, 1.0) ?: "undefined") != "\""
            ) {
                fileName = jsSubstring(fileName, 1.0)
            }
            if (!importSource.isNullOrEmpty()) {
                val importFile: String =
                    Core_ui_styling_style_scope.resolveFilePathFromImport(importSource, fileName)
                if (fileExists(importFile)) {
                    return importFile
                }
            }
            val external: String =
                org.nativescript.kit.path.join(
                    JSArray<String>(
                        listOf<String>(
                            ((appDirectory ?: "undefined") ?: "undefined"),
                            "tns_modules",
                            fileName,
                        )
                    )
                )
            if (fileExists(external)) {
                return external
            }
        }
        return ""
    }

    fun resolveFilePathFromImport(importSource: String?, fileName: String?): String {
        val importSourceParts: JSArray<String?>? =
            jsUnchecked<JSArray<String?>>(
                jsSplitUntyped(
                    (((importSource ?: "undefined") ?: jsCannotRead("split"))
                        ?: jsCannotRead("split")),
                    org.nativescript.kit.path.separator,
                )
            )
        val fileNameParts: JSArray<String?>? =
            jsUnchecked<JSArray<String?>>(
                    jsSplitUntyped(
                        (((fileName ?: "undefined") ?: jsCannotRead("split"))
                            ?: jsCannotRead("split")),
                        org.nativescript.kit.path.separator,
                    )
                )
                .filter({ p: String? ->
                    !Core_ui_styling_style_scope.isCurrentDirectory(p)
                })
        (importSourceParts ?: jsCannotRead("pop")).pop()
        (fileNameParts ?: jsCannotRead("forEach")).forEach({ p: String? ->
            (if (Core_ui_styling_style_scope.isParentDirectory(p))
                (importSourceParts ?: jsCannotRead("pop")).pop()
            else (importSourceParts ?: jsCannotRead("push")).push(p))
        })
        return (importSourceParts ?: jsCannotRead("join")).join(
            jsToString(org.nativescript.kit.path.separator)
        )
    }

    @get:JvmName("__get_inlineStyleProperties")
    @set:JvmName("__set_inlineStyleProperties")
    lateinit var inlineStyleProperties: JSWeakMap<ViewBase, JSSet<String>>

    fun setInlineValue(view: ViewBase?, property: String?, value: Any?) {
        if (
            jsHasKey((view ?: jsCannotRead("style")).style, jsToString((property ?: "undefined")))
        ) {
            jsSet(
                (view ?: jsCannotRead("style")).style,
                jsToString((property ?: "undefined")),
                value,
            )
        } else {
            jsSet(view, jsToString((property ?: "undefined")), value)
        }
    }

    fun unsetInlineValue(view: ViewBase?, property: String?) {
        try {
            Core_ui_styling_style_scope.setInlineValue(
                view,
                property,
                Core_ui_core_properties_property_shared.unsetValue,
            )
        } catch (__e_1: Throwable) {
            val e: Any? = jsCaught(__e_1)
            org.nativescript.kit.Trace.write(
                "Failed to unset property [${jsToString((property ?: "undefined"))}] on ${jsToStringThrowing(view)}. ${jsToStringThrowing(e)}",
                org.nativescript.kit.Trace.categories.Error,
                org.nativescript.kit.Trace.messageType.error,
            )
        }
    }

    @JvmField var applyInlineStyle: Any? = null

    fun isCurrentDirectory(uriPart: String?): Boolean {
        return uriPart == "."
    }

    fun isParentDirectory(uriPart: String?): Boolean {
        return uriPart == ".."
    }

    fun isMedia(node: Any?): Boolean {
        return jsStrictEquals(jsGet(node, "type"), "media")
    }

    fun isKeyframe(node: Any?): Boolean {
        return jsStrictEquals(jsGet(node, "type"), "keyframes")
    }

    fun isLayer(node: Any?): Boolean {
        return jsStrictEquals(jsGet(node, "type"), "layer")
    }

    fun isRule(node: Any?): Boolean {
        return jsStrictEquals(jsGet(node, "type"), "rule")
    }

    fun __init() {
        try {
            try {
                if (jsTruthy(jsGetOptional(jsGlobalThis, "appConfig"))) {
                    if (
                        jsStrictEquals(
                            jsGet(jsGetOptional(jsGlobalThis, "appConfig"), "cssParser"),
                            "rework",
                        )
                    ) {
                        Core_ui_styling_style_scope.parser = "rework"
                    } else if (
                        jsStrictEquals(
                            jsGet(jsGetOptional(jsGlobalThis, "appConfig"), "cssParser"),
                            "nativescript",
                        )
                    ) {
                        Core_ui_styling_style_scope.parser = "nativescript"
                    }
                }
            } catch (__e_1: Throwable) {}

            animationsSymbol = jsSymbol("animations")
            animationVariablesSymbol = jsSymbol("animationVariables")
            keyframeVariablesSymbol = jsSymbol("keyframeVariables")
            kebabCasePattern = jsRegExpLiteral("-([a-z])", "g")
            onCssChanged =
                Core_profiling_index.profile(
                    "\"style-scope\".onCssChanged",
                    { args: Any? ->
                        if (
                            jsTruthy(jsConvertedStringOrNull(jsGet(args, "cssText")))
                        ) {
                            Core_ui_styling_style_scope.registerAdditionalStylesheet(
                                CSSSource.fromSource(
                                    jsConvertedStringOrNull(jsGet(args, "cssText")),
                                    jsConvertedStringOrNull(jsGet(args, "cssFile")),
                                )
                            )
                        } else if (
                            jsTruthy(jsConvertedStringOrNull(jsGet(args, "cssFile")))
                        ) {
                            jsCall(
                                Core_ui_styling_style_scope.loadCss,
                                jsGet(args, "cssFile"),
                                jsNull,
                                jsNull,
                            )
                        }
                    },
                )
            loadCss =
                Core_profiling_index.profile(
                    "\"style-scope\".loadCss",
                    fn3@{ cssModule: String? ->
                        var cssModule = cssModule
                        if (cssModule.isNullOrEmpty()) {
                            return@fn3
                        }
                        if (
                            jsStartsWith(
                                (((cssModule ?: "undefined") ?: jsCannotRead("startsWith"))
                                    ?: jsCannotRead("startsWith")),
                                "./",
                            )
                        ) {
                            cssModule =
                                jsSubstring(
                                    (((cssModule ?: "undefined") ?: jsCannotRead("substring"))
                                        ?: jsCannotRead("substring")),
                                    2.0,
                                )
                        }
                        val __d_1: CSSSource =
                            (CSSSource.fromURI(cssModule) ?: jsObjectRequired())
                        val selectors: JSArray<RuleSet>? = __d_1.selectors
                        val keyframes: JSArray<Any?>? = __d_1.keyframes
                        val layers: JSArray<Any?>? = __d_1.layers
                        var updated: Boolean = false
                        if (
                            (selectors ?: jsCannotRead("length")).length > 0.0 ||
                                (Core_ui_styling_style_scope.applicationCssSelectors
                                        ?: jsCannotRead("length"))
                                    .length > 0.0
                        ) {
                            Core_ui_styling_style_scope
                                .applicationSelectorsResetVersion += 1.0
                            Core_ui_styling_style_scope.applicationCssSelectors =
                                selectors
                            Core_ui_styling_style_scope.mergeCssSelectors()
                            updated = true
                        }
                        if (
                            (keyframes ?: jsCannotRead("length")).length > 0.0 ||
                                (Core_ui_styling_style_scope.applicationCssKeyframes
                                        ?: jsCannotRead("length"))
                                    .length > 0.0
                        ) {
                            Core_ui_styling_style_scope.applicationCssKeyframes =
                                keyframes
                            Core_ui_styling_style_scope.mergeCssKeyframes()
                            updated = true
                        }
                        if (
                            (jsTruthy((layers ?: jsCannotRead("length")).length) ||
                                jsTruthy(
                                    (Core_ui_styling_style_scope.applicationCssLayers
                                            ?: jsCannotRead("length"))
                                        .length
                                ))
                        ) {
                            Core_ui_styling_style_scope.applicationCssLayers = layers
                            updated = true
                        }
                        if (updated) {
                            Core_ui_styling_style_scope
                                .applicationCssSelectorVersion += 1.0
                        }
                    },
                )
            jsCallMethod(
                jsGet(Core_globals_global_utils.getNativeScriptGlobals(), "events"),
                "on",
                "cssChanged",
                Core_ui_styling_style_scope.onCssChanged,
            )
            jsCallMethod(
                jsGet(Core_globals_global_utils.getNativeScriptGlobals(), "events"),
                "on",
                "livesync",
                Core_ui_styling_style_scope::onLiveSync,
            )
            loadAppCSS =
                Core_profiling_index.profile(
                    "\"style-scope\".loadAppCSS",
                    { args: Any? ->
                        jsCall(
                            Core_ui_styling_style_scope.loadCss,
                            jsGet(args, "cssFile"),
                            jsNull,
                            jsNull,
                        )
                        jsCallMethod(
                            jsGet(Core_globals_global_utils.getNativeScriptGlobals(), "events"),
                            "off",
                            "loadAppCss",
                            Core_ui_styling_style_scope.loadAppCSS,
                        )
                    },
                )
            if (Core_application_application.Application.hasLaunched()) {
                jsCall(
                    Core_ui_styling_style_scope.loadAppCSS,
                    jsObjectOf(
                        "eventName" to "loadAppCss",
                        "object" to Core_application_application.Application,
                        "cssFile" to Core_application_application.Application.getCssFileName(),
                    ),
                    jsNull,
                    jsNull,
                )
            } else {
                jsCallMethod(
                    jsGet(Core_globals_global_utils.getNativeScriptGlobals(), "events"),
                    "on",
                    "loadAppCss",
                    Core_ui_styling_style_scope.loadAppCSS,
                )
            }
            CssState.emptyChangeMap = jsFreeze(JSMap<Any?, Any?>())
            CssState.emptyAnimationArray =
                jsUnlessNullish(jsFreeze(JSArray<Any?>())) {
                    jsArrayFrom(it) { jsCastCarried(it, KeyframeAnimation::class.java) }
                }
            jsSet(
                JSPrototypes.of(CssState::class.java),
                "_appliedChangeMap",
                CssState.emptyChangeMap,
            )
            jsSet(
                JSPrototypes.of(CssState::class.java),
                "_appliedAnimations",
                CssState.emptyAnimationArray,
            )
            inlineStyleProperties = JSWeakMap<ViewBase, JSSet<String>>()
            applyInlineStyle =
                Core_profiling_index.profile(
                    "applyInlineStyle",
                    { view: ViewBase?, styleStr: String? ->
                        val localStyle: String =
                            "local { ${jsToString((styleStr ?: "undefined"))} }"
                        val inlineRuleSet: JSArray<RuleSet>? =
                            (CSSSource.fromSource(localStyle) ?: jsCannotRead("selectors"))
                                .selectors
                        val declarations: JSArray<Any?>? =
                            ((inlineRuleSet ?: jsCannotRead("0")).element(0.0)
                                    ?: jsCannotRead("declarations"))
                                .declarations
                        ((view ?: jsCannotRead("style")).style
                                ?: jsCannotRead("resetUnscopedCssVariables"))
                            .resetUnscopedCssVariables()
                        var declared: JSSet<String>? = null
                        (declarations ?: jsCannotRead("forEach")).forEach({ d: Any? ->
                            val property: String? =
                                jsConvertedStringOrNull(jsGet(d, "property"))
                            if (
                                Core_ui_core_properties_index.isCssVariable(property)
                            ) {
                                ((view ?: jsCannotRead("style")).style
                                        ?: jsCannotRead("setUnscopedCssVariable"))
                                    .setUnscopedCssVariable(
                                        property,
                                        jsConvertedStringOrNull(jsGet(d, "value")),
                                    )
                            } else {
                                if (!jsTruthy(declared)) {
                                    declared = JSSet<String>()
                                }
                                (declared ?: jsCannotRead("add")).add(
                                    (property ?: "undefined")
                                )
                            }
                        })
                        val previous: JSSet<String>? =
                            Core_ui_styling_style_scope.inlineStyleProperties.get(
                                (view ?: jsObjectRequired())
                            )
                        if (jsTruthy(previous)) {
                            (previous ?: jsCannotRead("forEach")).forEach({
                                property: Any?,
                                _: String? ->
                                if (
                                    !jsTruthy(declared?.has(jsConvertedStringOrEmpty(property)))
                                ) {
                                    Core_ui_styling_style_scope.unsetInlineValue(
                                        view,
                                        jsConvertedStringOrNull(property),
                                    )
                                }
                            })
                        }
                        var resolvedShorthands: JSMap<CssPendingSubstitution, Any?>? =
                            null
                        var applied: JSSet<String>? = null
                        (declarations ?: jsCannotRead("forEach")).forEach(
                            fn11@{ d: Any? ->
                                val property: String? =
                                    jsConvertedStringOrNull(jsGet(d, "property"))
                                try {
                                    if (
                                        Core_ui_core_properties_index.isCssVariable(property)
                                    ) {
                                        return@fn11
                                    }
                                    if (
                                        Core_ui_core_properties_index._isCssPendingSubstitution(
                                            jsGet(d, "value")
                                        )
                                    ) {
                                        if (!jsTruthy(resolvedShorthands)) {
                                            resolvedShorthands =
                                                JSMap<CssPendingSubstitution, Any?>()
                                        }
                                        var resolved: Any? =
                                            (resolvedShorthands ?: jsCannotRead("get")).get(
                                                jsUnchecked<CssPendingSubstitution>(
                                                    jsCast(
                                                        jsGet(d, "value"),
                                                        CssPendingSubstitution::class.java,
                                                    )
                                                )
                                            )
                                        if (!jsTruthy(resolved)) {
                                            resolved =
                                                Core_ui_core_properties_index
                                                    ._substituteCssShorthand(
                                                        view,
                                                        jsCast(
                                                            jsGet(d, "value"),
                                                            CssPendingSubstitution::class.java,
                                                        ),
                                                    )
                                            (resolvedShorthands
                                                    ?: jsCannotRead("set"))
                                                .set(
                                                    jsUnchecked<CssPendingSubstitution>(
                                                        jsCast(
                                                            jsGet(d, "value"),
                                                            CssPendingSubstitution::class.java,
                                                        )
                                                    ),
                                                    resolved,
                                                )
                                        }
                                        Core_ui_core_properties_index
                                            ._setLocalCssShorthandValue(
                                                (view ?: jsCannotRead("style")).style,
                                                property,
                                                jsCast(
                                                    jsGet(d, "value"),
                                                    CssPendingSubstitution::class.java,
                                                ),
                                                resolved,
                                            )
                                    } else if (
                                        jsHasKey(
                                            (view ?: jsCannotRead("style")).style,
                                            jsToString(property),
                                        )
                                    ) {
                                        jsSet(
                                            (view ?: jsCannotRead("style")).style,
                                            jsToString(property),
                                            jsGet(d, "value"),
                                        )
                                    } else {
                                        jsSet(
                                            view,
                                            jsToString(property),
                                            Core_ui_core_properties_index._evaluateCssExpressions(
                                                view,
                                                property,
                                                jsConvertedStringOrNull(jsGet(d, "value")),
                                            ),
                                        )
                                    }
                                    if (!jsTruthy(applied)) {
                                        applied = JSSet<String>()
                                    }
                                    (applied ?: jsCannotRead("add")).add(
                                        (property ?: "undefined")
                                    )
                                } catch (__e_2: Throwable) {
                                    val e: Any? = jsCaught(__e_2)
                                    org.nativescript.kit.Trace.write(
                                        "Failed to apply property [${jsToString(jsConvertedStringOrNull(jsGet(d, "property")))}] with value [${jsToStringThrowing(jsGet(d, "value"))}] to ${jsToStringThrowing(view)}. ${jsToStringThrowing(e)}",
                                        org.nativescript.kit.Trace.categories.Error,
                                        org.nativescript.kit.Trace.messageType.error,
                                    )
                                }
                            }
                        )
                        declared?.forEach({ property: Any?, _: String? ->
                            if (
                                (!jsTruthy(applied?.has(jsConvertedStringOrEmpty(property))) &&
                                    jsTruthy(previous?.has(jsConvertedStringOrEmpty(property))))
                            ) {
                                Core_ui_styling_style_scope.unsetInlineValue(
                                    view,
                                    jsConvertedStringOrNull(property),
                                )
                            }
                        })
                        val current: JSSet<String>? =
                            Core_ui_styling_style_scope.inlineStyleProperties.get(
                                (view ?: jsObjectRequired())
                            )
                        var tracked: JSSet<String>? = applied
                        if ((current !== previous && jsTruthy(current))) {
                            tracked =
                                JSSet<String>(
                                    ((current ?: jsObjectRequired()) ?: jsObjectRequired())
                                )
                            applied?.forEach({ property: Any?, _: String? ->
                                (tracked ?: jsCannotRead("add")).add(
                                    jsConvertedStringOrEmpty(property)
                                )
                            })
                        }
                        if (jsTruthy(tracked)) {
                            Core_ui_styling_style_scope.inlineStyleProperties.set(
                                jsUnchecked<ViewBase>(view),
                                jsUnchecked<JSSet<String>>(tracked),
                            )
                        } else {
                            Core_ui_styling_style_scope.inlineStyleProperties.delete(
                                jsUnchecked<ViewBase>(view)
                            )
                        }
                        (view ?: jsCannotRead("_onCssStateChange"))
                            ._onCssStateChange()
                    },
                )
        } catch (__e: Throwable) {
            jsReportThrown(__e)
        }
    }
}
