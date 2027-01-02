package org.nativescript.experiment.mason

import android.content.Context
import android.view.View
import org.nativescript.mason.masonkit.Mason
import org.nativescript.mason.masonkit.MasonBatchExecutor
import org.nativescript.mason.masonkit.Node
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.charset.StandardCharsets
import java.util.IdentityHashMap

/**
 * Per-node state tracked by [NsMasonKitBackend].
 */
internal class MasonNodeRecord(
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
    var inputMultiline: Boolean = false
    var inputRows: Int = 1
    var switchOnColor: Int = 0xFF00B894.toInt()
    var switchOffColor: Int = 0xFF475569.toInt()
    var sliderMin: Float = 0f
    var sliderMax: Float = 100f
    var sliderStep: Float = 1f
    var sliderValue: Float = 0f
    var adoptedView: View? = null
    var placeholderView: View? = null
    var placeholderNode: Node? = null
}

/**
 * Collision-checked free-list allocator for external foreign-view IDs registered with
 * [MasonBatchExecutor].
 *
 * Tracks each attached external [View] by object identity so detach can emit `OP_DESTROY_NODE`
 * for the exact ID and recycle pooled IDs without wrapping onto live nodes.
 */
internal class NsMasonExternalIdAllocator {
    private val viewToId = IdentityHashMap<View, Int>()
    private val activeIds = HashSet<Int>()
    private val pooledActiveIds = HashSet<Int>()
    private val freeList = ArrayDeque<Int>()
    private var nextPoolId: Int = POOL_START

    fun acquire(view: View, isNodeIdTaken: (Int) -> Boolean): Int {
        viewToId[view]?.let { return it }

        val preferred = view.id
        if (preferred in 1 until POOL_START &&
            !isNodeIdTaken(preferred) &&
            !activeIds.contains(preferred)
        ) {
            viewToId[view] = preferred
            activeIds.add(preferred)
            return preferred
        }

        while (freeList.isNotEmpty()) {
            val candidate = freeList.removeFirst()
            if (!isNodeIdTaken(candidate) && !activeIds.contains(candidate)) {
                viewToId[view] = candidate
                activeIds.add(candidate)
                pooledActiveIds.add(candidate)
                return candidate
            }
        }

        val poolSize = POOL_END_EXCLUSIVE - POOL_START
        for (attempt in 0 until poolSize) {
            val candidate = nextPoolId
            nextPoolId = if (nextPoolId + 1 >= POOL_END_EXCLUSIVE) POOL_START else nextPoolId + 1
            if (!isNodeIdTaken(candidate) && !activeIds.contains(candidate)) {
                viewToId[view] = candidate
                activeIds.add(candidate)
                pooledActiveIds.add(candidate)
                return candidate
            }
        }
        return 0
    }

    fun release(view: View): Int {
        val extId = viewToId.remove(view) ?: return 0
        activeIds.remove(extId)
        if (pooledActiveIds.remove(extId)) {
            freeList.addLast(extId)
        }
        return extId
    }

    companion object {
        const val POOL_START: Int = 60_000
        val POOL_END_EXCLUSIVE: Int = MasonBatchExecutor.MAX_NODE_ID - 1
    }
}

/**
 * Single-command binary batch bridge into [MasonBatchExecutor].
 */
internal class NsMasonBatchBridge(
    private val mason: Mason,
    val batchExecutor: MasonBatchExecutor,
) {
    private val singleCmdBuf: ByteBuffer = ByteBuffer.allocate(64).order(ByteOrder.LITTLE_ENDIAN)

    fun execCssDecls(context: Context, nodeId: Int, css: String) {
        if (css.isEmpty() || nodeId <= 0 || nodeId >= MasonBatchExecutor.MAX_NODE_ID) return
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
        batchExecutor.execute(context, mason, singleCmdBuf, cmdLen, strBuf, bytes.size)
    }

    fun execLayoutRoot(
        context: Context,
        nodeId: Int,
        availWidthPx: Float,
        availHeightPx: Float,
        density: Float,
    ) {
        if (nodeId <= 0 || nodeId >= MasonBatchExecutor.MAX_NODE_ID) return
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
        batchExecutor.execute(context, mason, singleCmdBuf, cmdLen, null, 0)
    }

    fun execDestroyNode(context: Context, nodeId: Int) {
        if (nodeId <= 0 || nodeId >= MasonBatchExecutor.MAX_NODE_ID) return
        singleCmdBuf.clear()
        // Batch header (8 bytes): magic (u32), version (u16), flags (u16)
        singleCmdBuf.putInt(MasonBatchExecutor.MAGIC)
        singleCmdBuf.putShort(MasonBatchExecutor.VERSION.toShort())
        singleCmdBuf.putShort(0.toShort())
        // Record header (8 bytes): opcode (u8), flags (u8), extra (u16), nodeId (u32)
        singleCmdBuf.put(MasonBatchExecutor.OP_DESTROY_NODE.toByte())
        singleCmdBuf.put(0.toByte())
        singleCmdBuf.putShort(0.toShort())
        singleCmdBuf.putInt(nodeId)
        val cmdLen = singleCmdBuf.position()
        singleCmdBuf.flip()
        batchExecutor.execute(context, mason, singleCmdBuf, cmdLen, null, 0)
    }
}

/**
 * Sanitizes a single CSS property value before interpolating into `"$prop: $safe;"`.
 *
 * Preserves legitimate `;`, `{`, and `}` characters inside balanced quoted strings (`'...'`,
 * `"..."`) and parentheses (e.g. `url(data:image/png;base64,...)`), strips NUL bytes and any
 * benign trailing `;`, and rejects injection attempts containing top-level `{`/`}`, multi-
 * declaration `;`, or unbalanced quotes/parentheses by returning `""`.
 */
internal fun sanitizeCssValue(raw: String): String {
    if (raw.isEmpty()) return ""
    val out = StringBuilder(raw.length)
    var quote = '\u0000'
    var parenDepth = 0
    var escaped = false
    val len = raw.length
    var i = 0
    while (i < len) {
        val c = raw[i]
        if (c == '\u0000') {
            i++
            continue
        }
        if (quote != '\u0000') {
            out.append(c)
            if (escaped) {
                escaped = false
            } else if (c == '\\') {
                escaped = true
            } else if (c == quote) {
                quote = '\u0000'
            }
            i++
            continue
        }
        if (escaped) {
            out.append(c)
            escaped = false
            i++
            continue
        }
        when (c) {
            '\\' -> {
                escaped = true
                out.append(c)
            }
            '\'', '"' -> {
                quote = c
                out.append(c)
            }
            '(' -> {
                parenDepth++
                out.append(c)
            }
            ')' -> {
                if (parenDepth == 0) return ""
                parenDepth--
                out.append(c)
            }
            '{', '}' -> {
                if (parenDepth == 0) return ""
                out.append(c)
            }
            ';' -> {
                if (parenDepth == 0) {
                    var rest = i + 1
                    while (rest < len) {
                        val rc = raw[rest]
                        if (!rc.isWhitespace() && rc != '\u0000') return ""
                        rest++
                    }
                    break
                }
                out.append(c)
            }
            else -> out.append(c)
        }
        i++
    }
    if (quote != '\u0000' || parenDepth != 0 || escaped) return ""
    val trimmed = out.toString().trim()
    var trailingBackslashes = 0
    var idx = trimmed.length - 1
    while (idx >= 0 && trimmed[idx] == '\\') {
        trailingBackslashes++
        idx--
    }
    if ((trailingBackslashes and 1) != 0) return ""
    return trimmed
}
