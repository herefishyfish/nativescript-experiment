// Generated from @nativescript/core by tools/kit: edit core, not this file.
package org.nativescript.kit

import android.view.View as android_view_View
import androidx.annotation.UiThread
import org.nativescript.widgets.ViewHelper as org_nativescript_widgets_ViewHelper

object Flags {
    const val superOnLoadedCalled: String = "Loaded"
    const val superOnUnloadedCalled: String = "Unloaded"
    val jsEnumObject: JSObject by kotlin.lazy {
        jsObjectOf("superOnLoadedCalled" to "Loaded", "superOnUnloadedCalled" to "Unloaded")
    }
}

object SuspendType {
    const val Incremental: Double = 0.0
    const val Loaded: Double = 1048576.0
    const val NativeView: Double = 2097152.0
    const val UISetup: Double = 4194304.0
    const val IncrementalCountMask: Double = -7340033.0
    val jsEnumObject: JSObject by kotlin.lazy {
        jsObjectOf(
            "Incremental" to 0.0,
            "0" to "Incremental",
            "Loaded" to 1048576.0,
            "1048576" to "Loaded",
            "NativeView" to 2097152.0,
            "2097152" to "NativeView",
            "UISetup" to 4194304.0,
            "4194304" to "UISetup",
            "IncrementalCountMask" to -7340033.0,
            "-7340033" to "IncrementalCountMask",
        )
    }

    fun toString(type: Double): String {
        return ((if (jsTruthy(type)) "suspended" else "resumed")) +
            "(" +
            "Incremental: " +
            js((jsBitAnd(type, SuspendType.IncrementalCountMask))) +
            ", " +
            "Loaded: " +
            js(!jsTruthy((jsBitAnd(type, SuspendType.Loaded)))) +
            ", " +
            "NativeView: " +
            js(!jsTruthy((jsBitAnd(type, SuspendType.NativeView)))) +
            ", " +
            "UISetup: " +
            js(!jsTruthy((jsBitAnd(type, SuspendType.UISetup)))) +
            ")"
    }
}

/** @nsView ViewBase */
@UiThread
abstract class ViewBase : Observable, JSStringConvertible {
    init {
        if (jsMade != null)
            jsMadeLevel(
                this,
                listOf(
                    "_onLoadedCalled",
                    "_onUnloadedCalled",
                    "_isRootView",
                    "_effectivePaddingTop",
                    "_effectivePaddingRight",
                    "_effectivePaddingBottom",
                    "_effectivePaddingLeft",
                    "_defaultPaddingTop",
                    "_defaultPaddingRight",
                    "_defaultPaddingBottom",
                    "_defaultPaddingLeft",
                    "defaultVisualState",
                    "_cssState",
                    "pseudoClassAliases",
                ),
            )
    }

    @JvmField var _onLoadedCalled: Boolean = false
    @JvmField var _onUnloadedCalled: Boolean = false
    @get:JvmName("__get__iosView")
    @set:JvmName("__set__iosView")
    var _iosView: Any? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 1, "_iosView")
        }

    @get:JvmName("__get__androidView")
    @set:JvmName("__set__androidView")
    var _androidView: Any? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 2, "_androidView")
        }

    @get:JvmName("__get__style")
    @set:JvmName("__set__style")
    var _style: Style? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 3, "_style")
        }

    @get:JvmName("__get__isLoaded")
    @set:JvmName("__set__isLoaded")
    var _isLoaded: Boolean? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 4, "_isLoaded")
        }

    /**
     * if _setupAsRootView is called it means it is not supposed to be added to a parent. However
     * parent can be set before for the purpose of CSS variables/classes. That variable ensures that
     * _addViewToNativeVisualTree is not called in _setupAsRootView
     */
    @JvmField var _isRootView: Boolean = false
    @JvmField var _effectivePaddingTop: Double? = null
    @JvmField var _effectivePaddingRight: Double? = null
    @JvmField var _effectivePaddingBottom: Double? = null
    @JvmField var _effectivePaddingLeft: Double? = null
    @JvmField var _defaultPaddingTop: Double = 0.0
    @JvmField var _defaultPaddingRight: Double = 0.0
    @JvmField var _defaultPaddingBottom: Double = 0.0
    @JvmField var _defaultPaddingLeft: Double = 0.0
    @get:JvmName("__get__isPaddingRelative")
    @set:JvmName("__set__isPaddingRelative")
    var _isPaddingRelative: Boolean? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 5, "_isPaddingRelative")
        }

    /** @deprecated */
    @get:JvmName("__get__visualState")
    @set:JvmName("__set__visualState")
    var _visualState: String? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 6, "_visualState")
        }

    @get:JvmName("__get__templateParent")
    @set:JvmName("__set__templateParent")
    var _templateParent: ViewBase? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 7, "_templateParent")
        }

    @get:JvmName("__get___nativeView")
    @set:JvmName("__set___nativeView")
    var __nativeView: Any? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 8, "__nativeView")
        }

    @get:JvmName("__get_domNode")
    @set:JvmName("__set_domNode")
    var domNode: Any? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 9, "domNode")
        }

    @get:JvmName("__get_recycleNativeView")
    @set:JvmName("__set_recycleNativeView")
    var recycleNativeView: String? = "never"
        set(value) {
            field = value
            jsMadeNote0(1L shl 10, "recycleNativeView")
        }

    /** returns the native UIViewController. */
    @get:JvmName("__get_viewController")
    @set:JvmName("__set_viewController")
    var viewController: Any? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 11, "viewController")
        }

    /** @nsProperty */
    open var bindingContext: Any?
        get() = jsExpandoGet(this, "bindingContext")
        set(value) {
            jsExpandoSet(this, "bindingContext", value)
        }

    /** read-only. If you want to set out-of-band the nativeView use the setNativeView method. */
    open var nativeViewProtected: Any? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 13, "nativeViewProtected")
        }

    /** Gets the parent view. This property is read-only. */
    open var parent: ViewBase? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 14, "parent")
        }

    /**
     * Returns true if visibility is set to 'collapse'. Default(false) set in prototype Readonly
     * property
     */
    @get:JvmName("__get_isCollapsed")
    @set:JvmName("__set_isCollapsed")
    var isCollapsed: Any? = false
        set(value) {
            field = value
            jsMadeNote0(1L shl 15, "isCollapsed")
        }

    /**
     * Gets or sets the id for this view.
     *
     * @nsProperty
     */
    open var id: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "id"))
        set(value) {
            jsExpandoSet(this, "id", value)
        }

    /**
     * Gets or sets the CSS class name for this view.
     *
     * @nsProperty
     */
    open var className: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "className"))
        set(value) {
            jsExpandoSet(this, "className", value)
        }

    /** Gets or sets the visual state of the view. @nsProperty */
    open var hidden: Boolean
        get() = jsConvertedBooleanOrFalse(jsExpandoGet(this, "hidden"))
        set(value) {
            jsExpandoSet(this, "hidden", value)
        }

    /**
     * Gets or sets the shared transition tag for animated view transitions
     *
     * @nsProperty
     */
    @get:JvmName("__get_sharedTransitionTag")
    @set:JvmName("__set_sharedTransitionTag")
    var sharedTransitionTag: String? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 19, "sharedTransitionTag")
        }

    /**
     * Opt out of shared transition under different binding conditions
     *
     * @nsProperty
     */
    @get:JvmName("__get_sharedTransitionIgnore")
    @set:JvmName("__set_sharedTransitionIgnore")
    var sharedTransitionIgnore: Boolean? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 20, "sharedTransitionIgnore")
        }

    /**
     * Default visual state, defaults to 'normal'
     *
     * @nsProperty
     */
    open var defaultVisualState: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "defaultVisualState"))
        set(value) {
            jsExpandoSet(this, "defaultVisualState", value)
        }

    @get:JvmName("__get__domId")
    @set:JvmName("__set__domId")
    var _domId: Double? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 21, "_domId")
        }

    @get:JvmName("__get__context")
    @set:JvmName("__set__context")
    var _context: Any? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 22, "_context")
        }

    @get:JvmName("__get__isAddedToNativeVisualTree")
    @set:JvmName("__set__isAddedToNativeVisualTree")
    var _isAddedToNativeVisualTree: Boolean? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 23, "_isAddedToNativeVisualTree")
        }

    @JvmField var _cssState: CssState? = CssState(JSWeakRef<ViewBase>(this))
    @get:JvmName("__get__styleScope")
    @set:JvmName("__set__styleScope")
    var _styleScope: StyleScope? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 24, "_styleScope")
        }

    /**
     * A property bag holding suspended native updates. Native setters that had to execute while
     * there was no native view, or the view was detached from the visual tree etc. will accumulate
     * in this object, and will be applied when all prerequisites are met.
     *
     * @private
     */
    @get:JvmName("__get__suspendedUpdates")
    @set:JvmName("__set__suspendedUpdates")
    var _suspendedUpdates: JSRecord<Any?>? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 25, "_suspendedUpdates")
        }

    /**
     * Determines the depth of suspended updates. When the value is 0 the current property updates
     * are not batched nor scoped and must be immediately applied. If the value is 1 or greater, the
     * current updates are batched and does not have to provide immediate update. Do not set this
     * field, the _batchUpdate method is responsible to keep the count up to date, as well as
     * adding/rmoving the view to/from the visual tree.
     */
    @get:JvmName("__get__suspendNativeUpdatesCount")
    @set:JvmName("__set__suspendNativeUpdatesCount")
    var _suspendNativeUpdatesCount: Double? =
        jsBitOr(jsBitOr(SuspendType.Loaded, SuspendType.NativeView), SuspendType.UISetup)
        set(value) {
            field = value
            jsMadeNote0(1L shl 26, "_suspendNativeUpdatesCount")
        }

    @get:JvmName("__get__isStyleScopeHost")
    @set:JvmName("__set__isStyleScopeHost")
    var _isStyleScopeHost: Boolean? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 27, "_isStyleScopeHost")
        }

    @get:JvmName("__get__automaticallyAdjustsScrollViewInsets")
    @set:JvmName("__set__automaticallyAdjustsScrollViewInsets")
    var _automaticallyAdjustsScrollViewInsets: Boolean? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 28, "_automaticallyAdjustsScrollViewInsets")
        }

    /**
     * Gets or sets the distance, in pixels, between the left edge of the child and the left edge of
     * its parent. @nsProperty
     */
    open var left: Any?
        get() = jsExpandoGet(this, "left")
        set(value) {
            jsExpandoSet(this, "left", value)
        }

    /**
     * Gets or sets the distance, in pixels, between the top edge of the child and the top edge of
     * its parent. @nsProperty
     */
    open var top: Any?
        get() = jsExpandoGet(this, "top")
        set(value) {
            jsExpandoSet(this, "top", value)
        }

    @get:JvmName("__get_effectiveLeft")
    @set:JvmName("__set_effectiveLeft")
    var effectiveLeft: Double? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 31, "effectiveLeft")
        }

    @get:JvmName("__get_effectiveTop")
    @set:JvmName("__set_effectiveTop")
    var effectiveTop: Double? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 32, "effectiveTop")
        }

    /** Dock position of the view within its parent. @nsProperty */
    open var dock: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "dock"))
        set(value) {
            jsExpandoSet(this, "dock", value)
        }

    /**
     * The row for the element. The rows are 0-indexed, so the first row is indicated by 0.
     *
     * @nsProperty
     */
    open var row: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "row"))
        set(value) {
            jsExpandoSet(this, "row", value)
        }

    /**
     * The column for the element. The columns are 0-indexed, so the first column is indicated
     * by 0. @nsProperty
     */
    open var col: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "col"))
        set(value) {
            jsExpandoSet(this, "col", value)
        }

    /**
     * The column for the element. The columns are 0-indexed, so the first column is indicated
     * by 0. @nsProperty
     */
    open var column: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "column"))
        set(value) {
            jsExpandoSet(this, "column", value)
        }

    /** The number of rows for the element to span across. @nsProperty */
    open var rowSpan: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "rowSpan"))
        set(value) {
            jsExpandoSet(this, "rowSpan", value)
        }

    /** The number of columns for the element to span across. @nsProperty */
    open var colSpan: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "colSpan"))
        set(value) {
            jsExpandoSet(this, "colSpan", value)
        }

    /** @nsProperty */
    open var columnSpan: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "columnSpan"))
        set(value) {
            jsExpandoSet(this, "columnSpan", value)
        }

    /**
     * Sets the order in which child elements inside a Flex appear in relation to one
     * another. @nsProperty
     */
    open var order: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "order"))
        set(value) {
            jsExpandoSet(this, "order", value)
        }

    /**
     * Indicates that the child should grow in size, if necessary. Sets how much the child will grow
     * in proportion to the rest of the child elements in the flex container. @nsProperty
     */
    open var flexGrow: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "flexGrow"))
        set(value) {
            jsExpandoSet(this, "flexGrow", value)
        }

    /**
     * Indicates that the child should shrink when the row runs out of space. Sets how much the flex
     * item will shrink in proportion to the rest of the child elements in the flex container. When
     * not specified, its value is set to 1. @nsProperty
     */
    open var flexShrink: Double
        get() = jsConvertedNumberOrZero(jsExpandoGet(this, "flexShrink"))
        set(value) {
            jsExpandoSet(this, "flexShrink", value)
        }

    /** When true, forces the item to wrap onto a new line. @nsProperty */
    open var flexWrapBefore: Boolean
        get() = jsConvertedBooleanOrFalse(jsExpandoGet(this, "flexWrapBefore"))
        set(value) {
            jsExpandoSet(this, "flexWrapBefore", value)
        }

    /** (Android-only) Overrides the alignItems value for the child. @nsProperty */
    open var alignSelf: String
        get() = jsStringOrEmpty(jsExpandoGet(this, "alignSelf"))
        set(value) {
            jsExpandoSet(this, "alignSelf", value)
        }

    @get:JvmName("__get__oldLeft")
    @set:JvmName("__set__oldLeft")
    var _oldLeft: Double? = 0.0
        set(value) {
            field = value
            jsMadeNote0(1L shl 45, "_oldLeft")
        }

    @get:JvmName("__get__oldTop")
    @set:JvmName("__set__oldTop")
    var _oldTop: Double? = 0.0
        set(value) {
            field = value
            jsMadeNote0(1L shl 46, "_oldTop")
        }

    @get:JvmName("__get__oldRight")
    @set:JvmName("__set__oldRight")
    var _oldRight: Double? = 0.0
        set(value) {
            field = value
            jsMadeNote0(1L shl 47, "_oldRight")
        }

    @get:JvmName("__get__oldBottom")
    @set:JvmName("__set__oldBottom")
    var _oldBottom: Double? = 0.0
        set(value) {
            field = value
            jsMadeNote0(1L shl 48, "_oldBottom")
        }

    @get:JvmName("__get__ignoreFlexMinWidthHeightReset")
    @set:JvmName("__set__ignoreFlexMinWidthHeightReset")
    var _ignoreFlexMinWidthHeightReset: Boolean? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 49, "_ignoreFlexMinWidthHeightReset")
        }

    @get:JvmName("__get_effectiveMinWidth")
    @set:JvmName("__set_effectiveMinWidth")
    var effectiveMinWidth: Double? = 0.0
        set(value) {
            field = value
            jsMadeNote0(1L shl 50, "effectiveMinWidth")
        }

    @get:JvmName("__get_effectiveMinHeight")
    @set:JvmName("__set_effectiveMinHeight")
    var effectiveMinHeight: Double? = 0.0
        set(value) {
            field = value
            jsMadeNote0(1L shl 51, "effectiveMinHeight")
        }

    @get:JvmName("__get_effectiveMaxWidth")
    @set:JvmName("__set_effectiveMaxWidth")
    var effectiveMaxWidth: Double? = Double.POSITIVE_INFINITY
        set(value) {
            field = value
            jsMadeNote0(1L shl 52, "effectiveMaxWidth")
        }

    @get:JvmName("__get_effectiveMaxHeight")
    @set:JvmName("__set_effectiveMaxHeight")
    var effectiveMaxHeight: Double? = Double.POSITIVE_INFINITY
        set(value) {
            field = value
            jsMadeNote0(1L shl 53, "effectiveMaxHeight")
        }

    @get:JvmName("__get_effectiveWidth")
    @set:JvmName("__set_effectiveWidth")
    var effectiveWidth: Double? = 0.0
        set(value) {
            field = value
            jsMadeNote0(1L shl 54, "effectiveWidth")
        }

    @get:JvmName("__get_effectiveHeight")
    @set:JvmName("__set_effectiveHeight")
    var effectiveHeight: Double? = 0.0
        set(value) {
            field = value
            jsMadeNote0(1L shl 55, "effectiveHeight")
        }

    @get:JvmName("__get_effectiveMarginTop")
    @set:JvmName("__set_effectiveMarginTop")
    var effectiveMarginTop: Double? = 0.0
        set(value) {
            field = value
            jsMadeNote0(1L shl 56, "effectiveMarginTop")
        }

    @get:JvmName("__get_effectiveMarginRight")
    @set:JvmName("__set_effectiveMarginRight")
    var effectiveMarginRight: Double? = 0.0
        set(value) {
            field = value
            jsMadeNote0(1L shl 57, "effectiveMarginRight")
        }

    @get:JvmName("__get_effectiveMarginBottom")
    @set:JvmName("__set_effectiveMarginBottom")
    var effectiveMarginBottom: Double? = 0.0
        set(value) {
            field = value
            jsMadeNote0(1L shl 58, "effectiveMarginBottom")
        }

    @get:JvmName("__get_effectiveMarginLeft")
    @set:JvmName("__set_effectiveMarginLeft")
    var effectiveMarginLeft: Double? = 0.0
        set(value) {
            field = value
            jsMadeNote0(1L shl 59, "effectiveMarginLeft")
        }

    @get:JvmName("__get_effectiveBorderTopWidth")
    @set:JvmName("__set_effectiveBorderTopWidth")
    var effectiveBorderTopWidth: Double? = 0.0
        set(value) {
            field = value
            jsMadeNote0(1L shl 60, "effectiveBorderTopWidth")
        }

    @get:JvmName("__get_effectiveBorderRightWidth")
    @set:JvmName("__set_effectiveBorderRightWidth")
    var effectiveBorderRightWidth: Double? = 0.0
        set(value) {
            field = value
            jsMadeNote0(1L shl 61, "effectiveBorderRightWidth")
        }

    @get:JvmName("__get_effectiveBorderBottomWidth")
    @set:JvmName("__set_effectiveBorderBottomWidth")
    var effectiveBorderBottomWidth: Double? = 0.0
        set(value) {
            field = value
            jsMadeNote0(1L shl 62, "effectiveBorderBottomWidth")
        }

    @get:JvmName("__get_effectiveBorderLeftWidth")
    @set:JvmName("__set_effectiveBorderLeftWidth")
    var effectiveBorderLeftWidth: Double? = 0.0
        set(value) {
            field = value
            jsMadeNote0(1L shl 63, "effectiveBorderLeftWidth")
        }

    @get:JvmName("__get_effectiveRowGap")
    @set:JvmName("__set_effectiveRowGap")
    var effectiveRowGap: Double? = 0.0
        set(value) {
            field = value
            jsMadeNote1(1L shl 0, "effectiveRowGap")
        }

    @get:JvmName("__get_effectiveColumnGap")
    @set:JvmName("__set_effectiveColumnGap")
    var effectiveColumnGap: Double? = 0.0
        set(value) {
            field = value
            jsMadeNote1(1L shl 1, "effectiveColumnGap")
        }

    /** @private Module name when the view is a module root. Otherwise, it is undefined. */
    @get:JvmName("__get__moduleName")
    @set:JvmName("__set__moduleName")
    var _moduleName: String? = null
        set(value) {
            field = value
            jsMadeNote1(1L shl 2, "_moduleName")
        }

    /**
     * Gets or sets if the view is reusable. Reusable views are not automatically destroyed when
     * removed from the View tree.
     *
     * @nsProperty
     */
    @get:JvmName("__get_reusable")
    @set:JvmName("__set_reusable")
    var reusable: Boolean? = false
        set(value) {
            field = value
            jsMadeNote1(1L shl 3, "reusable")
        }

    @get:JvmName("__get_cssClasses")
    @set:JvmName("__set_cssClasses")
    var cssClasses: JSSet<String>? = null
        set(value) {
            field = value
            jsMadeNote1(1L shl 4, "cssClasses")
        }

    @get:JvmName("__get_cssPseudoClasses")
    @set:JvmName("__set_cssPseudoClasses")
    var cssPseudoClasses: JSSet<String>? = null
        set(value) {
            field = value
            jsMadeNote1(1L shl 5, "cssPseudoClasses")
        }

    @JvmField
    var pseudoClassAliases: Object_highlighted? =
        Core_ui_core_view_base_index.DEFAULT_PSEUDO_CLASS_ALIASES
    @get:JvmName("__get_bindings")
    @set:JvmName("__set_bindings")
    var bindings: JSMap<String, Binding>? = null
        set(value) {
            field = value
            jsMadeNote1(1L shl 6, "bindings")
        }

    @get:JvmName("__get_shouldAddHandlerToParentBindingContextChanged")
    @set:JvmName("__set_shouldAddHandlerToParentBindingContextChanged")
    var shouldAddHandlerToParentBindingContextChanged: Boolean? = null
        set(value) {
            field = value
            jsMadeNote1(1L shl 7, "shouldAddHandlerToParentBindingContextChanged")
        }

    @get:JvmName("__get_bindingContextBoundToParentBindingContextChanged")
    @set:JvmName("__set_bindingContextBoundToParentBindingContextChanged")
    var bindingContextBoundToParentBindingContextChanged: Boolean? = null
        set(value) {
            field = value
            jsMadeNote1(1L shl 8, "bindingContextBoundToParentBindingContextChanged")
        }

    init {
        this._isViewBase = true
    }

    constructor() : super() {
        this._domId =
            Core_ui_core_view_base_index.viewIdCounter.also {
                Core_ui_core_view_base_index.viewIdCounter = it + 1.0
            }
        this._style = Style(JSWeakRef<ViewBase>(this))
        this.cssClasses = JSSet<String>()
        val pcs = JSSet<String>()
        this.cssPseudoClasses = pcs
        pcs.add("normal")
        if (
            Core_data_observable_index._globalEventHandlersCount != 0.0 ||
                this.hasListeners(ViewBase.createdEvent)
        ) {
            this.notify(
                Object_eventName_type_object(
                    eventName = ViewBase.createdEvent,
                    type = this.javaClass.simpleName,
                    `object` = this,
                )
            )
        }
    }

    open var cssType: String
        get() {
            return ""
        }
        set(value) {}

    open var parentNode: ViewBase?
        get() {
            return kotlin.run {
                val __v_1 = this._templateParent
                if (jsTruthy(__v_1)) __v_1 else this.parent
            }
        }
        set(node) {
            this._templateParent = node
        }

    open var nativeView: Any?
        get() {
            return this.nativeViewProtected
        }
        set(value) {
            this.setNativeView_(value)
        }

    open val typeName: String
        get() {
            return Core_utils_types.getClass(this)
        }

    open fun __set_style(inlineStyle: Any?) {
        if (jsTypeof(inlineStyle) == "string") {
            this.setInlineStyle(jsConvertedStringOrNull(inlineStyle))
        } else {
            throw JSException(JSError("View.style property is read-only."))
        }
    }

    open var style: Style?
        get() {
            return this._style
        }
        set(__value) {
            __set_style(__value)
        }

    open val android: Any?
        get() {
            return this._androidView
        }

    open val ios: Any?
        get() {
            return this._iosView
        }

    open val isLoaded: Boolean
        get() {
            return ((this._isLoaded ?: false) ?: false)
        }

    open var __class__: String
        get() {
            return this.className
        }
        set(v) {
            this.className = v
        }

    open var effectivePaddingTop: Double
        get() {
            return (if (this._effectivePaddingTop != null)
                (this._effectivePaddingTop ?: Double.NaN)
            else this._defaultPaddingTop)
        }
        set(v) {
            this._effectivePaddingTop = v
        }

    open var effectivePaddingRight: Double
        get() {
            return (if (this._effectivePaddingRight != null)
                (this._effectivePaddingRight ?: Double.NaN)
            else this._defaultPaddingRight)
        }
        set(v) {
            this._effectivePaddingRight = v
        }

    open var effectivePaddingBottom: Double
        get() {
            return (if (this._effectivePaddingBottom != null)
                (this._effectivePaddingBottom ?: Double.NaN)
            else this._defaultPaddingBottom)
        }
        set(v) {
            this._effectivePaddingBottom = v
        }

    open var effectivePaddingLeft: Double
        get() {
            return (if (this._effectivePaddingLeft != null)
                (this._effectivePaddingLeft ?: Double.NaN)
            else this._defaultPaddingLeft)
        }
        set(v) {
            this._effectivePaddingLeft = v
        }

    open val page: Page?
        get() {
            if (jsTruthy(this.parent)) {
                return (this.parent ?: jsCannotRead("page")).page
            }
            return null
        }

    open val visualState: String
        get() {
            return ((this._visualState ?: "undefined") ?: "undefined")
        }

    open fun getEffectivePaddingShorthand(): String {
        return "${js(this.effectivePaddingTop)} ${js(this.effectivePaddingRight)} ${js(this.effectivePaddingBottom)} ${js(this.effectivePaddingLeft)}"
    }

    /** Returns the child view with the specified id. */
    open fun getViewById(id: String?): Any? {
        return Core_ui_core_view_base_index.getViewById(this, id)
    }

    /** Returns the child view with the specified domId. */
    open fun getViewByDomId(domId: Double): Any? {
        return Core_ui_core_view_base_index.getViewByDomId(this, domId)
    }

    /** @unstable Ensures a dom-node for this view. */
    open fun ensureDomNode() {
        if (!jsTruthy(this.domNode)) {
            this.domNode = jsNew(null, this)
        }
    }

    override fun set(name: String?, value: Any?) {
        jsSet(this, jsToString((name ?: "undefined")), WrappedValue.unwrap(value))
    }

    fun onLoaded__ViewBase() {
        this.setFlag(Flags.superOnLoadedCalled, true)
        if (jsTruthy(this._isLoaded)) {
            return
        }
        this._isLoaded = true
        (this._cssState ?: jsCannotRead("onLoaded")).onLoaded()
        this._resumeNativeUpdates(SuspendType.Loaded)
        this.eachChild({ child: ViewBase? ->
            this.loadView(child)
            true
        })
        this._emit("loaded")
    }

    open fun onLoaded() {
        this.setFlag(Flags.superOnLoadedCalled, true)
        if (jsTruthy(this._isLoaded)) {
            return
        }
        this._isLoaded = true
        (this._cssState ?: jsCannotRead("onLoaded")).onLoaded()
        this._resumeNativeUpdates(SuspendType.Loaded)
        this.eachChild({ child: ViewBase? ->
            this.loadView(child)
            true
        })
        this._emit("loaded")
    }

    fun onUnloaded__ViewBase() {
        this.setFlag(Flags.superOnUnloadedCalled, true)
        if (!jsTruthy(this._isLoaded)) {
            return
        }
        this._suspendNativeUpdates(SuspendType.Loaded)
        this.eachChild({ child: ViewBase? ->
            this.unloadView(child)
            true
        })
        this._isLoaded = false
        (this._cssState ?: jsCannotRead("onUnloaded")).onUnloaded()
        this._emit("unloaded")
    }

    open fun onUnloaded() {
        this.setFlag(Flags.superOnUnloadedCalled, true)
        if (!jsTruthy(this._isLoaded)) {
            return
        }
        this._suspendNativeUpdates(SuspendType.Loaded)
        this.eachChild({ child: ViewBase? ->
            this.unloadView(child)
            true
        })
        this._isLoaded = false
        (this._cssState ?: jsCannotRead("onUnloaded")).onUnloaded()
        this._emit("unloaded")
    }

    open fun _layoutParent() {
        if (jsTruthy(this.parent)) {
            (this.parent ?: jsCannotRead("_layoutParent"))._layoutParent()
        }
    }

    fun _setDefaultPaddings__ViewBase(insets: Any?) {}

    open fun _setDefaultPaddings(insets: Any?) {}

    open fun _suspendNativeUpdates(type: Double) {
        if (jsTruthy(type)) {
            this._suspendNativeUpdatesCount =
                jsBitOr((this._suspendNativeUpdatesCount ?: Double.NaN), type)
        } else {
            this._suspendNativeUpdatesCount =
                (this._suspendNativeUpdatesCount ?: Double.NaN) + 1.0
        }
    }

    open fun _resumeNativeUpdates(type: Double) {
        if (jsTruthy(type)) {
            this._suspendNativeUpdatesCount =
                jsBitAnd((this._suspendNativeUpdatesCount ?: Double.NaN), jsBitNot(type))
        } else {
            if (
                (jsBitAnd(
                    (this._suspendNativeUpdatesCount ?: Double.NaN),
                    SuspendType.IncrementalCountMask,
                )) == 0.0
            ) {
                throw JSException(
                    JSError("Invalid call to ${jsToStringThrowing(this)}._resumeNativeUpdates")
                )
            }
            this._suspendNativeUpdatesCount =
                (this._suspendNativeUpdatesCount ?: Double.NaN) - 1.0
        }
        if (!jsTruthy(this._suspendNativeUpdatesCount)) {
            this.onResumeNativeUpdates()
        }
    }

    /** Allow multiple updates to be performed on the instance at once. */
    open fun _batchUpdate(callback: () -> Any?): Any? {
        try {
            this._suspendNativeUpdates(SuspendType.Incremental)
            return callback()
        } finally {
            this._resumeNativeUpdates(SuspendType.Incremental)
        }
    }

    open fun setFlag(flag: String?, value: Boolean) {
        when ((flag ?: "undefined")) {
            Flags.superOnLoadedCalled -> {
                this._onLoadedCalled = value
            }
            Flags.superOnUnloadedCalled -> {
                this._onUnloadedCalled = value
            }
        }
    }

    open fun isFlagSet(flag: String?): Boolean {
        when ((flag ?: "undefined")) {
            Flags.superOnLoadedCalled -> {
                return this._onLoadedCalled
            }
            Flags.superOnUnloadedCalled -> {
                return this._onUnloadedCalled
            }
        }
        return false
    }

    open fun callFunctionWithSuper(flag: String?, func: () -> Unit) {
        this.setFlag(flag, false)
        func()
        if (!this.isFlagSet(flag)) {
            throw JSException(
                JSError(
                    "super.${jsToString((flag ?: "undefined"))} not called in ${jsToStringThrowing(this)}"
                )
            )
        }
    }

    open fun callLoaded() {
        this.callFunctionWithSuper(
            Flags.superOnLoadedCalled,
            {
                this.onLoaded()
            },
        )
    }

    open fun callUnloaded() {
        this.callFunctionWithSuper(
            Flags.superOnUnloadedCalled,
            {
                this.onUnloaded()
            },
        )
    }

    open fun notifyPseudoClassChanged(pseudoClass: String?) {
        this.notify(
            EventData.fromJS(
                jsObjectOf(
                    "eventName" to ":" + jsToString((pseudoClass ?: "undefined")),
                    "object" to this,
                )
            )
        )
    }

    open fun addSinglePseudoClass(name: String?) {
        if (
            !((this.cssPseudoClasses ?: jsCannotRead("has")).has(
                ((name ?: "undefined") ?: "undefined")
            ))
        ) {
            (this.cssPseudoClasses ?: jsCannotRead("add")).add(
                ((name ?: "undefined") ?: "undefined")
            )
            this.notifyPseudoClassChanged(name)
        }
    }

    open fun deleteSinglePseudoClass(name: String?) {
        if (
            (this.cssPseudoClasses ?: jsCannotRead("has")).has(
                ((name ?: "undefined") ?: "undefined")
            )
        ) {
            (this.cssPseudoClasses ?: jsCannotRead("delete")).delete(
                ((name ?: "undefined") ?: "undefined")
            )
            this.notifyPseudoClassChanged(name)
        }
    }

    /**
     * @protected
     * @unstable A widget can call this method to add a matching css pseudo class.
     */
    open fun addPseudoClass(name: String?) {
        this.addSinglePseudoClass(name)
        val aliases: Any? =
            jsGet(this.pseudoClassAliases, jsToString((name ?: "undefined")))
        if (jsTruthy(aliases)) {
            var i: Double = 0.0
            val length: Any? = jsGet(aliases, "length")
            while (jsLessThrowing(i, length)) {
                this.addSinglePseudoClass(
                    jsConvertedStringOrNull(jsGet(aliases, js(i)))
                )
                i += 1.0
            }
        }
    }

    /**
     * @protected
     * @unstable A widget can call this method to discard matching css pseudo class.
     */
    open fun deletePseudoClass(name: String?) {
        this.deleteSinglePseudoClass(name)
        val aliases: Any? =
            jsGet(this.pseudoClassAliases, jsToString((name ?: "undefined")))
        if (jsTruthy(aliases)) {
            var i: Double = 0.0
            val length: Any? = jsGet(aliases, "length")
            while (jsLessThrowing(i, length)) {
                this.deleteSinglePseudoClass(
                    jsConvertedStringOrNull(jsGet(aliases, js(i)))
                )
                i += 1.0
            }
        }
    }

    open fun bindingContextChanged(data: Any?) {
        ((this.bindings ?: jsCannotRead("get")).get("bindingContext")
                ?: jsObjectRequired())
            .bind(jsGet(data, "value"))
    }

    open fun bind(options: Any?, source: Any? = null) {
        val source: Any? = source ?: Core_ui_core_view_base_index.defaultBindingSource
        val targetProperty: String? =
            jsConvertedStringOrNull(jsGet(options, "targetProperty"))
        this.unbind(targetProperty)
        if (!jsTruthy(this.bindings)) {
            this.bindings = JSMap<String, Binding>()
        }
        val binding: Binding = Binding(this, options)
        (this.bindings ?: jsCannotRead("set")).set(
            (targetProperty ?: "undefined"),
            binding,
        )
        var bindingSource: Any? = source
        if (
            jsStrictEquals(bindingSource, Core_ui_core_view_base_index.defaultBindingSource)
        ) {
            bindingSource = this.bindingContext
            binding.sourceIsBindingContext = true
            if (targetProperty == "bindingContext") {
                this.bindingContextBoundToParentBindingContextChanged = true
                val parent: ViewBase? = this.parent
                if (jsTruthy(parent)) {
                    (parent ?: jsCannotRead("on")).on(
                        "bindingContextChange",
                        jsUnchecked<(EventData) -> Unit>(this::bindingContextChanged),
                        this,
                    )
                } else {
                    this.shouldAddHandlerToParentBindingContextChanged = true
                }
            }
        }
        binding.bind(bindingSource)
    }

    open fun unbind(property: String?) {
        val bindings: JSMap<String, Binding>? = this.bindings
        if (!jsTruthy(bindings)) {
            return
        }
        val binding: Binding? =
            (bindings ?: jsCannotRead("get")).get(((property ?: "undefined") ?: "undefined"))
        if (jsTruthy(binding)) {
            (binding ?: jsCannotRead("unbind")).unbind()
            (bindings ?: jsCannotRead("delete")).delete(
                ((property ?: "undefined") ?: "undefined")
            )
            if (
                jsTruthy((binding ?: jsCannotRead("sourceIsBindingContext")).sourceIsBindingContext)
            ) {
                if (property == "bindingContext") {
                    this.shouldAddHandlerToParentBindingContextChanged = false
                    this.bindingContextBoundToParentBindingContextChanged = false
                    val parent: ViewBase? = this.parent
                    if (jsTruthy(parent)) {
                        (parent ?: jsCannotRead("off")).off(
                            "bindingContextChange",
                            this::bindingContextChanged,
                            this,
                        )
                    }
                }
            }
        }
    }

    open fun performLayout(currentRun: Double = 0.0) {
        var currentRun: Double = currentRun
        if (this._shouldDelayLayout() && currentRun < 100.0) {
            jsSetTimeout(
                {
                    this.performLayout((currentRun ?: Double.NaN))
                },
                currentRun,
            )
            currentRun += 1.0
        } else {
            (this.parent ?: jsCannotRead("requestLayout")).requestLayout()
        }
    }

    /** Invalidates the layout of the view and triggers a new layout pass. */
    fun requestLayout__ViewBase() {
        val parent: ViewBase? = this.parent
        if (jsTruthy(parent)) {
            this.performLayout()
        }
    }

    /** Invalidates the layout of the view and triggers a new layout pass. */
    open fun requestLayout() {
        val parent: ViewBase? = this.parent
        if (jsTruthy(parent)) {
            this.performLayout()
        }
    }

    /**
     * Iterates over children of type ViewBase.
     *
     * @param callback Called for each child of type ViewBase. Iteration stops if this method
     *   returns falsy value.
     */
    fun eachChild__ViewBase(callback: (ViewBase) -> Boolean) {}

    /**
     * Iterates over children of type ViewBase.
     *
     * @param callback Called for each child of type ViewBase. Iteration stops if this method
     *   returns falsy value.
     */
    open fun eachChild(callback: (ViewBase) -> Boolean) {}

    open fun _inheritStyles(view: ViewBase?) {
        Core_ui_core_properties_index.propagateInheritableProperties(this, view)
        (view ?: jsCannotRead("_inheritStyleScope"))._inheritStyleScope(
            this._styleScope
        )
        Core_ui_core_properties_index.propagateInheritableCssProperties(
            this.style,
            (view ?: jsCannotRead("style")).style,
        )
    }

    open fun _addView(view: Any?, atIndex: Double? = null) {
        if (org.nativescript.kit.Trace.isEnabled()) {
            org.nativescript.kit.Trace.write(
                "${jsToStringThrowing(this)}._addView(${jsToStringThrowing(jsCastCarried(view, ViewBase::class.java))}, ${js((atIndex ?: Double.NaN))})",
                org.nativescript.kit.Trace.categories.ViewHierarchy,
            )
        }
        if (!jsTruthy(jsCastCarried(view, ViewBase::class.java))) {
            throw JSException(JSError("Expecting a valid View instance."))
        }
        if (!(jsIs<ViewBase>(view))) {
            throw JSException(
                JSError(jsToStringDefault(view) + " is not a valid View instance.")
            )
        }
        if (jsTruthy(jsCastCarried(view, ViewBase::class.java).parent)) {
            throw JSException(
                JSError(
                    "View already has a parent. View: " +
                        jsToStringDefaultThrowing(jsCastCarried(view, ViewBase::class.java)) +
                        " Parent: " +
                        jsToStringDefaultThrowing(jsCastCarried(view, ViewBase::class.java).parent)
                )
            )
        }
        jsCastCarried(view, ViewBase::class.java).parent = this
        this._addViewCore(jsCastCarried(view, ViewBase::class.java), atIndex)
        (jsCastCarried(view, ViewBase::class.java) ?: jsCannotRead("_parentChanged"))
            ._parentChanged(null)
        if (jsTruthy(this.domNode)) {
            jsCallMethod(
                this.domNode,
                "onChildAdded",
                jsCastCarried(view, ViewBase::class.java),
            )
        }
    }

    /** Method is intended to be overridden by inheritors and used as "protected" */
    open fun _addViewCore(view: ViewBase?, atIndex: Double? = null) {
        this._inheritStyles(view)
        if (jsTruthy(this._context)) {
            (view ?: jsCannotRead("_setupUI"))._setupUI(this._context, atIndex)
        }
        if (jsTruthy(this._isLoaded)) {
            this.loadView(view)
        }
    }

    /**
     * Load view.
     *
     * @param view to load.
     */
    fun loadView__ViewBase(view: ViewBase?) {
        if ((jsTruthy(view) && !((view ?: jsCannotRead("isLoaded")).isLoaded))) {
            (view ?: jsCannotRead("callLoaded")).callLoaded()
        }
    }

    /**
     * Load view.
     *
     * @param view to load.
     */
    open fun loadView(view: ViewBase?) {
        if ((jsTruthy(view) && !((view ?: jsCannotRead("isLoaded")).isLoaded))) {
            (view ?: jsCannotRead("callLoaded")).callLoaded()
        }
    }

    /**
     * When returning true the callLoaded method will be run in setTimeout Method is intended to be
     * overridden by inheritors and used as "protected"
     */
    open fun _shouldDelayLayout(): Boolean {
        return false
    }

    /**
     * Unload view.
     *
     * @param view to unload.
     */
    open fun unloadView(view: ViewBase?) {
        if ((jsTruthy(view) && (view ?: jsCannotRead("isLoaded")).isLoaded)) {
            (view ?: jsCannotRead("callUnloaded")).callUnloaded()
        }
    }

    /**
     * Whether a child is the one currently shown. Containers that keep several children alive but
     * show one at a time (a TabView's items) override it for the hidden ones.
     *
     * @param child A direct child of this view.
     */
    fun _isChildPresented__ViewBase(child: ViewBase?): Boolean {
        return true
    }

    /**
     * Whether a child is the one currently shown. Containers that keep several children alive but
     * show one at a time (a TabView's items) override it for the hidden ones.
     *
     * @param child A direct child of this view.
     */
    open fun _isChildPresented(child: ViewBase?): Boolean {
        return true
    }

    /**
     * Core logic for removing a child view from this instance. Used by the framework to handle
     * lifecycle events more centralized. Do not use outside the UI Stack implementation.
     */
    open fun _removeView(view: ViewBase?) {
        if (org.nativescript.kit.Trace.isEnabled()) {
            org.nativescript.kit.Trace.write(
                "${jsToStringThrowing(this)}._removeView(${jsToStringThrowing(view)})",
                org.nativescript.kit.Trace.categories.ViewHierarchy,
            )
        }
        if ((view ?: jsCannotRead("parent")).parent !== this) {
            throw JSException(
                JSError(
                    "View not added to this instance. View: " +
                        jsToStringDefaultThrowing(view) +
                        " CurrentParent: " +
                        jsToStringDefaultThrowing((view ?: jsCannotRead("parent")).parent) +
                        " ExpectedParent: " +
                        jsToStringDefaultThrowing(this)
                )
            )
        }
        if (jsTruthy(this.domNode)) {
            jsCallMethod(this.domNode, "onChildRemoved", view)
        }
        this._removeViewCore(view)
        (view ?: jsCannotSet("parent")).parent = null
        (view ?: jsCannotRead("_parentChanged"))._parentChanged(this)
    }

    /** Method is intended to be overridden by inheritors and used as "protected" */
    open fun _removeViewCore(view: ViewBase?) {
        this.unloadView(view)
        if (jsTruthy((view ?: jsCannotRead("_context"))._context)) {
            (view ?: jsCannotRead("_tearDownUI"))._tearDownUI()
        }
    }

    /** Creates a native view. Returns either android.view.View or UIView. */
    fun createNativeView__ViewBase(): Any? {
        return null
    }

    /** Creates a native view. Returns either android.view.View or UIView. */
    open fun createNativeView(): Any? {
        return null
    }

    /** Clean up references to the native view. */
    fun disposeNativeView__ViewBase() {
        this._oldLeft = 0.0
        this._oldTop = 0.0
        this._oldRight = 0.0
        this._oldBottom = 0.0
        this.notify(
            EventData.fromJS(
                jsObjectOf("eventName" to ViewBase.disposeNativeViewEvent, "object" to this)
            )
        )
    }

    /** Clean up references to the native view. */
    open fun disposeNativeView() {
        this._oldLeft = 0.0
        this._oldTop = 0.0
        this._oldRight = 0.0
        this._oldBottom = 0.0
        this.notify(
            EventData.fromJS(
                jsObjectOf("eventName" to ViewBase.disposeNativeViewEvent, "object" to this)
            )
        )
    }

    /** Initializes properties/listeners of the native view. */
    fun initNativeView__ViewBase() {}

    /** Initializes properties/listeners of the native view. */
    open fun initNativeView() {}

    /** Resets properties/listeners set to the native view. */
    fun resetNativeView__ViewBase() {}

    /** Resets properties/listeners set to the native view. */
    open fun resetNativeView() {}

    open fun resetNativeViewInternal() {}

    fun _setupAsRootView__ViewBase(context: Any?) {
        this._isRootView = true
        this._setupUI(context)
        this._isRootView = false
    }

    open fun _setupAsRootView(context: Any?) {
        this._isRootView = true
        this._setupUI(context)
        this._isRootView = false
    }

    /**
     * Setups the UI for ViewBase and all its children recursively. This method should *not* be
     * overridden by derived views.
     */
    fun _setupUI__ViewBase(
        context: Any?,
        atIndex: Double? = null,
        parentIsLoaded: Boolean? = null,
    ) {
        if (jsStrictEquals(this._context, context)) {
            if (jsTruthy(this.reusable)) {
                if (
                    ((!this._isRootView && jsTruthy(this.parent)) &&
                        !jsTruthy(this._isAddedToNativeVisualTree))
                ) {
                    val nativeIndex: Double =
                        (this.parent ?: jsCannotRead("_childIndexToNativeChildIndex"))
                            ._childIndexToNativeChildIndex(atIndex)
                    this._isAddedToNativeVisualTree =
                        (this.parent ?: jsCannotRead("_addViewToNativeVisualTree"))
                            ._addViewToNativeVisualTree(this, nativeIndex)
                }
            }
            return
        } else if (jsTruthy(this._context)) {
            this._tearDownUI(true)
        }
        this._context = context
        var nativeView: Any? = this.nativeViewProtected
        if (!jsTruthy(nativeView)) {
            nativeView = this.createNativeView()
        }
        if (
            !jsStrictEquals(this._androidView, nativeView) || !jsTruthy(this.reusable)
        ) {
            this._androidView = nativeView
            if (jsTruthy(nativeView)) {
                val className: String = this.javaClass.simpleName
                if (this._isPaddingRelative == null) {
                    this._isPaddingRelative =
                        if (nativeView is android_view_View) nativeView.isPaddingRelative
                        else jsConvertedBooleanOrNull(jsCallMethod(nativeView, "isPaddingRelative"))
                }
                var result: Any? =
                    Core_ui_core_view_base_index.DEFAULT_VIEW_PADDINGS.get(className)
                if (result == null) {
                    result =
                        org_nativescript_widgets_ViewHelper.getPadding(
                            (nativeView as android_view_View?)
                        ) ?: JSNull
                    Core_ui_core_view_base_index.DEFAULT_VIEW_PADDINGS.set(className, result)
                }
                this._setDefaultPaddings(result)
            }
        }
        this.setNativeView_(nativeView)
        if ((!this._isRootView && jsTruthy(this.parent))) {
            val nativeIndex: Double =
                (this.parent ?: jsCannotRead("_childIndexToNativeChildIndex"))
                    ._childIndexToNativeChildIndex(atIndex)
            this._isAddedToNativeVisualTree =
                (this.parent ?: jsCannotRead("_addViewToNativeVisualTree"))
                    ._addViewToNativeVisualTree(this, nativeIndex)
        }
        this._resumeNativeUpdates(SuspendType.UISetup)
        this.eachChild({ child: ViewBase? ->
            (child ?: jsCannotRead("_setupUI"))._setupUI(context)
            true
        })
    }

    /**
     * Setups the UI for ViewBase and all its children recursively. This method should *not* be
     * overridden by derived views.
     */
    open fun _setupUI(context: Any?, atIndex: Double? = null, parentIsLoaded: Boolean? = null) {
        if (jsStrictEquals(this._context, context)) {
            if (jsTruthy(this.reusable)) {
                if (
                    ((!this._isRootView && jsTruthy(this.parent)) &&
                        !jsTruthy(this._isAddedToNativeVisualTree))
                ) {
                    val nativeIndex: Double =
                        (this.parent ?: jsCannotRead("_childIndexToNativeChildIndex"))
                            ._childIndexToNativeChildIndex(atIndex)
                    this._isAddedToNativeVisualTree =
                        (this.parent ?: jsCannotRead("_addViewToNativeVisualTree"))
                            ._addViewToNativeVisualTree(this, nativeIndex)
                }
            }
            return
        } else if (jsTruthy(this._context)) {
            this._tearDownUI(true)
        }
        this._context = context
        var nativeView: Any? = this.nativeViewProtected
        if (!jsTruthy(nativeView)) {
            nativeView = this.createNativeView()
        }
        if (
            !jsStrictEquals(this._androidView, nativeView) || !jsTruthy(this.reusable)
        ) {
            this._androidView = nativeView
            if (jsTruthy(nativeView)) {
                val className: String = this.javaClass.simpleName
                if (this._isPaddingRelative == null) {
                    this._isPaddingRelative =
                        if (nativeView is android_view_View) nativeView.isPaddingRelative
                        else jsConvertedBooleanOrNull(jsCallMethod(nativeView, "isPaddingRelative"))
                }
                var result: Any? =
                    Core_ui_core_view_base_index.DEFAULT_VIEW_PADDINGS.get(className)
                if (result == null) {
                    result =
                        org_nativescript_widgets_ViewHelper.getPadding(
                            (nativeView as android_view_View?)
                        ) ?: JSNull
                    Core_ui_core_view_base_index.DEFAULT_VIEW_PADDINGS.set(className, result)
                }
                this._setDefaultPaddings(result)
            }
        }
        this.setNativeView_(nativeView)
        if ((!this._isRootView && jsTruthy(this.parent))) {
            val nativeIndex: Double =
                (this.parent ?: jsCannotRead("_childIndexToNativeChildIndex"))
                    ._childIndexToNativeChildIndex(atIndex)
            this._isAddedToNativeVisualTree =
                (this.parent ?: jsCannotRead("_addViewToNativeVisualTree"))
                    ._addViewToNativeVisualTree(this, nativeIndex)
        }
        this._resumeNativeUpdates(SuspendType.UISetup)
        this.eachChild({ child: ViewBase? ->
            (child ?: jsCannotRead("_setupUI"))._setupUI(context)
            true
        })
    }

    /**
     * Set the nativeView field performing extra checks and updates to the native properties on the
     * new view. Use in cases where the createNativeView is not suitable. As an example use in item
     * controls where the native parent view will create the native views for child items.
     */
    open fun setNativeView_(value: Any?) {
        if (jsStrictEquals(this.__nativeView, value)) {
            return
        }
        if (jsTruthy(this.__nativeView)) {
            this._suspendNativeUpdates(SuspendType.NativeView)
        }
        this.__nativeView = kotlin.run {
            val __assigned1: Any? = value
            this.nativeViewProtected = __assigned1
            __assigned1
        }
        if (jsTruthy(this.__nativeView)) {
            this._suspendedUpdates = null
            this.initNativeView()
            this._resumeNativeUpdates(SuspendType.NativeView)
        }
    }

    /**
     * Tears down the UI of a reusable node by making it no longer reusable.
     *
     * @param forceDestroyChildren Force destroy the children (even if they are reusable)
     * @see _tearDownUI
     */
    open fun destroyNode(forceDestroyChildren: Boolean? = null) {
        this.reusable = false
        this.unloadView(this)
        this._tearDownUI(forceDestroyChildren)
    }

    /**
     * Tears down the UI for ViewBase and all its children recursively. This method should *not* be
     * overridden by derived views.
     */
    fun _tearDownUI__ViewBase(force: Boolean? = null) {
        if (!jsTruthy(this._context)) {
            return
        }
        val preserveNativeView: Boolean? = jsAnd(this.reusable) { !jsTruthy(force) }
        this.resetNativeViewInternal()
        if (!jsTruthy(preserveNativeView)) {
            this.eachChild({ child: ViewBase? ->
                (child ?: jsCannotRead("_tearDownUI"))._tearDownUI(true)
                true
            })
        }
        if (jsTruthy(this.parent)) {
            (this.parent ?: jsCannotRead("_removeViewFromNativeVisualTree"))
                ._removeViewFromNativeVisualTree(this)
        }
        if (!jsTruthy(preserveNativeView)) {
            this.disposeNativeView()
            this._suspendNativeUpdates(SuspendType.UISetup)
            this.setNativeView_(jsNull)
            this._androidView = jsNull
            this._iosView = jsNull
            this._context = jsNull
        }
        if (jsTruthy(this.domNode)) {
            jsCallMethod(this.domNode, "dispose")
            this.domNode = null
        }
    }

    /**
     * Tears down the UI for ViewBase and all its children recursively. This method should *not* be
     * overridden by derived views.
     */
    open fun _tearDownUI(force: Boolean? = null) {
        if (!jsTruthy(this._context)) {
            return
        }
        val preserveNativeView: Boolean? = jsAnd(this.reusable) { !jsTruthy(force) }
        this.resetNativeViewInternal()
        if (!jsTruthy(preserveNativeView)) {
            this.eachChild({ child: ViewBase? ->
                (child ?: jsCannotRead("_tearDownUI"))._tearDownUI(true)
                true
            })
        }
        if (jsTruthy(this.parent)) {
            (this.parent ?: jsCannotRead("_removeViewFromNativeVisualTree"))
                ._removeViewFromNativeVisualTree(this)
        }
        if (!jsTruthy(preserveNativeView)) {
            this.disposeNativeView()
            this._suspendNativeUpdates(SuspendType.UISetup)
            this.setNativeView_(jsNull)
            this._androidView = jsNull
            this._iosView = jsNull
            this._context = jsNull
        }
        if (jsTruthy(this.domNode)) {
            jsCallMethod(this.domNode, "dispose")
            this.domNode = null
        }
    }

    fun _childIndexToNativeChildIndex__ViewBase(index: Double? = null): Double {
        return ((index ?: Double.NaN) ?: Double.NaN)
    }

    open fun _childIndexToNativeChildIndex(index: Double? = null): Double {
        return ((index ?: Double.NaN) ?: Double.NaN)
    }

    /**
     * Performs the core logic of adding a child view to the native visual tree. Returns true if the
     * view's native representation has been successfully added, false otherwise. Method is intended
     * to be overridden by inheritors and used as "protected".
     */
    fun _addViewToNativeVisualTree__ViewBase(view: ViewBase?, atIndex: Double? = null): Boolean {
        if (
            jsTruthy(
                (view ?: jsCannotRead("_isAddedToNativeVisualTree"))._isAddedToNativeVisualTree
            )
        ) {
            throw JSException(
                JSError("Child already added to the native visual tree.")
            )
        }
        return true
    }

    /**
     * Performs the core logic of adding a child view to the native visual tree. Returns true if the
     * view's native representation has been successfully added, false otherwise. Method is intended
     * to be overridden by inheritors and used as "protected".
     */
    open fun _addViewToNativeVisualTree(view: ViewBase?, atIndex: Double? = null): Boolean {
        if (
            jsTruthy(
                (view ?: jsCannotRead("_isAddedToNativeVisualTree"))._isAddedToNativeVisualTree
            )
        ) {
            throw JSException(
                JSError("Child already added to the native visual tree.")
            )
        }
        return true
    }

    /** Method is intended to be overridden by inheritors and used as "protected" */
    fun _removeViewFromNativeVisualTree__ViewBase(view: ViewBase?) {
        (view ?: jsCannotSet("_isAddedToNativeVisualTree"))
            ._isAddedToNativeVisualTree = false
    }

    /** Method is intended to be overridden by inheritors and used as "protected" */
    open fun _removeViewFromNativeVisualTree(view: ViewBase?) {
        (view ?: jsCannotSet("_isAddedToNativeVisualTree"))
            ._isAddedToNativeVisualTree = false
    }

    open fun _addVisualState(state: String?) {
        this.deletePseudoClass(this.defaultVisualState)
        this.addPseudoClass(state)
    }

    open fun _removeVisualState(state: String?) {
        this.deletePseudoClass(state)
        if (!jsTruthy((this.cssPseudoClasses ?: jsCannotRead("size")).size)) {
            this.addPseudoClass(this.defaultVisualState)
        }
    }

    /** @deprecated Use View._addVisualState() and View._removeVisualState() instead. */
    open fun _goToVisualState(state: String?) {
        jsLog(
            "_goToVisualState() is deprecated. Use View._addVisualState() and View._removeVisualState() instead."
        )
        if (org.nativescript.kit.Trace.isEnabled()) {
            org.nativescript.kit.Trace.write(
                jsToStringDefaultThrowing(this) +
                    " going to state: " +
                    jsToString((state ?: "undefined")),
                org.nativescript.kit.Trace.categories.Style,
            )
        }
        if (state == this._visualState) {
            return
        }
        this.deletePseudoClass(this._visualState)
        this._visualState = state
        this.addPseudoClass(state)
    }

    /**
     * @deprecated
     *
     * This used to be the way to set attribute values in early {N} versions. Now attributes are
     * expected to be set as plain properties on the view instances.
     */
    open fun _applyXmlAttribute(attribute: String?, value: String?): Boolean {
        jsLog(
            "ViewBase._applyXmlAttribute(...) is deprecated; set attributes as plain properties instead"
        )
        if (
            attribute == "style" ||
                attribute == "rows" ||
                attribute == "columns" ||
                attribute == "fontAttributes"
        ) {
            jsSet(this, jsToString((attribute ?: "undefined")), value)
            return true
        }
        return false
    }

    open fun setInlineStyle(style: String?) {
        if (jsTypeof(style) != "string") {
            throw JSException(JSError("Parameter should be valid CSS string!"))
        }
        jsCall(Core_ui_styling_style_scope.applyInlineStyle, this, style, null)
    }

    fun _parentChanged__ViewBase(oldParent: ViewBase?) {
        val newParent: ViewBase? = this.parent
        if (jsTruthy(oldParent)) {
            Core_ui_core_properties_index.clearInheritedProperties(this)
            if (jsTruthy(this.bindingContextBoundToParentBindingContextChanged)) {
                (oldParent ?: jsCannotRead("off")).off(
                    "bindingContextChange",
                    this::bindingContextChanged,
                    this,
                )
            }
        } else if (jsTruthy(this.shouldAddHandlerToParentBindingContextChanged)) {
            (newParent ?: jsCannotRead("on")).on(
                "bindingContextChange",
                jsUnchecked<(EventData) -> Unit>(this::bindingContextChanged),
                this,
            )
            ((this.bindings ?: jsCannotRead("get")).get("bindingContext")
                    ?: jsObjectRequired())
                .bind((newParent ?: jsCannotRead("bindingContext")).bindingContext)
        }
    }

    open fun _parentChanged(oldParent: ViewBase?) {
        val newParent: ViewBase? = this.parent
        if (jsTruthy(oldParent)) {
            Core_ui_core_properties_index.clearInheritedProperties(this)
            if (jsTruthy(this.bindingContextBoundToParentBindingContextChanged)) {
                (oldParent ?: jsCannotRead("off")).off(
                    "bindingContextChange",
                    this::bindingContextChanged,
                    this,
                )
            }
        } else if (jsTruthy(this.shouldAddHandlerToParentBindingContextChanged)) {
            (newParent ?: jsCannotRead("on")).on(
                "bindingContextChange",
                jsUnchecked<(EventData) -> Unit>(this::bindingContextChanged),
                this,
            )
            ((this.bindings ?: jsCannotRead("get")).get("bindingContext")
                    ?: jsObjectRequired())
                .bind((newParent ?: jsCannotRead("bindingContext")).bindingContext)
        }
    }

    open fun onResumeNativeUpdates() {
        Core_ui_core_properties_index.runInitNativeView(this)
    }

    override fun toString(): String {
        var str: String = this.typeName
        if (!this.id.isNullOrEmpty()) {
            str += "<${this.id}>"
        } else {
            str += "(${js((this._domId ?: Double.NaN))})"
        }
        val source: Source__debug_source? = Source__debug_source.get(this)
        if (jsTruthy(source)) {
            str += "@${jsToString(source)};"
        }
        return str
    }

    /**
     * @private Notifies each child's css state for change, recursively. Either the style scope,
     *   className or id properties were changed.
     */
    open fun _onCssStateChange() {
        this._cssState?.onChange()
        Core_ui_core_view_base_index.notifyDescendantsCssStateChange(this)
    }

    open fun _inheritStyleScope(styleScope: StyleScope?) {
        if (jsTruthy(this._isStyleScopeHost)) {
            return
        }
        if (this._styleScope !== styleScope) {
            this._styleScope = styleScope
            this._onCssStateChange()
            this.eachChild({ child: ViewBase? ->
                (child ?: jsCannotRead("_inheritStyleScope"))._inheritStyleScope(
                    styleScope
                )
                true
            })
        }
    }

    fun showModal__ViewBase(moduleOrView: Any?, modalOptions: Any? = null): ViewBase? {
        val parent: ViewBase? = this.parent
        return kotlin.run {
            val __v_1 = parent
            if (jsTruthy(__v_1))
                (parent ?: jsCannotRead("showModal")).showModal(
                    jsCastCarried(moduleOrView, ViewBase::class.java),
                    modalOptions,
                )
            else (__v_1 ?: jsObjectRequired())
        }
    }

    open fun showModal(moduleOrView: Any?, modalOptions: Any? = null): ViewBase? {
        val parent: ViewBase? = this.parent
        return kotlin.run {
            val __v_1 = parent
            if (jsTruthy(__v_1))
                (parent ?: jsCannotRead("showModal")).showModal(
                    jsCastCarried(moduleOrView, ViewBase::class.java),
                    modalOptions,
                )
            else (__v_1 ?: jsObjectRequired())
        }
    }

    /**
     * Closes the current modal view that this page is showing.
     *
     * @param context - Any context you want to pass back to the host when closing the modal view.
     */
    fun closeModal__ViewBase(args: JSArray<Any?>) {
        val parent: ViewBase? = this.parent
        if (jsTruthy(parent)) {
            (parent ?: jsCannotRead("closeModal")).closeModal(
                JSArray<Any?>((args).toList())
            )
        }
    }

    /**
     * Closes the current modal view that this page is showing.
     *
     * @param context - Any context you want to pass back to the host when closing the modal view.
     */
    open fun closeModal(args: JSArray<Any?>) {
        val parent: ViewBase? = this.parent
        if (jsTruthy(parent)) {
            (parent ?: jsCannotRead("closeModal")).closeModal(
                JSArray<Any?>((args).toList())
            )
        }
    }

    /** Method is intended to be overridden by inheritors and used as "protected" */
    fun _dialogClosed__ViewBase() {
        this.eachChild({ child: ViewBase? ->
            (child ?: jsCannotRead("_dialogClosed"))._dialogClosed()
            true
        })
    }

    /** Method is intended to be overridden by inheritors and used as "protected" */
    open fun _dialogClosed() {
        this.eachChild({ child: ViewBase? ->
            (child ?: jsCannotRead("_dialogClosed"))._dialogClosed()
            true
        })
    }

    /** Method is intended to be overridden by inheritors and used as "protected" */
    fun _onRootViewReset__ViewBase() {
        this.eachChild({ child: ViewBase? ->
            (child ?: jsCannotRead("_onRootViewReset"))._onRootViewReset()
            true
        })
    }

    /** Method is intended to be overridden by inheritors and used as "protected" */
    open fun _onRootViewReset() {
        this.eachChild({ child: ViewBase? ->
            (child ?: jsCannotRead("_onRootViewReset"))._onRootViewReset()
            true
        })
    }

    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(71).also { __k ->
                __k.addAll(super.jsDeclaredKeys)
                __k.add("_onLoadedCalled")
                __k.add("_onUnloadedCalled")
                __k.add("_isRootView")
                __k.add("_effectivePaddingTop")
                __k.add("_effectivePaddingRight")
                __k.add("_effectivePaddingBottom")
                __k.add("_effectivePaddingLeft")
                __k.add("_defaultPaddingTop")
                __k.add("_defaultPaddingRight")
                __k.add("_defaultPaddingBottom")
                __k.add("_defaultPaddingLeft")
                if (_cssState != null) __k.add("_cssState")
                if (pseudoClassAliases != null) __k.add("pseudoClassAliases")
                if ((jsMadeBits0 and (1L shl 1)) != 0L) __k.add("_iosView")
                if ((jsMadeBits0 and (1L shl 2)) != 0L) __k.add("_androidView")
                if ((jsMadeBits0 and (1L shl 3)) != 0L) __k.add("_style")
                if ((jsMadeBits0 and (1L shl 4)) != 0L) __k.add("_isLoaded")
                if ((jsMadeBits0 and (1L shl 5)) != 0L) __k.add("_isPaddingRelative")
                if ((jsMadeBits0 and (1L shl 6)) != 0L) __k.add("_visualState")
                if ((jsMadeBits0 and (1L shl 7)) != 0L) __k.add("_templateParent")
                if ((jsMadeBits0 and (1L shl 8)) != 0L) __k.add("__nativeView")
                if ((jsMadeBits0 and (1L shl 9)) != 0L) __k.add("domNode")
                if ((jsMadeBits0 and (1L shl 10)) != 0L) __k.add("recycleNativeView")
                if ((jsMadeBits0 and (1L shl 11)) != 0L) __k.add("viewController")
                if ((jsMadeBits0 and (1L shl 13)) != 0L) __k.add("nativeViewProtected")
                if ((jsMadeBits0 and (1L shl 14)) != 0L) __k.add("parent")
                if ((jsMadeBits0 and (1L shl 15)) != 0L) __k.add("isCollapsed")
                if ((jsMadeBits0 and (1L shl 19)) != 0L) __k.add("sharedTransitionTag")
                if ((jsMadeBits0 and (1L shl 20)) != 0L) __k.add("sharedTransitionIgnore")
                if ((jsMadeBits0 and (1L shl 21)) != 0L) __k.add("_domId")
                if ((jsMadeBits0 and (1L shl 22)) != 0L) __k.add("_context")
                if ((jsMadeBits0 and (1L shl 23)) != 0L) __k.add("_isAddedToNativeVisualTree")
                if ((jsMadeBits0 and (1L shl 24)) != 0L) __k.add("_styleScope")
                if ((jsMadeBits0 and (1L shl 25)) != 0L) __k.add("_suspendedUpdates")
                if ((jsMadeBits0 and (1L shl 26)) != 0L) __k.add("_suspendNativeUpdatesCount")
                if ((jsMadeBits0 and (1L shl 27)) != 0L) __k.add("_isStyleScopeHost")
                if ((jsMadeBits0 and (1L shl 28)) != 0L)
                    __k.add("_automaticallyAdjustsScrollViewInsets")
                if ((jsMadeBits0 and (1L shl 31)) != 0L) __k.add("effectiveLeft")
                if ((jsMadeBits0 and (1L shl 32)) != 0L) __k.add("effectiveTop")
                if ((jsMadeBits0 and (1L shl 45)) != 0L) __k.add("_oldLeft")
                if ((jsMadeBits0 and (1L shl 46)) != 0L) __k.add("_oldTop")
                if ((jsMadeBits0 and (1L shl 47)) != 0L) __k.add("_oldRight")
                if ((jsMadeBits0 and (1L shl 48)) != 0L) __k.add("_oldBottom")
                if ((jsMadeBits0 and (1L shl 49)) != 0L) __k.add("_ignoreFlexMinWidthHeightReset")
                if ((jsMadeBits0 and (1L shl 50)) != 0L) __k.add("effectiveMinWidth")
                if ((jsMadeBits0 and (1L shl 51)) != 0L) __k.add("effectiveMinHeight")
                if ((jsMadeBits0 and (1L shl 52)) != 0L) __k.add("effectiveMaxWidth")
                if ((jsMadeBits0 and (1L shl 53)) != 0L) __k.add("effectiveMaxHeight")
                if ((jsMadeBits0 and (1L shl 54)) != 0L) __k.add("effectiveWidth")
                if ((jsMadeBits0 and (1L shl 55)) != 0L) __k.add("effectiveHeight")
                if ((jsMadeBits0 and (1L shl 56)) != 0L) __k.add("effectiveMarginTop")
                if ((jsMadeBits0 and (1L shl 57)) != 0L) __k.add("effectiveMarginRight")
                if ((jsMadeBits0 and (1L shl 58)) != 0L) __k.add("effectiveMarginBottom")
                if ((jsMadeBits0 and (1L shl 59)) != 0L) __k.add("effectiveMarginLeft")
                if ((jsMadeBits0 and (1L shl 60)) != 0L) __k.add("effectiveBorderTopWidth")
                if ((jsMadeBits0 and (1L shl 61)) != 0L) __k.add("effectiveBorderRightWidth")
                if ((jsMadeBits0 and (1L shl 62)) != 0L) __k.add("effectiveBorderBottomWidth")
                if ((jsMadeBits0 and (1L shl 63)) != 0L) __k.add("effectiveBorderLeftWidth")
                if ((jsMadeBits1 and (1L shl 0)) != 0L) __k.add("effectiveRowGap")
                if ((jsMadeBits1 and (1L shl 1)) != 0L) __k.add("effectiveColumnGap")
                if ((jsMadeBits1 and (1L shl 2)) != 0L) __k.add("_moduleName")
                if ((jsMadeBits1 and (1L shl 3)) != 0L) __k.add("reusable")
                if ((jsMadeBits1 and (1L shl 4)) != 0L) __k.add("cssClasses")
                if ((jsMadeBits1 and (1L shl 5)) != 0L) __k.add("cssPseudoClasses")
                if ((jsMadeBits1 and (1L shl 6)) != 0L) __k.add("bindings")
                if ((jsMadeBits1 and (1L shl 7)) != 0L)
                    __k.add("shouldAddHandlerToParentBindingContextChanged")
                if ((jsMadeBits1 and (1L shl 8)) != 0L)
                    __k.add("bindingContextBoundToParentBindingContextChanged")
            }

    override val jsClassName: String?
        get() = "ViewBase"

    override fun jsGet(key: String): Any? =
        when (key) {
            "_onLoadedCalled" -> this._onLoadedCalled
            "_onUnloadedCalled" -> this._onUnloadedCalled
            "_iosView" -> if ((jsMadeBits0 and (1L shl 1)) != 0L) this._iosView else null
            "_androidView" -> if ((jsMadeBits0 and (1L shl 2)) != 0L) this._androidView else null
            "_style" -> if ((jsMadeBits0 and (1L shl 3)) != 0L) this._style else null
            "_isLoaded" -> if ((jsMadeBits0 and (1L shl 4)) != 0L) this._isLoaded else null
            "_isRootView" -> this._isRootView
            "_effectivePaddingTop" -> jsNulled(this._effectivePaddingTop)
            "_effectivePaddingRight" -> jsNulled(this._effectivePaddingRight)
            "_effectivePaddingBottom" -> jsNulled(this._effectivePaddingBottom)
            "_effectivePaddingLeft" -> jsNulled(this._effectivePaddingLeft)
            "_defaultPaddingTop" -> this._defaultPaddingTop
            "_defaultPaddingRight" -> this._defaultPaddingRight
            "_defaultPaddingBottom" -> this._defaultPaddingBottom
            "_defaultPaddingLeft" -> this._defaultPaddingLeft
            "_isPaddingRelative" ->
                if ((jsMadeBits0 and (1L shl 5)) != 0L) this._isPaddingRelative else null
            "_visualState" -> if ((jsMadeBits0 and (1L shl 6)) != 0L) this._visualState else null
            "_templateParent" ->
                if ((jsMadeBits0 and (1L shl 7)) != 0L) this._templateParent else null
            "__nativeView" -> if ((jsMadeBits0 and (1L shl 8)) != 0L) this.__nativeView else null
            "domNode" -> if ((jsMadeBits0 and (1L shl 9)) != 0L) this.domNode else null
            "recycleNativeView" -> this.recycleNativeView
            "viewController" ->
                if ((jsMadeBits0 and (1L shl 11)) != 0L) this.viewController else null
            "bindingContext" -> this.bindingContext
            "nativeViewProtected" ->
                if ((jsMadeBits0 and (1L shl 13)) != 0L) this.nativeViewProtected else null
            "parent" -> if ((jsMadeBits0 and (1L shl 14)) != 0L) this.parent else null
            "isCollapsed" -> this.isCollapsed
            "id" -> this.id
            "className" -> this.className
            "hidden" -> this.hidden
            "sharedTransitionTag" ->
                if ((jsMadeBits0 and (1L shl 19)) != 0L) this.sharedTransitionTag else null
            "sharedTransitionIgnore" ->
                if ((jsMadeBits0 and (1L shl 20)) != 0L) this.sharedTransitionIgnore else null
            "defaultVisualState" -> this.defaultVisualState
            "_domId" -> if ((jsMadeBits0 and (1L shl 21)) != 0L) this._domId else null
            "_context" -> if ((jsMadeBits0 and (1L shl 22)) != 0L) this._context else null
            "_isAddedToNativeVisualTree" ->
                if ((jsMadeBits0 and (1L shl 23)) != 0L) this._isAddedToNativeVisualTree else null
            "_cssState" -> this._cssState
            "_styleScope" -> if ((jsMadeBits0 and (1L shl 24)) != 0L) this._styleScope else null
            "_suspendedUpdates" ->
                if ((jsMadeBits0 and (1L shl 25)) != 0L) this._suspendedUpdates else null
            "_suspendNativeUpdatesCount" -> this._suspendNativeUpdatesCount
            "_isStyleScopeHost" ->
                if ((jsMadeBits0 and (1L shl 27)) != 0L) this._isStyleScopeHost else null
            "_automaticallyAdjustsScrollViewInsets" ->
                if ((jsMadeBits0 and (1L shl 28)) != 0L) this._automaticallyAdjustsScrollViewInsets
                else null
            "left" -> this.left
            "top" -> this.top
            "effectiveLeft" -> if ((jsMadeBits0 and (1L shl 31)) != 0L) this.effectiveLeft else null
            "effectiveTop" -> if ((jsMadeBits0 and (1L shl 32)) != 0L) this.effectiveTop else null
            "dock" -> this.dock
            "row" -> this.row
            "col" -> this.col
            "column" -> this.column
            "rowSpan" -> this.rowSpan
            "colSpan" -> this.colSpan
            "columnSpan" -> this.columnSpan
            "order" -> this.order
            "flexGrow" -> this.flexGrow
            "flexShrink" -> this.flexShrink
            "flexWrapBefore" -> this.flexWrapBefore
            "alignSelf" -> this.alignSelf
            "_oldLeft" -> this._oldLeft
            "_oldTop" -> this._oldTop
            "_oldRight" -> this._oldRight
            "_oldBottom" -> this._oldBottom
            "_ignoreFlexMinWidthHeightReset" ->
                if ((jsMadeBits0 and (1L shl 49)) != 0L) this._ignoreFlexMinWidthHeightReset
                else null
            "effectiveMinWidth" -> this.effectiveMinWidth
            "effectiveMinHeight" -> this.effectiveMinHeight
            "effectiveMaxWidth" -> this.effectiveMaxWidth
            "effectiveMaxHeight" -> this.effectiveMaxHeight
            "effectiveWidth" -> this.effectiveWidth
            "effectiveHeight" -> this.effectiveHeight
            "effectiveMarginTop" -> this.effectiveMarginTop
            "effectiveMarginRight" -> this.effectiveMarginRight
            "effectiveMarginBottom" -> this.effectiveMarginBottom
            "effectiveMarginLeft" -> this.effectiveMarginLeft
            "effectiveBorderTopWidth" -> this.effectiveBorderTopWidth
            "effectiveBorderRightWidth" -> this.effectiveBorderRightWidth
            "effectiveBorderBottomWidth" -> this.effectiveBorderBottomWidth
            "effectiveBorderLeftWidth" -> this.effectiveBorderLeftWidth
            "effectiveRowGap" -> this.effectiveRowGap
            "effectiveColumnGap" -> this.effectiveColumnGap
            "_moduleName" -> if ((jsMadeBits1 and (1L shl 2)) != 0L) this._moduleName else null
            "reusable" -> this.reusable
            "cssClasses" -> if ((jsMadeBits1 and (1L shl 4)) != 0L) this.cssClasses else null
            "cssPseudoClasses" ->
                if ((jsMadeBits1 and (1L shl 5)) != 0L) this.cssPseudoClasses else null
            "pseudoClassAliases" -> this.pseudoClassAliases
            "bindings" -> if ((jsMadeBits1 and (1L shl 6)) != 0L) this.bindings else null
            "shouldAddHandlerToParentBindingContextChanged" ->
                if ((jsMadeBits1 and (1L shl 7)) != 0L)
                    this.shouldAddHandlerToParentBindingContextChanged
                else null
            "bindingContextBoundToParentBindingContextChanged" ->
                if ((jsMadeBits1 and (1L shl 8)) != 0L)
                    this.bindingContextBoundToParentBindingContextChanged
                else null
            "cssType" -> this.cssType
            "parentNode" -> this.parentNode
            "nativeView" -> this.nativeView
            "typeName" -> this.typeName
            "style" -> this.style
            "android" -> this.android
            "ios" -> this.ios
            "isLoaded" -> this.isLoaded
            "class" -> this.__class__
            "effectivePaddingTop" -> this.effectivePaddingTop
            "effectivePaddingRight" -> this.effectivePaddingRight
            "effectivePaddingBottom" -> this.effectivePaddingBottom
            "effectivePaddingLeft" -> this.effectivePaddingLeft
            "page" -> this.page
            "visualState" -> this.visualState
            "getEffectivePaddingShorthand" -> jsFunction { this.getEffectivePaddingShorthand() }
            "getViewById" ->
                jsFunction { __a -> this.getViewById(jsConvertedStringOrNull(__a.getOrNull(0))) }
            "getViewByDomId" ->
                jsFunction { __a -> this.getViewByDomId(jsConvertedNumberOrZero(__a.getOrNull(0))) }
            "ensureDomNode" ->
                jsFunction {
                    this.ensureDomNode()
                    null
                }
            "set" ->
                jsFunction { __a ->
                    this.set(jsConvertedStringOrNull(__a.getOrNull(0)), __a.getOrNull(1))
                    null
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
            "_layoutParent" ->
                jsFunction {
                    this._layoutParent()
                    null
                }
            "_setDefaultPaddings" ->
                jsFunction { __a ->
                    this._setDefaultPaddings(__a.getOrNull(0))
                    null
                }
            "_suspendNativeUpdates" ->
                jsFunction { __a ->
                    this._suspendNativeUpdates(jsConvertedNumberOrZero(__a.getOrNull(0)))
                    null
                }
            "_resumeNativeUpdates" ->
                jsFunction { __a ->
                    this._resumeNativeUpdates(jsConvertedNumberOrZero(__a.getOrNull(0)))
                    null
                }
            "_batchUpdate" ->
                jsFunction { __a -> this._batchUpdate(jsFunction0<Any?>(__a.getOrNull(0))) }
            "setFlag" ->
                jsFunction { __a ->
                    this.setFlag(
                        jsConvertedStringOrNull(__a.getOrNull(0)),
                        jsConvertedBooleanOrFalse(__a.getOrNull(1)),
                    )
                    null
                }
            "isFlagSet" ->
                jsFunction { __a -> this.isFlagSet(jsConvertedStringOrNull(__a.getOrNull(0))) }
            "callFunctionWithSuper" ->
                jsFunction { __a ->
                    this.callFunctionWithSuper(
                        jsConvertedStringOrNull(__a.getOrNull(0)),
                        jsFunction0<Unit>(__a.getOrNull(1)),
                    )
                    null
                }
            "callLoaded" ->
                jsFunction {
                    this.callLoaded()
                    null
                }
            "callUnloaded" ->
                jsFunction {
                    this.callUnloaded()
                    null
                }
            "notifyPseudoClassChanged" ->
                jsFunction { __a ->
                    this.notifyPseudoClassChanged(jsConvertedStringOrNull(__a.getOrNull(0)))
                    null
                }
            "addSinglePseudoClass" ->
                jsFunction { __a ->
                    this.addSinglePseudoClass(jsConvertedStringOrNull(__a.getOrNull(0)))
                    null
                }
            "deleteSinglePseudoClass" ->
                jsFunction { __a ->
                    this.deleteSinglePseudoClass(jsConvertedStringOrNull(__a.getOrNull(0)))
                    null
                }
            "addPseudoClass" ->
                (jsOwnProperty(this, "addPseudoClass")
                        ?: JSFound(
                            jsFunction { __a ->
                                this.addPseudoClass(jsConvertedStringOrNull(__a.getOrNull(0)))
                                null
                            }
                        ))
                    .value
            "deletePseudoClass" ->
                jsFunction { __a ->
                    this.deletePseudoClass(jsConvertedStringOrNull(__a.getOrNull(0)))
                    null
                }
            "bindingContextChanged" ->
                jsFunction { __a ->
                    this.bindingContextChanged(__a.getOrNull(0))
                    null
                }
            "bind" ->
                jsFunction { __a ->
                    this.bind(__a.getOrNull(0), __a.getOrNull(1))
                    null
                }
            "unbind" ->
                jsFunction { __a ->
                    this.unbind(jsConvertedStringOrNull(__a.getOrNull(0)))
                    null
                }
            "performLayout" ->
                jsFunction { __a ->
                    this.performLayout(jsConvertedNumberOrZero(__a.getOrNull(0)))
                    null
                }
            "requestLayout" ->
                jsFunction {
                    this.requestLayout()
                    null
                }
            "eachChild" ->
                jsFunction { __a ->
                    this.eachChild(jsFunction1<ViewBase, Boolean>(__a.getOrNull(0)))
                    null
                }
            "_inheritStyles" ->
                jsFunction { __a ->
                    this._inheritStyles(jsCast(__a.getOrNull(0), ViewBase::class.java))
                    null
                }
            "_addView" ->
                jsFunction { __a ->
                    this._addView(__a.getOrNull(0), jsConvertedNumberOrNull(__a.getOrNull(1)))
                    null
                }
            "_addViewCore" ->
                jsFunction { __a ->
                    this._addViewCore(
                        jsCast(__a.getOrNull(0), ViewBase::class.java),
                        jsConvertedNumberOrNull(__a.getOrNull(1)),
                    )
                    null
                }
            "loadView" ->
                jsFunction { __a ->
                    this.loadView(jsCast(__a.getOrNull(0), ViewBase::class.java))
                    null
                }
            "_shouldDelayLayout" -> jsFunction { this._shouldDelayLayout() }
            "unloadView" ->
                jsFunction { __a ->
                    this.unloadView(jsCast(__a.getOrNull(0), ViewBase::class.java))
                    null
                }
            "_isChildPresented" ->
                jsFunction { __a ->
                    this._isChildPresented(jsCast(__a.getOrNull(0), ViewBase::class.java))
                }
            "_removeView" ->
                jsFunction { __a ->
                    this._removeView(jsCast(__a.getOrNull(0), ViewBase::class.java))
                    null
                }
            "_removeViewCore" ->
                jsFunction { __a ->
                    this._removeViewCore(jsCast(__a.getOrNull(0), ViewBase::class.java))
                    null
                }
            "createNativeView" -> jsFunction { this.createNativeView() }
            "disposeNativeView" ->
                jsFunction {
                    this.disposeNativeView()
                    null
                }
            "initNativeView" ->
                jsFunction {
                    this.initNativeView()
                    null
                }
            "resetNativeView" ->
                jsFunction {
                    this.resetNativeView()
                    null
                }
            "resetNativeViewInternal" ->
                jsFunction {
                    this.resetNativeViewInternal()
                    null
                }
            "_setupAsRootView" ->
                jsFunction { __a ->
                    this._setupAsRootView(__a.getOrNull(0))
                    null
                }
            "_setupUI" ->
                jsFunction { __a ->
                    this._setupUI(
                        __a.getOrNull(0),
                        jsConvertedNumberOrNull(__a.getOrNull(1)),
                        jsConvertedBooleanOrNull(__a.getOrNull(2)),
                    )
                    null
                }
            "setNativeView" ->
                jsFunction { __a ->
                    this.setNativeView_(__a.getOrNull(0))
                    null
                }
            "destroyNode" ->
                jsFunction { __a ->
                    this.destroyNode(jsConvertedBooleanOrNull(__a.getOrNull(0)))
                    null
                }
            "_tearDownUI" ->
                jsFunction { __a ->
                    this._tearDownUI(jsConvertedBooleanOrNull(__a.getOrNull(0)))
                    null
                }
            "_childIndexToNativeChildIndex" ->
                jsFunction { __a ->
                    this._childIndexToNativeChildIndex(jsConvertedNumberOrNull(__a.getOrNull(0)))
                }
            "_addViewToNativeVisualTree" ->
                jsFunction { __a ->
                    this._addViewToNativeVisualTree(
                        jsCast(__a.getOrNull(0), ViewBase::class.java),
                        jsConvertedNumberOrNull(__a.getOrNull(1)),
                    )
                }
            "_removeViewFromNativeVisualTree" ->
                jsFunction { __a ->
                    this._removeViewFromNativeVisualTree(
                        jsCast(__a.getOrNull(0), ViewBase::class.java)
                    )
                    null
                }
            "_addVisualState" ->
                jsFunction { __a ->
                    this._addVisualState(jsConvertedStringOrNull(__a.getOrNull(0)))
                    null
                }
            "_removeVisualState" ->
                jsFunction { __a ->
                    this._removeVisualState(jsConvertedStringOrNull(__a.getOrNull(0)))
                    null
                }
            "_goToVisualState" ->
                jsFunction { __a ->
                    this._goToVisualState(jsConvertedStringOrNull(__a.getOrNull(0)))
                    null
                }
            "_applyXmlAttribute" ->
                jsFunction { __a ->
                    this._applyXmlAttribute(
                        jsConvertedStringOrNull(__a.getOrNull(0)),
                        jsConvertedStringOrNull(__a.getOrNull(1)),
                    )
                }
            "setInlineStyle" ->
                jsFunction { __a ->
                    this.setInlineStyle(jsConvertedStringOrNull(__a.getOrNull(0)))
                    null
                }
            "_parentChanged" ->
                jsFunction { __a ->
                    this._parentChanged(jsCast(__a.getOrNull(0), ViewBase::class.java))
                    null
                }
            "onResumeNativeUpdates" ->
                jsFunction {
                    this.onResumeNativeUpdates()
                    null
                }
            "_onCssStateChange" ->
                jsFunction {
                    this._onCssStateChange()
                    null
                }
            "_inheritStyleScope" ->
                jsFunction { __a ->
                    this._inheritStyleScope(jsCast(__a.getOrNull(0), StyleScope::class.java))
                    null
                }
            "showModal" -> jsFunction { __a -> this.showModal(__a.getOrNull(0), __a.getOrNull(1)) }
            "closeModal" ->
                jsFunction { __a ->
                    this.closeModal(JSArray(__a.drop(0).toMutableList()))
                    null
                }
            "_dialogClosed" ->
                jsFunction {
                    this._dialogClosed()
                    null
                }
            "_onRootViewReset" ->
                jsFunction {
                    this._onRootViewReset()
                    null
                }
            else -> super.jsGet(key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "_onLoadedCalled" -> this._onLoadedCalled = jsConvertedBoolean(value, "_onLoadedCalled")
            "_onUnloadedCalled" ->
                this._onUnloadedCalled = jsConvertedBoolean(value, "_onUnloadedCalled")
            "_iosView" -> this._iosView = value
            "_androidView" -> this._androidView = value
            "_style" -> this._style = jsCast(value, Style::class.java)
            "_isLoaded" -> this._isLoaded = jsConvertedBooleanOrNull(value, "_isLoaded")
            "_isRootView" -> this._isRootView = jsConvertedBoolean(value, "_isRootView")
            "_effectivePaddingTop" ->
                this._effectivePaddingTop = jsConvertedNumberOrNull(value, "_effectivePaddingTop")
            "_effectivePaddingRight" ->
                this._effectivePaddingRight =
                    jsConvertedNumberOrNull(value, "_effectivePaddingRight")
            "_effectivePaddingBottom" ->
                this._effectivePaddingBottom =
                    jsConvertedNumberOrNull(value, "_effectivePaddingBottom")
            "_effectivePaddingLeft" ->
                this._effectivePaddingLeft = jsConvertedNumberOrNull(value, "_effectivePaddingLeft")
            "_defaultPaddingTop" ->
                this._defaultPaddingTop = jsConvertedNumber(value, "_defaultPaddingTop")
            "_defaultPaddingRight" ->
                this._defaultPaddingRight = jsConvertedNumber(value, "_defaultPaddingRight")
            "_defaultPaddingBottom" ->
                this._defaultPaddingBottom = jsConvertedNumber(value, "_defaultPaddingBottom")
            "_defaultPaddingLeft" ->
                this._defaultPaddingLeft = jsConvertedNumber(value, "_defaultPaddingLeft")
            "_isPaddingRelative" ->
                this._isPaddingRelative = jsConvertedBooleanOrNull(value, "_isPaddingRelative")
            "_visualState" -> this._visualState = jsConvertedStringOrNull(value, "_visualState")
            "_templateParent" -> this._templateParent = jsCast(value, ViewBase::class.java)
            "__nativeView" -> this.__nativeView = value
            "domNode" -> this.domNode = value
            "recycleNativeView" ->
                this.recycleNativeView = jsConvertedStringOrNull(value, "recycleNativeView")
            "viewController" -> this.viewController = value
            "bindingContext" -> jsExpandoSet(this, "bindingContext", value)
            "nativeViewProtected" -> this.nativeViewProtected = value
            "parent" -> this.parent = jsCast(value, ViewBase::class.java)
            "isCollapsed" -> this.isCollapsed = value
            "id" -> jsExpandoSet(this, "id", value)
            "className" -> jsExpandoSet(this, "className", value)
            "hidden" -> jsExpandoSet(this, "hidden", value)
            "sharedTransitionTag" ->
                this.sharedTransitionTag = jsConvertedStringOrNull(value, "sharedTransitionTag")
            "sharedTransitionIgnore" ->
                this.sharedTransitionIgnore =
                    jsConvertedBooleanOrNull(value, "sharedTransitionIgnore")
            "defaultVisualState" -> jsExpandoSet(this, "defaultVisualState", value)
            "_domId" -> this._domId = jsConvertedNumberOrNull(value, "_domId")
            "_context" -> this._context = value
            "_isAddedToNativeVisualTree" ->
                this._isAddedToNativeVisualTree =
                    jsConvertedBooleanOrNull(value, "_isAddedToNativeVisualTree")
            "_cssState" -> this._cssState = jsCast(value, CssState::class.java)
            "_styleScope" -> this._styleScope = jsCast(value, StyleScope::class.java)
            "_suspendedUpdates" -> this._suspendedUpdates = jsRecordOrNull<Any?>(value)
            "_suspendNativeUpdatesCount" ->
                this._suspendNativeUpdatesCount =
                    jsConvertedNumberOrNull(value, "_suspendNativeUpdatesCount")
            "_isStyleScopeHost" ->
                this._isStyleScopeHost = jsConvertedBooleanOrNull(value, "_isStyleScopeHost")
            "_automaticallyAdjustsScrollViewInsets" ->
                this._automaticallyAdjustsScrollViewInsets =
                    jsConvertedBooleanOrNull(value, "_automaticallyAdjustsScrollViewInsets")
            "left" -> jsExpandoSet(this, "left", value)
            "top" -> jsExpandoSet(this, "top", value)
            "effectiveLeft" -> this.effectiveLeft = jsConvertedNumberOrNull(value, "effectiveLeft")
            "effectiveTop" -> this.effectiveTop = jsConvertedNumberOrNull(value, "effectiveTop")
            "dock" -> jsExpandoSet(this, "dock", value)
            "row" -> jsExpandoSet(this, "row", value)
            "col" -> jsExpandoSet(this, "col", value)
            "column" -> jsExpandoSet(this, "column", value)
            "rowSpan" -> jsExpandoSet(this, "rowSpan", value)
            "colSpan" -> jsExpandoSet(this, "colSpan", value)
            "columnSpan" -> jsExpandoSet(this, "columnSpan", value)
            "order" -> jsExpandoSet(this, "order", value)
            "flexGrow" -> jsExpandoSet(this, "flexGrow", value)
            "flexShrink" -> jsExpandoSet(this, "flexShrink", value)
            "flexWrapBefore" -> jsExpandoSet(this, "flexWrapBefore", value)
            "alignSelf" -> jsExpandoSet(this, "alignSelf", value)
            "_oldLeft" -> this._oldLeft = jsConvertedNumberOrNull(value, "_oldLeft")
            "_oldTop" -> this._oldTop = jsConvertedNumberOrNull(value, "_oldTop")
            "_oldRight" -> this._oldRight = jsConvertedNumberOrNull(value, "_oldRight")
            "_oldBottom" -> this._oldBottom = jsConvertedNumberOrNull(value, "_oldBottom")
            "_ignoreFlexMinWidthHeightReset" ->
                this._ignoreFlexMinWidthHeightReset =
                    jsConvertedBooleanOrNull(value, "_ignoreFlexMinWidthHeightReset")
            "effectiveMinWidth" ->
                this.effectiveMinWidth = jsConvertedNumberOrNull(value, "effectiveMinWidth")
            "effectiveMinHeight" ->
                this.effectiveMinHeight = jsConvertedNumberOrNull(value, "effectiveMinHeight")
            "effectiveMaxWidth" ->
                this.effectiveMaxWidth = jsConvertedNumberOrNull(value, "effectiveMaxWidth")
            "effectiveMaxHeight" ->
                this.effectiveMaxHeight = jsConvertedNumberOrNull(value, "effectiveMaxHeight")
            "effectiveWidth" ->
                this.effectiveWidth = jsConvertedNumberOrNull(value, "effectiveWidth")
            "effectiveHeight" ->
                this.effectiveHeight = jsConvertedNumberOrNull(value, "effectiveHeight")
            "effectiveMarginTop" ->
                this.effectiveMarginTop = jsConvertedNumberOrNull(value, "effectiveMarginTop")
            "effectiveMarginRight" ->
                this.effectiveMarginRight = jsConvertedNumberOrNull(value, "effectiveMarginRight")
            "effectiveMarginBottom" ->
                this.effectiveMarginBottom = jsConvertedNumberOrNull(value, "effectiveMarginBottom")
            "effectiveMarginLeft" ->
                this.effectiveMarginLeft = jsConvertedNumberOrNull(value, "effectiveMarginLeft")
            "effectiveBorderTopWidth" ->
                this.effectiveBorderTopWidth =
                    jsConvertedNumberOrNull(value, "effectiveBorderTopWidth")
            "effectiveBorderRightWidth" ->
                this.effectiveBorderRightWidth =
                    jsConvertedNumberOrNull(value, "effectiveBorderRightWidth")
            "effectiveBorderBottomWidth" ->
                this.effectiveBorderBottomWidth =
                    jsConvertedNumberOrNull(value, "effectiveBorderBottomWidth")
            "effectiveBorderLeftWidth" ->
                this.effectiveBorderLeftWidth =
                    jsConvertedNumberOrNull(value, "effectiveBorderLeftWidth")
            "effectiveRowGap" ->
                this.effectiveRowGap = jsConvertedNumberOrNull(value, "effectiveRowGap")
            "effectiveColumnGap" ->
                this.effectiveColumnGap = jsConvertedNumberOrNull(value, "effectiveColumnGap")
            "_moduleName" -> this._moduleName = jsConvertedStringOrNull(value, "_moduleName")
            "reusable" -> this.reusable = jsConvertedBooleanOrNull(value, "reusable")
            "cssClasses" -> this.cssClasses = jsAs<JSSet<String>?>(jsJavaArgument(value))
            "cssPseudoClasses" ->
                this.cssPseudoClasses = jsAs<JSSet<String>?>(jsJavaArgument(value))
            "pseudoClassAliases" ->
                this.pseudoClassAliases =
                    (if (jsIsNullish(value)) null else Object_highlighted.fromJS(value))
            "bindings" -> this.bindings = jsAs<JSMap<String, Binding>?>(jsJavaArgument(value))
            "shouldAddHandlerToParentBindingContextChanged" ->
                this.shouldAddHandlerToParentBindingContextChanged =
                    jsConvertedBooleanOrNull(value, "shouldAddHandlerToParentBindingContextChanged")
            "bindingContextBoundToParentBindingContextChanged" ->
                this.bindingContextBoundToParentBindingContextChanged =
                    jsConvertedBooleanOrNull(
                        value,
                        "bindingContextBoundToParentBindingContextChanged",
                    )
            "cssType" -> this.cssType = jsConvertedStringOrEmpty(value)
            "parentNode" -> this.parentNode = jsCast(value, ViewBase::class.java)
            "nativeView" -> this.nativeView = value
            "style" -> this.__set_style(value)
            "class" -> this.__class__ = jsConvertedStringOrEmpty(value)
            "effectivePaddingTop" -> this.effectivePaddingTop = jsToNumber(value)
            "effectivePaddingRight" -> this.effectivePaddingRight = jsToNumber(value)
            "effectivePaddingBottom" -> this.effectivePaddingBottom = jsToNumber(value)
            "effectivePaddingLeft" -> this.effectivePaddingLeft = jsToNumber(value)
            else -> super.jsSet(key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "cssType",
            "parentNode",
            "nativeView",
            "typeName",
            "style",
            "android",
            "ios",
            "isLoaded",
            "class",
            "effectivePaddingTop",
            "effectivePaddingRight",
            "effectivePaddingBottom",
            "effectivePaddingLeft",
            "page",
            "visualState",
            "getEffectivePaddingShorthand",
            "getViewById",
            "getViewByDomId",
            "ensureDomNode",
            "set",
            "onLoaded",
            "onUnloaded",
            "_layoutParent",
            "_setDefaultPaddings",
            "_suspendNativeUpdates",
            "_resumeNativeUpdates",
            "_batchUpdate",
            "setFlag",
            "isFlagSet",
            "callFunctionWithSuper",
            "callLoaded",
            "callUnloaded",
            "notifyPseudoClassChanged",
            "addSinglePseudoClass",
            "deleteSinglePseudoClass",
            "addPseudoClass",
            "deletePseudoClass",
            "bindingContextChanged",
            "bind",
            "unbind",
            "performLayout",
            "requestLayout",
            "eachChild",
            "_inheritStyles",
            "_addView",
            "_addViewCore",
            "loadView",
            "_shouldDelayLayout",
            "unloadView",
            "_isChildPresented",
            "_removeView",
            "_removeViewCore",
            "createNativeView",
            "disposeNativeView",
            "initNativeView",
            "resetNativeView",
            "resetNativeViewInternal",
            "_setupAsRootView",
            "_setupUI",
            "setNativeView",
            "destroyNode",
            "_tearDownUI",
            "_childIndexToNativeChildIndex",
            "_addViewToNativeVisualTree",
            "_removeViewFromNativeVisualTree",
            "_addVisualState",
            "_removeVisualState",
            "_goToVisualState",
            "_applyXmlAttribute",
            "setInlineStyle",
            "_parentChanged",
            "onResumeNativeUpdates",
            "_onCssStateChange",
            "_inheritStyleScope",
            "showModal",
            "closeModal",
            "_dialogClosed",
            "_onRootViewReset",
            "recycleNativeView",
            "isCollapsed",
            "_suspendNativeUpdatesCount",
            "_oldLeft",
            "_oldTop",
            "_oldRight",
            "_oldBottom",
            "effectiveMinWidth",
            "effectiveMinHeight",
            "effectiveMaxWidth",
            "effectiveMaxHeight",
            "effectiveWidth",
            "effectiveHeight",
            "effectiveMarginTop",
            "effectiveMarginRight",
            "effectiveMarginBottom",
            "effectiveMarginLeft",
            "effectiveBorderTopWidth",
            "effectiveBorderRightWidth",
            "effectiveBorderBottomWidth",
            "effectiveBorderLeftWidth",
            "effectiveRowGap",
            "effectiveColumnGap",
            "reusable" -> true
            else -> super<Observable>.jsHasMember(key)
        }

    companion object {
        var loadedEvent: String = "loaded"
        var unloadedEvent: String = "unloaded"
        var createdEvent: String = "created"
        var disposeNativeViewEvent: String = "disposeNativeView"
    }
}

@UiThread
object Core_ui_core_view_base_index {
    init {
        jsLexical(
            "bindingContextProperty",
            "hiddenProperty",
            "classNameProperty",
            "idProperty",
            "defaultVisualStateProperty",
        )
    }

    @JvmField val defaultBindingSource: Any? = jsObjectOf()

    /**
     * Gets an ancestor from a given type.
     *
     * @param view - Starting view (child view).
     * @param criterion - The type of ancestor view we are looking for. Could be a string containing
     *   a class name or an actual type. Returns an instance of a view (if found), otherwise
     *   undefined.
     */
    fun getAncestor(view: Any?, criterion: Any?): Any? {
        var matcher: ((ViewBase) -> Boolean)? = null
        if (jsTypeof(criterion) == "string") {
            val normalizedCriterion: String =
                jsLowerCase(
                    ((jsConvertedString(criterion) ?: jsCannotRead("toLowerCase"))
                        ?: jsCannotRead("toLowerCase"))
                )
            matcher = { view: ViewBase? ->
                jsStrictEquals(
                    (view ?: jsCannotRead("typeName")).typeName,
                    criterion,
                ) || (view ?: jsCannotRead("cssType")).cssType == normalizedCriterion
            }
        } else {
            matcher = { view: Any? ->
                jsInstanceOf(jsCastCarried(view, ViewBase::class.java), criterion)
            }
        }
        var parent: ViewBase? = jsCast(jsGet(view, "parent"), ViewBase::class.java)
        while (parent != null) {
            if (
                (matcher ?: jsNotAFunction("matcher"))((parent ?: jsObjectRequired()))
            ) {
                return parent
            }
            parent = (parent ?: jsCannotRead("parent")).parent
        }
        return jsNull
    }

    /**
     * Gets a child view by id.
     *
     * @param view - The parent (container) view of the view to look for.
     * @param id - The id of the view to look for. Returns an instance of a view (if found),
     *   otherwise undefined.
     */
    fun getViewById(view: ViewBase?, id: String?): ViewBase? {
        if (!jsTruthy(view)) {
            return null
        }
        if ((view ?: jsCannotRead("id")).id == id) {
            return view
        }
        var retVal: ViewBase? = null
        val descendantsCallback: (ViewBase?) -> Boolean = fn1@{ child: ViewBase? ->
            if ((child ?: jsCannotRead("id")).id == id) {
                retVal = child
                return@fn1 false
            }
            true
        }
        Core_ui_core_view_base_index.eachDescendant(view, descendantsCallback)
        return retVal
    }

    /**
     * Gets a child view by domId.
     *
     * @param view - The parent (container) view of the view to look for.
     * @param domId - The id of the view to look for. Returns an instance of a view (if found),
     *   otherwise undefined.
     */
    fun getViewByDomId(view: ViewBase?, domId: Double): ViewBase? {
        if (!jsTruthy(view)) {
            return null
        }
        if ((view ?: jsCannotRead("_domId"))._domId == domId) {
            return view
        }
        var retVal: ViewBase? = null
        val descendantsCallback: (ViewBase?) -> Boolean = fn1@{ child: ViewBase? ->
            if ((child ?: jsCannotRead("_domId"))._domId == domId) {
                retVal = child
                return@fn1 false
            }
            true
        }
        Core_ui_core_view_base_index.eachDescendant(view, descendantsCallback)
        return retVal
    }

    /**
     * Gets a child view by selector.
     *
     * @param view - The parent (container) view of the view to look for.
     * @param selector - The selector of the view to look for. Returns an instance of a view (if
     *   found), otherwise undefined.
     */
    fun querySelectorAll(view: ViewBase?, selector: String?): JSArray<ViewBase>? {
        if (!jsTruthy(view)) {
            return JSArray<ViewBase>()
        }
        val retVal: JSArray<ViewBase> = JSArray<ViewBase>()
        if (jsTruthy(jsGet(view, jsToString((selector ?: "undefined"))))) {
            retVal.push((view ?: jsObjectRequired()))
        }
        val descendantsCallback: (ViewBase?) -> Boolean = { child: ViewBase? ->
            if (jsTruthy(jsGet(child, jsToString((selector ?: "undefined"))))) {
                retVal.push((child ?: jsObjectRequired()))
            }
            true
        }
        Core_ui_core_view_base_index.eachDescendant(view, descendantsCallback)
        return retVal
    }

    /**
     * Iterates through all child views (via visual tree) and executes a function.
     *
     * @param view - Starting view (parent container).
     * @param callback - A function to execute on every child. If function returns false it breaks
     *   the iteration.
     */
    fun eachDescendant(view: ViewBase?, callback: (ViewBase) -> Boolean) {
        if (!jsTruthy(callback) || !jsTruthy(view)) {
            return
        }
        var continueIteration: Boolean? = null
        lateinit var localCallback: (ViewBase) -> Boolean
        localCallback = { child: ViewBase? ->
            continueIteration = callback((child ?: jsObjectRequired()))
            if (jsTruthy(continueIteration)) {
                (child ?: jsCannotRead("eachChild")).eachChild(localCallback)
            }
            (continueIteration ?: false)
        }
        (view ?: jsCannotRead("eachChild")).eachChild(localCallback)
    }

    @JvmField val DEFAULT_PSEUDO_CLASS_ALIASES: Object_highlighted =
        Object_highlighted(highlighted = jsArrayOf<String>("active", "pressed"))
    @JvmField var viewIdCounter: Double = 1.0
    @JvmField val DEFAULT_VIEW_PADDINGS: JSMap<String, Any?> = JSMap<String, Any?>()

    private val cssStateChangeDescendantVisitor: (ViewBase) -> Boolean = { child: ViewBase ->
        child._cssState?.onChange()
        child.eachChild(cssStateChangeDescendantVisitor)
        true
    }

    internal fun notifyDescendantsCssStateChange(view: ViewBase) {
        view.eachChild(cssStateChangeDescendantVisitor)
    }
    @get:JvmName("__get_bindingContextProperty")
    @set:JvmName("__set_bindingContextProperty")
    lateinit var bindingContextProperty: InheritedProperty
    @get:JvmName("__get_hiddenProperty")
    @set:JvmName("__set_hiddenProperty")
    lateinit var hiddenProperty: Property
    @get:JvmName("__get_classNameProperty")
    @set:JvmName("__set_classNameProperty")
    lateinit var classNameProperty: Property
    @get:JvmName("__get_idProperty")
    @set:JvmName("__set_idProperty")
    lateinit var idProperty: Property
    @get:JvmName("__get_defaultVisualStateProperty")
    @set:JvmName("__set_defaultVisualStateProperty")
    lateinit var defaultVisualStateProperty: Property

    fun __init() {
        try {
            bindingContextProperty =
                InheritedProperty(jsObjectOf("name" to "bindingContext"))
            Core_ui_core_view_base_index.bindingContextProperty.register(
                ViewBase::class.java
            )
            hiddenProperty =
                Property(
                    jsObjectOf(
                        "name" to "hidden",
                        "defaultValue" to false,
                        "affectsLayout" to false,
                        "valueConverter" to Core_ui_core_view_base_utils::booleanConverter,
                        "valueChanged" to
                            kotlin.run {
                                val __f = { target: ViewBase?, _: Boolean, newValue: Boolean ->
                                    if (jsTruthy(target)) {
                                        (target ?: jsCannotSet("isCollapsed"))
                                            .isCollapsed = newValue
                                    }
                                };
                                { __u0: Any?, __u1: Any?, __u2: Any? ->
                                    __f(
                                        jsCast(__u0, ViewBase::class.java),
                                        jsConvertedBooleanOrFalse(__u1),
                                        jsConvertedBooleanOrFalse(__u2),
                                    )
                                    Unit
                                }
                            },
                    )
                )
            Core_ui_core_view_base_index.hiddenProperty.register(ViewBase::class.java)
            classNameProperty =
                Property(
                    kotlin.run {
                        val __o_1 = JSObject()
                        __o_1["name"] = "className"
                        __o_1["valueChanged"] = kotlin.run {
                            val __f = { view: ViewBase?, _: String?, newValue: String? ->
                                val cssClasses: JSSet<String> =
                                    (view ?: jsCannotRead("cssClasses")).cssClasses ?: jsCannotRead("cssClasses")
                                val rootViewsCssClasses: JSArray<String>? =
                                    org.nativescript.kit.CSSUtils.getSystemCssClasses()
                                val hadClasses = cssClasses.size > 0.0
                                val shouldAddModalRootViewCssClasses: Boolean =
                                    hadClasses && cssClasses.has(
                                        org.nativescript.kit.CSSUtils.MODAL_ROOT_VIEW_CSS_CLASS
                                    )
                                val shouldAddRootViewCssClasses: Boolean =
                                    hadClasses && cssClasses.has(
                                        org.nativescript.kit.CSSUtils.ROOT_VIEW_CSS_CLASS
                                    )
                                var windowScopedCssClasses: ArrayList<String>? = null
                                if (shouldAddModalRootViewCssClasses || shouldAddRootViewCssClasses) {
                                    val wsc = org.nativescript.kit.CSSUtils.WINDOW_SCOPED_CSS_CLASSES.storage
                                    var wi = 0
                                    val wn = wsc.size
                                    while (wi < wn) {
                                        val c = jsConvertedStringOrEmpty(wsc[wi])
                                        if (cssClasses.has(c)) {
                                            if (windowScopedCssClasses == null) windowScopedCssClasses = ArrayList(2)
                                            windowScopedCssClasses.add(c)
                                        }
                                        wi++
                                    }
                                }
                                if (hadClasses) cssClasses.clear()
                                if (shouldAddModalRootViewCssClasses) {
                                    cssClasses.add(
                                        org.nativescript.kit.CSSUtils.MODAL_ROOT_VIEW_CSS_CLASS
                                    )
                                } else if (shouldAddRootViewCssClasses) {
                                    cssClasses.add(
                                        org.nativescript.kit.CSSUtils.ROOT_VIEW_CSS_CLASS
                                    )
                                }
                                if (rootViewsCssClasses != null) {
                                    val rList = rootViewsCssClasses.storage
                                    var ri = 0
                                    val rn = rList.size
                                    while (ri < rn) {
                                        cssClasses.add(rList[ri])
                                        ri++
                                    }
                                }
                                if (windowScopedCssClasses != null) {
                                    var wi = 0
                                    val wn = windowScopedCssClasses.size
                                    while (wi < wn) {
                                        cssClasses.add(windowScopedCssClasses[wi])
                                        wi++
                                    }
                                }
                                if (!newValue.isNullOrEmpty()) {
                                    val len = newValue.length
                                    var pos = 0
                                    while (pos < len) {
                                        while (pos < len && newValue[pos].isWhitespace()) pos++
                                        if (pos >= len) break
                                        val start = pos
                                        while (pos < len && !newValue[pos].isWhitespace()) pos++
                                        cssClasses.add(
                                            if (start == 0 && pos == len) newValue
                                            else newValue.substring(start, pos)
                                        )
                                    }
                                }
                                (view ?: jsCannotRead("_onCssStateChange"))
                                    ._onCssStateChange()
                            };
                            { __u0: Any?, __u1: Any?, __u2: Any? ->
                                __f(
                                    jsCast(__u0, ViewBase::class.java),
                                    jsConvertedStringOrNull(__u1),
                                    jsConvertedStringOrNull(__u2),
                                )
                                Unit
                            }
                        }
                        __o_1
                    }
                )
            Core_ui_core_view_base_index.classNameProperty.register(
                ViewBase::class.java
            )
            idProperty =
                Property(
                    jsObjectOf(
                        "name" to "id",
                        "valueChanged" to
                            { view: ViewBase?, _: String?, _: String? ->
                                (view ?: jsCannotRead("_onCssStateChange"))
                                    ._onCssStateChange()
                            },
                    )
                )
            Core_ui_core_view_base_index.idProperty.register(ViewBase::class.java)
            defaultVisualStateProperty =
                Property(
                    kotlin.run {
                        val __o_2 = JSObject()
                        __o_2["name"] = "defaultVisualState"
                        __o_2["defaultValue"] = "normal"
                        __o_2["valueChanged"] =
                            { target: ViewBase?, oldValue: String?, newValue: String? ->
                                val value: String =
                                    jsConvertedStringOrEmpty(
                                        kotlin.run {
                                            val __v_2 = newValue
                                            if (jsTruthy(__v_2)) __v_2 else "normal"
                                        }
                                    )
                                if (
                                    (jsTruthy(
                                        (target ?: jsCannotRead("cssPseudoClasses"))
                                            .cssPseudoClasses
                                    ) &&
                                        ((target ?: jsCannotRead("cssPseudoClasses"))
                                                .cssPseudoClasses ?: jsCannotRead("has"))
                                            .has(((oldValue ?: "undefined") ?: "undefined")))
                                ) {
                                    (target ?: jsCannotRead("deletePseudoClass"))
                                        .deletePseudoClass(oldValue)
                                    (target ?: jsCannotRead("addPseudoClass"))
                                        .addPseudoClass(newValue)
                                }
                            }
                        __o_2
                    }
                )
            Core_ui_core_view_base_index.defaultVisualStateProperty.register(
                ViewBase::class.java
            )
        } catch (__e: Throwable) {
            jsReportThrown(__e)
        }
    }
}
