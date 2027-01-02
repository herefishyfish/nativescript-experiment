package org.nativescript.experiment.core

import android.content.res.ColorStateList
import android.view.View
import android.view.ViewGroup
import android.widget.ProgressBar
import org.nativescript.experiment.NsWidgetPlugin
import org.nativescript.experiment.NsWireRegistry
import kotlin.math.roundToInt

/**
 * Universal zero-opcode Android progress widget plugin registering:
 * - `"ns/ActivityIndicator"` (indeterminate native spinner `ProgressBar`)
 * - `"ns/Progress"` (determinate horizontal `ProgressBar` with float precision)
 *
 * Auto-discovered by both MasonKit and Standard backends via `NsWidgetPlugin` SPI.
 */
class NsProgressWidgetPlugin : NsWidgetPlugin {
    companion object {
        const val WIDGET_ACTIVITY_INDICATOR = "ns/ActivityIndicator"
        const val WIDGET_PROGRESS = "ns/Progress"

        private const val TAG_KEY_ACTIVITY_INDICATOR_STATE = 0x7F0C1002
        private const val TAG_KEY_PROGRESS_STATE = 0x7F0C1003
        private const val PROGRESS_SCALE_MAX = 10000
    }

    private class ActivityIndicatorState(
        var busy: Boolean = true,
    )

    private class ProgressState(
        var value: Float = 0f,
        var maxValue: Float = 100f,
    )

    override val pluginName: String = "core-progress"

    override fun register(registry: NsWireRegistry) {
        registerActivityIndicator(registry)
        registerProgress(registry)
    }

    private fun registerActivityIndicator(registry: NsWireRegistry) {
        registry.registerWidget(WIDGET_ACTIVITY_INDICATOR) {
            create { ctx, _, _ ->
                val d = density.coerceAtLeast(1f)
                val defaultSizePx = (32f * d).roundToInt().coerceAtLeast(1)
                val state = ActivityIndicatorState(busy = true)
                ProgressBar(ctx, null, android.R.attr.progressBarStyle).apply {
                    isIndeterminate = true
                    layoutParams = ViewGroup.LayoutParams(defaultSizePx, defaultSizePx)
                    visibility = View.VISIBLE
                    setTag(TAG_KEY_ACTIVITY_INDICATOR_STATE, state)
                }
            }

            onBoolProp("busy") { view, busy ->
                val state = view.getTag(TAG_KEY_ACTIVITY_INDICATOR_STATE) as? ActivityIndicatorState
                state?.busy = busy
                view.visibility = if (busy) View.VISIBLE else View.GONE
            }

            onColorProp("color") { view, argb ->
                val pb = view as? ProgressBar ?: return@onColorProp
                pb.indeterminateTintList = ColorStateList.valueOf(argb)
                pb.indeterminateDrawable?.mutate()?.setTint(argb)
                pb.invalidate()
            }

            onDestroy { view: View ->
                view.setTag(TAG_KEY_ACTIVITY_INDICATOR_STATE, null)
            }
        }
    }

    private fun registerProgress(registry: NsWireRegistry) {
        registry.registerWidget(WIDGET_PROGRESS) {
            create { ctx, _, _ ->
                val d = density.coerceAtLeast(1f)
                val defaultHeightPx = (6f * d).roundToInt().coerceAtLeast(2)
                val state = ProgressState()
                ProgressBar(ctx, null, android.R.attr.progressBarStyleHorizontal).apply {
                    isIndeterminate = false
                    max = PROGRESS_SCALE_MAX
                    progress = 0
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        defaultHeightPx,
                    )
                    setTag(TAG_KEY_PROGRESS_STATE, state)
                }
            }

            onF32Prop("value") { view, rawVal ->
                val pb = view as? ProgressBar ?: return@onF32Prop
                val state = view.getTag(TAG_KEY_PROGRESS_STATE) as? ProgressState ?: return@onF32Prop
                state.value = if (rawVal.isFinite()) rawVal else 0f
                syncProgressBar(pb, state)
            }

            onF32Prop("maxValue") { view, rawMax ->
                val pb = view as? ProgressBar ?: return@onF32Prop
                val state = view.getTag(TAG_KEY_PROGRESS_STATE) as? ProgressState ?: return@onF32Prop
                state.maxValue = if (rawMax.isFinite() && rawMax > 0f) rawMax else 100f
                syncProgressBar(pb, state)
            }

            onColorProp("color") { view, argb ->
                val pb = view as? ProgressBar ?: return@onColorProp
                pb.progressTintList = ColorStateList.valueOf(argb)
                pb.invalidate()
            }

            onColorProp("backgroundColor") { view, argb ->
                val pb = view as? ProgressBar ?: return@onColorProp
                pb.progressBackgroundTintList = ColorStateList.valueOf(argb)
                pb.invalidate()
            }

            onDestroy { view: View ->
                view.setTag(TAG_KEY_PROGRESS_STATE, null)
            }
        }
    }

    private fun syncProgressBar(pb: ProgressBar, state: ProgressState) {
        val maxVal = state.maxValue.coerceAtLeast(0.0001f)
        val ratio = (state.value / maxVal).coerceIn(0f, 1f)
        pb.max = PROGRESS_SCALE_MAX
        pb.progress = (ratio * PROGRESS_SCALE_MAX.toFloat()).roundToInt().coerceIn(0, PROGRESS_SCALE_MAX)
    }
}
