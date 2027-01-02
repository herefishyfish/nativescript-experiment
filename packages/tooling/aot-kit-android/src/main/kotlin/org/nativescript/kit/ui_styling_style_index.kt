// Generated from @nativescript/core by tools/kit: edit core, not this file.
package org.nativescript.kit

import androidx.annotation.UiThread

@UiThread
open class Style : Observable, JSStringConvertible {
    init {
        if (jsMade != null) jsMadeLevel(this, listOf("unscopedCssVariables", "scopedCssVariables"))
    }

    @JvmField var unscopedCssVariables: JSMap<String, String>? = JSMap<String, String>()
    @JvmField var scopedCssVariables: JSMap<String, String>? = JSMap<String, String>()
    open var fontInternal: Font__font_android?
        get() = jsCast(jsExpandoGet(this, "fontInternal"), Font__font_android::class.java)
        set(value) {
            jsExpandoSet(this, "fontInternal", value)
        }

    open var iconFontFamily: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "iconFontFamily"))
        set(value) {
            jsExpandoSet(this, "iconFontFamily", value)
        }

    /** This property ensures inheritance of a11y scale among views. */
    open var fontScaleInternal: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "fontScaleInternal"))
        set(value) {
            jsExpandoSet(this, "fontScaleInternal", value)
        }

    open var backgroundInternal: Background?
        get() = jsCast(jsExpandoGet(this, "backgroundInternal"), Background::class.java)
        set(value) {
            jsExpandoSet(this, "backgroundInternal", value)
        }

    open var paddingInternal: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "paddingInternal"))
        set(value) {
            jsExpandoSet(this, "paddingInternal", value)
        }

    open var rotate: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "rotate"))
        set(value) {
            jsExpandoSet(this, "rotate", value)
        }

    open var rotateX: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "rotateX"))
        set(value) {
            jsExpandoSet(this, "rotateX", value)
        }

    open var rotateY: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "rotateY"))
        set(value) {
            jsExpandoSet(this, "rotateY", value)
        }

    open var perspective: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "perspective"))
        set(value) {
            jsExpandoSet(this, "perspective", value)
        }

    open var scaleX: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "scaleX"))
        set(value) {
            jsExpandoSet(this, "scaleX", value)
        }

    open var scaleY: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "scaleY"))
        set(value) {
            jsExpandoSet(this, "scaleY", value)
        }

    open var translateX: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "translateX"))
        set(value) {
            jsExpandoSet(this, "translateX", value)
        }

    open var translateY: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "translateY"))
        set(value) {
            jsExpandoSet(this, "translateY", value)
        }

    open var clipPath: Any?
        get() = jsExpandoGet(this, "clipPath")
        set(value) {
            jsExpandoSet(this, "clipPath", value)
        }

    open var color: Color?
        get() = jsCast(jsExpandoGet(this, "color"), Color::class.java)
        set(value) {
            jsExpandoSet(this, "color", value)
        }

    open var tintColor: Color?
        get() = jsCast(jsExpandoGet(this, "tintColor"), Color::class.java)
        set(value) {
            jsExpandoSet(this, "tintColor", value)
        }

    open var placeholderColor: Color?
        get() = jsCast(jsExpandoGet(this, "placeholderColor"), Color::class.java)
        set(value) {
            jsExpandoSet(this, "placeholderColor", value)
        }

    open var background: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "background"))
        set(value) {
            jsExpandoSet(this, "background", value)
        }

    open var backgroundColor: Color?
        get() = jsCast(jsExpandoGet(this, "backgroundColor"), Color::class.java)
        set(value) {
            jsExpandoSet(this, "backgroundColor", value)
        }

    open var backgroundImage: Any?
        get() = jsExpandoGet(this, "backgroundImage")
        set(value) {
            jsExpandoSet(this, "backgroundImage", value)
        }

    open var backgroundRepeat: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "backgroundRepeat"))
        set(value) {
            jsExpandoSet(this, "backgroundRepeat", value)
        }

    open var backgroundSize: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "backgroundSize"))
        set(value) {
            jsExpandoSet(this, "backgroundSize", value)
        }

    open var backgroundPosition: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "backgroundPosition"))
        set(value) {
            jsExpandoSet(this, "backgroundPosition", value)
        }

    open var borderColor: Any?
        get() = jsExpandoGet(this, "borderColor")
        set(value) {
            jsExpandoSet(this, "borderColor", value)
        }

    open var borderTopColor: Color?
        get() = jsCast(jsExpandoGet(this, "borderTopColor"), Color::class.java)
        set(value) {
            jsExpandoSet(this, "borderTopColor", value)
        }

    open var borderRightColor: Color?
        get() = jsCast(jsExpandoGet(this, "borderRightColor"), Color::class.java)
        set(value) {
            jsExpandoSet(this, "borderRightColor", value)
        }

    open var borderBottomColor: Color?
        get() = jsCast(jsExpandoGet(this, "borderBottomColor"), Color::class.java)
        set(value) {
            jsExpandoSet(this, "borderBottomColor", value)
        }

    open var borderLeftColor: Color?
        get() = jsCast(jsExpandoGet(this, "borderLeftColor"), Color::class.java)
        set(value) {
            jsExpandoSet(this, "borderLeftColor", value)
        }

    open var borderWidth: Any?
        get() = jsExpandoGet(this, "borderWidth")
        set(value) {
            jsExpandoSet(this, "borderWidth", value)
        }

    open var borderTopWidth: Any?
        get() = jsExpandoGet(this, "borderTopWidth")
        set(value) {
            jsExpandoSet(this, "borderTopWidth", value)
        }

    open var borderRightWidth: Any?
        get() = jsExpandoGet(this, "borderRightWidth")
        set(value) {
            jsExpandoSet(this, "borderRightWidth", value)
        }

    open var borderBottomWidth: Any?
        get() = jsExpandoGet(this, "borderBottomWidth")
        set(value) {
            jsExpandoSet(this, "borderBottomWidth", value)
        }

    open var borderLeftWidth: Any?
        get() = jsExpandoGet(this, "borderLeftWidth")
        set(value) {
            jsExpandoSet(this, "borderLeftWidth", value)
        }

    open var borderRadius: Any?
        get() = jsExpandoGet(this, "borderRadius")
        set(value) {
            jsExpandoSet(this, "borderRadius", value)
        }

    open var borderTopLeftRadius: Any?
        get() = jsExpandoGet(this, "borderTopLeftRadius")
        set(value) {
            jsExpandoSet(this, "borderTopLeftRadius", value)
        }

    open var borderTopRightRadius: Any?
        get() = jsExpandoGet(this, "borderTopRightRadius")
        set(value) {
            jsExpandoSet(this, "borderTopRightRadius", value)
        }

    open var borderBottomRightRadius: Any?
        get() = jsExpandoGet(this, "borderBottomRightRadius")
        set(value) {
            jsExpandoSet(this, "borderBottomRightRadius", value)
        }

    open var borderBottomLeftRadius: Any?
        get() = jsExpandoGet(this, "borderBottomLeftRadius")
        set(value) {
            jsExpandoSet(this, "borderBottomLeftRadius", value)
        }

    /**
     * The curve used to round the corners: 'round' (circular arcs, the default) or 'squircle'
     * (Apple's continuous corner curve). iOS only; Android always renders circular corners.
     */
    open var cornerShape: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "cornerShape"))
        set(value) {
            jsExpandoSet(this, "cornerShape", value)
        }

    open var boxShadow: Any?
        get() = jsExpandoGet(this, "boxShadow")
        set(value) {
            jsExpandoSet(this, "boxShadow", value)
        }

    open var direction: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "direction"))
        set(value) {
            jsExpandoSet(this, "direction", value)
        }

    open var fontSize: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "fontSize"))
        set(value) {
            jsExpandoSet(this, "fontSize", value)
        }

    open var fontFamily: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "fontFamily"))
        set(value) {
            jsExpandoSet(this, "fontFamily", value)
        }

    open var fontStyle: Any?
        get() = jsExpandoGet(this, "fontStyle")
        set(value) {
            jsExpandoSet(this, "fontStyle", value)
        }

    open var fontWeight: Any?
        get() = jsExpandoGet(this, "fontWeight")
        set(value) {
            jsExpandoSet(this, "fontWeight", value)
        }

    open var fontVariationSettings: JSArray<Any?>?
        get() =
            jsUnlessNullish(jsExpandoGet(this, "fontVariationSettings")) { jsArrayFrom(it) { it } }
        set(value) {
            jsExpandoSet(this, "fontVariationSettings", value)
        }

    open var font: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "font"))
        set(value) {
            jsExpandoSet(this, "font", value)
        }

    open var maxLines: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "maxLines"))
        set(value) {
            jsExpandoSet(this, "maxLines", value)
        }

    open var androidElevation: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "androidElevation"))
        set(value) {
            jsExpandoSet(this, "androidElevation", value)
        }

    open var androidDynamicElevationOffset: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "androidDynamicElevationOffset"))
        set(value) {
            jsExpandoSet(this, "androidDynamicElevationOffset", value)
        }

    open var zIndex: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "zIndex"))
        set(value) {
            jsExpandoSet(this, "zIndex", value)
        }

    open var opacity: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "opacity"))
        set(value) {
            jsExpandoSet(this, "opacity", value)
        }

    open var visibility: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "visibility"))
        set(value) {
            jsExpandoSet(this, "visibility", value)
        }

    open var letterSpacing: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "letterSpacing"))
        set(value) {
            jsExpandoSet(this, "letterSpacing", value)
        }

    open var lineHeight: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "lineHeight"))
        set(value) {
            jsExpandoSet(this, "lineHeight", value)
        }

    open var textAlignment: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "textAlignment"))
        set(value) {
            jsExpandoSet(this, "textAlignment", value)
        }

    open var textDecoration: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "textDecoration"))
        set(value) {
            jsExpandoSet(this, "textDecoration", value)
        }

    open var textTransform: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "textTransform"))
        set(value) {
            jsExpandoSet(this, "textTransform", value)
        }

    open var textShadow: Any?
        get() = jsExpandoGet(this, "textShadow")
        set(value) {
            jsExpandoSet(this, "textShadow", value)
        }

    open var textStroke: Any?
        get() = jsExpandoGet(this, "textStroke")
        set(value) {
            jsExpandoSet(this, "textStroke", value)
        }

    open var whiteSpace: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "whiteSpace"))
        set(value) {
            jsExpandoSet(this, "whiteSpace", value)
        }

    open var textOverflow: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "textOverflow"))
        set(value) {
            jsExpandoSet(this, "textOverflow", value)
        }

    open var minWidth: Any?
        get() = jsExpandoGet(this, "minWidth")
        set(value) {
            jsExpandoSet(this, "minWidth", value)
        }

    open var minHeight: Any?
        get() = jsExpandoGet(this, "minHeight")
        set(value) {
            jsExpandoSet(this, "minHeight", value)
        }

    open var maxWidth: Any?
        get() = jsExpandoGet(this, "maxWidth")
        set(value) {
            jsExpandoSet(this, "maxWidth", value)
        }

    open var maxHeight: Any?
        get() = jsExpandoGet(this, "maxHeight")
        set(value) {
            jsExpandoSet(this, "maxHeight", value)
        }

    open var width: Any?
        get() = jsExpandoGet(this, "width")
        set(value) {
            jsExpandoSet(this, "width", value)
        }

    open var height: Any?
        get() = jsExpandoGet(this, "height")
        set(value) {
            jsExpandoSet(this, "height", value)
        }

    open var margin: Any?
        get() = jsExpandoGet(this, "margin")
        set(value) {
            jsExpandoSet(this, "margin", value)
        }

    open var marginLeft: Any?
        get() = jsExpandoGet(this, "marginLeft")
        set(value) {
            jsExpandoSet(this, "marginLeft", value)
        }

    open var marginTop: Any?
        get() = jsExpandoGet(this, "marginTop")
        set(value) {
            jsExpandoSet(this, "marginTop", value)
        }

    open var marginRight: Any?
        get() = jsExpandoGet(this, "marginRight")
        set(value) {
            jsExpandoSet(this, "marginRight", value)
        }

    open var marginBottom: Any?
        get() = jsExpandoGet(this, "marginBottom")
        set(value) {
            jsExpandoSet(this, "marginBottom", value)
        }

    open var padding: Any?
        get() = jsExpandoGet(this, "padding")
        set(value) {
            jsExpandoSet(this, "padding", value)
        }

    open var paddingLeft: Any?
        get() = jsExpandoGet(this, "paddingLeft")
        set(value) {
            jsExpandoSet(this, "paddingLeft", value)
        }

    open var paddingTop: Any?
        get() = jsExpandoGet(this, "paddingTop")
        set(value) {
            jsExpandoSet(this, "paddingTop", value)
        }

    open var paddingRight: Any?
        get() = jsExpandoGet(this, "paddingRight")
        set(value) {
            jsExpandoSet(this, "paddingRight", value)
        }

    open var paddingBottom: Any?
        get() = jsExpandoGet(this, "paddingBottom")
        set(value) {
            jsExpandoSet(this, "paddingBottom", value)
        }

    open var gap: Any?
        get() = jsExpandoGet(this, "gap")
        set(value) {
            jsExpandoSet(this, "gap", value)
        }

    open var rowGap: Any?
        get() = jsExpandoGet(this, "rowGap")
        set(value) {
            jsExpandoSet(this, "rowGap", value)
        }

    open var columnGap: Any?
        get() = jsExpandoGet(this, "columnGap")
        set(value) {
            jsExpandoSet(this, "columnGap", value)
        }

    open var horizontalAlignment: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "horizontalAlignment"))
        set(value) {
            jsExpandoSet(this, "horizontalAlignment", value)
        }

    open var verticalAlignment: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "verticalAlignment"))
        set(value) {
            jsExpandoSet(this, "verticalAlignment", value)
        }

    open var tabTextFontSize: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "tabTextFontSize"))
        set(value) {
            jsExpandoSet(this, "tabTextFontSize", value)
        }

    open var tabTextColor: Color?
        get() = jsCast(jsExpandoGet(this, "tabTextColor"), Color::class.java)
        set(value) {
            jsExpandoSet(this, "tabTextColor", value)
        }

    open var tabBackgroundColor: Color?
        get() = jsCast(jsExpandoGet(this, "tabBackgroundColor"), Color::class.java)
        set(value) {
            jsExpandoSet(this, "tabBackgroundColor", value)
        }

    open var selectedTabTextColor: Color?
        get() = jsCast(jsExpandoGet(this, "selectedTabTextColor"), Color::class.java)
        set(value) {
            jsExpandoSet(this, "selectedTabTextColor", value)
        }

    open var androidSelectedTabHighlightColor: Color?
        get() = jsCast(jsExpandoGet(this, "androidSelectedTabHighlightColor"), Color::class.java)
        set(value) {
            jsExpandoSet(this, "androidSelectedTabHighlightColor", value)
        }

    open var separatorColor: Color?
        get() = jsCast(jsExpandoGet(this, "separatorColor"), Color::class.java)
        set(value) {
            jsExpandoSet(this, "separatorColor", value)
        }

    open var selectedBackgroundColor: Color?
        get() = jsCast(jsExpandoGet(this, "selectedBackgroundColor"), Color::class.java)
        set(value) {
            jsExpandoSet(this, "selectedBackgroundColor", value)
        }

    open var selectedTextColor: Color?
        get() = jsCast(jsExpandoGet(this, "selectedTextColor"), Color::class.java)
        set(value) {
            jsExpandoSet(this, "selectedTextColor", value)
        }

    open var statusBarStyle: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "statusBarStyle"))
        set(value) {
            jsExpandoSet(this, "statusBarStyle", value)
        }

    open var androidStatusBarBackground: Color?
        get() = jsCast(jsExpandoGet(this, "androidStatusBarBackground"), Color::class.java)
        set(value) {
            jsExpandoSet(this, "androidStatusBarBackground", value)
        }

    open var androidContentInset: Any?
        get() = jsExpandoGet(this, "androidContentInset")
        set(value) {
            jsExpandoSet(this, "androidContentInset", value)
        }

    open var androidContentInsetLeft: Any?
        get() = jsExpandoGet(this, "androidContentInsetLeft")
        set(value) {
            jsExpandoSet(this, "androidContentInsetLeft", value)
        }

    open var androidContentInsetRight: Any?
        get() = jsExpandoGet(this, "androidContentInsetRight")
        set(value) {
            jsExpandoSet(this, "androidContentInsetRight", value)
        }

    open var flexDirection: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "flexDirection"))
        set(value) {
            jsExpandoSet(this, "flexDirection", value)
        }

    open var flexWrap: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "flexWrap"))
        set(value) {
            jsExpandoSet(this, "flexWrap", value)
        }

    open var justifyContent: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "justifyContent"))
        set(value) {
            jsExpandoSet(this, "justifyContent", value)
        }

    open var alignItems: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "alignItems"))
        set(value) {
            jsExpandoSet(this, "alignItems", value)
        }

    open var alignContent: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "alignContent"))
        set(value) {
            jsExpandoSet(this, "alignContent", value)
        }

    open var order: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "order"))
        set(value) {
            jsExpandoSet(this, "order", value)
        }

    open var flexGrow: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "flexGrow"))
        set(value) {
            jsExpandoSet(this, "flexGrow", value)
        }

    open var flexShrink: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "flexShrink"))
        set(value) {
            jsExpandoSet(this, "flexShrink", value)
        }

    open var flexWrapBefore: Boolean
        get() = jsConvertedBooleanOrFalse(jsExpandoGet(this, "flexWrapBefore"))
        set(value) {
            jsExpandoSet(this, "flexWrapBefore", value)
        }

    open var alignSelf: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "alignSelf"))
        set(value) {
            jsExpandoSet(this, "alignSelf", value)
        }

    open var flexFlow: Any?
        get() = jsExpandoGet(this, "flexFlow")
        set(value) {
            jsExpandoSet(this, "flexFlow", value)
        }

    open var flex: Any?
        get() = jsExpandoGet(this, "flex")
        set(value) {
            jsExpandoSet(this, "flex", value)
        }

    open var accessible: Boolean
        get() = jsConvertedBooleanOrFalse(jsExpandoGet(this, "accessible"))
        set(value) {
            jsExpandoSet(this, "accessible", value)
        }

    @get:JvmName("__get_accessibilityHidden")
    @set:JvmName("__set_accessibilityHidden")
    var accessibilityHidden: Boolean? = null
        set(value) {
            field = value
            jsMadeNote1(1L shl 46, "accessibilityHidden")
        }

    open var accessibilityRole: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "accessibilityRole"))
        set(value) {
            jsExpandoSet(this, "accessibilityRole", value)
        }

    open var accessibilityState: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "accessibilityState"))
        set(value) {
            jsExpandoSet(this, "accessibilityState", value)
        }

    open var accessibilityLiveRegion: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "accessibilityLiveRegion"))
        set(value) {
            jsExpandoSet(this, "accessibilityLiveRegion", value)
        }

    open var accessibilityLanguage: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "accessibilityLanguage"))
        set(value) {
            jsExpandoSet(this, "accessibilityLanguage", value)
        }

    open var accessibilityMediaSession: Boolean
        get() = jsConvertedBooleanOrFalse(jsExpandoGet(this, "accessibilityMediaSession"))
        set(value) {
            jsExpandoSet(this, "accessibilityMediaSession", value)
        }

    open var accessibilityStep: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "accessibilityStep"))
        set(value) {
            jsExpandoSet(this, "accessibilityStep", value)
        }

    open var iosAccessibilityAdjustsFontSize: Boolean
        get() = jsConvertedBooleanOrFalse(jsExpandoGet(this, "iosAccessibilityAdjustsFontSize"))
        set(value) {
            jsExpandoSet(this, "iosAccessibilityAdjustsFontSize", value)
        }

    open var iosAccessibilityMinFontScale: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "iosAccessibilityMinFontScale"))
        set(value) {
            jsExpandoSet(this, "iosAccessibilityMinFontScale", value)
        }

    open var iosAccessibilityMaxFontScale: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "iosAccessibilityMaxFontScale"))
        set(value) {
            jsExpandoSet(this, "iosAccessibilityMaxFontScale", value)
        }

    private var __own_PropertyBag: Any? = null
    private var __own_PropertyBag_set = false
    open var PropertyBag: Any?
        get() =
            if (__own_PropertyBag_set) __own_PropertyBag
            else JSPrototypes.value(this.javaClass, "PropertyBag", this)
        set(value) {
            __own_PropertyBag = value
            __own_PropertyBag_set = true
            jsMadeNote1(1L shl 56, "PropertyBag")
        }

    @get:JvmName("__get_viewRef")
    @set:JvmName("__set_viewRef")
    var viewRef: JSWeakRef<ViewBase>? = null
        set(value) {
            field = value
            jsMadeNote1(1L shl 57, "viewRef")
        }

    /**
     * Bumped on every local write, once its value converted. A local value takes the slot of the
     * css value it shadows, so this is what tells the css state its recorded values may be stale.
     */
    @get:JvmName("__get__localValueVersion")
    @set:JvmName("__set__localValueVersion")
    var _localValueVersion: Double? = 0.0
        set(value) {
            field = value
            jsMadeNote1(1L shl 58, "_localValueVersion")
        }

    /**
     * Local values specified with var()/calc(), by css name, with the variables their last
     * substitution read and what it produced. The cascade substitutes them again when those
     * variables change.
     */
    @get:JvmName("__get__localCssExpressions")
    @set:JvmName("__set__localCssExpressions")
    var _localCssExpressions: JSMap<String, Any?>? = null
        set(value) {
            field = value
            jsMadeNote1(1L shl 59, "_localCssExpressions")
        }

    constructor(ownerView: Any?) : super() {
        if (ownerView is JSWeakRef<*>) {
            this.viewRef = jsUnchecked<JSWeakRef<ViewBase>>(ownerView)
        } else {
            this.viewRef =
                JSWeakRef<ViewBase>(jsCastCarried(ownerView, ViewBase::class.java))
        }
    }

    open val view: ViewBase?
        get() {
            if (jsTruthy(this.viewRef)) {
                return (this.viewRef ?: jsCannotRead("get")).get()
            }
            return null
        }

    open fun setScopedCssVariable(varName: String?, value: String?) {
        (this.scopedCssVariables ?: jsCannotRead("set")).set(
            ((varName ?: "undefined") ?: "undefined"),
            ((value ?: "undefined") ?: "undefined"),
        )
    }

    open fun setUnscopedCssVariable(varName: String?, value: String?) {
        (this.unscopedCssVariables ?: jsCannotRead("set")).set(
            ((varName ?: "undefined") ?: "undefined"),
            ((value ?: "undefined") ?: "undefined"),
        )
    }

    open fun removeScopedCssVariable(varName: String?) {
        (this.scopedCssVariables ?: jsCannotRead("delete")).delete(
            ((varName ?: "undefined") ?: "undefined")
        )
    }

    open fun removeUnscopedCssVariable(varName: String?) {
        (this.unscopedCssVariables ?: jsCannotRead("delete")).delete(
            ((varName ?: "undefined") ?: "undefined")
        )
    }

    open fun getCssVariable(varName: String?): String? {
        val view: ViewBase? = this.view
        if (!jsTruthy(view)) {
            return null
        }
        if (
            (this.unscopedCssVariables ?: jsCannotRead("has")).has(
                ((varName ?: "undefined") ?: "undefined")
            )
        ) {
            return (this.unscopedCssVariables ?: jsCannotRead("get")).get(
                ((varName ?: "undefined") ?: "undefined")
            )
        }
        if (
            (this.scopedCssVariables ?: jsCannotRead("has")).has(
                ((varName ?: "undefined") ?: "undefined")
            )
        ) {
            return (this.scopedCssVariables ?: jsCannotRead("get")).get(
                ((varName ?: "undefined") ?: "undefined")
            )
        }
        if (
            !jsTruthy((view ?: jsCannotRead("parent")).parent) ||
                !jsTruthy(((view ?: jsCannotRead("parent")).parent ?: jsCannotRead("style")).style)
        ) {
            return null
        }
        return (((view ?: jsCannotRead("parent")).parent ?: jsCannotRead("style"))
                .style ?: jsCannotRead("getCssVariable"))
            .getCssVariable(varName)
    }

    open fun resetScopedCssVariables() {
        val m = this.scopedCssVariables
        if (m != null && m.size > 0.0) m.clear()
    }

    open fun resetUnscopedCssVariables() {
        val m = this.unscopedCssVariables
        if (m != null && m.size > 0.0) m.clear()
    }

    override fun toString(): String {
        val view: ViewBase? = (this.viewRef ?: jsCannotRead("get")).get()
        if (!jsTruthy(view)) {
            org.nativescript.kit.Trace.write(
                "toString() of Style cannot execute correctly because \".viewRef\" is cleared",
                org.nativescript.kit.Trace.categories.Animation,
                org.nativescript.kit.Trace.messageType.warn,
            )
            return ""
        }
        return "${jsToStringThrowing(view)}.style"
    }

    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(11).also { __k ->
                __k.addAll(super.jsDeclaredKeys)
                if (unscopedCssVariables != null) __k.add("unscopedCssVariables")
                if (scopedCssVariables != null) __k.add("scopedCssVariables")
                if ((jsMadeBits1 and (1L shl 46)) != 0L) __k.add("accessibilityHidden")
                if ((jsMadeBits1 and (1L shl 56)) != 0L) __k.add("PropertyBag")
                if ((jsMadeBits1 and (1L shl 57)) != 0L) __k.add("viewRef")
                if ((jsMadeBits1 and (1L shl 58)) != 0L) __k.add("_localValueVersion")
                if ((jsMadeBits1 and (1L shl 59)) != 0L) __k.add("_localCssExpressions")
            }

    override val jsClassName: String?
        get() = "Style"

    override fun jsGet(key: String): Any? =
        when (key) {
            "unscopedCssVariables" -> this.unscopedCssVariables
            "scopedCssVariables" -> this.scopedCssVariables
            "fontInternal" -> this.fontInternal
            "iconFontFamily" -> this.iconFontFamily
            "fontScaleInternal" -> this.fontScaleInternal
            "backgroundInternal" -> this.backgroundInternal
            "paddingInternal" -> this.paddingInternal
            "rotate" -> this.rotate
            "rotateX" -> this.rotateX
            "rotateY" -> this.rotateY
            "perspective" -> this.perspective
            "scaleX" -> this.scaleX
            "scaleY" -> this.scaleY
            "translateX" -> this.translateX
            "translateY" -> this.translateY
            "clipPath" -> this.clipPath
            "color" -> this.color
            "tintColor" -> this.tintColor
            "placeholderColor" -> this.placeholderColor
            "background" -> this.background
            "backgroundColor" -> this.backgroundColor
            "backgroundImage" -> this.backgroundImage
            "backgroundRepeat" -> this.backgroundRepeat
            "backgroundSize" -> this.backgroundSize
            "backgroundPosition" -> this.backgroundPosition
            "borderColor" -> this.borderColor
            "borderTopColor" -> this.borderTopColor
            "borderRightColor" -> this.borderRightColor
            "borderBottomColor" -> this.borderBottomColor
            "borderLeftColor" -> this.borderLeftColor
            "borderWidth" -> this.borderWidth
            "borderTopWidth" -> this.borderTopWidth
            "borderRightWidth" -> this.borderRightWidth
            "borderBottomWidth" -> this.borderBottomWidth
            "borderLeftWidth" -> this.borderLeftWidth
            "borderRadius" -> this.borderRadius
            "borderTopLeftRadius" -> this.borderTopLeftRadius
            "borderTopRightRadius" -> this.borderTopRightRadius
            "borderBottomRightRadius" -> this.borderBottomRightRadius
            "borderBottomLeftRadius" -> this.borderBottomLeftRadius
            "cornerShape" -> this.cornerShape
            "boxShadow" -> this.boxShadow
            "direction" -> this.direction
            "fontSize" -> this.fontSize
            "fontFamily" -> this.fontFamily
            "fontStyle" -> this.fontStyle
            "fontWeight" -> this.fontWeight
            "fontVariationSettings" -> this.fontVariationSettings
            "font" -> this.font
            "maxLines" -> this.maxLines
            "androidElevation" -> this.androidElevation
            "androidDynamicElevationOffset" -> this.androidDynamicElevationOffset
            "zIndex" -> this.zIndex
            "opacity" -> this.opacity
            "visibility" -> this.visibility
            "letterSpacing" -> this.letterSpacing
            "lineHeight" -> this.lineHeight
            "textAlignment" -> this.textAlignment
            "textDecoration" -> this.textDecoration
            "textTransform" -> this.textTransform
            "textShadow" -> this.textShadow
            "textStroke" -> this.textStroke
            "whiteSpace" -> this.whiteSpace
            "textOverflow" -> this.textOverflow
            "minWidth" -> this.minWidth
            "minHeight" -> this.minHeight
            "maxWidth" -> this.maxWidth
            "maxHeight" -> this.maxHeight
            "width" -> this.width
            "height" -> this.height
            "margin" -> this.margin
            "marginLeft" -> this.marginLeft
            "marginTop" -> this.marginTop
            "marginRight" -> this.marginRight
            "marginBottom" -> this.marginBottom
            "padding" -> this.padding
            "paddingLeft" -> this.paddingLeft
            "paddingTop" -> this.paddingTop
            "paddingRight" -> this.paddingRight
            "paddingBottom" -> this.paddingBottom
            "gap" -> this.gap
            "rowGap" -> this.rowGap
            "columnGap" -> this.columnGap
            "horizontalAlignment" -> this.horizontalAlignment
            "verticalAlignment" -> this.verticalAlignment
            "tabTextFontSize" -> this.tabTextFontSize
            "tabTextColor" -> this.tabTextColor
            "tabBackgroundColor" -> this.tabBackgroundColor
            "selectedTabTextColor" -> this.selectedTabTextColor
            "androidSelectedTabHighlightColor" -> this.androidSelectedTabHighlightColor
            "separatorColor" -> this.separatorColor
            "selectedBackgroundColor" -> this.selectedBackgroundColor
            "selectedTextColor" -> this.selectedTextColor
            "statusBarStyle" -> this.statusBarStyle
            "androidStatusBarBackground" -> this.androidStatusBarBackground
            "androidContentInset" -> this.androidContentInset
            "androidContentInsetLeft" -> this.androidContentInsetLeft
            "androidContentInsetRight" -> this.androidContentInsetRight
            "flexDirection" -> this.flexDirection
            "flexWrap" -> this.flexWrap
            "justifyContent" -> this.justifyContent
            "alignItems" -> this.alignItems
            "alignContent" -> this.alignContent
            "order" -> this.order
            "flexGrow" -> this.flexGrow
            "flexShrink" -> this.flexShrink
            "flexWrapBefore" -> this.flexWrapBefore
            "alignSelf" -> this.alignSelf
            "flexFlow" -> this.flexFlow
            "flex" -> this.flex
            "accessible" -> this.accessible
            "accessibilityHidden" ->
                if ((jsMadeBits1 and (1L shl 46)) != 0L) this.accessibilityHidden else null
            "accessibilityRole" -> this.accessibilityRole
            "accessibilityState" -> this.accessibilityState
            "accessibilityLiveRegion" -> this.accessibilityLiveRegion
            "accessibilityLanguage" -> this.accessibilityLanguage
            "accessibilityMediaSession" -> this.accessibilityMediaSession
            "accessibilityStep" -> this.accessibilityStep
            "iosAccessibilityAdjustsFontSize" -> this.iosAccessibilityAdjustsFontSize
            "iosAccessibilityMinFontScale" -> this.iosAccessibilityMinFontScale
            "iosAccessibilityMaxFontScale" -> this.iosAccessibilityMaxFontScale
            "PropertyBag" -> this.PropertyBag
            "viewRef" -> if ((jsMadeBits1 and (1L shl 57)) != 0L) this.viewRef else null
            "_localValueVersion" -> this._localValueVersion
            "_localCssExpressions" ->
                if ((jsMadeBits1 and (1L shl 59)) != 0L) this._localCssExpressions else null
            "view" -> this.view
            "setScopedCssVariable" ->
                jsFunction { __a ->
                    this.setScopedCssVariable(
                        jsConvertedStringOrNull(__a.getOrNull(0)),
                        jsConvertedStringOrNull(__a.getOrNull(1)),
                    )
                    null
                }
            "setUnscopedCssVariable" ->
                jsFunction { __a ->
                    this.setUnscopedCssVariable(
                        jsConvertedStringOrNull(__a.getOrNull(0)),
                        jsConvertedStringOrNull(__a.getOrNull(1)),
                    )
                    null
                }
            "removeScopedCssVariable" ->
                jsFunction { __a ->
                    this.removeScopedCssVariable(jsConvertedStringOrNull(__a.getOrNull(0)))
                    null
                }
            "removeUnscopedCssVariable" ->
                jsFunction { __a ->
                    this.removeUnscopedCssVariable(jsConvertedStringOrNull(__a.getOrNull(0)))
                    null
                }
            "getCssVariable" ->
                jsFunction { __a -> this.getCssVariable(jsConvertedStringOrNull(__a.getOrNull(0))) }
            "resetScopedCssVariables" ->
                jsFunction {
                    this.resetScopedCssVariables()
                    null
                }
            "resetUnscopedCssVariables" ->
                jsFunction {
                    this.resetUnscopedCssVariables()
                    null
                }
            else -> super.jsGet(key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "unscopedCssVariables" ->
                this.unscopedCssVariables = jsAs<JSMap<String, String>?>(jsJavaArgument(value))
            "scopedCssVariables" ->
                this.scopedCssVariables = jsAs<JSMap<String, String>?>(jsJavaArgument(value))
            "fontInternal" -> jsExpandoSet(this, "fontInternal", value)
            "iconFontFamily" -> jsExpandoSet(this, "iconFontFamily", value)
            "fontScaleInternal" -> jsExpandoSet(this, "fontScaleInternal", value)
            "backgroundInternal" -> jsExpandoSet(this, "backgroundInternal", value)
            "paddingInternal" -> jsExpandoSet(this, "paddingInternal", value)
            "rotate" -> jsExpandoSet(this, "rotate", value)
            "rotateX" -> jsExpandoSet(this, "rotateX", value)
            "rotateY" -> jsExpandoSet(this, "rotateY", value)
            "perspective" -> jsExpandoSet(this, "perspective", value)
            "scaleX" -> jsExpandoSet(this, "scaleX", value)
            "scaleY" -> jsExpandoSet(this, "scaleY", value)
            "translateX" -> jsExpandoSet(this, "translateX", value)
            "translateY" -> jsExpandoSet(this, "translateY", value)
            "clipPath" -> jsExpandoSet(this, "clipPath", value)
            "color" -> jsExpandoSet(this, "color", value)
            "tintColor" -> jsExpandoSet(this, "tintColor", value)
            "placeholderColor" -> jsExpandoSet(this, "placeholderColor", value)
            "background" -> jsExpandoSet(this, "background", value)
            "backgroundColor" -> jsExpandoSet(this, "backgroundColor", value)
            "backgroundImage" -> jsExpandoSet(this, "backgroundImage", value)
            "backgroundRepeat" -> jsExpandoSet(this, "backgroundRepeat", value)
            "backgroundSize" -> jsExpandoSet(this, "backgroundSize", value)
            "backgroundPosition" -> jsExpandoSet(this, "backgroundPosition", value)
            "borderColor" -> jsExpandoSet(this, "borderColor", value)
            "borderTopColor" -> jsExpandoSet(this, "borderTopColor", value)
            "borderRightColor" -> jsExpandoSet(this, "borderRightColor", value)
            "borderBottomColor" -> jsExpandoSet(this, "borderBottomColor", value)
            "borderLeftColor" -> jsExpandoSet(this, "borderLeftColor", value)
            "borderWidth" -> jsExpandoSet(this, "borderWidth", value)
            "borderTopWidth" -> jsExpandoSet(this, "borderTopWidth", value)
            "borderRightWidth" -> jsExpandoSet(this, "borderRightWidth", value)
            "borderBottomWidth" -> jsExpandoSet(this, "borderBottomWidth", value)
            "borderLeftWidth" -> jsExpandoSet(this, "borderLeftWidth", value)
            "borderRadius" -> jsExpandoSet(this, "borderRadius", value)
            "borderTopLeftRadius" -> jsExpandoSet(this, "borderTopLeftRadius", value)
            "borderTopRightRadius" -> jsExpandoSet(this, "borderTopRightRadius", value)
            "borderBottomRightRadius" -> jsExpandoSet(this, "borderBottomRightRadius", value)
            "borderBottomLeftRadius" -> jsExpandoSet(this, "borderBottomLeftRadius", value)
            "cornerShape" -> jsExpandoSet(this, "cornerShape", value)
            "boxShadow" -> jsExpandoSet(this, "boxShadow", value)
            "direction" -> jsExpandoSet(this, "direction", value)
            "fontSize" -> jsExpandoSet(this, "fontSize", value)
            "fontFamily" -> jsExpandoSet(this, "fontFamily", value)
            "fontStyle" -> jsExpandoSet(this, "fontStyle", value)
            "fontWeight" -> jsExpandoSet(this, "fontWeight", value)
            "fontVariationSettings" -> jsExpandoSet(this, "fontVariationSettings", value)
            "font" -> jsExpandoSet(this, "font", value)
            "maxLines" -> jsExpandoSet(this, "maxLines", value)
            "androidElevation" -> jsExpandoSet(this, "androidElevation", value)
            "androidDynamicElevationOffset" ->
                jsExpandoSet(this, "androidDynamicElevationOffset", value)
            "zIndex" -> jsExpandoSet(this, "zIndex", value)
            "opacity" -> jsExpandoSet(this, "opacity", value)
            "visibility" -> jsExpandoSet(this, "visibility", value)
            "letterSpacing" -> jsExpandoSet(this, "letterSpacing", value)
            "lineHeight" -> jsExpandoSet(this, "lineHeight", value)
            "textAlignment" -> jsExpandoSet(this, "textAlignment", value)
            "textDecoration" -> jsExpandoSet(this, "textDecoration", value)
            "textTransform" -> jsExpandoSet(this, "textTransform", value)
            "textShadow" -> jsExpandoSet(this, "textShadow", value)
            "textStroke" -> jsExpandoSet(this, "textStroke", value)
            "whiteSpace" -> jsExpandoSet(this, "whiteSpace", value)
            "textOverflow" -> jsExpandoSet(this, "textOverflow", value)
            "minWidth" -> jsExpandoSet(this, "minWidth", value)
            "minHeight" -> jsExpandoSet(this, "minHeight", value)
            "maxWidth" -> jsExpandoSet(this, "maxWidth", value)
            "maxHeight" -> jsExpandoSet(this, "maxHeight", value)
            "width" -> jsExpandoSet(this, "width", value)
            "height" -> jsExpandoSet(this, "height", value)
            "margin" -> jsExpandoSet(this, "margin", value)
            "marginLeft" -> jsExpandoSet(this, "marginLeft", value)
            "marginTop" -> jsExpandoSet(this, "marginTop", value)
            "marginRight" -> jsExpandoSet(this, "marginRight", value)
            "marginBottom" -> jsExpandoSet(this, "marginBottom", value)
            "padding" -> jsExpandoSet(this, "padding", value)
            "paddingLeft" -> jsExpandoSet(this, "paddingLeft", value)
            "paddingTop" -> jsExpandoSet(this, "paddingTop", value)
            "paddingRight" -> jsExpandoSet(this, "paddingRight", value)
            "paddingBottom" -> jsExpandoSet(this, "paddingBottom", value)
            "gap" -> jsExpandoSet(this, "gap", value)
            "rowGap" -> jsExpandoSet(this, "rowGap", value)
            "columnGap" -> jsExpandoSet(this, "columnGap", value)
            "horizontalAlignment" -> jsExpandoSet(this, "horizontalAlignment", value)
            "verticalAlignment" -> jsExpandoSet(this, "verticalAlignment", value)
            "tabTextFontSize" -> jsExpandoSet(this, "tabTextFontSize", value)
            "tabTextColor" -> jsExpandoSet(this, "tabTextColor", value)
            "tabBackgroundColor" -> jsExpandoSet(this, "tabBackgroundColor", value)
            "selectedTabTextColor" -> jsExpandoSet(this, "selectedTabTextColor", value)
            "androidSelectedTabHighlightColor" ->
                jsExpandoSet(this, "androidSelectedTabHighlightColor", value)
            "separatorColor" -> jsExpandoSet(this, "separatorColor", value)
            "selectedBackgroundColor" -> jsExpandoSet(this, "selectedBackgroundColor", value)
            "selectedTextColor" -> jsExpandoSet(this, "selectedTextColor", value)
            "statusBarStyle" -> jsExpandoSet(this, "statusBarStyle", value)
            "androidStatusBarBackground" -> jsExpandoSet(this, "androidStatusBarBackground", value)
            "androidContentInset" -> jsExpandoSet(this, "androidContentInset", value)
            "androidContentInsetLeft" -> jsExpandoSet(this, "androidContentInsetLeft", value)
            "androidContentInsetRight" -> jsExpandoSet(this, "androidContentInsetRight", value)
            "flexDirection" -> jsExpandoSet(this, "flexDirection", value)
            "flexWrap" -> jsExpandoSet(this, "flexWrap", value)
            "justifyContent" -> jsExpandoSet(this, "justifyContent", value)
            "alignItems" -> jsExpandoSet(this, "alignItems", value)
            "alignContent" -> jsExpandoSet(this, "alignContent", value)
            "order" -> jsExpandoSet(this, "order", value)
            "flexGrow" -> jsExpandoSet(this, "flexGrow", value)
            "flexShrink" -> jsExpandoSet(this, "flexShrink", value)
            "flexWrapBefore" -> jsExpandoSet(this, "flexWrapBefore", value)
            "alignSelf" -> jsExpandoSet(this, "alignSelf", value)
            "flexFlow" -> jsExpandoSet(this, "flexFlow", value)
            "flex" -> jsExpandoSet(this, "flex", value)
            "accessible" -> jsExpandoSet(this, "accessible", value)
            "accessibilityHidden" ->
                this.accessibilityHidden = jsConvertedBooleanOrNull(value, "accessibilityHidden")
            "accessibilityRole" -> jsExpandoSet(this, "accessibilityRole", value)
            "accessibilityState" -> jsExpandoSet(this, "accessibilityState", value)
            "accessibilityLiveRegion" -> jsExpandoSet(this, "accessibilityLiveRegion", value)
            "accessibilityLanguage" -> jsExpandoSet(this, "accessibilityLanguage", value)
            "accessibilityMediaSession" -> jsExpandoSet(this, "accessibilityMediaSession", value)
            "accessibilityStep" -> jsExpandoSet(this, "accessibilityStep", value)
            "iosAccessibilityAdjustsFontSize" ->
                jsExpandoSet(this, "iosAccessibilityAdjustsFontSize", value)
            "iosAccessibilityMinFontScale" ->
                jsExpandoSet(this, "iosAccessibilityMinFontScale", value)
            "iosAccessibilityMaxFontScale" ->
                jsExpandoSet(this, "iosAccessibilityMaxFontScale", value)
            "PropertyBag" -> this.PropertyBag = value
            "viewRef" -> this.viewRef = jsAs<JSWeakRef<ViewBase>?>(jsJavaArgument(value))
            "_localValueVersion" ->
                this._localValueVersion = jsConvertedNumberOrNull(value, "_localValueVersion")
            "_localCssExpressions" ->
                this._localCssExpressions = jsAs<JSMap<String, Any?>?>(jsJavaArgument(value))
            else -> super.jsSet(key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "view",
            "setScopedCssVariable",
            "setUnscopedCssVariable",
            "removeScopedCssVariable",
            "removeUnscopedCssVariable",
            "getCssVariable",
            "resetScopedCssVariables",
            "resetUnscopedCssVariables",
            "PropertyBag",
            "_localValueVersion" -> true
            else -> super<Observable>.jsHasMember(key)
        }
}

@UiThread
object Core_ui_styling_style_index {
    fun __init() {
        try {
            jsSet(
                JSPrototypes.of(Style::class.java),
                "PropertyBag",
                JSObject::class.java,
            )
        } catch (__e: Throwable) {
            jsReportThrown(__e)
        }
    }
}
