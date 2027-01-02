package org.nativescript.experiment

import android.app.Activity
import android.content.Context
import android.database.ContentObserver
import android.graphics.Color
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.Log
import android.view.View
import android.widget.FrameLayout
import androidx.fragment.app.FragmentActivity
import java.nio.ByteBuffer
import java.nio.charset.StandardCharsets
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap

/**
 * Backend-agnostic Android View host runtime bridging the C11 `@ns-experiment` micro-kernel
 * (via N-API/JNI) to any number of independently bundled [NsLayoutBackend] implementations
 * (e.g. Legacy Android Views, MasonKit, Yoga, or custom plugins) in a single `executeBatch`
 * JNI call per frame.
 *
 * Strictly zero layout-engine imports and zero hardcoded backend class names: backends are
 * discovered via standard JVM `META-INF/services/org.nativescript.experiment.NsLayoutBackend`
 * and/or registered programmatically via [registerBackend].
 */
class NsAndroidRuntime(private val appContext: Context) : NsBackendHost {
    companion object {
        const val VERIFY_TAG = "NS_EXPERIMENT_ANDROID_VERIFY"
        const val PHASE_TAG = "NS_BENCH_PHASE"

        // Backend IDs re-exported on Companion for JS/Kotlin convenience
        const val BACKEND_DEFAULT = NsBackendIds.BACKEND_DEFAULT
        const val BACKEND_STANDARD = NsBackendIds.BACKEND_STANDARD
        const val BACKEND_LEGACY = NsBackendIds.BACKEND_LEGACY
        const val BACKEND_MASON = NsBackendIds.BACKEND_MASON
        const val BACKEND_YOGA = NsBackendIds.BACKEND_YOGA
        const val BACKEND_DYNAMIC = NsDynamicWidgetBackend.BACKEND_ID

        // Host opcodes (0x60..0x9F) matching native/kernel/include/ns_kernel.h
        const val OP_HOST_SET_BG_COLOR = 0x60
        const val OP_HOST_SET_OPACITY = 0x61
        const val OP_HOST_SET_VISIBILITY = 0x62
        const val OP_HOST_SET_CLIP = 0x63
        const val OP_HOST_SET_A11Y_I32 = 0x64
        const val OP_HOST_SET_A11Y_STR = 0x65
        const val OP_HOST_ADOPT_VIEW = 0x66
        const val OP_HOST_SET_TRANSFORM = 0x67
        const val OP_HOST_ANIM_SUBMIT = 0x68
        const val OP_HOST_ANIM_CONTROL = 0x69

        // Lazy native a11y property IDs matching ns_a11y_prop_t / A11yProp
        internal const val A11Y_PROP_ENABLED = 1
        internal const val A11Y_PROP_HIDDEN = 2
        internal const val A11Y_PROP_ROLE = 3
        internal const val A11Y_PROP_STATE = 4
        internal const val A11Y_PROP_LIVE_REGION = 5
        internal const val A11Y_PROP_HEADING = 6
        internal const val A11Y_PROP_LABEL = 10
        internal const val A11Y_PROP_HINT = 11
        internal const val A11Y_PROP_VALUE = 12
        internal const val A11Y_PROP_IDENTIFIER = 13

        // Semantic roles matching A11yRole
        internal const val A11Y_ROLE_NONE = 0
        internal const val A11Y_ROLE_BUTTON = 1
        internal const val A11Y_ROLE_LINK = 2
        internal const val A11Y_ROLE_HEADER = 3
        internal const val A11Y_ROLE_IMAGE = 4
        internal const val A11Y_ROLE_IMAGE_BUTTON = 5
        internal const val A11Y_ROLE_SEARCH = 6
        internal const val A11Y_ROLE_SUMMARY = 7
        internal const val A11Y_ROLE_STATIC_TEXT = 8
        internal const val A11Y_ROLE_ADJUSTABLE = 9
        internal const val A11Y_ROLE_CHECKBOX = 10
        internal const val A11Y_ROLE_SWITCH = 11
        internal const val A11Y_ROLE_RADIO_BUTTON = 12
        internal const val A11Y_ROLE_TAB = 13
        internal const val A11Y_ROLE_PROGRESS_BAR = 14
        internal const val A11Y_ROLE_SPIN_BUTTON = 15
        internal const val A11Y_ROLE_PLAYS_SOUND = 16
        internal const val A11Y_ROLE_KEYBOARD_KEY = 17

        // Semantic states matching A11yState
        internal const val A11Y_STATE_NORMAL = 0
        internal const val A11Y_STATE_SELECTED = 1
        internal const val A11Y_STATE_CHECKED = 2
        internal const val A11Y_STATE_UNCHECKED = 3
        internal const val A11Y_STATE_DISABLED = 4

        // Live region modes matching A11yLiveRegion
        internal const val A11Y_LIVE_NONE = 0
        internal const val A11Y_LIVE_POLITE = 1
        internal const val A11Y_LIVE_ASSERTIVE = 2

        // Canonical Layout opcodes (0x20..0x5F) matching native/kernel/include/ns_kernel.h
        const val OP_LAYOUT_SET_F32 = 0x20
        const val OP_LAYOUT_SET_I32 = 0x21
        const val OP_LAYOUT_SET_EDGES_F32 = 0x22
        const val OP_LAYOUT_RESET_STYLE = 0x23
        const val OP_LAYOUT_SET_STR = 0x24
        const val OP_APPLY_CSS_BLOCK = 0x25

        // Packed 24-byte (6 x int32) batch opcodes matching ns_android_napi_bridge.c
        internal const val BATCH_CREATE_VIEW = 1
        internal const val BATCH_DESTROY_VIEW = 2
        internal const val BATCH_ATTACH_CHILD = 3
        internal const val BATCH_DETACH_CHILD = 4
        internal const val BATCH_HOST_OP = 5
        internal const val BATCH_HOST_OP_SLAB = 6
        internal const val BATCH_WIDGET_PROP = 7
        internal const val BATCH_WIDGET_STR = 8
        internal const val BATCH_LAYOUT_F32 = 9
        internal const val BATCH_LAYOUT_I32 = 10
        internal const val BATCH_LAYOUT_EDGES_F32 = 11
        internal const val BATCH_LAYOUT_RESET = 12
        internal const val BATCH_LAYOUT_COMPUTE = 13
        internal const val BATCH_SET_ROOT = 14
        internal const val BATCH_CREATE_DYNAMIC = 15
        internal const val BATCH_LAYOUT_STR = 16
        internal const val BATCH_APPLY_CSS_BLOCK = 17

        // Widget opcodes (0xA0..0xFF)
        const val OP_WIDGET_VIEW = 0xA0
        const val OP_WIDGET_TEXT = 0xA1
        const val OP_WIDGET_IMAGE = 0xA2
        const val OP_WIDGET_SCROLL = 0xA3
        const val OP_WIDGET_INPUT = 0xA4
        const val OP_WIDGET_GESTURES = 0xA8
        const val OP_WIDGET_BUTTON = 0xAA
        const val OP_WIDGET_SWITCH = 0xAB
        const val OP_WIDGET_SLIDER = 0xAC
        const val OP_WIDGET_PROGRESS = 0xAD
        const val OP_WIDGET_ACTIVITY_INDICATOR = 0xAE
        const val OP_WIDGET_DYNAMIC = NsDynamicWidgetBackend.OP_WIDGET_DYNAMIC

        // Rich FormattedString JSON spans prop ID on OP_WIDGET_TEXT (0xA1)
        const val TEXT_PROP_FORMATTED_SPANS = 120

        // Gesture widget prop IDs & recognizer types matching packages/widgets/gestures/src/index.ts
        internal const val GESTURE_PROP_ENABLE = 1
        internal const val GESTURE_PROP_DISABLE = 2
        internal const val GESTURE_TAP = 1
        internal const val GESTURE_DOUBLE_TAP = 2
        internal const val GESTURE_LONG_PRESS = 3
        internal const val GESTURE_PAN = 4
        internal const val GESTURE_PINCH = 5
        internal const val GESTURE_SWIPE = 6
        internal const val GESTURE_ROTATION = 7
        internal const val GESTURE_STATE_BEGAN = 0
        internal const val GESTURE_STATE_CHANGED = 1
        internal const val GESTURE_STATE_ENDED = 2
        internal const val GESTURE_STATE_CANCELLED = 3
        internal const val SWIPE_DIR_RIGHT = 1 shl 0
        internal const val SWIPE_DIR_LEFT = 1 shl 1
        internal const val SWIPE_DIR_UP = 1 shl 2
        internal const val SWIPE_DIR_DOWN = 1 shl 3

        // Universal CSS string style prop IDs (kept on Companion for callers)
        const val STR_PROP_GRID_TEMPLATE_COLUMNS = 100
        const val STR_PROP_GRID_TEMPLATE_ROWS = 101
        const val STR_PROP_GRID_COLUMN = 102
        const val STR_PROP_GRID_ROW = 103
        const val STR_PROP_BOX_SHADOW = 104
        const val STR_PROP_BACKGROUND = 105
        const val STR_PROP_BORDER_RADIUS = 106
        const val STR_PROP_BORDER = 107
        const val STR_PROP_OVERFLOW_X = 108
        const val STR_PROP_OVERFLOW_Y = 109
        const val STR_PROP_GRID_AUTO_FLOW = 110
        const val STR_PROP_GRID_AUTO_ROWS = 111
        const val STR_PROP_GRID_AUTO_COLUMNS = 112

        @Volatile
        private var sharedInstance: NsAndroidRuntime? = null

        @JvmStatic
        fun applyAccessibilityRole(view: View, role: String?, testID: String?) {
            NsAccessibilityController.applyAccessibilityRole(
                view,
                role,
                testID,
                sharedInstance?.a11yController?.sharedA11yDelegate,
            )
        }

        @JvmStatic
        fun getInstance(context: Context): NsAndroidRuntime =
            sharedInstance ?: synchronized(this) {
                sharedInstance ?: NsAndroidRuntime(context.applicationContext).also { sharedInstance = it }
            }

        @JvmStatic
        fun getInstanceOrNull(): NsAndroidRuntime? = sharedInstance

        /** Converts packed 0xRRGGBBAA into Android 0xAARRGGBB ColorInt. */
        fun rgbaToAndroidColor(rgba: Int): Int {
            val r = (rgba ushr 24) and 0xFF
            val g = (rgba ushr 16) and 0xFF
            val b = (rgba ushr 8) and 0xFF
            val a = rgba and 0xFF
            return Color.argb(a, r, g, b)
        }

        /** Converts packed 0xRRGGBBAA into CSS hex string. */
        fun rgbaToCssHex(rgba: Int): String {
            val r = (rgba ushr 24) and 0xFF
            val g = (rgba ushr 16) and 0xFF
            val b = (rgba ushr 8) and 0xFF
            val a = rgba and 0xFF
            return when (a) {
                0 -> "transparent"
                0xFF -> String.format(Locale.US, "#%02X%02X%02X", r, g, b)
                else -> String.format(Locale.US, "#%02X%02X%02X%02X", r, g, b, a)
            }
        }
    }

    private val mainHandler = Handler(Looper.getMainLooper())

    internal val nodeBackend = IntIntTable(1024)
    internal val clickableNodes = ConcurrentHashMap.newKeySet<Int>()
    internal val subtreeRootNodes = ConcurrentHashMap.newKeySet<Int>()

    private val parkedHostedViews = NodeTable<View>()
    private var nextHostedViewHandle = 1

    @Volatile
    internal var inFlushBatch: Boolean = false

    @Volatile
    internal var rootNodeId: Int = 0

    @Volatile
    private var nativeLoaded: Boolean = false

    @Volatile
    private var napiInstalled: Boolean = false

    @Volatile
    private var uiEventListener: NsUiEventListener? = null

    @Volatile
    private var cachedAnimatorDurationScale: Float = readSystemAnimatorDurationScale()

    @Volatile
    internal var customLayoutDelegate: NsLayoutDelegate? = null

    internal val lifecycle = NsRuntimeHostLifecycle(this, appContext, mainHandler)

    internal val registry = NsRuntimeBackendRegistry(
        host = this,
        getHostActivity = { lifecycle.getHostActivity() },
        getViewportWidthDp = { lifecycle.rawViewportWidthDp },
        getViewportHeightDp = { lifecycle.rawViewportHeightDp },
        getDensity = { lifecycle.getDensity() },
    )

    internal val animationEngine = NsAnimationEngine(
        host = object : NsAnimationHost {
            override fun getNativeView(nodeId: Int): View? = this@NsAndroidRuntime.getNativeView(nodeId)
            override fun getDisplayDensity(): Float = this@NsAndroidRuntime.getDensity()
            override fun emitAnimationEvent(nodeId: Int, eventName: String, animId: String) {
                uiEventListener?.onNodeValueEvent(nodeId, eventName, animId)
            }
            override fun getAnimatorDurationScale(): Float = cachedAnimatorDurationScale
        },
    )

    internal val a11yController = NsAccessibilityController(
        resolveNativeView = { getNativeView(it) },
        getActiveBackends = { registry.activeBackends },
        runOnUiThreadSync = { block -> runOnUiThreadSync(block) },
    )

    internal val gestureController = NsGestureController(
        getDensity = { getDensity() },
        resolveNativeView = { getNativeView(it) },
        isNodeClickable = { isNodeClickable(it) },
        notifyBackendClickable = { nodeId, clickable ->
            val bid = nodeBackend[nodeId]
            if (bid != 0) registry.backends[bid]?.onNodeClickableChanged(nodeId, clickable)
        },
        emitNodeValueEvent = { nodeId, eventName, value -> emitNodeValueEvent(nodeId, eventName, value) },
    )

    private val dialogController = NsDialogController(
        mainHandler = mainHandler,
        getHostActivity = { lifecycle.getHostActivity() },
        getDensity = { getDensity() },
    )

    private val batchRunner = NsRuntimeBatchRunner(this)
    private val opDispatcher = NsRuntimeOpDispatcher(this)

    init {
        registerAnimatorScaleObserver()
        registry.discoverAndInitialize()
    }

    private fun readSystemAnimatorDurationScale(): Float = try {
        val raw = Settings.Global.getFloat(
            appContext.contentResolver,
            Settings.Global.ANIMATOR_DURATION_SCALE,
            1f,
        )
        if (raw.isFinite() && raw >= 0f) raw else 1f
    } catch (_: Throwable) {
        1f
    }

    private fun registerAnimatorScaleObserver() {
        try {
            val uri = Settings.Global.getUriFor(Settings.Global.ANIMATOR_DURATION_SCALE) ?: return
            appContext.contentResolver.registerContentObserver(
                uri,
                false,
                object : ContentObserver(mainHandler) {
                    override fun onChange(selfChange: Boolean) {
                        val next = readSystemAnimatorDurationScale()
                        cachedAnimatorDurationScale = next
                        animationEngine.onAnimatorDurationScaleChanged(next)
                    }
                },
            )
        } catch (_: Throwable) {
            // Ignore on environments without a Settings ContentProvider.
        }
    }

    internal fun onViewCreatedInternal(nodeId: Int, bid: Int, backend: NsNodeBackend?, view: View) {
        a11yController.onNodeCreated(nodeId, view)
        if (clickableNodes.isNotEmpty() && clickableNodes.contains(nodeId)) {
            backend?.onNodeClickableChanged(nodeId, true)
        }
        gestureController.reattachIfPresent(nodeId, view)
        if (rootNodeId == nodeId) {
            lifecycle.attachRootNodeToContainer(nodeId)
        }
    }

    internal fun applyA11yI32Internal(nodeId: Int, bid: Int, propId: Int, value: Int) {
        val view = registry.backends[bid]?.getNativeView(nodeId) ?: return
        a11yController.applyI32(nodeId, view, propId, value)
    }

    internal fun applyA11yStrInternal(nodeId: Int, bid: Int, propId: Int, value: String) {
        val backend = registry.backends[bid] ?: return
        val view = backend.getNativeView(nodeId) ?: return
        a11yController.applyStr(nodeId, backend, view, propId, value)
    }

    /* ============================================================================
     * Backend Registry, Wire Registry & Node Lookup
     * ============================================================================ */

    fun registerBackend(backend: NsNodeBackend) = registry.registerBackend(backend)
    fun getWireRegistry(): NsWireRegistry = registry.wireRegistry
    fun registerWidgetPlugin(plugin: NsWidgetPlugin) = registry.registerWidgetPlugin(plugin)
    fun getWireRegistryJson(): String = registry.getWireRegistryJson()
    fun setDefaultBackend(backendId: Int): Boolean = registry.setDefaultBackend(backendId)
    fun getDefaultBackendId(): Int = registry.defaultBackendId
    fun hasBackend(backendId: Int): Boolean = registry.hasBackend(backendId)
    fun getRegisteredBackendNames(): Array<String> = registry.getRegisteredBackendNames()
    fun getNodeBackendId(nodeId: Int): Int = nodeBackend[nodeId]

    fun getNativeView(nodeId: Int): View? {
        val bid = nodeBackend[nodeId]
        return if (bid == 0) null else registry.backends[bid]?.getNativeView(nodeId)
    }

    fun getActivity(): Activity? = lifecycle.getHostActivity()
    fun getFragmentActivity(): FragmentActivity? = lifecycle.getFragmentActivity()
    fun hasFragmentHostSupport(): Boolean = registry.wireRegistry.getWidgetTypeId("ns/FragmentHost") > 0
    fun getFragmentBackStackCount(): Int = lifecycle.getFragmentBackStackCount()
    fun detachNativeViewFromParent(nodeId: Int): View? = lifecycle.detachNativeViewFromParent(nodeId)
    fun registerSubtreeRoot(nodeId: Int) { if (nodeId != 0) subtreeRootNodes.add(nodeId) }
    fun unregisterSubtreeRoot(nodeId: Int) { if (nodeId != 0) subtreeRootNodes.remove(nodeId) }
    fun layoutSubtreeRoot(nodeId: Int, widthDp: Float, heightDp: Float) =
        lifecycle.layoutSubtreeRoot(nodeId, widthDp, heightDp)

    /* ============================================================================
     * NsBackendHost implementation
     * ============================================================================ */

    override fun getContext(): Context = lifecycle.getContext()
    override fun getHostActivity(): Activity? = lifecycle.getHostActivity()
    override fun takeHostedView(handle: Int): View? = unregisterHostedView(handle)
    override fun getDensity(): Float = lifecycle.getDensity()
    override fun getViewportWidthDp(): Float = lifecycle.getViewportWidthDp()
    override fun getViewportHeightDp(): Float = lifecycle.getViewportHeightDp()
    override fun getSharedAccessibilityDelegate(): View.AccessibilityDelegate = a11yController.sharedA11yDelegate
    override fun isNodeClickable(nodeId: Int): Boolean = clickableNodes.isNotEmpty() && clickableNodes.contains(nodeId)
    override fun attachA11yDelegateIfNeeded(nodeId: Int, view: View) = a11yController.attachDelegateIfNeeded(nodeId, view)
    override fun isSubtreeRoot(nodeId: Int): Boolean = subtreeRootNodes.contains(nodeId)
    override fun resolveNodeView(nodeId: Int): View? = getNativeView(nodeId)
    override fun isAccessibilityServiceEnabled(): Boolean = a11yController.isServiceEnabled()

    override fun emitNodeEvent(nodeId: Int, eventName: String) {
        if (inFlushBatch) {
            mainHandler.post { uiEventListener?.onNodeEvent(nodeId, eventName) }
        } else {
            uiEventListener?.onNodeEvent(nodeId, eventName)
        }
    }

    override fun emitNodeValueEvent(nodeId: Int, eventName: String, value: String) {
        if (inFlushBatch) {
            mainHandler.post { uiEventListener?.onNodeValueEvent(nodeId, eventName, value) }
        } else {
            uiEventListener?.onNodeValueEvent(nodeId, eventName, value)
        }
    }

    override fun onNodeViewReplaced(nodeId: Int, newView: View) {
        a11yController.attachDelegateIfNeeded(nodeId, newView)
        if (rootNodeId == nodeId) lifecycle.attachRootNodeToContainer(nodeId)
    }

    override fun onRootViewReady(nodeId: Int) {
        if (rootNodeId == nodeId) lifecycle.attachRootNodeToContainer(nodeId)
    }

    /* ============================================================================
     * Native Library, N-API Bridge, Batch Execution & Host Lifecycle
     * ============================================================================ */

    fun loadNativeLibrary(): Boolean {
        if (nativeLoaded) return true
        return try {
            System.loadLibrary("ns_experiment_android")
            nativeLoaded = true
            Log.i(VERIFY_TAG, "[NATIVE_LIB] Loaded libns_experiment_android.so")
            true
        } catch (err: UnsatisfiedLinkError) {
            Log.w(VERIFY_TAG, "[NATIVE_LIB] libns_experiment_android.so unavailable: ${err.message}")
            false
        }
    }

    fun installNapiBindings(): Boolean {
        if (napiInstalled) return true
        if (!loadNativeLibrary()) return false
        return try {
            val ok = nativeInstallNapiBindings()
            napiInstalled = ok
            Log.i(
                VERIFY_TAG,
                "[NAPI_BRIDGE] nativeInstallNapiBindings() -> $ok (backends=${getRegisteredBackendNames().joinToString(",")})",
            )
            ok
        } catch (err: Throwable) {
            Log.e(VERIFY_TAG, "[NAPI_BRIDGE] Failed installing N-API bindings: ${err.message}", err)
            false
        }
    }

    private external fun nativeInstallNapiBindings(): Boolean

    fun setLayoutDelegate(delegate: NsLayoutDelegate?) { customLayoutDelegate = delegate }
    fun attachActivity(activity: Activity): FrameLayout = lifecycle.attachRootContainer(activity)
    fun attachRootContainer(activity: Activity): FrameLayout = lifecycle.attachRootContainer(activity)
    fun attachRootContainer(container: FrameLayout) = lifecycle.attachRootContainer(container)
    fun setStandardRootView(view: View?) = lifecycle.setLegacyRootView(view)
    fun setLegacyRootView(view: View?) = lifecycle.setLegacyRootView(view)
    fun setRootNodeId(nodeId: Int) = lifecycle.setRootNodeId(nodeId)

    fun executeBatch(
        opsBuf: ByteBuffer,
        opCount: Int,
        slabBuf: ByteBuffer,
        slabLen: Int,
        isUiRoot: Boolean,
    ) = batchRunner.executeBatch(opsBuf, opCount, slabBuf, slabLen, isUiRoot)

    fun beginFlush() = batchRunner.beginFlush()
    fun endFlush(isUiRoot: Boolean) = batchRunner.endFlush(isUiRoot)

    fun registerHostedView(view: View): Int = synchronized(parkedHostedViews) {
        var handle = nextHostedViewHandle
        while (parkedHostedViews.containsKey(handle)) {
            handle = if (handle == Int.MAX_VALUE) 1 else handle + 1
        }
        nextHostedViewHandle = if (handle == Int.MAX_VALUE) 1 else handle + 1
        parkedHostedViews[handle] = view
        handle
    }

    fun unregisterHostedView(handle: Int): View? =
        if (handle == 0) null else synchronized(parkedHostedViews) { parkedHostedViews.remove(handle) }

    fun getHostContext(): Context = lifecycle.getHostContext()
    fun setViewportListener(listener: NsViewportListener?) = lifecycle.setViewportListener(listener)
    fun updateViewportSizeDp(widthDp: Float, heightDp: Float) = lifecycle.updateViewportSizeDp(widthDp, heightDp)
    fun attachBackPressedDispatcher(activity: Activity): Boolean = lifecycle.attachBackPressedDispatcher(activity)
    fun registerBackPressedHandler(activity: Activity, handler: NsBackPressedHandler): Boolean =
        lifecycle.registerBackPressedHandler(activity, handler)
    fun setUiEventListener(listener: NsUiEventListener?) { uiEventListener = listener }
    fun setBackPressListener(listener: Runnable?) = lifecycle.setBackPressListener(listener)
    fun dispatchBackPressed(): Boolean = lifecycle.dispatchBackPressed()

    fun setNodeClickable(nodeId: Int, clickable: Boolean) {
        if (nodeId == 0) return
        if (clickable) clickableNodes.add(nodeId) else clickableNodes.remove(nodeId)
        val bid = nodeBackend[nodeId]
        val backend = if (bid != 0) registry.backends[bid] else null
        if (backend != null) {
            runOnUiThreadSync {
                backend.onNodeClickableChanged(nodeId, clickable)
                if (gestureController.hasGestureState(nodeId)) {
                    getNativeView(nodeId)?.let { gestureController.attachListenerToView(nodeId, it) }
                }
            }
        }
    }

    /* ============================================================================
     * Single-Op Compatibility API, Accessibility, Dialogs & Verification Hooks
     * ============================================================================ */

    fun createView(nodeId: Int, widgetOpcode: Int, flags: Int) =
        opDispatcher.createView(nodeId, widgetOpcode, flags)
    fun createDynamicView(nodeId: Int, widgetTypeId: Int, backendId: Int = 0, createFlags: Int = 0) =
        opDispatcher.createDynamicView(nodeId, widgetTypeId, backendId, createFlags)
    fun destroyView(nodeId: Int) = opDispatcher.destroyView(nodeId)
    fun attachChild(parentId: Int, childId: Int, index: Int) = opDispatcher.attachChild(parentId, childId, index)
    fun detachChild(parentId: Int, childId: Int) = opDispatcher.detachChild(parentId, childId)
    fun applyFrame(nodeId: Int, x: Float, y: Float, width: Float, height: Float) =
        opDispatcher.applyFrame(nodeId, x, y, width, height)
    fun dispatchHostOp(opcode: Int, propId: Int, nodeId: Int, arg0: Int, arg1: Int) =
        opDispatcher.dispatchHostOp(opcode, propId, nodeId, arg0, arg1)
    fun dispatchHostOpSlab(opcode: Int, propId: Int, nodeId: Int, utf8Bytes: ByteArray) =
        opDispatcher.dispatchHostOpSlab(opcode, propId, nodeId, utf8Bytes)
    fun dispatchHostOpStr(opcode: Int, propId: Int, nodeId: Int, value: String) =
        opDispatcher.dispatchHostOpStr(opcode, propId, nodeId, value)
    fun onWidgetProp(opcode: Int, nodeId: Int, propId: Int, arg0: Int, arg1: Int) =
        opDispatcher.onWidgetProp(opcode, nodeId, propId, arg0, arg1)
    fun onWidgetStringProp(opcode: Int, nodeId: Int, propId: Int, utf8Bytes: ByteArray) =
        opDispatcher.onWidgetStringPropStr(opcode, nodeId, propId, String(utf8Bytes, StandardCharsets.UTF_8))
    fun onWidgetStringPropStr(opcode: Int, nodeId: Int, propId: Int, value: String) =
        opDispatcher.onWidgetStringPropStr(opcode, nodeId, propId, value)

    fun layoutCreateNode(nodeId: Int, widgetOpcode: Int) { customLayoutDelegate?.createNode(nodeId, widgetOpcode) }
    fun layoutDestroyNode(nodeId: Int) { customLayoutDelegate?.destroyNode(nodeId) }
    fun layoutAddChild(parentId: Int, childId: Int) { customLayoutDelegate?.addChild(parentId, childId) }
    fun layoutInsertChild(parentId: Int, childId: Int, index: Int) { customLayoutDelegate?.insertChild(parentId, childId, index) }
    fun layoutRemoveChild(parentId: Int, childId: Int) { customLayoutDelegate?.removeChild(parentId, childId) }
    fun layoutSetStyleF32(nodeId: Int, propId: Int, value: Float, unit: Int) =
        opDispatcher.layoutSetStyleF32(nodeId, propId, value, unit)
    fun layoutSetStyleI32(nodeId: Int, propId: Int, value: Int) =
        opDispatcher.layoutSetStyleI32(nodeId, propId, value)
    fun layoutSetStyleEdgesF32(nodeId: Int, propId: Int, value: Float, edgeMask: Int) =
        opDispatcher.layoutSetStyleEdgesF32(nodeId, propId, value, edgeMask)
    fun layoutResetStyle(nodeId: Int) = opDispatcher.layoutResetStyle(nodeId)
    fun layoutSetStyleStr(nodeId: Int, propId: Int, value: String) =
        opDispatcher.layoutSetStyleStr(nodeId, propId, value)
    fun layoutApplyCssBlock(nodeId: Int, cssBlock: String) =
        opDispatcher.layoutApplyCssBlock(nodeId, cssBlock)
    fun layoutCompute(rootId: Int, availableWidth: Float, availableHeight: Float) =
        opDispatcher.layoutCompute(rootId, availableWidth, availableHeight)
    fun layoutGetRect(nodeId: Int, outRect: FloatArray): Boolean =
        opDispatcher.layoutGetRect(nodeId, outRect)

    fun isLayoutValid(nodeId: Int): Boolean {
        val v = getNativeView(nodeId) ?: return false
        return v.isLaidOut && !v.isLayoutRequested
    }

    fun requestNodeLayout(nodeId: Int) { getNativeView(nodeId)?.requestLayout() }
    fun syncNodeLayoutParams(nodeId: Int) {
        val bid = nodeBackend[nodeId]
        if (bid != 0) registry.backends[bid]?.onNodeAttachedToExternalParent(nodeId)
    }

    fun setAccessibilityServiceEnabledForTest(enabled: Boolean) = a11yController.setServiceEnabledForTest(enabled)
    fun getA11yMetaCount(): Int = a11yController.getMetaCount()
    fun getA11yDelegateCount(): Int = a11yController.getDelegateCount()

    fun showAlertDialog(title: String, message: String, okButtonText: String, callback: NsDialogCallback) =
        dialogController.showAlertDialog(title, message, okButtonText, callback)
    fun showConfirmDialog(
        title: String,
        message: String,
        okButtonText: String,
        cancelButtonText: String,
        callback: NsDialogCallback,
    ) = dialogController.showConfirmDialog(title, message, okButtonText, cancelButtonText, callback)
    fun showPromptDialog(
        title: String,
        message: String,
        defaultText: String,
        okButtonText: String,
        cancelButtonText: String,
        callback: NsDialogCallback,
    ) = dialogController.showPromptDialog(title, message, defaultText, okButtonText, cancelButtonText, callback)
    fun showActionDialog(
        title: String,
        message: String,
        cancelButtonText: String,
        actionsEncoded: String,
        callback: NsDialogCallback,
    ) = dialogController.showActionDialog(title, message, cancelButtonText, actionsEncoded, callback)

    fun getNodeCount(): Int = nodeBackend.size
    fun isHostLaidOut(): Boolean = lifecycle.isHostLaidOut()
    fun settleHostLayout() = lifecycle.settleHostLayout()
    fun verifyRenderedTree(): Boolean = NsRuntimeDiagnostics.verifyRenderedTree(nodeBackend.size, registry.activeBackends)
    fun snapshotStateJson(): String = NsRuntimeDiagnostics.snapshotStateJson(
        runtime = this,
        activeBackends = registry.activeBackends,
        a11yController = a11yController,
        rootNodeId = rootNodeId,
        nativeLoaded = nativeLoaded,
        napiInstalled = napiInstalled,
    )
    fun emitVerificationLog(tag: String = VERIFY_TAG) =
        NsRuntimeDiagnostics.emitVerificationLog(this, registry.activeBackends, tag)
    fun afterNextFrame(done: Runnable) = lifecycle.afterNextFrame(done)
    fun probeNextFrame(done: Runnable) = lifecycle.probeNextFrame(done)
    fun getLastFrameTraversalNs(): Long = lifecycle.lastFrameTraversalNs
    fun reportFullyDrawn() = lifecycle.reportFullyDrawn()

    internal fun runOnUiThreadSync(block: () -> Unit) {
        if (Looper.myLooper() === Looper.getMainLooper()) {
            block()
            return
        }
        val latch = java.util.concurrent.CountDownLatch(1)
        mainHandler.post {
            try {
                block()
            } finally {
                latch.countDown()
            }
        }
        latch.await()
    }
}
