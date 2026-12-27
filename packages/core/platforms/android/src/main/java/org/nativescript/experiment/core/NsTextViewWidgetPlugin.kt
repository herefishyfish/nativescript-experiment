package org.nativescript.experiment.core

import android.content.Context
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.text.Editable
import android.text.InputFilter
import android.text.InputType
import android.text.TextWatcher
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import org.nativescript.experiment.NsWidgetPlugin
import org.nativescript.experiment.NsWireRegistry
import kotlin.math.roundToInt

/**
 * Universal zero-opcode Android multiline text editor plugin registering `"ns/TextView"`
 * backed by a real multiline `android.widget.EditText`.
 *
 * Works across both MasonKit and Standard backends via [NsWireRegistry] SPI discovery.
 * Emits `"textChange"` (loop-guarded so programmatic `text` updates never echo back)
 * and `"focusChange"` (`"true"` / `"false"`).
 */
class NsTextViewWidgetPlugin : NsWidgetPlugin {
    companion object {
        const val WIDGET_TEXT_VIEW = "ns/TextView"

        private const val TAG_KEY_TEXT_VIEW_STATE = 0x7F0C1001
        private const val DEFAULT_BG_COLOR = 0x14FFFFFF
        private const val DEFAULT_TEXT_COLOR = Color.WHITE
        private const val DEFAULT_HINT_COLOR = 0xFF94A3B8.toInt()
        private const val DEFAULT_CORNER_RADIUS_DP = 10f
    }

    private class TextViewState(
        val nodeId: Int,
        val bgDrawable: GradientDrawable,
        var watcher: TextWatcher? = null,
        var suppressTextChange: Boolean = false,
        var lastKnownText: String = "",
        var editable: Boolean = true,
        var destroyed: Boolean = false,
    )

    override val pluginName: String = "core-text-view"

    override fun register(registry: NsWireRegistry) {
        registry.registerWidget(WIDGET_TEXT_VIEW) {
            create { ctx, nodeId, _ ->
                val d = density.coerceAtLeast(1f)
                val padH = (12f * d).roundToInt()
                val padV = (10f * d).roundToInt()
                val minHeightPx = (88f * d).roundToInt()

                val bg = GradientDrawable().apply {
                    shape = GradientDrawable.RECTANGLE
                    setColor(DEFAULT_BG_COLOR)
                    cornerRadius = DEFAULT_CORNER_RADIUS_DP * d
                }

                val state = TextViewState(
                    nodeId = nodeId,
                    bgDrawable = bg,
                )

                val editText = EditText(ctx).apply {
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                    )
                    minimumHeight = minHeightPx
                    state.suppressTextChange = true
                    try {
                        inputType = InputType.TYPE_CLASS_TEXT or
                            InputType.TYPE_TEXT_FLAG_MULTI_LINE or
                            InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
                        isSingleLine = false
                        gravity = Gravity.TOP or Gravity.START
                        minLines = 3
                        setHorizontallyScrolling(false)
                        isVerticalScrollBarEnabled = true
                        overScrollMode = View.OVER_SCROLL_ALWAYS
                        setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
                        setTextColor(DEFAULT_TEXT_COLOR)
                        setHintTextColor(DEFAULT_HINT_COLOR)
                        setPadding(padH, padV, padH, padV)
                        background = bg
                    } finally {
                        state.suppressTextChange = false
                    }
                    setTag(TAG_KEY_TEXT_VIEW_STATE, state)

                    // Allow vertical scrolling inside parent ScrollViews when content overflows
                    setOnTouchListener { v, event ->
                        if (v is EditText && v.hasFocus() && (v.canScrollVertically(-1) || v.canScrollVertically(1))) {
                            when (event.actionMasked) {
                                MotionEvent.ACTION_DOWN, MotionEvent.ACTION_MOVE ->
                                    v.parent?.requestDisallowInterceptTouchEvent(true)
                                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL ->
                                    v.parent?.requestDisallowInterceptTouchEvent(false)
                            }
                        }
                        false
                    }

                    setOnFocusChangeListener { _, hasFocus ->
                        if (!state.destroyed) {
                            emitValueEvent(nodeId, "focusChange", if (hasFocus) "true" else "false")
                        }
                    }
                }

                val watcher = object : TextWatcher {
                    override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
                    override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
                    override fun afterTextChanged(s: Editable?) {
                        if (state.suppressTextChange || state.destroyed) return
                        val next = s?.toString() ?: ""
                        if (next == state.lastKnownText) return
                        state.lastKnownText = next
                        emitValueEvent(nodeId, "textChange", next)
                    }
                }
                state.watcher = watcher
                editText.addTextChangedListener(watcher)
                editText
            }

            onStrProp("text") { view, value ->
                val et = view as? EditText ?: return@onStrProp
                val state = stateOf(view) ?: return@onStrProp
                val current = et.text?.toString() ?: ""
                state.lastKnownText = value
                if (current == value) return@onStrProp
                state.suppressTextChange = true
                try {
                    et.setText(value)
                    if (et.hasFocus()) {
                        et.setSelection(value.length.coerceAtMost(et.text?.length ?: 0))
                    }
                } finally {
                    state.suppressTextChange = false
                }
            }

            onStrProp("hint") { view, value ->
                (view as? EditText)?.hint = value
            }

            onColorProp("textColor") { view, argb ->
                (view as? EditText)?.setTextColor(argb)
            }

            onColorProp("hintColor") { view, argb ->
                (view as? EditText)?.setHintTextColor(argb)
            }

            onF32Prop("fontSize") { view, sp ->
                if (sp.isFinite() && sp > 0f) {
                    (view as? EditText)?.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp)
                }
            }

            onI32Prop("minLines") { view, lines ->
                (view as? EditText)?.minLines = lines.coerceAtLeast(1)
            }

            onI32Prop("maxLines") { view, lines ->
                (view as? EditText)?.maxLines = if (lines > 0) lines else Int.MAX_VALUE
            }

            onBoolProp("editable") { view, editable ->
                val et = view as? EditText ?: return@onBoolProp
                val state = stateOf(view) ?: return@onBoolProp
                state.editable = editable
                state.suppressTextChange = true
                try {
                    et.isEnabled = editable
                    et.isFocusable = editable
                    et.isFocusableInTouchMode = editable
                    et.isCursorVisible = editable
                } finally {
                    state.suppressTextChange = false
                }
            }

            onColorProp("backgroundColor") { view, argb ->
                val state = stateOf(view)
                if (state != null) {
                    state.bgDrawable.setColor(argb)
                    view.invalidate()
                } else {
                    view.setBackgroundColor(argb)
                }
            }

            onF32Prop("cornerRadius") { view, radiusDp ->
                val state = stateOf(view) ?: return@onF32Prop
                val d = view.resources.displayMetrics.density.coerceAtLeast(1f)
                state.bgDrawable.cornerRadius = if (radiusDp.isFinite() && radiusDp > 0f) radiusDp * d else 0f
                view.invalidate()
            }

            onI32Prop("maxLength") { view, maxLen ->
                val et = view as? EditText ?: return@onI32Prop
                val state = stateOf(view) ?: return@onI32Prop
                state.suppressTextChange = true
                try {
                    et.filters = if (maxLen > 0) arrayOf(InputFilter.LengthFilter(maxLen)) else emptyArray()
                } finally {
                    state.suppressTextChange = false
                }
            }

            onBoolProp("focus") { view, shouldFocus ->
                val et = view as? EditText ?: return@onBoolProp
                val imm = et.context.getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager
                if (shouldFocus) {
                    et.requestFocus()
                    imm?.showSoftInput(et, InputMethodManager.SHOW_IMPLICIT)
                } else {
                    et.clearFocus()
                    imm?.hideSoftInputFromWindow(et.windowToken, 0)
                }
            }

            onDestroy { view: View ->
                val state = stateOf(view)
                if (state != null) {
                    state.destroyed = true
                    state.suppressTextChange = true
                    state.watcher?.let { (view as? EditText)?.removeTextChangedListener(it) }
                    state.watcher = null
                }
                (view as? EditText)?.apply {
                    setOnTouchListener(null)
                    onFocusChangeListener = null
                }
                view.setTag(TAG_KEY_TEXT_VIEW_STATE, null)
            }
        }
    }

    private fun stateOf(view: View): TextViewState? {
        return view.getTag(TAG_KEY_TEXT_VIEW_STATE) as? TextViewState
    }
}
