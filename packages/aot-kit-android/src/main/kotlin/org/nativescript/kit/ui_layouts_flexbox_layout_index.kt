// Generated from @nativescript/core by tools/kit: edit core, not this file.
package org.nativescript.kit

import android.content.Context
import android.view.View as android_view_View
import android.view.ViewGroup
import androidx.annotation.UiThread
import org.nativescript.widgets.FlexboxLayout as org_nativescript_widgets_FlexboxLayout

@UiThread
open class FlexboxLayout : FlexboxLayoutBase {
    constructor() : super() {
        Core_ui_layouts_flexbox_layout_index.ensureNativeTypes()
    }

    override fun createNativeView(): Any? {
        return org_nativescript_widgets_FlexboxLayout((this._context as Context?))
    }

    override fun resetNativeView() {
        super.resetNativeView()
        jsCallMethod(
            ((jsCast(this.nativeViewProtected, org_nativescript_widgets_FlexboxLayout::class.java)
                ?: jsObjectRequired())),
            "invalidateOrdersCache",
        )
    }

    private fun __symbol_flexDirectionProperty_getDefault__own(): String {
        return (jsConvertedStringOrNull(
            Core_ui_layouts_flexbox_layout_flexbox_layout_common.flexDirectionProperty.defaultValue
        ) ?: "undefined")
    }

    open fun __symbol_flexDirectionProperty_getDefault(): String =
        __symbol_flexDirectionProperty_getDefault__own()

    private fun __symbol_flexDirectionProperty_setNative__own(flexDirection: String?) {
        (jsCast(
                this.nativeViewProtected,
                org_nativescript_widgets_FlexboxLayout::class.java,
            ) ?: jsCannotRead("setFlexDirection"))
            .setFlexDirection(
                jsConvertedNumber(
                        jsGet(
                            Core_ui_layouts_flexbox_layout_index.flexDirectionMap,
                            jsToString((flexDirection ?: "undefined")),
                        )
                    )
                    .toLong()
                    .toInt()
            )
    }

    open fun __symbol_flexDirectionProperty_setNative(flexDirection: String?) =
        __symbol_flexDirectionProperty_setNative__own(flexDirection)

    private fun __symbol_flexWrapProperty_getDefault__own(): String {
        return (jsConvertedStringOrNull(
            Core_ui_layouts_flexbox_layout_flexbox_layout_common.flexWrapProperty.defaultValue
        ) ?: "undefined")
    }

    open fun __symbol_flexWrapProperty_getDefault(): String =
        __symbol_flexWrapProperty_getDefault__own()

    private fun __symbol_flexWrapProperty_setNative__own(flexWrap: String?) {
        (jsCast(
                this.nativeViewProtected,
                org_nativescript_widgets_FlexboxLayout::class.java,
            ) ?: jsCannotRead("setFlexWrap"))
            .setFlexWrap(
                jsConvertedNumber(
                        jsGet(
                            Core_ui_layouts_flexbox_layout_index.flexWrapMap,
                            jsToString((flexWrap ?: "undefined")),
                        )
                    )
                    .toLong()
                    .toInt()
            )
    }

    open fun __symbol_flexWrapProperty_setNative(flexWrap: String?) =
        __symbol_flexWrapProperty_setNative__own(flexWrap)

    private fun __symbol_justifyContentProperty_getDefault__own(): String {
        return (jsConvertedStringOrNull(
            Core_ui_layouts_flexbox_layout_flexbox_layout_common.justifyContentProperty.defaultValue
        ) ?: "undefined")
    }

    open fun __symbol_justifyContentProperty_getDefault(): String =
        __symbol_justifyContentProperty_getDefault__own()

    private fun __symbol_justifyContentProperty_setNative__own(justifyContent: String?) {
        (jsCast(
                this.nativeViewProtected,
                org_nativescript_widgets_FlexboxLayout::class.java,
            ) ?: jsCannotRead("setJustifyContent"))
            .setJustifyContent(
                jsConvertedNumber(
                        jsGet(
                            Core_ui_layouts_flexbox_layout_index.justifyContentMap,
                            jsToString((justifyContent ?: "undefined")),
                        )
                    )
                    .toLong()
                    .toInt()
            )
    }

    open fun __symbol_justifyContentProperty_setNative(justifyContent: String?) =
        __symbol_justifyContentProperty_setNative__own(justifyContent)

    private fun __symbol_alignItemsProperty_getDefault__own(): String {
        return (jsConvertedStringOrNull(
            Core_ui_layouts_flexbox_layout_flexbox_layout_common.alignItemsProperty.defaultValue
        ) ?: "undefined")
    }

    open fun __symbol_alignItemsProperty_getDefault(): String =
        __symbol_alignItemsProperty_getDefault__own()

    private fun __symbol_alignItemsProperty_setNative__own(alignItems: String?) {
        (jsCast(
                this.nativeViewProtected,
                org_nativescript_widgets_FlexboxLayout::class.java,
            ) ?: jsCannotRead("setAlignItems"))
            .setAlignItems(
                jsConvertedNumber(
                        jsGet(
                            Core_ui_layouts_flexbox_layout_index.alignItemsMap,
                            jsToString((alignItems ?: "undefined")),
                        )
                    )
                    .toLong()
                    .toInt()
            )
    }

    open fun __symbol_alignItemsProperty_setNative(alignItems: String?) =
        __symbol_alignItemsProperty_setNative__own(alignItems)

    private fun __symbol_alignContentProperty_getDefault__own(): String {
        return (jsConvertedStringOrNull(
            Core_ui_layouts_flexbox_layout_flexbox_layout_common.alignContentProperty.defaultValue
        ) ?: "undefined")
    }

    open fun __symbol_alignContentProperty_getDefault(): String =
        __symbol_alignContentProperty_getDefault__own()

    private fun __symbol_alignContentProperty_setNative__own(alignContent: String?) {
        (jsCast(
                this.nativeViewProtected,
                org_nativescript_widgets_FlexboxLayout::class.java,
            ) ?: jsCannotRead("setAlignContent"))
            .setAlignContent(
                jsConvertedNumber(
                        jsGet(
                            Core_ui_layouts_flexbox_layout_index.alignContentMap,
                            jsToString((alignContent ?: "undefined")),
                        )
                    )
                    .toLong()
                    .toInt()
            )
    }

    open fun __symbol_alignContentProperty_setNative(alignContent: String?) =
        __symbol_alignContentProperty_setNative__own(alignContent)

    private fun __symbol_rowGapProperty_getDefault__own(): Any? {
        return Core_ui_styling_style_properties.rowGapProperty.defaultValue
    }

    open fun __symbol_rowGapProperty_getDefault(): Any? = __symbol_rowGapProperty_getDefault__own()

    private fun __symbol_rowGapProperty_setNative__own(value: Any?) {
        val gap: Double =
            (if (jsTruthy(value)) org.nativescript.kit.Length.toDevicePixels(value, 0.0) else 0.0)
        (jsCast(
                this.nativeViewProtected,
                org_nativescript_widgets_FlexboxLayout::class.java,
            ) ?: jsCannotRead("setRowGap"))
            .setRowGap(jsMathMax(gap, 0.0).toLong().toInt())
    }

    open fun __symbol_rowGapProperty_setNative(value: Any?) =
        __symbol_rowGapProperty_setNative__own(value)

    private fun __symbol_columnGapProperty_getDefault__own(): Any? {
        return Core_ui_styling_style_properties.columnGapProperty.defaultValue
    }

    open fun __symbol_columnGapProperty_getDefault(): Any? =
        __symbol_columnGapProperty_getDefault__own()

    private fun __symbol_columnGapProperty_setNative__own(value: Any?) {
        val gap: Double =
            (if (jsTruthy(value)) org.nativescript.kit.Length.toDevicePixels(value, 0.0) else 0.0)
        (jsCast(
                this.nativeViewProtected,
                org_nativescript_widgets_FlexboxLayout::class.java,
            ) ?: jsCannotRead("setColumnGap"))
            .setColumnGap(jsMathMax(gap, 0.0).toLong().toInt())
    }

    open fun __symbol_columnGapProperty_setNative(value: Any?) =
        __symbol_columnGapProperty_setNative__own(value)

    override fun _updateNativeLayoutParams(child: View?) {
        super._updateNativeLayoutParams(child)
        this._setChildMinWidthNative(
            child,
            (child ?: jsCannotRead("minWidth")).minWidth,
        )
        this._setChildMinHeightNative(
            child,
            (child ?: jsCannotRead("minHeight")).minHeight,
        )
        val lp: org_nativescript_widgets_FlexboxLayout.LayoutParams? =
            ((jsCast(
                    (child ?: jsCannotRead("nativeViewProtected")).nativeViewProtected,
                    android_view_View::class.java,
                ) ?: jsCannotRead("getLayoutParams"))
                .getLayoutParams() as? org_nativescript_widgets_FlexboxLayout.LayoutParams)
        val style: Style? = (child ?: jsCannotRead("style")).style
        (lp ?: jsCannotSet("order")).order =
            (style ?: jsCannotRead("order")).order.toLong().toInt()
        (lp ?: jsCannotSet("flexGrow")).flexGrow =
            (style ?: jsCannotRead("flexGrow")).flexGrow.toFloat()
        (lp ?: jsCannotSet("flexShrink")).flexShrink =
            (style ?: jsCannotRead("flexShrink")).flexShrink.toFloat()
        (lp ?: jsCannotSet("wrapBefore")).wrapBefore =
            (style ?: jsCannotRead("flexWrapBefore")).flexWrapBefore
        (lp ?: jsCannotSet("alignSelf")).alignSelf =
            jsConvertedNumber(
                    jsGet(
                        Core_ui_layouts_flexbox_layout_index.alignSelfMap,
                        (style ?: jsCannotRead("alignSelf")).alignSelf,
                    )
                )
                .toLong()
                .toInt()
        (jsCast(
                (child ?: jsCannotRead("nativeViewProtected")).nativeViewProtected,
                android_view_View::class.java,
            ) ?: jsCannotRead("setLayoutParams"))
            .setLayoutParams(lp)
    }

    override fun _setChildMinWidthNative(child: View?, value: Any?) {
        if (
            !jsTruthy(
                (child ?: jsCannotRead("_ignoreFlexMinWidthHeightReset"))
                    ._ignoreFlexMinWidthHeightReset
            )
        ) {
            ((child ?: jsCannotRead("_setMinWidthNative"))._setMinWidthNative
                ?: jsNotAFunction("child._setMinWidthNative"))(0.0)
        }
        val nativeView: android_view_View? =
            jsCast(
                (child ?: jsCannotRead("nativeViewProtected")).nativeViewProtected,
                android_view_View::class.java,
            )
        val lp: ViewGroup.LayoutParams? =
            (nativeView ?: jsCannotRead("getLayoutParams")).getLayoutParams()
        if (
            jsInstanceOf(lp, org_nativescript_widgets_FlexboxLayout.LayoutParams::class.java)
        ) {
            (lp as org_nativescript_widgets_FlexboxLayout.LayoutParams).minWidth =
                org.nativescript.kit.Length.toDevicePixels(value, 0.0).toLong().toInt()
            (nativeView ?: jsCannotRead("setLayoutParams")).setLayoutParams(
                (lp as org_nativescript_widgets_FlexboxLayout.LayoutParams)
            )
        }
    }

    override fun _setChildMinHeightNative(child: View?, value: Any?) {
        if (
            !jsTruthy(
                (child ?: jsCannotRead("_ignoreFlexMinWidthHeightReset"))
                    ._ignoreFlexMinWidthHeightReset
            )
        ) {
            ((child ?: jsCannotRead("_setMinHeightNative"))._setMinHeightNative
                ?: jsNotAFunction("child._setMinHeightNative"))(0.0)
        }
        val nativeView: android_view_View? =
            jsCast(
                (child ?: jsCannotRead("nativeViewProtected")).nativeViewProtected,
                android_view_View::class.java,
            )
        val lp: ViewGroup.LayoutParams? =
            (nativeView ?: jsCannotRead("getLayoutParams")).getLayoutParams()
        if (
            jsInstanceOf(lp, org_nativescript_widgets_FlexboxLayout.LayoutParams::class.java)
        ) {
            (lp as org_nativescript_widgets_FlexboxLayout.LayoutParams).minHeight =
                org.nativescript.kit.Length.toDevicePixels(value, 0.0).toLong().toInt()
            (nativeView ?: jsCannotRead("setLayoutParams")).setLayoutParams(
                (lp as org_nativescript_widgets_FlexboxLayout.LayoutParams)
            )
        }
    }

    override val jsClassName: String?
        get() = "FlexboxLayout"

    private object JSSymbolKeys {
        val index =
            JSKeyIndex(14) {
                when (it) {
                    0 ->
                        (Core_ui_layouts_flexbox_layout_flexbox_layout_common.flexDirectionProperty
                            .getDefault
                            ?.key ?: "undefined")
                    1 ->
                        (Core_ui_layouts_flexbox_layout_flexbox_layout_common.flexDirectionProperty
                            .setNative
                            ?.key ?: "undefined")
                    2 ->
                        (Core_ui_layouts_flexbox_layout_flexbox_layout_common.flexWrapProperty
                            .getDefault
                            ?.key ?: "undefined")
                    3 ->
                        (Core_ui_layouts_flexbox_layout_flexbox_layout_common.flexWrapProperty
                            .setNative
                            ?.key ?: "undefined")
                    4 ->
                        (Core_ui_layouts_flexbox_layout_flexbox_layout_common.justifyContentProperty
                            .getDefault
                            ?.key ?: "undefined")
                    5 ->
                        (Core_ui_layouts_flexbox_layout_flexbox_layout_common.justifyContentProperty
                            .setNative
                            ?.key ?: "undefined")
                    6 ->
                        (Core_ui_layouts_flexbox_layout_flexbox_layout_common.alignItemsProperty
                            .getDefault
                            ?.key ?: "undefined")
                    7 ->
                        (Core_ui_layouts_flexbox_layout_flexbox_layout_common.alignItemsProperty
                            .setNative
                            ?.key ?: "undefined")
                    8 ->
                        (Core_ui_layouts_flexbox_layout_flexbox_layout_common.alignContentProperty
                            .getDefault
                            ?.key ?: "undefined")
                    9 ->
                        (Core_ui_layouts_flexbox_layout_flexbox_layout_common.alignContentProperty
                            .setNative
                            ?.key ?: "undefined")
                    10 ->
                        (Core_ui_styling_style_properties.rowGapProperty.getDefault?.key
                            ?: "undefined")
                    11 ->
                        (Core_ui_styling_style_properties.rowGapProperty.setNative?.key
                            ?: "undefined")
                    12 ->
                        (Core_ui_styling_style_properties.columnGapProperty.getDefault?.key
                            ?: "undefined")
                    13 ->
                        (Core_ui_styling_style_properties.columnGapProperty.setNative?.key
                            ?: "undefined")
                    else -> ""
                }
            }
    }

    override fun jsGet(key: String): Any? =
        when (key) {
            "resetNativeView" ->
                jsFunction {
                    this.resetNativeView()
                    null
                }
            "_updateNativeLayoutParams" ->
                jsFunction { __a ->
                    this._updateNativeLayoutParams(jsCast(__a.getOrNull(0), View::class.java))
                    null
                }
            "_setChildMinWidthNative" ->
                jsFunction { __a ->
                    this._setChildMinWidthNative(
                        jsCast(__a.getOrNull(0), View::class.java),
                        __a.getOrNull(1),
                    )
                    null
                }
            "_setChildMinHeightNative" ->
                jsFunction { __a ->
                    this._setChildMinHeightNative(
                        jsCast(__a.getOrNull(0), View::class.java),
                        __a.getOrNull(1),
                    )
                    null
                }
            "createNativeView" -> jsFunction { this.createNativeView() }
            else ->
                if (!jsIsSymbolKey(key) && key != "undefined") super.jsGet(key)
                else
                    when (JSSymbolKeys.index.of(key)) {
                        0 -> jsFunction { this.__symbol_flexDirectionProperty_getDefault__own() }
                        1 ->
                            jsFunction { __a ->
                                this.__symbol_flexDirectionProperty_setNative__own(
                                    jsConvertedStringOrNull(__a.getOrNull(0))
                                )
                                null
                            }
                        2 -> jsFunction { this.__symbol_flexWrapProperty_getDefault__own() }
                        3 ->
                            jsFunction { __a ->
                                this.__symbol_flexWrapProperty_setNative__own(
                                    jsConvertedStringOrNull(__a.getOrNull(0))
                                )
                                null
                            }
                        4 -> jsFunction { this.__symbol_justifyContentProperty_getDefault__own() }
                        5 ->
                            jsFunction { __a ->
                                this.__symbol_justifyContentProperty_setNative__own(
                                    jsConvertedStringOrNull(__a.getOrNull(0))
                                )
                                null
                            }
                        6 -> jsFunction { this.__symbol_alignItemsProperty_getDefault__own() }
                        7 ->
                            jsFunction { __a ->
                                this.__symbol_alignItemsProperty_setNative__own(
                                    jsConvertedStringOrNull(__a.getOrNull(0))
                                )
                                null
                            }
                        8 -> jsFunction { this.__symbol_alignContentProperty_getDefault__own() }
                        9 ->
                            jsFunction { __a ->
                                this.__symbol_alignContentProperty_setNative__own(
                                    jsConvertedStringOrNull(__a.getOrNull(0))
                                )
                                null
                            }
                        10 -> jsFunction { this.__symbol_rowGapProperty_getDefault__own() }
                        11 ->
                            jsFunction { __a ->
                                this.__symbol_rowGapProperty_setNative__own(__a.getOrNull(0))
                                null
                            }
                        12 -> jsFunction { this.__symbol_columnGapProperty_getDefault__own() }
                        13 ->
                            jsFunction { __a ->
                                this.__symbol_columnGapProperty_setNative__own(__a.getOrNull(0))
                                null
                            }
                        else -> super.jsGet(key)
                    }
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            else -> super.jsSet(key, value)
        }
    }

    override fun jsHasDeclaredSymbol(key: String): Boolean =
        JSSymbolKeys.index.of(key) >= 0 || super<FlexboxLayoutBase>.jsHasDeclaredSymbol(key)

    override fun jsInvokeSymbol0(key: String, notFound: Any?): Any? =
        when (JSSymbolKeys.index.of(key)) {
            0 -> this.__symbol_flexDirectionProperty_getDefault__own()
            2 -> this.__symbol_flexWrapProperty_getDefault__own()
            4 -> this.__symbol_justifyContentProperty_getDefault__own()
            6 -> this.__symbol_alignItemsProperty_getDefault__own()
            8 -> this.__symbol_alignContentProperty_getDefault__own()
            10 -> this.__symbol_rowGapProperty_getDefault__own()
            12 -> this.__symbol_columnGapProperty_getDefault__own()
            else -> super.jsInvokeSymbol0(key, notFound)
        }

    override fun jsInvokeSymbol1(key: String, value: Any?): Boolean =
        when (JSSymbolKeys.index.of(key)) {
            1 -> { this.__symbol_flexDirectionProperty_setNative__own(jsConvertedStringOrNull(value)); true }
            3 -> { this.__symbol_flexWrapProperty_setNative__own(jsConvertedStringOrNull(value)); true }
            5 -> { this.__symbol_justifyContentProperty_setNative__own(jsConvertedStringOrNull(value)); true }
            7 -> { this.__symbol_alignItemsProperty_setNative__own(jsConvertedStringOrNull(value)); true }
            9 -> { this.__symbol_alignContentProperty_setNative__own(jsConvertedStringOrNull(value)); true }
            11 -> { this.__symbol_rowGapProperty_setNative__own(value); true }
            13 -> { this.__symbol_columnGapProperty_setNative__own(value); true }
            else -> super.jsInvokeSymbol1(key, value)
        }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "resetNativeView",
            "_updateNativeLayoutParams",
            "_setChildMinWidthNative",
            "_setChildMinHeightNative",
            "createNativeView" -> true
            else -> super<FlexboxLayoutBase>.jsHasMember(key)
        }
}

@UiThread
object Core_ui_layouts_flexbox_layout_index {
    fun ensureNativeTypes() {
        if (!jsTruthy(org_nativescript_widgets_FlexboxLayout::class.java)) {
        }
    }

    fun makeNativeSetter(
        setter: (org_nativescript_widgets_FlexboxLayout.LayoutParams, Any?) -> Unit
    ): Any? {
        return JSMethod.unary { __self, __a0 ->
            val __this: View? = (__self as? View)
            val value: Any? = __a0
            (fun() {
                Core_ui_layouts_flexbox_layout_index.ensureNativeTypes()
                val nativeView: android_view_View? =
                    jsCast(jsGet(__this, "nativeViewProtected"), android_view_View::class.java)
                val lp: ViewGroup.LayoutParams? = kotlin.run {
                    val __v_1 = (nativeView ?: jsCannotRead("getLayoutParams")).getLayoutParams()
                    if (jsTruthy(__v_1)) __v_1
                    else
                        (org_nativescript_widgets_FlexboxLayout.LayoutParams()
                            as ViewGroup.LayoutParams)
                }
                if (
                    jsInstanceOf(
                        lp,
                        org_nativescript_widgets_FlexboxLayout.LayoutParams::class.java,
                    )
                ) {
                    setter(
                        (lp as org_nativescript_widgets_FlexboxLayout.LayoutParams),
                        value,
                    )
                    (nativeView ?: jsCannotRead("setLayoutParams")).setLayoutParams(
                        (lp as org_nativescript_widgets_FlexboxLayout.LayoutParams)
                    )
                }
            })()
        }
    }

    @JvmField var flexDirectionMap: Any? = null
    @JvmField var flexWrapMap: Any? = null
    @JvmField var justifyContentMap: Any? = null
    @JvmField var alignItemsMap: Any? = null
    @JvmField var alignContentMap: Any? = null
    @JvmField var alignSelfMap: Any? = null

    fun __init() {
        try {
            jsSet(
                JSPrototypes.of(View::class.java),
                (Core_ui_layouts_flexbox_layout_flexbox_layout_common.orderProperty.setNative?.key
                    ?: "undefined"),
                Core_ui_layouts_flexbox_layout_index.makeNativeSetter(
                    run<(org_nativescript_widgets_FlexboxLayout.LayoutParams, Any?) -> Unit> {
                        val __f =
                            {
                                lp: org_nativescript_widgets_FlexboxLayout.LayoutParams?,
                                value: Double ->
                                kotlin.run {
                                    (lp ?: jsCannotSet("order")).order = value.toLong().toInt()
                                    (lp ?: jsCannotSet("order")).order
                                }
                            };
                        { __a0: org_nativescript_widgets_FlexboxLayout.LayoutParams, __a1: Any? ->
                            __f(__a0, jsConvertedNumber(__a1))
                        }
                    }
                ),
            )
            jsSet(
                JSPrototypes.of(View::class.java),
                (Core_ui_layouts_flexbox_layout_flexbox_layout_common.flexGrowProperty.setNative
                    ?.key ?: "undefined"),
                Core_ui_layouts_flexbox_layout_index.makeNativeSetter(
                    run<(org_nativescript_widgets_FlexboxLayout.LayoutParams, Any?) -> Unit> {
                        val __f =
                            {
                                lp: org_nativescript_widgets_FlexboxLayout.LayoutParams?,
                                value: Double ->
                                kotlin.run {
                                    (lp ?: jsCannotSet("flexGrow")).flexGrow = value.toFloat()
                                    (lp ?: jsCannotSet("flexGrow")).flexGrow
                                }
                            };
                        { __a0: org_nativescript_widgets_FlexboxLayout.LayoutParams, __a1: Any? ->
                            __f(__a0, jsConvertedNumber(__a1))
                        }
                    }
                ),
            )
            jsSet(
                JSPrototypes.of(View::class.java),
                (Core_ui_layouts_flexbox_layout_flexbox_layout_common.flexShrinkProperty.setNative
                    ?.key ?: "undefined"),
                Core_ui_layouts_flexbox_layout_index.makeNativeSetter(
                    run<(org_nativescript_widgets_FlexboxLayout.LayoutParams, Any?) -> Unit> {
                        val __f =
                            {
                                lp: org_nativescript_widgets_FlexboxLayout.LayoutParams?,
                                value: Double ->
                                kotlin.run {
                                    (lp ?: jsCannotSet("flexShrink")).flexShrink = value.toFloat()
                                    (lp ?: jsCannotSet("flexShrink")).flexShrink
                                }
                            };
                        { __a0: org_nativescript_widgets_FlexboxLayout.LayoutParams, __a1: Any? ->
                            __f(__a0, jsConvertedNumber(__a1))
                        }
                    }
                ),
            )
            jsSet(
                JSPrototypes.of(View::class.java),
                (Core_ui_layouts_flexbox_layout_flexbox_layout_common.flexWrapBeforeProperty
                    .setNative
                    ?.key ?: "undefined"),
                Core_ui_layouts_flexbox_layout_index.makeNativeSetter(
                    run<(org_nativescript_widgets_FlexboxLayout.LayoutParams, Any?) -> Unit> {
                        val __f =
                            {
                                lp: org_nativescript_widgets_FlexboxLayout.LayoutParams?,
                                value: Boolean ->
                                kotlin.run {
                                    (lp ?: jsCannotSet("wrapBefore")).wrapBefore = value
                                    (lp ?: jsCannotSet("wrapBefore")).wrapBefore
                                }
                            };
                        { __a0: org_nativescript_widgets_FlexboxLayout.LayoutParams, __a1: Any? ->
                            __f(__a0, jsConvertedBoolean(__a1))
                        }
                    }
                ),
            )
            jsSet(
                JSPrototypes.of(View::class.java),
                (Core_ui_layouts_flexbox_layout_flexbox_layout_common.alignSelfProperty.setNative
                    ?.key ?: "undefined"),
                Core_ui_layouts_flexbox_layout_index.makeNativeSetter(
                    run<(org_nativescript_widgets_FlexboxLayout.LayoutParams, Any?) -> Unit> {
                        val __f =
                            {
                                lp: org_nativescript_widgets_FlexboxLayout.LayoutParams?,
                                value: String? ->
                                kotlin.run {
                                    (lp ?: jsCannotSet("alignSelf")).alignSelf =
                                        jsConvertedNumber(
                                                jsGet(
                                                    Core_ui_layouts_flexbox_layout_index
                                                        .alignSelfMap,
                                                    jsToString((value ?: "undefined")),
                                                )
                                            )
                                            .toLong()
                                            .toInt()
                                    (lp ?: jsCannotSet("alignSelf")).alignSelf
                                }
                            };
                        { __a0: org_nativescript_widgets_FlexboxLayout.LayoutParams, __a1: Any? ->
                            __f(__a0, jsConvertedString(__a1))
                        }
                    }
                ),
            )
            flexDirectionMap = kotlin.run {
                val __o_1 = JSObject()
                __o_1[org.nativescript.kit.FlexDirection.ROW] = 0.0
                __o_1[org.nativescript.kit.FlexDirection.ROW_REVERSE] = 1.0
                __o_1[org.nativescript.kit.FlexDirection.COLUMN] = 2.0
                __o_1[org.nativescript.kit.FlexDirection.COLUMN_REVERSE] = 3.0
                __o_1
            }
            flexWrapMap = kotlin.run {
                val __o_2 = JSObject()
                __o_2[org.nativescript.kit.FlexWrap.NOWRAP] = 0.0
                __o_2[org.nativescript.kit.FlexWrap.WRAP] = 1.0
                __o_2[org.nativescript.kit.FlexWrap.WRAP_REVERSE] = 2.0
                __o_2
            }
            justifyContentMap = kotlin.run {
                val __o_3 = JSObject()
                __o_3[org.nativescript.kit.JustifyContent.FLEX_START] = 0.0
                __o_3[org.nativescript.kit.JustifyContent.FLEX_END] = 1.0
                __o_3[org.nativescript.kit.JustifyContent.CENTER] = 2.0
                __o_3[org.nativescript.kit.JustifyContent.SPACE_BETWEEN] = 3.0
                __o_3[org.nativescript.kit.JustifyContent.SPACE_AROUND] = 4.0
                __o_3
            }
            alignItemsMap = kotlin.run {
                val __o_4 = JSObject()
                __o_4[org.nativescript.kit.AlignItems.FLEX_START] = 0.0
                __o_4[org.nativescript.kit.AlignItems.FLEX_END] = 1.0
                __o_4[org.nativescript.kit.AlignItems.CENTER] = 2.0
                __o_4[org.nativescript.kit.AlignItems.BASELINE] = 3.0
                __o_4[org.nativescript.kit.AlignItems.STRETCH] = 4.0
                __o_4
            }
            alignContentMap = kotlin.run {
                val __o_5 = JSObject()
                __o_5[org.nativescript.kit.AlignContent.FLEX_START] = 0.0
                __o_5[org.nativescript.kit.AlignContent.FLEX_END] = 1.0
                __o_5[org.nativescript.kit.AlignContent.CENTER] = 2.0
                __o_5[org.nativescript.kit.AlignContent.SPACE_BETWEEN] = 3.0
                __o_5[org.nativescript.kit.AlignContent.SPACE_AROUND] = 4.0
                __o_5[org.nativescript.kit.AlignContent.STRETCH] = 5.0
                __o_5
            }
            alignSelfMap = kotlin.run {
                val __o_6 = JSObject()
                __o_6[org.nativescript.kit.AlignSelf.AUTO] = -1.0
                __o_6[org.nativescript.kit.AlignSelf.FLEX_START] = 0.0
                __o_6[org.nativescript.kit.AlignSelf.FLEX_END] = 1.0
                __o_6[org.nativescript.kit.AlignSelf.CENTER] = 2.0
                __o_6[org.nativescript.kit.AlignSelf.BASELINE] = 3.0
                __o_6[org.nativescript.kit.AlignSelf.STRETCH] = 4.0
                __o_6
            }
        } catch (__e: Throwable) {
            jsReportThrown(__e)
        }
    }
}
