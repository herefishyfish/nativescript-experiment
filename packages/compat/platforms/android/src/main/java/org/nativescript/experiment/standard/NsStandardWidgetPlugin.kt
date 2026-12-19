package org.nativescript.experiment.standard

import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.TextView
import org.nativescript.experiment.NsWidgetPlugin
import org.nativescript.experiment.NsWireRegistry
import kotlin.math.roundToInt

/**
 * Built-in zero-opcode widget plugin shipped by `@ns-experiment/compat`, discovered
 * automatically via `META-INF/services/org.nativescript.experiment.NsWidgetPlugin`.
 *
 * Registers `"standard/Badge"` using only [NsWireRegistry]'s builder DSL with zero
 * static opcode numbers and zero edits to `NsAndroidRuntime.kt`.
 */
class NsStandardWidgetPlugin : NsWidgetPlugin {
    companion object {
        const val WIDGET_BADGE = "standard/Badge"

        private const val DEFAULT_BG_COLOR = 0xFFEF4444.toInt()
        private const val DEFAULT_TEXT_COLOR = Color.WHITE
        private const val DEFAULT_CORNER_RADIUS_DIP = 12f
        private const val DEFAULT_TEXT_SIZE_SP = 12f

        // Positive app-namespace tag key (>= 0x02000000) for per-badge pill drawable state
        private const val TAG_KEY_BADGE_STATE = 0x7F0BADC1
    }

    private class BadgeState(
        val pillDrawable: GradientDrawable,
        var hasExplicitText: Boolean = false,
        var count: Int = 0,
    )

    override val pluginName: String = "standard-widgets"

    override fun register(registry: NsWireRegistry) {
        registry.registerWidget(WIDGET_BADGE) {
            create { ctx, _, _ ->
                val d = ctx.resources.displayMetrics.density.coerceAtLeast(1f)
                val padH = (8f * d).roundToInt()
                val padV = (2f * d).roundToInt()
                val minW = (20f * d).roundToInt()

                val pill = GradientDrawable().apply {
                    shape = GradientDrawable.RECTANGLE
                    setColor(DEFAULT_BG_COLOR)
                    cornerRadius = DEFAULT_CORNER_RADIUS_DIP * d
                }

                TextView(ctx).apply {
                    gravity = Gravity.CENTER
                    maxLines = 1
                    includeFontPadding = false
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, DEFAULT_TEXT_SIZE_SP)
                    setTextColor(DEFAULT_TEXT_COLOR)
                    setTypeface(typeface, Typeface.BOLD)
                    setPadding(padH, padV, padH, padV)
                    minimumWidth = minW
                    background = pill
                    setTag(TAG_KEY_BADGE_STATE, BadgeState(pillDrawable = pill))
                }
            }

            onStrProp("text") { view, value ->
                val tv = view as? TextView ?: return@onStrProp
                val state = view.getTag(TAG_KEY_BADGE_STATE) as? BadgeState
                if (state != null) {
                    state.hasExplicitText = value.isNotEmpty()
                }
                tv.text = value
            }

            onI32Prop("backgroundColor") { view, argb ->
                val state = view.getTag(TAG_KEY_BADGE_STATE) as? BadgeState
                if (state != null) {
                    state.pillDrawable.setColor(argb)
                    view.invalidate()
                } else {
                    view.setBackgroundColor(argb)
                }
            }

            onI32Prop("textColor") { view, argb ->
                (view as? TextView)?.setTextColor(argb)
            }

            onF32Prop("cornerRadius") { view, radiusDip ->
                val state = view.getTag(TAG_KEY_BADGE_STATE) as? BadgeState ?: return@onF32Prop
                val d = view.resources.displayMetrics.density.coerceAtLeast(1f)
                val px = if (radiusDip.isFinite() && radiusDip > 0f) radiusDip * d else 0f
                state.pillDrawable.cornerRadius = px
                view.invalidate()
            }

            onI32Prop("count") { view, value ->
                val tv = view as? TextView ?: return@onI32Prop
                val state = view.getTag(TAG_KEY_BADGE_STATE) as? BadgeState
                if (state != null) {
                    state.count = value
                    if (!state.hasExplicitText) {
                        tv.text = value.toString()
                    }
                } else {
                    tv.text = value.toString()
                }
            }

            onI32Prop("tapEnabled") { view, value ->
                if (value != 0) {
                    view.isClickable = true
                    view.setOnClickListener { emitEvent(view, "tap") }
                } else {
                    view.setOnClickListener(null)
                    view.isClickable = false
                }
            }

            onDestroy { view: View ->
                view.setOnClickListener(null)
                view.setTag(TAG_KEY_BADGE_STATE, null)
            }
        }
    }
}
