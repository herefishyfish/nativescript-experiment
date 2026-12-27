package org.nativescript.experiment.navigation

import android.content.Context
import android.graphics.Color
import android.text.SpannableString
import android.text.style.ForegroundColorSpan
import android.view.MenuItem
import android.view.View
import android.view.ViewGroup
import androidx.appcompat.graphics.drawable.DrawerArrowDrawable
import androidx.appcompat.widget.Toolbar
import org.json.JSONArray
import org.nativescript.experiment.NsWidgetPlugin
import org.nativescript.experiment.NsWireRegistry
import kotlin.math.roundToInt

/**
 * Zero-opcode Android widget plugin registering `"ns/ActionBar"` backed by a real
 * native `androidx.appcompat.widget.Toolbar`.
 *
 * Emits `"navigationTap"` (`"back"`) and `"actionTap"` (`"<actionId>"`) value events.
 */
class NsActionBarWidgetPlugin : NsWidgetPlugin {
    companion object {
        const val WIDGET_ACTION_BAR = "ns/ActionBar"

        // Positive app-namespace tag key (>= 0x02000000) for per-Toolbar state
        private const val TAG_KEY_ACTION_BAR_STATE = 0x7F0A4B01
    }

    private class ActionBarState(
        val nodeId: Int,
        var tintColor: Int = Color.WHITE,
        var showBackButton: Boolean = false,
        var actionsJson: String = "[]",
        val menuIdToActionId: MutableMap<Int, String> = LinkedHashMap(),
        var destroyed: Boolean = false,
    )

    override val pluginName: String = "navigation-action-bar"

    override fun register(registry: NsWireRegistry) {
        registry.registerWidget(WIDGET_ACTION_BAR) {
            create { ctx, nodeId, _ ->
                val state = ActionBarState(nodeId = nodeId)
                val minHeightPx = (56f * density).roundToInt().coerceAtLeast(1)
                Toolbar(ctx).apply {
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        minHeightPx,
                    )
                    minimumHeight = minHeightPx
                    elevation = 4f * density
                    setBackgroundColor(Color.parseColor("#1E293B"))
                    setTitleTextColor(state.tintColor)
                    setSubtitleTextColor(withAlpha(state.tintColor, 0.78f))
                    setTag(TAG_KEY_ACTION_BAR_STATE, state)
                    setNavigationOnClickListener {
                        if (!state.destroyed) {
                            emitValueEvent(nodeId, "navigationTap", "back")
                        }
                    }
                    setOnMenuItemClickListener { item ->
                        if (state.destroyed) return@setOnMenuItemClickListener false
                        val actionId = state.menuIdToActionId[item.itemId]
                            ?: item.title?.toString()
                            ?: item.itemId.toString()
                        emitValueEvent(nodeId, "actionTap", actionId)
                        true
                    }
                }
            }

            onStrProp("title") { view, value ->
                val toolbar = view as? Toolbar ?: return@onStrProp
                toolbar.title = value
                relayoutToolbar(toolbar)
            }

            onStrProp("subtitle") { view, value ->
                val toolbar = view as? Toolbar ?: return@onStrProp
                toolbar.subtitle = value.ifEmpty { null }
                relayoutToolbar(toolbar)
            }

            onColorProp("backgroundColor") { view, argb ->
                view.setBackgroundColor(argb)
            }

            onColorProp("tintColor") { view, argb ->
                val toolbar = view as? Toolbar ?: return@onColorProp
                val state = stateOf(view) ?: return@onColorProp
                state.tintColor = argb
                toolbar.setTitleTextColor(argb)
                toolbar.setSubtitleTextColor(withAlpha(argb, 0.78f))
                applyBackButton(toolbar.context, toolbar, state)
                applyActions(toolbar, state)
                relayoutToolbar(toolbar)
            }

            onBoolProp("showBackButton") { view, show ->
                val toolbar = view as? Toolbar ?: return@onBoolProp
                val state = stateOf(view) ?: return@onBoolProp
                state.showBackButton = show
                applyBackButton(toolbar.context, toolbar, state)
                relayoutToolbar(toolbar)
            }

            onStrProp("actionsJson") { view, json ->
                val toolbar = view as? Toolbar ?: return@onStrProp
                val state = stateOf(view) ?: return@onStrProp
                state.actionsJson = json
                applyActions(toolbar, state)
                relayoutToolbar(toolbar)
            }

            onF32Prop("elevation") { view, value ->
                view.elevation = value.coerceAtLeast(0f) * density
            }

            onDestroy { view: View ->
                val state = stateOf(view)
                state?.destroyed = true
                state?.menuIdToActionId?.clear()
                (view as? Toolbar)?.apply {
                    setNavigationOnClickListener(null)
                    setOnMenuItemClickListener(null)
                    menu.clear()
                }
                view.setTag(TAG_KEY_ACTION_BAR_STATE, null)
            }
        }
    }

    private fun stateOf(view: View): ActionBarState? {
        return view.getTag(TAG_KEY_ACTION_BAR_STATE) as? ActionBarState
    }

    private fun relayoutToolbar(toolbar: Toolbar) {
        toolbar.requestLayout()
        toolbar.invalidate()
        (toolbar.parent as? View)?.requestLayout()
    }

    private fun applyBackButton(ctx: Context, toolbar: Toolbar, state: ActionBarState) {
        if (!state.showBackButton) {
            toolbar.navigationIcon = null
            toolbar.navigationContentDescription = null
            return
        }
        val arrow = DrawerArrowDrawable(ctx).apply {
            progress = 1f
            color = state.tintColor
        }
        toolbar.navigationIcon = arrow
        toolbar.navigationContentDescription = "Navigate up"
    }

    private fun applyActions(toolbar: Toolbar, state: ActionBarState) {
        val menu = toolbar.menu
        menu.clear()
        state.menuIdToActionId.clear()

        val raw = state.actionsJson.trim()
        if (raw.isEmpty() || raw == "[]") return

        val array = try {
            JSONArray(raw)
        } catch (_: Throwable) {
            return
        }

        for (i in 0 until array.length()) {
            val obj = array.optJSONObject(i) ?: continue
            val id = obj.optString("id", "").ifEmpty { "action-$i" }
            val title = obj.optString("title", id)
            val enabled = obj.optBoolean("enabled", true)
            val showMode = obj.optString("showAsAction", "always")

            val styledTitle = SpannableString(title).apply {
                setSpan(
                    ForegroundColorSpan(
                        if (enabled) state.tintColor else withAlpha(state.tintColor, 0.45f),
                    ),
                    0,
                    length,
                    0,
                )
            }

            val menuItemId = i + 1
            state.menuIdToActionId[menuItemId] = id
            val item = menu.add(0, menuItemId, i, styledTitle)
            item.isEnabled = enabled
            val flags = when (showMode) {
                "never" -> MenuItem.SHOW_AS_ACTION_NEVER
                "ifRoom" -> MenuItem.SHOW_AS_ACTION_IF_ROOM or MenuItem.SHOW_AS_ACTION_WITH_TEXT
                else -> MenuItem.SHOW_AS_ACTION_ALWAYS or MenuItem.SHOW_AS_ACTION_WITH_TEXT
            }
            item.setShowAsAction(flags)
        }
    }

    private fun withAlpha(color: Int, factor: Float): Int {
        val alpha = (Color.alpha(color) * factor).roundToInt().coerceIn(0, 255)
        return Color.argb(alpha, Color.red(color), Color.green(color), Color.blue(color))
    }
}
