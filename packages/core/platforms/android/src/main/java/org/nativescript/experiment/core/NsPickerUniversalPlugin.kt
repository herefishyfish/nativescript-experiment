package org.nativescript.experiment.core

import android.os.Build
import android.view.View
import android.widget.DatePicker
import android.widget.EditText
import android.widget.NumberPicker
import org.json.JSONArray
import org.nativescript.experiment.NsWidgetPlugin
import org.nativescript.experiment.NsWireRegistry
import java.util.Calendar
import java.util.GregorianCalendar

/**
 * Universal zero-opcode Android picker widget plugin registering:
 * - `"ns/ListPicker"` (`android.widget.NumberPicker`)
 * - `"ns/DatePicker"` (`android.widget.DatePicker`)
 *
 * Uses the `"ns/"` namespace prefix so it never collides with `@ns-experiment/compat`'s
 * `"standard/ListPicker"` / `"standard/DatePicker"` plugins on `--backend=standard`.
 */
class NsPickerUniversalPlugin : NsWidgetPlugin {
    companion object {
        const val WIDGET_LIST_PICKER = "ns/ListPicker"
        const val WIDGET_DATE_PICKER = "ns/DatePicker"

        private const val TAG_KEY_NS_LIST_PICKER_STATE = 0x7F0C1006
        private const val TAG_KEY_NS_DATE_PICKER_STATE = 0x7F0C1007

        private const val DEFAULT_MIN_DATE_MS = -2208988800000L // 1900-01-01T00:00:00Z
        private const val DEFAULT_MAX_DATE_MS = 4133894400000L  // 2100-12-31T00:00:00Z
    }

    private class ListPickerState(
        var itemCount: Int = 0,
        var selectedIndex: Int = 0,
        var wrapSelectorWheel: Boolean = true,
        var suppressEvents: Boolean = false,
        var destroyed: Boolean = false,
    )

    private class DatePickerState(
        var year: Int,
        var month1To12: Int,
        var day: Int,
        var suppressEvents: Boolean = false,
        var destroyed: Boolean = false,
    )

    override val pluginName: String = "core-universal-pickers"

    override fun register(registry: NsWireRegistry) {
        registerListPicker(registry)
        registerDatePicker(registry)
    }

    private fun registerListPicker(registry: NsWireRegistry) {
        registry.registerWidget(WIDGET_LIST_PICKER) {
            create { ctx, nodeId, _ ->
                val state = ListPickerState()
                NumberPicker(ctx).apply {
                    descendantFocusability = NumberPicker.FOCUS_BLOCK_DESCENDANTS
                    minValue = 0
                    maxValue = 0
                    value = 0
                    setTag(TAG_KEY_NS_LIST_PICKER_STATE, state)
                    setOnValueChangedListener { _, _, newVal ->
                        if (state.suppressEvents || state.destroyed) return@setOnValueChangedListener
                        state.selectedIndex = newVal
                        emitValueEvent(nodeId, "selectedIndexChange", newVal.toString())
                    }
                }
            }

            onStrProp("itemsJson") { view, json ->
                val picker = view as? NumberPicker ?: return@onStrProp
                val state = view.getTag(TAG_KEY_NS_LIST_PICKER_STATE) as? ListPickerState ?: return@onStrProp
                val items = parseItemsJson(json)
                state.suppressEvents = true
                try {
                    picker.displayedValues = null
                    picker.minValue = 0
                    if (items.isEmpty()) {
                        state.itemCount = 0
                        state.selectedIndex = 0
                        picker.maxValue = 0
                        picker.value = 0
                    } else {
                        val lastIdx = items.size - 1
                        state.itemCount = items.size
                        picker.maxValue = lastIdx
                        picker.displayedValues = items
                        val clamped = state.selectedIndex.coerceIn(0, lastIdx)
                        state.selectedIndex = clamped
                        picker.value = clamped
                        picker.wrapSelectorWheel = state.wrapSelectorWheel
                    }
                } finally {
                    state.suppressEvents = false
                }
            }

            onI32Prop("selectedIndex") { view, rawIndex ->
                val picker = view as? NumberPicker ?: return@onI32Prop
                val state = view.getTag(TAG_KEY_NS_LIST_PICKER_STATE) as? ListPickerState ?: return@onI32Prop
                val target = rawIndex.coerceAtLeast(0)
                state.selectedIndex = target
                if (state.itemCount > 0) {
                    val clamped = target.coerceIn(0, state.itemCount - 1)
                    state.selectedIndex = clamped
                    state.suppressEvents = true
                    try {
                        picker.value = clamped
                    } finally {
                        state.suppressEvents = false
                    }
                }
            }

            onColorProp("color") { view, argb ->
                val picker = view as? NumberPicker ?: return@onColorProp
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    picker.textColor = argb
                } else {
                    for (i in 0 until picker.childCount) {
                        val child = picker.getChildAt(i)
                        if (child is EditText) {
                            child.setTextColor(argb)
                        }
                    }
                }
                picker.invalidate()
            }

            onBoolProp("wrapSelectorWheel") { view, wrap ->
                val picker = view as? NumberPicker ?: return@onBoolProp
                val state = view.getTag(TAG_KEY_NS_LIST_PICKER_STATE) as? ListPickerState
                state?.wrapSelectorWheel = wrap
                picker.wrapSelectorWheel = wrap
            }

            onBoolProp("enabled") { view, enabled ->
                view.isEnabled = enabled
            }

            onDestroy { view: View ->
                val state = view.getTag(TAG_KEY_NS_LIST_PICKER_STATE) as? ListPickerState
                if (state != null) {
                    state.destroyed = true
                    state.suppressEvents = true
                }
                (view as? NumberPicker)?.setOnValueChangedListener(null)
                view.setTag(TAG_KEY_NS_LIST_PICKER_STATE, null)
            }
        }
    }

    private fun registerDatePicker(registry: NsWireRegistry) {
        registry.registerWidget(WIDGET_DATE_PICKER) {
            create { ctx, nodeId, _ ->
                val now = Calendar.getInstance()
                val initYear = now.get(Calendar.YEAR)
                val initMonth0 = now.get(Calendar.MONTH)
                val initDay = now.get(Calendar.DAY_OF_MONTH)
                val state = DatePickerState(
                    year = initYear,
                    month1To12 = initMonth0 + 1,
                    day = initDay,
                )
                DatePicker(ctx).apply {
                    setTag(TAG_KEY_NS_DATE_PICKER_STATE, state)
                    state.suppressEvents = true
                    try {
                        init(initYear, initMonth0, initDay) { _, y, m0, d ->
                            if (state.suppressEvents || state.destroyed) return@init
                            val month1To12 = m0 + 1
                            state.year = y
                            state.month1To12 = month1To12
                            state.day = d
                            emitValueEvent(nodeId, "dateChange", "$y-$month1To12-$d")
                        }
                    } finally {
                        state.suppressEvents = false
                    }
                }
            }

            onI32Prop("year") { view, year ->
                val picker = view as? DatePicker ?: return@onI32Prop
                val state = view.getTag(TAG_KEY_NS_DATE_PICKER_STATE) as? DatePickerState ?: return@onI32Prop
                state.year = year
                applyDateState(picker, state)
            }

            onI32Prop("month") { view, month1To12 ->
                val picker = view as? DatePicker ?: return@onI32Prop
                val state = view.getTag(TAG_KEY_NS_DATE_PICKER_STATE) as? DatePickerState ?: return@onI32Prop
                state.month1To12 = month1To12.coerceIn(1, 12)
                applyDateState(picker, state)
            }

            onI32Prop("day") { view, day ->
                val picker = view as? DatePicker ?: return@onI32Prop
                val state = view.getTag(TAG_KEY_NS_DATE_PICKER_STATE) as? DatePickerState ?: return@onI32Prop
                state.day = day.coerceIn(1, 31)
                applyDateState(picker, state)
            }

            onStrProp("minDateMs") { view, raw ->
                val picker = view as? DatePicker ?: return@onStrProp
                val state = view.getTag(TAG_KEY_NS_DATE_PICKER_STATE) as? DatePickerState ?: return@onStrProp
                val ms = if (raw.isBlank()) DEFAULT_MIN_DATE_MS else raw.trim().toLongOrNull() ?: return@onStrProp
                state.suppressEvents = true
                try {
                    val curMax = picker.maxDate
                    if (curMax > 0L && ms > curMax) {
                        picker.maxDate = ms
                    }
                    picker.minDate = ms
                } catch (_: IllegalArgumentException) {
                    // Ignore out-of-range calendar bounds on OEM ROMs.
                } finally {
                    state.suppressEvents = false
                }
            }

            onStrProp("maxDateMs") { view, raw ->
                val picker = view as? DatePicker ?: return@onStrProp
                val state = view.getTag(TAG_KEY_NS_DATE_PICKER_STATE) as? DatePickerState ?: return@onStrProp
                val ms = if (raw.isBlank()) DEFAULT_MAX_DATE_MS else raw.trim().toLongOrNull() ?: return@onStrProp
                state.suppressEvents = true
                try {
                    val curMin = picker.minDate
                    if (curMin > 0L && ms < curMin) {
                        picker.minDate = ms
                    }
                    picker.maxDate = ms
                } catch (_: IllegalArgumentException) {
                    // Ignore out-of-range calendar bounds on OEM ROMs.
                } finally {
                    state.suppressEvents = false
                }
            }

            onBoolProp("enabled") { view, enabled ->
                view.isEnabled = enabled
            }

            onDestroy { view: View ->
                val state = view.getTag(TAG_KEY_NS_DATE_PICKER_STATE) as? DatePickerState
                if (state != null) {
                    state.destroyed = true
                    state.suppressEvents = true
                }
                val picker = view as? DatePicker
                if (picker != null) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        picker.setOnDateChangedListener(null)
                    } else {
                        picker.init(picker.year, picker.month, picker.dayOfMonth, null)
                    }
                }
                view.setTag(TAG_KEY_NS_DATE_PICKER_STATE, null)
            }
        }
    }

    private fun parseItemsJson(json: String): Array<String> {
        if (json.isBlank()) return emptyArray()
        return try {
            val arr = JSONArray(json)
            Array(arr.length()) { i -> if (arr.isNull(i)) "" else arr.optString(i, "") }
        } catch (_: Throwable) {
            emptyArray()
        }
    }

    private fun applyDateState(picker: DatePicker, state: DatePickerState) {
        val month0 = (state.month1To12 - 1).coerceIn(0, 11)
        val cal = GregorianCalendar(state.year, month0, 1)
        val maxDay = cal.getActualMaximum(Calendar.DAY_OF_MONTH)
        val clampedDay = state.day.coerceIn(1, maxDay)
        state.day = clampedDay
        state.suppressEvents = true
        try {
            picker.updateDate(state.year, month0, clampedDay)
        } finally {
            state.suppressEvents = false
        }
    }
}
