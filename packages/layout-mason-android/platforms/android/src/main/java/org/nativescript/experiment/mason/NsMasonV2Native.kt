package org.nativescript.experiment.mason

import java.nio.ByteBuffer

/**
 * Zero-allocation leaf measurement callback invoked by Rust `ns-mason-core` on measure cache misses.
 *
 * Returns two IEEE-754 floats packed into one `Long`:
 *   low 32 bits  = `widthDp.toRawBits()`
 *   high 32 bits = `heightDp.toRawBits()`
 */
interface NsMasonMeasureCallback {
    fun measureNode(
        nodeId: Int,
        knownWidth: Float,
        knownHeight: Float,
        availableWidth: Float,
        availableHeight: Float,
    ): Long
}

/**
 * Thin JNI facade over `libns_mason_v2.so` (`ns_mason_v2.h` + Rust Taffy `ns-mason-core`).
 */
object NsMasonV2Native {
    // Container layout modes matching ns_mason_layout_mode_t
    const val LAYOUT_CSS_FLEX = 0
    const val LAYOUT_CSS_GRID = 1
    const val LAYOUT_CSS_BLOCK = 2
    const val LAYOUT_NONE = 3
    const val LAYOUT_MOBILE_STACK = 4
    const val LAYOUT_MOBILE_DOCK = 5
    const val LAYOUT_MOBILE_WRAP = 6
    const val LAYOUT_MOBILE_ABSOLUTE = 7
    const val LAYOUT_MOBILE_GRID = 8

    // Per-node capability / flattening bitflags matching ns_mason_node_flags_t
    const val NODE_NONE = 0
    const val NODE_LAYOUT_ONLY = 1 shl 0
    const val NODE_HAS_PAINT = 1 shl 1
    const val NODE_CLIPS = 1 shl 2
    const val NODE_INTERACTIVE = 1 shl 3
    const val NODE_HAS_TRANSFORM = 1 shl 4
    const val NODE_HAS_OPACITY = 1 shl 5
    const val NODE_COLLAPSED = 1 shl 6
    const val NODE_IS_ROOT = 1 shl 7
    const val NODE_CUSTOM_MEASURE = 1 shl 8
    const val NODE_TEXT_MEASURE = 1 shl 9

    // Output rect flags packed in ns_layout_rect_t.flags
    const val RECT_FLATTENED = 1 shl 0
    const val RECT_COLLAPSED = 1 shl 1
    const val RECT_DIRTY = 1 shl 2

    // Units matching ns_mason_unit_t & @ns-experiment/kernel StyleUnit
    const val UNIT_AUTO = 0
    const val UNIT_POINTS = 1
    const val UNIT_PERCENT = 2

    // Edge bitmask matching ns_mason_edge_mask_t
    const val EDGE_TOP = 1 shl 0
    const val EDGE_RIGHT = 1 shl 1
    const val EDGE_BOTTOM = 1 shl 2
    const val EDGE_LEFT = 1 shl 3
    const val EDGE_ALL = EDGE_TOP or EDGE_RIGHT or EDGE_BOTTOM or EDGE_LEFT

    // Canonical kernel & extended CSS Grid / Web prop IDs matching ns_mason_prop_t
    const val PROP_DISPLAY = 1
    const val PROP_FLEX_DIRECTION = 2
    const val PROP_FLEX_WRAP = 3
    const val PROP_JUSTIFY_CONTENT = 4
    const val PROP_ALIGN_ITEMS = 5
    const val PROP_ALIGN_SELF = 6
    const val PROP_POSITION_TYPE = 7

    const val PROP_WIDTH = 10
    const val PROP_HEIGHT = 11
    const val PROP_MIN_WIDTH = 12
    const val PROP_MIN_HEIGHT = 13
    const val PROP_MAX_WIDTH = 14
    const val PROP_MAX_HEIGHT = 15
    const val PROP_FLEX_GROW = 16
    const val PROP_FLEX_SHRINK = 17
    const val PROP_FLEX_BASIS = 18
    const val PROP_GAP = 19
    const val PROP_ROW_GAP = 20
    const val PROP_COLUMN_GAP = 21
    const val PROP_ASPECT_RATIO = 22

    const val PROP_MARGIN = 30
    const val PROP_PADDING = 31
    const val PROP_BORDER = 32
    const val PROP_INSET = 33

    const val PROP_GRID_TEMPLATE_COLS = 60
    const val PROP_GRID_TEMPLATE_ROWS = 61
    const val PROP_GRID_AUTO_FLOW = 62
    const val PROP_GRID_AUTO_COLS = 63
    const val PROP_GRID_AUTO_ROWS = 64
    const val PROP_GRID_COLUMN = 69
    const val PROP_GRID_ROW_SHORTHAND = 70
    const val PROP_OVERFLOW_X = 74
    const val PROP_OVERFLOW_Y = 75
    const val PROP_LAYOUT_MODE = 76
    const val PROP_BOX_SIZING = 78

    // Extended CSS v2.1.0 layout prop IDs matching ns_mason_prop_t (82..88)
    const val PROP_GRID_TEMPLATE_AREAS = 82
    const val PROP_GRID_AREA = 83
    const val PROP_DIRECTION = 84
    const val PROP_WRITING_MODE = 85
    const val PROP_Z_INDEX = 86
    const val PROP_FLOAT = 87
    const val PROP_CLEAR = 88

    // Extended SAB ring opcodes
    const val RING_OP_LAYOUT_SET_STR = 0x24
    const val RING_OP_APPLY_CSS_BLOCK = 0x25

    // CSS Visual style constants & exact C struct byte offsets (ns_mason_v2.h v2.1.0)
    const val VISUAL_STYLE_BYTES = 952
    const val MAX_GRADIENT_LAYERS = 2
    const val MAX_GRADIENT_STOPS = 8
    const val MAX_BOX_SHADOWS = 4
    const val MAX_TEXT_SHADOWS = 2
    const val MAX_FILTERS = 6
    const val MAX_BACKDROP_FILTERS = 2
    const val MAX_CLIP_POINTS = 16

    const val OFF_VISUAL_BORDER = 44
    const val OFF_VISUAL_GRADIENTS = 116
    const val STRIDE_GRADIENT = 116
    const val STRIDE_GRADIENT_STOP = 12
    const val OFF_VISUAL_BOX_SHADOWS = 348
    const val STRIDE_SHADOW = 24
    const val OFF_VISUAL_FILTERS = 444
    const val STRIDE_FILTER = 24
    const val OFF_VISUAL_BACKDROP_FILTERS = 588
    const val OFF_VISUAL_CLIP_PATH = 636
    const val OFF_VISUAL_TRANSFORM = 804
    const val OFF_VISUAL_TEXT = 848

    // Visual presence bitflags matching ns_mason_visual_flags_t
    const val VISUAL_HAS_BG_COLOR = 1 shl 0
    const val VISUAL_HAS_GRADIENT = 1 shl 1
    const val VISUAL_HAS_BORDER = 1 shl 2
    const val VISUAL_HAS_RADIUS = 1 shl 3
    const val VISUAL_HAS_BOX_SHADOW = 1 shl 4
    const val VISUAL_HAS_FILTER = 1 shl 5
    const val VISUAL_HAS_BACKDROP = 1 shl 6
    const val VISUAL_HAS_CLIP_PATH = 1 shl 7
    const val VISUAL_HAS_TRANSFORM = 1 shl 8
    const val VISUAL_HAS_TEXT_STYLE = 1 shl 9
    const val VISUAL_HAS_OPACITY = 1 shl 10
    const val VISUAL_HAS_Z_INDEX = 1 shl 11
    const val VISUAL_IS_FIXED = 1 shl 12
    const val VISUAL_IS_STICKY = 1 shl 13
    const val VISUAL_HAS_BLEND_MODE = 1 shl 14

    // Border styles matching ns_mason_border_style_t
    const val BORDER_NONE = 0
    const val BORDER_SOLID = 1
    const val BORDER_DASHED = 2
    const val BORDER_DOTTED = 3
    const val BORDER_DOUBLE = 4
    const val BORDER_GROOVE = 5
    const val BORDER_RIDGE = 6
    const val BORDER_INSET = 7
    const val BORDER_OUTSET = 8

    // Gradient kinds matching ns_mason_gradient_kind_t
    const val GRADIENT_NONE = 0
    const val GRADIENT_LINEAR = 1
    const val GRADIENT_RADIAL = 2
    const val GRADIENT_CONIC = 3

    // Filter kinds matching ns_mason_filter_kind_t
    const val FILTER_NONE = 0
    const val FILTER_BLUR = 1
    const val FILTER_BRIGHTNESS = 2
    const val FILTER_CONTRAST = 3
    const val FILTER_GRAYSCALE = 4
    const val FILTER_HUE_ROTATE = 5
    const val FILTER_INVERT = 6
    const val FILTER_OPACITY = 7
    const val FILTER_SATURATE = 8
    const val FILTER_SEPIA = 9
    const val FILTER_DROP_SHADOW = 10

    // Clip-path kinds matching ns_mason_clip_path_kind_t
    const val CLIP_NONE = 0
    const val CLIP_INSET = 1
    const val CLIP_CIRCLE = 2
    const val CLIP_ELLIPSE = 3
    const val CLIP_POLYGON = 4

    // Text enums matching ns_mason_v2.h
    const val FONT_STYLE_NORMAL = 0
    const val FONT_STYLE_ITALIC = 1
    const val FONT_STYLE_OBLIQUE = 2

    const val TEXT_ALIGN_START = 0
    const val TEXT_ALIGN_LEFT = 1
    const val TEXT_ALIGN_CENTER = 2
    const val TEXT_ALIGN_RIGHT = 3
    const val TEXT_ALIGN_END = 4
    const val TEXT_ALIGN_JUSTIFY = 5

    const val TEXT_DECO_UNDERLINE = 1 shl 0
    const val TEXT_DECO_LINE_THROUGH = 1 shl 1
    const val TEXT_DECO_OVERLINE = 1 shl 2

    const val TEXT_TRANSFORM_NONE = 0
    const val TEXT_TRANSFORM_CAPITALIZE = 1
    const val TEXT_TRANSFORM_UPPERCASE = 2
    const val TEXT_TRANSFORM_LOWERCASE = 3

    const val TEXT_OVERFLOW_CLIP = 0
    const val TEXT_OVERFLOW_ELLIPSIS = 1

    const val WHITE_SPACE_NORMAL = 0
    const val WHITE_SPACE_NOWRAP = 1

    const val FVN_TABULAR_NUMS = 1 shl 0
    const val FVN_LINING_NUMS = 1 shl 1
    const val FVN_OLDSTYLE_NUMS = 1 shl 2
    const val FVN_SLASHED_ZERO = 1 shl 3
    const val FVN_ORDINAL = 1 shl 4

    // Object-fit & pointer-events & direction
    const val OBJECT_FIT_FILL = 0
    const val OBJECT_FIT_CONTAIN = 1
    const val OBJECT_FIT_COVER = 2
    const val OBJECT_FIT_NONE = 3
    const val OBJECT_FIT_SCALE_DOWN = 4

    const val POINTER_EVENTS_AUTO = 0
    const val POINTER_EVENTS_NONE = 1

    const val DIR_LTR = 0
    const val DIR_RTL = 1

    // Sentinel values matching ns_mason_v2.h
    const val DIM_INDEFINITE = -1.0f
    const val AVAIL_MAX_CONTENT = -1.0f
    const val AVAIL_MIN_CONTENT = -2.0f

    // sizeof(ns_layout_rect_t) == 36 bytes (9 x 4-byte fields)
    const val RECT_STRIDE_BYTES = 36

    @Volatile
    private var loaded: Boolean = false

    fun ensureLoaded() {
        if (loaded) return
        synchronized(this) {
            if (!loaded) {
                System.loadLibrary("ns_mason_v2")
                loaded = true
            }
        }
    }

    fun packMeasureSize(width: Float, height: Float): Long {
        val wBits = width.toRawBits().toLong() and 0xFFFFFFFFL
        val hBits = height.toRawBits().toLong() and 0xFFFFFFFFL
        return wBits or (hBits shl 32)
    }

    external fun nativeVersion(): Int
    external fun nativeCreate(initialCap: Int): Long
    external fun nativeDestroy(ptr: Long)
    external fun nativeCreateNode(ptr: Long, nodeId: Int, layoutMode: Int, flags: Int): Int
    external fun nativeDestroyNode(ptr: Long, nodeId: Int): Int
    external fun nativeAppendChild(ptr: Long, parentId: Int, childId: Int): Int
    external fun nativeInsertBefore(ptr: Long, parentId: Int, childId: Int, refChildId: Int): Int
    external fun nativeRemoveChild(ptr: Long, parentId: Int, childId: Int): Int
    external fun nativeSetStyleF32(ptr: Long, nodeId: Int, propId: Int, value: Float, unit: Int): Int
    external fun nativeSetStyleI32(ptr: Long, nodeId: Int, propId: Int, value: Int): Int
    external fun nativeSetEdgeF32(
        ptr: Long,
        nodeId: Int,
        propId: Int,
        edgeMask: Int,
        value: Float,
        unit: Int,
    ): Int

    external fun nativeSetStyleStr(ptr: Long, nodeId: Int, propId: Int, value: String): Int
    external fun nativeSetNodeFlags(ptr: Long, nodeId: Int, setMask: Int, clearMask: Int): Int
    external fun nativeMarkDirty(ptr: Long, nodeId: Int): Int
    external fun nativeDrainRing(ptr: Long, directByteBuffer: ByteBuffer, byteLen: Int): Int
    external fun nativeDrainAndroidBatch(
        ptr: Long,
        opsDirectBuf: ByteBuffer,
        opCount: Int,
        slabDirectBuf: ByteBuffer,
        slabLen: Int,
        defaultBackendId: Int,
        outVisualDirtyIds: IntArray?,
        outVisualDirtyCount: IntArray?,
    ): Int
    external fun nativeComputeAndCollect(
        ptr: Long,
        rootId: Int,
        availW: Float,
        availH: Float,
        directOutRectBuf: ByteBuffer?,
        maxRects: Int,
        outStatsInts: IntArray?,
        measureCallbackObj: NsMasonMeasureCallback?,
    ): Int

    external fun nativeGetRect(ptr: Long, nodeId: Int, outFloats: FloatArray): Boolean
    external fun nativeGetStats(ptr: Long, outStatsInts: IntArray): Int

    // CSS v2.1.0 APIs
    external fun nativeSetViewportBasis(
        ptr: Long,
        vw: Float,
        vh: Float,
        rootFontPx: Float,
        dpiScale: Float,
    ): Int

    external fun nativeApplyCssBlock(ptr: Long, nodeId: Int, cssUtf8: String): Int
    external fun nativeGetVisualStyle(ptr: Long, nodeId: Int, outDirectByteBuffer: ByteBuffer): Int
    external fun nativeGetPaintOrder(ptr: Long, parentId: Int, outIntArray: IntArray?): Int
}
