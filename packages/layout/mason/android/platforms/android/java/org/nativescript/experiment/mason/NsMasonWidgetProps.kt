package org.nativescript.experiment.mason

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.PorterDuff
import android.text.Editable
import android.text.InputFilter
import android.text.InputType
import android.text.TextWatcher
import android.text.method.PasswordTransformationMethod
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.SeekBar
import androidx.appcompat.content.res.AppCompatResources
import androidx.appcompat.view.ContextThemeWrapper
import androidx.appcompat.widget.SwitchCompat
import org.nativescript.experiment.NsAndroidRuntime
import org.nativescript.experiment.NsFormattedTextHelper
import org.nativescript.fontmanager.FontWeight
import org.nativescript.mason.masonkit.Dimension
import org.nativescript.mason.masonkit.Img
import org.nativescript.mason.masonkit.LengthPercentage
import org.nativescript.mason.masonkit.Point
import org.nativescript.mason.masonkit.Rect
import org.nativescript.mason.masonkit.Size
import org.nativescript.mason.masonkit.Styles
import org.nativescript.mason.masonkit.TextContainer
import org.nativescript.mason.masonkit.TextView as MasonTextView
import org.nativescript.mason.masonkit.TwoDScrollView
import org.nativescript.mason.masonkit.enums.AlignItems
import org.nativescript.mason.masonkit.enums.BorderStyle
import org.nativescript.mason.masonkit.enums.BoxSizing
import org.nativescript.mason.masonkit.enums.Display
import org.nativescript.mason.masonkit.enums.FlexDirection
import org.nativescript.mason.masonkit.enums.ObjectFit
import org.nativescript.mason.masonkit.enums.Overflow
import org.nativescript.mason.masonkit.enums.Position
import org.nativescript.mason.masonkit.enums.TextAlign
import org.nativescript.mason.masonkit.enums.TextType
import java.util.Locale
import kotlin.math.roundToInt

/**
 * Widget creation, control listener wiring, and widget property dispatch helpers for
 * [NsMasonKitBackend].
 */
internal class NsMasonWidgetProps(
    private val backend: NsMasonKitBackend,
) {
    companion object {
        // Canonical MasonInputProp numeric IDs matching `packages/runtime/compat/core/src/sab/protocol.ts`
        internal const val INPUT_MULTILINE = 11
        internal const val INPUT_ROWS = 12
    }
    fun createNodeRecord(nodeId: Int, op: Int, ctx: Context, density: Float): MasonNodeRecord {
        val mason = backend.mason
        return when (op) {
            NsAndroidRuntime.OP_WIDGET_TEXT -> {
                val tv = mason.createTextView(ctx, TextType.None)
                tv.style.configure { s ->
                    s.boxSizing = BoxSizing.BorderBox
                    s.position = Position.Relative
                    // Vertically center text inside explicit-height boxes (matching NsTextHost's
                    // Gravity.CENTER_VERTICAL) without affecting horizontal textAlign (flexDirection=Row
                    // with default justifyContent keeps containerAlignmentFactor == 0f).
                    s.display = Display.Flex
                    s.flexDirection = FlexDirection.Row
                    s.alignItems = AlignItems.Center
                    s.fontSize = 14f
                    s.color = 0xFF000000.toInt()
                }
                MasonNodeRecord(nodeId, op, tv, tv.node)
            }
            NsAndroidRuntime.OP_WIDGET_IMAGE -> {
                val img = mason.createImageView(ctx)
                img.style.configure { s ->
                    s.boxSizing = BoxSizing.BorderBox
                    s.position = Position.Relative
                }
                img.objectFit = ObjectFit.Contain
                MasonNodeRecord(nodeId, op, img, img.node)
            }
            NsAndroidRuntime.OP_WIDGET_SCROLL -> {
                val scroll = mason.createScrollView(ctx)
                scroll.enableScrollX = false
                scroll.enableScrollY = true
                scroll.isVerticalScrollBarEnabled = true
                scroll.isHorizontalScrollBarEnabled = false
                scroll.style.configure { s ->
                    s.boxSizing = BoxSizing.BorderBox
                    s.position = Position.Relative
                    s.display = Display.Flex
                    s.flexDirection = FlexDirection.Column
                    s.flexShrink = 1f
                    s.minSize = Size(Dimension.Points(0f), Dimension.Points(0f))
                    s.overflow = Point(Overflow.Hidden, Overflow.Scroll)
                }
                MasonNodeRecord(nodeId, op, scroll, scroll.node)
            }
            NsAndroidRuntime.OP_WIDGET_BUTTON -> {
                val btn = mason.createButton(ctx)
                btn.isClickable = true
                btn.isFocusable = true
                btn.style.configure { s ->
                    s.boxSizing = BoxSizing.BorderBox
                    s.position = Position.Relative
                    s.fontSize = 14f
                    s.color = 0xFF000000.toInt()
                    s.textAlign = TextAlign.Center
                }
                MasonNodeRecord(nodeId, op, btn, btn.node)
            }
            NsAndroidRuntime.OP_WIDGET_INPUT -> {
                val padH = (12f * density).roundToInt()
                val padV = (4f * density).roundToInt()
                val et = EditText(ctx).apply {
                    background = null
                    setTextColor(0xFFF8FAFC.toInt())
                    setHintTextColor(0xFF94A3B8.toInt())
                    setTextSize(TypedValue.COMPLEX_UNIT_DIP, 15f)
                    isSingleLine = true
                    gravity = Gravity.CENTER_VERTICAL or Gravity.START
                    imeOptions = EditorInfo.IME_ACTION_DONE
                    inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
                    setPadding(padH, padV, padH, padV)
                }
                val node = mason.nodeForView(et)
                MasonNodeRecord(nodeId, op, et, node)
            }
            NsAndroidRuntime.OP_WIDGET_SWITCH -> {
                // Ensure SwitchCompat always resolves ?attr/switchStyle (thumb/track drawables
                // and clickable/focusable defaults) even when mounted from Application context
                // during pre-Activity boot (e.g. hidden display:none tabs).
                val switchCtx = ContextThemeWrapper(ctx, androidx.appcompat.R.style.Theme_AppCompat_NoActionBar)
                val sw = SwitchCompat(switchCtx).apply {
                    showText = false
                    gravity = Gravity.CENTER
                }
                val node = mason.nodeForView(sw)
                val swRec = MasonNodeRecord(nodeId, op, sw, node)
                applySwitchColors(sw, swRec)
                swRec
            }
            NsAndroidRuntime.OP_WIDGET_SLIDER -> {
                val sb = SeekBar(ctx).apply {
                    max = 1000
                    progress = 0
                    val tint = ColorStateList.valueOf(0xFF00B894.toInt())
                    progressTintList = tint
                    thumbTintList = tint
                    progressBackgroundTintList = ColorStateList.valueOf(0xFF334155.toInt())
                }
                val node = mason.nodeForView(sb)
                MasonNodeRecord(nodeId, op, sb, node)
            }
            else -> {
                val v = mason.createView(ctx)
                v.style.configure { s ->
                    s.boxSizing = BoxSizing.BorderBox
                    s.position = Position.Relative
                    s.display = Display.Flex
                    s.flexDirection = FlexDirection.Column
                    s.minSize = Size(Dimension.Points(0f), Dimension.Points(0f))
                }
                MasonNodeRecord(nodeId, op, v, v.node)
            }
        }
    }

    fun applyInitialWidgetCss(nodeId: Int, op: Int) {
        when (op) {
            NsAndroidRuntime.OP_WIDGET_INPUT ->
                backend.execCssDecls(nodeId, "display: block; height: 46px; min-height: 36px; min-width: 0px;")
            NsAndroidRuntime.OP_WIDGET_SWITCH ->
                backend.execCssDecls(nodeId, "display: block; width: 56px; height: 34px;")
            NsAndroidRuntime.OP_WIDGET_SLIDER ->
                backend.execCssDecls(nodeId, "display: block; flex-shrink: 1; height: 36px; min-width: 80px;")
        }
    }

    fun wireControlListeners(rec: MasonNodeRecord) {
        val host = backend.host
        when (val v = rec.view) {
            is EditText -> {
                v.addTextChangedListener(object : TextWatcher {
                    override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
                    override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
                    override fun afterTextChanged(s: Editable?) {
                        if (!rec.suppressEvents) {
                            val txt = s?.toString() ?: ""
                            rec.lastText = txt
                            host.emitNodeValueEvent(rec.nodeId, "textChange", txt)
                        }
                    }
                })
                v.setOnEditorActionListener { _, actionId, event ->
                    val isReturn = actionId == EditorInfo.IME_ACTION_DONE ||
                        actionId == EditorInfo.IME_ACTION_GO ||
                        actionId == EditorInfo.IME_ACTION_SEARCH ||
                        actionId == EditorInfo.IME_ACTION_SEND ||
                        (event != null && event.keyCode == KeyEvent.KEYCODE_ENTER && event.action == KeyEvent.ACTION_UP)
                    if (isReturn) {
                        host.emitNodeValueEvent(rec.nodeId, "returnPress", v.text?.toString() ?: "")
                    }
                    false
                }
            }
            is SwitchCompat -> {
                v.setOnCheckedChangeListener { _, isChecked ->
                    if (!rec.suppressEvents) {
                        host.emitNodeValueEvent(rec.nodeId, "checkedChange", if (isChecked) "true" else "false")
                    }
                }
            }
            is SeekBar -> {
                v.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                    override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
                        if (!rec.suppressEvents && fromUser) {
                            val span = (rec.sliderMax - rec.sliderMin).coerceAtLeast(0.0001f)
                            val raw = rec.sliderMin + (progress / 1000f) * span
                            val snapped = if (rec.sliderStep > 0f) {
                                rec.sliderMin + ((raw - rec.sliderMin) / rec.sliderStep).roundToInt() * rec.sliderStep
                            } else {
                                raw
                            }.coerceIn(rec.sliderMin, rec.sliderMax)
                            rec.sliderValue = snapped
                            host.emitNodeValueEvent(rec.nodeId, "valueChange", snapped.toString())
                        }
                    }
                    override fun onStartTrackingTouch(seekBar: SeekBar?) {
                        seekBar?.parent?.requestDisallowInterceptTouchEvent(true)
                    }
                    override fun onStopTrackingTouch(seekBar: SeekBar?) {
                        seekBar?.parent?.requestDisallowInterceptTouchEvent(false)
                    }
                })
            }
        }
    }

    fun dispatchWidgetProp(
        opcode: Int,
        nodeId: Int,
        propId: Int,
        arg0: Int,
        arg1: Int,
        inBatch: Boolean,
    ) {
        val rec = backend.nodes[nodeId] ?: return
        val d = backend.host.getDensity()
        when (opcode and 0xFF) {
            NsAndroidRuntime.OP_WIDGET_VIEW -> applyViewNumericProp(rec, propId, arg0, d, inBatch)
            NsAndroidRuntime.OP_WIDGET_SCROLL -> {
                if (propId == 1 && (arg0 == 0 || arg0 == 1 || arg0 == 2)) {
                    val horizontal = arg0 == 1 || arg0 == 2
                    rec.scrollHorizontal = horizontal
                    (rec.view as? TwoDScrollView)?.let { sv ->
                        sv.enableScrollX = horizontal
                        sv.enableScrollY = !horizontal
                        sv.isHorizontalScrollBarEnabled = horizontal
                        sv.isVerticalScrollBarEnabled = !horizontal
                    }
                    backend.beginStyleEdit(rec, inBatch)?.let { s ->
                        s.flexDirection = if (horizontal) FlexDirection.Row else FlexDirection.Column
                        s.overflow = if (horizontal) {
                            Point(Overflow.Scroll, Overflow.Hidden)
                        } else {
                            Point(Overflow.Hidden, Overflow.Scroll)
                        }
                    }
                    if (horizontal) {
                        backend.syncHorizontalScrollChildren(rec)
                    }
                    backend.markDirty()
                } else {
                    applyViewNumericProp(rec, propId, arg0, d, inBatch)
                }
            }
            NsAndroidRuntime.OP_WIDGET_TEXT, NsAndroidRuntime.OP_WIDGET_BUTTON -> {
                val style = backend.beginStyleEdit(rec, inBatch) ?: return
                when (propId) {
                    2 -> { // FONT_SIZE (f32 dip)
                        val dip = Float.fromBits(arg0).coerceAtLeast(1f)
                        style.fontSize = dip
                        backend.markDirty()
                    }
                    3 -> { // COLOR (0xRRGGBBAA)
                        style.color = NsAndroidRuntime.rgbaToAndroidColor(arg0)
                        if (rec.lastText != null && !rec.isFormattedText && rec.view is TextContainer) {
                            if (rec.styleBatched || inBatch) {
                                rec.textColorDirty = true
                            } else {
                                backend.refreshTextContainerVisuals(rec)
                            }
                        }
                        rec.view.invalidate()
                    }
                    4 -> { // TEXT_ALIGN (0=left, 1=center, 2=right)
                        style.textAlign = when (arg0) {
                            1 -> TextAlign.Center
                            2 -> TextAlign.Right
                            else -> TextAlign.Left
                        }
                    }
                    5 -> { // MAX_LINES
                        val lines = arg0.coerceAtLeast(0)
                        style.lineClamp = lines
                        style.textOverflow = if (lines > 0) Styles.TextOverflow.Ellipse else Styles.TextOverflow.Clip
                        backend.markDirty()
                    }
                    6 -> { // BOLD / font-weight
                        val w = when {
                            arg0 == 1 -> 700
                            arg0 >= 100 -> arg0.coerceIn(100, 900)
                            else -> 400
                        }
                        style.fontWeight = FontWeight.from(w)
                        if (rec.lastText != null && !rec.isFormattedText && rec.view is TextContainer) {
                            if (rec.styleBatched || inBatch) {
                                rec.textColorDirty = true
                            } else {
                                backend.refreshTextContainerVisuals(rec)
                            }
                        }
                        backend.markDirty()
                    }
                    7 -> { // LINE_HEIGHT (f32 dip)
                        val lh = Float.fromBits(arg0)
                        if (lh.isFinite() && lh > 0f) {
                            style.setLineHeight(lh, false)
                        }
                        backend.markDirty()
                    }
                }
            }
            NsAndroidRuntime.OP_WIDGET_IMAGE -> {
                val img = rec.view as? Img ?: return
                when (propId) {
                    2 -> { // OBJECT_FIT / STRETCH
                        img.objectFit = when (arg0) {
                            0 -> ObjectFit.None
                            2 -> ObjectFit.Cover
                            3 -> ObjectFit.Fill
                            4 -> ObjectFit.ScaleDown
                            else -> ObjectFit.Contain
                        }
                    }
                    3 -> { // TINT_COLOR (0xRRGGBBAA)
                        if (arg0 == 0) {
                            rec.imageTintArgb = 0
                            img.clearColorFilter()
                            img.drawable?.mutate()?.clearColorFilter()
                        } else {
                            val argb = NsAndroidRuntime.rgbaToAndroidColor(arg0)
                            rec.imageTintArgb = argb
                            img.setColorFilter(argb, PorterDuff.Mode.SRC_IN)
                            img.drawable?.mutate()?.setColorFilter(argb, PorterDuff.Mode.SRC_IN)
                        }
                        img.invalidate()
                    }
                }
            }
            NsAndroidRuntime.OP_WIDGET_INPUT -> applyInputNumericProp(rec, propId, arg0)
            NsAndroidRuntime.OP_WIDGET_SWITCH -> applySwitchNumericProp(rec, propId, arg0)
            NsAndroidRuntime.OP_WIDGET_SLIDER -> applySliderNumericProp(rec, propId, arg0)
        }
    }

    private fun applyViewNumericProp(
        rec: MasonNodeRecord,
        propId: Int,
        arg0: Int,
        d: Float,
        inBatch: Boolean,
    ) {
        when (propId) {
            1 -> { // CORNER_RADIUS (f32 dp)
                val dp = Float.fromBits(arg0)
                val v = if (dp.isFinite() && dp > 0f) dp else 0f
                backend.execCssDecls(rec.nodeId, "border-radius: ${v}px;")
            }
            2 -> { // BORDER_WIDTH (f32 dp)
                val dp = Float.fromBits(arg0)
                val px = if (dp.isFinite() && dp > 0f) dp * d else 0f
                val style = backend.beginStyleEdit(rec, inBatch)
                if (style != null) {
                    style.borderWidth = Rect(
                        LengthPercentage.Points(px),
                        LengthPercentage.Points(px),
                        LengthPercentage.Points(px),
                        LengthPercentage.Points(px),
                    )
                    if (px > 0f) {
                        style.setBorderStyle(BorderStyle.Solid)
                        if (!rec.borderColorApplied) {
                            style.setBorderColor(0xFF000000.toInt())
                        }
                    }
                } else {
                    val v = if (dp.isFinite() && dp > 0f) dp else 0f
                    backend.execCssDecls(rec.nodeId, "border-width: ${v}px; border-style: solid;")
                }
                backend.markDirty()
            }
            3 -> { // BORDER_COLOR (0xRRGGBBAA)
                rec.borderColorApplied = true
                val argb = NsAndroidRuntime.rgbaToAndroidColor(arg0)
                val style = backend.beginStyleEdit(rec, inBatch)
                if (style != null) {
                    style.setBorderColor(argb)
                } else {
                    val hex = String.format(Locale.US, "#%08X", arg0)
                    backend.execCssDecls(rec.nodeId, "border-color: $hex;")
                }
            }
        }
    }

    private fun applyInputNumericProp(rec: MasonNodeRecord, propId: Int, arg0: Int) {
        val et = rec.view as? EditText ?: return
        when (propId) {
            3 -> {
                rec.inputKeyboardType = arg0
                updateEditTextInputType(et, rec)
            }
            4 -> {
                rec.inputSecure = arg0 != 0
                updateEditTextInputType(et, rec)
            }
            5 -> {
                val editable = arg0 != 0
                et.isEnabled = editable
                et.isFocusable = editable
                et.isFocusableInTouchMode = editable
            }
            6 -> {
                et.filters = if (arg0 > 0) arrayOf(InputFilter.LengthFilter(arg0)) else emptyArray()
            }
            7 -> {
                if (arg0 != 0) {
                    et.requestFocus()
                    val imm = et.context.getSystemService(InputMethodManager::class.java)
                    imm?.showSoftInput(et, InputMethodManager.SHOW_IMPLICIT)
                } else {
                    et.clearFocus()
                }
            }
            8 -> {
                val dip = Float.fromBits(arg0).coerceAtLeast(1f)
                et.setTextSize(TypedValue.COMPLEX_UNIT_DIP, dip)
            }
            9 -> et.setTextColor(NsAndroidRuntime.rgbaToAndroidColor(arg0))
            10 -> et.setHintTextColor(NsAndroidRuntime.rgbaToAndroidColor(arg0))
            INPUT_MULTILINE -> {
                rec.inputMultiline = arg0 != 0
                updateEditTextInputType(et, rec)
                backend.markDirty()
            }
            INPUT_ROWS -> {
                val rows = arg0.coerceIn(1, 50)
                rec.inputRows = rows
                if (rows > 1 && !rec.inputMultiline) {
                    rec.inputMultiline = true
                    updateEditTextInputType(et, rec)
                } else {
                    applyEditTextLines(et, rec)
                }
                backend.markDirty()
            }
        }
    }

    private fun updateEditTextInputType(et: EditText, rec: MasonNodeRecord) {
        val base = when (rec.inputKeyboardType) {
            1 -> InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
            2 -> InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS
            3 -> InputType.TYPE_CLASS_PHONE
            4 -> InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            else -> InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
        }
        var finalType = if (rec.inputSecure) {
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
        } else {
            base
        }
        val multiline = rec.inputMultiline && !rec.inputSecure
        if (multiline && (finalType and InputType.TYPE_MASK_CLASS) == InputType.TYPE_CLASS_TEXT) {
            finalType = finalType or InputType.TYPE_TEXT_FLAG_MULTI_LINE
        }
        val prevSuppress = rec.suppressEvents
        rec.suppressEvents = true
        try {
            et.isSingleLine = !multiline
            et.inputType = finalType
            et.transformationMethod = if (rec.inputSecure) PasswordTransformationMethod.getInstance() else null
            applyEditTextLines(et, rec)
        } finally {
            rec.suppressEvents = prevSuppress
        }
    }

    private fun applyEditTextLines(et: EditText, rec: MasonNodeRecord) {
        if (rec.inputMultiline && !rec.inputSecure) {
            val rows = rec.inputRows.coerceAtLeast(2)
            et.minLines = rows
            et.maxLines = Int.MAX_VALUE
            et.gravity = Gravity.TOP or Gravity.START
            et.imeOptions = EditorInfo.IME_FLAG_NO_ENTER_ACTION
        } else {
            et.minLines = 1
            et.maxLines = 1
            et.gravity = Gravity.CENTER_VERTICAL or Gravity.START
            et.imeOptions = EditorInfo.IME_ACTION_DONE
        }
    }

    private fun applySwitchNumericProp(rec: MasonNodeRecord, propId: Int, arg0: Int) {
        val sw = rec.view as? SwitchCompat ?: return
        when (propId) {
            1 -> {
                val checked = arg0 != 0
                if (sw.isChecked != checked) {
                    val prevSuppress = rec.suppressEvents
                    rec.suppressEvents = true
                    try {
                        sw.isChecked = checked
                    } finally {
                        rec.suppressEvents = prevSuppress
                    }
                }
            }
            2 -> sw.isEnabled = arg0 != 0
            3 -> {
                rec.switchOnColor = NsAndroidRuntime.rgbaToAndroidColor(arg0)
                applySwitchColors(sw, rec)
            }
            4 -> {
                rec.switchOffColor = NsAndroidRuntime.rgbaToAndroidColor(arg0)
                applySwitchColors(sw, rec)
            }
        }
    }

    private fun applySwitchColors(sw: SwitchCompat, rec: MasonNodeRecord) {
        val states = arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf())
        sw.trackTintList = ColorStateList(states, intArrayOf(rec.switchOnColor, rec.switchOffColor))
    }

    private fun applySliderNumericProp(rec: MasonNodeRecord, propId: Int, arg0: Int) {
        val sb = rec.view as? SeekBar ?: return
        when (propId) {
            1 -> {
                rec.sliderValue = Float.fromBits(arg0)
                syncSeekBarProgress(sb, rec)
            }
            2 -> {
                rec.sliderMin = Float.fromBits(arg0)
                syncSeekBarProgress(sb, rec)
            }
            3 -> {
                rec.sliderMax = Float.fromBits(arg0)
                syncSeekBarProgress(sb, rec)
            }
            4 -> rec.sliderStep = Float.fromBits(arg0).coerceAtLeast(0f)
            5 -> sb.isEnabled = arg0 != 0
            6 -> {
                val tint = ColorStateList.valueOf(NsAndroidRuntime.rgbaToAndroidColor(arg0))
                sb.progressTintList = tint
                sb.thumbTintList = tint
            }
            7 -> sb.progressBackgroundTintList = ColorStateList.valueOf(NsAndroidRuntime.rgbaToAndroidColor(arg0))
        }
    }

    private fun syncSeekBarProgress(sb: SeekBar, rec: MasonNodeRecord) {
        val span = (rec.sliderMax - rec.sliderMin).coerceAtLeast(0.0001f)
        val frac = ((rec.sliderValue - rec.sliderMin) / span).coerceIn(0f, 1f)
        val targetProgress = (frac * 1000f).roundToInt()
        val prevSuppress = rec.suppressEvents
        rec.suppressEvents = true
        try {
            if (sb.max != 1000) sb.max = 1000
            if (sb.progress != targetProgress) sb.progress = targetProgress
        } finally {
            rec.suppressEvents = prevSuppress
        }
    }

    fun dispatchWidgetStr(
        opcode: Int,
        nodeId: Int,
        propId: Int,
        value: String,
        inBatch: Boolean,
    ) {
        val rec = backend.nodes[nodeId] ?: return
        val op = opcode and 0xFF
        val host = backend.host

        if ((op == NsAndroidRuntime.OP_WIDGET_TEXT || op == NsAndroidRuntime.OP_WIDGET_BUTTON) &&
            propId == NsAndroidRuntime.TEXT_PROP_FORMATTED_SPANS
        ) {
            val result = NsFormattedTextHelper.buildSpannable(value, host.getDensity()) { link ->
                host.emitNodeValueEvent(nodeId, "spanTap", link)
            } ?: return
            rec.isFormattedText = true
            rec.lastText = result.plainText
            when (val v = rec.view) {
                is MasonTextView -> v.text = result.spannable
                is TextContainer -> v.engine.textContent = result.plainText
            }
            backend.markDirty()
            return
        }

        if (propId >= NsAndroidRuntime.STR_PROP_GRID_TEMPLATE_COLUMNS &&
            propId <= NsAndroidRuntime.STR_PROP_GRID_AUTO_COLUMNS
        ) {
            applyStringCssProp(rec, propId, value)
            return
        }

        when (op) {
            NsAndroidRuntime.OP_WIDGET_TEXT, NsAndroidRuntime.OP_WIDGET_BUTTON -> {
                if (propId == 1) {
                    rec.isFormattedText = false
                    if (rec.lastText != value) {
                        rec.lastText = value
                        when (val v = rec.view) {
                            is TextContainer -> v.engine.textContent = value
                            is android.widget.TextView -> v.text = value
                        }
                        backend.markDirty()
                    }
                }
            }
            NsAndroidRuntime.OP_WIDGET_IMAGE -> {
                if (propId == 1) {
                    rec.lastImageSrc = value
                    val img = rec.view as? Img
                    if (img != null) {
                        applyImageSrc(rec, img, value)
                    }
                    backend.markDirty()
                }
            }
            NsAndroidRuntime.OP_WIDGET_INPUT -> {
                val et = rec.view as? EditText ?: return
                when (propId) {
                    1 -> {
                        if (et.text?.toString() != value) {
                            rec.suppressEvents = true
                            rec.lastText = value
                            et.setText(value)
                            et.setSelection(value.length)
                            rec.suppressEvents = false
                        }
                    }
                    2 -> et.hint = value
                }
            }
        }
    }

    private fun applyImageSrc(rec: MasonNodeRecord, img: Img, raw: String) {
        if (raw.startsWith("res://")) {
            val name = raw.removePrefix("res://").substringBeforeLast('.')
            val ctx = backend.host.getContext()
            val res = ctx.resources
            val pkg = ctx.packageName
            var resId = res.getIdentifier(name, "drawable", pkg)
            if (resId == 0) {
                resId = res.getIdentifier(name, "mipmap", pkg)
            }
            if (resId != 0) {
                val drawable = AppCompatResources.getDrawable(ctx, resId)?.mutate()
                if (drawable != null) {
                    if (rec.imageTintArgb != 0) {
                        drawable.setColorFilter(rec.imageTintArgb, PorterDuff.Mode.SRC_IN)
                    }
                    img.setImageDrawable(drawable)
                    img.invalidate()
                    return
                }
            }
        }
        img.src = raw
    }

    private fun applyStringCssProp(rec: MasonNodeRecord, propId: Int, value: String) {
        val cssProp = when (propId) {
            NsAndroidRuntime.STR_PROP_GRID_TEMPLATE_COLUMNS -> "grid-template-columns"
            NsAndroidRuntime.STR_PROP_GRID_TEMPLATE_ROWS -> "grid-template-rows"
            NsAndroidRuntime.STR_PROP_GRID_COLUMN -> "grid-column"
            NsAndroidRuntime.STR_PROP_GRID_ROW -> "grid-row"
            NsAndroidRuntime.STR_PROP_BOX_SHADOW -> "box-shadow"
            NsAndroidRuntime.STR_PROP_BACKGROUND -> "background"
            NsAndroidRuntime.STR_PROP_BORDER_RADIUS -> "border-radius"
            NsAndroidRuntime.STR_PROP_BORDER -> "border"
            NsAndroidRuntime.STR_PROP_OVERFLOW_X -> "overflow-x"
            NsAndroidRuntime.STR_PROP_OVERFLOW_Y -> "overflow-y"
            NsAndroidRuntime.STR_PROP_GRID_AUTO_FLOW -> "grid-auto-flow"
            NsAndroidRuntime.STR_PROP_GRID_AUTO_ROWS -> "grid-auto-rows"
            NsAndroidRuntime.STR_PROP_GRID_AUTO_COLUMNS -> "grid-auto-columns"
            else -> return
        }
        val safe = sanitizeCssValue(value)
        if (safe.isEmpty()) return
        backend.execCssDecls(rec.nodeId, "$cssProp: $safe;")
        if (rec.widgetOpcode == NsAndroidRuntime.OP_WIDGET_SCROLL &&
            (propId == NsAndroidRuntime.STR_PROP_OVERFLOW_X || propId == NsAndroidRuntime.STR_PROP_OVERFLOW_Y)
        ) {
            (rec.view as? TwoDScrollView)?.let { sv ->
                val norm = safe.lowercase(Locale.US)
                val scrollable = norm == "scroll" || norm == "auto"
                if (propId == NsAndroidRuntime.STR_PROP_OVERFLOW_X) {
                    sv.enableScrollX = scrollable
                    sv.isHorizontalScrollBarEnabled = scrollable
                    rec.scrollHorizontal = scrollable && !sv.enableScrollY
                    if (rec.scrollHorizontal) {
                        backend.beginStyleEdit(rec, false)?.flexDirection = FlexDirection.Row
                        backend.syncHorizontalScrollChildren(rec)
                    }
                } else {
                    sv.enableScrollY = scrollable
                    sv.isVerticalScrollBarEnabled = scrollable
                    rec.scrollHorizontal = sv.enableScrollX && !scrollable
                    if (scrollable && !sv.enableScrollX) {
                        backend.beginStyleEdit(rec, false)?.flexDirection = FlexDirection.Column
                    }
                }
            }
        }
        backend.markDirty()
    }
}
