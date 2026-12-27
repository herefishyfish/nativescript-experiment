package org.nativescript.experiment.navigation

import android.content.Context
import android.content.ContextWrapper
import android.view.View
import android.view.ViewGroup
import androidx.fragment.app.FragmentActivity
import androidx.fragment.app.FragmentContainerView
import androidx.fragment.app.FragmentManager
import org.json.JSONArray
import org.json.JSONObject
import org.nativescript.experiment.NsAndroidRuntime
import org.nativescript.experiment.NsWidgetPlugin
import org.nativescript.experiment.NsWireRegistry
import java.util.ArrayDeque
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

/**
 * Zero-opcode Android widget plugin registering `"ns/FragmentHost"` backed by a real
 * `androidx.fragment.app.FragmentContainerView` + [NsPageFragment] + `FragmentTransaction` stack.
 *
 * Supports real AndroidX Fragment 1.8+ `<objectAnimator>` transitions (`res/animator/ns_frag_*.xml`)
 * and OS-level Android 14-16 Interactive Predictive Back gestures.
 */
class NsFragmentHostPlugin : NsWidgetPlugin {
    companion object {
        const val WIDGET_FRAGMENT_HOST = "ns/FragmentHost"

        // Positive app-namespace tag key (>= 0x02000000) for per-FragmentContainerView controller
        private const val TAG_KEY_FRAGMENT_HOST = 0x7F0F4A01

        // Dedicated positive View ID range disjoint from kernel nodeIds (1..N) and Android R.id (0x7F...)
        private val nextContainerViewId = AtomicInteger(0x5F000001)
    }

    override val pluginName: String = "navigation-fragment-host"

    override fun register(registry: NsWireRegistry) {
        registry.registerWidget(WIDGET_FRAGMENT_HOST) {
            create { ctx, nodeId, _ ->
                val container = FragmentContainerView(ctx).apply {
                    id = nextContainerViewId.getAndIncrement()
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT,
                    )
                    isClickable = false
                    isFocusable = false
                }
                val ctrl = NsFragmentHostController(
                    container = container,
                    hostNodeId = nodeId,
                    emitValueEvent = { eventName, value ->
                        // Always emit with captured kernel nodeId, never container.id (generateViewId).
                        emitValueEvent(nodeId, eventName, value)
                    },
                )
                container.setTag(TAG_KEY_FRAGMENT_HOST, ctrl)
                container.addOnAttachStateChangeListener(ctrl.attachListener)
                container
            }

            onStrProp("commandJson") { view, json ->
                controllerOf(view)?.enqueueCommandJson(json)
            }

            onColorProp("backgroundColor") { view, argb ->
                view.setBackgroundColor(argb)
            }

            onDestroy { view: View ->
                val ctrl = controllerOf(view)
                if (ctrl != null) {
                    view.removeOnAttachStateChangeListener(ctrl.attachListener)
                    ctrl.destroy()
                }
                view.setTag(TAG_KEY_FRAGMENT_HOST, null)
            }
        }
    }

    private fun controllerOf(view: View): NsFragmentHostController? {
        return view.getTag(TAG_KEY_FRAGMENT_HOST) as? NsFragmentHostController
    }
}

private data class AnimatorQuad(
    val enter: Int,
    val exit: Int,
    val popEnter: Int,
    val popExit: Int,
)

private data class TrackedFragmentEntry(
    val key: String,
    val nodeId: Int,
    val backStackName: String?,
)

internal class NsFragmentHostController(
    private val container: FragmentContainerView,
    private val hostNodeId: Int,
    private val emitValueEvent: (eventName: String, value: String) -> Unit,
) {
    companion object {
        private val animatorIdCache = ConcurrentHashMap<String, Int>()
    }

    private val pendingCommands = ArrayDeque<JSONObject>()
    private val trackedStack = ArrayList<TrackedFragmentEntry>()
    private val backStackPrefix = "nsfh_${container.id}_"
    private val tagPrefix = "nsft_${container.id}_"

    private var boundFragmentManager: FragmentManager? = null
    private var destroyed = false
    private var suppressBackStackEvent = false

    private val backStackChangedListener = FragmentManager.OnBackStackChangedListener {
        if (!destroyed && !suppressBackStackEvent) {
            onNativeBackStackChanged()
        }
    }

    internal val attachListener = object : View.OnAttachStateChangeListener {
        override fun onViewAttachedToWindow(v: View) {
            if (destroyed) return
            ensureFragmentManagerBound()
            drainPendingCommands()
        }

        override fun onViewDetachedFromWindow(v: View) {
            // Keep state intact in case view is temporarily detached and re-attached.
        }
    }

    fun enqueueCommandJson(rawJson: String) {
        if (destroyed) return
        val obj = try {
            JSONObject(rawJson)
        } catch (_: Throwable) {
            return
        }
        pendingCommands.addLast(obj)
        drainPendingCommands()
    }

    fun destroy() {
        if (destroyed) return
        destroyed = true
        pendingCommands.clear()
        boundFragmentManager?.removeOnBackStackChangedListener(backStackChangedListener)
        boundFragmentManager = null
        trackedStack.clear()
    }

    private fun findFragmentActivity(context: Context?): FragmentActivity? {
        var ctx = context
        while (ctx is ContextWrapper) {
            if (ctx is FragmentActivity) return ctx
            ctx = ctx.baseContext
        }
        return NsAndroidRuntime.getInstanceOrNull()?.getFragmentActivity()
    }

    private fun ensureFragmentManagerBound(): FragmentManager? {
        val existing = boundFragmentManager
        if (existing != null && !existing.isDestroyed) {
            return existing
        }
        val activity = findFragmentActivity(container.context) ?: return null
        val fm = activity.supportFragmentManager
        if (fm.isDestroyed) return null
        boundFragmentManager = fm
        fm.addOnBackStackChangedListener(backStackChangedListener)
        return fm
    }

    private fun drainPendingCommands() {
        if (destroyed || pendingCommands.isEmpty()) return
        if (!container.isAttachedToWindow) return
        val fm = ensureFragmentManagerBound() ?: return

        while (pendingCommands.isNotEmpty() && !destroyed) {
            val cmd = pendingCommands.removeFirst()
            executeCommand(fm, cmd)
        }
    }

    private fun tagFor(key: String): String = "$tagPrefix$key"

    private fun backStackNameFor(key: String): String = "$backStackPrefix$key"

    private fun executeCommand(fm: FragmentManager, cmd: JSONObject) {
        when (cmd.optString("op", "")) {
            "setRoot" -> {
                val key = cmd.optString("key", "")
                val nodeId = cmd.optInt("nodeId", 0)
                if (key.isEmpty() || nodeId <= 0) return
                trackedStack.clear()
                trackedStack.add(TrackedFragmentEntry(key = key, nodeId = nodeId, backStackName = null))
                val fragment = NsPageFragment.newInstance(key, nodeId, hostNodeId)
                suppressBackStackEvent = true
                try {
                    fm.beginTransaction()
                        .setReorderingAllowed(true)
                        .replace(container.id, fragment, tagFor(key))
                        .commitAllowingStateLoss()
                } finally {
                    suppressBackStackEvent = false
                }
            }

            "push" -> {
                val key = cmd.optString("key", "")
                val nodeId = cmd.optInt("nodeId", 0)
                if (key.isEmpty() || nodeId <= 0) return
                val transition = cmd.optString("transition", "slide")
                val addToBackStack = cmd.optBoolean("addToBackStack", true)
                val bsName = if (addToBackStack) backStackNameFor(key) else null

                trackedStack.add(TrackedFragmentEntry(key = key, nodeId = nodeId, backStackName = bsName))
                val fragment = NsPageFragment.newInstance(key, nodeId, hostNodeId)
                val anims = resolveAnimators(container.context, transition)

                suppressBackStackEvent = true
                try {
                    val tx = fm.beginTransaction().setReorderingAllowed(true)
                    if (anims.enter != 0 || anims.exit != 0 || anims.popEnter != 0 || anims.popExit != 0) {
                        tx.setCustomAnimations(anims.enter, anims.exit, anims.popEnter, anims.popExit)
                    }
                    tx.replace(container.id, fragment, tagFor(key))
                    if (bsName != null) {
                        tx.addToBackStack(bsName)
                    }
                    tx.commitAllowingStateLoss()
                } finally {
                    suppressBackStackEvent = false
                }
            }

            "pop" -> {
                val count = cmd.optInt("count", 1).coerceAtLeast(1)
                val backEntries = trackedStack.filter { it.backStackName != null }
                if (backEntries.isEmpty()) return
                val actualSteps = count.coerceAtMost(backEntries.size)
                val targetIndex = backEntries.size - actualSteps
                val targetBsName = backEntries[targetIndex].backStackName ?: return

                repeat(actualSteps) {
                    if (trackedStack.isNotEmpty()) {
                        trackedStack.removeAt(trackedStack.size - 1)
                    }
                }

                suppressBackStackEvent = true
                try {
                    if (actualSteps == 1) {
                        fm.popBackStack()
                    } else {
                        fm.popBackStack(targetBsName, FragmentManager.POP_BACK_STACK_INCLUSIVE)
                    }
                } finally {
                    suppressBackStackEvent = false
                }
            }

            "replace" -> {
                val key = cmd.optString("key", "")
                val nodeId = cmd.optInt("nodeId", 0)
                if (key.isEmpty() || nodeId <= 0) return
                val transition = cmd.optString("transition", "fade")
                val addToBackStack = cmd.optBoolean("addToBackStack", trackedStack.size > 1)

                val previousTop = trackedStack.lastOrNull()
                if (previousTop != null) {
                    trackedStack.removeAt(trackedStack.size - 1)
                    if (previousTop.backStackName != null) {
                        suppressBackStackEvent = true
                        try {
                            fm.popBackStack(
                                previousTop.backStackName,
                                FragmentManager.POP_BACK_STACK_INCLUSIVE,
                            )
                        } finally {
                            suppressBackStackEvent = false
                        }
                    }
                }

                val bsName = if (addToBackStack) backStackNameFor(key) else null
                trackedStack.add(TrackedFragmentEntry(key = key, nodeId = nodeId, backStackName = bsName))
                val fragment = NsPageFragment.newInstance(key, nodeId, hostNodeId)
                val anims = resolveAnimators(container.context, transition)

                suppressBackStackEvent = true
                try {
                    val tx = fm.beginTransaction().setReorderingAllowed(true)
                    if (anims.enter != 0 || anims.exit != 0 || anims.popEnter != 0 || anims.popExit != 0) {
                        tx.setCustomAnimations(anims.enter, anims.exit, anims.popEnter, anims.popExit)
                    }
                    tx.replace(container.id, fragment, tagFor(key))
                    if (bsName != null) {
                        tx.addToBackStack(bsName)
                    }
                    tx.commitAllowingStateLoss()
                } finally {
                    suppressBackStackEvent = false
                }
            }

            "popToRoot" -> {
                val firstBs = trackedStack.firstOrNull { it.backStackName != null }?.backStackName
                    ?: return
                while (trackedStack.size > 1 && trackedStack.last().backStackName != null) {
                    trackedStack.removeAt(trackedStack.size - 1)
                }
                suppressBackStackEvent = true
                try {
                    fm.popBackStack(firstBs, FragmentManager.POP_BACK_STACK_INCLUSIVE)
                } finally {
                    suppressBackStackEvent = false
                }
            }

            "clearHistory" -> {
                val keepActive = cmd.optBoolean("keepActive", true)
                val activeTop = if (keepActive) trackedStack.lastOrNull() else null
                val firstBs = trackedStack.firstOrNull { it.backStackName != null }?.backStackName
                trackedStack.clear()

                suppressBackStackEvent = true
                try {
                    if (firstBs != null) {
                        fm.popBackStack(firstBs, FragmentManager.POP_BACK_STACK_INCLUSIVE)
                    }
                    if (activeTop != null) {
                        trackedStack.add(
                            TrackedFragmentEntry(
                                key = activeTop.key,
                                nodeId = activeTop.nodeId,
                                backStackName = null,
                            ),
                        )
                        val fragment = NsPageFragment.newInstance(
                            activeTop.key,
                            activeTop.nodeId,
                            hostNodeId,
                        )
                        fm.beginTransaction()
                            .setReorderingAllowed(true)
                            .replace(container.id, fragment, tagFor(activeTop.key))
                            .commitAllowingStateLoss()
                    } else {
                        val current = fm.findFragmentById(container.id)
                        if (current != null) {
                            fm.beginTransaction()
                                .setReorderingAllowed(true)
                                .remove(current)
                                .commitAllowingStateLoss()
                        }
                    }
                } finally {
                    suppressBackStackEvent = false
                }
            }
        }
    }

    private fun onNativeBackStackChanged() {
        val fm = boundFragmentManager ?: return
        val liveBsNames = HashSet<String>()
        val totalBs = fm.backStackEntryCount
        for (i in 0 until totalBs) {
            val name = fm.getBackStackEntryAt(i).name
            if (name != null && name.startsWith(backStackPrefix)) {
                liveBsNames.add(name)
            }
        }

        val popped = ArrayList<TrackedFragmentEntry>()
        val remaining = ArrayList<TrackedFragmentEntry>()
        for (entry in trackedStack) {
            if (entry.backStackName == null || liveBsNames.contains(entry.backStackName)) {
                remaining.add(entry)
            } else {
                popped.add(entry)
            }
        }

        if (popped.isEmpty()) return

        trackedStack.clear()
        trackedStack.addAll(remaining)

        val topPopped = popped.last()
        val remainingArray = JSONArray()
        for (entry in remaining) {
            remainingArray.put(entry.key)
        }

        val payload = JSONObject().apply {
            put("key", topPopped.key)
            put("nodeId", topPopped.nodeId)
            put("remainingKeys", remainingArray)
            put("backStackCount", liveBsNames.size)
        }
        emitValueEvent("fragmentPop", payload.toString())
    }

    private fun resolveAnimatorId(context: Context, name: String): Int {
        val cacheKey = "${context.packageName}:$name"
        return animatorIdCache.computeIfAbsent(cacheKey) {
            context.resources.getIdentifier(name, "animator", context.packageName)
        }
    }

    private fun resolveAnimators(context: Context, transition: String): AnimatorQuad {
        val names: Array<String> = when (transition) {
            "slide" -> arrayOf(
                "ns_frag_slide_enter",
                "ns_frag_slide_exit",
                "ns_frag_slide_pop_enter",
                "ns_frag_slide_pop_exit",
            )
            "shared-axis-x" -> arrayOf(
                "ns_frag_m3_x_enter",
                "ns_frag_m3_x_exit",
                "ns_frag_m3_x_pop_enter",
                "ns_frag_m3_x_pop_exit",
            )
            "modal" -> arrayOf(
                "ns_frag_modal_enter",
                "ns_frag_modal_exit",
                "ns_frag_modal_pop_enter",
                "ns_frag_modal_pop_exit",
            )
            "fade", "fade-through" -> arrayOf(
                "ns_frag_fade_enter",
                "ns_frag_fade_exit",
                "ns_frag_fade_pop_enter",
                "ns_frag_fade_pop_exit",
            )
            "shared-axis-z" -> arrayOf(
                "ns_frag_m3_z_enter",
                "ns_frag_m3_z_exit",
                "ns_frag_m3_z_pop_enter",
                "ns_frag_m3_z_pop_exit",
            )
            else -> return AnimatorQuad(0, 0, 0, 0)
        }
        return AnimatorQuad(
            enter = resolveAnimatorId(context, names[0]),
            exit = resolveAnimatorId(context, names[1]),
            popEnter = resolveAnimatorId(context, names[2]),
            popExit = resolveAnimatorId(context, names[3]),
        )
    }
}
