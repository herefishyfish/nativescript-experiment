// Generated from @nativescript/core by tools/kit: edit core, not this file.
package org.nativescript.kit

import androidx.annotation.AnyThread

@AnyThread
open class ColorBase : JSStringConvertible, JSExpando, JSKeysMade {
    var jsMadeBits0: Long = 0L

    fun jsMadeNote0(bit: Long, key: String) {
        if ((jsMadeBits0 and bit) == 0L) {
            jsMadeBits0 = jsMadeBits0 or bit
            jsMadeNote(this, key)
        }
    }

    override var jsMade: MutableList<String>? = null
    @get:JvmName("__get__argb")
    @set:JvmName("__set__argb")
    var _argb: Double? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 0, "_argb")
        }

    @get:JvmName("__get__name")
    @set:JvmName("__set__name")
    var _name: String? = null
        set(value) {
            field = value
            jsMadeNote0(1L shl 1, "_name")
        }

    constructor(args: JSArray<Any?>) {
        if (args.length == 1.0) {
            val arg: Any? = args.element(0.0)
            if (arg is String) {
                val len = arg.length
                if (len > 0 && arg[0] == '#' && (len == 4 || len == 5 || len == 7 || len == 9)) {
                    this._argb = parseHexArgbFast(arg)
                } else {
                    val lowered: String = arg.lowercase()
                    if (
                        Core_color_color_utils.isRgbOrRgba(lowered) &&
                            !Core_color_color_utils.isModernRgbOrHsl(lowered)
                    ) {
                        this._argb = Core_color_color_utils.argbFromRgbOrRgba(lowered)
                    } else if (
                        Core_color_color_utils.isHslOrHsla(lowered) &&
                            !Core_color_color_utils.isModernRgbOrHsl(lowered)
                    ) {
                        this._argb = Core_color_color_utils.argbFromHslOrHsla(lowered)
                    } else if (Core_color_color_utils.isHsvOrHsva(lowered)) {
                        this._argb = Core_color_color_utils.argbFromHsvOrHsva(lowered)
                    } else if (Core_color_known_colors.isKnownName(lowered)) {
                        val argb: Double? = Core_color_known_colors.getKnownColor(lowered)
                        this._name = arg
                        this._argb = argb
                    } else if (Core_color_color_utils.isCssColorMixExpression(lowered)) {
                        val argb: Double? = ColorMix.argbFromColorMix(lowered)
                        if (argb == null) {
                            throw JSException(JSError("Invalid color: $arg"))
                        }
                        this._argb = argb
                    } else if (
                        Core_color_color_utils.isCssColorFunction(lowered) ||
                            Core_color_color_utils.isRgbOrRgba(lowered) ||
                            Core_color_color_utils.isHslOrHsla(lowered)
                    ) {
                        val argb: Double? = Core_color_color_utils.argbFromCssColor(lowered)
                        if (argb == null) {
                            throw JSException(JSError("Invalid color: $arg"))
                        }
                        this._argb = jsShiftRightUnsigned(argb, 0.0)
                    } else {
                        throw JSException(JSError("Invalid color: $arg"))
                    }
                }
            } else if (arg is Double) {
                this._argb = (arg.toLong() and 0xFFFFFFFFL).toDouble()
            } else if (arg is ColorBase && arg._argb != null) {
                this._argb = (arg._argb!!.toLong() and 0xFFFFFFFFL).toDouble()
            } else if (Core_utils_types.isNumber(arg)) {
                this._argb = jsShiftRightUnsigned(jsConvertedNumber(arg), 0.0)
            } else if ((jsTruthy(arg) && jsTruthy(jsGet(arg, "_argb")))) {
                this._argb = jsShiftRightUnsignedThrowing(jsGet(arg, "_argb"), 0.0)
            } else {
                throw JSException(JSError("Expected 1 or 4 constructor parameters."))
            }
        } else if (args.length >= 4.0) {
            val a: Any? = args.element(0.0)
            kotlin.run switch1@{
                val __switch1: Any? = args.element(4.0)
                val __start1 =
                    when {
                        jsStrictEquals(__switch1, "hsl") -> 0
                        jsStrictEquals(__switch1, "hsv") -> 1
                        else -> 2
                    }
                if (__start1 <= 0) {
                    kotlin.run {
                        val __d_1: Object_r_g_b =
                            (Core_color_color_utils.hslToRgb(
                                jsConvertedNumberOrZero(args.element(1.0)),
                                jsConvertedNumberOrZero(args.element(2.0)),
                                jsConvertedNumberOrZero(args.element(3.0)),
                            ) ?: jsObjectRequired())
                        val r: Double = __d_1.r
                        val g: Double = __d_1.g
                        val b: Double = __d_1.b
                        this._argb =
                            (jsBitAndThrowing(a, 255.0)) * 16777216.0 +
                                (jsBitAnd(r, 255.0)) * 65536.0 +
                                (jsBitAnd(g, 255.0)) * 256.0 +
                                (jsBitAnd(b, 255.0)) * 1.0
                        return@switch1
                    }
                }
                if (__start1 <= 1) {
                    kotlin.run {
                        val __d_2: Object_r_g_b =
                            (Core_color_color_utils.hsvToRgb(
                                jsConvertedNumberOrZero(args.element(1.0)),
                                jsConvertedNumberOrZero(args.element(2.0)),
                                jsConvertedNumberOrZero(args.element(3.0)),
                            ) ?: jsObjectRequired())
                        val r: Double = __d_2.r
                        val g: Double = __d_2.g
                        val b: Double = __d_2.b
                        this._argb =
                            (jsBitAndThrowing(a, 255.0)) * 16777216.0 +
                                (jsBitAnd(r, 255.0)) * 65536.0 +
                                (jsBitAnd(g, 255.0)) * 256.0 +
                                (jsBitAnd(b, 255.0)) * 1.0
                        return@switch1
                    }
                }
                if (__start1 <= 2) {
                    this._argb =
                        (jsBitAndThrowing(a, 255.0)) * 16777216.0 +
                            (jsBitAndThrowing(args.element(1.0), 255.0)) * 65536.0 +
                            (jsBitAndThrowing(args.element(2.0), 255.0)) * 256.0 +
                            (jsBitAndThrowing(args.element(3.0), 255.0)) * 1.0
                }
            }
        } else {
            throw JSException(JSError("Expected 1 or 4 constructor parameters."))
        }
    }

    open val a: Double
        get() {
            return jsBitAnd(((this._argb ?: Double.NaN) / 16777216.0), 255.0)
        }

    open val r: Double
        get() {
            return jsBitAnd(((this._argb ?: Double.NaN) / 65536.0), 255.0)
        }

    open val g: Double
        get() {
            return jsBitAnd(((this._argb ?: Double.NaN) / 256.0), 255.0)
        }

    open val b: Double
        get() {
            return jsBitAnd(((this._argb ?: Double.NaN) / 1.0), 255.0)
        }

    open val argb: Double
        get() {
            return ((this._argb ?: Double.NaN) ?: Double.NaN)
        }

    open val hex: String
        get() {
            var result: String =
                "#" +
                    jsSlice(
                        jsUpperCase(
                            ("000000" +
                                jsNumberToString(
                                    (jsBitAnd((this._argb ?: Double.NaN), 16777215.0)),
                                    16.0,
                                ))
                        ),
                        -6.0,
                    )
            if (this.a != 255.0) {
                return (kotlin.run {
                    result += jsSlice(("00" + jsUpperCase(jsNumberToString(this.a, 16.0))), -2.0)
                    result
                })
            }
            return result
        }

    open val name: String
        get() {
            return ((this._name ?: "undefined") ?: "undefined")
        }

    open val ios: Any?
        get() {
            return null
        }

    open val android: Double
        get() {
            return Double.NaN
        }

    open fun _argbFromString(hex: String?): Double {
        return Core_color_color_utils.argbFromString(hex)
    }

    private fun hexNibble(c: Char): Int = when (c) {
        in '0'..'9' -> c - '0'
        in 'a'..'f' -> c - 'a' + 10
        in 'A'..'F' -> c - 'A' + 10
        else -> -1
    }

    private fun parseHexArgbFast(hex: String): Double {
        val len = hex.length
        when (len) {
            7 -> {
                val r1 = hexNibble(hex[1]); val r2 = hexNibble(hex[2])
                val g1 = hexNibble(hex[3]); val g2 = hexNibble(hex[4])
                val b1 = hexNibble(hex[5]); val b2 = hexNibble(hex[6])
                if ((r1 or r2 or g1 or g2 or b1 or b2) >= 0) {
                    val v = (0xFFL shl 24) or ((r1 shl 4 or r2).toLong() shl 16) or ((g1 shl 4 or g2).toLong() shl 8) or (b1 shl 4 or b2).toLong()
                    return v.toDouble()
                }
            }
            9 -> {
                val r1 = hexNibble(hex[1]); val r2 = hexNibble(hex[2])
                val g1 = hexNibble(hex[3]); val g2 = hexNibble(hex[4])
                val b1 = hexNibble(hex[5]); val b2 = hexNibble(hex[6])
                val a1 = hexNibble(hex[7]); val a2 = hexNibble(hex[8])
                if ((r1 or r2 or g1 or g2 or b1 or b2 or a1 or a2) >= 0) {
                    val v = ((a1 shl 4 or a2).toLong() shl 24) or ((r1 shl 4 or r2).toLong() shl 16) or ((g1 shl 4 or g2).toLong() shl 8) or (b1 shl 4 or b2).toLong()
                    return v.toDouble()
                }
            }
            4 -> {
                val r = hexNibble(hex[1]); val g = hexNibble(hex[2]); val b = hexNibble(hex[3])
                if ((r or g or b) >= 0) {
                    val v = (0xFFL shl 24) or (((r shl 4) or r).toLong() shl 16) or (((g shl 4) or g).toLong() shl 8) or ((b shl 4) or b).toLong()
                    return v.toDouble()
                }
            }
            5 -> {
                val r = hexNibble(hex[1]); val g = hexNibble(hex[2]); val b = hexNibble(hex[3]); val a = hexNibble(hex[4])
                if ((r or g or b or a) >= 0) {
                    val v = (((a shl 4) or a).toLong() shl 24) or (((r shl 4) or r).toLong() shl 16) or (((g shl 4) or g).toLong() shl 8) or ((b shl 4) or b).toLong()
                    return v.toDouble()
                }
            }
        }
        return this._argbFromString(hex)
    }

    override fun equals(other: Any?): Boolean {
        if (other is ColorBase) return this._argb == other._argb
        if (!jsTruthy(other)) return false
        return this.argb == jsConvertedNumberOrNull(jsGet(other, "argb"))
    }

    override fun toString(): String {
        return this.hex
    }

    /** return true if brightness < 128 */
    open fun isDark(): Boolean {
        return this.getBrightness() < 128.0
    }

    /** return true if brightness >= 128 */
    open fun isLight(): Boolean {
        return !this.isDark()
    }

    /** return the [brightness](http://www.w3.org/TR/AERT#color-contrast) */
    open fun getBrightness(): Double {
        return (this.r * 299.0 + this.g * 587.0 + this.b * 114.0) / 1000.0
    }

    /**
     * return the [luminance](http://www.w3.org/TR/2008/REC-WCAG20-20081211/#relativeluminancedef)
     */
    open fun getLuminance(): Double {
        val R: Any?
        val G: Any?
        val B: Any?
        val RsRGB: Double = this.r / 255.0
        val GsRGB: Double = this.g / 255.0
        val BsRGB: Double = this.b / 255.0
        if (RsRGB <= 0.03928) {
            R = RsRGB / 12.92
        } else {
            R = jsPow((RsRGB + 0.055) / 1.055, 2.4)
        }
        if (GsRGB <= 0.03928) {
            G = GsRGB / 12.92
        } else {
            G = jsPow((GsRGB + 0.055) / 1.055, 2.4)
        }
        if (BsRGB <= 0.03928) {
            B = BsRGB / 12.92
        } else {
            B = jsPow((BsRGB + 0.055) / 1.055, 2.4)
        }
        return jsMultiplyThrowing(0.2126, R) +
            jsMultiplyThrowing(0.7152, G) +
            jsMultiplyThrowing(0.0722, B)
    }

    /**
     * Return this color (as a new Color instance) with the provided alpha
     *
     * @param alpha (between 0 and 255)
     */
    open fun setAlpha(a: Double): ColorBase? {
        return ColorBase(JSArray<Any?>(listOf<Any?>(a, this.r, this.g, this.b)))
    }

    /** return the hsl representation of the color */
    open fun toHsl(): Object_a_h_s_l? {
        return Object_a_h_s_l(
            a = this.a,
            h = (Core_color_color_utils.rgbToHsl(this.r, this.g, this.b) ?: jsObjectRequired()).h,
            s = (Core_color_color_utils.rgbToHsl(this.r, this.g, this.b) ?: jsObjectRequired()).s,
            l = (Core_color_color_utils.rgbToHsl(this.r, this.g, this.b) ?: jsObjectRequired()).l,
            jsOrder = listOf("h", "s", "l", "a"),
        )
    }

    /**
     * return the [CSS hsl](https://www.w3schools.com/Css/css_colors_hsl.asp) representation of the
     * color
     */
    open fun toHslString(): String {
        val hsl: Object_h_s_l? = Core_color_color_utils.rgbToHsl(this.r, this.g, this.b)
        val h: Double = jsRound((hsl ?: jsCannotRead("h")).h)
        val s: Double = jsRound((hsl ?: jsCannotRead("s")).s)
        val l: Double = jsRound((hsl ?: jsCannotRead("l")).l)
        val a: Double = this.a
        return (if (a == 255.0) "hsl(" + js(h) + ", " + js(s) + "%, " + js(l) + "%)"
        else
            "hsla(" +
                js(h) +
                ", " +
                js(s) +
                "%, " +
                js(l) +
                "%, " +
                jsToFixed((a / 255.0), 2.0) +
                ")")
    }

    /** return the hsv representation of the color */
    open fun toHsv(): Object_a_h_s_v? {
        return Object_a_h_s_v(
            a = this.a,
            h = (Core_color_color_utils.rgbToHsv(this.r, this.g, this.b) ?: jsObjectRequired()).h,
            s = (Core_color_color_utils.rgbToHsv(this.r, this.g, this.b) ?: jsObjectRequired()).s,
            v = (Core_color_color_utils.rgbToHsv(this.r, this.g, this.b) ?: jsObjectRequired()).v,
            jsOrder = listOf("h", "s", "v", "a"),
        )
    }

    /**
     * return the [CSS hsv](https://www.w3schools.com/Css/css_colors_rgb.asp) representation of the
     * color
     */
    open fun toHsvString(): String {
        val hsv: Object_h_s_v? = Core_color_color_utils.rgbToHsv(this.r, this.g, this.b)
        val h: Double = jsRound((hsv ?: jsCannotRead("h")).h * 360.0)
        val s: Double = jsRound((hsv ?: jsCannotRead("s")).s * 100.0)
        val v: Double = jsRound((hsv ?: jsCannotRead("v")).v * 100.0)
        val a: Double = this.a
        return (if (a == 255.0) "hsv(" + js(h) + ", " + js(s) + "%, " + js(v) + "%)"
        else
            "hsva(" +
                js(h) +
                ", " +
                js(s) +
                "%, " +
                js(v) +
                "%, " +
                jsToFixed((a / 255.0), 2.0) +
                ")")
    }

    /**
     * return the [CSS rgb](https://www.w3schools.com/Css/css_colors_rgb.asp) representation of the
     * color
     */
    open fun toRgbString(): String {
        val a: Double = this.a
        return (if (a == 1.0)
            "rgb(" +
                js(jsRound(this.r)) +
                ", " +
                js(jsRound(this.g)) +
                ", " +
                js(jsRound(this.b)) +
                ")"
        else
            "rgba(" +
                js(jsRound(this.r)) +
                ", " +
                js(jsRound(this.g)) +
                ", " +
                js(jsRound(this.b)) +
                ", " +
                jsToFixed((a / 255.0), 2.0) +
                ")")
    }

    /**
     * Desaturate the color a given amount, from 0 to 100. Providing 100 will is the same as calling
     * greyscale.
     *
     * @param amount (between 0 and 100)
     */
    open fun desaturate(amount: Double): ColorBase? {
        var amount: Double = amount
        amount =
            (if (amount == 0.0) 0.0
            else
                kotlin.run {
                    val __v_1 = amount
                    if (jsTruthy(__v_1)) __v_1 else 10.0
                })
        val hsl: Object_h_s_l? = Core_color_color_utils.rgbToHsl(this.r, this.g, this.b)
        return ColorBase.fromHSL(
            this.a,
            (hsl ?: jsCannotRead("h")).h,
            jsMathMin(100.0, jsMathMax(0.0, (hsl ?: jsCannotRead("s")).s - amount)),
            (hsl ?: jsCannotRead("l")).l,
        )
    }

    /**
     * Saturate the color a given amount, from 0 to 100.
     *
     * @param amount (between 0 and 100)
     */
    open fun saturate(amount: Double): ColorBase? {
        var amount: Double = amount
        amount =
            (if (amount == 0.0) 0.0
            else
                kotlin.run {
                    val __v_1 = amount
                    if (jsTruthy(__v_1)) __v_1 else 10.0
                })
        val hsl: Object_h_s_l? = Core_color_color_utils.rgbToHsl(this.r, this.g, this.b)
        return ColorBase.fromHSL(
            this.a,
            (hsl ?: jsCannotRead("h")).h,
            jsMathMin(100.0, jsMathMax(0.0, (hsl ?: jsCannotRead("s")).s + amount)),
            (hsl ?: jsCannotRead("l")).l,
        )
    }

    /** Completely desaturates a color into greyscale. Same as calling desaturate(100). */
    open fun greyscale(): ColorBase? {
        return this.desaturate(100.0)
    }

    /**
     * Lighten the color a given amount, from 0 to 100. Providing 100 will always return white.
     *
     * @param amount (between 0 and 100)
     */
    open fun lighten(amount: Double): ColorBase? {
        var amount: Double = amount
        amount =
            (if (amount == 0.0) 0.0
            else
                kotlin.run {
                    val __v_1 = amount
                    if (jsTruthy(__v_1)) __v_1 else 10.0
                })
        val hsl: Object_h_s_l? = Core_color_color_utils.rgbToHsl(this.r, this.g, this.b)
        return ColorBase.fromHSL(
            this.a,
            (hsl ?: jsCannotRead("h")).h,
            (hsl ?: jsCannotRead("s")).s,
            jsMathMin(100.0, jsMathMax(0.0, (hsl ?: jsCannotRead("l")).l + amount)),
        )
    }

    /**
     * Brighten the color a given amount, from 0 to 100.
     *
     * @param amount (between 0 and 100)
     */
    open fun brighten(amount: Double): ColorBase? {
        var amount: Double = amount
        amount =
            (if (amount == 0.0) 0.0
            else
                kotlin.run {
                    val __v_1 = amount
                    if (jsTruthy(__v_1)) __v_1 else 10.0
                })
        val r: Double =
            jsMathMax(0.0, jsMathMin(255.0, this.r - jsRound(255.0 * -((amount / 100.0)))))
        val g: Double =
            jsMathMax(0.0, jsMathMin(255.0, this.g - jsRound(255.0 * -((amount / 100.0)))))
        val b: Double =
            jsMathMax(0.0, jsMathMin(255.0, this.b - jsRound(255.0 * -((amount / 100.0)))))
        return ColorBase(JSArray<Any?>(listOf<Any?>(this.a, r, g, b)))
    }

    /**
     * Darken the color a given amount, from 0 to 100. Providing 100 will always return black.
     *
     * @param amount (between 0 and 100)
     */
    open fun darken(amount: Double): ColorBase? {
        var amount: Double = amount
        amount =
            (if (amount == 0.0) 0.0
            else
                kotlin.run {
                    val __v_1 = amount
                    if (jsTruthy(__v_1)) __v_1 else 10.0
                })
        val hsl: Object_h_s_l? = Core_color_color_utils.rgbToHsl(this.r, this.g, this.b)
        return ColorBase.fromHSL(
            this.a,
            (hsl ?: jsCannotRead("h")).h,
            (hsl ?: jsCannotRead("s")).s,
            jsMathMin(100.0, jsMathMax(0.0, (hsl ?: jsCannotRead("l")).l - amount)),
        )
    }

    /**
     * Spin the hue a given amount, from -360 to 360. Calling with 0, 360, or -360 will do nothing
     * (since it sets the hue back to what it was before).
     *
     * @param amount (between -360 and 360)
     */
    open fun spin(amount: Double): ColorBase? {
        val hsl: Object_a_h_s_l? = this.toHsl()
        val hue: Double = ((hsl ?: jsCannotRead("h")).h + amount) % 360.0
        (hsl ?: jsCannotSet("h")).h = (if (hue < 0.0) 360.0 + hue else hue)
        return ColorBase.fromHSL(
            this.a,
            (hsl ?: jsCannotRead("h")).h,
            (hsl ?: jsCannotRead("s")).s,
            (hsl ?: jsCannotRead("l")).l,
        )
    }

    /** returns the color complement */
    open fun complement(): ColorBase? {
        val hsl: Object_a_h_s_l? = this.toHsl()
        (hsl ?: jsCannotSet("h")).h = ((hsl ?: jsCannotRead("h")).h + 180.0) % 360.0
        return ColorBase.fromHSL(
            this.a,
            (hsl ?: jsCannotRead("h")).h,
            (hsl ?: jsCannotRead("s")).s,
            (hsl ?: jsCannotRead("l")).l,
        )
    }

    override var jsExpando: JSObject? = null
    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(4).also { __k ->
                if ((jsMadeBits0 and (1L shl 0)) != 0L) __k.add("_argb")
                if ((jsMadeBits0 and (1L shl 1)) != 0L) __k.add("_name")
            }

    override val jsKeys: List<String>
        get() = jsMadeKeys(jsMade, jsDeclaredKeys + (jsExpando?.jsKeys ?: listOf()))

    override val jsClassName: String?
        get() = "ColorBase"

    override fun jsGet(key: String): Any? =
        when (key) {
            "_argb" -> if ((jsMadeBits0 and (1L shl 0)) != 0L) this._argb else null
            "_name" -> if ((jsMadeBits0 and (1L shl 1)) != 0L) this._name else null
            "a" -> this.a
            "r" -> this.r
            "g" -> this.g
            "b" -> this.b
            "argb" -> this.argb
            "hex" -> this.hex
            "name" -> this.name
            "ios" -> this.ios
            "android" -> this.android
            "_argbFromString" ->
                jsFunction { __a ->
                    this._argbFromString(jsConvertedStringOrNull(__a.getOrNull(0)))
                }
            "equals" -> jsFunction { __a -> this.equals(__a.getOrNull(0)) }
            "isDark" -> jsFunction { this.isDark() }
            "isLight" -> jsFunction { this.isLight() }
            "getBrightness" -> jsFunction { this.getBrightness() }
            "getLuminance" -> jsFunction { this.getLuminance() }
            "setAlpha" ->
                jsFunction { __a -> this.setAlpha(jsConvertedNumberOrZero(__a.getOrNull(0))) }
            "toHsl" -> jsFunction { this.toHsl() }
            "toHslString" -> jsFunction { this.toHslString() }
            "toHsv" -> jsFunction { this.toHsv() }
            "toHsvString" -> jsFunction { this.toHsvString() }
            "toRgbString" -> jsFunction { this.toRgbString() }
            "desaturate" ->
                jsFunction { __a -> this.desaturate(jsConvertedNumberOrZero(__a.getOrNull(0))) }
            "saturate" ->
                jsFunction { __a -> this.saturate(jsConvertedNumberOrZero(__a.getOrNull(0))) }
            "greyscale" -> jsFunction { this.greyscale() }
            "lighten" ->
                jsFunction { __a -> this.lighten(jsConvertedNumberOrZero(__a.getOrNull(0))) }
            "brighten" ->
                jsFunction { __a -> this.brighten(jsConvertedNumberOrZero(__a.getOrNull(0))) }
            "darken" -> jsFunction { __a -> this.darken(jsConvertedNumberOrZero(__a.getOrNull(0))) }
            "spin" -> jsFunction { __a -> this.spin(jsConvertedNumberOrZero(__a.getOrNull(0))) }
            "complement" -> jsFunction { this.complement() }
            else -> jsExpandoGet(this, key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "_argb" -> this._argb = jsConvertedNumberOrNull(value, "_argb")
            "_name" -> this._name = jsConvertedStringOrNull(value, "_name")
            else -> jsExpandoSet(this, key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "a",
            "r",
            "g",
            "b",
            "argb",
            "hex",
            "name",
            "ios",
            "android",
            "_argbFromString",
            "equals",
            "isDark",
            "isLight",
            "getBrightness",
            "getLuminance",
            "setAlpha",
            "toHsl",
            "toHslString",
            "toHsv",
            "toHsvString",
            "toRgbString",
            "desaturate",
            "saturate",
            "greyscale",
            "lighten",
            "brighten",
            "darken",
            "spin",
            "complement" -> true
            else -> false
        }

    companion object {
        fun equals(value1: Any?, value2: Any?): Boolean {
            if (!jsTruthy(value1) && !jsTruthy(value2)) {
                return true
            }
            if (!jsTruthy(value1) || !jsTruthy(value2)) {
                return false
            }
            return jsConvertedBooleanOrFalse(jsCallMethod(value1, "equals", value2))
        }

        fun isValid(value: Any?): Boolean {
            if ((value is ColorBase)) {
                return true
            }
            if (!Core_utils_types.isString(value)) {
                return false
            }
            val lowered: String =
                jsLowerCase(
                    ((jsConvertedString(value) ?: jsCannotRead("toLowerCase"))
                        ?: jsCannotRead("toLowerCase"))
                )
            if (Core_color_known_colors.isKnownName(lowered)) {
                return true
            }
            return (Core_color_color_utils.HEX_REGEX ?: jsCannotRead("test")).test(
                jsConvertedString(value)
            ) ||
                Core_color_color_utils.isRgbOrRgba(lowered) ||
                Core_color_color_utils.isHslOrHsla(lowered) ||
                Core_color_color_utils.isCssColorFunction(lowered) ||
                Core_color_color_utils.isCssColorMixExpression(lowered)
        }

        fun fromHSL(a: Any?, h: Any?, s: Any?, l: Any?): ColorBase? {
            return ColorBase(JSArray<Any?>(listOf<Any?>(a, h, s, l, "hsl")))
        }

        fun fromHSV(a: Any?, h: Any?, s: Any?, l: Any?): ColorBase? {
            return ColorBase(JSArray<Any?>(listOf<Any?>(a, h, s, l, "hsv")))
        }

        /** @param {UIColor} value */
        fun fromIosColor(value: Any?): ColorBase? {
            return null
        }

        fun mix(color1: ColorBase?, color2: ColorBase?, amount: Double = 50.0): ColorBase? {
            val p: Double = amount / 100.0
            val rgba: Object_a_r_g_b =
                Object_a_r_g_b(
                    a =
                        ((color2 ?: jsCannotRead("a")).a - (color1 ?: jsCannotRead("a")).a) * p +
                            (color1 ?: jsCannotRead("a")).a,
                    r =
                        ((color2 ?: jsCannotRead("r")).r - (color1 ?: jsCannotRead("r")).r) * p +
                            (color1 ?: jsCannotRead("r")).r,
                    g =
                        ((color2 ?: jsCannotRead("g")).g - (color1 ?: jsCannotRead("g")).g) * p +
                            (color1 ?: jsCannotRead("g")).g,
                    b =
                        ((color2 ?: jsCannotRead("b")).b - (color1 ?: jsCannotRead("b")).b) * p +
                            (color1 ?: jsCannotRead("b")).b,
                    jsOrder = listOf("r", "g", "b", "a"),
                )
            return ColorBase(
                JSArray<Any?>(listOf<Any?>(rgba.a, rgba.r, rgba.g, rgba.b))
            )
        }
    }
}

@AnyThread object Core_color_color_common {}
