package org.nativescript.experiment.mason

import android.view.View
import android.view.ViewGroup
import android.widget.EditText
import android.widget.SeekBar
import androidx.appcompat.widget.SwitchCompat
import org.nativescript.experiment.NodeTable
import org.nativescript.experiment.NsAndroidRuntime
import org.nativescript.experiment.NsBackendHost
import org.nativescript.experiment.NsBackendIds
import org.nativescript.experiment.NsBackendVerifyResult
import org.nativescript.experiment.NsDirectRectBackend
import org.nativescript.experiment.NsHostOpBackend
import org.nativescript.experiment.NsLayoutBackend
import org.nativescript.experiment.NsLayoutOpBackend
import org.nativescript.experiment.NsNodeSnapshot
import org.nativescript.experiment.NsRect
import org.nativescript.experiment.NsRootLayoutBackend
import org.nativescript.experiment.NsWidgetOpBackend
import org.nativescript.mason.masonkit.Dimension
import org.nativescript.mason.masonkit.Element
import org.nativescript.mason.masonkit.Mason
import org.nativescript.mason.masonkit.MasonBatchExecutor
import org.nativescript.mason.masonkit.Node
import org.nativescript.mason.masonkit.Point
import org.nativescript.mason.masonkit.Size
import org.nativescript.mason.masonkit.Style
import org.nativescript.mason.masonkit.TextContainer
import org.nativescript.mason.masonkit.enums.Overflow
import java.util.Locale
import kotlin.math.roundToInt

/**
 * Modular MasonKit [NsLayoutBackend] SPI adapter for NativeScript Next Android apps.
 *
 * Delegates all layout computation, CSS box-model painting, text shaping, image loading,
 * scrolling, and foreign-view hosting directly to `masonkit-release.aar` (`Mason.shared`
 * and [MasonBatchExecutor]).
 */
class NsMasonKitBackend :
    NsLayoutBackend,
    NsHostOpBackend,
    NsWidgetOpBackend,
    NsLayoutOpBackend,
    NsDirectRectBackend,
    NsRootLayoutBackend {

    override val backendId: Int = NsBackendIds.BACKEND_MASON
    override val backendName: String = "mason"
    override val defaultPriority: Int = 100

    internal lateinit var host: NsBackendHost
    internal val mason: Mason = Mason.shared
    private val batchExecutor = MasonBatchExecutor(256)
    private val batchBridge = NsMasonBatchBridge(mason, batchExecutor)
    internal val nodes = NodeTable<MasonNodeRecord>(256)

    private val batchedStyles = ArrayList<MasonNodeRecord>(64)
    private val externalIds = NsMasonExternalIdAllocator()
    private val widgetProps = NsMasonWidgetProps(this)
    private val layoutProps = NsMasonLayoutProps(this)

    @Volatile
    private var inBatch: Boolean = false

    @Volatile
    private var layoutDirty: Boolean = false

    @Volatile
    private var rootNodeId: Int = 0

    override fun initialize(host: NsBackendHost) {
        this.host = host
        mason.preflight = true
        val d = host.getDensity()
        if (d > 0f && d.isFinite()) {
            mason.setDeviceScale(d)
        }
    }

    override fun onViewportChanged(widthDp: Float, heightDp: Float, density: Float) {
        if (density > 0f && density.isFinite()) {
            mason.setDeviceScale(density)
        }
        layoutDirty = true
    }

    override fun onBatchBegin() {
        inBatch = true
        batchedStyles.clear()
    }

    override fun onBatchEnd(isUiRoot: Boolean, rootNodeId: Int) {
        flushBatchedStyles()
        inBatch = false
        val rid = if (rootNodeId != 0) rootNodeId else this.rootNodeId
        if (isUiRoot && rid != 0 && layoutDirty) {
            nodes[rid]?.view?.requestLayout()
        }
    }

    internal fun markDirty() {
        layoutDirty = true
    }

    internal fun isRootNode(nodeId: Int): Boolean = nodeId == rootNodeId

    internal fun elementStyle(rec: MasonNodeRecord): Style? = (rec.view as? Element)?.style

    internal fun beginStyleEdit(rec: MasonNodeRecord, opInBatch: Boolean): Style? {
        val style = elementStyle(rec) ?: return null
        if ((opInBatch || inBatch) && !rec.styleBatched) {
            style.inBatch = true
            rec.styleBatched = true
            batchedStyles.add(rec)
        }
        return style
    }

    internal fun refreshTextContainerVisuals(rec: MasonNodeRecord) {
        if (rec.isFormattedText) return
        val text = rec.lastText ?: return
        val tc = rec.view as? TextContainer ?: return
        // MasonKit's TextEngine caches TextNode.attributes and preparedRun on the
        // existing TextNode child; clearing children before re-assigning textContent
        // forces a fresh TextNode synced with the updated style (color / weight).
        rec.node.removeChildren()
        tc.engine.textContent = text
        rec.view.invalidate()
    }

    private fun flushBatchedStyles() {
        val count = batchedStyles.size
        if (count == 0) return
        for (i in 0 until count) {
            val rec = batchedStyles[i]
            if (rec.styleBatched) {
                rec.styleBatched = false
                elementStyle(rec)?.inBatch = false
                if (rec.textColorDirty) {
                    rec.textColorDirty = false
                    refreshTextContainerVisuals(rec)
                }
                rec.view.invalidate()
            }
        }
        batchedStyles.clear()
    }

    internal fun execCssDecls(nodeId: Int, css: String) {
        if (css.isEmpty()) return
        // Flush any open style batch on this node first because MasonKit's
        // HTMLParser.applyDeclarations wraps edits in `style.configure { ... }`,
        // which resets `style.inBatch = false`.
        val rec = nodes[nodeId]
        if (rec != null && rec.styleBatched) {
            rec.styleBatched = false
            elementStyle(rec)?.inBatch = false
            if (rec.textColorDirty) {
                rec.textColorDirty = false
                refreshTextContainerVisuals(rec)
            }
        }
        batchBridge.execCssDecls(host.getContext(), nodeId, css)
    }

    override fun isLayoutDirty(): Boolean = layoutDirty

    override fun markLayoutDirty() {
        layoutDirty = true
    }

    override fun onRootNodeAttached(rootNodeId: Int) {
        this.rootNodeId = rootNodeId
        layoutDirty = true
    }

    override fun getNodeCount(): Int = nodes.size

    override fun getNativeView(nodeId: Int): View? = nodes[nodeId]?.view

    /* ============================================================================
     * Tree Lifecycle & External Foreign Views
     * ============================================================================ */

    override fun createView(nodeId: Int, widgetOpcode: Int, flags: Int, inBatch: Boolean): View? {
        if (nodeId == 0) return null
        nodes[nodeId]?.let { return it.view }

        val ctx = host.getContext()
        val d = host.getDensity()
        val op = widgetOpcode and 0xFF
        val rec = widgetProps.createNodeRecord(nodeId, op, ctx, d)

        rec.view.id = nodeId
        batchExecutor.registerForeignView(nodeId, rec.view)
        widgetProps.applyInitialWidgetCss(nodeId, op)
        widgetProps.wireControlListeners(rec)
        nodes[nodeId] = rec
        if (host.isNodeClickable(nodeId)) {
            applyTapEnabled(rec, true)
        }
        layoutDirty = true
        return rec.view
    }

    override fun destroyView(nodeId: Int) {
        val rec = nodes.remove(nodeId) ?: return
        if (rec.styleBatched) {
            rec.styleBatched = false
            elementStyle(rec)?.inBatch = false
        }
        rec.tapEnabled = false
        rec.view.setOnClickListener(null)
        rec.placeholderView?.setOnClickListener(null)
        rec.adoptedView?.setOnClickListener(null)
        when (val v = rec.view) {
            is EditText -> v.setOnEditorActionListener(null)
            is SwitchCompat -> v.setOnCheckedChangeListener(null)
            is SeekBar -> v.setOnSeekBarChangeListener(null)
        }
        rec.node.parent?.removeChild(rec.node)
        (rec.view.parent as? ViewGroup)?.removeView(rec.view)
        batchBridge.execDestroyNode(host.getContext(), nodeId)
        rec.adoptedView = null
        rec.placeholderView = null
        rec.placeholderNode = null
        if (rootNodeId == nodeId) {
            rootNodeId = 0
        }
        layoutDirty = true
    }

    override fun attachChild(parentId: Int, childId: Int, index: Int) {
        val parent = nodes[parentId] ?: return
        val child = nodes[childId] ?: return
        child.node.parent?.removeChild(child.node)
        if (parent.scrollHorizontal) {
            applyHorizontalScrollChildSizing(child)
        }
        val count = parent.node.getChildCount()
        if (index < 0 || index >= count) {
            parent.node.appendChild(child.node)
        } else {
            parent.node.addChildAt(child.node, index)
        }
        layoutDirty = true
    }

    private fun applyHorizontalScrollChildSizing(child: MasonNodeRecord) {
        val style = elementStyle(child) ?: return
        val wasBatched = child.styleBatched
        val s = beginStyleEdit(child, inBatch) ?: style
        if (!child.explicitFlexShrink) {
            s.flexShrink = 0f
        }
        if (!child.explicitWidth && s.size.width == Dimension.Auto) {
            s.size = Size(Dimension.MaxContent, s.size.height)
        }
        if (!wasBatched && !inBatch) {
            child.styleBatched = false
            s.inBatch = false
        }
    }

    internal fun syncHorizontalScrollChildren(parent: MasonNodeRecord) {
        if (!parent.scrollHorizontal) return
        val childNodes = parent.node.getChildren()
        for (i in childNodes.indices) {
            val childView = childNodes[i].view as? View ?: continue
            val childRec = nodes[childView.id] ?: continue
            applyHorizontalScrollChildSizing(childRec)
        }
    }

    override fun detachChild(parentId: Int, childId: Int) {
        val parent = nodes[parentId] ?: return
        val child = nodes[childId] ?: return
        parent.node.removeChild(child.node)
        layoutDirty = true
    }

    override fun attachExternalChild(parentId: Int, childView: View, index: Int) {
        val parent = nodes[parentId] ?: return
        val childNode = mason.nodeForView(childView)
        childNode.parent?.removeChild(childNode)
        // Propagate Android LayoutParams sizing (e.g. RecyclerView / FragmentHost MATCH_PARENT)
        // into the Mason foreign node so flex containers constrain external views cleanly.
        val lp = childView.layoutParams
        val d = host.getDensity().coerceAtLeast(1f)
        val css = StringBuilder("box-sizing: border-box; min-width: 0px; min-height: 0px;")
        if (lp == null || lp.width == ViewGroup.LayoutParams.MATCH_PARENT) {
            css.append(" width: 100%;")
        } else if (lp.width > 0) {
            css.append(" width: ${lp.width / d}px;")
        }
        if (lp == null || lp.height == ViewGroup.LayoutParams.MATCH_PARENT) {
            css.append(" height: 100%; flex-grow: 1; flex-shrink: 1;")
        } else if (lp.height > 0) {
            css.append(" height: ${lp.height / d}px;")
        }
        val extId = externalIds.acquire(childView) { candidate -> nodes.containsKey(candidate) }
        if (extId != 0) {
            batchExecutor.registerForeignView(extId, childView)
            execCssDecls(extId, css.toString())
        }
        val count = parent.node.getChildCount()
        if (index < 0 || index >= count) {
            parent.node.appendChild(childNode)
        } else {
            parent.node.addChildAt(childNode, index)
        }
        layoutDirty = true
    }

    override fun detachExternalChild(parentId: Int, childView: View) {
        val parent = nodes[parentId]
        val childNode = mason.nodeForView(childView)
        if (parent != null) {
            parent.node.removeChild(childNode)
            (parent.view as? ViewGroup)?.removeView(childView)
        } else {
            childNode.parent?.removeChild(childNode)
            (childView.parent as? ViewGroup)?.removeView(childView)
        }
        val extId = externalIds.release(childView)
        if (extId != 0) {
            batchBridge.execDestroyNode(host.getContext(), extId)
        }
        layoutDirty = true
    }

    override fun onNodeClickableChanged(nodeId: Int, clickable: Boolean) {
        val rec = nodes[nodeId] ?: return
        applyTapEnabled(rec, clickable)
    }

    private fun applyTapEnabled(rec: MasonNodeRecord, enabled: Boolean) {
        if (rec.tapEnabled == enabled) return
        rec.tapEnabled = enabled
        val view = rec.view
        if (enabled) {
            view.isClickable = true
            view.setOnClickListener {
                host.emitNodeEvent(rec.nodeId, "tap")
            }
        } else {
            view.setOnClickListener(null)
            if (rec.widgetOpcode != NsAndroidRuntime.OP_WIDGET_BUTTON) {
                view.isClickable = false
            }
        }
    }

    override fun onNodeA11yLabelChanged(nodeId: Int, label: String?) {
        val rec = nodes[nodeId] ?: return
        rec.view.contentDescription = label
    }

    /* ============================================================================
     * Host Opcodes (0x60..0x69)
     * ============================================================================ */

    override fun dispatchHostOp(
        opcode: Int,
        propId: Int,
        nodeId: Int,
        arg0: Int,
        arg1: Int,
        inBatch: Boolean,
    ) {
        val rec = nodes[nodeId]
        val op = opcode and 0xFF
        if (rec == null) {
            if (op == NsAndroidRuntime.OP_HOST_ADOPT_VIEW && arg0 != 0) {
                host.takeHostedView(arg0)
            }
            return
        }
        when (op) {
            NsAndroidRuntime.OP_HOST_SET_BG_COLOR -> {
                val argb = NsAndroidRuntime.rgbaToAndroidColor(arg0)
                val style = beginStyleEdit(rec, inBatch)
                if (style != null) {
                    val hex = String.format(Locale.US, "#%08X", arg0)
                    style.setBackgroundColor(hex)
                    style.backgroundColor = argb
                    rec.view.invalidate()
                } else {
                    rec.view.setBackgroundColor(argb)
                }
            }
            NsAndroidRuntime.OP_HOST_SET_OPACITY -> {
                val alpha = Float.fromBits(arg0).coerceIn(0f, 1f)
                rec.view.alpha = alpha
            }
            NsAndroidRuntime.OP_HOST_SET_VISIBILITY -> {
                val vis = when (arg0) {
                    1 -> View.INVISIBLE
                    2 -> View.GONE
                    else -> View.VISIBLE
                }
                rec.hostVisibility = vis
                if (!rec.displayNone) {
                    rec.view.visibility = vis
                }
                if (vis == View.GONE || !rec.displayNone) {
                    layoutDirty = true
                }
            }
            NsAndroidRuntime.OP_HOST_SET_CLIP -> {
                val clip = arg0 != 0
                val style = beginStyleEdit(rec, inBatch)
                val ov = if (clip) Overflow.Hidden else Overflow.Visible
                if (style != null) {
                    if (rec.widgetOpcode != NsAndroidRuntime.OP_WIDGET_SCROLL) {
                        val cur = style.overflow
                        val nx = if (cur.x == Overflow.Scroll || cur.x == Overflow.Auto) cur.x else ov
                        val ny = if (cur.y == Overflow.Scroll || cur.y == Overflow.Auto) cur.y else ov
                        style.overflow = Point(nx, ny)
                    }
                } else if (rec.widgetOpcode != NsAndroidRuntime.OP_WIDGET_SCROLL) {
                    execCssDecls(nodeId, if (clip) "overflow: hidden;" else "overflow: visible;")
                }
                rec.view.clipToOutline = clip
                (rec.view as? ViewGroup)?.let { vg ->
                    vg.clipChildren = clip
                    vg.clipToPadding = clip
                }
            }
            NsAndroidRuntime.OP_HOST_ADOPT_VIEW -> adoptHostedView(rec, arg0)
            NsAndroidRuntime.OP_HOST_SET_TRANSFORM -> {
                val v = rec.view
                val f = Float.fromBits(arg0)
                val d = host.getDensity()
                when (propId) {
                    1 -> v.translationX = f * d
                    2 -> v.translationY = f * d
                    3 -> v.scaleX = f
                    4 -> v.scaleY = f
                    5 -> v.rotation = f
                    6 -> v.rotationX = f
                    7 -> v.rotationY = f
                    8 -> v.pivotX = v.width * f
                    9 -> v.pivotY = v.height * f
                    10 -> {
                        v.translationX = 0f
                        v.translationY = 0f
                        v.scaleX = 1f
                        v.scaleY = 1f
                        v.rotation = 0f
                        v.rotationX = 0f
                        v.rotationY = 0f
                    }
                }
            }
        }
    }

    private fun adoptHostedView(rec: MasonNodeRecord, handle: Int) {
        if (handle == 0) {
            val oldAdopted = rec.adoptedView ?: return
            val placeholder = rec.placeholderView ?: return
            val placeholderNode = rec.placeholderNode ?: mason.nodeForView(placeholder)
            swapNodeView(rec, oldAdopted, rec.node, placeholder, placeholderNode)
            rec.adoptedView = null
            return
        }
        val adopted = host.takeHostedView(handle) ?: return
        if (rec.view === adopted) return
        if (rec.placeholderView == null) {
            rec.placeholderView = rec.view
            rec.placeholderNode = rec.node
        }
        val oldView = rec.view
        val oldNode = rec.node
        val newNode = mason.nodeForView(adopted)
        rec.adoptedView = adopted
        swapNodeView(rec, oldView, oldNode, adopted, newNode)
    }

    private fun swapNodeView(
        rec: MasonNodeRecord,
        oldView: View,
        oldNode: Node,
        newView: View,
        newNode: Node,
    ) {
        if (rec.styleBatched) {
            rec.styleBatched = false
            elementStyle(rec)?.inBatch = false
        }
        val hadTap = rec.tapEnabled
        if (hadTap) {
            oldView.setOnClickListener(null)
        }
        val oldParent = oldNode.parent
        val oldIdx = oldParent?.getChildren()?.indexOf(oldNode) ?: -1
        val oldAndroidParent = oldView.parent as? ViewGroup
        val oldAndroidIdx = oldAndroidParent?.indexOfChild(oldView) ?: -1

        oldParent?.removeChild(oldNode)
        (oldView.parent as? ViewGroup)?.removeView(oldView)
        newNode.parent?.removeChild(newNode)
        (newView.parent as? ViewGroup)?.removeView(newView)

        newView.id = rec.nodeId
        rec.view = newView
        rec.node = newNode
        batchExecutor.registerForeignView(rec.nodeId, newView)

        if (oldParent != null) {
            val count = oldParent.getChildCount()
            if (oldIdx in 0..count) {
                oldParent.addChildAt(newNode, oldIdx)
            } else {
                oldParent.appendChild(newNode)
            }
        } else if (oldAndroidParent != null) {
            if (oldAndroidIdx in 0..oldAndroidParent.childCount) {
                oldAndroidParent.addView(newView, oldAndroidIdx)
            } else {
                oldAndroidParent.addView(newView)
            }
        }

        if (host.isNodeClickable(rec.nodeId) || hadTap) {
            rec.tapEnabled = false
            applyTapEnabled(rec, true)
        }
        host.onNodeViewReplaced(rec.nodeId, newView)
        layoutDirty = true
    }

    /* ============================================================================
     * Delegated Widget & Layout Style Ops
     * ============================================================================ */

    override fun dispatchWidgetProp(
        opcode: Int,
        nodeId: Int,
        propId: Int,
        arg0: Int,
        arg1: Int,
        inBatch: Boolean,
    ) = widgetProps.dispatchWidgetProp(opcode, nodeId, propId, arg0, arg1, inBatch)

    override fun dispatchWidgetStr(
        opcode: Int,
        nodeId: Int,
        propId: Int,
        value: String,
        inBatch: Boolean,
    ) = widgetProps.dispatchWidgetStr(opcode, nodeId, propId, value, inBatch)

    override fun setStyleF32(nodeId: Int, propId: Int, value: Float, unit: Int, inBatch: Boolean) =
        layoutProps.setStyleF32(nodeId, propId, value, unit, inBatch)

    override fun setStyleI32(nodeId: Int, propId: Int, value: Int, inBatch: Boolean) =
        layoutProps.setStyleI32(nodeId, propId, value, inBatch)

    override fun setStyleEdgesF32(
        nodeId: Int,
        propId: Int,
        value: Float,
        edgeMask: Int,
        inBatch: Boolean,
    ) = layoutProps.setStyleEdgesF32(nodeId, propId, value, edgeMask, inBatch)

    override fun resetStyle(nodeId: Int, inBatch: Boolean) =
        layoutProps.resetStyle(nodeId, inBatch)

    override fun setStyleStr(nodeId: Int, propId: Int, value: String, inBatch: Boolean) =
        layoutProps.setStyleStr(nodeId, propId, value, inBatch)

    override fun applyCssBlockOp(nodeId: Int, cssBlock: String, inBatch: Boolean) =
        layoutProps.applyCssBlockOp(nodeId, cssBlock, inBatch)

    override fun applyFrame(
        nodeId: Int,
        x: Float,
        y: Float,
        width: Float,
        height: Float,
        inBatch: Boolean,
    ) = layoutProps.applyFrame(nodeId, x, y, width, height, inBatch)

    /* ============================================================================
     * Layout Compute, Geometry Query & Diagnostics
     * ============================================================================ */

    override fun computeLayout(rootId: Int, availableWidth: Float, availableHeight: Float) {
        flushBatchedStyles()
        val rec = nodes[rootId] ?: return
        val d = host.getDensity()
        val wPx = if (availableWidth.isFinite() && availableWidth > 0f) availableWidth * d else -1f
        val hPx = if (availableHeight.isFinite() && availableHeight > 0f) availableHeight * d else -1f
        if (rec.view is Element) {
            batchBridge.execLayoutRoot(host.getContext(), rootId, wPx, hPx, d)
        } else {
            rec.view.measure(
                View.MeasureSpec.makeMeasureSpec(
                    if (wPx > 0f) wPx.roundToInt() else 0,
                    if (wPx > 0f) View.MeasureSpec.EXACTLY else View.MeasureSpec.UNSPECIFIED,
                ),
                View.MeasureSpec.makeMeasureSpec(
                    if (hPx > 0f) hPx.roundToInt() else 0,
                    if (hPx > 0f) View.MeasureSpec.EXACTLY else View.MeasureSpec.UNSPECIFIED,
                ),
            )
            rec.view.layout(0, 0, rec.view.measuredWidth, rec.view.measuredHeight)
        }
        layoutDirty = false
    }

    override fun getRect(nodeId: Int): NsRect? {
        val out = FloatArray(4)
        return if (writeRectDp(nodeId, out)) NsRect(out[0], out[1], out[2], out[3]) else null
    }

    override fun writeRectDp(nodeId: Int, outRect: FloatArray): Boolean {
        if (outRect.size < 4) return false
        val rec = nodes[nodeId] ?: return false
        val invD = 1f / host.getDensity().coerceAtLeast(0.0001f)
        if (batchExecutor.getRect(nodeId, outRect)) {
            outRect[0] *= invD
            outRect[1] *= invD
            outRect[2] *= invD
            outRect[3] *= invD
            return true
        }
        val v = rec.view
        outRect[0] = v.left * invD
        outRect[1] = v.top * invD
        outRect[2] = v.width * invD
        outRect[3] = v.height * invD
        return true
    }

    override fun verifyRenderedNodes(): NsBackendVerifyResult {
        val rid = rootNodeId
        if (rid != 0) {
            val rootRec = nodes[rid]
            if (rootRec != null && (layoutDirty || rootRec.view.width == 0 || rootRec.view.height == 0)) {
                computeLayout(rid, host.getViewportWidthDp(), host.getViewportHeightDp())
            }
        }
        var hasView = false
        var hasText = false
        var anyImage = false
        var hasImage = false
        for (rec in nodes.values) {
            if (rec.view.width > 0 && rec.view.height > 0) {
                hasView = true
                if (rec.widgetOpcode == NsAndroidRuntime.OP_WIDGET_TEXT && !rec.lastText.isNullOrEmpty()) {
                    hasText = true
                }
            }
            if (rec.widgetOpcode == NsAndroidRuntime.OP_WIDGET_IMAGE) {
                anyImage = true
                if (rec.view.width > 0 && rec.view.height > 0) {
                    hasImage = true
                }
            }
        }
        return NsBackendVerifyResult(
            valid = hasView,
            hasView = hasView,
            hasText = hasText,
            anyImage = anyImage,
            hasImage = hasImage,
        )
    }

    override fun collectNodeSnapshots(out: MutableList<NsNodeSnapshot>) {
        val rectBuf = FloatArray(4)
        for (rec in nodes.values) {
            val id = rec.nodeId
            val rect = if (writeRectDp(id, rectBuf)) {
                NsRect(rectBuf[0], rectBuf[1], rectBuf[2], rectBuf[3])
            } else {
                NsRect()
            }
            out.add(
                NsNodeSnapshot(
                    nodeId = id,
                    backendName = backendName,
                    widgetOpcode = rec.widgetOpcode,
                    view = rec.view,
                    rect = rect,
                    text = rec.lastText,
                    src = rec.lastImageSrc,
                ),
            )
        }
    }
}
