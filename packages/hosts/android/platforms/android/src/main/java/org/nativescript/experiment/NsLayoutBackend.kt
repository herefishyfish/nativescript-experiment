package org.nativescript.experiment

import android.app.Activity
import android.content.Context
import android.view.View
import java.nio.ByteBuffer

/**
 * Canonical backend IDs carried in `CREATE_NODE`'s `flags & 0xFF`.
 * `flags ushr 8` carries backend-specific subtype/flags.
 */
object NsBackendIds {
    /** Picks the highest-priority registered backend automatically. */
    const val BACKEND_DEFAULT = 0
    /** Standard built-in NativeScript Android view & layout backend (`@ns-experiment/compat`). */
    const val BACKEND_STANDARD = 1
    /** Alias for [BACKEND_STANDARD]. */
    const val BACKEND_LEGACY = BACKEND_STANDARD
    /** Native Rust MasonKit layout/view backend (`@ns-experiment/layout-mason`). */
    const val BACKEND_MASON = 2
    /** Reserved for Yoga layout backend (`@ns-experiment/layout-yoga`). */
    const val BACKEND_YOGA = 3
    /** Custom / third-party plugin backends (`16..255`). */
    const val BACKEND_CUSTOM_MIN = 16
    const val MAX_BACKENDS = 256
}

/**
 * Computed layout rectangle matching `ns_rect_t` in `native/kernel/include/ns_kernel.h`.
 */
data class NsRect(
    val x: Float = 0f,
    val y: Float = 0f,
    val width: Float = 0f,
    val height: Float = 0f,
)

/**
 * Diagnostic snapshot entry contributed by a backend for `NsAndroidRuntime.snapshotStateJson()`
 * and `emitVerificationLog()`.
 */
data class NsNodeSnapshot(
    val nodeId: Int,
    val backendName: String,
    val widgetOpcode: Int,
    val view: View,
    val rect: NsRect,
    val text: String? = null,
    val src: String? = null,
    val extraJson: String? = null,
    val extraLogInfo: String? = null,
)

/**
 * Aggregated tree verification flags reported by a backend for `verifyRenderedTree()`.
 */
data class NsBackendVerifyResult(
    val valid: Boolean = true,
    val hasView: Boolean = false,
    val hasText: Boolean = false,
    val anyImage: Boolean = false,
    val hasImage: Boolean = false,
)

/**
 * Narrow host services injected into every registered backend (`Dependency Inversion`).
 * Backends depend only on this interface, never on concrete `NsAndroidRuntime` internals.
 */
interface NsBackendHost {
    fun getContext(): Context
    fun getDensity(): Float
    fun getViewportWidthDp(): Float
    fun getViewportHeightDp(): Float
    fun getHostActivity(): Activity?
    fun takeHostedView(handle: Int): View?
    fun emitNodeEvent(nodeId: Int, eventName: String)
    fun emitNodeValueEvent(nodeId: Int, eventName: String, value: String)
    fun isAccessibilityServiceEnabled(): Boolean
    fun getSharedAccessibilityDelegate(): View.AccessibilityDelegate
    fun isNodeClickable(nodeId: Int): Boolean
    fun attachA11yDelegateIfNeeded(nodeId: Int, view: View)
    fun onNodeViewReplaced(nodeId: Int, newView: View)
    fun onRootViewReady(nodeId: Int)
    fun isSubtreeRoot(nodeId: Int): Boolean = false
    fun resolveNodeView(nodeId: Int): View? = null
}

/**
 * Core backend contract (`Interface Segregation`): owns node lifecycle, same-backend &
 * cross-backend child parenting, and native `View` lookup.
 *
 * Minimal backends (e.g. a pure Canvas/Skia surface) only need to implement `NsLayoutBackend`
 * (which extends `NsNodeBackend`) and whichever optional capability interfaces below they support.
 */
interface NsNodeBackend {
    /** Unique slot ID in `1..255` (see [NsBackendIds]). */
    val backendId: Int

    /** Short diagnostic identifier (e.g. `"legacy"`, `"mason"`, `"yoga"`). */
    val backendName: String

    /**
     * Selection priority when `CREATE_NODE` passes `backendId == BACKEND_DEFAULT (0)`.
     * Higher wins, keeping `NsAndroidRuntime` open for extension without hardcoding backend names.
     */
    val defaultPriority: Int
        get() = 50

    /** Called once when the backend is registered with the runtime. */
    fun initialize(host: NsBackendHost)

    fun createView(nodeId: Int, widgetOpcode: Int, flags: Int, inBatch: Boolean): View?

    fun destroyView(nodeId: Int)

    fun attachChild(parentId: Int, childId: Int, index: Int)

    fun detachChild(parentId: Int, childId: Int)

    /**
     * Cross-backend parenting hook: attaches a `View` owned by a different backend under
     * `parentId` at `index` (`-1` or `>= childCount` appends).
     */
    fun attachExternalChild(parentId: Int, childView: View, index: Int)

    /** Cross-backend detach hook matching [attachExternalChild]. */
    fun detachExternalChild(parentId: Int, childView: View)

    /**
     * Notification invoked after a backend-owned node's native [View] is attached into an external
     * Android `ViewGroup` (e.g. a recycled `ListView` row wrapper) so the backend can synchronize
     * its stored layout parameters onto the new parent.
     */
    fun onNodeAttachedToExternalParent(nodeId: Int) {}

    fun getNativeView(nodeId: Int): View?

    fun getNodeCount(): Int

    fun onBatchBegin() {}

    fun onBatchEnd(isUiRoot: Boolean, rootNodeId: Int) {}

    fun onActivityAttached(activity: Activity) {}

    fun onViewportChanged(widthDp: Float, heightDp: Float, density: Float) {}

    fun onAccessibilityServiceChanged(enabled: Boolean) {}

    fun onNodeClickableChanged(nodeId: Int, clickable: Boolean) {}

    fun onNodeA11yLabelChanged(nodeId: Int, label: String?) {}

    fun collectNodeSnapshots(out: MutableList<NsNodeSnapshot>) {}

    fun verifyRenderedNodes(): NsBackendVerifyResult = NsBackendVerifyResult()
}

/** Optional capability for handling host opcodes (`0x60..0x9F`). */
interface NsHostOpBackend {
    fun dispatchHostOp(
        opcode: Int,
        propId: Int,
        nodeId: Int,
        arg0: Int,
        arg1: Int,
        inBatch: Boolean,
    )

    fun dispatchHostOpStr(opcode: Int, propId: Int, nodeId: Int, value: String) {}
}

/** Optional capability for handling widget opcodes (`0xA0..0xFF`). */
interface NsWidgetOpBackend {
    fun dispatchWidgetProp(
        opcode: Int,
        nodeId: Int,
        propId: Int,
        arg0: Int,
        arg1: Int,
        inBatch: Boolean,
    )

    fun dispatchWidgetStr(
        opcode: Int,
        nodeId: Int,
        propId: Int,
        value: String,
        inBatch: Boolean,
    )
}

/** Optional capability for handling layout style & compute opcodes (`0x20..0x5F`, `COMPUTE_LAYOUT`). */
interface NsLayoutOpBackend {
    fun setStyleF32(nodeId: Int, propId: Int, value: Float, unit: Int, inBatch: Boolean)
    fun setStyleI32(nodeId: Int, propId: Int, value: Int, inBatch: Boolean)
    fun setStyleEdgesF32(nodeId: Int, propId: Int, value: Float, edgeMask: Int, inBatch: Boolean)
    fun resetStyle(nodeId: Int, inBatch: Boolean)
    fun computeLayout(rootId: Int, availableWidth: Float, availableHeight: Float)
    fun getRect(nodeId: Int): NsRect?
    fun applyFrame(nodeId: Int, x: Float, y: Float, width: Float, height: Float, inBatch: Boolean) {}
    /** Canonical `NS_OP_LAYOUT_SET_STR` (`0x24`) UTF-8 style property setter (`propId` = `ns_style_prop_t`). */
    fun setStyleStr(nodeId: Int, propId: Int, value: String, inBatch: Boolean) {}
    /** Canonical `NS_OP_APPLY_CSS_BLOCK` (`0x25`) UTF-8 CSS declaration block applier. */
    fun applyCssBlockOp(nodeId: Int, cssBlock: String, inBatch: Boolean) {}
}

/** Optional capability for root layout invalidation & dirty tracking. */
interface NsRootLayoutBackend {
    fun isLayoutDirty(): Boolean
    fun markLayoutDirty()
    fun onRootNodeAttached(rootNodeId: Int) {}
}

/**
 * Optional capability allowing a native-backed layout engine (e.g. Rust `ns-mason-core`)
 * to drain all its layout/tree/CSS opcodes directly from the `executeBatch` DirectByteBuffer
 * in a single JNI crossing while leaving other backends completely untouched.
 */
interface NsBatchDrainBackend {
    val backendId: Int
    fun drainAndroidBatch(
        opsBuf: ByteBuffer,
        opCount: Int,
        slabBuf: ByteBuffer,
        slabLen: Int,
        defaultBackendId: Int,
    ): Boolean

    /**
     * Returns `true` when this backend already applied `(opcode, propId)` during
     * [drainAndroidBatch], allowing `NsAndroidRuntime` to skip duplicate fallback dispatch
     * through [NsLayoutOpBackend].
     *
     * Backends that partially drain a batch should override this predicate to return `false`
     * for opcodes/properties that still require Kotlin fallback dispatch.
     */
    fun handlesBatchProp(opcode: Int, propId: Int): Boolean = true
}

/**
 * Service Provider Interface discovered via `META-INF/services/org.nativescript.experiment.NsLayoutBackend`
 * (or registered programmatically via `NsAndroidRuntime.registerBackend`).
 *
 * Implementations MUST provide a public no-arg constructor and additionally implement whichever
 * optional capability interfaces ([NsHostOpBackend], [NsWidgetOpBackend], [NsLayoutOpBackend],
 * [NsRootLayoutBackend]) they support.
 */
interface NsLayoutBackend : NsNodeBackend
