package org.nativescript.experiment

import android.content.Context
import android.os.Build
import android.view.View
import android.view.accessibility.AccessibilityManager
import android.view.accessibility.AccessibilityNodeInfo
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap

internal data class NsA11yMeta(
    var enabled: Boolean? = null,
    var hidden: Boolean = false,
    var role: Int = NsAndroidRuntime.A11Y_ROLE_NONE,
    var state: Int = NsAndroidRuntime.A11Y_STATE_NORMAL,
    var liveRegion: Int = NsAndroidRuntime.A11Y_LIVE_NONE,
    var heading: Boolean = false,
    var label: String? = null,
    var hint: String? = null,
    var value: String? = null,
    var identifier: String? = null,
    var delegateAttached: Boolean = false,
)

/**
 * Shared lazy native accessibility controller used across all registered [NsNodeBackend]s.
 * Reads [NsA11yMeta] directly in Kotlin with zero JS/V8 callbacks during TalkBack tree traversal.
 */
internal class NsAccessibilityController(
    private val resolveNativeView: (Int) -> View?,
    private val getActiveBackends: () -> Array<NsNodeBackend>,
    private val runOnUiThreadSync: (() -> Unit) -> Unit,
) {
    companion object {
        // Positive app-namespace tag key (top byte 0x7F >= 0x02) for per-View a11y metadata
        private const val TAG_KEY_A11Y_META = 0x7F0A117E

        private class NsViewA11yTag(
            var roleClassName: String?,
            var isHeading: Boolean,
            var testID: String?,
        )

        private fun mapA11yRoleStringToClassName(role: String): String? =
            when (role.lowercase(Locale.US)) {
                "button", "link", "tab", "keyboardkey" -> "android.widget.Button"
                "image" -> "android.widget.ImageView"
                "imagebutton" -> "android.widget.ImageButton"
                "checkbox" -> "android.widget.CheckBox"
                "switch" -> "android.widget.Switch"
                "radiobutton" -> "android.widget.RadioButton"
                "progressbar" -> "android.widget.ProgressBar"
                "search" -> "android.widget.EditText"
                "text", "statictext", "header", "heading", "summary" -> "android.widget.TextView"
                "adjustable" -> "android.widget.SeekBar"
                "spinbutton" -> "android.widget.Spinner"
                else -> null
            }

        private fun isA11yHeadingRole(role: String): Boolean {
            val lower = role.lowercase(Locale.US)
            return lower == "header" || lower == "heading"
        }

        internal fun applyTagA11yToInfo(host: View, info: AccessibilityNodeInfo) {
            val tag = host.getTag(TAG_KEY_A11Y_META) as? NsViewA11yTag ?: return
            tag.roleClassName?.let { info.className = it }
            if (tag.isHeading && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                info.isHeading = true
            }
            tag.testID?.let { info.viewIdResourceName = it }
        }

        private val staticTagA11yDelegate = object : View.AccessibilityDelegate() {
            override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfo) {
                super.onInitializeAccessibilityNodeInfo(host, info)
                applyTagA11yToInfo(host, info)
            }
        }

        fun applyAccessibilityRole(
            view: View,
            role: String?,
            testID: String?,
            runtimeSharedDelegate: View.AccessibilityDelegate?,
        ) {
            val roleStr = role?.trim()?.takeIf { it.isNotEmpty() }
            val tidStr = testID?.trim()?.takeIf { it.isNotEmpty() }
            val roleClass = roleStr?.let { mapA11yRoleStringToClassName(it) }
            val heading = roleStr?.let { isA11yHeadingRole(it) } ?: false

            if (roleClass == null && !heading && tidStr == null) {
                val hadTag = view.getTag(TAG_KEY_A11Y_META) != null
                if (hadTag) {
                    view.setTag(TAG_KEY_A11Y_META, null)
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                        view.isAccessibilityHeading = false
                    }
                    if (view.accessibilityDelegate === staticTagA11yDelegate) {
                        view.accessibilityDelegate = null
                    }
                }
                return
            }

            val existing = view.getTag(TAG_KEY_A11Y_META) as? NsViewA11yTag
            if (existing != null) {
                existing.roleClassName = roleClass
                existing.isHeading = heading
                existing.testID = tidStr
            } else {
                view.setTag(TAG_KEY_A11Y_META, NsViewA11yTag(roleClass, heading, tidStr))
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                view.isAccessibilityHeading = heading
            }
            val delegate = runtimeSharedDelegate ?: staticTagA11yDelegate
            if (view.accessibilityDelegate !== delegate) {
                view.accessibilityDelegate = delegate
            }
        }

        internal fun roleToAndroidClassName(role: Int): String? = when (role) {
            NsAndroidRuntime.A11Y_ROLE_BUTTON,
            NsAndroidRuntime.A11Y_ROLE_LINK,
            NsAndroidRuntime.A11Y_ROLE_TAB,
            NsAndroidRuntime.A11Y_ROLE_KEYBOARD_KEY,
            -> "android.widget.Button"
            NsAndroidRuntime.A11Y_ROLE_IMAGE -> "android.widget.ImageView"
            NsAndroidRuntime.A11Y_ROLE_IMAGE_BUTTON -> "android.widget.ImageButton"
            NsAndroidRuntime.A11Y_ROLE_SEARCH -> "android.widget.EditText"
            NsAndroidRuntime.A11Y_ROLE_STATIC_TEXT,
            NsAndroidRuntime.A11Y_ROLE_HEADER,
            NsAndroidRuntime.A11Y_ROLE_SUMMARY,
            -> "android.widget.TextView"
            NsAndroidRuntime.A11Y_ROLE_ADJUSTABLE -> "android.widget.SeekBar"
            NsAndroidRuntime.A11Y_ROLE_CHECKBOX -> "android.widget.CheckBox"
            NsAndroidRuntime.A11Y_ROLE_SWITCH -> "android.widget.Switch"
            NsAndroidRuntime.A11Y_ROLE_RADIO_BUTTON -> "android.widget.RadioButton"
            NsAndroidRuntime.A11Y_ROLE_PROGRESS_BAR -> "android.widget.ProgressBar"
            NsAndroidRuntime.A11Y_ROLE_SPIN_BUTTON -> "android.widget.Spinner"
            else -> null
        }
    }

    private val a11yMeta = ConcurrentHashMap<Int, NsA11yMeta>()
    private val a11yDelegatedNodes = ConcurrentHashMap.newKeySet<Int>()

    @Volatile
    private var a11yServiceEnabled: Boolean = false

    @Volatile
    private var a11yAnyServiceEnabled: Boolean = false

    @Volatile
    private var a11yListenerInstalled: Boolean = false

    private val a11yTouchExplorationListener =
        AccessibilityManager.TouchExplorationStateChangeListener { enabled ->
            setAccessibilityServiceEnabledInternal(enabled)
        }

    private val a11yStateChangeListener =
        AccessibilityManager.AccessibilityStateChangeListener { enabled ->
            setAnyAccessibilityServiceEnabledInternal(enabled)
        }

    val sharedA11yDelegate: View.AccessibilityDelegate = object : View.AccessibilityDelegate() {
        override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfo) {
            super.onInitializeAccessibilityNodeInfo(host, info)
            val meta = a11yMeta[host.id]
            if (meta != null) {
                val roleClass = roleToAndroidClassName(meta.role)
                if (roleClass != null) {
                    info.className = roleClass
                }

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    info.isHeading = meta.heading || meta.role == NsAndroidRuntime.A11Y_ROLE_HEADER
                }

                when (meta.state) {
                    NsAndroidRuntime.A11Y_STATE_SELECTED -> info.isSelected = true
                    NsAndroidRuntime.A11Y_STATE_CHECKED -> {
                        info.isCheckable = true
                        info.isChecked = true
                    }
                    NsAndroidRuntime.A11Y_STATE_UNCHECKED -> {
                        info.isCheckable = true
                        info.isChecked = false
                    }
                    NsAndroidRuntime.A11Y_STATE_DISABLED -> info.isEnabled = false
                }

                meta.label?.let { lbl ->
                    if (lbl.isNotEmpty()) {
                        info.contentDescription = lbl
                    }
                }

                meta.hint?.let { h ->
                    if (h.isNotEmpty() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        info.hintText = h
                    }
                }

                meta.value?.let { v ->
                    if (v.isNotEmpty() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                        info.stateDescription = v
                    }
                }

                meta.identifier?.let { idStr ->
                    if (idStr.isNotEmpty()) {
                        info.viewIdResourceName = idStr
                    }
                }
            }
            applyTagA11yToInfo(host, info)
        }
    }

    fun ensureServiceObserver(context: Context) {
        if (a11yListenerInstalled) return
        synchronized(this) {
            if (a11yListenerInstalled) return
            val am = context.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager
            if (am != null) {
                a11yAnyServiceEnabled = am.isEnabled
                a11yServiceEnabled = am.isTouchExplorationEnabled
                am.addAccessibilityStateChangeListener(a11yStateChangeListener)
                am.addTouchExplorationStateChangeListener(a11yTouchExplorationListener)
                if (a11yServiceEnabled) {
                    notifyBackendsA11yChanged(true)
                }
            }
            a11yListenerInstalled = true
        }
    }

    fun isServiceEnabled(): Boolean = a11yServiceEnabled

    fun setServiceEnabledForTest(enabled: Boolean) {
        setAccessibilityServiceEnabledInternal(enabled)
    }

    private fun setAccessibilityServiceEnabledInternal(enabled: Boolean) {
        if (a11yServiceEnabled == enabled) return
        a11yServiceEnabled = enabled
        if (enabled) {
            a11yAnyServiceEnabled = true
            notifyBackendsA11yChanged(true)
        }
    }

    private fun setAnyAccessibilityServiceEnabledInternal(enabled: Boolean) {
        if (a11yAnyServiceEnabled == enabled) return
        a11yAnyServiceEnabled = enabled
        if (enabled) {
            runOnUiThreadSync {
                for (nid in a11yDelegatedNodes) {
                    val v = resolveNativeView(nid)
                    if (v != null && v.accessibilityDelegate !== sharedA11yDelegate) {
                        attachSharedDelegate(nid, v)
                    }
                }
            }
        }
    }

    private fun notifyBackendsA11yChanged(enabled: Boolean) {
        runOnUiThreadSync {
            for (backend in getActiveBackends()) {
                backend.onAccessibilityServiceChanged(enabled)
            }
        }
    }

    fun attachDelegateIfNeeded(nodeId: Int, view: View) {
        if (a11yServiceEnabled || (a11yAnyServiceEnabled && a11yDelegatedNodes.contains(nodeId))) {
            attachSharedDelegate(nodeId, view)
        }
    }

    fun attachSharedDelegate(nodeId: Int, view: View) {
        if (view.id == View.NO_ID) {
            view.id = nodeId
        }
        if (!a11yDelegatedNodes.add(nodeId) && view.accessibilityDelegate === sharedA11yDelegate) {
            return
        }
        view.accessibilityDelegate = sharedA11yDelegate
        a11yMeta[nodeId]?.delegateAttached = true
    }

    private fun attachSharedDelegateForExplicitMeta(nodeId: Int, view: View) {
        a11yDelegatedNodes.add(nodeId)
        if (a11yAnyServiceEnabled || a11yServiceEnabled) {
            attachSharedDelegate(nodeId, view)
        }
    }

    fun onNodeCreated(nodeId: Int, view: View) {
        if (a11yServiceEnabled) {
            attachSharedDelegate(nodeId, view)
        }
    }

    fun onNodeDestroyed(nodeId: Int) {
        if (a11yMeta.isNotEmpty()) a11yMeta.remove(nodeId)
        if (a11yDelegatedNodes.isNotEmpty()) a11yDelegatedNodes.remove(nodeId)
    }

    fun applyI32(nodeId: Int, view: View, propId: Int, value: Int) {
        val meta = a11yMeta.computeIfAbsent(nodeId) { NsA11yMeta() }
        when (propId) {
            NsAndroidRuntime.A11Y_PROP_ENABLED -> {
                val enabled = value != 0
                meta.enabled = enabled
                if (!meta.hidden) {
                    view.importantForAccessibility = if (enabled) {
                        View.IMPORTANT_FOR_ACCESSIBILITY_YES
                    } else {
                        View.IMPORTANT_FOR_ACCESSIBILITY_NO
                    }
                }
            }
            NsAndroidRuntime.A11Y_PROP_HIDDEN -> {
                val hidden = value != 0
                meta.hidden = hidden
                view.importantForAccessibility = if (hidden) {
                    View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
                } else if (meta.enabled == true) {
                    View.IMPORTANT_FOR_ACCESSIBILITY_YES
                } else {
                    View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
                }
            }
            NsAndroidRuntime.A11Y_PROP_ROLE -> {
                meta.role = value
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    view.isAccessibilityHeading = meta.heading || value == NsAndroidRuntime.A11Y_ROLE_HEADER
                }
                if (value != NsAndroidRuntime.A11Y_ROLE_NONE) {
                    attachSharedDelegateForExplicitMeta(nodeId, view)
                }
            }
            NsAndroidRuntime.A11Y_PROP_STATE -> {
                meta.state = value
                if (value != NsAndroidRuntime.A11Y_STATE_NORMAL) {
                    attachSharedDelegateForExplicitMeta(nodeId, view)
                }
            }
            NsAndroidRuntime.A11Y_PROP_LIVE_REGION -> {
                meta.liveRegion = value
                view.accessibilityLiveRegion = when (value) {
                    NsAndroidRuntime.A11Y_LIVE_POLITE -> View.ACCESSIBILITY_LIVE_REGION_POLITE
                    NsAndroidRuntime.A11Y_LIVE_ASSERTIVE -> View.ACCESSIBILITY_LIVE_REGION_ASSERTIVE
                    else -> View.ACCESSIBILITY_LIVE_REGION_NONE
                }
            }
            NsAndroidRuntime.A11Y_PROP_HEADING -> {
                val isHeading = value != 0
                meta.heading = isHeading
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    view.isAccessibilityHeading = isHeading || meta.role == NsAndroidRuntime.A11Y_ROLE_HEADER
                }
                if (isHeading) {
                    attachSharedDelegateForExplicitMeta(nodeId, view)
                }
            }
        }
    }

    fun applyStr(nodeId: Int, backend: NsNodeBackend, view: View, propId: Int, value: String) {
        val meta = a11yMeta.computeIfAbsent(nodeId) { NsA11yMeta() }
        val nonEmpty = value.ifEmpty { null }
        when (propId) {
            NsAndroidRuntime.A11Y_PROP_LABEL -> {
                meta.label = nonEmpty
                view.contentDescription = nonEmpty
                backend.onNodeA11yLabelChanged(nodeId, nonEmpty)
                if (nonEmpty != null && a11yServiceEnabled) {
                    attachSharedDelegate(nodeId, view)
                }
            }
            NsAndroidRuntime.A11Y_PROP_HINT -> {
                meta.hint = nonEmpty
                if (nonEmpty != null) {
                    attachSharedDelegateForExplicitMeta(nodeId, view)
                }
            }
            NsAndroidRuntime.A11Y_PROP_VALUE -> {
                meta.value = nonEmpty
                if (nonEmpty != null) {
                    attachSharedDelegateForExplicitMeta(nodeId, view)
                }
            }
            NsAndroidRuntime.A11Y_PROP_IDENTIFIER -> {
                meta.identifier = nonEmpty
                if (nonEmpty != null) {
                    attachSharedDelegateForExplicitMeta(nodeId, view)
                }
            }
        }
    }

    fun getMetaCount(): Int = a11yMeta.size

    fun getDelegateCount(): Int = a11yDelegatedNodes.size

    fun getMeta(nodeId: Int): NsA11yMeta? = a11yMeta[nodeId]

    fun isDelegated(nodeId: Int): Boolean = a11yDelegatedNodes.contains(nodeId)
}
