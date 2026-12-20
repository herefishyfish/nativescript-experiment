// Generated from @nativescript/core by tools/kit: edit core, not this file.
package org.nativescript.kit

import androidx.annotation.UiThread
import org.nativescript.widgets.LayoutBase as org_nativescript_widgets_LayoutBase

@UiThread
open class LayoutBase : LayoutBaseCommon {
    constructor() : super()

    private fun __symbol_clipToBoundsProperty_getDefault__own(): Boolean {
        return true
    }

    open fun __symbol_clipToBoundsProperty_getDefault(): Boolean =
        __symbol_clipToBoundsProperty_getDefault__own()

    private fun __symbol_clipToBoundsProperty_setNative__own(value: Boolean) {
        jsError(
            "clipToBounds with value false is not supported on Android. You can use this.android.getParent().setClipChildren(false) as an alternative"
        )
    }

    open fun __symbol_clipToBoundsProperty_setNative(value: Boolean) =
        __symbol_clipToBoundsProperty_setNative__own(value)

    private fun __symbol_isPassThroughParentEnabledProperty_setNative__own(value: Boolean) {
        (jsCast(
                this.nativeViewProtected,
                org_nativescript_widgets_LayoutBase::class.java,
            ) ?: jsCannotRead("setPassThroughParent"))
            .setPassThroughParent(value)
    }

    open fun __symbol_isPassThroughParentEnabledProperty_setNative(value: Boolean) =
        __symbol_isPassThroughParentEnabledProperty_setNative__own(value)

    private fun __symbol_paddingInternalProperty_setNative__own(_value: String?) {
        val left: Double =
            this.effectivePaddingLeft +
                org.nativescript.kit.Length.toDevicePixels(
                    (this.style ?: jsCannotRead("borderLeftWidth")).borderLeftWidth,
                    0.0,
                )
        val top: Double =
            this.effectivePaddingTop +
                org.nativescript.kit.Length.toDevicePixels(
                    (this.style ?: jsCannotRead("borderTopWidth")).borderTopWidth,
                    0.0,
                )
        val right: Double =
            this.effectivePaddingRight +
                org.nativescript.kit.Length.toDevicePixels(
                    (this.style ?: jsCannotRead("borderRightWidth")).borderRightWidth,
                    0.0,
                )
        val bottom: Double =
            this.effectivePaddingBottom +
                org.nativescript.kit.Length.toDevicePixels(
                    (this.style ?: jsCannotRead("borderBottomWidth")).borderBottomWidth,
                    0.0,
                )
        (jsCast(
                this.nativeViewProtected,
                org_nativescript_widgets_LayoutBase::class.java,
            ) ?: jsCannotRead("setPadding"))
            .setPadding(
                left.toLong().toInt(),
                top.toLong().toInt(),
                right.toLong().toInt(),
                bottom.toLong().toInt(),
            )
    }

    open fun __symbol_paddingInternalProperty_setNative(_value: String?) =
        __symbol_paddingInternalProperty_setNative__own(_value)

    override val jsClassName: String?
        get() = "LayoutBase"

    private object JSSymbolKeys {
        val index =
            JSKeyIndex(4) {
                when (it) {
                    0 ->
                        (Core_ui_layouts_layout_base_common.clipToBoundsProperty.getDefault?.key
                            ?: "undefined")
                    1 ->
                        (Core_ui_layouts_layout_base_common.clipToBoundsProperty.setNative?.key
                            ?: "undefined")
                    2 ->
                        (Core_ui_layouts_layout_base_common.isPassThroughParentEnabledProperty
                            .setNative
                            ?.key ?: "undefined")
                    3 ->
                        (Core_ui_styling_style_properties.paddingInternalProperty.setNative?.key
                            ?: "undefined")
                    else -> ""
                }
            }
    }

    override fun jsGet(key: String): Any? =
        if (!jsIsSymbolKey(key) && key != "undefined") super.jsGet(key)
        else
            when (JSSymbolKeys.index.of(key)) {
                0 -> jsFunction { this.__symbol_clipToBoundsProperty_getDefault__own() }
                1 ->
                    jsFunction {
                        this.__symbol_clipToBoundsProperty_setNative__own(false)
                        null
                    }
                2 ->
                    jsFunction { __a ->
                        this.__symbol_isPassThroughParentEnabledProperty_setNative__own(
                            jsConvertedBooleanOrFalse(__a.getOrNull(0))
                        )
                        null
                    }
                3 ->
                    jsFunction {
                        this.__symbol_paddingInternalProperty_setNative__own(null)
                        null
                    }
                else -> super.jsGet(key)
            }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            else -> super.jsSet(key, value)
        }
    }

    override fun jsHasDeclaredSymbol(key: String): Boolean =
        JSSymbolKeys.index.of(key) >= 0 || super<LayoutBaseCommon>.jsHasDeclaredSymbol(key)

    override fun jsInvokeSymbol0(key: String, notFound: Any?): Any? =
        when (JSSymbolKeys.index.of(key)) {
            0 -> this.__symbol_clipToBoundsProperty_getDefault__own()
            else -> super.jsInvokeSymbol0(key, notFound)
        }

    override fun jsInvokeSymbol1(key: String, value: Any?): Boolean =
        when (JSSymbolKeys.index.of(key)) {
            1 -> { this.__symbol_clipToBoundsProperty_setNative__own(false); true }
            2 -> { this.__symbol_isPassThroughParentEnabledProperty_setNative__own(jsConvertedBooleanOrFalse(value)); true }
            3 -> { this.__symbol_paddingInternalProperty_setNative__own(null); true }
            else -> super.jsInvokeSymbol1(key, value)
        }
}

@UiThread object Core_ui_layouts_layout_base {}
