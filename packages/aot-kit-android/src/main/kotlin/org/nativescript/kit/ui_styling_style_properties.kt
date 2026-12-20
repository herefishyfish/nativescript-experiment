// Generated from @nativescript/core by tools/kit: edit core, not this file.
package org.nativescript.kit

import androidx.annotation.UiThread

@UiThread
object Core_ui_styling_style_properties {
    init {
        jsLexical(
            "TRANSPARENT",
            "minWidthProperty",
            "minHeightProperty",
            "widthProperty",
            "heightProperty",
            "maxWidthProperty",
            "maxHeightProperty",
            "marginProperty",
            "marginLeftProperty",
            "marginRightProperty",
            "marginTopProperty",
            "marginBottomProperty",
            "paddingInternalProperty",
            "paddingProperty",
            "paddingLeftProperty",
            "paddingRightProperty",
            "paddingTopProperty",
            "paddingBottomProperty",
            "gapProperty",
            "rowGapProperty",
            "columnGapProperty",
            "horizontalAlignmentProperty",
            "verticalAlignmentProperty",
            "rotateProperty",
            "rotateXProperty",
            "rotateYProperty",
            "perspectiveProperty",
            "scaleXProperty",
            "scaleYProperty",
            "translateXProperty",
            "translateYProperty",
            "transformProperty",
            "backgroundProperty",
            "backgroundInternalProperty",
            "backgroundImageProperty",
            "backgroundColorProperty",
            "backgroundRepeatProperty",
            "backgroundSizeProperty",
            "backgroundPositionProperty",
            "borderColorProperty",
            "borderTopColorProperty",
            "borderRightColorProperty",
            "borderBottomColorProperty",
            "borderLeftColorProperty",
            "borderWidthProperty",
            "borderTopWidthProperty",
            "borderRightWidthProperty",
            "borderBottomWidthProperty",
            "borderLeftWidthProperty",
            "borderRadiusProperty",
            "borderTopLeftRadiusProperty",
            "borderTopRightRadiusProperty",
            "borderBottomRightRadiusProperty",
            "borderBottomLeftRadiusProperty",
            "cornerShapeProperty",
            "boxShadowProperty",
            "clipPathProperty",
            "directionProperty",
            "zIndexProperty",
            "opacityProperty",
            "colorProperty",
            "fontInternalProperty",
            "fontFamilyProperty",
            "fontScaleInternalProperty",
            "fontSizeProperty",
            "fontStyleProperty",
            "fontWeightProperty",
            "fontProperty",
            "fontVariationSettingsProperty",
            "visibilityProperty",
            "androidElevationProperty",
            "androidDynamicElevationOffsetProperty",
        )
    }

    fun isNonNegativeFiniteNumber(value: Double): Boolean {
        return jsIsFinite(value) && !value.isNaN() && value >= 0.0
    }

    fun parseClipPath(value: String?): Any? {
        val funcStartIndex: Double =
            jsIndexOf(
                (((value ?: "undefined") ?: jsCannotRead("indexOf")) ?: jsCannotRead("indexOf")),
                "(",
            )
        val funcEndIndex: Double =
            jsLastIndexOf(
                (((value ?: "undefined") ?: jsCannotRead("lastIndexOf"))
                    ?: jsCannotRead("lastIndexOf")),
                ")",
            )
        if (funcStartIndex > -1.0 && funcEndIndex > -1.0) {
            val functionName: String =
                jsTrim(
                    jsSubstring(
                        (((value ?: "undefined") ?: jsCannotRead("substring"))
                            ?: jsCannotRead("substring")),
                        0.0,
                        funcStartIndex,
                    )
                )
            when (functionName) {
                "rect",
                "circle",
                "ellipse",
                "polygon",
                "inset" -> {
                    return ClipPathFunction(
                        functionName,
                        jsSubstring(
                            (((value ?: "undefined") ?: jsCannotRead("substring"))
                                ?: jsCannotRead("substring")),
                            funcStartIndex + 1.0,
                            funcEndIndex,
                        ),
                    )
                }
                else -> {
                    throw JSException(
                        JSError("Clip-path function ${functionName} is not valid.")
                    )
                }
            }
        } else {
            if (value == "none") {
                return jsNull
            }
            throw JSException(
                JSError("Clip-path value ${jsToString((value ?: "undefined"))} is not valid.")
            )
        }
    }

    private fun splitSpacesOrCommas(str: String): JSArray<String> {
        val out = JSArray<String>()
        val dst = out.storage
        val len = str.length
        var i = 0
        if (len == 0) {
            dst.add("")
            return out
        }
        // Match JS `str.split(/[ ,]+/)` semantics including leading/trailing empty parts if separator at ends.
        var tokenStart = 0
        var hasSep = false
        while (i < len) {
            val c = str[i]
            if (c == ' ' || c == ',') {
                hasSep = true
                dst.add(str.substring(tokenStart, i))
                while (i < len && (str[i] == ' ' || str[i] == ',')) i++
                tokenStart = i
                if (i == len) {
                    dst.add("")
                }
            } else {
                i++
            }
        }
        if (!hasSep) {
            dst.add(str)
        } else if (tokenStart < len) {
            dst.add(str.substring(tokenStart, len))
        }
        return out
    }

    fun parseShorthandPositioning(value: String?): Any? {
        return Core_ui_styling_style_properties.positioningFromParts(
            splitSpacesOrCommas(value ?: "undefined"),
            value,
        )
    }

    fun positioningFromParts(arr: JSArray<String>?, value: String?): Any? {
        val top: String
        val right: String
        val bottom: String
        val left: String
        if ((arr ?: jsCannotRead("length")).length == 1.0) {
            top = ((arr ?: jsCannotRead("0")).element(0.0) ?: "undefined")
            right = ((arr ?: jsCannotRead("0")).element(0.0) ?: "undefined")
            bottom = ((arr ?: jsCannotRead("0")).element(0.0) ?: "undefined")
            left = ((arr ?: jsCannotRead("0")).element(0.0) ?: "undefined")
        } else if ((arr ?: jsCannotRead("length")).length == 2.0) {
            top = ((arr ?: jsCannotRead("0")).element(0.0) ?: "undefined")
            bottom = ((arr ?: jsCannotRead("0")).element(0.0) ?: "undefined")
            right = ((arr ?: jsCannotRead("1")).element(1.0) ?: "undefined")
            left = ((arr ?: jsCannotRead("1")).element(1.0) ?: "undefined")
        } else if ((arr ?: jsCannotRead("length")).length == 3.0) {
            top = ((arr ?: jsCannotRead("0")).element(0.0) ?: "undefined")
            right = ((arr ?: jsCannotRead("1")).element(1.0) ?: "undefined")
            left = ((arr ?: jsCannotRead("1")).element(1.0) ?: "undefined")
            bottom = ((arr ?: jsCannotRead("2")).element(2.0) ?: "undefined")
        } else if ((arr ?: jsCannotRead("length")).length == 4.0) {
            top = ((arr ?: jsCannotRead("0")).element(0.0) ?: "undefined")
            right = ((arr ?: jsCannotRead("1")).element(1.0) ?: "undefined")
            bottom = ((arr ?: jsCannotRead("2")).element(2.0) ?: "undefined")
            left = ((arr ?: jsCannotRead("3")).element(3.0) ?: "undefined")
        } else {
            throw JSException(
                JSError(
                    "Expected 1, 2, 3 or 4 parameters. Actual: " +
                        jsToString((value ?: "undefined"))
                )
            )
        }
        return jsObjectOf(
            "top" to top,
            "right" to right,
            "bottom" to bottom,
            "left" to left,
        )
    }

    fun parseShorthandGap(value: String?): Any? {
        val arr: JSArray<String> = splitSpacesOrCommas(value ?: "undefined")
        val row: String
        val col: String
        val n = arr.storage.size
        if (n == 1) {
            row = arr.storage[0]
            col = arr.storage[0]
        } else if (n == 2) {
            row = arr.storage[0]
            col = arr.storage[1]
        } else {
            throw JSException(
                JSError("Expected 1 or 2 parameters. Actual: " + jsToString((value ?: "undefined")))
            )
        }
        return jsObjectOf("row" to row, "col" to col)
    }

    fun parseBorderColorPositioning(value: String?): Any? {
        return Core_ui_styling_style_properties.positioningFromParts(
            Core_ui_styling_css_utils.splitOnTopLevelSpacesAndCommas(
                jsTrim((((value ?: "undefined") ?: jsCannotRead("trim")) ?: jsCannotRead("trim")))
            ),
            value,
        )
    }

    @get:JvmName("__get_TRANSPARENT")
    @set:JvmName("__set_TRANSPARENT")
    lateinit var TRANSPARENT: Color

    fun convertToBackgrounds(value: String?): JSArray<Pair<Any?, Any?>>? {
        if (jsTypeof(value) == "string") {
            val backgrounds: Any? =
                jsGet(Core_css_parser.parseBackground(value), "value")
            var backgroundColor: Any? =
                Core_ui_core_properties_property_shared.unsetValue
            if (jsTruthy(jsGet(backgrounds, "color"))) {
                backgroundColor = kotlin.run {
                    val __inst1 = jsGet(backgrounds, "color")
                    if ((__inst1 is Color)) __inst1
                    else Color(JSArray<Any?>(listOf<Any?>(jsGet(backgrounds, "color"))))
                }
            } else if (jsStrictEquals(jsGet(backgrounds, "image"), "none")) {
                backgroundColor = Core_ui_styling_style_properties.TRANSPARENT
            }
            val backgroundImage: Any?
            if (
                (jsTypeof(jsGet(backgrounds, "image")) == "object" &&
                    jsTruthy(jsGet(backgrounds, "image")))
            ) {
                backgroundImage = LinearGradient.parse(jsGet(backgrounds, "image"))
            } else if (jsStrictEquals(jsGet(backgrounds, "image"), "none")) {
                backgroundImage = Core_ui_core_properties_property_shared.unsetValue
            } else {
                backgroundImage =
                    jsOr(jsGet(backgrounds, "image")) {
                        Core_ui_core_properties_property_shared.unsetValue
                    }
            }
            val backgroundRepeat: Any? =
                jsOr(jsConvertedStringOrNull(jsGet(backgrounds, "repeat"))) {
                    Core_ui_core_properties_property_shared.unsetValue
                }
            val backgroundPosition: Any? =
                (if (jsTruthy(jsGet(backgrounds, "position")))
                    jsGet(jsGet(backgrounds, "position"), "text")
                else Core_ui_core_properties_property_shared.unsetValue)
            return jsArrayOf<Pair<Any?, Any?>>(
                jsUnchecked<Pair<Any?, Any?>>(
                    Pair(Core_ui_styling_style_properties.backgroundColorProperty, backgroundColor)
                ),
                jsUnchecked<Pair<Any?, Any?>>(
                    Pair(Core_ui_styling_style_properties.backgroundImageProperty, backgroundImage)
                ),
                jsUnchecked<Pair<Any?, Any?>>(
                    Pair(
                        Core_ui_styling_style_properties.backgroundRepeatProperty,
                        backgroundRepeat,
                    )
                ),
                jsUnchecked<Pair<Any?, Any?>>(
                    Pair(
                        Core_ui_styling_style_properties.backgroundPositionProperty,
                        backgroundPosition,
                    )
                ),
            )
        } else {
            return jsArrayOf<Pair<Any?, Any?>>(
                jsUnchecked<Pair<Any?, Any?>>(
                    Pair(
                        Core_ui_styling_style_properties.backgroundColorProperty,
                        Core_ui_core_properties_property_shared.unsetValue,
                    )
                ),
                jsUnchecked<Pair<Any?, Any?>>(
                    Pair(
                        Core_ui_styling_style_properties.backgroundImageProperty,
                        Core_ui_core_properties_property_shared.unsetValue,
                    )
                ),
                jsUnchecked<Pair<Any?, Any?>>(
                    Pair(
                        Core_ui_styling_style_properties.backgroundRepeatProperty,
                        Core_ui_core_properties_property_shared.unsetValue,
                    )
                ),
                jsUnchecked<Pair<Any?, Any?>>(
                    Pair(
                        Core_ui_styling_style_properties.backgroundPositionProperty,
                        Core_ui_core_properties_property_shared.unsetValue,
                    )
                ),
            )
        }
    }

    fun convertToMargins(value: Any?): JSArray<Pair<CssProperty, Any?>>? {
        if (jsTypeof(value) == "string" && !jsStrictEquals(value, "auto")) {
            val thickness: Any? =
                Core_ui_styling_style_properties.parseShorthandPositioning(jsConvertedString(value))
            return jsArrayOf<Pair<CssProperty, Any?>>(
                Pair(
                    Core_ui_styling_style_properties.marginTopProperty,
                    org.nativescript.kit.PercentLength.parse(jsGet(thickness, "top")),
                ),
                Pair(
                    Core_ui_styling_style_properties.marginRightProperty,
                    org.nativescript.kit.PercentLength.parse(jsGet(thickness, "right")),
                ),
                Pair(
                    Core_ui_styling_style_properties.marginBottomProperty,
                    org.nativescript.kit.PercentLength.parse(jsGet(thickness, "bottom")),
                ),
                Pair(
                    Core_ui_styling_style_properties.marginLeftProperty,
                    org.nativescript.kit.PercentLength.parse(jsGet(thickness, "left")),
                ),
            )
        } else {
            return jsArrayOf<Pair<CssProperty, Any?>>(
                Pair(Core_ui_styling_style_properties.marginTopProperty, value),
                Pair(Core_ui_styling_style_properties.marginRightProperty, value),
                Pair(Core_ui_styling_style_properties.marginBottomProperty, value),
                Pair(Core_ui_styling_style_properties.marginLeftProperty, value),
            )
        }
    }

    fun convertToPaddings(value: Any?): JSArray<Pair<CssProperty, Any?>>? {
        if (jsTypeof(value) == "string" && !jsStrictEquals(value, "auto")) {
            val thickness: Any? =
                Core_ui_styling_style_properties.parseShorthandPositioning(jsConvertedString(value))
            return jsArrayOf<Pair<CssProperty, Any?>>(
                Pair(
                    Core_ui_styling_style_properties.paddingTopProperty,
                    org.nativescript.kit.Length.parse(jsGet(thickness, "top")),
                ),
                Pair(
                    Core_ui_styling_style_properties.paddingRightProperty,
                    org.nativescript.kit.Length.parse(jsGet(thickness, "right")),
                ),
                Pair(
                    Core_ui_styling_style_properties.paddingBottomProperty,
                    org.nativescript.kit.Length.parse(jsGet(thickness, "bottom")),
                ),
                Pair(
                    Core_ui_styling_style_properties.paddingLeftProperty,
                    org.nativescript.kit.Length.parse(jsGet(thickness, "left")),
                ),
            )
        } else {
            return jsArrayOf<Pair<CssProperty, Any?>>(
                Pair(Core_ui_styling_style_properties.paddingTopProperty, value),
                Pair(Core_ui_styling_style_properties.paddingRightProperty, value),
                Pair(Core_ui_styling_style_properties.paddingBottomProperty, value),
                Pair(Core_ui_styling_style_properties.paddingLeftProperty, value),
            )
        }
    }

    fun convertToGaps(value: Any?): JSArray<Pair<CssProperty, Any?>>? {
        val rowGap: Any?
        val colGap: Any?
        if (jsTypeof(value) == "string" && !jsStrictEquals(value, "auto")) {
            if (jsTruthy(jsConvertedString(value).length.toDouble())) {
                val gaps: Any? =
                    Core_ui_styling_style_properties.parseShorthandGap(jsConvertedString(value))
                rowGap = org.nativescript.kit.Length.parse(jsGet(gaps, "row"))
                colGap = org.nativescript.kit.Length.parse(jsGet(gaps, "col"))
            } else {
                rowGap = 0.0
                colGap = 0.0
            }
        } else {
            rowGap = value
            colGap = value
        }
        return jsArrayOf<Pair<CssProperty, Any?>>(
            Pair(Core_ui_styling_style_properties.rowGapProperty, rowGap),
            Pair(Core_ui_styling_style_properties.columnGapProperty, colGap),
        )
    }

    fun convertToTransform(value: String?): JSArray<Pair<CssAnimationProperty, Any?>>? {
        var value = value
        if (
            jsStrictEquals(value, Core_ui_core_properties_property_shared.unsetValue)
        ) {
            value = "none"
        }
        val __d_1: Any? = Core_ui_styling_css_transform.transformConverter(value)
        val translate: Any? = jsGet(__d_1, "translate")
        val rotate: Any? = jsGet(__d_1, "rotate")
        val scale: Any? = jsGet(__d_1, "scale")
        return jsArrayOf<Pair<CssAnimationProperty, Any?>>(
            jsUnchecked<Pair<CssAnimationProperty, Any?>>(
                Pair(Core_ui_styling_style_properties.translateXProperty, jsGet(translate, "x"))
            ),
            jsUnchecked<Pair<CssAnimationProperty, Any?>>(
                Pair(Core_ui_styling_style_properties.translateYProperty, jsGet(translate, "y"))
            ),
            jsUnchecked<Pair<CssAnimationProperty, Any?>>(
                Pair(Core_ui_styling_style_properties.scaleXProperty, jsGet(scale, "x"))
            ),
            jsUnchecked<Pair<CssAnimationProperty, Any?>>(
                Pair(Core_ui_styling_style_properties.scaleYProperty, jsGet(scale, "y"))
            ),
            jsUnchecked<Pair<CssAnimationProperty, Any?>>(
                Pair(Core_ui_styling_style_properties.rotateProperty, jsGet(rotate, "z"))
            ),
            jsUnchecked<Pair<CssAnimationProperty, Any?>>(
                Pair(Core_ui_styling_style_properties.rotateXProperty, jsGet(rotate, "x"))
            ),
            jsUnchecked<Pair<CssAnimationProperty, Any?>>(
                Pair(Core_ui_styling_style_properties.rotateYProperty, jsGet(rotate, "y"))
            ),
        )
    }

    @get:JvmName("__get_minWidthProperty")
    @set:JvmName("__set_minWidthProperty")
    lateinit var minWidthProperty: CssProperty
    @get:JvmName("__get_minHeightProperty")
    @set:JvmName("__set_minHeightProperty")
    lateinit var minHeightProperty: CssProperty
    @get:JvmName("__get_widthProperty")
    @set:JvmName("__set_widthProperty")
    lateinit var widthProperty: CssAnimationProperty
    @get:JvmName("__get_heightProperty")
    @set:JvmName("__set_heightProperty")
    lateinit var heightProperty: CssAnimationProperty
    @get:JvmName("__get_maxWidthProperty")
    @set:JvmName("__set_maxWidthProperty")
    lateinit var maxWidthProperty: CssProperty
    @get:JvmName("__get_maxHeightProperty")
    @set:JvmName("__set_maxHeightProperty")
    lateinit var maxHeightProperty: CssProperty
    @get:JvmName("__get_marginProperty")
    @set:JvmName("__set_marginProperty")
    lateinit var marginProperty: ShorthandProperty
    @get:JvmName("__get_marginLeftProperty")
    @set:JvmName("__set_marginLeftProperty")
    lateinit var marginLeftProperty: CssProperty
    @get:JvmName("__get_marginRightProperty")
    @set:JvmName("__set_marginRightProperty")
    lateinit var marginRightProperty: CssProperty
    @get:JvmName("__get_marginTopProperty")
    @set:JvmName("__set_marginTopProperty")
    lateinit var marginTopProperty: CssProperty
    @get:JvmName("__get_marginBottomProperty")
    @set:JvmName("__set_marginBottomProperty")
    lateinit var marginBottomProperty: CssProperty
    @get:JvmName("__get_paddingInternalProperty")
    @set:JvmName("__set_paddingInternalProperty")
    lateinit var paddingInternalProperty: CssProperty
    @get:JvmName("__get_paddingProperty")
    @set:JvmName("__set_paddingProperty")
    lateinit var paddingProperty: ShorthandProperty
    @get:JvmName("__get_paddingLeftProperty")
    @set:JvmName("__set_paddingLeftProperty")
    lateinit var paddingLeftProperty: CssProperty
    @get:JvmName("__get_paddingRightProperty")
    @set:JvmName("__set_paddingRightProperty")
    lateinit var paddingRightProperty: CssProperty
    @get:JvmName("__get_paddingTopProperty")
    @set:JvmName("__set_paddingTopProperty")
    lateinit var paddingTopProperty: CssProperty
    @get:JvmName("__get_paddingBottomProperty")
    @set:JvmName("__set_paddingBottomProperty")
    lateinit var paddingBottomProperty: CssProperty
    @get:JvmName("__get_gapProperty")
    @set:JvmName("__set_gapProperty")
    lateinit var gapProperty: ShorthandProperty
    @get:JvmName("__get_rowGapProperty")
    @set:JvmName("__set_rowGapProperty")
    lateinit var rowGapProperty: CssProperty
    @get:JvmName("__get_columnGapProperty")
    @set:JvmName("__set_columnGapProperty")
    lateinit var columnGapProperty: CssProperty
    @get:JvmName("__get_horizontalAlignmentProperty")
    @set:JvmName("__set_horizontalAlignmentProperty")
    lateinit var horizontalAlignmentProperty: CssProperty
    @get:JvmName("__get_verticalAlignmentProperty")
    @set:JvmName("__set_verticalAlignmentProperty")
    lateinit var verticalAlignmentProperty: CssProperty
    @get:JvmName("__get_rotateProperty")
    @set:JvmName("__set_rotateProperty")
    lateinit var rotateProperty: CssAnimationProperty
    @get:JvmName("__get_rotateXProperty")
    @set:JvmName("__set_rotateXProperty")
    lateinit var rotateXProperty: CssAnimationProperty
    @get:JvmName("__get_rotateYProperty")
    @set:JvmName("__set_rotateYProperty")
    lateinit var rotateYProperty: CssAnimationProperty
    @get:JvmName("__get_perspectiveProperty")
    @set:JvmName("__set_perspectiveProperty")
    lateinit var perspectiveProperty: CssAnimationProperty
    @get:JvmName("__get_scaleXProperty")
    @set:JvmName("__set_scaleXProperty")
    lateinit var scaleXProperty: CssAnimationProperty
    @get:JvmName("__get_scaleYProperty")
    @set:JvmName("__set_scaleYProperty")
    lateinit var scaleYProperty: CssAnimationProperty
    @get:JvmName("__get_translateXProperty")
    @set:JvmName("__set_translateXProperty")
    lateinit var translateXProperty: CssAnimationProperty
    @get:JvmName("__get_translateYProperty")
    @set:JvmName("__set_translateYProperty")
    lateinit var translateYProperty: CssAnimationProperty
    @get:JvmName("__get_transformProperty")
    @set:JvmName("__set_transformProperty")
    lateinit var transformProperty: ShorthandProperty
    @get:JvmName("__get_backgroundProperty")
    @set:JvmName("__set_backgroundProperty")
    lateinit var backgroundProperty: ShorthandProperty
    @get:JvmName("__get_backgroundInternalProperty")
    @set:JvmName("__set_backgroundInternalProperty")
    lateinit var backgroundInternalProperty: CssProperty
    @get:JvmName("__get_backgroundImageProperty")
    @set:JvmName("__set_backgroundImageProperty")
    lateinit var backgroundImageProperty: CssProperty
    @get:JvmName("__get_backgroundColorProperty")
    @set:JvmName("__set_backgroundColorProperty")
    lateinit var backgroundColorProperty: CssAnimationProperty
    @get:JvmName("__get_backgroundRepeatProperty")
    @set:JvmName("__set_backgroundRepeatProperty")
    lateinit var backgroundRepeatProperty: CssProperty
    @get:JvmName("__get_backgroundSizeProperty")
    @set:JvmName("__set_backgroundSizeProperty")
    lateinit var backgroundSizeProperty: CssProperty
    @get:JvmName("__get_backgroundPositionProperty")
    @set:JvmName("__set_backgroundPositionProperty")
    lateinit var backgroundPositionProperty: CssProperty
    @get:JvmName("__get_borderColorProperty")
    @set:JvmName("__set_borderColorProperty")
    lateinit var borderColorProperty: ShorthandProperty
    @get:JvmName("__get_borderTopColorProperty")
    @set:JvmName("__set_borderTopColorProperty")
    lateinit var borderTopColorProperty: CssProperty
    @get:JvmName("__get_borderRightColorProperty")
    @set:JvmName("__set_borderRightColorProperty")
    lateinit var borderRightColorProperty: CssProperty
    @get:JvmName("__get_borderBottomColorProperty")
    @set:JvmName("__set_borderBottomColorProperty")
    lateinit var borderBottomColorProperty: CssProperty
    @get:JvmName("__get_borderLeftColorProperty")
    @set:JvmName("__set_borderLeftColorProperty")
    lateinit var borderLeftColorProperty: CssProperty
    @get:JvmName("__get_borderWidthProperty")
    @set:JvmName("__set_borderWidthProperty")
    lateinit var borderWidthProperty: ShorthandProperty
    @get:JvmName("__get_borderTopWidthProperty")
    @set:JvmName("__set_borderTopWidthProperty")
    lateinit var borderTopWidthProperty: CssProperty
    @get:JvmName("__get_borderRightWidthProperty")
    @set:JvmName("__set_borderRightWidthProperty")
    lateinit var borderRightWidthProperty: CssProperty
    @get:JvmName("__get_borderBottomWidthProperty")
    @set:JvmName("__set_borderBottomWidthProperty")
    lateinit var borderBottomWidthProperty: CssProperty
    @get:JvmName("__get_borderLeftWidthProperty")
    @set:JvmName("__set_borderLeftWidthProperty")
    lateinit var borderLeftWidthProperty: CssProperty
    @get:JvmName("__get_borderRadiusProperty")
    @set:JvmName("__set_borderRadiusProperty")
    lateinit var borderRadiusProperty: ShorthandProperty
    @get:JvmName("__get_borderTopLeftRadiusProperty")
    @set:JvmName("__set_borderTopLeftRadiusProperty")
    lateinit var borderTopLeftRadiusProperty: CssProperty
    @get:JvmName("__get_borderTopRightRadiusProperty")
    @set:JvmName("__set_borderTopRightRadiusProperty")
    lateinit var borderTopRightRadiusProperty: CssProperty
    @get:JvmName("__get_borderBottomRightRadiusProperty")
    @set:JvmName("__set_borderBottomRightRadiusProperty")
    lateinit var borderBottomRightRadiusProperty: CssProperty
    @get:JvmName("__get_borderBottomLeftRadiusProperty")
    @set:JvmName("__set_borderBottomLeftRadiusProperty")
    lateinit var borderBottomLeftRadiusProperty: CssProperty
    @get:JvmName("__get_cornerShapeProperty")
    @set:JvmName("__set_cornerShapeProperty")
    lateinit var cornerShapeProperty: CssProperty
    @get:JvmName("__get_boxShadowProperty")
    @set:JvmName("__set_boxShadowProperty")
    lateinit var boxShadowProperty: CssProperty
    @get:JvmName("__get_clipPathProperty")
    @set:JvmName("__set_clipPathProperty")
    lateinit var clipPathProperty: CssProperty
    @get:JvmName("__get_directionProperty")
    @set:JvmName("__set_directionProperty")
    lateinit var directionProperty: InheritedCssProperty
    @get:JvmName("__get_zIndexProperty")
    @set:JvmName("__set_zIndexProperty")
    lateinit var zIndexProperty: CssProperty
    @get:JvmName("__get_opacityProperty")
    @set:JvmName("__set_opacityProperty")
    lateinit var opacityProperty: CssAnimationProperty
    @get:JvmName("__get_colorProperty")
    @set:JvmName("__set_colorProperty")
    lateinit var colorProperty: InheritedCssProperty
    @get:JvmName("__get_fontInternalProperty")
    @set:JvmName("__set_fontInternalProperty")
    lateinit var fontInternalProperty: CssProperty
    @get:JvmName("__get_fontFamilyProperty")
    @set:JvmName("__set_fontFamilyProperty")
    lateinit var fontFamilyProperty: InheritedCssProperty
    @get:JvmName("__get_fontScaleInternalProperty")
    @set:JvmName("__set_fontScaleInternalProperty")
    lateinit var fontScaleInternalProperty: InheritedCssProperty

    fun parseFontSize(value: String?): Double {
        return (if (
            jsTypeof(value) == "string" &&
                jsEndsWith(
                    jsTrim(
                        (((value ?: "undefined") ?: jsCannotRead("trim")) ?: jsCannotRead("trim"))
                    ),
                    "rem",
                )
        )
            jsConvertedNumber(org.nativescript.kit.Length.parse(value))
        else jsParseFloat(jsToString((value ?: "undefined"))))
    }

    @get:JvmName("__get_fontSizeProperty")
    @set:JvmName("__set_fontSizeProperty")
    lateinit var fontSizeProperty: InheritedCssProperty
    @get:JvmName("__get_fontStyleProperty")
    @set:JvmName("__set_fontStyleProperty")
    lateinit var fontStyleProperty: InheritedCssProperty
    @get:JvmName("__get_fontWeightProperty")
    @set:JvmName("__set_fontWeightProperty")
    lateinit var fontWeightProperty: InheritedCssProperty
    @get:JvmName("__get_fontProperty")
    @set:JvmName("__set_fontProperty")
    lateinit var fontProperty: ShorthandProperty
    @get:JvmName("__get_fontVariationSettingsProperty")
    @set:JvmName("__set_fontVariationSettingsProperty")
    lateinit var fontVariationSettingsProperty: InheritedCssProperty
    @get:JvmName("__get_visibilityProperty")
    @set:JvmName("__set_visibilityProperty")
    lateinit var visibilityProperty: CssProperty
    @get:JvmName("__get_androidElevationProperty")
    @set:JvmName("__set_androidElevationProperty")
    lateinit var androidElevationProperty: CssProperty
    @get:JvmName("__get_androidDynamicElevationOffsetProperty")
    @set:JvmName("__set_androidDynamicElevationOffsetProperty")
    lateinit var androidDynamicElevationOffsetProperty: CssProperty

    fun __init() {
        try {
            TRANSPARENT = Color(JSArray<Any?>(listOf<Any?>("transparent")))
            minWidthProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "minWidth",
                        "cssName" to "min-width",
                        "defaultValue" to org.nativescript.kit.CoreTypes.zeroLength,
                        "affectsLayout" to false,
                        "equalityComparer" to org.nativescript.kit.Length.equals,
                        "valueChanged" to
                            { target: Style?, _: Any?, newValue: Any? ->
                                val view: ViewBase? =
                                    ((target ?: jsCannotRead("viewRef")).viewRef
                                            ?: jsCannotRead("get"))
                                        .get()
                                if (jsTruthy(view)) {
                                    (view ?: jsCannotSet("effectiveMinWidth"))
                                        .effectiveMinWidth =
                                        org.nativescript.kit.Length.toDevicePixels(newValue, 0.0)
                                } else {
                                    org.nativescript.kit.Trace.write(
                                        "${jsToStringThrowing(newValue)} not set to view's property because \".viewRef\" is cleared",
                                        org.nativescript.kit.Trace.categories.Style,
                                        org.nativescript.kit.Trace.messageType.warn,
                                    )
                                }
                            },
                        "valueConverter" to
                            { __p0: Any? ->
                                org.nativescript.kit.Length.parse(__p0)
                            },
                    )
                )
            Core_ui_styling_style_properties.minWidthProperty.register(
                Style::class.java
            )
            minHeightProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "minHeight",
                        "cssName" to "min-height",
                        "defaultValue" to org.nativescript.kit.CoreTypes.zeroLength,
                        "affectsLayout" to false,
                        "equalityComparer" to org.nativescript.kit.Length.equals,
                        "valueChanged" to
                            { target: Style?, _: Any?, newValue: Any? ->
                                val view: ViewBase? =
                                    ((target ?: jsCannotRead("viewRef")).viewRef
                                            ?: jsCannotRead("get"))
                                        .get()
                                if (jsTruthy(view)) {
                                    (view ?: jsCannotSet("effectiveMinHeight"))
                                        .effectiveMinHeight =
                                        org.nativescript.kit.Length.toDevicePixels(newValue, 0.0)
                                } else {
                                    org.nativescript.kit.Trace.write(
                                        "${jsToStringThrowing(newValue)} not set to view's property because \".viewRef\" is cleared",
                                        org.nativescript.kit.Trace.categories.Style,
                                        org.nativescript.kit.Trace.messageType.warn,
                                    )
                                }
                            },
                        "valueConverter" to
                            { __p0: Any? ->
                                org.nativescript.kit.Length.parse(__p0)
                            },
                    )
                )
            Core_ui_styling_style_properties.minHeightProperty.register(
                Style::class.java
            )
            widthProperty =
                CssAnimationProperty(
                    jsObjectOf(
                        "name" to "width",
                        "cssName" to "width",
                        "defaultValue" to "auto",
                        "equalityComparer" to org.nativescript.kit.Length.equals,
                        "valueChanged" to { _: Style?, _: Any?, _: Any? -> },
                        "valueConverter" to
                            { __p0: Any? ->
                                org.nativescript.kit.PercentLength.parse(__p0)
                            },
                    )
                )
            (Core_ui_styling_style_properties.widthProperty.register
                ?: jsNotAFunction("widthProperty.register"))(Style::class.java)
            heightProperty =
                CssAnimationProperty(
                    jsObjectOf(
                        "name" to "height",
                        "cssName" to "height",
                        "defaultValue" to "auto",
                        "equalityComparer" to org.nativescript.kit.Length.equals,
                        "valueChanged" to { _: Style?, _: Any?, _: Any? -> },
                        "valueConverter" to
                            { __p0: Any? ->
                                org.nativescript.kit.PercentLength.parse(__p0)
                            },
                    )
                )
            (Core_ui_styling_style_properties.heightProperty.register
                ?: jsNotAFunction("heightProperty.register"))(Style::class.java)
            maxWidthProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "maxWidth",
                        "cssName" to "max-width",
                        "defaultValue" to "auto",
                        "affectsLayout" to false,
                        "equalityComparer" to org.nativescript.kit.Length.equals,
                        "valueConverter" to
                            { __p0: Any? ->
                                org.nativescript.kit.PercentLength.parse(__p0)
                            },
                    )
                )
            Core_ui_styling_style_properties.maxWidthProperty.register(
                Style::class.java
            )
            maxHeightProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "maxHeight",
                        "cssName" to "max-height",
                        "defaultValue" to "auto",
                        "affectsLayout" to false,
                        "equalityComparer" to org.nativescript.kit.Length.equals,
                        "valueConverter" to
                            { __p0: Any? ->
                                org.nativescript.kit.PercentLength.parse(__p0)
                            },
                    )
                )
            Core_ui_styling_style_properties.maxHeightProperty.register(
                Style::class.java
            )
            marginProperty =
                ShorthandProperty(
                    jsObjectOf(
                        "name" to "margin",
                        "cssName" to "margin",
                        "getter" to
                            JSMethod { __this, _ ->
                                (fun(): Any? {
                                    if (
                                        org.nativescript.kit.PercentLength.equals(
                                            jsGet(__this, "marginTop"),
                                            jsGet(__this, "marginRight"),
                                        ) &&
                                            org.nativescript.kit.PercentLength.equals(
                                                jsGet(__this, "marginTop"),
                                                jsGet(__this, "marginBottom"),
                                            ) &&
                                            org.nativescript.kit.PercentLength.equals(
                                                jsGet(__this, "marginTop"),
                                                jsGet(__this, "marginLeft"),
                                            )
                                    ) {
                                        return jsGet(__this, "marginTop")
                                    }
                                    return "${org.nativescript.kit.PercentLength.convertToString(jsGet(__this, "marginTop"))} ${org.nativescript.kit.PercentLength.convertToString(jsGet(__this, "marginRight"))} ${org.nativescript.kit.PercentLength.convertToString(jsGet(__this, "marginBottom"))} ${org.nativescript.kit.PercentLength.convertToString(jsGet(__this, "marginLeft"))}"
                                })()
                            },
                        "converter" to Core_ui_styling_style_properties::convertToMargins,
                    )
                )
            Core_ui_styling_style_properties.marginProperty.register(
                Style::class.java
            )
            marginLeftProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "marginLeft",
                        "cssName" to "margin-left",
                        "defaultValue" to org.nativescript.kit.CoreTypes.zeroLength,
                        "affectsLayout" to false,
                        "equalityComparer" to org.nativescript.kit.Length.equals,
                        "valueConverter" to
                            { __p0: Any? ->
                                org.nativescript.kit.PercentLength.parse(__p0)
                            },
                    )
                )
            Core_ui_styling_style_properties.marginLeftProperty.register(
                Style::class.java
            )
            marginRightProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "marginRight",
                        "cssName" to "margin-right",
                        "defaultValue" to org.nativescript.kit.CoreTypes.zeroLength,
                        "affectsLayout" to false,
                        "equalityComparer" to org.nativescript.kit.Length.equals,
                        "valueConverter" to
                            { __p0: Any? ->
                                org.nativescript.kit.PercentLength.parse(__p0)
                            },
                    )
                )
            Core_ui_styling_style_properties.marginRightProperty.register(
                Style::class.java
            )
            marginTopProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "marginTop",
                        "cssName" to "margin-top",
                        "defaultValue" to org.nativescript.kit.CoreTypes.zeroLength,
                        "affectsLayout" to false,
                        "equalityComparer" to org.nativescript.kit.Length.equals,
                        "valueConverter" to
                            { __p0: Any? ->
                                org.nativescript.kit.PercentLength.parse(__p0)
                            },
                    )
                )
            Core_ui_styling_style_properties.marginTopProperty.register(
                Style::class.java
            )
            marginBottomProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "marginBottom",
                        "cssName" to "margin-bottom",
                        "defaultValue" to org.nativescript.kit.CoreTypes.zeroLength,
                        "affectsLayout" to false,
                        "equalityComparer" to org.nativescript.kit.Length.equals,
                        "valueConverter" to
                            { __p0: Any? ->
                                org.nativescript.kit.PercentLength.parse(__p0)
                            },
                    )
                )
            Core_ui_styling_style_properties.marginBottomProperty.register(
                Style::class.java
            )
            paddingInternalProperty =
                CssProperty(
                    jsObjectOf("name" to "paddingInternal", "cssName" to "_paddingInternal")
                )
            Core_ui_styling_style_properties.paddingInternalProperty.register(
                Style::class.java
            )
            paddingProperty =
                ShorthandProperty(
                    jsObjectOf(
                        "name" to "padding",
                        "cssName" to "padding",
                        "getter" to
                            JSMethod { __this, _ ->
                                (fun(): Any? {
                                    if (
                                        org.nativescript.kit.Length.equals(
                                            jsGet(__this, "paddingTop"),
                                            jsGet(__this, "paddingRight"),
                                        ) &&
                                            org.nativescript.kit.Length.equals(
                                                jsGet(__this, "paddingTop"),
                                                jsGet(__this, "paddingBottom"),
                                            ) &&
                                            org.nativescript.kit.Length.equals(
                                                jsGet(__this, "paddingTop"),
                                                jsGet(__this, "paddingLeft"),
                                            )
                                    ) {
                                        return jsGet(__this, "paddingTop")
                                    }
                                    return "${org.nativescript.kit.Length.convertToString(jsGet(__this, "paddingTop"))} ${org.nativescript.kit.Length.convertToString(jsGet(__this, "paddingRight"))} ${org.nativescript.kit.Length.convertToString(jsGet(__this, "paddingBottom"))} ${org.nativescript.kit.Length.convertToString(jsGet(__this, "paddingLeft"))}"
                                })()
                            },
                        "converter" to Core_ui_styling_style_properties::convertToPaddings,
                    )
                )
            Core_ui_styling_style_properties.paddingProperty.register(
                Style::class.java
            )
            paddingLeftProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "paddingLeft",
                        "cssName" to "padding-left",
                        "defaultValue" to org.nativescript.kit.CoreTypes.zeroLength,
                        "affectsLayout" to false,
                        "equalityComparer" to org.nativescript.kit.Length.equals,
                        "valueChanged" to
                            { target: Style?, _: Any?, newValue: Any? ->
                                val view: ViewBase? =
                                    ((target ?: jsCannotRead("viewRef")).viewRef
                                            ?: jsCannotRead("get"))
                                        .get()
                                if (jsTruthy(view)) {
                                    (view ?: jsCannotSet("effectivePaddingLeft"))
                                        .effectivePaddingLeft =
                                        (if (
                                            Core_ui_styling_style_properties.paddingLeftProperty
                                                .isSet(target)
                                        )
                                            org.nativescript.kit.Length.toDevicePixels(
                                                newValue,
                                                0.0,
                                            )
                                        else 0.0)
                                    (target ?: jsCannotSet("paddingInternal"))
                                        .paddingInternal =
                                        (view ?: jsCannotRead("getEffectivePaddingShorthand"))
                                            .getEffectivePaddingShorthand()
                                } else {
                                    org.nativescript.kit.Trace.write(
                                        "${jsToStringThrowing(newValue)} not set to view's property because \".viewRef\" is cleared",
                                        org.nativescript.kit.Trace.categories.Style,
                                        org.nativescript.kit.Trace.messageType.warn,
                                    )
                                }
                            },
                        "valueConverter" to
                            { __p0: Any? ->
                                org.nativescript.kit.Length.parse(__p0)
                            },
                    )
                )
            Core_ui_styling_style_properties.paddingLeftProperty.register(
                Style::class.java
            )
            paddingRightProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "paddingRight",
                        "cssName" to "padding-right",
                        "defaultValue" to org.nativescript.kit.CoreTypes.zeroLength,
                        "affectsLayout" to false,
                        "equalityComparer" to org.nativescript.kit.Length.equals,
                        "valueChanged" to
                            { target: Style?, _: Any?, newValue: Any? ->
                                val view: ViewBase? =
                                    ((target ?: jsCannotRead("viewRef")).viewRef
                                            ?: jsCannotRead("get"))
                                        .get()
                                if (jsTruthy(view)) {
                                    (view ?: jsCannotSet("effectivePaddingRight"))
                                        .effectivePaddingRight =
                                        (if (
                                            Core_ui_styling_style_properties.paddingRightProperty
                                                .isSet(target)
                                        )
                                            org.nativescript.kit.Length.toDevicePixels(
                                                newValue,
                                                0.0,
                                            )
                                        else 0.0)
                                    (target ?: jsCannotSet("paddingInternal"))
                                        .paddingInternal =
                                        (view ?: jsCannotRead("getEffectivePaddingShorthand"))
                                            .getEffectivePaddingShorthand()
                                } else {
                                    org.nativescript.kit.Trace.write(
                                        "${jsToStringThrowing(newValue)} not set to view's property because \".viewRef\" is cleared",
                                        org.nativescript.kit.Trace.categories.Style,
                                        org.nativescript.kit.Trace.messageType.warn,
                                    )
                                }
                            },
                        "valueConverter" to
                            { __p0: Any? ->
                                org.nativescript.kit.Length.parse(__p0)
                            },
                    )
                )
            Core_ui_styling_style_properties.paddingRightProperty.register(
                Style::class.java
            )
            paddingTopProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "paddingTop",
                        "cssName" to "padding-top",
                        "defaultValue" to org.nativescript.kit.CoreTypes.zeroLength,
                        "affectsLayout" to false,
                        "equalityComparer" to org.nativescript.kit.Length.equals,
                        "valueChanged" to
                            { target: Style?, _: Any?, newValue: Any? ->
                                val view: ViewBase? =
                                    ((target ?: jsCannotRead("viewRef")).viewRef
                                            ?: jsCannotRead("get"))
                                        .get()
                                if (jsTruthy(view)) {
                                    (view ?: jsCannotSet("effectivePaddingTop"))
                                        .effectivePaddingTop =
                                        (if (
                                            Core_ui_styling_style_properties.paddingTopProperty
                                                .isSet(target)
                                        )
                                            org.nativescript.kit.Length.toDevicePixels(
                                                newValue,
                                                0.0,
                                            )
                                        else 0.0)
                                    (target ?: jsCannotSet("paddingInternal"))
                                        .paddingInternal =
                                        (view ?: jsCannotRead("getEffectivePaddingShorthand"))
                                            .getEffectivePaddingShorthand()
                                } else {
                                    org.nativescript.kit.Trace.write(
                                        "${jsToStringThrowing(newValue)} not set to view's property because \".viewRef\" is cleared",
                                        org.nativescript.kit.Trace.categories.Style,
                                        org.nativescript.kit.Trace.messageType.warn,
                                    )
                                }
                            },
                        "valueConverter" to
                            { __p0: Any? ->
                                org.nativescript.kit.Length.parse(__p0)
                            },
                    )
                )
            Core_ui_styling_style_properties.paddingTopProperty.register(
                Style::class.java
            )
            paddingBottomProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "paddingBottom",
                        "cssName" to "padding-bottom",
                        "defaultValue" to org.nativescript.kit.CoreTypes.zeroLength,
                        "affectsLayout" to false,
                        "equalityComparer" to org.nativescript.kit.Length.equals,
                        "valueChanged" to
                            { target: Style?, _: Any?, newValue: Any? ->
                                val view: ViewBase? =
                                    ((target ?: jsCannotRead("viewRef")).viewRef
                                            ?: jsCannotRead("get"))
                                        .get()
                                if (jsTruthy(view)) {
                                    (view ?: jsCannotSet("effectivePaddingBottom"))
                                        .effectivePaddingBottom =
                                        (if (
                                            Core_ui_styling_style_properties.paddingBottomProperty
                                                .isSet(target)
                                        )
                                            org.nativescript.kit.Length.toDevicePixels(
                                                newValue,
                                                0.0,
                                            )
                                        else 0.0)
                                    (target ?: jsCannotSet("paddingInternal"))
                                        .paddingInternal =
                                        (view ?: jsCannotRead("getEffectivePaddingShorthand"))
                                            .getEffectivePaddingShorthand()
                                } else {
                                    org.nativescript.kit.Trace.write(
                                        "${jsToStringThrowing(newValue)} not set to view's property because \".viewRef\" is cleared",
                                        org.nativescript.kit.Trace.categories.Style,
                                        org.nativescript.kit.Trace.messageType.warn,
                                    )
                                }
                            },
                        "valueConverter" to
                            { __p0: Any? ->
                                org.nativescript.kit.Length.parse(__p0)
                            },
                    )
                )
            Core_ui_styling_style_properties.paddingBottomProperty.register(
                Style::class.java
            )
            gapProperty =
                ShorthandProperty(
                    jsObjectOf(
                        "name" to "gap",
                        "cssName" to "gap",
                        "getter" to
                            JSMethod { __this, _ ->
                                (fun(): Any? {
                                    if (
                                        org.nativescript.kit.Length.equals(
                                            jsGet(__this, "rowGap"),
                                            jsGet(__this, "columnGap"),
                                        )
                                    ) {
                                        return jsGet(__this, "rowGap")
                                    }
                                    return "${org.nativescript.kit.Length.convertToString(jsGet(__this, "rowGap"))} ${org.nativescript.kit.PercentLength.convertToString(jsGet(__this, "columnGap"))}"
                                })()
                            },
                        "converter" to Core_ui_styling_style_properties::convertToGaps,
                    )
                )
            Core_ui_styling_style_properties.gapProperty.register(Style::class.java)
            rowGapProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "rowGap",
                        "cssName" to "row-gap",
                        "defaultValue" to 0.0,
                        "affectsLayout" to false,
                        "equalityComparer" to org.nativescript.kit.Length.equals,
                        "valueConverter" to
                            { __p0: Any? ->
                                org.nativescript.kit.Length.parse(__p0)
                            },
                        "valueChanged" to
                            { target: Style?, _: Any?, newValue: Any? ->
                                val view: ViewBase? =
                                    ((target ?: jsCannotRead("viewRef")).viewRef
                                            ?: jsCannotRead("get"))
                                        .get()
                                if (jsTruthy(view)) {
                                    (view ?: jsCannotSet("effectiveRowGap"))
                                        .effectiveRowGap =
                                        org.nativescript.kit.Length.toDevicePixels(newValue, 0.0)
                                } else {
                                    org.nativescript.kit.Trace.write(
                                        "${jsToStringThrowing(newValue)} not set to view's property because \".viewRef\" is cleared",
                                        org.nativescript.kit.Trace.categories.Style,
                                        org.nativescript.kit.Trace.messageType.warn,
                                    )
                                }
                            },
                    )
                )
            Core_ui_styling_style_properties.rowGapProperty.register(
                Style::class.java
            )
            columnGapProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "columnGap",
                        "cssName" to "column-gap",
                        "defaultValue" to 0.0,
                        "affectsLayout" to false,
                        "equalityComparer" to org.nativescript.kit.Length.equals,
                        "valueConverter" to
                            { __p0: Any? ->
                                org.nativescript.kit.Length.parse(__p0)
                            },
                        "valueChanged" to
                            { target: Style?, _: Any?, newValue: Any? ->
                                val view: ViewBase? =
                                    ((target ?: jsCannotRead("viewRef")).viewRef
                                            ?: jsCannotRead("get"))
                                        .get()
                                if (jsTruthy(view)) {
                                    (view ?: jsCannotSet("effectiveColumnGap"))
                                        .effectiveColumnGap =
                                        org.nativescript.kit.Length.toDevicePixels(newValue, 0.0)
                                } else {
                                    org.nativescript.kit.Trace.write(
                                        "${jsToStringThrowing(newValue)} not set to view's property because \".viewRef\" is cleared",
                                        org.nativescript.kit.Trace.categories.Style,
                                        org.nativescript.kit.Trace.messageType.warn,
                                    )
                                }
                            },
                    )
                )
            Core_ui_styling_style_properties.columnGapProperty.register(
                Style::class.java
            )
            horizontalAlignmentProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "horizontalAlignment",
                        "cssName" to "horizontal-align",
                        "defaultValue" to
                            org.nativescript.kit.CoreTypes.HorizontalAlignment.stretch,
                        "affectsLayout" to false,
                        "valueConverter" to org.nativescript.kit.CoreTypes.HorizontalAlignment.parse,
                    )
                )
            Core_ui_styling_style_properties.horizontalAlignmentProperty.register(
                Style::class.java
            )
            verticalAlignmentProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "verticalAlignment",
                        "cssName" to "vertical-align",
                        "defaultValue" to
                            org.nativescript.kit.CoreTypes.VerticalAlignmentText.stretch,
                        "affectsLayout" to false,
                        "valueConverter" to
                            org.nativescript.kit.CoreTypes.VerticalAlignmentText.parse,
                    )
                )
            Core_ui_styling_style_properties.verticalAlignmentProperty.register(
                Style::class.java
            )
            rotateProperty =
                CssAnimationProperty(
                    jsObjectOf(
                        "name" to "rotate",
                        "cssName" to "rotate",
                        "defaultValue" to 0.0,
                        "valueConverter" to { __p0: String -> jsParseFloat(__p0) },
                    )
                )
            (Core_ui_styling_style_properties.rotateProperty.register
                ?: jsNotAFunction("rotateProperty.register"))(Style::class.java)
            rotateXProperty =
                CssAnimationProperty(
                    jsObjectOf(
                        "name" to "rotateX",
                        "cssName" to "rotatex",
                        "defaultValue" to 0.0,
                        "valueConverter" to { __p0: String -> jsParseFloat(__p0) },
                    )
                )
            (Core_ui_styling_style_properties.rotateXProperty.register
                ?: jsNotAFunction("rotateXProperty.register"))(Style::class.java)
            rotateYProperty =
                CssAnimationProperty(
                    jsObjectOf(
                        "name" to "rotateY",
                        "cssName" to "rotatey",
                        "defaultValue" to 0.0,
                        "valueConverter" to { __p0: String -> jsParseFloat(__p0) },
                    )
                )
            (Core_ui_styling_style_properties.rotateYProperty.register
                ?: jsNotAFunction("rotateYProperty.register"))(Style::class.java)
            perspectiveProperty =
                CssAnimationProperty(
                    jsObjectOf(
                        "name" to "perspective",
                        "cssName" to "perspective",
                        "defaultValue" to 1000.0,
                        "valueConverter" to { __p0: String -> jsParseFloat(__p0) },
                    )
                )
            (Core_ui_styling_style_properties.perspectiveProperty.register
                ?: jsNotAFunction("perspectiveProperty.register"))(Style::class.java)
            scaleXProperty =
                CssAnimationProperty(
                    jsObjectOf(
                        "name" to "scaleX",
                        "cssName" to "scaleX",
                        "defaultValue" to 1.0,
                        "valueConverter" to { __p0: String -> jsParseFloat(__p0) },
                    )
                )
            (Core_ui_styling_style_properties.scaleXProperty.register
                ?: jsNotAFunction("scaleXProperty.register"))(Style::class.java)
            scaleYProperty =
                CssAnimationProperty(
                    jsObjectOf(
                        "name" to "scaleY",
                        "cssName" to "scaleY",
                        "defaultValue" to 1.0,
                        "valueConverter" to { __p0: String -> jsParseFloat(__p0) },
                    )
                )
            (Core_ui_styling_style_properties.scaleYProperty.register
                ?: jsNotAFunction("scaleYProperty.register"))(Style::class.java)
            translateXProperty =
                CssAnimationProperty(
                    jsObjectOf(
                        "name" to "translateX",
                        "cssName" to "translateX",
                        "defaultValue" to 0.0,
                        "equalityComparer" to org.nativescript.kit.FixedLength.equals,
                        "valueConverter" to
                            { __p0: Any? ->
                                org.nativescript.kit.FixedLength.parse(__p0)
                            },
                    )
                )
            (Core_ui_styling_style_properties.translateXProperty.register
                ?: jsNotAFunction("translateXProperty.register"))(Style::class.java)
            translateYProperty =
                CssAnimationProperty(
                    jsObjectOf(
                        "name" to "translateY",
                        "cssName" to "translateY",
                        "defaultValue" to 0.0,
                        "equalityComparer" to org.nativescript.kit.FixedLength.equals,
                        "valueConverter" to
                            { __p0: Any? ->
                                org.nativescript.kit.FixedLength.parse(__p0)
                            },
                    )
                )
            (Core_ui_styling_style_properties.translateYProperty.register
                ?: jsNotAFunction("translateYProperty.register"))(Style::class.java)
            transformProperty =
                ShorthandProperty(
                    jsObjectOf(
                        "name" to "transform",
                        "cssName" to "transform",
                        "getter" to
                            JSMethod { __this, _ ->
                                (fun(): Any? {
                                    val scaleX: Double? =
                                        jsConvertedNumberOrNull(jsGet(__this, "scaleX"))
                                    val scaleY: Double? =
                                        jsConvertedNumberOrNull(jsGet(__this, "scaleY"))
                                    val translateX: Double? =
                                        jsConvertedNumberOrNull(jsGet(__this, "translateX"))
                                    val translateY: Double? =
                                        jsConvertedNumberOrNull(jsGet(__this, "translateY"))
                                    val rotate: Double? =
                                        jsConvertedNumberOrNull(jsGet(__this, "rotate"))
                                    val rotateX: Double? =
                                        jsConvertedNumberOrNull(jsGet(__this, "rotateX"))
                                    val rotateY: Double? =
                                        jsConvertedNumberOrNull(jsGet(__this, "rotateY"))
                                    var result: String = ""
                                    if (translateX != 0.0 || translateY != 0.0) {
                                        result +=
                                            "translate(${jsToString(translateX)}, ${jsToString(translateY)}) "
                                    }
                                    if (scaleX != 1.0 || scaleY != 1.0) {
                                        result +=
                                            "scale(${jsToString(scaleX)}, ${jsToString(scaleY)}) "
                                    }
                                    if (
                                        rotateX != 0.0 || rotateY != 0.0 || rotate != 0.0
                                    ) {
                                        result +=
                                            "rotate(${jsToString(rotateX)}, ${jsToString(rotateY)}, ${jsToString(rotate)}) "
                                        result += "rotate (${jsToString(rotate)})"
                                    }
                                    return jsTrim(result)
                                })()
                            },
                        "converter" to
                            { __v0: Any? ->
                                Core_ui_styling_style_properties.convertToTransform(
                                    (__v0 as? String)
                                )
                            },
                    )
                )
            Core_ui_styling_style_properties.transformProperty.register(
                Style::class.java
            )
            backgroundProperty =
                ShorthandProperty(
                    jsObjectOf(
                        "name" to "background",
                        "cssName" to "background",
                        "getter" to
                            JSMethod { __this, _ ->
                                (fun(): Any? {
                                    return "${jsToString(jsCast(jsGet(__this, "backgroundColor"), Color::class.java))} ${jsToStringThrowing(jsGet(__this, "backgroundImage"))} ${jsToString(jsConvertedStringOrNull(jsGet(__this, "backgroundRepeat")))} ${jsToString(jsConvertedStringOrNull(jsGet(__this, "backgroundPosition")))}"
                                })()
                            },
                        "converter" to
                            { __v0: Any? ->
                                Core_ui_styling_style_properties.convertToBackgrounds(
                                    (__v0 as? String)
                                )
                            },
                    )
                )
            Core_ui_styling_style_properties.backgroundProperty.register(
                Style::class.java
            )
            backgroundInternalProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "backgroundInternal",
                        "cssName" to "_backgroundInternal",
                        "defaultValue" to Background.default,
                    )
                )
            Core_ui_styling_style_properties.backgroundInternalProperty.register(
                Style::class.java
            )
            backgroundImageProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "backgroundImage",
                        "cssName" to "background-image",
                        "valueChanged" to
                            { target: Style?, _: Any?, newValue: Any? ->
                                (target ?: jsCannotSet("backgroundInternal"))
                                    .backgroundInternal =
                                    ((target ?: jsCannotRead("backgroundInternal"))
                                            .backgroundInternal ?: jsCannotRead("withImage"))
                                        .withImage(newValue)
                            },
                        "equalityComparer" to
                            (fun(value1: Any?, value2: Any?): Boolean {
                                if (
                                    (value1 is LinearGradient) && (value2 is LinearGradient)
                                ) {
                                    return LinearGradient.equals(
                                        jsCastCarried(value1, LinearGradient::class.java),
                                        jsCastCarried(value2, LinearGradient::class.java),
                                    )
                                } else {
                                    return jsStrictEquals(value1, value2)
                                }
                            }),
                        "valueConverter" to
                            { value: Any? ->
                                var value: Any? = value
                                if (jsTypeof(value) == "string") {
                                    val parsed: Any? =
                                        Core_css_parser.parseBackground(jsConvertedString(value))
                                    if (jsTruthy(parsed)) {
                                        value =
                                            (if (
                                                jsTypeof(jsGet(jsGet(parsed, "value"), "image")) ==
                                                    "object"
                                            )
                                                LinearGradient.parse(
                                                    jsGet(jsGet(parsed, "value"), "image")
                                                )
                                            else jsConvertedString(value))
                                    }
                                }
                                value
                            },
                    )
                )
            Core_ui_styling_style_properties.backgroundImageProperty.register(
                Style::class.java
            )
            backgroundColorProperty =
                CssAnimationProperty(
                    jsObjectOf(
                        "name" to "backgroundColor",
                        "cssName" to "background-color",
                        "valueChanged" to
                            { target: Style?, _: Color?, newValue: Color? ->
                                (target ?: jsCannotSet("backgroundInternal"))
                                    .backgroundInternal =
                                    ((target ?: jsCannotRead("backgroundInternal"))
                                            .backgroundInternal ?: jsCannotRead("withColor"))
                                        .withColor(newValue)
                            },
                        "equalityComparer" to
                            { __s0: Any?, __s1: Any? ->
                                ColorBase.equals(__s0, __s1)
                            },
                        "valueConverter" to
                            { value: Any? ->
                                Color(JSArray<Any?>(listOf<Any?>(value)))
                            },
                    )
                )
            (Core_ui_styling_style_properties.backgroundColorProperty.register
                ?: jsNotAFunction("backgroundColorProperty.register"))(Style::class.java)
            backgroundRepeatProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "backgroundRepeat",
                        "cssName" to "background-repeat",
                        "valueConverter" to org.nativescript.kit.CoreTypes.BackgroundRepeat.parse,
                        "valueChanged" to
                            { target: Style?, _: String?, newValue: Any? ->
                                (target ?: jsCannotSet("backgroundInternal"))
                                    .backgroundInternal =
                                    ((target ?: jsCannotRead("backgroundInternal"))
                                            .backgroundInternal ?: jsCannotRead("withRepeat"))
                                        .withRepeat(jsConvertedStringOrNull(newValue))
                            },
                    )
                )
            Core_ui_styling_style_properties.backgroundRepeatProperty.register(
                Style::class.java
            )
            backgroundSizeProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "backgroundSize",
                        "cssName" to "background-size",
                        "valueChanged" to
                            { target: Style?, _: String?, newValue: Any? ->
                                (target ?: jsCannotSet("backgroundInternal"))
                                    .backgroundInternal =
                                    ((target ?: jsCannotRead("backgroundInternal"))
                                            .backgroundInternal ?: jsCannotRead("withSize"))
                                        .withSize(jsConvertedStringOrNull(newValue))
                            },
                    )
                )
            Core_ui_styling_style_properties.backgroundSizeProperty.register(
                Style::class.java
            )
            backgroundPositionProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "backgroundPosition",
                        "cssName" to "background-position",
                        "valueChanged" to
                            { target: Style?, _: String?, newValue: Any? ->
                                (target ?: jsCannotSet("backgroundInternal"))
                                    .backgroundInternal =
                                    ((target ?: jsCannotRead("backgroundInternal"))
                                            .backgroundInternal ?: jsCannotRead("withPosition"))
                                        .withPosition(jsConvertedStringOrNull(newValue))
                            },
                    )
                )
            Core_ui_styling_style_properties.backgroundPositionProperty.register(
                Style::class.java
            )
            borderColorProperty =
                ShorthandProperty(
                    jsObjectOf(
                        "name" to "borderColor",
                        "cssName" to "border-color",
                        "getter" to
                            JSMethod { __this, _ ->
                                (fun(): Any? {
                                    if (
                                        ColorBase.equals(
                                            jsGet(__this, "borderTopColor"),
                                            jsGet(__this, "borderRightColor"),
                                        ) &&
                                            ColorBase.equals(
                                                jsGet(__this, "borderTopColor"),
                                                jsGet(__this, "borderBottomColor"),
                                            ) &&
                                            ColorBase.equals(
                                                jsGet(__this, "borderTopColor"),
                                                jsGet(__this, "borderLeftColor"),
                                            )
                                    ) {
                                        return jsGet(__this, "borderTopColor")
                                    } else {
                                        return "${jsToString(jsCast(jsGet(__this, "borderTopColor"), Color::class.java))} ${jsToString(jsCast(jsGet(__this, "borderRightColor"), Color::class.java))} ${jsToString(jsCast(jsGet(__this, "borderBottomColor"), Color::class.java))} ${jsToString(jsCast(jsGet(__this, "borderLeftColor"), Color::class.java))}"
                                    }
                                })()
                            },
                        "converter" to
                            fun(value: Any?): JSArray<Pair<CssProperty, Color>> {
                                var value: Any? = value
                                if (
                                    jsTypeof(value) == "string" &&
                                        jsTrim(
                                            ((jsConvertedString(value) ?: jsCannotRead("trim"))
                                                ?: jsCannotRead("trim"))
                                        ) == ""
                                ) {
                                    value =
                                        Core_ui_core_properties_property_shared.unsetValue
                                }
                                if (jsTypeof(value) == "string") {
                                    val colors: Any? =
                                        Core_ui_styling_style_properties
                                            .parseBorderColorPositioning(jsConvertedString(value))
                                    return jsAs<JSArray<Pair<CssProperty, Color>>>(
                                        jsArrayOf<Pair<Any?, Any?>>(
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .borderTopColorProperty,
                                                    Color(
                                                        JSArray<Any?>(
                                                            listOf<Any?>(jsGet(colors, "top"))
                                                        )
                                                    ),
                                                )
                                            ),
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .borderRightColorProperty,
                                                    Color(
                                                        JSArray<Any?>(
                                                            listOf<Any?>(jsGet(colors, "right"))
                                                        )
                                                    ),
                                                )
                                            ),
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .borderBottomColorProperty,
                                                    Color(
                                                        JSArray<Any?>(
                                                            listOf<Any?>(jsGet(colors, "bottom"))
                                                        )
                                                    ),
                                                )
                                            ),
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .borderLeftColorProperty,
                                                    Color(
                                                        JSArray<Any?>(
                                                            listOf<Any?>(jsGet(colors, "left"))
                                                        )
                                                    ),
                                                )
                                            ),
                                        )
                                    )
                                } else {
                                    return jsAs<JSArray<Pair<CssProperty, Color>>>(
                                        jsArrayOf<Pair<Any?, Any?>>(
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .borderTopColorProperty,
                                                    jsCastCarried(value, Color::class.java),
                                                )
                                            ),
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .borderRightColorProperty,
                                                    jsCastCarried(value, Color::class.java),
                                                )
                                            ),
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .borderBottomColorProperty,
                                                    jsCastCarried(value, Color::class.java),
                                                )
                                            ),
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .borderLeftColorProperty,
                                                    jsCastCarried(value, Color::class.java),
                                                )
                                            ),
                                        )
                                    )
                                }
                            },
                    )
                )
            Core_ui_styling_style_properties.borderColorProperty.register(
                Style::class.java
            )
            borderTopColorProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "borderTopColor",
                        "cssName" to "border-top-color",
                        "valueChanged" to
                            { target: Style?, _: Color?, newValue: Color? ->
                                (target ?: jsCannotSet("backgroundInternal"))
                                    .backgroundInternal =
                                    ((target ?: jsCannotRead("backgroundInternal"))
                                            .backgroundInternal
                                            ?: jsCannotRead("withBorderTopColor"))
                                        .withBorderTopColor(newValue)
                            },
                        "equalityComparer" to
                            { __s0: Any?, __s1: Any? ->
                                ColorBase.equals(__s0, __s1)
                            },
                        "valueConverter" to
                            { value: Any? ->
                                Color(JSArray<Any?>(listOf<Any?>(value)))
                            },
                    )
                )
            Core_ui_styling_style_properties.borderTopColorProperty.register(
                Style::class.java
            )
            borderRightColorProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "borderRightColor",
                        "cssName" to "border-right-color",
                        "valueChanged" to
                            { target: Style?, _: Color?, newValue: Color? ->
                                (target ?: jsCannotSet("backgroundInternal"))
                                    .backgroundInternal =
                                    ((target ?: jsCannotRead("backgroundInternal"))
                                            .backgroundInternal
                                            ?: jsCannotRead("withBorderRightColor"))
                                        .withBorderRightColor(newValue)
                            },
                        "equalityComparer" to
                            { __s0: Any?, __s1: Any? ->
                                ColorBase.equals(__s0, __s1)
                            },
                        "valueConverter" to
                            { value: Any? ->
                                Color(JSArray<Any?>(listOf<Any?>(value)))
                            },
                    )
                )
            Core_ui_styling_style_properties.borderRightColorProperty.register(
                Style::class.java
            )
            borderBottomColorProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "borderBottomColor",
                        "cssName" to "border-bottom-color",
                        "valueChanged" to
                            { target: Style?, _: Color?, newValue: Color? ->
                                (target ?: jsCannotSet("backgroundInternal"))
                                    .backgroundInternal =
                                    ((target ?: jsCannotRead("backgroundInternal"))
                                            .backgroundInternal
                                            ?: jsCannotRead("withBorderBottomColor"))
                                        .withBorderBottomColor(newValue)
                            },
                        "equalityComparer" to
                            { __s0: Any?, __s1: Any? ->
                                ColorBase.equals(__s0, __s1)
                            },
                        "valueConverter" to
                            { value: Any? ->
                                Color(JSArray<Any?>(listOf<Any?>(value)))
                            },
                    )
                )
            Core_ui_styling_style_properties.borderBottomColorProperty.register(
                Style::class.java
            )
            borderLeftColorProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "borderLeftColor",
                        "cssName" to "border-left-color",
                        "valueChanged" to
                            { target: Style?, _: Color?, newValue: Color? ->
                                (target ?: jsCannotSet("backgroundInternal"))
                                    .backgroundInternal =
                                    ((target ?: jsCannotRead("backgroundInternal"))
                                            .backgroundInternal
                                            ?: jsCannotRead("withBorderLeftColor"))
                                        .withBorderLeftColor(newValue)
                            },
                        "equalityComparer" to
                            { __s0: Any?, __s1: Any? ->
                                ColorBase.equals(__s0, __s1)
                            },
                        "valueConverter" to
                            { value: Any? ->
                                Color(JSArray<Any?>(listOf<Any?>(value)))
                            },
                    )
                )
            Core_ui_styling_style_properties.borderLeftColorProperty.register(
                Style::class.java
            )
            borderWidthProperty =
                ShorthandProperty(
                    jsObjectOf(
                        "name" to "borderWidth",
                        "cssName" to "border-width",
                        "getter" to
                            JSMethod { __this, _ ->
                                (fun(): Any? {
                                    if (
                                        org.nativescript.kit.Length.equals(
                                            jsGet(__this, "borderTopWidth"),
                                            jsGet(__this, "borderRightWidth"),
                                        ) &&
                                            org.nativescript.kit.Length.equals(
                                                jsGet(__this, "borderTopWidth"),
                                                jsGet(__this, "borderBottomWidth"),
                                            ) &&
                                            org.nativescript.kit.Length.equals(
                                                jsGet(__this, "borderTopWidth"),
                                                jsGet(__this, "borderLeftWidth"),
                                            )
                                    ) {
                                        return jsGet(__this, "borderTopWidth")
                                    } else {
                                        return "${org.nativescript.kit.Length.convertToString(jsGet(__this, "borderTopWidth"))} ${org.nativescript.kit.Length.convertToString(jsGet(__this, "borderRightWidth"))} ${org.nativescript.kit.Length.convertToString(jsGet(__this, "borderBottomWidth"))} ${org.nativescript.kit.Length.convertToString(jsGet(__this, "borderLeftWidth"))}"
                                    }
                                })()
                            },
                        "converter" to
                            fun(value: Any?): JSArray<Pair<CssProperty, Any?>> {
                                if (
                                    jsTypeof(value) == "string" && !jsStrictEquals(value, "auto")
                                ) {
                                    val borderWidths: Any? =
                                        Core_ui_styling_style_properties.parseShorthandPositioning(
                                            jsConvertedString(value)
                                        )
                                    return jsAs<JSArray<Pair<CssProperty, Any?>>>(
                                        jsArrayOf<Pair<Any?, Any?>>(
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .borderTopWidthProperty,
                                                    org.nativescript.kit.Length.parse(
                                                        jsGet(borderWidths, "top")
                                                    ),
                                                )
                                            ),
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .borderRightWidthProperty,
                                                    org.nativescript.kit.Length.parse(
                                                        jsGet(borderWidths, "right")
                                                    ),
                                                )
                                            ),
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .borderBottomWidthProperty,
                                                    org.nativescript.kit.Length.parse(
                                                        jsGet(borderWidths, "bottom")
                                                    ),
                                                )
                                            ),
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .borderLeftWidthProperty,
                                                    org.nativescript.kit.Length.parse(
                                                        jsGet(borderWidths, "left")
                                                    ),
                                                )
                                            ),
                                        )
                                    )
                                } else {
                                    return jsAs<JSArray<Pair<CssProperty, Any?>>>(
                                        jsArrayOf<Pair<Any?, Any?>>(
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .borderTopWidthProperty,
                                                    value,
                                                )
                                            ),
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .borderRightWidthProperty,
                                                    value,
                                                )
                                            ),
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .borderBottomWidthProperty,
                                                    value,
                                                )
                                            ),
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .borderLeftWidthProperty,
                                                    value,
                                                )
                                            ),
                                        )
                                    )
                                }
                            },
                    )
                )
            Core_ui_styling_style_properties.borderWidthProperty.register(
                Style::class.java
            )
            borderTopWidthProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "borderTopWidth",
                        "cssName" to "border-top-width",
                        "defaultValue" to org.nativescript.kit.CoreTypes.zeroLength,
                        "affectsLayout" to false,
                        "equalityComparer" to org.nativescript.kit.Length.equals,
                        "valueChanged" to
                            { target: Style?, _: Any?, newValue: Any? ->
                                val value: Double =
                                    org.nativescript.kit.Length.toDevicePixels(newValue, 0.0)
                                if (
                                    !Core_ui_styling_style_properties.isNonNegativeFiniteNumber(
                                        value
                                    )
                                ) {
                                    throw JSException(
                                        JSError(
                                            "border-top-width should be Non-Negative Finite number. Value: ${js(value)}"
                                        )
                                    )
                                }
                                val view: ViewBase? =
                                    ((target ?: jsCannotRead("viewRef")).viewRef
                                            ?: jsCannotRead("get"))
                                        .get()
                                if (jsTruthy(view)) {
                                    (view ?: jsCannotSet("effectiveBorderTopWidth"))
                                        .effectiveBorderTopWidth = value
                                } else {
                                    org.nativescript.kit.Trace.write(
                                        "${jsToStringThrowing(newValue)} not set to view's property because \".viewRef\" is cleared",
                                        org.nativescript.kit.Trace.categories.Style,
                                        org.nativescript.kit.Trace.messageType.warn,
                                    )
                                }
                                (target ?: jsCannotSet("backgroundInternal"))
                                    .backgroundInternal =
                                    ((target ?: jsCannotRead("backgroundInternal"))
                                            .backgroundInternal
                                            ?: jsCannotRead("withBorderTopWidth"))
                                        .withBorderTopWidth(value)
                            },
                        "valueConverter" to
                            { __p0: Any? ->
                                org.nativescript.kit.Length.parse(__p0)
                            },
                    )
                )
            Core_ui_styling_style_properties.borderTopWidthProperty.register(
                Style::class.java
            )
            borderRightWidthProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "borderRightWidth",
                        "cssName" to "border-right-width",
                        "defaultValue" to org.nativescript.kit.CoreTypes.zeroLength,
                        "affectsLayout" to false,
                        "equalityComparer" to org.nativescript.kit.Length.equals,
                        "valueChanged" to
                            { target: Style?, _: Any?, newValue: Any? ->
                                val value: Double =
                                    org.nativescript.kit.Length.toDevicePixels(newValue, 0.0)
                                if (
                                    !Core_ui_styling_style_properties.isNonNegativeFiniteNumber(
                                        value
                                    )
                                ) {
                                    throw JSException(
                                        JSError(
                                            "border-right-width should be Non-Negative Finite number. Value: ${js(value)}"
                                        )
                                    )
                                }
                                val view: ViewBase? =
                                    ((target ?: jsCannotRead("viewRef")).viewRef
                                            ?: jsCannotRead("get"))
                                        .get()
                                if (jsTruthy(view)) {
                                    (view ?: jsCannotSet("effectiveBorderRightWidth"))
                                        .effectiveBorderRightWidth = value
                                } else {
                                    org.nativescript.kit.Trace.write(
                                        "${jsToStringThrowing(newValue)} not set to view's property because \".viewRef\" is cleared",
                                        org.nativescript.kit.Trace.categories.Style,
                                        org.nativescript.kit.Trace.messageType.warn,
                                    )
                                }
                                (target ?: jsCannotSet("backgroundInternal"))
                                    .backgroundInternal =
                                    ((target ?: jsCannotRead("backgroundInternal"))
                                            .backgroundInternal
                                            ?: jsCannotRead("withBorderRightWidth"))
                                        .withBorderRightWidth(value)
                            },
                        "valueConverter" to
                            { __p0: Any? ->
                                org.nativescript.kit.Length.parse(__p0)
                            },
                    )
                )
            Core_ui_styling_style_properties.borderRightWidthProperty.register(
                Style::class.java
            )
            borderBottomWidthProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "borderBottomWidth",
                        "cssName" to "border-bottom-width",
                        "defaultValue" to org.nativescript.kit.CoreTypes.zeroLength,
                        "affectsLayout" to false,
                        "equalityComparer" to org.nativescript.kit.Length.equals,
                        "valueChanged" to
                            { target: Style?, _: Any?, newValue: Any? ->
                                val value: Double =
                                    org.nativescript.kit.Length.toDevicePixels(newValue, 0.0)
                                if (
                                    !Core_ui_styling_style_properties.isNonNegativeFiniteNumber(
                                        value
                                    )
                                ) {
                                    throw JSException(
                                        JSError(
                                            "border-bottom-width should be Non-Negative Finite number. Value: ${js(value)}"
                                        )
                                    )
                                }
                                val view: ViewBase? =
                                    ((target ?: jsCannotRead("viewRef")).viewRef
                                            ?: jsCannotRead("get"))
                                        .get()
                                if (jsTruthy(view)) {
                                    (view
                                            ?: jsCannotSet("effectiveBorderBottomWidth"))
                                        .effectiveBorderBottomWidth = value
                                } else {
                                    org.nativescript.kit.Trace.write(
                                        "${jsToStringThrowing(newValue)} not set to view's property because \".viewRef\" is cleared",
                                        org.nativescript.kit.Trace.categories.Style,
                                        org.nativescript.kit.Trace.messageType.warn,
                                    )
                                }
                                (target ?: jsCannotSet("backgroundInternal"))
                                    .backgroundInternal =
                                    ((target ?: jsCannotRead("backgroundInternal"))
                                            .backgroundInternal
                                            ?: jsCannotRead("withBorderBottomWidth"))
                                        .withBorderBottomWidth(value)
                            },
                        "valueConverter" to
                            { __p0: Any? ->
                                org.nativescript.kit.Length.parse(__p0)
                            },
                    )
                )
            Core_ui_styling_style_properties.borderBottomWidthProperty.register(
                Style::class.java
            )
            borderLeftWidthProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "borderLeftWidth",
                        "cssName" to "border-left-width",
                        "defaultValue" to org.nativescript.kit.CoreTypes.zeroLength,
                        "affectsLayout" to false,
                        "equalityComparer" to org.nativescript.kit.Length.equals,
                        "valueChanged" to
                            { target: Style?, _: Any?, newValue: Any? ->
                                val value: Double =
                                    org.nativescript.kit.Length.toDevicePixels(newValue, 0.0)
                                if (
                                    !Core_ui_styling_style_properties.isNonNegativeFiniteNumber(
                                        value
                                    )
                                ) {
                                    throw JSException(
                                        JSError(
                                            "border-left-width should be Non-Negative Finite number. Value: ${js(value)}"
                                        )
                                    )
                                }
                                val view: ViewBase? =
                                    ((target ?: jsCannotRead("viewRef")).viewRef
                                            ?: jsCannotRead("get"))
                                        .get()
                                if (jsTruthy(view)) {
                                    (view ?: jsCannotSet("effectiveBorderLeftWidth"))
                                        .effectiveBorderLeftWidth = value
                                } else {
                                    org.nativescript.kit.Trace.write(
                                        "${jsToStringThrowing(newValue)} not set to view's property because \".viewRef\" is cleared",
                                        org.nativescript.kit.Trace.categories.Style,
                                        org.nativescript.kit.Trace.messageType.warn,
                                    )
                                }
                                (target ?: jsCannotSet("backgroundInternal"))
                                    .backgroundInternal =
                                    ((target ?: jsCannotRead("backgroundInternal"))
                                            .backgroundInternal
                                            ?: jsCannotRead("withBorderLeftWidth"))
                                        .withBorderLeftWidth(value)
                            },
                        "valueConverter" to
                            { __p0: Any? ->
                                org.nativescript.kit.Length.parse(__p0)
                            },
                    )
                )
            Core_ui_styling_style_properties.borderLeftWidthProperty.register(
                Style::class.java
            )
            borderRadiusProperty =
                ShorthandProperty(
                    jsObjectOf(
                        "name" to "borderRadius",
                        "cssName" to "border-radius",
                        "getter" to
                            JSMethod { __this, _ ->
                                (fun(): Any? {
                                    if (
                                        org.nativescript.kit.Length.equals(
                                            jsGet(__this, "borderTopLeftRadius"),
                                            jsGet(__this, "borderTopRightRadius"),
                                        ) &&
                                            org.nativescript.kit.Length.equals(
                                                jsGet(__this, "borderTopLeftRadius"),
                                                jsGet(__this, "borderBottomRightRadius"),
                                            ) &&
                                            org.nativescript.kit.Length.equals(
                                                jsGet(__this, "borderTopLeftRadius"),
                                                jsGet(__this, "borderBottomLeftRadius"),
                                            )
                                    ) {
                                        return jsGet(__this, "borderTopLeftRadius")
                                    }
                                    return "${org.nativescript.kit.Length.convertToString(jsGet(__this, "borderTopLeftRadius"))} ${org.nativescript.kit.Length.convertToString(jsGet(__this, "borderTopRightRadius"))} ${org.nativescript.kit.Length.convertToString(jsGet(__this, "borderBottomRightRadius"))} ${org.nativescript.kit.Length.convertToString(jsGet(__this, "borderBottomLeftRadius"))}"
                                })()
                            },
                        "converter" to
                            fun(value: Any?): JSArray<Pair<CssProperty, Any?>> {
                                if (jsTypeof(value) == "string") {
                                    val borderRadius: Any? =
                                        Core_ui_styling_style_properties.parseShorthandPositioning(
                                            jsConvertedString(value)
                                        )
                                    return jsAs<JSArray<Pair<CssProperty, Any?>>>(
                                        jsArrayOf<Pair<Any?, Any?>>(
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .borderTopLeftRadiusProperty,
                                                    org.nativescript.kit.Length.parse(
                                                        jsGet(borderRadius, "top")
                                                    ),
                                                )
                                            ),
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .borderTopRightRadiusProperty,
                                                    org.nativescript.kit.Length.parse(
                                                        jsGet(borderRadius, "right")
                                                    ),
                                                )
                                            ),
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .borderBottomRightRadiusProperty,
                                                    org.nativescript.kit.Length.parse(
                                                        jsGet(borderRadius, "bottom")
                                                    ),
                                                )
                                            ),
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .borderBottomLeftRadiusProperty,
                                                    org.nativescript.kit.Length.parse(
                                                        jsGet(borderRadius, "left")
                                                    ),
                                                )
                                            ),
                                        )
                                    )
                                } else {
                                    return jsAs<JSArray<Pair<CssProperty, Any?>>>(
                                        jsArrayOf<Pair<Any?, Any?>>(
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .borderTopLeftRadiusProperty,
                                                    value,
                                                )
                                            ),
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .borderTopRightRadiusProperty,
                                                    value,
                                                )
                                            ),
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .borderBottomRightRadiusProperty,
                                                    value,
                                                )
                                            ),
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .borderBottomLeftRadiusProperty,
                                                    value,
                                                )
                                            ),
                                        )
                                    )
                                }
                            },
                    )
                )
            Core_ui_styling_style_properties.borderRadiusProperty.register(
                Style::class.java
            )
            borderTopLeftRadiusProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "borderTopLeftRadius",
                        "cssName" to "border-top-left-radius",
                        "defaultValue" to 0.0,
                        "affectsLayout" to false,
                        "valueChanged" to
                            { target: Style?, _: Any?, newValue: Any? ->
                                val value: Double =
                                    org.nativescript.kit.Length.toDevicePixels(newValue, 0.0)
                                if (
                                    !Core_ui_styling_style_properties.isNonNegativeFiniteNumber(
                                        value
                                    )
                                ) {
                                    throw JSException(
                                        JSError(
                                            "border-top-left-radius should be Non-Negative Finite number. Value: ${js(value)}"
                                        )
                                    )
                                }
                                (target ?: jsCannotSet("backgroundInternal"))
                                    .backgroundInternal =
                                    ((target ?: jsCannotRead("backgroundInternal"))
                                            .backgroundInternal
                                            ?: jsCannotRead("withBorderTopLeftRadius"))
                                        .withBorderTopLeftRadius(value)
                            },
                        "valueConverter" to
                            { __p0: Any? ->
                                org.nativescript.kit.Length.parse(__p0)
                            },
                        "equalityComparer" to org.nativescript.kit.Length.equals,
                    )
                )
            Core_ui_styling_style_properties.borderTopLeftRadiusProperty.register(
                Style::class.java
            )
            borderTopRightRadiusProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "borderTopRightRadius",
                        "cssName" to "border-top-right-radius",
                        "defaultValue" to 0.0,
                        "affectsLayout" to false,
                        "valueChanged" to
                            { target: Style?, _: Any?, newValue: Any? ->
                                val value: Double =
                                    org.nativescript.kit.Length.toDevicePixels(newValue, 0.0)
                                if (
                                    !Core_ui_styling_style_properties.isNonNegativeFiniteNumber(
                                        value
                                    )
                                ) {
                                    throw JSException(
                                        JSError(
                                            "border-top-right-radius should be Non-Negative Finite number. Value: ${js(value)}"
                                        )
                                    )
                                }
                                (target ?: jsCannotSet("backgroundInternal"))
                                    .backgroundInternal =
                                    ((target ?: jsCannotRead("backgroundInternal"))
                                            .backgroundInternal
                                            ?: jsCannotRead("withBorderTopRightRadius"))
                                        .withBorderTopRightRadius(value)
                            },
                        "valueConverter" to
                            { __p0: Any? ->
                                org.nativescript.kit.Length.parse(__p0)
                            },
                        "equalityComparer" to org.nativescript.kit.Length.equals,
                    )
                )
            Core_ui_styling_style_properties.borderTopRightRadiusProperty.register(
                Style::class.java
            )
            borderBottomRightRadiusProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "borderBottomRightRadius",
                        "cssName" to "border-bottom-right-radius",
                        "defaultValue" to 0.0,
                        "affectsLayout" to false,
                        "valueChanged" to
                            { target: Style?, _: Any?, newValue: Any? ->
                                val value: Double =
                                    org.nativescript.kit.Length.toDevicePixels(newValue, 0.0)
                                if (
                                    !Core_ui_styling_style_properties.isNonNegativeFiniteNumber(
                                        value
                                    )
                                ) {
                                    throw JSException(
                                        JSError(
                                            "border-bottom-right-radius should be Non-Negative Finite number. Value: ${js(value)}"
                                        )
                                    )
                                }
                                (target ?: jsCannotSet("backgroundInternal"))
                                    .backgroundInternal =
                                    ((target ?: jsCannotRead("backgroundInternal"))
                                            .backgroundInternal
                                            ?: jsCannotRead("withBorderBottomRightRadius"))
                                        .withBorderBottomRightRadius(value)
                            },
                        "valueConverter" to
                            { __p0: Any? ->
                                org.nativescript.kit.Length.parse(__p0)
                            },
                        "equalityComparer" to org.nativescript.kit.Length.equals,
                    )
                )
            Core_ui_styling_style_properties.borderBottomRightRadiusProperty.register(
                Style::class.java
            )
            borderBottomLeftRadiusProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "borderBottomLeftRadius",
                        "cssName" to "border-bottom-left-radius",
                        "defaultValue" to 0.0,
                        "affectsLayout" to false,
                        "valueChanged" to
                            { target: Style?, _: Any?, newValue: Any? ->
                                val value: Double =
                                    org.nativescript.kit.Length.toDevicePixels(newValue, 0.0)
                                if (
                                    !Core_ui_styling_style_properties.isNonNegativeFiniteNumber(
                                        value
                                    )
                                ) {
                                    throw JSException(
                                        JSError(
                                            "border-bottom-left-radius should be Non-Negative Finite number. Value: ${js(value)}"
                                        )
                                    )
                                }
                                (target ?: jsCannotSet("backgroundInternal"))
                                    .backgroundInternal =
                                    ((target ?: jsCannotRead("backgroundInternal"))
                                            .backgroundInternal
                                            ?: jsCannotRead("withBorderBottomLeftRadius"))
                                        .withBorderBottomLeftRadius(value)
                            },
                        "valueConverter" to
                            { __p0: Any? ->
                                org.nativescript.kit.Length.parse(__p0)
                            },
                        "equalityComparer" to org.nativescript.kit.Length.equals,
                    )
                )
            Core_ui_styling_style_properties.borderBottomLeftRadiusProperty.register(
                Style::class.java
            )
            cornerShapeProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "cornerShape",
                        "cssName" to "corner-shape",
                        "defaultValue" to org.nativescript.kit.CoreTypes.CornerShape.round,
                        "valueConverter" to org.nativescript.kit.CoreTypes.CornerShape.parse,
                        "valueChanged" to
                            { target: Style?, _: String?, newValue: Any? ->
                                (target ?: jsCannotSet("backgroundInternal"))
                                    .backgroundInternal =
                                    ((target ?: jsCannotRead("backgroundInternal"))
                                            .backgroundInternal ?: jsCannotRead("withCornerShape"))
                                        .withCornerShape(jsConvertedStringOrNull(newValue))
                            },
                    )
                )
            Core_ui_styling_style_properties.cornerShapeProperty.register(
                Style::class.java
            )
            boxShadowProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "boxShadow",
                        "cssName" to "box-shadow",
                        "valueChanged" to
                            { target: Style?, _: JSArray<Any?>?, newValue: JSArray<Any?>? ->
                                (target ?: jsCannotSet("backgroundInternal"))
                                    .backgroundInternal =
                                    ((target ?: jsCannotRead("backgroundInternal"))
                                            .backgroundInternal ?: jsCannotRead("withBoxShadows"))
                                        .withBoxShadows(
                                            jsAs<JSArray<Any?>?>(
                                                (if (jsTruthy(newValue?.length))
                                                    (newValue ?: jsCannotRead("map")).map({ v: Any?
                                                        ->
                                                        Object_inset_offsetX_offsetY_blurRadius_spreadRadius_color_(
                                                            inset =
                                                                (jsConvertedBooleanOrNull(
                                                                    jsGet(v, "inset")
                                                                ) ?: false),
                                                            offsetX =
                                                                org.nativescript.kit.Length
                                                                    .toDevicePixels(
                                                                        jsGet(v, "offsetX"),
                                                                        0.0,
                                                                    ),
                                                            offsetY =
                                                                org.nativescript.kit.Length
                                                                    .toDevicePixels(
                                                                        jsGet(v, "offsetY"),
                                                                        0.0,
                                                                    ),
                                                            blurRadius =
                                                                org.nativescript.kit.Length
                                                                    .toDevicePixels(
                                                                        jsGet(v, "blurRadius"),
                                                                        0.0,
                                                                    ),
                                                            spreadRadius =
                                                                org.nativescript.kit.Length
                                                                    .toDevicePixels(
                                                                        jsGet(v, "spreadRadius"),
                                                                        0.0,
                                                                    ),
                                                            color =
                                                                jsCastCarried(
                                                                    jsGet(v, "color"),
                                                                    Color::class.java,
                                                                ),
                                                        )
                                                    })
                                                else null)
                                            )
                                        )
                            },
                        "valueConverter" to
                            { value: Any? ->
                                val values: JSArray<String>? =
                                    Core_ui_styling_css_utils.parseCSSCommaSeparatedListOfValues(
                                        jsConvertedStringOrNull(value)
                                    )
                                val result: JSArray<Any?> = JSArray<Any?>()
                                var i: Double =
                                    (values ?: jsCannotRead("length")).length - 1.0
                                while (i >= 0.0) {
                                    val shadowVal: Any? =
                                        Core_ui_styling_css_shadow.parseCSSShadow(
                                            (values ?: jsCannotRead(js(i))).element(i)
                                        )
                                    if (jsTruthy(shadowVal)) {
                                        result.push(shadowVal)
                                    }
                                    i -= 1.0
                                }
                                result
                            },
                    )
                )
            Core_ui_styling_style_properties.boxShadowProperty.register(
                Style::class.java
            )
            clipPathProperty =
                CssProperty(
                    kotlin.run {
                        val __o_1 = JSObject()
                        __o_1["name"] = "clipPath"
                        __o_1["cssName"] = "clip-path"
                        __o_1["valueChanged"] = { target: Style?, _: Any?, newValue: Any? ->
                            (target ?: jsCannotSet("backgroundInternal"))
                                .backgroundInternal =
                                ((target ?: jsCannotRead("backgroundInternal")).backgroundInternal
                                        ?: jsCannotRead("withClipPath"))
                                    .withClipPath(newValue)
                        }
                        __o_1["equalityComparer"] = fn39@{ value1: Any?, value2: Any? ->
                            if (
                                (value1 is ClipPathFunction) && (value2 is ClipPathFunction)
                            ) {
                                return@fn39 ClipPathFunction.equals(
                                    jsCastCarried(value1, ClipPathFunction::class.java),
                                    jsCastCarried(value2, ClipPathFunction::class.java),
                                )
                            }
                            jsStrictEquals(value1, value2)
                        }
                        __o_1["valueConverter"] = fn40@{ value: Any? ->
                            if (jsTypeof(value) == "string") {
                                return@fn40 Core_ui_styling_style_properties
                                    .parseClipPath(jsConvertedString(value))
                            }
                            jsCastCarried(value, ClipPathFunction::class.java)
                        }
                        __o_1
                    }
                )
            Core_ui_styling_style_properties.clipPathProperty.register(
                Style::class.java
            )
            directionProperty =
                InheritedCssProperty(
                    jsObjectOf(
                        "defaultValue" to jsNull,
                        "name" to "direction",
                        "cssName" to "direction",
                        "affectsLayout" to false,
                    )
                )
            Core_ui_styling_style_properties.directionProperty.register(
                Style::class.java
            )
            zIndexProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "zIndex",
                        "cssName" to "z-index",
                        "valueConverter" to
                            { value: Any? ->
                                val newValue: Double = jsParseFloat(jsToString(value))
                                if (newValue.isNaN()) {
                                    throw JSException(
                                        JSError("Invalid value: ${js(newValue)}")
                                    )
                                }
                                newValue
                            },
                    )
                )
            Core_ui_styling_style_properties.zIndexProperty.register(
                Style::class.java
            )
            opacityProperty =
                CssAnimationProperty(
                    jsObjectOf(
                        "name" to "opacity",
                        "cssName" to "opacity",
                        "defaultValue" to 1.0,
                        "valueConverter" to
                            { value: Any? ->
                                val newValue: Double = jsParseFloat(jsToString(value))
                                if (
                                    !Core_ui_styling_style_properties.isNonNegativeFiniteNumber(
                                        newValue
                                    ) || newValue > 1.0
                                ) {
                                    throw JSException(
                                        JSError(
                                            "Opacity should be between [0, 1]. Value: ${js(newValue)}"
                                        )
                                    )
                                }
                                newValue
                            },
                    )
                )
            (Core_ui_styling_style_properties.opacityProperty.register
                ?: jsNotAFunction("opacityProperty.register"))(Style::class.java)
            colorProperty =
                InheritedCssProperty(
                    jsObjectOf(
                        "name" to "color",
                        "cssName" to "color",
                        "equalityComparer" to
                            { __s0: Any?, __s1: Any? ->
                                ColorBase.equals(__s0, __s1)
                            },
                        "valueConverter" to
                            { v: Any? ->
                                Color(JSArray<Any?>(listOf<Any?>(v)))
                            },
                    )
                )
            Core_ui_styling_style_properties.colorProperty.register(Style::class.java)
            fontInternalProperty =
                CssProperty(jsObjectOf("name" to "fontInternal", "cssName" to "_fontInternal"))
            Core_ui_styling_style_properties.fontInternalProperty.register(
                Style::class.java
            )
            fontFamilyProperty =
                InheritedCssProperty(
                    jsObjectOf(
                        "name" to "fontFamily",
                        "cssName" to "font-family",
                        "affectsLayout" to false,
                        "valueChanged" to
                            { target: Style?, _: String?, newValue: String? ->
                                val currentFont: Font__font_android? = kotlin.run {
                                    val __v_1 =
                                        (target ?: jsCannotRead("fontInternal")).fontInternal
                                    if (jsTruthy(__v_1)) __v_1 else Font__font_android.default
                                }
                                if (
                                    (currentFont ?: jsCannotRead("fontFamily")).fontFamily !=
                                        newValue
                                ) {
                                    val newFont: Font__font_android? =
                                        ((currentFont ?: jsCannotRead("withFontFamily"))
                                            .withFontFamily(newValue) as Font__font_android)
                                    (target ?: jsCannotSet("fontInternal"))
                                        .fontInternal =
                                        jsCast(
                                            (if (Font.equals(Font__font_android.default, newFont))
                                                Core_ui_core_properties_property_shared.unsetValue
                                            else newFont),
                                            Font__font_android::class.java,
                                        )
                                }
                            },
                    )
                )
            Core_ui_styling_style_properties.fontFamilyProperty.register(
                Style::class.java
            )
            fontScaleInternalProperty =
                InheritedCssProperty(
                    jsObjectOf(
                        "name" to "fontScaleInternal",
                        "cssName" to "_fontScaleInternal",
                        "defaultValue" to 1.0,
                        "valueConverter" to
                            { v: Any? ->
                                jsParseFloat(jsToString(v))
                            },
                    )
                )
            Core_ui_styling_style_properties.fontScaleInternalProperty.register(
                Style::class.java
            )
            fontSizeProperty =
                InheritedCssProperty(
                    jsObjectOf(
                        "name" to "fontSize",
                        "cssName" to "font-size",
                        "affectsLayout" to false,
                        "valueChanged" to
                            kotlin.run {
                                val __f = fn46@{ target: Style?, _: Double, newValue: Double ->
                                    if (
                                        jsStrictEquals(
                                            jsGet(
                                                ((target ?: jsCannotRead("viewRef")).viewRef
                                                    ?: jsCannotRead("handleFontSize")),
                                                "handleFontSize",
                                            ),
                                            true,
                                        )
                                    ) {
                                        return@fn46
                                    }
                                    val currentFont: Font__font_android? =
                                        kotlin.run {
                                            val __v_2 =
                                                (target ?: jsCannotRead("fontInternal"))
                                                    .fontInternal
                                            if (jsTruthy(__v_2)) __v_2
                                            else Font__font_android.default
                                        }
                                    if (
                                        (currentFont ?: jsCannotRead("fontSize")).fontSize !=
                                            newValue
                                    ) {
                                        val newFont: Font__font_android? =
                                            ((currentFont ?: jsCannotRead("withFontSize"))
                                                .withFontSize(newValue) as Font__font_android)
                                        (target ?: jsCannotSet("fontInternal"))
                                            .fontInternal =
                                            jsCast(
                                                (if (
                                                    Font.equals(Font__font_android.default, newFont)
                                                )
                                                    Core_ui_core_properties_property_shared
                                                        .unsetValue
                                                else newFont),
                                                Font__font_android::class.java,
                                            )
                                    }
                                };
                                { __u0: Any?, __u1: Any?, __u2: Any? ->
                                    __f(
                                        jsCast(__u0, Style::class.java),
                                        jsConvertedNumberOrZero(__u1),
                                        jsConvertedNumberOrZero(__u2),
                                    )
                                    Unit
                                }
                            },
                        "valueConverter" to
                            { __v0: Any? ->
                                Core_ui_styling_style_properties.parseFontSize((__v0 as? String))
                            },
                    )
                )
            Core_ui_styling_style_properties.fontSizeProperty.register(
                Style::class.java
            )
            fontStyleProperty =
                InheritedCssProperty(
                    jsObjectOf(
                        "name" to "fontStyle",
                        "cssName" to "font-style",
                        "affectsLayout" to false,
                        "defaultValue" to org.nativescript.kit.FontStyle.NORMAL,
                        "valueConverter" to org.nativescript.kit.FontStyle.parse,
                        "valueChanged" to
                            { target: Style?, _: Any?, newValue: Any? ->
                                val currentFont: Font__font_android? = kotlin.run {
                                    val __v_3 =
                                        (target ?: jsCannotRead("fontInternal")).fontInternal
                                    if (jsTruthy(__v_3)) __v_3 else Font__font_android.default
                                }
                                if (
                                    !jsStrictEquals(
                                        (currentFont ?: jsCannotRead("fontStyle")).fontStyle,
                                        newValue,
                                    )
                                ) {
                                    val newFont: Font__font_android? =
                                        ((currentFont ?: jsCannotRead("withFontStyle"))
                                            .withFontStyle(jsConvertedStringOrNull(newValue))
                                            as Font__font_android)
                                    (target ?: jsCannotSet("fontInternal"))
                                        .fontInternal =
                                        jsCast(
                                            (if (Font.equals(Font__font_android.default, newFont))
                                                Core_ui_core_properties_property_shared.unsetValue
                                            else newFont),
                                            Font__font_android::class.java,
                                        )
                                }
                            },
                    )
                )
            Core_ui_styling_style_properties.fontStyleProperty.register(
                Style::class.java
            )
            fontWeightProperty =
                InheritedCssProperty(
                    jsObjectOf(
                        "name" to "fontWeight",
                        "cssName" to "font-weight",
                        "affectsLayout" to false,
                        "defaultValue" to org.nativescript.kit.FontWeight.NORMAL,
                        "valueConverter" to org.nativescript.kit.FontWeight.parse,
                        "valueChanged" to
                            { target: Style?, _: Any?, newValue: Any? ->
                                val currentFont: Font__font_android? = kotlin.run {
                                    val __v_4 =
                                        (target ?: jsCannotRead("fontInternal")).fontInternal
                                    if (jsTruthy(__v_4)) __v_4 else Font__font_android.default
                                }
                                if (
                                    !jsStrictEquals(
                                        (currentFont ?: jsCannotRead("fontWeight")).fontWeight,
                                        newValue,
                                    )
                                ) {
                                    val newFont: Font__font_android? =
                                        ((currentFont ?: jsCannotRead("withFontWeight"))
                                            .withFontWeight(newValue) as Font__font_android)
                                    (target ?: jsCannotSet("fontInternal"))
                                        .fontInternal =
                                        jsCast(
                                            (if (Font.equals(Font__font_android.default, newFont))
                                                Core_ui_core_properties_property_shared.unsetValue
                                            else newFont),
                                            Font__font_android::class.java,
                                        )
                                }
                            },
                    )
                )
            Core_ui_styling_style_properties.fontWeightProperty.register(
                Style::class.java
            )
            fontProperty =
                ShorthandProperty(
                    jsObjectOf(
                        "name" to "font",
                        "cssName" to "font",
                        "getter" to
                            JSMethod { __this, _ ->
                                (fun(): Any? {
                                    return "${jsToStringThrowing(jsGet(__this, "fontStyle"))} ${jsToStringThrowing(jsGet(__this, "fontWeight"))} ${jsToString(jsConvertedNumberOrNull(jsGet(__this, "fontSize")))} ${jsToString(jsConvertedStringOrNull(jsGet(__this, "fontFamily")))}"
                                })()
                            },
                        "converter" to
                            fun(value: String?): JSArray<Pair<InheritedCssProperty, Any?>> {
                                if (
                                    jsStrictEquals(
                                        value,
                                        Core_ui_core_properties_property_shared.unsetValue,
                                    )
                                ) {
                                    return jsAs<
                                        JSArray<Pair<InheritedCssProperty, Any?>>
                                    >(
                                        jsArrayOf<Pair<Any?, Any?>>(
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .fontStyleProperty,
                                                    Core_ui_core_properties_property_shared
                                                        .unsetValue,
                                                )
                                            ),
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .fontWeightProperty,
                                                    Core_ui_core_properties_property_shared
                                                        .unsetValue,
                                                )
                                            ),
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .fontSizeProperty,
                                                    Core_ui_core_properties_property_shared
                                                        .unsetValue,
                                                )
                                            ),
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .fontFamilyProperty,
                                                    Core_ui_core_properties_property_shared
                                                        .unsetValue,
                                                )
                                            ),
                                        )
                                    )
                                } else {
                                    val font: Any? =
                                        Core_ui_styling_font_common.parseFont(value)
                                    val fontSize: Double =
                                        Core_ui_styling_style_properties.parseFontSize(
                                            jsConvertedStringOrNull(jsGet(font, "fontSize"))
                                        )
                                    return jsAs<
                                        JSArray<Pair<InheritedCssProperty, Any?>>
                                    >(
                                        jsArrayOf<Pair<Any?, Any?>>(
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .fontStyleProperty,
                                                    jsGet(font, "fontStyle"),
                                                )
                                            ),
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .fontWeightProperty,
                                                    jsGet(font, "fontWeight"),
                                                )
                                            ),
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .fontSizeProperty,
                                                    fontSize,
                                                )
                                            ),
                                            jsUnchecked<Pair<Any?, Any?>>(
                                                Pair(
                                                    Core_ui_styling_style_properties
                                                        .fontFamilyProperty,
                                                    jsGet(font, "fontFamily"),
                                                )
                                            ),
                                        )
                                    )
                                }
                            },
                    )
                )
            Core_ui_styling_style_properties.fontProperty.register(Style::class.java)
            fontVariationSettingsProperty =
                InheritedCssProperty(
                    jsObjectOf(
                        "name" to "fontVariationSettings",
                        "cssName" to "font-variation-settings",
                        "affectsLayout" to false,
                        "valueChanged" to
                            { target: Style?, _: JSArray<Any?>?, newValue: JSArray<Any?>? ->
                                val currentFont: Font__font_android? = kotlin.run {
                                    val __v_5 =
                                        (target ?: jsCannotRead("fontInternal")).fontInternal
                                    if (jsTruthy(__v_5)) __v_5 else Font__font_android.default
                                }
                                if (
                                    (currentFont ?: jsCannotRead("fontVariationSettings"))
                                        .fontVariationSettings !== newValue
                                ) {
                                    val newFont: Font__font_android? =
                                        ((currentFont ?: jsCannotRead("withFontVariationSettings"))
                                            .withFontVariationSettings(newValue)
                                            as Font__font_android)
                                    (target ?: jsCannotSet("fontInternal"))
                                        .fontInternal =
                                        jsCast(
                                            (if (Font.equals(Font__font_android.default, newFont))
                                                Core_ui_core_properties_property_shared.unsetValue
                                            else newFont),
                                            Font__font_android::class.java,
                                        )
                                }
                            },
                        "valueConverter" to
                            { value: Any? ->
                                (jsUnlessNullish(
                                    org.nativescript.kit.FontVariationSettings.parse(
                                        jsConvertedStringOrNull(value)
                                    )
                                ) {
                                    jsArrayFrom(it) { it }
                                } ?: JSArray<Any?>())
                            },
                    )
                )
            Core_ui_styling_style_properties.fontVariationSettingsProperty.register(
                Style::class.java
            )
            visibilityProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "visibility",
                        "cssName" to "visibility",
                        "defaultValue" to org.nativescript.kit.CoreTypes.Visibility.visible,
                        "affectsLayout" to false,
                        "valueConverter" to org.nativescript.kit.CoreTypes.Visibility.parse,
                        "valueChanged" to
                            { target: Style?, _: String?, newValue: String? ->
                                val view: ViewBase? =
                                    ((target ?: jsCannotRead("viewRef")).viewRef
                                            ?: jsCannotRead("get"))
                                        .get()
                                if (jsTruthy(view)) {
                                    (view ?: jsCannotSet("isCollapsed")).isCollapsed =
                                        newValue ==
                                            org.nativescript.kit.CoreTypes.Visibility.collapse
                                } else {
                                    org.nativescript.kit.Trace.write(
                                        "${jsToString((newValue ?: "undefined"))} not set to view's property because \".viewRef\" is cleared",
                                        org.nativescript.kit.Trace.categories.Style,
                                        org.nativescript.kit.Trace.messageType.warn,
                                    )
                                }
                            },
                    )
                )
            Core_ui_styling_style_properties.visibilityProperty.register(
                Style::class.java
            )
            androidElevationProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "androidElevation",
                        "cssName" to "android-elevation",
                        "valueConverter" to { __p0: String -> jsParseFloat(__p0) },
                    )
                )
            Core_ui_styling_style_properties.androidElevationProperty.register(
                Style::class.java
            )
            androidDynamicElevationOffsetProperty =
                CssProperty(
                    jsObjectOf(
                        "name" to "androidDynamicElevationOffset",
                        "cssName" to "android-dynamic-elevation-offset",
                        "valueConverter" to { __p0: String -> jsParseFloat(__p0) },
                    )
                )
            Core_ui_styling_style_properties.androidDynamicElevationOffsetProperty
                .register(Style::class.java)
        } catch (__e: Throwable) {
            jsReportThrown(__e)
        }
    }
}
