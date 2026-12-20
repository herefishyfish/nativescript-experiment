// Generated from @nativescript/core by tools/kit: edit core, not this file.
package org.nativescript.kit

import android.content.res.ColorStateList
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.Typeface
import android.text.Layout
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.TextPaint
import android.text.TextUtils
import android.text.method.LinkMovementMethod
import android.text.method.MovementMethod
import android.text.method.TransformationMethod
import android.text.style.AbsoluteSizeSpan
import android.text.style.BackgroundColorSpan
import android.text.style.ClickableSpan as android_text_style_ClickableSpan
import android.text.style.ForegroundColorSpan
import android.text.style.MetricAffectingSpan
import android.text.style.StrikethroughSpan
import android.text.style.UnderlineSpan
import android.util.TypedValue
import android.view.Gravity
import android.view.View as android_view_View
import android.widget.TextView as android_widget_TextView
import androidx.annotation.AnyThread
import androidx.annotation.UiThread
import androidx.appcompat.widget.AppCompatTextView
import org.nativescript.widgets.CustomTypefaceSpan
import org.nativescript.widgets.StyleableTextView
import org.nativescript.widgets.Utils
import org.nativescript.widgets.ViewHelper as org_nativescript_widgets_ViewHelper

@UiThread
class TextTransformationImpl : TransformationMethod {
    private val __realm: JSRealm? = JSRealm.current()
    @JvmField var textBase: JSWeakRef<TextBase>? = null

    constructor(textBase: TextBase?) : super() {
        this.textBase = JSWeakRef<TextBase>(jsWeakRefTarget(textBase))
    }

    @AnyThread
    override fun getTransformation(
        charSeq: CharSequence?,
        view: android_view_View?,
    ): CharSequence? {
        jsElsewhere(__realm)?.let {
            return it.await { this.getTransformation(charSeq, view) }
        }
        return jsReportedOr(null) {
            jsOnMainThread {
                val charSeq: Any? = charSeq?.toString()
                val __result: Any? =
                    (fun(): Any? {
                        val textBase: TextBase? =
                            (this.textBase ?: jsCannotRead("deref")).deref()
                        if (!jsTruthy(textBase)) {
                            return charSeq
                        }
                        val formattedText: FormattedString? =
                            (textBase ?: jsCannotRead("formattedText")).formattedText
                        if (jsTruthy(formattedText)) {
                            return jsNulled(
                                (textBase ?: jsCannotRead("createFormattedTextNative"))
                                    .createFormattedTextNative(formattedText)
                            )
                        } else {
                            val text: String = (textBase ?: jsCannotRead("text")).text
                            val stringValue: String =
                                (if (Core_utils_types.isNullOrUndefined(text)) "" else text)
                            return Core_ui_text_base_index.getTransformedText(
                                stringValue,
                                (textBase ?: jsCannotRead("textTransform")).textTransform,
                            )
                        }
                    })()
                return jsCast(__result, CharSequence::class.java)
            }
        }
    }

    @AnyThread
    override fun onFocusChanged(
        view: android_view_View?,
        sourceText: CharSequence,
        focused: Boolean,
        direction: Int,
        previouslyFocusedRect: Rect?,
    ) {
        jsElsewhere(__realm)?.let {
            return it.await {
                this.onFocusChanged(view, sourceText, focused, direction, previouslyFocusedRect)
            }
        }
    }
}

@UiThread
class ClickableSpanImpl : android_text_style_ClickableSpan {
    private val __realm: JSRealm? = JSRealm.current()
    @JvmField var owner: JSWeakRef<Span>? = null

    constructor(owner: Span?) : super() {
        this.owner = JSWeakRef<Span>(jsWeakRefTarget(owner))
    }

    @AnyThread
    override fun onClick(view: android_view_View) {
        jsElsewhere(__realm)?.let {
            return it.later { this.onClick(view) }
        }
        jsReport {
            jsOnMainThread {
                val view: android_view_View? = view
                val owner: Span? = this.owner?.get()
                if (jsTruthy(owner)) {
                    (owner ?: jsCannotRead("_emit"))._emit(Span.linkTapEvent)
                }
                (view ?: jsCannotRead("clearFocus")).clearFocus()
                (view ?: jsCannotRead("invalidate")).invalidate()
            }
        }
    }

    @AnyThread
    override fun updateDrawState(tp: TextPaint) {
        jsElsewhere(__realm)?.let {
            return it.later { this.updateDrawState(tp) }
        }
    }
}

@UiThread
class BaselineAdjustedSpanImpl : MetricAffectingSpan {
    private val __realm: JSRealm? = JSRealm.current()
    @JvmField var fontSize: Double = 0.0
    @JvmField var align: String = "baseline"

    constructor(fontSize: Double, align: String?) : super() {
        this.align = ((align ?: "undefined") ?: "undefined")
        this.fontSize = fontSize
    }

    @AnyThread
    override fun updateDrawState(paint: TextPaint?) {
        jsElsewhere(__realm)?.let {
            return it.later { this.updateDrawState(paint) }
        }
        jsReport {
            jsOnMainThread {
                this.updateState(paint)
            }
        }
    }

    @AnyThread
    override fun updateMeasureState(paint: TextPaint) {
        jsElsewhere(__realm)?.let {
            return it.later { this.updateMeasureState(paint) }
        }
        jsReport {
            jsOnMainThread {
                val paint: TextPaint? = paint
                this.updateState(paint)
            }
        }
    }

    fun updateState(paint: TextPaint?): Double {
        val metrics: Paint.FontMetrics? =
            (paint ?: jsCannotRead("getFontMetrics")).getFontMetrics()
        if (
            this.align.isNullOrEmpty() ||
                jsArrayOf<String>("baseline", "stretch").includes(this.align)
        ) {
            return 0.0
        }
        if (this.align == "top") {
            return (kotlin.run {
                val __assigned1: Double =
                    -(this.fontSize) -
                        (metrics ?: jsCannotRead("bottom")).bottom.toDouble() -
                        (metrics ?: jsCannotRead("top")).top.toDouble()
                (paint ?: jsCannotSet("baselineShift")).baselineShift = __assigned1.toLong().toInt()
                __assigned1
            })
        }
        if (this.align == "bottom") {
            return (kotlin.run {
                val __assigned2: Double = (metrics ?: jsCannotRead("bottom")).bottom.toDouble()
                (paint ?: jsCannotSet("baselineShift")).baselineShift = __assigned2.toLong().toInt()
                __assigned2
            })
        }
        if (this.align == "text-top") {
            return (kotlin.run {
                val __assigned3: Double =
                    -(this.fontSize) -
                        (metrics ?: jsCannotRead("descent")).descent.toDouble() -
                        (metrics ?: jsCannotRead("ascent")).ascent.toDouble()
                (paint ?: jsCannotSet("baselineShift")).baselineShift = __assigned3.toLong().toInt()
                __assigned3
            })
        }
        if (this.align == "text-bottom") {
            return (kotlin.run {
                val __assigned4: Double =
                    (metrics ?: jsCannotRead("bottom")).bottom.toDouble() -
                        (metrics ?: jsCannotRead("descent")).descent.toDouble()
                (paint ?: jsCannotSet("baselineShift")).baselineShift = __assigned4.toLong().toInt()
                __assigned4
            })
        }
        if (this.align == "middle") {
            return (kotlin.run {
                val __assigned5: Double =
                    ((metrics ?: jsCannotRead("descent")).descent.toDouble() -
                        (metrics ?: jsCannotRead("ascent")).ascent.toDouble()) / 2.0 -
                        (metrics ?: jsCannotRead("descent")).descent.toDouble()
                (paint ?: jsCannotSet("baselineShift")).baselineShift = __assigned5.toLong().toInt()
                __assigned5
            })
        }
        if (this.align == "sup") {
            return (kotlin.run {
                val __assigned6: Double = -(this.fontSize) * 0.4
                (paint ?: jsCannotSet("baselineShift")).baselineShift = __assigned6.toLong().toInt()
                __assigned6
            })
        }
        if (this.align == "sub") {
            return (kotlin.run {
                val __assigned7: Double =
                    ((metrics ?: jsCannotRead("descent")).descent.toDouble() -
                        (metrics ?: jsCannotRead("ascent")).ascent.toDouble()) * 0.4
                (paint ?: jsCannotSet("baselineShift")).baselineShift = __assigned7.toLong().toInt()
                __assigned7
            })
        }
        return Double.NaN
    }
}

@UiThread
open class TextBase : TextBaseCommon {
    init {
        if (jsMade != null) jsMadeLevel(this, listOf("_tappable"))
    }

    @get:JvmName("__get__defaultTransformationMethod")
    @set:JvmName("__set__defaultTransformationMethod")
    var _defaultTransformationMethod: TransformationMethod? = null
        set(value) {
            field = value
            jsMadeNote1(1L shl 62, "_defaultTransformationMethod")
        }

    @get:JvmName("__get__paintFlags")
    @set:JvmName("__set__paintFlags")
    var _paintFlags: Double? = null
        set(value) {
            field = value
            jsMadeNote1(1L shl 63, "_paintFlags")
        }

    @get:JvmName("__get__minHeight")
    @set:JvmName("__set__minHeight")
    var _minHeight: Double? = null
        set(value) {
            field = value
            jsMadeNote2(1L shl 0, "_minHeight")
        }

    @get:JvmName("__get__maxHeight")
    @set:JvmName("__set__maxHeight")
    var _maxHeight: Double? = null
        set(value) {
            field = value
            jsMadeNote2(1L shl 1, "_maxHeight")
        }

    @get:JvmName("__get__minLines")
    @set:JvmName("__set__minLines")
    var _minLines: Double? = null
        set(value) {
            field = value
            jsMadeNote2(1L shl 2, "_minLines")
        }

    @get:JvmName("__get__maxLines")
    @set:JvmName("__set__maxLines")
    var _maxLines: Double? = null
        set(value) {
            field = value
            jsMadeNote2(1L shl 3, "_maxLines")
        }

    @JvmField var _tappable: Boolean = false
    @get:JvmName("__get__defaultMovementMethod")
    @set:JvmName("__set__defaultMovementMethod")
    var _defaultMovementMethod: MovementMethod? = null
        set(value) {
            field = value
            jsMadeNote2(1L shl 4, "_defaultMovementMethod")
        }

    init {
        this._hasDefaultAccessibilityContentDescription = true
    }

    constructor() : super()

    override val nativeTextViewProtected: android_widget_TextView?
        get() {
            return (super.nativeTextViewProtected as android_widget_TextView?)
        }

    fun initNativeView__TextBase() {
        super.initNativeView()
        Core_ui_text_base_index.initializeTextTransformation()
        val nativeView: android_widget_TextView? =
            (this.nativeTextViewProtected as android_widget_TextView?)
        ((nativeView as android_widget_TextView?)
                ?: jsCannotRead("setIncludeFontPadding"))
            .setIncludeFontPadding(false)
        this._defaultTransformationMethod =
            ((nativeView as android_widget_TextView?) ?: jsCannotRead("getTransformationMethod"))
                .getTransformationMethod()
        this._defaultMovementMethod =
            ((nativeView as android_widget_TextView?) ?: jsCannotRead("getMovementMethod"))
                .getMovementMethod()
        this._minHeight =
            ((nativeView as android_widget_TextView?) ?: jsCannotRead("getMinHeight"))
                .getMinHeight()
                .toDouble()
        this._maxHeight =
            ((nativeView as android_widget_TextView?) ?: jsCannotRead("getMaxHeight"))
                .getMaxHeight()
                .toDouble()
        this._minLines =
            ((nativeView as android_widget_TextView?) ?: jsCannotRead("getMinLines"))
                .getMinLines()
                .toDouble()
        this._maxLines =
            ((nativeView as android_widget_TextView?) ?: jsCannotRead("getMaxLines"))
                .getMaxLines()
                .toDouble()
        if (
            (org.nativescript.kit.layout.hasRtlSupport() &&
                jsTruthy(this._isManualRtlTextStyleNeeded))
        ) {
            ((nativeView as android_widget_TextView?)
                    ?: jsCannotRead("setTextAlignment"))
                .setTextAlignment(android_view_View.TEXT_ALIGNMENT_VIEW_START)
        }
    }

    override fun initNativeView() {
        super.initNativeView()
        Core_ui_text_base_index.initializeTextTransformation()
        val nativeView: android_widget_TextView? =
            (this.nativeTextViewProtected as android_widget_TextView?)
        ((nativeView as android_widget_TextView?)
                ?: jsCannotRead("setIncludeFontPadding"))
            .setIncludeFontPadding(false)
        this._defaultTransformationMethod =
            ((nativeView as android_widget_TextView?) ?: jsCannotRead("getTransformationMethod"))
                .getTransformationMethod()
        this._defaultMovementMethod =
            ((nativeView as android_widget_TextView?) ?: jsCannotRead("getMovementMethod"))
                .getMovementMethod()
        this._minHeight =
            ((nativeView as android_widget_TextView?) ?: jsCannotRead("getMinHeight"))
                .getMinHeight()
                .toDouble()
        this._maxHeight =
            ((nativeView as android_widget_TextView?) ?: jsCannotRead("getMaxHeight"))
                .getMaxHeight()
                .toDouble()
        this._minLines =
            ((nativeView as android_widget_TextView?) ?: jsCannotRead("getMinLines"))
                .getMinLines()
                .toDouble()
        this._maxLines =
            ((nativeView as android_widget_TextView?) ?: jsCannotRead("getMaxLines"))
                .getMaxLines()
                .toDouble()
        if (
            (org.nativescript.kit.layout.hasRtlSupport() &&
                jsTruthy(this._isManualRtlTextStyleNeeded))
        ) {
            ((nativeView as android_widget_TextView?)
                    ?: jsCannotRead("setTextAlignment"))
                .setTextAlignment(android_view_View.TEXT_ALIGNMENT_VIEW_START)
        }
    }

    fun disposeNativeView__TextBase() {
        super.disposeNativeView()
        this._tappable = false
        this._defaultTransformationMethod = null
        this._defaultMovementMethod = null
        this._paintFlags = 0.0
        this._minHeight = 0.0
        this._maxHeight = 0.0
        this._minLines = 0.0
        this._maxLines = 0.0
    }

    override fun disposeNativeView() {
        super.disposeNativeView()
        this._tappable = false
        this._defaultTransformationMethod = null
        this._defaultMovementMethod = null
        this._paintFlags = 0.0
        this._minHeight = 0.0
        this._maxHeight = 0.0
        this._minLines = 0.0
        this._maxLines = 0.0
    }

    fun resetNativeView__TextBase() {
        super.resetNativeView()
        val nativeView: android_widget_TextView? =
            (this.nativeTextViewProtected as android_widget_TextView?)
        ((nativeView as android_widget_TextView?) ?: jsCannotRead("setSingleLine"))
            .setSingleLine(((this._isSingleLine ?: false) ?: false))
        ((nativeView as android_widget_TextView?)
                ?: jsCannotRead("setTransformationMethod"))
            .setTransformationMethod(this._defaultTransformationMethod)
        this._defaultTransformationMethod = null
        if (this._paintFlags != null) {
            ((nativeView as android_widget_TextView?)
                    ?: jsCannotRead("setPaintFlags"))
                .setPaintFlags((this._paintFlags ?: Double.NaN).toLong().toInt())
            this._paintFlags = null
        }
        if (this._minLines != -1.0) {
            ((nativeView as android_widget_TextView?) ?: jsCannotRead("setMinLines"))
                .setMinLines((this._minLines ?: Double.NaN).toLong().toInt())
        } else {
            ((nativeView as android_widget_TextView?) ?: jsCannotRead("setMinHeight"))
                .setMinHeight((this._minHeight ?: Double.NaN).toLong().toInt())
        }
        this._minHeight = kotlin.run {
            kotlin.run {
                val __assigned1: Double? = null
                this._minLines = __assigned1
                __assigned1
            }
            null
        }
        if (this._maxLines != -1.0) {
            ((nativeView as android_widget_TextView?) ?: jsCannotRead("setMaxLines"))
                .setMaxLines((this._maxLines ?: Double.NaN).toLong().toInt())
        } else {
            ((nativeView as android_widget_TextView?) ?: jsCannotRead("setMaxHeight"))
                .setMaxHeight((this._maxHeight ?: Double.NaN).toLong().toInt())
        }
        this._maxHeight = kotlin.run {
            kotlin.run {
                val __assigned2: Double? = null
                this._maxLines = __assigned2
                __assigned2
            }
            null
        }
    }

    override fun resetNativeView() {
        super.resetNativeView()
        val nativeView: android_widget_TextView? =
            (this.nativeTextViewProtected as android_widget_TextView?)
        ((nativeView as android_widget_TextView?) ?: jsCannotRead("setSingleLine"))
            .setSingleLine(((this._isSingleLine ?: false) ?: false))
        ((nativeView as android_widget_TextView?)
                ?: jsCannotRead("setTransformationMethod"))
            .setTransformationMethod(this._defaultTransformationMethod)
        this._defaultTransformationMethod = null
        if (this._paintFlags != null) {
            ((nativeView as android_widget_TextView?)
                    ?: jsCannotRead("setPaintFlags"))
                .setPaintFlags((this._paintFlags ?: Double.NaN).toLong().toInt())
            this._paintFlags = null
        }
        if (this._minLines != -1.0) {
            ((nativeView as android_widget_TextView?) ?: jsCannotRead("setMinLines"))
                .setMinLines((this._minLines ?: Double.NaN).toLong().toInt())
        } else {
            ((nativeView as android_widget_TextView?) ?: jsCannotRead("setMinHeight"))
                .setMinHeight((this._minHeight ?: Double.NaN).toLong().toInt())
        }
        this._minHeight = kotlin.run {
            kotlin.run {
                val __assigned1: Double? = null
                this._minLines = __assigned1
                __assigned1
            }
            null
        }
        if (this._maxLines != -1.0) {
            ((nativeView as android_widget_TextView?) ?: jsCannotRead("setMaxLines"))
                .setMaxLines((this._maxLines ?: Double.NaN).toLong().toInt())
        } else {
            ((nativeView as android_widget_TextView?) ?: jsCannotRead("setMaxHeight"))
                .setMaxHeight((this._maxHeight ?: Double.NaN).toLong().toInt())
        }
        this._maxHeight = kotlin.run {
            kotlin.run {
                val __assigned2: Double? = null
                this._maxLines = __assigned2
                __assigned2
            }
            null
        }
    }

    private fun __symbol_textProperty_getDefault__own(): Any? {
        return Core_ui_text_base_text_base_common.resetSymbol
    }

    open fun __symbol_textProperty_getDefault(): Any? = __symbol_textProperty_getDefault__own()

    private fun __symbol_textProperty_setNative__own(value: Any?) {
        val reset: Boolean =
            jsStrictEquals(value, Core_ui_text_base_text_base_common.resetSymbol)
        if ((!reset && jsTruthy(this.formattedText))) {
            return
        }
        this._setTappableState(false)
        this._setNativeText(reset)
    }

    open fun __symbol_textProperty_setNative(value: Any?) =
        __symbol_textProperty_setNative__own(value)

    private fun __symbol_textStrokeProperty_setNative__own(value: Any?) {
        this._setNativeText()
    }

    open fun __symbol_textStrokeProperty_setNative(value: Any?) =
        __symbol_textStrokeProperty_setNative__own(value)

    open fun createFormattedTextNative(value: FormattedString?): SpannableStringBuilder? {
        return Core_ui_text_base_index.createSpannableStringBuilder(
            value,
            (this.style ?: jsCannotRead("fontSize")).fontSize,
        )
    }

    private fun __symbol_formattedTextProperty_setNative__own(value: FormattedString?) {
        val nativeView: android_widget_TextView? =
            (this.nativeTextViewProtected as android_widget_TextView?)
        if (!jsTruthy(value)) {
            if (
                jsInstanceOf(
                    (nativeView as android_widget_TextView?),
                    jsGet(jsGet(jsGetOptional(jsGlobalThis, "android"), "widget"), "Button"),
                ) &&
                    jsInstanceOf(
                        (((nativeView as android_widget_TextView?)
                                ?: jsCannotRead("getTransformationMethod"))
                            .getTransformationMethod() ?: JSNull),
                        Core_ui_text_base_index.TextTransformation,
                    )
            ) {
                ((nativeView as android_widget_TextView?)
                        ?: jsCannotRead("setTransformationMethod"))
                    .setTransformationMethod(this._defaultTransformationMethod)
            }
        }
        if (jsTruthy(jsGet((this), "secure"))) {
            return
        }
        val spannableStringBuilder: SpannableStringBuilder? =
            this.createFormattedTextNative(value)
        jsCallMethod(
            (nativeView as android_widget_TextView?),
            "setText",
            jsNulled(spannableStringBuilder),
        )
        this._setTappableState(Core_ui_text_base_index.isStringTappable(value))
        (Core_ui_text_base_text_base_common.textProperty.nativeValueChange
            ?: jsNotAFunction("textProperty.nativeValueChange"))(
            this,
            (if (value == null) "" else (value ?: jsCannotRead("toString")).toString()),
        )
        if (
            (jsTruthy(spannableStringBuilder) &&
                jsInstanceOf(
                    (nativeView as android_widget_TextView?),
                    jsGet(jsGet(jsGetOptional(jsGlobalThis, "android"), "widget"), "Button"),
                )) &&
                !(jsInstanceOf(
                    (((nativeView as android_widget_TextView?)
                            ?: jsCannotRead("getTransformationMethod"))
                        .getTransformationMethod() ?: JSNull),
                    Core_ui_text_base_index.TextTransformation,
                ))
        ) {
            ((nativeView as android_widget_TextView?)
                    ?: jsCannotRead("setTransformationMethod"))
                .setTransformationMethod(
                    jsCastCarried(
                        jsNew(Core_ui_text_base_index.TextTransformation, this),
                        TransformationMethod::class.java,
                    )
                )
        }
    }

    open fun __symbol_formattedTextProperty_setNative(value: FormattedString?) =
        __symbol_formattedTextProperty_setNative__own(value)

    private fun __symbol_textTransformProperty_setNative__own(value: String?) {
        if (value == "initial") {
            ((this.nativeTextViewProtected as android_widget_TextView?)
                    ?: jsCannotRead("setTransformationMethod"))
                .setTransformationMethod(this._defaultTransformationMethod)
            return
        }
        if (jsTruthy(jsGet((this), "secure"))) {
            return
        }
        ((this.nativeTextViewProtected as android_widget_TextView?)
                ?: jsCannotRead("setTransformationMethod"))
            .setTransformationMethod(
                jsCastCarried(
                    jsNew(Core_ui_text_base_index.TextTransformation, this),
                    TransformationMethod::class.java,
                )
            )
    }

    open fun __symbol_textTransformProperty_setNative(value: String?) =
        __symbol_textTransformProperty_setNative__own(value)

    private fun __symbol_textAlignmentProperty_getDefault__own(): String {
        return "initial"
    }

    open fun __symbol_textAlignmentProperty_getDefault(): String =
        __symbol_textAlignmentProperty_getDefault__own()

    private fun __symbol_textAlignmentProperty_setNative__own(value: String?) {
        val supportsRtlTextAlign: Boolean? =
            jsAnd(org.nativescript.kit.layout.hasRtlSupport()) { this._isManualRtlTextStyleNeeded }
        val verticalGravity: Double =
            jsBitAnd(
                ((this.nativeTextViewProtected as android_widget_TextView?)
                        ?: jsCannotRead("getGravity"))
                    .getGravity()
                    .toDouble(),
                Gravity.VERTICAL_GRAVITY_MASK.toDouble(),
            )
        when ((value ?: "undefined")) {
            "left",
            "justify" -> {
                if (jsTruthy(supportsRtlTextAlign)) {
                    ((this.nativeTextViewProtected as android_widget_TextView?)
                            ?: jsCannotRead("setTextAlignment"))
                        .setTextAlignment(android_view_View.TEXT_ALIGNMENT_GRAVITY)
                }
                ((this.nativeTextViewProtected as android_widget_TextView?)
                        ?: jsCannotRead("setGravity"))
                    .setGravity(jsBitOr(Gravity.LEFT.toDouble(), verticalGravity).toLong().toInt())
            }
            "center" -> {
                if (jsTruthy(supportsRtlTextAlign)) {
                    ((this.nativeTextViewProtected as android_widget_TextView?)
                            ?: jsCannotRead("setTextAlignment"))
                        .setTextAlignment(android_view_View.TEXT_ALIGNMENT_CENTER)
                }
                ((this.nativeTextViewProtected as android_widget_TextView?)
                        ?: jsCannotRead("setGravity"))
                    .setGravity(
                        jsBitOr(Gravity.CENTER_HORIZONTAL.toDouble(), verticalGravity)
                            .toLong()
                            .toInt()
                    )
            }
            "right" -> {
                if (jsTruthy(supportsRtlTextAlign)) {
                    ((this.nativeTextViewProtected as android_widget_TextView?)
                            ?: jsCannotRead("setTextAlignment"))
                        .setTextAlignment(android_view_View.TEXT_ALIGNMENT_GRAVITY)
                }
                ((this.nativeTextViewProtected as android_widget_TextView?)
                        ?: jsCannotRead("setGravity"))
                    .setGravity(jsBitOr(Gravity.RIGHT.toDouble(), verticalGravity).toLong().toInt())
            }
            else -> {
                if (jsTruthy(supportsRtlTextAlign)) {
                    ((this.nativeTextViewProtected as android_widget_TextView?)
                            ?: jsCannotRead("setTextAlignment"))
                        .setTextAlignment(android_view_View.TEXT_ALIGNMENT_VIEW_START)
                }
                ((this.nativeTextViewProtected as android_widget_TextView?)
                        ?: jsCannotRead("setGravity"))
                    .setGravity(jsBitOr(Gravity.START.toDouble(), verticalGravity).toLong().toInt())
            }
        }
        if (Core_utils_constants.SDK_VERSION >= 26.0) {
            if (value == "justify") {
                ((this.nativeTextViewProtected as android_widget_TextView?)
                        ?: jsCannotRead("setJustificationMode"))
                    .setJustificationMode(Layout.JUSTIFICATION_MODE_INTER_WORD)
            } else {
                ((this.nativeTextViewProtected as android_widget_TextView?)
                        ?: jsCannotRead("setJustificationMode"))
                    .setJustificationMode(Layout.JUSTIFICATION_MODE_NONE)
            }
        }
    }

    open fun __symbol_textAlignmentProperty_setNative(value: String?) =
        __symbol_textAlignmentProperty_setNative__own(value)

    private fun __symbol_whiteSpaceProperty_setNative__own(value: String?) {
        this.adjustLineBreak()
    }

    open fun __symbol_whiteSpaceProperty_setNative(value: String?) =
        __symbol_whiteSpaceProperty_setNative__own(value)

    private fun __symbol_textOverflowProperty_setNative__own(value: String?) {
        this.adjustLineBreak()
    }

    open fun __symbol_textOverflowProperty_setNative(value: String?) =
        __symbol_textOverflowProperty_setNative__own(value)

    private fun __symbol_directionProperty_setNative__own(value: String?) {
        if (this.whiteSpace == "nowrap" || this.maxLines > 0.0) {
            ((this.nativeTextViewProtected as android_widget_TextView?)
                    ?: jsCannotRead("setEllipsize"))
                .setEllipsize(
                    (if (value == org.nativescript.kit.CoreTypes.LayoutDirection.rtl)
                        TextUtils.TruncateAt.START
                    else TextUtils.TruncateAt.END)
                )
        }
        super.__symbol_directionProperty_setNative(value)
    }

    override fun __symbol_directionProperty_setNative(value: String?) =
        __symbol_directionProperty_setNative__own(value)

    open fun adjustLineBreak() {
        val whiteSpace: String = this.whiteSpace
        val textOverflow: String = this.textOverflow
        val nativeView: android_widget_TextView? =
            (this.nativeTextViewProtected as android_widget_TextView?)
        when (whiteSpace) {
            "initial",
            "normal",
            "wrap" -> {
                ((nativeView as android_widget_TextView?)
                        ?: jsCannotRead("setSingleLine"))
                    .setSingleLine(false)
                ((nativeView as android_widget_TextView?)
                        ?: jsCannotRead("setEllipsize"))
                    .setEllipsize(null)
            }
            "nowrap" -> {
                val isRtl: Boolean =
                    this.direction == org.nativescript.kit.CoreTypes.LayoutDirection.rtl
                when (textOverflow) {
                    "initial",
                    "ellipsis" -> {
                        ((nativeView as android_widget_TextView?)
                                ?: jsCannotRead("setSingleLine"))
                            .setSingleLine(true)
                    }
                    else -> {
                        ((nativeView as android_widget_TextView?)
                                ?: jsCannotRead("setSingleLine"))
                            .setSingleLine(false)
                    }
                }
                ((nativeView as android_widget_TextView?)
                        ?: jsCannotRead("setEllipsize"))
                    .setEllipsize(
                        (if (isRtl) TextUtils.TruncateAt.START else TextUtils.TruncateAt.END)
                    )
            }
        }
    }

    private fun __symbol_colorProperty_getDefault__own(): ColorStateList? {
        return ((this.nativeTextViewProtected as android_widget_TextView?)
                ?: jsCannotRead("getTextColors"))
            .getTextColors()
    }

    open fun __symbol_colorProperty_getDefault(): ColorStateList? =
        __symbol_colorProperty_getDefault__own()

    private fun __symbol_colorProperty_setNative__own(value: Any?) {
        if (!jsTruthy(this.formattedText) || !((value is Color))) {
            if ((value is Color)) {
                ((this.nativeTextViewProtected as android_widget_TextView?)
                        ?: jsCannotRead("setTextColor"))
                    .setTextColor(jsCastCarried(value, Color::class.java).android.toLong().toInt())
            } else if (
                !jsIsNullish(jsCastCarried(value, ColorStateList::class.java))
            ) {
                ((this.nativeTextViewProtected as android_widget_TextView?)
                        ?: jsCannotRead("setTextColor"))
                    .setTextColor(jsCastCarried(value, ColorStateList::class.java))
            }
        }
    }

    open fun __symbol_colorProperty_setNative(value: Any?) =
        __symbol_colorProperty_setNative__own(value)

    private fun __symbol_fontSizeProperty_getDefault__own(): Any? {
        return jsObjectOf(
            "nativeSize" to
                ((this.nativeTextViewProtected as android_widget_TextView?)
                        ?: jsCannotRead("getTextSize"))
                    .getTextSize()
                    .toDouble()
        )
    }

    open fun __symbol_fontSizeProperty_getDefault(): Any? =
        __symbol_fontSizeProperty_getDefault__own()

    private fun __symbol_fontSizeProperty_setNative__own(value: Any?) {
        if (jsIsNullish(value)) {
            return
        }
        if (!jsTruthy(this.formattedText) || jsTypeof(value) != "number") {
            if (jsTypeof(value) == "number") {
                ((this.nativeTextViewProtected as android_widget_TextView?)
                        ?: jsCannotRead("setTextSize"))
                    .setTextSize(jsToNumber(jsConvertedNumberOrNull(value)).toFloat())
            } else {
                ((this.nativeTextViewProtected as android_widget_TextView?)
                        as AppCompatTextView)
                    .setTextSize(
                        TypedValue.COMPLEX_UNIT_PX,
                        jsConvertedNumberOrZero(jsGet(value, "nativeSize")).toFloat(),
                    )
            }
        }
    }

    open fun __symbol_fontSizeProperty_setNative(value: Any?) =
        __symbol_fontSizeProperty_setNative__own(value)

    private fun __symbol_fontInternalProperty_getDefault__own(): Typeface? {
        return ((this.nativeTextViewProtected as android_widget_TextView?)
                ?: jsCannotRead("getTypeface"))
            .getTypeface()
    }

    open fun __symbol_fontInternalProperty_getDefault(): Typeface? =
        __symbol_fontInternalProperty_getDefault__own()

    private fun __symbol_fontInternalProperty_setNative__own(value: Any?) {
        if (!jsTruthy(this.formattedText) || !((value is Font__font_android))) {
            ((this.nativeTextViewProtected as android_widget_TextView?)
                    ?: jsCannotRead("setTypeface"))
                .setTypeface(
                    (if ((value is Font__font_android))
                        jsCastCarried(
                            ((jsCastCarried(value, Font__font_android::class.java)
                                    ?: jsCannotRead("getAndroidTypeface"))
                                .getAndroidTypeface() ?: jsObjectRequired()),
                            Typeface::class.java,
                        )
                    else jsCastCarried(value, Typeface::class.java))
                )
        }
    }

    open fun __symbol_fontInternalProperty_setNative(value: Any?) =
        __symbol_fontInternalProperty_setNative__own(value)

    private fun __symbol_textDecorationProperty_getDefault__own(): Double {
        return (kotlin.run {
            val __assigned1: Double =
                ((this.nativeTextViewProtected as android_widget_TextView?)
                        ?: jsCannotRead("getPaintFlags"))
                    .getPaintFlags()
                    .toDouble()
            this._paintFlags = __assigned1
            __assigned1
        })
    }

    open fun __symbol_textDecorationProperty_getDefault(): Double =
        __symbol_textDecorationProperty_getDefault__own()

    private fun __symbol_textDecorationProperty_setNative__own(value: Any?) {
        kotlin.run switch1@{
            val __switch1: Any? = value
            val __start1 =
                when {
                    jsStrictEquals(__switch1, "underline") -> 0
                    jsStrictEquals(__switch1, "line-through") -> 1
                    jsStrictEquals(__switch1, "underline line-through") -> 2
                    else -> 3
                }
            if (__start1 <= 0) {
                ((this.nativeTextViewProtected as android_widget_TextView?)
                        ?: jsCannotRead("setPaintFlags"))
                    .setPaintFlags(Paint.UNDERLINE_TEXT_FLAG)
                return@switch1
            }
            if (__start1 <= 1) {
                ((this.nativeTextViewProtected as android_widget_TextView?)
                        ?: jsCannotRead("setPaintFlags"))
                    .setPaintFlags(Paint.STRIKE_THRU_TEXT_FLAG)
                return@switch1
            }
            if (__start1 <= 2) {
                ((this.nativeTextViewProtected as android_widget_TextView?)
                        ?: jsCannotRead("setPaintFlags"))
                    .setPaintFlags(Paint.UNDERLINE_TEXT_FLAG or Paint.STRIKE_THRU_TEXT_FLAG)
                return@switch1
            }
            if (__start1 <= 3) {
                if (
                    jsStrictEquals(value, "none") ||
                        Core_ui_core_properties_property_shared.isCssWideKeyword(value)
                ) {
                    ((this.nativeTextViewProtected as android_widget_TextView?)
                            ?: jsCannotRead("setPaintFlags"))
                        .setPaintFlags(0)
                } else {
                    ((this.nativeTextViewProtected as android_widget_TextView?)
                            ?: jsCannotRead("setPaintFlags"))
                        .setPaintFlags(jsConvertedNumber(value).toLong().toInt())
                }
            }
        }
    }

    open fun __symbol_textDecorationProperty_setNative(value: Any?) =
        __symbol_textDecorationProperty_setNative__own(value)

    private fun __symbol_textShadowProperty_getDefault__own():
        Object_radius_offsetX_offsetY_color? {
        return Object_radius_offsetX_offsetY_color(
            radius =
                ((this.nativeTextViewProtected as android_widget_TextView?)
                        ?: jsCannotRead("getShadowRadius"))
                    .getShadowRadius()
                    .toDouble(),
            offsetX =
                ((this.nativeTextViewProtected as android_widget_TextView?)
                        ?: jsCannotRead("getShadowDx"))
                    .getShadowDx()
                    .toDouble(),
            offsetY =
                ((this.nativeTextViewProtected as android_widget_TextView?)
                        ?: jsCannotRead("getShadowDy"))
                    .getShadowDy()
                    .toDouble(),
            color =
                ((this.nativeTextViewProtected as android_widget_TextView?)
                        ?: jsCannotRead("getShadowColor"))
                    .getShadowColor()
                    .toDouble(),
        )
    }

    open fun __symbol_textShadowProperty_getDefault(): Object_radius_offsetX_offsetY_color? =
        __symbol_textShadowProperty_getDefault__own()

    private fun __symbol_textShadowProperty_setNative__own(value: Any?) {
        ((this.nativeTextViewProtected as android_widget_TextView?)
                ?: jsCannotRead("setShadowLayer"))
            .setShadowLayer(
                org.nativescript.kit.Length.toDevicePixels(
                        jsGet(value, "blurRadius"),
                        jsConvertedNumberOrNull(
                            jsGet(
                                jsGet(jsGet(jsGetOptional(jsGlobalThis, "java"), "lang"), "Float"),
                                "MIN_VALUE",
                            )
                        ),
                    )
                    .toFloat(),
                org.nativescript.kit.Length.toDevicePixels(jsGet(value, "offsetX"), 0.0).toFloat(),
                org.nativescript.kit.Length.toDevicePixels(jsGet(value, "offsetY"), 0.0).toFloat(),
                jsCastCarried(jsGet(value, "color"), Color::class.java).android.toLong().toInt(),
            )
    }

    open fun __symbol_textShadowProperty_setNative(value: Any?) =
        __symbol_textShadowProperty_setNative__own(value)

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
        ((this.nativeTextViewProtected as android_widget_TextView?)
                ?: jsCannotRead("setPadding"))
            .setPadding(
                left.toLong().toInt(),
                top.toLong().toInt(),
                right.toLong().toInt(),
                bottom.toLong().toInt(),
            )
    }

    open fun __symbol_paddingInternalProperty_setNative(_value: String?) =
        __symbol_paddingInternalProperty_setNative__own(_value)

    private fun __symbol_lineHeightProperty_getDefault__own(): Double {
        return ((this.nativeTextViewProtected as android_widget_TextView?)
                ?: jsCannotRead("getLineSpacingExtra"))
            .getLineSpacingExtra()
            .toDouble() / org.nativescript.kit.layout.getDisplayDensity()
    }

    open fun __symbol_lineHeightProperty_getDefault(): Double =
        __symbol_lineHeightProperty_getDefault__own()

    private fun __symbol_lineHeightProperty_setNative__own(value: Double) {
        ((this.nativeTextViewProtected as android_widget_TextView?)
                ?: jsCannotRead("setLineSpacing"))
            .setLineSpacing((value * org.nativescript.kit.layout.getDisplayDensity()).toFloat(), 1f)
    }

    open fun __symbol_lineHeightProperty_setNative(value: Double) =
        __symbol_lineHeightProperty_setNative__own(value)

    private fun __symbol_letterSpacingProperty_getDefault__own(): Double {
        return org_nativescript_widgets_ViewHelper
            .getLetterspacing((this.nativeTextViewProtected as android_widget_TextView?))
            .toDouble()
    }

    open fun __symbol_letterSpacingProperty_getDefault(): Double =
        __symbol_letterSpacingProperty_getDefault__own()

    private fun __symbol_letterSpacingProperty_setNative__own(value: Double) {
        org_nativescript_widgets_ViewHelper.setLetterspacing(
            (this.nativeTextViewProtected as android_widget_TextView?),
            value.toFloat(),
        )
    }

    open fun __symbol_letterSpacingProperty_setNative(value: Double) =
        __symbol_letterSpacingProperty_setNative__own(value)

    private fun __symbol_testIDProperty_setNative__own(value: String?) {
        this.setAccessibilityIdentifier_(
            (this.nativeTextViewProtected as android_widget_TextView?),
            value,
        )
    }

    override fun __symbol_testIDProperty_setNative(value: String?) =
        __symbol_testIDProperty_setNative__own(value)

    private fun __symbol_accessibilityIdentifierProperty_setNative__own(value: String?) {
        this.setAccessibilityIdentifier_(
            (this.nativeTextViewProtected as android_widget_TextView?),
            value,
        )
    }

    override fun __symbol_accessibilityIdentifierProperty_setNative(value: String?) =
        __symbol_accessibilityIdentifierProperty_setNative__own(value)

    private fun __symbol_maxLinesProperty_setNative__own(value: Double) {
        val nativeTextViewProtected: android_widget_TextView? =
            (this.nativeTextViewProtected as android_widget_TextView?)
        if (value <= 0.0) {
            ((nativeTextViewProtected as android_widget_TextView?)
                    ?: jsCannotRead("setMaxLines"))
                .setMaxLines(9007199254740991.0.toLong().toInt())
        } else {
            val isRtl: Boolean =
                this.direction == org.nativescript.kit.CoreTypes.LayoutDirection.rtl
            ((nativeTextViewProtected as android_widget_TextView?)
                    ?: jsCannotRead("setMaxLines"))
                .setMaxLines(value.toLong().toInt())
            ((nativeTextViewProtected as android_widget_TextView?)
                    ?: jsCannotRead("setEllipsize"))
                .setEllipsize((if (isRtl) TextUtils.TruncateAt.START else TextUtils.TruncateAt.END))
        }
    }

    open fun __symbol_maxLinesProperty_setNative(value: Double) =
        __symbol_maxLinesProperty_setNative__own(value)

    override fun _setNativeText(reset: Boolean) {
        if (reset) {
            ((this.nativeTextViewProtected as android_widget_TextView?)
                    ?: jsCannotRead("setText"))
                .setText((null as CharSequence?))
            return
        }
        val transformedText: Any?
        if (jsTruthy(this.formattedText)) {
            transformedText =
                jsNulled(this.createFormattedTextNative(this.formattedText))
        } else {
            val text: String? = jsStringOrNull(jsExpandoGet(this, "text"))
            val stringValue: String =
                (if (text == null) ""
                else
                    (((text ?: "undefined") ?: jsCannotRead("toString"))
                        ?: jsCannotRead("toString")))
            transformedText =
                Core_ui_text_base_index.getTransformedText(stringValue, this.textTransform)
        }
        if (jsTruthy(this.style?.textStroke)) {
            ((this.nativeTextViewProtected as android_widget_TextView?)
                    as StyleableTextView)
                .setTextStroke(
                    org.nativescript.kit.Length.toDevicePixels(
                            jsGet((this.style ?: jsCannotRead("textStroke")).textStroke, "width"),
                            null,
                        )
                        .toLong()
                        .toInt(),
                    jsCastCarried(
                            jsGet((this.style ?: jsCannotRead("textStroke")).textStroke, "color"),
                            Color::class.java,
                        )
                        .android
                        .toLong()
                        .toInt(),
                    ((this.style ?: jsCannotRead("color")).color ?: jsCannotRead("android"))
                        .android
                        .toLong()
                        .toInt(),
                )
        } else if (
            jsTruthy(
                jsJavaGet(
                    ((this.nativeTextViewProtected as android_widget_TextView?)
                        ?: jsObjectRequired()),
                    "setTextStroke",
                )
            )
        ) {
            ((this.nativeTextViewProtected as android_widget_TextView?)
                    as StyleableTextView)
                .setTextStroke(0, 0, 0)
        }
        jsCallMethod(
            (this.nativeTextViewProtected as android_widget_TextView?),
            "setText",
            transformedText,
        )
    }

    open fun _setTappableState(tappable: Boolean) {
        if (this._tappable != tappable) {
            this._tappable = tappable
            if (this._tappable) {
                ((this.nativeTextViewProtected as android_widget_TextView?)
                        ?: jsCannotRead("setSingleLine"))
                    .setSingleLine(false)
                ((this.nativeTextViewProtected as android_widget_TextView?)
                        ?: jsCannotRead("setMovementMethod"))
                    .setMovementMethod(LinkMovementMethod.getInstance())
                jsCallMethod(
                    (this.nativeTextViewProtected as android_widget_TextView?),
                    "setHighlightColor",
                    jsNull,
                )
            } else {
                ((this.nativeTextViewProtected as android_widget_TextView?)
                        ?: jsCannotRead("setMovementMethod"))
                    .setMovementMethod(this._defaultMovementMethod)
            }
        }
    }

    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(12).also { __k ->
                __k.addAll(super.jsDeclaredKeys)
                __k.add("_tappable")
                if ((jsMadeBits1 and (1L shl 62)) != 0L) __k.add("_defaultTransformationMethod")
                if ((jsMadeBits1 and (1L shl 63)) != 0L) __k.add("_paintFlags")
                if ((jsMadeBits2 and (1L shl 0)) != 0L) __k.add("_minHeight")
                if ((jsMadeBits2 and (1L shl 1)) != 0L) __k.add("_maxHeight")
                if ((jsMadeBits2 and (1L shl 2)) != 0L) __k.add("_minLines")
                if ((jsMadeBits2 and (1L shl 3)) != 0L) __k.add("_maxLines")
                if ((jsMadeBits2 and (1L shl 4)) != 0L) __k.add("_defaultMovementMethod")
            }

    override val jsClassName: String?
        get() = "TextBase"

    private object JSSymbolKeys {
        val index =
            JSKeyIndex(28) {
                when (it) {
                    0 ->
                        (Core_ui_text_base_text_base_common.textProperty.getDefault?.key
                            ?: "undefined")
                    1 ->
                        (Core_ui_text_base_text_base_common.textProperty.setNative?.key
                            ?: "undefined")
                    2 ->
                        (Core_ui_text_base_text_base_common.textStrokeProperty.setNative?.key
                            ?: "undefined")
                    3 ->
                        (Core_ui_text_base_text_base_common.formattedTextProperty.setNative?.key
                            ?: "undefined")
                    4 ->
                        (Core_ui_text_base_text_base_common.textTransformProperty.setNative?.key
                            ?: "undefined")
                    5 ->
                        (Core_ui_text_base_text_base_common.textAlignmentProperty.getDefault?.key
                            ?: "undefined")
                    6 ->
                        (Core_ui_text_base_text_base_common.textAlignmentProperty.setNative?.key
                            ?: "undefined")
                    7 ->
                        (Core_ui_text_base_text_base_common.whiteSpaceProperty.setNative?.key
                            ?: "undefined")
                    8 ->
                        (Core_ui_text_base_text_base_common.textOverflowProperty.setNative?.key
                            ?: "undefined")
                    9 ->
                        (Core_ui_styling_style_properties.directionProperty.setNative?.key
                            ?: "undefined")
                    10 ->
                        (Core_ui_styling_style_properties.colorProperty.getDefault?.key
                            ?: "undefined")
                    11 ->
                        (Core_ui_styling_style_properties.colorProperty.setNative?.key
                            ?: "undefined")
                    12 ->
                        (Core_ui_styling_style_properties.fontSizeProperty.getDefault?.key
                            ?: "undefined")
                    13 ->
                        (Core_ui_styling_style_properties.fontSizeProperty.setNative?.key
                            ?: "undefined")
                    14 ->
                        (Core_ui_styling_style_properties.fontInternalProperty.getDefault?.key
                            ?: "undefined")
                    15 ->
                        (Core_ui_styling_style_properties.fontInternalProperty.setNative?.key
                            ?: "undefined")
                    16 ->
                        (Core_ui_text_base_text_base_common.textDecorationProperty.getDefault?.key
                            ?: "undefined")
                    17 ->
                        (Core_ui_text_base_text_base_common.textDecorationProperty.setNative?.key
                            ?: "undefined")
                    18 ->
                        (Core_ui_text_base_text_base_common.textShadowProperty.getDefault?.key
                            ?: "undefined")
                    19 ->
                        (Core_ui_text_base_text_base_common.textShadowProperty.setNative?.key
                            ?: "undefined")
                    20 ->
                        (Core_ui_styling_style_properties.paddingInternalProperty.setNative?.key
                            ?: "undefined")
                    21 ->
                        (Core_ui_text_base_text_base_common.lineHeightProperty.getDefault?.key
                            ?: "undefined")
                    22 ->
                        (Core_ui_text_base_text_base_common.lineHeightProperty.setNative?.key
                            ?: "undefined")
                    23 ->
                        (Core_ui_text_base_text_base_common.letterSpacingProperty.getDefault?.key
                            ?: "undefined")
                    24 ->
                        (Core_ui_text_base_text_base_common.letterSpacingProperty.setNative?.key
                            ?: "undefined")
                    25 ->
                        (Core_ui_core_view_view_common.testIDProperty.setNative?.key ?: "undefined")
                    26 ->
                        (Core_accessibility_accessibility_properties.accessibilityIdentifierProperty
                            .setNative
                            ?.key ?: "undefined")
                    27 ->
                        (Core_ui_text_base_text_base_common.maxLinesProperty.setNative?.key
                            ?: "undefined")
                    else -> ""
                }
            }
    }

    override fun jsGet(key: String): Any? =
        when (key) {
            "_defaultTransformationMethod" ->
                if ((jsMadeBits1 and (1L shl 62)) != 0L) this._defaultTransformationMethod else null
            "_paintFlags" -> if ((jsMadeBits1 and (1L shl 63)) != 0L) this._paintFlags else null
            "_minHeight" -> if ((jsMadeBits2 and (1L shl 0)) != 0L) this._minHeight else null
            "_maxHeight" -> if ((jsMadeBits2 and (1L shl 1)) != 0L) this._maxHeight else null
            "_minLines" -> if ((jsMadeBits2 and (1L shl 2)) != 0L) this._minLines else null
            "_maxLines" -> if ((jsMadeBits2 and (1L shl 3)) != 0L) this._maxLines else null
            "_tappable" -> this._tappable
            "_defaultMovementMethod" ->
                if ((jsMadeBits2 and (1L shl 4)) != 0L) this._defaultMovementMethod else null
            "nativeTextViewProtected" -> this.nativeTextViewProtected
            "initNativeView" ->
                jsFunction {
                    this.initNativeView()
                    null
                }
            "disposeNativeView" ->
                jsFunction {
                    this.disposeNativeView()
                    null
                }
            "resetNativeView" ->
                jsFunction {
                    this.resetNativeView()
                    null
                }
            "createFormattedTextNative" ->
                jsFunction { __a ->
                    this.createFormattedTextNative(
                        jsCast(__a.getOrNull(0), FormattedString::class.java)
                    )
                }
            "adjustLineBreak" ->
                jsFunction {
                    this.adjustLineBreak()
                    null
                }
            "_setNativeText" ->
                jsFunction { __a ->
                    this._setNativeText(jsConvertedBooleanOrFalse(__a.getOrNull(0)))
                    null
                }
            "_setTappableState" ->
                jsFunction { __a ->
                    this._setTappableState(jsConvertedBooleanOrFalse(__a.getOrNull(0)))
                    null
                }
            else ->
                if (!jsIsSymbolKey(key) && key != "undefined") super.jsGet(key)
                else
                    when (JSSymbolKeys.index.of(key)) {
                        0 -> jsFunction { this.__symbol_textProperty_getDefault__own() }
                        1 ->
                            jsFunction { __a ->
                                this.__symbol_textProperty_setNative__own(__a.getOrNull(0))
                                null
                            }
                        2 ->
                            jsFunction {
                                this.__symbol_textStrokeProperty_setNative__own(null)
                                null
                            }
                        3 ->
                            jsFunction { __a ->
                                this.__symbol_formattedTextProperty_setNative__own(
                                    jsCast(__a.getOrNull(0), FormattedString::class.java)
                                )
                                null
                            }
                        4 ->
                            jsFunction { __a ->
                                this.__symbol_textTransformProperty_setNative__own(
                                    jsConvertedStringOrNull(__a.getOrNull(0))
                                )
                                null
                            }
                        5 -> jsFunction { this.__symbol_textAlignmentProperty_getDefault__own() }
                        6 ->
                            jsFunction { __a ->
                                this.__symbol_textAlignmentProperty_setNative__own(
                                    jsConvertedStringOrNull(__a.getOrNull(0))
                                )
                                null
                            }
                        7 ->
                            jsFunction {
                                this.__symbol_whiteSpaceProperty_setNative__own(null)
                                null
                            }
                        8 ->
                            jsFunction {
                                this.__symbol_textOverflowProperty_setNative__own(null)
                                null
                            }
                        9 ->
                            jsFunction { __a ->
                                this.__symbol_directionProperty_setNative__own(
                                    jsConvertedStringOrNull(__a.getOrNull(0))
                                )
                                null
                            }
                        10 -> jsFunction { this.__symbol_colorProperty_getDefault__own() }
                        11 ->
                            jsFunction { __a ->
                                this.__symbol_colorProperty_setNative__own(__a.getOrNull(0))
                                null
                            }
                        12 -> jsFunction { this.__symbol_fontSizeProperty_getDefault__own() }
                        13 ->
                            jsFunction { __a ->
                                this.__symbol_fontSizeProperty_setNative__own(__a.getOrNull(0))
                                null
                            }
                        14 -> jsFunction { this.__symbol_fontInternalProperty_getDefault__own() }
                        15 ->
                            jsFunction { __a ->
                                this.__symbol_fontInternalProperty_setNative__own(__a.getOrNull(0))
                                null
                            }
                        16 -> jsFunction { this.__symbol_textDecorationProperty_getDefault__own() }
                        17 ->
                            jsFunction { __a ->
                                this.__symbol_textDecorationProperty_setNative__own(
                                    __a.getOrNull(0)
                                )
                                null
                            }
                        18 -> jsFunction { this.__symbol_textShadowProperty_getDefault__own() }
                        19 ->
                            jsFunction { __a ->
                                this.__symbol_textShadowProperty_setNative__own(__a.getOrNull(0))
                                null
                            }
                        20 ->
                            jsFunction {
                                this.__symbol_paddingInternalProperty_setNative__own(null)
                                null
                            }
                        21 -> jsFunction { this.__symbol_lineHeightProperty_getDefault__own() }
                        22 ->
                            jsFunction { __a ->
                                this.__symbol_lineHeightProperty_setNative__own(
                                    jsConvertedNumberOrZero(__a.getOrNull(0))
                                )
                                null
                            }
                        23 -> jsFunction { this.__symbol_letterSpacingProperty_getDefault__own() }
                        24 ->
                            jsFunction { __a ->
                                this.__symbol_letterSpacingProperty_setNative__own(
                                    jsConvertedNumberOrZero(__a.getOrNull(0))
                                )
                                null
                            }
                        25 ->
                            jsFunction { __a ->
                                this.__symbol_testIDProperty_setNative__own(
                                    jsConvertedStringOrNull(__a.getOrNull(0))
                                )
                                null
                            }
                        26 ->
                            jsFunction { __a ->
                                this.__symbol_accessibilityIdentifierProperty_setNative__own(
                                    jsConvertedStringOrNull(__a.getOrNull(0))
                                )
                                null
                            }
                        27 ->
                            jsFunction { __a ->
                                this.__symbol_maxLinesProperty_setNative__own(
                                    jsConvertedNumberOrZero(__a.getOrNull(0))
                                )
                                null
                            }
                        else -> super.jsGet(key)
                    }
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "_defaultTransformationMethod" ->
                this._defaultTransformationMethod = jsCast(value, TransformationMethod::class.java)
            "_paintFlags" -> this._paintFlags = jsConvertedNumberOrNull(value, "_paintFlags")
            "_minHeight" -> this._minHeight = jsConvertedNumberOrNull(value, "_minHeight")
            "_maxHeight" -> this._maxHeight = jsConvertedNumberOrNull(value, "_maxHeight")
            "_minLines" -> this._minLines = jsConvertedNumberOrNull(value, "_minLines")
            "_maxLines" -> this._maxLines = jsConvertedNumberOrNull(value, "_maxLines")
            "_tappable" -> this._tappable = jsConvertedBoolean(value, "_tappable")
            "_defaultMovementMethod" ->
                this._defaultMovementMethod = jsCast(value, MovementMethod::class.java)
            else -> super.jsSet(key, value)
        }
    }

    override fun jsHasDeclaredSymbol(key: String): Boolean =
        JSSymbolKeys.index.of(key) >= 0 || super<TextBaseCommon>.jsHasDeclaredSymbol(key)

    override fun jsInvokeSymbol0(key: String, notFound: Any?): Any? =
        when (JSSymbolKeys.index.of(key)) {
            0 -> this.__symbol_textProperty_getDefault__own()
            5 -> this.__symbol_textAlignmentProperty_getDefault__own()
            10 -> this.__symbol_colorProperty_getDefault__own()
            12 -> this.__symbol_fontSizeProperty_getDefault__own()
            14 -> this.__symbol_fontInternalProperty_getDefault__own()
            16 -> this.__symbol_textDecorationProperty_getDefault__own()
            18 -> this.__symbol_textShadowProperty_getDefault__own()
            21 -> this.__symbol_lineHeightProperty_getDefault__own()
            23 -> this.__symbol_letterSpacingProperty_getDefault__own()
            else -> super.jsInvokeSymbol0(key, notFound)
        }

    override fun jsInvokeSymbol1(key: String, value: Any?): Boolean =
        when (JSSymbolKeys.index.of(key)) {
            1 -> { this.__symbol_textProperty_setNative__own(value); true }
            2 -> { this.__symbol_textStrokeProperty_setNative__own(null); true }
            3 -> { this.__symbol_formattedTextProperty_setNative__own(jsCast(value, FormattedString::class.java)); true }
            4 -> { this.__symbol_textTransformProperty_setNative__own(jsConvertedStringOrNull(value)); true }
            6 -> { this.__symbol_textAlignmentProperty_setNative__own(jsConvertedStringOrNull(value)); true }
            7 -> { this.__symbol_whiteSpaceProperty_setNative__own(null); true }
            8 -> { this.__symbol_textOverflowProperty_setNative__own(null); true }
            9 -> { this.__symbol_directionProperty_setNative__own(jsConvertedStringOrNull(value)); true }
            11 -> { this.__symbol_colorProperty_setNative__own(value); true }
            13 -> { this.__symbol_fontSizeProperty_setNative__own(value); true }
            15 -> { this.__symbol_fontInternalProperty_setNative__own(value); true }
            17 -> { this.__symbol_textDecorationProperty_setNative__own(value); true }
            19 -> { this.__symbol_textShadowProperty_setNative__own(value); true }
            20 -> { this.__symbol_paddingInternalProperty_setNative__own(null); true }
            22 -> { this.__symbol_lineHeightProperty_setNative__own(jsConvertedNumberOrZero(value)); true }
            24 -> { this.__symbol_letterSpacingProperty_setNative__own(jsConvertedNumberOrZero(value)); true }
            25 -> { this.__symbol_testIDProperty_setNative__own(jsConvertedStringOrNull(value)); true }
            26 -> { this.__symbol_accessibilityIdentifierProperty_setNative__own(jsConvertedStringOrNull(value)); true }
            27 -> { this.__symbol_maxLinesProperty_setNative__own(jsConvertedNumberOrZero(value)); true }
            else -> super.jsInvokeSymbol1(key, value)
        }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "nativeTextViewProtected",
            "initNativeView",
            "disposeNativeView",
            "resetNativeView",
            "createFormattedTextNative",
            "adjustLineBreak",
            "_setNativeText",
            "_setTappableState" -> true
            else -> super<TextBaseCommon>.jsHasMember(key)
        }
}

@UiThread
object Core_ui_text_base_index {
    @JvmField var TextTransformation: Any? = null

    fun initializeTextTransformation() {
        if (jsTruthy(Core_ui_text_base_index.TextTransformation)) {
            return
        }
        Core_ui_text_base_index.TextTransformation =
            TextTransformationImpl::class.java
    }

    @JvmField var ClickableSpan: Any? = null

    fun initializeClickableSpan() {
        if (jsTruthy(Core_ui_text_base_index.ClickableSpan)) {
            return
        }
        Core_ui_text_base_index.ClickableSpan = ClickableSpanImpl::class.java
    }

    @JvmField var BaselineAdjustedSpan: Any? = null

    fun initializeBaselineAdjustedSpan() {
        if (jsTruthy(Core_ui_text_base_index.BaselineAdjustedSpan)) {
            return
        }
        Core_ui_text_base_index.BaselineAdjustedSpan =
            BaselineAdjustedSpanImpl::class.java
    }

    fun getTransformedText(text: String?, textTransform: String?): String {
        if (text.isNullOrEmpty() || !Core_utils_types.isString(text)) {
            return ""
        }
        when ((textTransform ?: "undefined")) {
            "uppercase" -> {
                return Utils.stringToUpperCase(text)
            }
            "lowercase" -> {
                return Utils.stringToLowerCase(text)
            }
            "capitalize" -> {
                return Utils.capitalizeString(text)
            }
            else -> {
                return ((text ?: "undefined") ?: "undefined")
            }
        }
    }

    fun isStringTappable(formattedString: FormattedString?): Boolean {
        if (!jsTruthy(formattedString)) {
            return false
        }
        var i: Double = 0.0
        val length: Double =
            ((formattedString ?: jsCannotRead("spans")).spans ?: jsCannotRead("length")).length
        while (i < length) {
            val span: Span? =
                jsCastCarried(
                    ((formattedString ?: jsCannotRead("spans")).spans ?: jsCannotRead("getItem"))
                        .getItem(i),
                    Span::class.java,
                )
            if ((span ?: jsCannotRead("tappable")).tappable) {
                return true
            }
            i += 1.0
        }
        return false
    }

    fun createSpannableStringBuilder(
        formattedString: FormattedString?,
        defaultFontSize: Double,
    ): SpannableStringBuilder? {
        if (
            !jsTruthy(formattedString) ||
                !jsTruthy((formattedString ?: jsCannotRead("parent")).parent)
        ) {
            return null
        }
        val ssb: SpannableStringBuilder = SpannableStringBuilder()
        var i: Double = 0.0
        var spanStart: Double = 0.0
        var spanLength: Double = 0.0
        val length: Double =
            ((formattedString ?: jsCannotRead("spans")).spans ?: jsCannotRead("length")).length
        while (i < length) {
            val span: Span? =
                jsCastCarried(
                    ((formattedString ?: jsCannotRead("spans")).spans ?: jsCannotRead("getItem"))
                        .getItem(i),
                    Span::class.java,
                )
            val text: String? = (span ?: jsCannotRead("text")).text
            val textTransform: String =
                ((((formattedString ?: jsCannotRead("parent")).parent ?: jsObjectRequired())
                        as TextBase))
                    .textTransform
            var spanText: String =
                (if (text == null) ""
                else
                    (((text ?: "undefined") ?: jsCannotRead("toString"))
                        ?: jsCannotRead("toString")))
            if ((!textTransform.isNullOrEmpty() && textTransform != "none")) {
                spanText =
                    Core_ui_text_base_index.getTransformedText(spanText, textTransform)
            }
            spanLength = spanText.length.toDouble()
            if (spanLength > 0.0) {
                ssb.insert(spanStart.toLong().toInt(), spanText)
                Core_ui_text_base_index.setSpanModifiers(
                    ssb,
                    span,
                    spanStart,
                    spanStart + spanLength,
                    defaultFontSize,
                )
                spanStart += spanLength
            }
            i += 1.0
        }
        return ssb
    }

    fun setSpanModifiers(
        ssb: SpannableStringBuilder?,
        span: Span?,
        start: Double,
        end: Double,
        defaultFontSize: Double,
    ) {
        val spanStyle: Style? = (span ?: jsCannotRead("style")).style
        val align: String =
            (spanStyle ?: jsCannotRead("verticalAlignment")).verticalAlignment
        val font: Any? =
            Font__font_android(
                (spanStyle ?: jsCannotRead("fontFamily")).fontFamily,
                (spanStyle ?: jsCannotRead("fontSize")).fontSize,
                jsConvertedStringOrNull((spanStyle ?: jsCannotRead("fontStyle")).fontStyle),
                (spanStyle ?: jsCannotRead("fontWeight")).fontWeight,
                (spanStyle ?: jsCannotRead("fontScaleInternal")).fontScaleInternal,
                (spanStyle ?: jsCannotRead("fontVariationSettings")).fontVariationSettings,
            )
        val typefaceSpan: CustomTypefaceSpan =
            CustomTypefaceSpan((jsCallMethod(font, "getAndroidTypeface") as Typeface))
        (ssb ?: jsCannotRead("setSpan")).setSpan(
            typefaceSpan,
            start.toLong().toInt(),
            end.toLong().toInt(),
            Spanned.SPAN_EXCLUSIVE_EXCLUSIVE,
        )
        if (jsTruthy((spanStyle ?: jsCannotRead("fontSize")).fontSize)) {
            (ssb ?: jsCannotRead("setSpan")).setSpan(
                AbsoluteSizeSpan(
                    org.nativescript.kit.layout
                        .toDevicePixels((spanStyle ?: jsCannotRead("fontSize")).fontSize)
                        .toLong()
                        .toInt()
                ),
                start.toLong().toInt(),
                end.toLong().toInt(),
                Spanned.SPAN_EXCLUSIVE_EXCLUSIVE,
            )
        }
        val color: Color? = (spanStyle ?: jsCannotRead("color")).color
        if (jsTruthy(color)) {
            (ssb ?: jsCannotRead("setSpan")).setSpan(
                ForegroundColorSpan((color ?: jsCannotRead("android")).android.toLong().toInt()),
                start.toLong().toInt(),
                end.toLong().toInt(),
                Spanned.SPAN_EXCLUSIVE_EXCLUSIVE,
            )
        }
        val backgroundColor: Color? = kotlin.run {
            val __v_1 = (spanStyle ?: jsCannotRead("backgroundColor")).backgroundColor
            if (jsTruthy(__v_1)) __v_1
            else
                (((span ?: jsCannotRead("parent")).parent as FormattedString?)
                        ?: jsCannotRead("backgroundColor"))
                    .backgroundColor
        }
        if (jsTruthy(backgroundColor)) {
            (ssb ?: jsCannotRead("setSpan")).setSpan(
                BackgroundColorSpan(
                    (backgroundColor ?: jsCannotRead("android")).android.toLong().toInt()
                ),
                start.toLong().toInt(),
                end.toLong().toInt(),
                Spanned.SPAN_EXCLUSIVE_EXCLUSIVE,
            )
        }
        val textDecoration: String? =
            jsConvertedStringOrEmpty(
                Core_ui_text_base_text_base_common.getClosestPropertyValue(
                    Core_ui_text_base_text_base_common.textDecorationProperty,
                    span,
                )
            )
        if (!textDecoration.isNullOrEmpty()) {
            val underline: Boolean =
                jsIndexOf(
                    (((textDecoration ?: "undefined") ?: jsCannotRead("indexOf"))
                        ?: jsCannotRead("indexOf")),
                    "underline",
                ) != -1.0
            if (underline) {
                (ssb ?: jsCannotRead("setSpan")).setSpan(
                    UnderlineSpan(),
                    start.toLong().toInt(),
                    end.toLong().toInt(),
                    Spanned.SPAN_EXCLUSIVE_EXCLUSIVE,
                )
            }
            val strikethrough: Boolean =
                jsIndexOf(
                    (((textDecoration ?: "undefined") ?: jsCannotRead("indexOf"))
                        ?: jsCannotRead("indexOf")),
                    "line-through",
                ) != -1.0
            if (strikethrough) {
                (ssb ?: jsCannotRead("setSpan")).setSpan(
                    StrikethroughSpan(),
                    start.toLong().toInt(),
                    end.toLong().toInt(),
                    Spanned.SPAN_EXCLUSIVE_EXCLUSIVE,
                )
            }
        }
        if (!align.isNullOrEmpty()) {
            Core_ui_text_base_index.initializeBaselineAdjustedSpan()
            (ssb ?: jsCannotRead("setSpan")).setSpan(
                jsCastCarried(
                    jsNew(
                        Core_ui_text_base_index.BaselineAdjustedSpan,
                        org.nativescript.kit.layout.toDevicePixels(defaultFontSize),
                        align,
                    ),
                    MetricAffectingSpan::class.java,
                ),
                start.toLong().toInt(),
                end.toLong().toInt(),
                Spanned.SPAN_EXCLUSIVE_EXCLUSIVE,
            )
        }
        val tappable: Boolean = (span ?: jsCannotRead("tappable")).tappable
        if (tappable) {
            Core_ui_text_base_index.initializeClickableSpan()
            (ssb ?: jsCannotRead("setSpan")).setSpan(
                jsCastCarried(
                    jsNew(Core_ui_text_base_index.ClickableSpan, span),
                    android_text_style_ClickableSpan::class.java,
                ),
                start.toLong().toInt(),
                end.toLong().toInt(),
                Spanned.SPAN_EXCLUSIVE_EXCLUSIVE,
            )
        }
    }
}
