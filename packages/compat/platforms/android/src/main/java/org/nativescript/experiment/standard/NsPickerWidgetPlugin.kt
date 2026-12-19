package org.nativescript.experiment.standard

import android.os.Build
import android.view.View
import android.widget.DatePicker
import android.widget.EditText
import android.widget.NumberPicker
import android.widget.TimePicker
import org.json.JSONArray
import org.nativescript.experiment.NsWidgetPlugin
import org.nativescript.experiment.NsWireRegistry
import java.util.Calendar
import java.util.GregorianCalendar

/**
 * Zero-opcode Android picker widget plugin shipped by `@ns-experiment/compat`, discovered
 * automatically via `META-INF/services/org.nativescript.experiment.NsWidgetPlugin`.
 *
 * Registers `"standard/ListPicker"`, `"standard/DatePicker"`, and `"standard/TimePicker"`
 * strictly through [NsWireRegistry]'s builder DSL with zero hardcoded opcode numbers.
 */
class NsPickerWidgetPlugin : NsWidgetPlugin {
    companion object {
        const val WIDGET_LIST_PICKER = "standard/ListPicker"
        const val WIDGET_DATE_PICKER = "standard/DatePicker"
        const val WIDGET_TIME_PICKER = "standard/TimePicker"

        // Positive app-namespace tag keys (>= 0x02000000), disjoint from NsStandardWidgetPlugin
        private const val TAG_KEY_LIST_PICKER_STATE = 0x7F0BADC2
        private const val TAG_KEY_DATE_PICKER_STATE = 0x7F0BADC3
        private const val TAG_KEY_TIME_PICKER_STATE = 0x7F0BADC4

        // Safe Android DatePicker default bounds when clearing min/max constraints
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

    private class TimePickerState(
        var hour: Int,
        var minute: Int,
        var minHour: Int = 0,
        var minMinute: Int = 0,
        var maxHour: Int = 23,
        var maxMinute: Int = 59,
        var minuteInterval: Int = 1,
        var suppressEvents: Boolean = false,
        var destroyed: Boolean = false,
    )

    override val pluginName: String = "standard-pickers"

    override fun register(registry: NsWireRegistry) {
        registerListPicker(registry)
        registerDatePicker(registry)
        registerTimePicker(registry)
    }

    /* ============================================================================
     * standard/ListPicker (android.widget.NumberPicker)
     * ============================================================================ */

    private fun registerListPicker(registry: NsWireRegistry) {
        registry.registerWidget(WIDGET_LIST_PICKER) {
            create { ctx, nodeId, _ ->
                val state = ListPickerState()
                NumberPicker(ctx).apply {
                    descendantFocusability = NumberPicker.FOCUS_BLOCK_DESCENDANTS
                    minValue = 0
                    maxValue = 0
                    value = 0
                    setTag(TAG_KEY_LIST_PICKER_STATE, state)
                    setOnValueChangedListener { _, _, newVal ->
                        if (state.suppressEvents || state.destroyed) return@setOnValueChangedListener
                        state.selectedIndex = newVal
                        emitValueEvent(nodeId, "selectedIndexChange", newVal.toString())
                    }
                }
            }

            onStrProp("itemsJson") { view, json ->
                val picker = view as? NumberPicker ?: return@onStrProp
                val state = view.getTag(TAG_KEY_LIST_PICKER_STATE) as? ListPickerState ?: return@onStrProp
                val items = parseItemsJson(json)
                state.suppressEvents = true
                try {
                    // Always clear displayedValues BEFORE mutating minValue/maxValue
                    // to prevent NumberPicker ArrayIndexOutOfBoundsException on resize.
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
                val state = view.getTag(TAG_KEY_LIST_PICKER_STATE) as? ListPickerState ?: return@onI32Prop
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

            onI32Prop("color") { view, argb ->
                val picker = view as? NumberPicker ?: return@onI32Prop
                applyNumberPickerTextColor(picker, argb)
            }

            onI32Prop("wrapSelectorWheel") { view, raw ->
                val picker = view as? NumberPicker ?: return@onI32Prop
                val state = view.getTag(TAG_KEY_LIST_PICKER_STATE) as? ListPickerState
                val wrap = raw != 0
                state?.wrapSelectorWheel = wrap
                picker.wrapSelectorWheel = wrap
            }

            onI32Prop("enabled") { view, raw ->
                view.isEnabled = raw != 0
            }

            onDestroy { view: View ->
                val state = view.getTag(TAG_KEY_LIST_PICKER_STATE) as? ListPickerState
                if (state != null) {
                    state.destroyed = true
                    state.suppressEvents = true
                }
                (view as? NumberPicker)?.setOnValueChangedListener(null)
                view.setTag(TAG_KEY_LIST_PICKER_STATE, null)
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

    private fun applyNumberPickerTextColor(picker: NumberPicker, argb: Int) {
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

    /* ============================================================================
     * standard/DatePicker (android.widget.DatePicker)
     * ============================================================================ */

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
                    setTag(TAG_KEY_DATE_PICKER_STATE, state)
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
                val state = view.getTag(TAG_KEY_DATE_PICKER_STATE) as? DatePickerState ?: return@onI32Prop
                state.year = year
                applyDateState(picker, state)
            }

            onI32Prop("month") { view, month1To12 ->
                val picker = view as? DatePicker ?: return@onI32Prop
                val state = view.getTag(TAG_KEY_DATE_PICKER_STATE) as? DatePickerState ?: return@onI32Prop
                state.month1To12 = month1To12.coerceIn(1, 12)
                applyDateState(picker, state)
            }

            onI32Prop("day") { view, day ->
                val picker = view as? DatePicker ?: return@onI32Prop
                val state = view.getTag(TAG_KEY_DATE_PICKER_STATE) as? DatePickerState ?: return@onI32Prop
                state.day = day.coerceIn(1, 31)
                applyDateState(picker, state)
            }

            onStrProp("minDateMs") { view, raw ->
                val picker = view as? DatePicker ?: return@onStrProp
                val state = view.getTag(TAG_KEY_DATE_PICKER_STATE) as? DatePickerState ?: return@onStrProp
                val ms = if (raw.isBlank()) DEFAULT_MIN_DATE_MS else raw.trim().toLongOrNull() ?: return@onStrProp
                state.suppressEvents = true
                try {
                    val curMax = picker.maxDate
                    if (curMax > 0L && ms > curMax) {
                        picker.maxDate = ms
                    }
                    picker.minDate = ms
                } catch (_: IllegalArgumentException) {
                    // Guard against out-of-range calendar bounds on OEM ROMs
                } finally {
                    state.suppressEvents = false
                }
            }

            onStrProp("maxDateMs") { view, raw ->
                val picker = view as? DatePicker ?: return@onStrProp
                val state = view.getTag(TAG_KEY_DATE_PICKER_STATE) as? DatePickerState ?: return@onStrProp
                val ms = if (raw.isBlank()) DEFAULT_MAX_DATE_MS else raw.trim().toLongOrNull() ?: return@onStrProp
                state.suppressEvents = true
                try {
                    val curMin = picker.minDate
                    if (curMin > 0L && ms < curMin) {
                        picker.minDate = ms
                    }
                    picker.maxDate = ms
                } catch (_: IllegalArgumentException) {
                    // Guard against out-of-range calendar bounds on OEM ROMs
                } finally {
                    state.suppressEvents = false
                }
            }

            onI32Prop("enabled") { view, raw ->
                view.isEnabled = raw != 0
            }

            onDestroy { view: View ->
                val state = view.getTag(TAG_KEY_DATE_PICKER_STATE) as? DatePickerState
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
                view.setTag(TAG_KEY_DATE_PICKER_STATE, null)
            }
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

    /* ============================================================================
     * standard/TimePicker (android.widget.TimePicker)
     * ============================================================================ */

    private fun registerTimePicker(registry: NsWireRegistry) {
        registry.registerWidget(WIDGET_TIME_PICKER) {
            create { ctx, nodeId, _ ->
                val now = Calendar.getInstance()
                val state = TimePickerState(
                    hour = now.get(Calendar.HOUR_OF_DAY),
                    minute = now.get(Calendar.MINUTE),
                )
                TimePicker(ctx).apply {
                    setTag(TAG_KEY_TIME_PICKER_STATE, state)
                    setOnTimeChangedListener { view, hourOfDay, minute ->
                        if (state.suppressEvents || state.destroyed) return@setOnTimeChangedListener
                        val packed = normalizeTime(hourOfDay, minute, state)
                        val nh = packed ushr 8
                        val nm = packed and 0xFF
                        if (nh != hourOfDay || nm != minute) {
                            writeTimePickerValue(view, state, nh, nm)
                        }
                        state.hour = nh
                        state.minute = nm
                        emitValueEvent(nodeId, "timeChange", "$nh:$nm")
                    }
                }
            }

            onI32Prop("hour") { view, rawHour ->
                val picker = view as? TimePicker ?: return@onI32Prop
                val state = view.getTag(TAG_KEY_TIME_PICKER_STATE) as? TimePickerState ?: return@onI32Prop
                state.hour = rawHour.coerceIn(0, 23)
                applyTimeState(picker, state)
            }

            onI32Prop("minute") { view, rawMinute ->
                val picker = view as? TimePicker ?: return@onI32Prop
                val state = view.getTag(TAG_KEY_TIME_PICKER_STATE) as? TimePickerState ?: return@onI32Prop
                state.minute = rawMinute.coerceIn(0, 59)
                applyTimeState(picker, state)
            }

            onI32Prop("minHour") { view, raw ->
                val picker = view as? TimePicker ?: return@onI32Prop
                val state = view.getTag(TAG_KEY_TIME_PICKER_STATE) as? TimePickerState ?: return@onI32Prop
                state.minHour = raw.coerceIn(0, 23)
                applyTimeState(picker, state)
            }

            onI32Prop("minMinute") { view, raw ->
                val picker = view as? TimePicker ?: return@onI32Prop
                val state = view.getTag(TAG_KEY_TIME_PICKER_STATE) as? TimePickerState ?: return@onI32Prop
                state.minMinute = raw.coerceIn(0, 59)
                applyTimeState(picker, state)
            }

            onI32Prop("maxHour") { view, raw ->
                val picker = view as? TimePicker ?: return@onI32Prop
                val state = view.getTag(TAG_KEY_TIME_PICKER_STATE) as? TimePickerState ?: return@onI32Prop
                state.maxHour = raw.coerceIn(0, 23)
                applyTimeState(picker, state)
            }

            onI32Prop("maxMinute") { view, raw ->
                val picker = view as? TimePicker ?: return@onI32Prop
                val state = view.getTag(TAG_KEY_TIME_PICKER_STATE) as? TimePickerState ?: return@onI32Prop
                state.maxMinute = raw.coerceIn(0, 59)
                applyTimeState(picker, state)
            }

            onI32Prop("minuteInterval") { view, raw ->
                val picker = view as? TimePicker ?: return@onI32Prop
                val state = view.getTag(TAG_KEY_TIME_PICKER_STATE) as? TimePickerState ?: return@onI32Prop
                state.minuteInterval = raw.coerceAtLeast(1)
                applyTimeState(picker, state)
            }

            onI32Prop("is24HourView") { view, raw ->
                val picker = view as? TimePicker ?: return@onI32Prop
                val state = view.getTag(TAG_KEY_TIME_PICKER_STATE) as? TimePickerState
                state?.suppressEvents = true
                try {
                    picker.setIs24HourView(raw != 0)
                } finally {
                    state?.suppressEvents = false
                }
            }

            onI32Prop("enabled") { view, raw ->
                view.isEnabled = raw != 0
            }

            onDestroy { view: View ->
                val state = view.getTag(TAG_KEY_TIME_PICKER_STATE) as? TimePickerState
                if (state != null) {
                    state.destroyed = true
                    state.suppressEvents = true
                }
                (view as? TimePicker)?.setOnTimeChangedListener(null)
                view.setTag(TAG_KEY_TIME_PICKER_STATE, null)
            }
        }
    }

    /** Packs normalized `(hour, minute)` into `(hour << 8) | minute` with zero allocation. */
    private fun normalizeTime(rawHour: Int, rawMinute: Int, state: TimePickerState): Int {
        var h = rawHour.coerceIn(0, 23)
        var m = rawMinute.coerceIn(0, 59)
        val interval = state.minuteInterval.coerceAtLeast(1)
        if (interval > 1) {
            val maxSnap = (59 / interval) * interval
            m = (((m + interval / 2) / interval) * interval).coerceIn(0, maxSnap)
        }
        val minTotal = state.minHour.coerceIn(0, 23) * 60 + state.minMinute.coerceIn(0, 59)
        val maxTotal = state.maxHour.coerceIn(0, 23) * 60 + state.maxMinute.coerceIn(0, 59)
        if (minTotal <= maxTotal) {
            val total = (h * 60 + m).coerceIn(minTotal, maxTotal)
            h = total / 60
            m = total % 60
        }
        return (h shl 8) or (m and 0xFF)
    }

    private fun applyTimeState(picker: TimePicker, state: TimePickerState) {
        val packed = normalizeTime(state.hour, state.minute, state)
        val nh = packed ushr 8
        val nm = packed and 0xFF
        state.hour = nh
        state.minute = nm
        writeTimePickerValue(picker, state, nh, nm)
    }

    @Suppress("DEPRECATION")
    private fun writeTimePickerValue(picker: TimePicker, state: TimePickerState, hour: Int, minute: Int) {
        state.suppressEvents = true
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                picker.hour = hour
                picker.minute = minute
            } else {
                picker.currentHour = hour
                picker.currentMinute = minute
            }
        } finally {
            state.suppressEvents = false
        }
    }
}
