package org.nativescript.experiment.core

import android.app.Activity
import android.app.Dialog
import android.content.Context
import android.content.ContextWrapper
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.view.WindowManager
import android.view.animation.DecelerateInterpolator
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import org.json.JSONArray
import org.nativescript.experiment.NsAndroidRuntime
import org.nativescript.experiment.NsWidgetPlugin
import org.nativescript.experiment.NsWireRegistry
import kotlin.math.roundToInt

/**
 * Universal zero-opcode Android modal bottom sheet plugin registering `"ns/BottomSheet"`.
 *
 * Uses a lightweight 0x0 anchor [View] in the layout tree and presents a real native Android
 * translucent [Dialog] with a dim scrim, rounded top corners, optional drag handle + title/subtitle,
 * crisp Material action rows with tap ripple, and outside-tap / Back dismissal.
 *
 * Emits `"actionTap"` (`"<actionId>"`) and `"dismiss"` (`"action"` | `"cancel"` | `"programmatic"`).
 */
class NsBottomSheetWidgetPlugin : NsWidgetPlugin {
    companion object {
        const val WIDGET_BOTTOM_SHEET = "ns/BottomSheet"

        private const val TAG_KEY_BOTTOM_SHEET_STATE = 0x7F0C1005
        private const val DEFAULT_SURFACE_COLOR = 0xFF161B22.toInt()
        private const val DEFAULT_TEXT_COLOR = 0xFFF1F5F9.toInt()
        private const val DEFAULT_DESTRUCTIVE_COLOR = 0xFFEF4444.toInt()
    }

    private data class SheetAction(
        val id: String,
        val title: String,
        val subtitle: String,
        val icon: String,
        val destructive: Boolean,
        val disabled: Boolean,
    )

    private class BottomSheetState(
        val nodeId: Int,
        var open: Boolean = false,
        var title: String = "",
        var subtitle: String = "",
        var actionsJson: String = "[]",
        var cancelText: String = "",
        var backgroundColor: Int = DEFAULT_SURFACE_COLOR,
        var textColor: Int = DEFAULT_TEXT_COLOR,
        var cancelable: Boolean = true,
        var dialog: Dialog? = null,
        var sheetContainer: LinearLayout? = null,
        var dismissReason: String = "cancel",
        var suppressDismissEvent: Boolean = false,
        var destroyed: Boolean = false,
    )

    override val pluginName: String = "core-bottom-sheet"

    override fun register(registry: NsWireRegistry) {
        registry.registerWidget(WIDGET_BOTTOM_SHEET) {
            create { ctx, nodeId, _ ->
                val state = BottomSheetState(nodeId = nodeId)
                View(ctx).apply {
                    layoutParams = ViewGroup.LayoutParams(0, 0)
                    visibility = View.GONE
                    setTag(TAG_KEY_BOTTOM_SHEET_STATE, state)
                }
            }

            onBoolProp("open") { view, open ->
                val state = stateOf(view) ?: return@onBoolProp
                if (state.destroyed) return@onBoolProp
                if (open) {
                    state.open = true
                    showOrRefreshDialog(view, state, animateIn = state.dialog?.isShowing != true) { eventName, value ->
                        emitValueEvent(state.nodeId, eventName, value)
                    }
                } else {
                    state.open = false
                    dismissDialog(state, reason = "programmatic", emitDismiss = false)
                }
            }

            onStrProp("title") { view, value ->
                val state = stateOf(view) ?: return@onStrProp
                state.title = value
                if (state.open && !state.destroyed) {
                    showOrRefreshDialog(view, state, animateIn = false) { eventName, v ->
                        emitValueEvent(state.nodeId, eventName, v)
                    }
                }
            }

            onStrProp("subtitle") { view, value ->
                val state = stateOf(view) ?: return@onStrProp
                state.subtitle = value
                if (state.open && !state.destroyed) {
                    showOrRefreshDialog(view, state, animateIn = false) { eventName, v ->
                        emitValueEvent(state.nodeId, eventName, v)
                    }
                }
            }

            onStrProp("actionsJson") { view, json ->
                val state = stateOf(view) ?: return@onStrProp
                state.actionsJson = json
                if (state.open && !state.destroyed) {
                    showOrRefreshDialog(view, state, animateIn = false) { eventName, v ->
                        emitValueEvent(state.nodeId, eventName, v)
                    }
                }
            }

            onStrProp("cancelText") { view, value ->
                val state = stateOf(view) ?: return@onStrProp
                state.cancelText = value
                if (state.open && !state.destroyed) {
                    showOrRefreshDialog(view, state, animateIn = false) { eventName, v ->
                        emitValueEvent(state.nodeId, eventName, v)
                    }
                }
            }

            onColorProp("backgroundColor") { view, argb ->
                val state = stateOf(view) ?: return@onColorProp
                state.backgroundColor = argb
                if (state.open && !state.destroyed) {
                    showOrRefreshDialog(view, state, animateIn = false) { eventName, v ->
                        emitValueEvent(state.nodeId, eventName, v)
                    }
                }
            }

            onColorProp("textColor") { view, argb ->
                val state = stateOf(view) ?: return@onColorProp
                state.textColor = argb
                if (state.open && !state.destroyed) {
                    showOrRefreshDialog(view, state, animateIn = false) { eventName, v ->
                        emitValueEvent(state.nodeId, eventName, v)
                    }
                }
            }

            onBoolProp("cancelable") { view, cancelable ->
                val state = stateOf(view) ?: return@onBoolProp
                state.cancelable = cancelable
                state.dialog?.setCancelable(cancelable)
                state.dialog?.setCanceledOnTouchOutside(cancelable)
            }

            onDestroy { view: View ->
                val state = stateOf(view)
                if (state != null) {
                    state.destroyed = true
                    state.open = false
                    dismissDialog(state, reason = "programmatic", emitDismiss = false)
                }
                view.setTag(TAG_KEY_BOTTOM_SHEET_STATE, null)
            }
        }
    }

    private fun stateOf(view: View): BottomSheetState? {
        return view.getTag(TAG_KEY_BOTTOM_SHEET_STATE) as? BottomSheetState
    }

    private fun resolveActivity(view: View): Activity? {
        NsAndroidRuntime.getInstanceOrNull()?.getActivity()?.let { act ->
            if (!act.isFinishing && !act.isDestroyed) return act
        }
        var cur: Context? = view.context
        while (cur is ContextWrapper) {
            if (cur is Activity) {
                return if (!cur.isFinishing && !cur.isDestroyed) cur else null
            }
            cur = cur.baseContext
        }
        return null
    }

    private fun parseActions(json: String): List<SheetAction> {
        val trimmed = json.trim()
        if (trimmed.isEmpty() || trimmed == "[]") return emptyList()
        val arr = try {
            JSONArray(trimmed)
        } catch (_: Throwable) {
            return emptyList()
        }
        val out = ArrayList<SheetAction>(arr.length())
        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            val id = obj.optString("id", "").ifEmpty { "action-$i" }
            val title = obj.optString("title", id)
            val subtitle = obj.optString("subtitle", "")
            val icon = obj.optString("icon", "")
            val destructive = obj.optBoolean("destructive", false)
            val disabled = obj.optBoolean("disabled", false)
            out.add(SheetAction(id, title, subtitle, icon, destructive, disabled))
        }
        return out
    }

    private fun showOrRefreshDialog(
        anchor: View,
        state: BottomSheetState,
        animateIn: Boolean,
        emit: (eventName: String, value: String) -> Unit,
    ) {
        val activity = resolveActivity(anchor) ?: return
        val d = activity.resources.displayMetrics.density.coerceAtLeast(1f)

        val existing = state.dialog
        if (existing != null && existing.isShowing && state.sheetContainer != null) {
            populateSheetContainer(activity, state.sheetContainer!!, state, d, emit)
            return
        }

        val dialog = Dialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE)
        dialog.setCancelable(state.cancelable)
        dialog.setCanceledOnTouchOutside(state.cancelable)

        val rootScrim = FrameLayout(activity).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
            setBackgroundColor(Color.argb(145, 0, 0, 0))
            setOnClickListener {
                if (state.cancelable) {
                    state.dismissReason = "cancel"
                    dialog.dismiss()
                }
            }
        }

        val sheet = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            isClickable = true
            isFocusable = true
            val maxWidth = ViewGroup.LayoutParams.MATCH_PARENT
            layoutParams = FrameLayout.LayoutParams(
                maxWidth,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM,
            )
        }

        populateSheetContainer(activity, sheet, state, d, emit)
        rootScrim.addView(sheet)
        dialog.setContentView(rootScrim)

        dialog.window?.apply {
            setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
            setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT)
            setGravity(Gravity.BOTTOM)
        }

        state.dismissReason = "cancel"
        dialog.setOnDismissListener {
            val wasOpen = state.open
            state.open = false
            state.dialog = null
            state.sheetContainer = null
            if (!state.destroyed && !state.suppressDismissEvent && wasOpen) {
                emit("dismiss", state.dismissReason)
            }
            state.suppressDismissEvent = false
        }

        state.dialog = dialog
        state.sheetContainer = sheet

        try {
            dialog.show()
            if (animateIn) {
                sheet.translationY = 220f * d
                sheet.animate()
                    .translationY(0f)
                    .setDuration(210L)
                    .setInterpolator(DecelerateInterpolator())
                    .start()
            }
        } catch (_: Throwable) {
            state.dialog = null
            state.sheetContainer = null
            state.open = false
        }
    }

    private fun populateSheetContainer(
        ctx: Context,
        sheet: LinearLayout,
        state: BottomSheetState,
        d: Float,
        emit: (eventName: String, value: String) -> Unit,
    ) {
        sheet.removeAllViews()
        val cornerPx = 20f * d
        sheet.background = GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            setColor(state.backgroundColor)
            cornerRadii = floatArrayOf(cornerPx, cornerPx, cornerPx, cornerPx, 0f, 0f, 0f, 0f)
        }
        sheet.setPadding(0, (10f * d).roundToInt(), 0, (16f * d).roundToInt())

        val subtitleColor = withAlpha(state.textColor, 0.68f)
        val dividerColor = withAlpha(state.textColor, 0.14f)
        val rippleColor = withAlpha(state.textColor, 0.16f)

        // Drag handle pill
        val handle = View(ctx).apply {
            layoutParams = LinearLayout.LayoutParams(
                (38f * d).roundToInt(),
                (4f * d).roundToInt(),
            ).apply {
                gravity = Gravity.CENTER_HORIZONTAL
                bottomMargin = (10f * d).roundToInt()
            }
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                setColor(withAlpha(state.textColor, 0.32f))
                cornerRadius = 2f * d
            }
        }
        sheet.addView(handle)

        // Optional header (title + subtitle)
        if (state.title.isNotEmpty() || state.subtitle.isNotEmpty()) {
            val header = LinearLayout(ctx).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(
                    (20f * d).roundToInt(),
                    (4f * d).roundToInt(),
                    (20f * d).roundToInt(),
                    (12f * d).roundToInt(),
                )
            }
            if (state.title.isNotEmpty()) {
                header.addView(
                    TextView(ctx).apply {
                        text = state.title
                        setTextColor(state.textColor)
                        setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
                        setTypeface(typeface, Typeface.BOLD)
                        maxLines = 2
                        ellipsize = TextUtils.TruncateAt.END
                    },
                )
            }
            if (state.subtitle.isNotEmpty()) {
                header.addView(
                    TextView(ctx).apply {
                        text = state.subtitle
                        setTextColor(subtitleColor)
                        setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
                        setPadding(0, (3f * d).roundToInt(), 0, 0)
                        maxLines = 3
                        ellipsize = TextUtils.TruncateAt.END
                    },
                )
            }
            sheet.addView(header)
            sheet.addView(makeDivider(ctx, dividerColor, d))
        }

        // Scrollable action list
        val actions = parseActions(state.actionsJson)
        val listLayout = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
            )
        }

        for (action in actions) {
            val row = buildActionRow(
                ctx = ctx,
                action = action,
                d = d,
                textColor = state.textColor,
                subtitleColor = subtitleColor,
                rippleColor = rippleColor,
                surfaceColor = state.backgroundColor,
            ) {
                if (!action.disabled && !state.destroyed) {
                    state.dismissReason = "action"
                    emit("actionTap", action.id)
                    state.dialog?.dismiss()
                }
            }
            listLayout.addView(row)
        }

        val maxScrollPx = (ctx.resources.displayMetrics.heightPixels * 0.58f).roundToInt().coerceAtLeast((240f * d).roundToInt())
        val scroll = ScrollView(ctx).apply {
            isFillViewport = false
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
            )
            addView(listLayout)
        }
        // Constrain tall lists safely via measure cap
        if (actions.size > 7) {
            scroll.layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                maxScrollPx,
            )
        }
        sheet.addView(scroll)

        // Optional explicit cancel button row
        if (state.cancelText.isNotEmpty()) {
            sheet.addView(makeDivider(ctx, dividerColor, d))
            val cancelRow = TextView(ctx).apply {
                text = state.cancelText
                gravity = Gravity.CENTER
                setTextColor(subtitleColor)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
                setTypeface(typeface, Typeface.BOLD)
                minimumHeight = (50f * d).roundToInt()
                setPadding((20f * d).roundToInt(), (12f * d).roundToInt(), (20f * d).roundToInt(), (12f * d).roundToInt())
                background = RippleDrawable(
                    ColorStateList.valueOf(rippleColor),
                    ColorDrawable(state.backgroundColor),
                    null,
                )
                setOnClickListener {
                    state.dismissReason = "cancel"
                    state.dialog?.dismiss()
                }
            }
            sheet.addView(cancelRow)
        }
    }

    private fun buildActionRow(
        ctx: Context,
        action: SheetAction,
        d: Float,
        textColor: Int,
        subtitleColor: Int,
        rippleColor: Int,
        surfaceColor: Int,
        onClick: () -> Unit,
    ): View {
        val row = LinearLayout(ctx).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = (52f * d).roundToInt()
            setPadding(
                (20f * d).roundToInt(),
                (12f * d).roundToInt(),
                (20f * d).roundToInt(),
                (12f * d).roundToInt(),
            )
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
            )
            isEnabled = !action.disabled
            isClickable = !action.disabled
            alpha = if (action.disabled) 0.45f else 1f
            background = RippleDrawable(
                ColorStateList.valueOf(rippleColor),
                ColorDrawable(surfaceColor),
                null,
            )
            if (!action.disabled) {
                setOnClickListener { onClick() }
            }
        }

        val rowColor = if (action.destructive) DEFAULT_DESTRUCTIVE_COLOR else textColor

        if (action.icon.isNotEmpty()) {
            row.addView(
                TextView(ctx).apply {
                    text = action.icon
                    setTextColor(rowColor)
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
                    layoutParams = LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                    ).apply {
                        marginEnd = (14f * d).roundToInt()
                    }
                },
            )
        }

        val textCol = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }

        textCol.addView(
            TextView(ctx).apply {
                text = action.title
                setTextColor(rowColor)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 15.5f)
                setTypeface(typeface, if (action.destructive) Typeface.BOLD else Typeface.NORMAL)
                maxLines = 2
                ellipsize = TextUtils.TruncateAt.END
            },
        )

        if (action.subtitle.isNotEmpty()) {
            textCol.addView(
                TextView(ctx).apply {
                    text = action.subtitle
                    setTextColor(subtitleColor)
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
                    setPadding(0, (2f * d).roundToInt(), 0, 0)
                    maxLines = 2
                    ellipsize = TextUtils.TruncateAt.END
                },
            )
        }

        row.addView(textCol)
        return row
    }

    private fun makeDivider(ctx: Context, color: Int, d: Float): View {
        return View(ctx).apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                (1f * d).roundToInt().coerceAtLeast(1),
            )
            setBackgroundColor(color)
        }
    }

    private fun dismissDialog(state: BottomSheetState, reason: String, emitDismiss: Boolean) {
        state.dismissReason = reason
        state.suppressDismissEvent = !emitDismiss
        val dlg = state.dialog
        state.dialog = null
        state.sheetContainer = null
        if (dlg != null) {
            try {
                if (dlg.isShowing) {
                    dlg.dismiss()
                }
            } catch (_: Throwable) {
                // Ignore WindowManager detach races during Activity destroy.
            }
        }
    }

    private fun withAlpha(color: Int, factor: Float): Int {
        val alpha = (Color.alpha(color) * factor).roundToInt().coerceIn(0, 255)
        return Color.argb(alpha, Color.red(color), Color.green(color), Color.blue(color))
    }
}
