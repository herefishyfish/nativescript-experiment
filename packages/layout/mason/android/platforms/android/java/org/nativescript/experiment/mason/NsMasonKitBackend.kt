package org.nativescript.experiment.mason

import android.content.res.ColorStateList
import android.graphics.PorterDuff
import android.text.Editable
import android.text.InputFilter
import android.text.InputType
import android.text.TextWatcher
import android.text.method.PasswordTransformationMethod
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.SeekBar
import androidx.appcompat.content.res.AppCompatResources
import androidx.appcompat.view.ContextThemeWrapper
import androidx.appcompat.widget.SwitchCompat
import org.nativescript.experiment.NodeTable
import org.nativescript.experiment.NsAndroidRuntime
import org.nativescript.experiment.NsBackendHost
import org.nativescript.experiment.NsBackendIds
import org.nativescript.experiment.NsBackendVerifyResult
import org.nativescript.experiment.NsDirectRectBackend
import org.nativescript.experiment.NsFormattedTextHelper
import org.nativescript.experiment.NsHostOpBackend
import org.nativescript.experiment.NsLayoutBackend
import org.nativescript.experiment.NsLayoutOpBackend
import org.nativescript.experiment.NsNodeSnapshot
import org.nativescript.experiment.NsRect
import org.nativescript.experiment.NsRootLayoutBackend
import org.nativescript.experiment.NsWidgetOpBackend
import org.nativescript.fontmanager.FontWeight
import org.nativescript.mason.masonkit.Dimension
import org.nativescript.mason.masonkit.Element
import org.nativescript.mason.masonkit.Img
import org.nativescript.mason.masonkit.LengthPercentage
import org.nativescript.mason.masonkit.LengthPercentageAuto
import org.nativescript.mason.masonkit.Mason
import org.nativescript.mason.masonkit.MasonBatchExecutor
import org.nativescript.mason.masonkit.Node
import org.nativescript.mason.masonkit.Point
import org.nativescript.mason.masonkit.Rect
import org.nativescript.mason.masonkit.Size
import org.nativescript.mason.masonkit.Style
import org.nativescript.mason.masonkit.Styles
import org.nativescript.mason.masonkit.TextContainer
import org.nativescript.mason.masonkit.TextView as MasonTextView
import org.nativescript.mason.masonkit.TwoDScrollView
import org.nativescript.mason.masonkit.enums.AlignContent
import org.nativescript.mason.masonkit.enums.AlignItems
import org.nativescript.mason.masonkit.enums.AlignSelf
import org.nativescript.mason.masonkit.enums.BorderStyle
import org.nativescript.mason.masonkit.enums.BoxSizing
import org.nativescript.mason.masonkit.enums.Display
import org.nativescript.mason.masonkit.enums.FlexDirection
import org.nativescript.mason.masonkit.enums.FlexWrap
import org.nativescript.mason.masonkit.enums.JustifyContent
import org.nativescript.mason.masonkit.enums.ObjectFit
import org.nativescript.mason.masonkit.enums.Overflow
import org.nativescript.mason.masonkit.enums.Position
import org.nativescript.mason.masonkit.enums.TextAlign
import org.nativescript.mason.masonkit.enums.TextType
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.charset.StandardCharsets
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

    private lateinit var host: NsBackendHost
    private val mason: Mason = Mason.shared
    private val batchExecutor = MasonBatchExecutor(256)
    private val singleCmdBuf: ByteBuffer = ByteBuffer.allocate(64).order(ByteOrder.LITTLE_ENDIAN)

    private class MasonNodeRecord(
        val nodeId: Int,
        val widgetOpcode: Int,
        var view: View,
        var node: Node,
    ) {
        var styleBatched: Boolean = false
        var textColorDirty: Boolean = false
        var isFormattedText: Boolean = false
        var scrollHorizontal: Boolean = false
        var explicitWidth: Boolean = false
        var explicitFlexShrink: Boolean = false
        var hostVisibility: Int = View.VISIBLE
        var displayNone: Boolean = false
        var lastText: String? = null
        var lastImageSrc: String? = null
        var imageTintArgb: Int = 0
        var tapEnabled: Boolean = false
        var borderColorApplied: Boolean = false
        var suppressEvents: Boolean = false
        var inputKeyboardType: Int = 0
        var inputSecure: Boolean = false
        var switchOnColor: Int = 0xFF00B894.toInt()
        var switchOffColor: Int = 0xFF475569.toInt()
        var sliderMin: Float = 0f
        var sliderMax: Float = 100f
        var sliderStep: Float = 1f
        var sliderValue: Float = 0f
        var adoptedView: View? = null
    }

    private val nodes = NodeTable<MasonNodeRecord>(256)
    private val batchedStyles = ArrayList<MasonNodeRecord>(64)
    private var nextExternalBatchId: Int = 60_000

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

    private fun elementStyle(rec: MasonNodeRecord): Style? = (rec.view as? Element)?.style

    private fun beginStyleEdit(rec: MasonNodeRecord, opInBatch: Boolean): Style? {
        val style = elementStyle(rec) ?: return null
        if ((opInBatch || inBatch) && !rec.styleBatched) {
            style.inBatch = true
            rec.styleBatched = true
            batchedStyles.add(rec)
        }
        return style
    }

    private fun refreshTextContainerVisuals(rec: MasonNodeRecord) {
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

    private fun execCssDecls(nodeId: Int, css: String) {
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
        val bytes = css.toByteArray(StandardCharsets.UTF_8)
        val strBuf = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
        singleCmdBuf.clear()
        // Batch header (8 bytes): magic (u32), version (u16), flags (u16)
        singleCmdBuf.putInt(MasonBatchExecutor.MAGIC)
        singleCmdBuf.putShort(MasonBatchExecutor.VERSION.toShort())
        singleCmdBuf.putShort(0.toShort())
        // Record header (8 bytes): opcode (u8), flags (u8), extra (u16), nodeId (u32)
        singleCmdBuf.put(MasonBatchExecutor.OP_APPLY_CSS_DECLS.toByte())
        singleCmdBuf.put(0.toByte())
        singleCmdBuf.putShort(0.toShort())
        singleCmdBuf.putInt(nodeId)
        // Payload (8 bytes): strOffset (u32), strLen (u32)
        singleCmdBuf.putInt(0)
        singleCmdBuf.putInt(bytes.size)
        val cmdLen = singleCmdBuf.position()
        singleCmdBuf.flip()
        batchExecutor.execute(host.getContext(), mason, singleCmdBuf, cmdLen, strBuf, bytes.size)
    }

    private fun execLayoutRoot(nodeId: Int, availWidthPx: Float, availHeightPx: Float, density: Float) {
        singleCmdBuf.clear()
        // Batch header (8 bytes)
        singleCmdBuf.putInt(MasonBatchExecutor.MAGIC)
        singleCmdBuf.putShort(MasonBatchExecutor.VERSION.toShort())
        singleCmdBuf.putShort(0.toShort())
        // Record header (8 bytes): opcode (u8), flags (u8), extra (u16), nodeId (u32)
        singleCmdBuf.put(MasonBatchExecutor.OP_LAYOUT_ROOT.toByte())
        singleCmdBuf.put(0.toByte())
        singleCmdBuf.putShort(0.toShort())
        singleCmdBuf.putInt(nodeId)
        // Payload (12 bytes): availWidth (f32), availHeight (f32), dpiScale (f32)
        singleCmdBuf.putFloat(availWidthPx)
        singleCmdBuf.putFloat(availHeightPx)
        singleCmdBuf.putFloat(density)
        val cmdLen = singleCmdBuf.position()
        singleCmdBuf.flip()
        batchExecutor.execute(host.getContext(), mason, singleCmdBuf, cmdLen, null, 0)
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

    override fun createView(nodeId: Int, widgetOpcode: Int, flags: Int, inBatch: Boolean): View? {
        if (nodeId == 0) return null
        nodes[nodeId]?.let { return it.view }

        val ctx = host.getContext()
        val d = host.getDensity()
        val op = widgetOpcode and 0xFF

        val rec: MasonNodeRecord = when (op) {
            NsAndroidRuntime.OP_WIDGET_TEXT -> {
                val tv = mason.createTextView(ctx, TextType.None)
                tv.style.configure { s ->
                    s.boxSizing = BoxSizing.BorderBox
                    s.position = Position.Relative
                    // Vertically center text inside explicit-height boxes (matching NsTextHost's
                    // Gravity.CENTER_VERTICAL) without affecting horizontal textAlign (flexDirection=Row
                    // with default justifyContent keeps containerAlignmentFactor == 0f).
                    s.display = Display.Flex
                    s.flexDirection = FlexDirection.Row
                    s.alignItems = AlignItems.Center
                    s.fontSize = 14f
                    s.color = 0xFF000000.toInt()
                }
                MasonNodeRecord(nodeId, op, tv, tv.node)
            }
            NsAndroidRuntime.OP_WIDGET_IMAGE -> {
                val img = mason.createImageView(ctx)
                img.style.configure { s ->
                    s.boxSizing = BoxSizing.BorderBox
                    s.position = Position.Relative
                }
                img.objectFit = ObjectFit.Contain
                MasonNodeRecord(nodeId, op, img, img.node)
            }
            NsAndroidRuntime.OP_WIDGET_SCROLL -> {
                val scroll = mason.createScrollView(ctx)
                scroll.enableScrollX = false
                scroll.enableScrollY = true
                scroll.isVerticalScrollBarEnabled = true
                scroll.isHorizontalScrollBarEnabled = false
                scroll.style.configure { s ->
                    s.boxSizing = BoxSizing.BorderBox
                    s.position = Position.Relative
                    s.display = Display.Flex
                    s.flexDirection = FlexDirection.Column
                    s.flexShrink = 1f
                    s.minSize = Size(Dimension.Points(0f), Dimension.Points(0f))
                    s.overflow = Point(Overflow.Hidden, Overflow.Scroll)
                }
                MasonNodeRecord(nodeId, op, scroll, scroll.node)
            }
            NsAndroidRuntime.OP_WIDGET_BUTTON -> {
                val btn = mason.createButton(ctx)
                btn.isClickable = true
                btn.isFocusable = true
                btn.style.configure { s ->
                    s.boxSizing = BoxSizing.BorderBox
                    s.position = Position.Relative
                    s.fontSize = 14f
                    s.color = 0xFF000000.toInt()
                    s.textAlign = TextAlign.Center
                }
                MasonNodeRecord(nodeId, op, btn, btn.node)
            }
            NsAndroidRuntime.OP_WIDGET_INPUT -> {
                val padH = (12f * d).roundToInt()
                val padV = (4f * d).roundToInt()
                val et = EditText(ctx).apply {
                    background = null
                    setTextColor(0xFFF8FAFC.toInt())
                    setHintTextColor(0xFF94A3B8.toInt())
                    setTextSize(TypedValue.COMPLEX_UNIT_DIP, 15f)
                    isSingleLine = true
                    gravity = Gravity.CENTER_VERTICAL or Gravity.START
                    imeOptions = EditorInfo.IME_ACTION_DONE
                    inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
                    setPadding(padH, padV, padH, padV)
                }
                val node = mason.nodeForView(et)
                MasonNodeRecord(nodeId, op, et, node)
            }
            NsAndroidRuntime.OP_WIDGET_SWITCH -> {
                // Ensure SwitchCompat always resolves ?attr/switchStyle (thumb/track drawables
                // and clickable/focusable defaults) even when mounted from Application context
                // during pre-Activity boot (e.g. hidden display:none tabs).
                val switchCtx = ContextThemeWrapper(ctx, androidx.appcompat.R.style.Theme_AppCompat_NoActionBar)
                val sw = SwitchCompat(switchCtx).apply {
                    showText = false
                    gravity = Gravity.CENTER
                }
                val node = mason.nodeForView(sw)
                val swRec = MasonNodeRecord(nodeId, op, sw, node)
                applySwitchColors(sw, swRec)
                swRec
            }
            NsAndroidRuntime.OP_WIDGET_SLIDER -> {
                val sb = SeekBar(ctx).apply {
                    max = 100
                    progress = 0
                    val tint = ColorStateList.valueOf(0xFF00B894.toInt())
                    progressTintList = tint
                    thumbTintList = tint
                    progressBackgroundTintList = ColorStateList.valueOf(0xFF334155.toInt())
                }
                val node = mason.nodeForView(sb)
                MasonNodeRecord(nodeId, op, sb, node)
            }
            else -> {
                val v = mason.createView(ctx)
                v.style.configure { s ->
                    s.boxSizing = BoxSizing.BorderBox
                    s.position = Position.Relative
                    s.display = Display.Flex
                    s.flexDirection = FlexDirection.Column
                    s.minSize = Size(Dimension.Points(0f), Dimension.Points(0f))
                }
                MasonNodeRecord(nodeId, op, v, v.node)
            }
        }

        rec.view.id = nodeId
        batchExecutor.registerForeignView(nodeId, rec.view)
        when (op) {
            NsAndroidRuntime.OP_WIDGET_INPUT ->
                execCssDecls(nodeId, "display: block; height: 46px; min-height: 36px; min-width: 0px;")
            NsAndroidRuntime.OP_WIDGET_SWITCH ->
                execCssDecls(nodeId, "display: block; width: 56px; height: 34px;")
            NsAndroidRuntime.OP_WIDGET_SLIDER ->
                execCssDecls(nodeId, "display: block; flex-shrink: 1; height: 36px; min-width: 80px;")
        }
        wireControlListeners(rec)
        nodes[nodeId] = rec
        if (host.isNodeClickable(nodeId)) {
            applyTapEnabled(rec, true)
        }
        layoutDirty = true
        return rec.view
    }

    private fun wireControlListeners(rec: MasonNodeRecord) {
        when (val v = rec.view) {
            is EditText -> {
                v.addTextChangedListener(object : TextWatcher {
                    override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
                    override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
                    override fun afterTextChanged(s: Editable?) {
                        if (!rec.suppressEvents) {
                            val txt = s?.toString() ?: ""
                            rec.lastText = txt
                            host.emitNodeValueEvent(rec.nodeId, "textChange", txt)
                        }
                    }
                })
                v.setOnEditorActionListener { _, actionId, event ->
                    val isReturn = actionId == EditorInfo.IME_ACTION_DONE ||
                        actionId == EditorInfo.IME_ACTION_GO ||
                        actionId == EditorInfo.IME_ACTION_SEARCH ||
                        actionId == EditorInfo.IME_ACTION_SEND ||
                        (event != null && event.keyCode == KeyEvent.KEYCODE_ENTER && event.action == KeyEvent.ACTION_UP)
                    if (isReturn) {
                        host.emitNodeValueEvent(rec.nodeId, "returnPress", v.text?.toString() ?: "")
                    }
                    false
                }
            }
            is SwitchCompat -> {
                v.setOnCheckedChangeListener { _, isChecked ->
                    if (!rec.suppressEvents) {
                        host.emitNodeValueEvent(rec.nodeId, "checkedChange", if (isChecked) "true" else "false")
                    }
                }
            }
            is SeekBar -> {
                v.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                    override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
                        if (!rec.suppressEvents && fromUser) {
                            val span = (rec.sliderMax - rec.sliderMin).coerceAtLeast(0.0001f)
                            val raw = rec.sliderMin + (progress / 1000f) * span
                            val snapped = if (rec.sliderStep > 0f) {
                                rec.sliderMin + ((raw - rec.sliderMin) / rec.sliderStep).roundToInt() * rec.sliderStep
                            } else {
                                raw
                            }.coerceIn(rec.sliderMin, rec.sliderMax)
                            rec.sliderValue = snapped
                            host.emitNodeValueEvent(rec.nodeId, "valueChange", snapped.toString())
                        }
                    }
                    override fun onStartTrackingTouch(seekBar: SeekBar?) {
                        seekBar?.parent?.requestDisallowInterceptTouchEvent(true)
                    }
                    override fun onStopTrackingTouch(seekBar: SeekBar?) {
                        seekBar?.parent?.requestDisallowInterceptTouchEvent(false)
                    }
                })
            }
        }
    }

    override fun destroyView(nodeId: Int) {
        val rec = nodes.remove(nodeId) ?: return
        if (rec.styleBatched) {
            rec.styleBatched = false
            elementStyle(rec)?.inBatch = false
        }
        rec.node.parent?.removeChild(rec.node)
        (rec.view.parent as? ViewGroup)?.removeView(rec.view)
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

    private fun syncHorizontalScrollChildren(parent: MasonNodeRecord) {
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
        val extId = if (childView.id in 1 until MasonBatchExecutor.MAX_NODE_ID && nodes[childView.id] == null) {
            childView.id
        } else {
            val allocated = nextExternalBatchId
            nextExternalBatchId = if (nextExternalBatchId >= MasonBatchExecutor.MAX_NODE_ID - 2) 60_000 else nextExternalBatchId + 1
            allocated
        }
        batchExecutor.registerForeignView(extId, childView)
        execCssDecls(extId, css.toString())
        val count = parent.node.getChildCount()
        if (index < 0 || index >= count) {
            parent.node.appendChild(childNode)
        } else {
            parent.node.addChildAt(childNode, index)
        }
        layoutDirty = true
    }

    override fun detachExternalChild(parentId: Int, childView: View) {
        val parent = nodes[parentId] ?: return
        val childNode = mason.nodeForView(childView)
        parent.node.removeChild(childNode)
        (parent.view as? ViewGroup)?.removeView(childView)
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
        val rec = nodes[nodeId] ?: return
        when (opcode and 0xFF) {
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
            NsAndroidRuntime.OP_HOST_ADOPT_VIEW -> {
                val adopted = if (arg0 != 0) host.takeHostedView(arg0) else null
                if (adopted != null) {
                    val oldParent = rec.node.parent
                    val oldIdx = oldParent?.getChildren()?.indexOf(rec.node) ?: -1
                    oldParent?.removeChild(rec.node)
                    val newNode = mason.nodeForView(adopted)
                    adopted.id = nodeId
                    rec.adoptedView = adopted
                    rec.view = adopted
                    rec.node = newNode
                    batchExecutor.registerForeignView(nodeId, adopted)
                    if (oldParent != null) {
                        val count = oldParent.getChildCount()
                        if (oldIdx >= 0 && oldIdx <= count) {
                            oldParent.addChildAt(newNode, oldIdx)
                        } else {
                            oldParent.appendChild(newNode)
                        }
                    }
                    host.onNodeViewReplaced(nodeId, adopted)
                    layoutDirty = true
                }
            }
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

    /* ============================================================================
     * Widget Numeric & String Props (0xA0..0xAC)
     * ============================================================================ */

    override fun dispatchWidgetProp(
        opcode: Int,
        nodeId: Int,
        propId: Int,
        arg0: Int,
        arg1: Int,
        inBatch: Boolean,
    ) {
        val rec = nodes[nodeId] ?: return
        val d = host.getDensity()
        when (opcode and 0xFF) {
            NsAndroidRuntime.OP_WIDGET_VIEW -> applyViewNumericProp(rec, propId, arg0, d, inBatch)
            NsAndroidRuntime.OP_WIDGET_SCROLL -> {
                if (propId == 1 && (arg0 == 0 || arg0 == 1 || arg0 == 2)) {
                    val horizontal = arg0 == 1 || arg0 == 2
                    rec.scrollHorizontal = horizontal
                    (rec.view as? TwoDScrollView)?.let { sv ->
                        sv.enableScrollX = horizontal
                        sv.enableScrollY = !horizontal
                        sv.isHorizontalScrollBarEnabled = horizontal
                        sv.isVerticalScrollBarEnabled = !horizontal
                    }
                    beginStyleEdit(rec, inBatch)?.let { s ->
                        s.flexDirection = if (horizontal) FlexDirection.Row else FlexDirection.Column
                        s.overflow = if (horizontal) {
                            Point(Overflow.Scroll, Overflow.Hidden)
                        } else {
                            Point(Overflow.Hidden, Overflow.Scroll)
                        }
                    }
                    if (horizontal) {
                        syncHorizontalScrollChildren(rec)
                    }
                    layoutDirty = true
                } else {
                    applyViewNumericProp(rec, propId, arg0, d, inBatch)
                }
            }
            NsAndroidRuntime.OP_WIDGET_TEXT, NsAndroidRuntime.OP_WIDGET_BUTTON -> {
                val style = beginStyleEdit(rec, inBatch) ?: return
                when (propId) {
                    2 -> { // FONT_SIZE (f32 dip)
                        val dip = Float.fromBits(arg0).coerceAtLeast(1f)
                        style.fontSize = dip
                        layoutDirty = true
                    }
                    3 -> { // COLOR (0xRRGGBBAA)
                        style.color = NsAndroidRuntime.rgbaToAndroidColor(arg0)
                        if (rec.lastText != null && !rec.isFormattedText && rec.view is TextContainer) {
                            if (rec.styleBatched || inBatch) {
                                rec.textColorDirty = true
                            } else {
                                refreshTextContainerVisuals(rec)
                            }
                        }
                        rec.view.invalidate()
                    }
                    4 -> { // TEXT_ALIGN (0=left, 1=center, 2=right)
                        style.textAlign = when (arg0) {
                            1 -> TextAlign.Center
                            2 -> TextAlign.Right
                            else -> TextAlign.Left
                        }
                    }
                    5 -> { // MAX_LINES
                        val lines = arg0.coerceAtLeast(0)
                        style.lineClamp = lines
                        style.textOverflow = if (lines > 0) Styles.TextOverflow.Ellipse else Styles.TextOverflow.Clip
                        layoutDirty = true
                    }
                    6 -> { // BOLD / font-weight
                        val w = when {
                            arg0 == 1 -> 700
                            arg0 >= 100 -> arg0.coerceIn(100, 900)
                            else -> 400
                        }
                        style.fontWeight = FontWeight.from(w)
                        if (rec.lastText != null && !rec.isFormattedText && rec.view is TextContainer) {
                            if (rec.styleBatched || inBatch) {
                                rec.textColorDirty = true
                            } else {
                                refreshTextContainerVisuals(rec)
                            }
                        }
                        layoutDirty = true
                    }
                    7 -> { // LINE_HEIGHT (f32 dip)
                        val lh = Float.fromBits(arg0)
                        if (lh.isFinite() && lh > 0f) {
                            style.setLineHeight(lh, false)
                        }
                        layoutDirty = true
                    }
                }
            }
            NsAndroidRuntime.OP_WIDGET_IMAGE -> {
                val img = rec.view as? Img ?: return
                when (propId) {
                    2 -> { // OBJECT_FIT / STRETCH
                        img.objectFit = when (arg0) {
                            0 -> ObjectFit.None
                            2 -> ObjectFit.Cover
                            3 -> ObjectFit.Fill
                            4 -> ObjectFit.ScaleDown
                            else -> ObjectFit.Contain
                        }
                    }
                    3 -> { // TINT_COLOR (0xRRGGBBAA)
                        if (arg0 == 0) {
                            rec.imageTintArgb = 0
                            img.clearColorFilter()
                            img.drawable?.mutate()?.clearColorFilter()
                        } else {
                            val argb = NsAndroidRuntime.rgbaToAndroidColor(arg0)
                            rec.imageTintArgb = argb
                            img.setColorFilter(argb, PorterDuff.Mode.SRC_IN)
                            img.drawable?.mutate()?.setColorFilter(argb, PorterDuff.Mode.SRC_IN)
                        }
                        img.invalidate()
                    }
                }
            }
            NsAndroidRuntime.OP_WIDGET_INPUT -> applyInputNumericProp(rec, propId, arg0)
            NsAndroidRuntime.OP_WIDGET_SWITCH -> applySwitchNumericProp(rec, propId, arg0)
            NsAndroidRuntime.OP_WIDGET_SLIDER -> applySliderNumericProp(rec, propId, arg0)
        }
    }

    private fun applyViewNumericProp(
        rec: MasonNodeRecord,
        propId: Int,
        arg0: Int,
        d: Float,
        inBatch: Boolean,
    ) {
        when (propId) {
            1 -> { // CORNER_RADIUS (f32 dp)
                val dp = Float.fromBits(arg0)
                val v = if (dp.isFinite() && dp > 0f) dp else 0f
                execCssDecls(rec.nodeId, "border-radius: ${v}px;")
            }
            2 -> { // BORDER_WIDTH (f32 dp)
                val dp = Float.fromBits(arg0)
                val px = if (dp.isFinite() && dp > 0f) dp * d else 0f
                val style = beginStyleEdit(rec, inBatch)
                if (style != null) {
                    style.borderWidth = Rect(
                        LengthPercentage.Points(px),
                        LengthPercentage.Points(px),
                        LengthPercentage.Points(px),
                        LengthPercentage.Points(px),
                    )
                    if (px > 0f) {
                        style.setBorderStyle(BorderStyle.Solid)
                        if (!rec.borderColorApplied) {
                            style.setBorderColor(0xFF000000.toInt())
                        }
                    }
                } else {
                    val v = if (dp.isFinite() && dp > 0f) dp else 0f
                    execCssDecls(rec.nodeId, "border-width: ${v}px; border-style: solid;")
                }
                layoutDirty = true
            }
            3 -> { // BORDER_COLOR (0xRRGGBBAA)
                rec.borderColorApplied = true
                val argb = NsAndroidRuntime.rgbaToAndroidColor(arg0)
                val style = beginStyleEdit(rec, inBatch)
                if (style != null) {
                    style.setBorderColor(argb)
                } else {
                    val hex = String.format(Locale.US, "#%08X", arg0)
                    execCssDecls(rec.nodeId, "border-color: $hex;")
                }
            }
        }
    }

    private fun applyInputNumericProp(rec: MasonNodeRecord, propId: Int, arg0: Int) {
        val et = rec.view as? EditText ?: return
        when (propId) {
            3 -> {
                rec.inputKeyboardType = arg0
                updateEditTextInputType(et, rec)
            }
            4 -> {
                rec.inputSecure = arg0 != 0
                updateEditTextInputType(et, rec)
            }
            5 -> {
                val editable = arg0 != 0
                et.isEnabled = editable
                et.isFocusable = editable
                et.isFocusableInTouchMode = editable
            }
            6 -> {
                et.filters = if (arg0 > 0) arrayOf(InputFilter.LengthFilter(arg0)) else emptyArray()
            }
            7 -> {
                if (arg0 != 0) {
                    et.requestFocus()
                    val imm = et.context.getSystemService(InputMethodManager::class.java)
                    imm?.showSoftInput(et, InputMethodManager.SHOW_IMPLICIT)
                } else {
                    et.clearFocus()
                }
            }
            8 -> {
                val dip = Float.fromBits(arg0).coerceAtLeast(1f)
                et.setTextSize(TypedValue.COMPLEX_UNIT_DIP, dip)
            }
            9 -> et.setTextColor(NsAndroidRuntime.rgbaToAndroidColor(arg0))
            10 -> et.setHintTextColor(NsAndroidRuntime.rgbaToAndroidColor(arg0))
        }
    }

    private fun updateEditTextInputType(et: EditText, rec: MasonNodeRecord) {
        val base = when (rec.inputKeyboardType) {
            1 -> InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
            2 -> InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS
            3 -> InputType.TYPE_CLASS_PHONE
            4 -> InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            else -> InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
        }
        val prevSuppress = rec.suppressEvents
        rec.suppressEvents = true
        try {
            et.inputType = if (rec.inputSecure) {
                InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            } else {
                base
            }
            et.transformationMethod = if (rec.inputSecure) PasswordTransformationMethod.getInstance() else null
        } finally {
            rec.suppressEvents = prevSuppress
        }
    }

    private fun applySwitchNumericProp(rec: MasonNodeRecord, propId: Int, arg0: Int) {
        val sw = rec.view as? SwitchCompat ?: return
        when (propId) {
            1 -> {
                val checked = arg0 != 0
                if (sw.isChecked != checked) {
                    val prevSuppress = rec.suppressEvents
                    rec.suppressEvents = true
                    try {
                        sw.isChecked = checked
                    } finally {
                        rec.suppressEvents = prevSuppress
                    }
                }
            }
            2 -> sw.isEnabled = arg0 != 0
            3 -> {
                rec.switchOnColor = NsAndroidRuntime.rgbaToAndroidColor(arg0)
                applySwitchColors(sw, rec)
            }
            4 -> {
                rec.switchOffColor = NsAndroidRuntime.rgbaToAndroidColor(arg0)
                applySwitchColors(sw, rec)
            }
        }
    }

    private fun applySwitchColors(sw: SwitchCompat, rec: MasonNodeRecord) {
        val states = arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf())
        sw.trackTintList = ColorStateList(states, intArrayOf(rec.switchOnColor, rec.switchOffColor))
    }

    private fun applySliderNumericProp(rec: MasonNodeRecord, propId: Int, arg0: Int) {
        val sb = rec.view as? SeekBar ?: return
        when (propId) {
            1 -> {
                rec.sliderValue = Float.fromBits(arg0)
                syncSeekBarProgress(sb, rec)
            }
            2 -> {
                rec.sliderMin = Float.fromBits(arg0)
                syncSeekBarProgress(sb, rec)
            }
            3 -> {
                rec.sliderMax = Float.fromBits(arg0)
                syncSeekBarProgress(sb, rec)
            }
            4 -> rec.sliderStep = Float.fromBits(arg0).coerceAtLeast(0f)
            5 -> sb.isEnabled = arg0 != 0
            6 -> {
                val tint = ColorStateList.valueOf(NsAndroidRuntime.rgbaToAndroidColor(arg0))
                sb.progressTintList = tint
                sb.thumbTintList = tint
            }
            7 -> sb.progressBackgroundTintList = ColorStateList.valueOf(NsAndroidRuntime.rgbaToAndroidColor(arg0))
        }
    }

    private fun syncSeekBarProgress(sb: SeekBar, rec: MasonNodeRecord) {
        val span = (rec.sliderMax - rec.sliderMin).coerceAtLeast(0.0001f)
        val frac = ((rec.sliderValue - rec.sliderMin) / span).coerceIn(0f, 1f)
        val targetProgress = (frac * 1000f).roundToInt()
        val prevSuppress = rec.suppressEvents
        rec.suppressEvents = true
        try {
            if (sb.max != 1000) sb.max = 1000
            if (sb.progress != targetProgress) sb.progress = targetProgress
        } finally {
            rec.suppressEvents = prevSuppress
        }
    }

    override fun dispatchWidgetStr(
        opcode: Int,
        nodeId: Int,
        propId: Int,
        value: String,
        inBatch: Boolean,
    ) {
        val rec = nodes[nodeId] ?: return
        val op = opcode and 0xFF

        if ((op == NsAndroidRuntime.OP_WIDGET_TEXT || op == NsAndroidRuntime.OP_WIDGET_BUTTON) &&
            propId == NsAndroidRuntime.TEXT_PROP_FORMATTED_SPANS
        ) {
            val result = NsFormattedTextHelper.buildSpannable(value, host.getDensity()) { link ->
                host.emitNodeValueEvent(nodeId, "spanTap", link)
            } ?: return
            rec.isFormattedText = true
            rec.lastText = result.plainText
            when (val v = rec.view) {
                is MasonTextView -> v.text = result.spannable
                is TextContainer -> v.engine.textContent = result.plainText
            }
            layoutDirty = true
            return
        }

        if (propId >= NsAndroidRuntime.STR_PROP_GRID_TEMPLATE_COLUMNS &&
            propId <= NsAndroidRuntime.STR_PROP_GRID_AUTO_COLUMNS
        ) {
            applyStringCssProp(rec, propId, value)
            return
        }

        when (op) {
            NsAndroidRuntime.OP_WIDGET_TEXT, NsAndroidRuntime.OP_WIDGET_BUTTON -> {
                if (propId == 1) {
                    rec.isFormattedText = false
                    if (rec.lastText != value) {
                        rec.lastText = value
                        when (val v = rec.view) {
                            is TextContainer -> v.engine.textContent = value
                            is android.widget.TextView -> v.text = value
                        }
                        layoutDirty = true
                    }
                }
            }
            NsAndroidRuntime.OP_WIDGET_IMAGE -> {
                if (propId == 1) {
                    rec.lastImageSrc = value
                    val img = rec.view as? Img
                    if (img != null) {
                        applyImageSrc(rec, img, value)
                    }
                    layoutDirty = true
                }
            }
            NsAndroidRuntime.OP_WIDGET_INPUT -> {
                val et = rec.view as? EditText ?: return
                when (propId) {
                    1 -> {
                        if (et.text?.toString() != value) {
                            rec.suppressEvents = true
                            rec.lastText = value
                            et.setText(value)
                            et.setSelection(value.length)
                            rec.suppressEvents = false
                        }
                    }
                    2 -> et.hint = value
                }
            }
        }
    }

    private fun applyImageSrc(rec: MasonNodeRecord, img: Img, raw: String) {
        if (raw.startsWith("res://")) {
            val name = raw.removePrefix("res://").substringBeforeLast('.')
            val ctx = host.getContext()
            val res = ctx.resources
            val pkg = ctx.packageName
            var resId = res.getIdentifier(name, "drawable", pkg)
            if (resId == 0) {
                resId = res.getIdentifier(name, "mipmap", pkg)
            }
            if (resId != 0) {
                val drawable = AppCompatResources.getDrawable(ctx, resId)?.mutate()
                if (drawable != null) {
                    if (rec.imageTintArgb != 0) {
                        drawable.setColorFilter(rec.imageTintArgb, PorterDuff.Mode.SRC_IN)
                    }
                    img.setImageDrawable(drawable)
                    img.invalidate()
                    return
                }
            }
        }
        img.src = raw
    }

    private fun applyStringCssProp(rec: MasonNodeRecord, propId: Int, value: String) {
        val cssProp = when (propId) {
            NsAndroidRuntime.STR_PROP_GRID_TEMPLATE_COLUMNS -> "grid-template-columns"
            NsAndroidRuntime.STR_PROP_GRID_TEMPLATE_ROWS -> "grid-template-rows"
            NsAndroidRuntime.STR_PROP_GRID_COLUMN -> "grid-column"
            NsAndroidRuntime.STR_PROP_GRID_ROW -> "grid-row"
            NsAndroidRuntime.STR_PROP_BOX_SHADOW -> "box-shadow"
            NsAndroidRuntime.STR_PROP_BACKGROUND -> "background"
            NsAndroidRuntime.STR_PROP_BORDER_RADIUS -> "border-radius"
            NsAndroidRuntime.STR_PROP_BORDER -> "border"
            NsAndroidRuntime.STR_PROP_OVERFLOW_X -> "overflow-x"
            NsAndroidRuntime.STR_PROP_OVERFLOW_Y -> "overflow-y"
            NsAndroidRuntime.STR_PROP_GRID_AUTO_FLOW -> "grid-auto-flow"
            NsAndroidRuntime.STR_PROP_GRID_AUTO_ROWS -> "grid-auto-rows"
            NsAndroidRuntime.STR_PROP_GRID_AUTO_COLUMNS -> "grid-auto-columns"
            else -> return
        }
        execCssDecls(rec.nodeId, "$cssProp: $value;")
        if (rec.widgetOpcode == NsAndroidRuntime.OP_WIDGET_SCROLL &&
            (propId == NsAndroidRuntime.STR_PROP_OVERFLOW_X || propId == NsAndroidRuntime.STR_PROP_OVERFLOW_Y)
        ) {
            (rec.view as? TwoDScrollView)?.let { sv ->
                val norm = value.trim().lowercase(Locale.US)
                val scrollable = norm == "scroll" || norm == "auto"
                if (propId == NsAndroidRuntime.STR_PROP_OVERFLOW_X) {
                    sv.enableScrollX = scrollable
                    sv.isHorizontalScrollBarEnabled = scrollable
                    rec.scrollHorizontal = scrollable && !sv.enableScrollY
                    if (rec.scrollHorizontal) {
                        beginStyleEdit(rec, false)?.flexDirection = FlexDirection.Row
                        syncHorizontalScrollChildren(rec)
                    }
                } else {
                    sv.enableScrollY = scrollable
                    sv.isVerticalScrollBarEnabled = scrollable
                    rec.scrollHorizontal = sv.enableScrollX && !scrollable
                    if (scrollable && !sv.enableScrollX) {
                        beginStyleEdit(rec, false)?.flexDirection = FlexDirection.Column
                    }
                }
            }
        }
        layoutDirty = true
    }

    /* ============================================================================
     * Layout Style Props (Canonical @ns-experiment/kernel StyleProp 1..88)
     * ============================================================================ */

    private fun toDimension(value: Float, unit: Int, d: Float): Dimension = when {
        unit == 0 || !value.isFinite() -> Dimension.Auto
        unit == 2 -> Dimension.Percent(value / 100f)
        else -> Dimension.Points(value * d)
    }

    private fun toLengthPercentage(value: Float, unit: Int, d: Float): LengthPercentage = when {
        unit == 2 -> LengthPercentage.Percent(value / 100f)
        !value.isFinite() || value == 0f -> LengthPercentage.Zero
        else -> LengthPercentage.Points(value * d)
    }

    private fun toLengthPercentageAuto(value: Float, unit: Int, d: Float): LengthPercentageAuto = when {
        unit == 0 || !value.isFinite() -> LengthPercentageAuto.Auto
        unit == 2 -> LengthPercentageAuto.Percent(value / 100f)
        value == 0f -> LengthPercentageAuto.Zero
        else -> LengthPercentageAuto.Points(value * d)
    }

    private fun formatCssDim(value: Float, unit: Int): String = when {
        unit == 0 || !value.isFinite() -> "auto"
        unit == 2 -> "${value}%"
        else -> "${value}px"
    }

    override fun setStyleF32(nodeId: Int, propId: Int, value: Float, unit: Int, inBatch: Boolean) {
        val rec = nodes[nodeId] ?: return
        val d = host.getDensity()
        layoutDirty = true
        val style = beginStyleEdit(rec, inBatch)
        if (style == null) {
            val css = when (propId) {
                10 -> "width: ${formatCssDim(value, unit)};"
                11 -> "height: ${formatCssDim(value, unit)};"
                12 -> "min-width: ${formatCssDim(value, unit)};"
                13 -> "min-height: ${formatCssDim(value, unit)};"
                14 -> "max-width: ${formatCssDim(value, unit)};"
                15 -> "max-height: ${formatCssDim(value, unit)};"
                16 -> "flex-grow: ${if (value.isFinite() && value >= 0f) value else 0f};"
                17 -> "flex-shrink: ${if (value.isFinite() && value >= 0f) value else 1f};"
                18 -> "flex-basis: ${formatCssDim(value, unit)};"
                22 -> if (value.isFinite() && value > 0f) "aspect-ratio: $value;" else ""
                else -> ""
            }
            if (css.isNotEmpty()) execCssDecls(nodeId, css)
            return
        }
        when (propId) {
            10 -> {
                rec.explicitWidth = unit != 0 && value.isFinite()
                style.size = Size(toDimension(value, unit, d), style.size.height)
            }
            11 -> style.size = Size(style.size.width, toDimension(value, unit, d))
            12 -> style.minSize = Size(toDimension(value, unit, d), style.minSize.height)
            13 -> style.minSize = Size(style.minSize.width, toDimension(value, unit, d))
            14 -> style.maxSize = Size(toDimension(value, unit, d), style.maxSize.height)
            15 -> style.maxSize = Size(style.maxSize.width, toDimension(value, unit, d))
            16 -> style.flexGrow = if (value.isFinite() && value >= 0f) value else 0f
            17 -> {
                rec.explicitFlexShrink = true
                style.flexShrink = if (value.isFinite() && value >= 0f) value else 1f
            }
            18 -> style.flexBasis = toDimension(value, unit, d)
            19 -> {
                val g = toLengthPercentage(value, unit, d)
                style.gap = Size(g, g)
            }
            // Note: MasonKit Style.gap stores `width = row-gap`, `height = column-gap`.
            20 -> style.gap = Size(toLengthPercentage(value, unit, d), style.gap.height)
            21 -> style.gap = Size(style.gap.width, toLengthPercentage(value, unit, d))
            22 -> style.aspectRatio = if (value.isFinite() && value > 0f) value else null
        }
    }

    override fun setStyleI32(nodeId: Int, propId: Int, value: Int, inBatch: Boolean) {
        val rec = nodes[nodeId] ?: return
        layoutDirty = true
        val style = beginStyleEdit(rec, inBatch)
        if (propId == 1) {
            rec.displayNone = value == 2
            rec.view.visibility = if (rec.displayNone) View.GONE else rec.hostVisibility
        }
        if (style == null) {
            val css = when (propId) {
                1 -> "display: ${when (value) { 1 -> "block"; 2 -> "none"; 3 -> "grid"; else -> "flex" }};"
                6 -> "align-self: ${when (value) { 1 -> "stretch"; 2 -> "flex-start"; 3 -> "flex-end"; 4 -> "center"; 5 -> "baseline"; else -> "auto" }};"
                7 -> "position: ${if (value == 1) "absolute" else "relative"};"
                59 -> "order: $value;"
                86 -> "z-index: $value;"
                else -> ""
            }
            if (css.isNotEmpty()) execCssDecls(nodeId, css)
            return
        }
        when (propId) {
            1 -> style.display = when (value) {
                1 -> Display.Block
                2 -> Display.None
                3 -> Display.Grid
                4 -> Display.Inline
                5 -> Display.InlineBlock
                6 -> Display.InlineFlex
                7 -> Display.InlineGrid
                else -> Display.Flex
            }
            2 -> style.flexDirection = when (value) {
                1 -> FlexDirection.Column
                2 -> FlexDirection.RowReverse
                3 -> FlexDirection.ColumnReverse
                else -> FlexDirection.Row
            }
            3 -> style.flexWrap = when (value) {
                1 -> FlexWrap.Wrap
                2 -> FlexWrap.WrapReverse
                else -> FlexWrap.NoWrap
            }
            4 -> style.justifyContent = when (value) {
                1 -> JustifyContent.FlexEnd
                2 -> JustifyContent.Center
                3 -> JustifyContent.SpaceBetween
                4 -> JustifyContent.SpaceAround
                5 -> JustifyContent.SpaceEvenly
                else -> JustifyContent.FlexStart
            }
            5 -> style.alignItems = when (value) {
                1 -> AlignItems.FlexStart
                2 -> AlignItems.FlexEnd
                3 -> AlignItems.Center
                4 -> AlignItems.Baseline
                else -> AlignItems.Stretch
            }
            6 -> style.alignSelf = when (value) {
                1 -> AlignSelf.Stretch
                2 -> AlignSelf.FlexStart
                3 -> AlignSelf.FlexEnd
                4 -> AlignSelf.Center
                5 -> AlignSelf.Baseline
                else -> AlignSelf.Normal
            }
            7 -> style.position = when (value) {
                1 -> Position.Absolute
                else -> Position.Relative
            }
            59 -> style.order = value
            71 -> style.alignContent = when (value) {
                1 -> AlignContent.FlexEnd
                2 -> AlignContent.Center
                3 -> AlignContent.SpaceBetween
                4 -> AlignContent.SpaceAround
                5 -> AlignContent.SpaceEvenly
                6 -> AlignContent.Stretch
                else -> AlignContent.FlexStart
            }
            74 -> {
                val ox = mapOverflow(value)
                val oy = style.overflow.y
                style.overflow = Point(ox, oy)
                syncScrollAxesFromOverflow(rec, ox, oy)
            }
            75 -> {
                val ox = style.overflow.x
                val oy = mapOverflow(value)
                style.overflow = Point(ox, oy)
                syncScrollAxesFromOverflow(rec, ox, oy)
            }
            86 -> style.zIndex = value
        }
    }

    private fun syncScrollAxesFromOverflow(rec: MasonNodeRecord, ox: Overflow, oy: Overflow) {
        if (rec.widgetOpcode != NsAndroidRuntime.OP_WIDGET_SCROLL) return
        val scrollX = ox == Overflow.Scroll || ox == Overflow.Auto
        val scrollY = oy == Overflow.Scroll || oy == Overflow.Auto
        rec.scrollHorizontal = scrollX && !scrollY
        (rec.view as? TwoDScrollView)?.let { sv ->
            sv.enableScrollX = scrollX
            sv.enableScrollY = scrollY
            sv.isHorizontalScrollBarEnabled = scrollX
            sv.isVerticalScrollBarEnabled = scrollY
        }
        if (rec.scrollHorizontal) {
            syncHorizontalScrollChildren(rec)
        }
    }

    // Canonical MasonV2Overflow / OVERFLOW_MAP wire enum: 0=visible, 1=clip, 2=hidden, 3=scroll, 4=auto.
    private fun mapOverflow(value: Int): Overflow = when (value) {
        1 -> Overflow.Clip
        2 -> Overflow.Hidden
        3 -> Overflow.Scroll
        4 -> Overflow.Auto
        else -> Overflow.Visible
    }

    override fun setStyleEdgesF32(
        nodeId: Int,
        propId: Int,
        value: Float,
        edgeMask: Int,
        inBatch: Boolean,
    ) {
        val rec = nodes[nodeId] ?: return
        val d = host.getDensity()
        layoutDirty = true
        val mask = if (edgeMask == 0) 0x0F else edgeMask
        val top = (mask and 1) != 0
        val right = (mask and 2) != 0
        val bottom = (mask and 4) != 0
        val left = (mask and 8) != 0

        val style = beginStyleEdit(rec, inBatch)
        if (style == null) {
            val prefix = when (propId) {
                30 -> "margin"
                31 -> "padding"
                32 -> "border"
                33 -> ""
                else -> return
            }
            val sb = StringBuilder()
            val v = if (value.isNaN()) "auto" else "${value}px"
            fun addSide(side: String) {
                if (propId == 33) sb.append("$side: $v;")
                else if (propId == 32) sb.append("border-$side-width: $v;")
                else sb.append("$prefix-$side: $v;")
            }
            if (top) addSide("top")
            if (right) addSide("right")
            if (bottom) addSide("bottom")
            if (left) addSide("left")
            if (sb.isNotEmpty()) execCssDecls(nodeId, sb.toString())
            return
        }

        when (propId) {
            30 -> { // MARGIN (MasonKit Rect constructor is CSS TRBL: top, right, bottom, left)
                val cur = style.margin
                val v = toLengthPercentageAuto(value, 1, d)
                style.margin = Rect(
                    top = if (top) v else cur.top,
                    right = if (right) v else cur.right,
                    bottom = if (bottom) v else cur.bottom,
                    left = if (left) v else cur.left,
                )
            }
            31 -> { // PADDING
                val cur = style.padding
                val v = toLengthPercentage(value, 1, d)
                style.padding = Rect(
                    top = if (top) v else cur.top,
                    right = if (right) v else cur.right,
                    bottom = if (bottom) v else cur.bottom,
                    left = if (left) v else cur.left,
                )
            }
            32 -> { // BORDER
                val cur = style.borderWidth
                val v = toLengthPercentage(value, 1, d)
                style.borderWidth = Rect(
                    top = if (top) v else cur.top,
                    right = if (right) v else cur.right,
                    bottom = if (bottom) v else cur.bottom,
                    left = if (left) v else cur.left,
                )
                if (value > 0f) {
                    style.setBorderStyle(BorderStyle.Solid)
                    if (!rec.borderColorApplied) {
                        style.setBorderColor(0xFF000000.toInt())
                    }
                }
            }
            33 -> { // INSET
                val cur = style.inset
                val v = if (value.isNaN()) LengthPercentageAuto.Auto else toLengthPercentageAuto(value, 1, d)
                style.inset = Rect(
                    top = if (top) v else cur.top,
                    right = if (right) v else cur.right,
                    bottom = if (bottom) v else cur.bottom,
                    left = if (left) v else cur.left,
                )
            }
        }
    }

    override fun resetStyle(nodeId: Int, inBatch: Boolean) {
        val rec = nodes[nodeId] ?: return
        rec.displayNone = false
        rec.view.visibility = rec.hostVisibility
        layoutDirty = true
        val style = beginStyleEdit(rec, inBatch) ?: return
        style.display = Display.Flex
        style.flexDirection = FlexDirection.Column
        style.flexWrap = FlexWrap.NoWrap
        style.justifyContent = JustifyContent.FlexStart
        style.alignItems = AlignItems.Stretch
        style.alignSelf = AlignSelf.Normal
        style.position = Position.Relative
        style.size = Size(Dimension.Auto, Dimension.Auto)
        style.minSize = Size(Dimension.Points(0f), Dimension.Auto)
        style.maxSize = Size(Dimension.Auto, Dimension.Auto)
        style.flexGrow = 0f
        style.flexShrink = 1f
        style.flexBasis = Dimension.Auto
        style.gap = Size(LengthPercentage.Zero, LengthPercentage.Zero)
        style.margin = Rect(
            LengthPercentageAuto.Zero,
            LengthPercentageAuto.Zero,
            LengthPercentageAuto.Zero,
            LengthPercentageAuto.Zero,
        )
        style.padding = Rect(
            LengthPercentage.Zero,
            LengthPercentage.Zero,
            LengthPercentage.Zero,
            LengthPercentage.Zero,
        )
        style.borderWidth = Rect(
            LengthPercentage.Zero,
            LengthPercentage.Zero,
            LengthPercentage.Zero,
            LengthPercentage.Zero,
        )
        style.inset = Rect(
            LengthPercentageAuto.Auto,
            LengthPercentageAuto.Auto,
            LengthPercentageAuto.Auto,
            LengthPercentageAuto.Auto,
        )
        style.aspectRatio = null
    }

    override fun setStyleStr(nodeId: Int, propId: Int, value: String, inBatch: Boolean) {
        if (nodes[nodeId] == null) return
        val cssProp = when (propId) {
            60 -> "grid-template-columns"
            61 -> "grid-template-rows"
            62 -> "grid-auto-flow"
            63 -> "grid-auto-columns"
            64 -> "grid-auto-rows"
            65 -> "grid-column-start"
            66 -> "grid-column-end"
            67 -> "grid-row-start"
            68 -> "grid-row-end"
            69 -> "grid-column"
            70 -> "grid-row"
            82 -> "grid-template-areas"
            83 -> "grid-area"
            84 -> "direction"
            85 -> "writing-mode"
            87 -> "float"
            88 -> "clear"
            else -> return
        }
        execCssDecls(nodeId, "$cssProp: $value;")
        layoutDirty = true
    }

    override fun applyCssBlockOp(nodeId: Int, cssBlock: String, inBatch: Boolean) {
        if (cssBlock.isBlank() || nodes[nodeId] == null) return
        execCssDecls(nodeId, cssBlock)
        layoutDirty = true
    }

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
            execLayoutRoot(rootId, wPx, hPx, d)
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

    override fun applyFrame(
        nodeId: Int,
        x: Float,
        y: Float,
        width: Float,
        height: Float,
        inBatch: Boolean,
    ) {
        val rec = nodes[nodeId] ?: return
        val d = host.getDensity()
        val style = beginStyleEdit(rec, inBatch)
        if (style != null) {
            val isRoot = nodeId == rootNodeId || rec.node.parent == null
            if (!isRoot) {
                style.position = Position.Absolute
                style.inset = Rect(
                    top = LengthPercentageAuto.Points(y * d),
                    right = LengthPercentageAuto.Auto,
                    bottom = LengthPercentageAuto.Auto,
                    left = LengthPercentageAuto.Points(x * d),
                )
            }
            style.size = Size(
                Dimension.Points((width * d).coerceAtLeast(0f)),
                Dimension.Points((height * d).coerceAtLeast(0f)),
            )
        } else {
            val leftPx = (x * d).roundToInt()
            val topPx = (y * d).roundToInt()
            val wPx = (width * d).roundToInt().coerceAtLeast(0)
            val hPx = (height * d).roundToInt().coerceAtLeast(0)
            rec.view.measure(
                View.MeasureSpec.makeMeasureSpec(wPx, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(hPx, View.MeasureSpec.EXACTLY),
            )
            rec.view.layout(leftPx, topPx, leftPx + wPx, topPx + hPx)
        }
        layoutDirty = true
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
