//! Direct zero-copy `@ns-experiment/kernel` `SharedArrayBuffer` `CommandRingBuffer` consumer.
//!
//! Byte-for-byte aligned with `packages/kernel/src/abi.ts`, `packages/kernel/src/ring.ts`,
//! and `packages/host/native/desktop/NsDesktopTypes.h`.

use core::sync::atomic::{AtomicU32, Ordering};

use crate::css::visual::{
    NS_MASON_VISUAL_HAS_BACKDROP, NS_MASON_VISUAL_HAS_BG_COLOR, NS_MASON_VISUAL_HAS_BORDER,
    NS_MASON_VISUAL_HAS_BOX_SHADOW, NS_MASON_VISUAL_HAS_CLIP_PATH, NS_MASON_VISUAL_HAS_FILTER,
    NS_MASON_VISUAL_HAS_GRADIENT, NS_MASON_VISUAL_HAS_OPACITY, NS_MASON_VISUAL_HAS_RADIUS,
    NS_MASON_VISUAL_HAS_TEXT_STYLE, NS_MASON_VISUAL_HAS_TRANSFORM, NS_MASON_VISUAL_HAS_Z_INDEX,
};
use crate::engine::MasonEngine;
use crate::style::{
    PROP_ALIGN_ITEMS, PROP_BORDER, PROP_BOX_SIZING, PROP_DISPLAY, PROP_FLEX_DIRECTION,
    PROP_FLEX_SHRINK, PROP_GRID_TEMPLATE_COLS, PROP_GRID_TEMPLATE_ROWS, PROP_HEIGHT,
    PROP_JUSTIFY_CONTENT, PROP_MIN_HEIGHT, PROP_MIN_WIDTH, PROP_OVERFLOW_X, PROP_OVERFLOW_Y,
    PROP_WIDTH,
};
use crate::types::{
    LayoutMode, NS_MASON_EDGE_BOTTOM, NS_MASON_EDGE_LEFT, NS_MASON_EDGE_RIGHT, NS_MASON_EDGE_TOP,
    NS_MASON_ERR_INVALID_RING, NS_MASON_NODE_CLIPS, NS_MASON_NODE_COLLAPSED,
    NS_MASON_NODE_CUSTOM_MEASURE, NS_MASON_NODE_HAS_OPACITY, NS_MASON_NODE_HAS_PAINT,
    NS_MASON_NODE_HAS_TRANSFORM, NS_MASON_NODE_INTERACTIVE, NS_MASON_NODE_IS_ROOT,
    NS_MASON_NODE_LAYOUT_ONLY, NS_MASON_NODE_NONE, NS_MASON_NODE_TEXT_MEASURE, NS_MASON_OK,
    NS_MASON_UNIT_AUTO, NS_MASON_UNIT_POINTS,
};

pub const RING_MAGIC: u32 = 0x4e53_4b31; // "NSK1"
pub const RING_VERSION: u32 = 1;
pub const RING_HEADER_WORDS: usize = 16;
pub const RING_HEADER_BYTES: usize = 64;
pub const RING_SLOT_WORDS: usize = 4;
pub const RING_SLOT_BYTES: usize = 16;

// Header word offsets
pub const RING_WORD_MAGIC: usize = 0;
pub const RING_WORD_VERSION: usize = 1;
pub const RING_WORD_CAPACITY: usize = 2;
pub const RING_WORD_SLOT_BYTES: usize = 3;
pub const RING_WORD_WRITE_IDX: usize = 4;
pub const RING_WORD_READ_IDX: usize = 8;
pub const RING_WORD_DROPPED_COUNT: usize = 9;
pub const RING_WORD_FLAGS: usize = 10;
pub const RING_WORD_SLAB_OFFSET: usize = 12;
pub const RING_WORD_SLAB_CAPACITY: usize = 13;
pub const RING_WORD_SLAB_WRITE_POS: usize = 14;
pub const RING_WORD_SLAB_RESET_EPOCH: usize = 15;

pub const CMD_FLAG_SLAB_PAYLOAD: u8 = 0x01;

// Kernel opcodes (0x00..0x1F)
pub const OP_NOOP: u8 = 0x00;
pub const OP_CREATE_NODE: u8 = 0x01;
pub const OP_DESTROY_NODE: u8 = 0x02;
pub const OP_APPEND_CHILD: u8 = 0x03;
pub const OP_INSERT_BEFORE: u8 = 0x04;
pub const OP_REMOVE_CHILD: u8 = 0x05;
pub const OP_SET_ROOT: u8 = 0x06;
pub const OP_MARK_DIRTY: u8 = 0x07;
pub const OP_COMPUTE_LAYOUT: u8 = 0x08;
pub const OP_CREATE_DYNAMIC: u8 = 0x09;

// Layout opcodes (0x20..0x5F)
pub const OP_LAYOUT_SET_F32: u8 = 0x20;
pub const OP_LAYOUT_SET_I32: u8 = 0x21;
pub const OP_LAYOUT_SET_EDGES_F32: u8 = 0x22;
pub const OP_LAYOUT_RESET_STYLE: u8 = 0x23;
pub const OP_LAYOUT_SET_STR: u8 = 0x24;
pub const OP_APPLY_CSS_BLOCK: u8 = 0x25;

// Host opcodes (0x60..0x9F)
pub const OP_HOST_SET_BG_COLOR: u8 = 0x60;
pub const OP_HOST_SET_OPACITY: u8 = 0x61;
pub const OP_HOST_SET_VISIBILITY: u8 = 0x62;
pub const OP_HOST_SET_CLIP: u8 = 0x63;
pub const OP_HOST_SET_TRANSFORM: u8 = 0x67;

// Widget opcodes (0xA0..0xFF)
pub const WOP_VIEW: u8 = 0xa0;
pub const WOP_TEXT: u8 = 0xa1;
pub const WOP_IMAGE: u8 = 0xa2;
pub const WOP_SCROLL: u8 = 0xa3;
pub const WOP_INPUT: u8 = 0xa4;
pub const WOP_BUTTON: u8 = 0xaa;
pub const WOP_SWITCH: u8 = 0xab;
pub const WOP_SLIDER: u8 = 0xac;
pub const WOP_PROGRESS: u8 = 0xad;
pub const WOP_ACTIVITY_INDICATOR: u8 = 0xae;

pub const WOP_STD_CONTENT: u8 = 0xb0;
pub const WOP_STD_STACK: u8 = 0xb1;
pub const WOP_STD_GRID: u8 = 0xb2;
pub const WOP_STD_FLEX: u8 = 0xb3;
pub const WOP_STD_DOCK: u8 = 0xb4;
pub const WOP_STD_WRAP: u8 = 0xb5;
pub const WOP_STD_ABSOLUTE: u8 = 0xb6;
pub const WOP_STD_SCROLL: u8 = 0xb7;
pub const WOP_STD_LABEL: u8 = 0xb8;
pub const WOP_STD_BUTTON: u8 = 0xb9;
pub const WOP_STD_IMAGE: u8 = 0xba;
pub const WOP_STD_VIEW_HOST: u8 = 0xbb;
pub const WOP_STD_TEXT_FIELD: u8 = 0xbc;
pub const WOP_STD_TEXT_VIEW: u8 = 0xbd;
pub const WOP_STD_SWITCH: u8 = 0xbe;
pub const WOP_STD_SLIDER: u8 = 0xbf;
pub const WOP_STD_PROGRESS: u8 = 0xc0;
pub const WOP_STD_ACTIVITY: u8 = 0xc1;
pub const WOP_STD_SEARCH_BAR: u8 = 0xc2;

// DesktopViewPropId
pub const VP_CORNER_RADIUS: u16 = 1;
pub const VP_BORDER_WIDTH: u16 = 2;
pub const VP_BORDER_COLOR: u16 = 3;
pub const VP_TAP_ENABLED: u16 = 8;
pub const VP_GRID_ROWS_SPEC: u16 = 9;
pub const VP_GRID_COLS_SPEC: u16 = 10;

// TransformPropId
pub const TF_RESET: u16 = 10;

/// Infer default `(LayoutMode, initial_flags)` from a kernel `CREATE_NODE` widget opcode.
#[inline]
fn defaults_for_widget_opcode(wop: u8) -> (LayoutMode, u32) {
    match wop {
        WOP_VIEW | WOP_STD_FLEX | WOP_STD_CONTENT | WOP_STD_VIEW_HOST => {
            (LayoutMode::CssFlex, NS_MASON_NODE_LAYOUT_ONLY)
        }
        WOP_STD_STACK => (LayoutMode::MobileStack, NS_MASON_NODE_LAYOUT_ONLY),
        WOP_STD_GRID => (LayoutMode::MobileGrid, NS_MASON_NODE_LAYOUT_ONLY),
        WOP_STD_DOCK => (LayoutMode::MobileDock, NS_MASON_NODE_LAYOUT_ONLY),
        WOP_STD_WRAP => (LayoutMode::MobileWrap, NS_MASON_NODE_LAYOUT_ONLY),
        WOP_STD_ABSOLUTE => (LayoutMode::MobileAbsolute, NS_MASON_NODE_LAYOUT_ONLY),
        WOP_SCROLL | WOP_STD_SCROLL => (LayoutMode::CssFlex, NS_MASON_NODE_CLIPS),
        WOP_TEXT | WOP_STD_LABEL | WOP_IMAGE | WOP_STD_IMAGE => {
            (LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT | NS_MASON_NODE_CUSTOM_MEASURE)
        }
        WOP_BUTTON
        | WOP_STD_BUTTON
        | WOP_INPUT
        | WOP_STD_TEXT_FIELD
        | WOP_STD_TEXT_VIEW
        | WOP_STD_SEARCH_BAR
        | WOP_SWITCH
        | WOP_STD_SWITCH
        | WOP_SLIDER
        | WOP_STD_SLIDER => (
            LayoutMode::CssFlex,
            NS_MASON_NODE_HAS_PAINT | NS_MASON_NODE_INTERACTIVE | NS_MASON_NODE_CUSTOM_MEASURE,
        ),
        WOP_PROGRESS | WOP_STD_PROGRESS | WOP_ACTIVITY_INDICATOR | WOP_STD_ACTIVITY => {
            (LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT | NS_MASON_NODE_CUSTOM_MEASURE)
        }
        _ => (LayoutMode::CssFlex, NS_MASON_NODE_NONE),
    }
}

/// Drain all published commands from an `@ns-experiment/kernel` SAB `CommandRingBuffer`.
///
/// # Safety
/// `ring_ptr` must point to a valid, 4-byte-aligned readable/writable buffer of `ring_byte_len`
/// bytes formatted as a `CommandRingBuffer`.
pub unsafe fn drain_ring(
    engine: &mut MasonEngine,
    ring_ptr: *mut u8,
    ring_byte_len: usize,
) -> i32 {
    if ring_ptr.is_null()
        || ring_byte_len < RING_HEADER_BYTES
        || (ring_ptr as usize) % core::mem::align_of::<AtomicU32>() != 0
    {
        return NS_MASON_ERR_INVALID_RING;
    }

    let header = core::slice::from_raw_parts(ring_ptr as *const AtomicU32, RING_HEADER_WORDS);
    let magic = header[RING_WORD_MAGIC].load(Ordering::Relaxed);
    let version = header[RING_WORD_VERSION].load(Ordering::Relaxed);
    let capacity = header[RING_WORD_CAPACITY].load(Ordering::Relaxed);
    let slot_bytes = header[RING_WORD_SLOT_BYTES].load(Ordering::Relaxed);
    let slab_offset = header[RING_WORD_SLAB_OFFSET].load(Ordering::Relaxed) as usize;
    let slab_capacity = header[RING_WORD_SLAB_CAPACITY].load(Ordering::Relaxed) as usize;

    if magic != RING_MAGIC
        || version != RING_VERSION
        || slot_bytes != RING_SLOT_BYTES as u32
        || capacity < 2
        || (capacity & (capacity - 1)) != 0
    {
        return NS_MASON_ERR_INVALID_RING;
    }

    let min_slab_offset = match (capacity as usize)
        .checked_mul(RING_SLOT_BYTES)
        .and_then(|n| n.checked_add(RING_HEADER_BYTES))
    {
        Some(v) => v,
        None => return NS_MASON_ERR_INVALID_RING,
    };
    let slab_end = match slab_offset.checked_add(slab_capacity) {
        Some(v) => v,
        None => return NS_MASON_ERR_INVALID_RING,
    };
    if slab_offset < min_slab_offset || slab_end > ring_byte_len {
        return NS_MASON_ERR_INVALID_RING;
    }

    let slots = core::slice::from_raw_parts(
        ring_ptr.add(RING_HEADER_BYTES) as *const u32,
        (capacity as usize) * RING_SLOT_WORDS,
    );
    let slab = core::slice::from_raw_parts(ring_ptr.add(slab_offset), slab_capacity);
    let mask = capacity - 1;

    let mut read_idx = header[RING_WORD_READ_IDX].load(Ordering::Relaxed);
    let write_idx = header[RING_WORD_WRITE_IDX].load(Ordering::Acquire);

    let mut drained: i32 = 0;
    while read_idx != write_idx {
        let base = ((read_idx & mask) as usize) * RING_SLOT_WORDS;
        let word0 = slots[base];
        let node_id = slots[base + 1];
        let arg0 = slots[base + 2];
        let arg1 = slots[base + 3];

        let opcode = (word0 & 0xff) as u8;
        let flags = ((word0 >> 8) & 0xff) as u8;
        let prop_id = ((word0 >> 16) & 0xffff) as u16;

        let slab_slice: Option<&[u8]> = if (flags & CMD_FLAG_SLAB_PAYLOAD) != 0 {
            let off = arg0 as usize;
            let len = arg1 as usize;
            off.checked_add(len)
                .filter(|&end| end <= slab_capacity)
                .map(|end| &slab[off..end])
        } else {
            None
        };

        dispatch_ring_cmd(engine, opcode, prop_id, node_id, arg0, arg1, slab_slice);

        read_idx = read_idx.wrapping_add(1);
        drained = drained.saturating_add(1);
    }

    if drained > 0 {
        header[RING_WORD_READ_IDX].store(read_idx, Ordering::Release);
        if header[RING_WORD_WRITE_IDX].load(Ordering::Acquire) == read_idx {
            let slab_pos = header[RING_WORD_SLAB_WRITE_POS].load(Ordering::Relaxed);
            if slab_pos > 0
                && header[RING_WORD_SLAB_WRITE_POS]
                    .compare_exchange(slab_pos, 0, Ordering::AcqRel, Ordering::Relaxed)
                    .is_ok()
            {
                header[RING_WORD_SLAB_RESET_EPOCH].fetch_add(1, Ordering::Relaxed);
            }
        }
    }

    drained
}

fn dispatch_ring_cmd(
    engine: &mut MasonEngine,
    opcode: u8,
    prop_id: u16,
    node_id: u32,
    arg0: u32,
    arg1: u32,
    slab: Option<&[u8]>,
) {
    match opcode {
        OP_NOOP => {}
        OP_CREATE_NODE => {
            let wop = (arg0 & 0xff) as u8;
            let (mode, flags) = defaults_for_widget_opcode(wop);
            let _ = engine.create_node(node_id, mode, flags);
        }
        OP_CREATE_DYNAMIC => {
            let _ = engine.create_node(
                node_id,
                LayoutMode::CssFlex,
                NS_MASON_NODE_HAS_PAINT | NS_MASON_NODE_CUSTOM_MEASURE,
            );
        }
        OP_DESTROY_NODE => {
            let _ = engine.destroy_node(node_id);
        }
        OP_APPEND_CHILD => {
            let _ = engine.append_child(node_id, arg0);
        }
        OP_INSERT_BEFORE => {
            let _ = engine.insert_before(node_id, arg0, arg1);
        }
        OP_REMOVE_CHILD => {
            let _ = engine.remove_child(node_id, arg0);
        }
        OP_SET_ROOT => {
            engine.set_root(node_id);
            let _ = engine.set_node_flags(node_id, NS_MASON_NODE_IS_ROOT, 0);
        }
        OP_MARK_DIRTY => {
            let _ = engine.mark_dirty(node_id);
        }
        OP_COMPUTE_LAYOUT => {
            let w = f32::from_bits(arg0);
            let h = f32::from_bits(arg1);
            let root = if node_id != 0 {
                engine.set_root(node_id);
                node_id
            } else {
                engine.root_id()
            };
            if root != 0 {
                let _ = engine.compute_layout(root, w, h);
            }
        }
        OP_LAYOUT_SET_F32 => {
            let _ = engine.set_style_f32(node_id, prop_id, f32::from_bits(arg0), arg1);
        }
        OP_LAYOUT_SET_I32 => {
            let _ = engine.set_style_i32(node_id, prop_id, arg0 as i32);
        }
        OP_LAYOUT_SET_EDGES_F32 => {
            // Canonical kernel edge command packs f32 in arg0, edgeMask in arg1 (unit defaults to points)
            let _ = engine.set_edge_f32(
                node_id,
                prop_id,
                arg1,
                f32::from_bits(arg0),
                NS_MASON_UNIT_POINTS,
            );
        }
        OP_LAYOUT_RESET_STYLE => {
            let _ = engine.reset_style(node_id);
        }
        OP_LAYOUT_SET_STR => {
            if let Some(bytes) = slab {
                if let Ok(s) = core::str::from_utf8(bytes) {
                    let _ = engine.set_style_str(node_id, prop_id, s);
                }
            }
        }
        OP_APPLY_CSS_BLOCK => {
            if let Some(bytes) = slab {
                if let Ok(s) = core::str::from_utf8(bytes) {
                    let _ = engine.apply_css_block(node_id, s);
                }
            }
        }
        // Host painted / clip / opacity / visibility / transform hints for accurate view flattening
        OP_HOST_SET_BG_COLOR => {
            let alpha = arg0 & 0xff;
            if alpha != 0 {
                let _ = engine.set_node_flags(node_id, NS_MASON_NODE_HAS_PAINT, 0);
            } else {
                let _ = engine.set_node_flags(node_id, 0, NS_MASON_NODE_HAS_PAINT);
            }
        }
        OP_HOST_SET_OPACITY => {
            let op = f32::from_bits(arg0);
            if op.is_finite() && op < 0.999 {
                let _ = engine.set_node_flags(node_id, NS_MASON_NODE_HAS_OPACITY, 0);
            } else {
                let _ = engine.set_node_flags(node_id, 0, NS_MASON_NODE_HAS_OPACITY);
            }
        }
        OP_HOST_SET_VISIBILITY => {
            let vis = (arg0 & 0xff) as u8;
            if vis == 2 {
                // Collapsed
                let _ = engine.set_node_flags(node_id, NS_MASON_NODE_COLLAPSED, 0);
                let _ = engine.mark_dirty(node_id);
            } else {
                let _ = engine.set_node_flags(node_id, 0, NS_MASON_NODE_COLLAPSED);
                let _ = engine.mark_dirty(node_id);
            }
        }
        OP_HOST_SET_CLIP => {
            if arg0 != 0 {
                let _ = engine.set_node_flags(node_id, NS_MASON_NODE_CLIPS, 0);
            } else {
                let _ = engine.set_node_flags(node_id, 0, NS_MASON_NODE_CLIPS);
            }
        }
        OP_HOST_SET_TRANSFORM => {
            if prop_id == TF_RESET {
                let _ = engine.set_node_flags(node_id, 0, NS_MASON_NODE_HAS_TRANSFORM);
            } else {
                let _ = engine.set_node_flags(node_id, NS_MASON_NODE_HAS_TRANSFORM, 0);
            }
        }
        // Widget opcodes carrying grid specs or painted/interactive hints
        wop if wop == WOP_VIEW
            || (wop >= WOP_STD_CONTENT && wop <= WOP_STD_ABSOLUTE)
            || wop == WOP_STD_VIEW_HOST =>
        {
            match prop_id {
                VP_GRID_ROWS_SPEC => {
                    if let Some(bytes) = slab {
                        if let Ok(s) = core::str::from_utf8(bytes) {
                            let _ = engine.set_style_str(node_id, PROP_GRID_TEMPLATE_ROWS, s);
                        }
                    }
                }
                VP_GRID_COLS_SPEC => {
                    if let Some(bytes) = slab {
                        if let Ok(s) = core::str::from_utf8(bytes) {
                            let _ = engine.set_style_str(node_id, PROP_GRID_TEMPLATE_COLS, s);
                        }
                    }
                }
                VP_BORDER_WIDTH => {
                    let bw = f32::from_bits(arg0);
                    if bw.is_finite() && bw > 0.0 {
                        let _ = engine.set_node_flags(node_id, NS_MASON_NODE_HAS_PAINT, 0);
                        let _ = engine.set_edge_f32(
                            node_id,
                            crate::style::PROP_BORDER,
                            0x0f,
                            bw,
                            NS_MASON_UNIT_POINTS,
                        );
                    }
                }
                VP_CORNER_RADIUS => {
                    let cr = f32::from_bits(arg0);
                    if cr.is_finite() && cr > 0.0 {
                        let _ = engine.set_node_flags(node_id, NS_MASON_NODE_HAS_PAINT, 0);
                    }
                }
                VP_BORDER_COLOR => {
                    if (arg0 & 0xff) != 0 {
                        let _ = engine.set_node_flags(node_id, NS_MASON_NODE_HAS_PAINT, 0);
                    }
                }
                VP_TAP_ENABLED => {
                    if arg0 != 0 {
                        let _ = engine.set_node_flags(node_id, NS_MASON_NODE_INTERACTIVE, 0);
                    } else {
                        let _ = engine.set_node_flags(node_id, 0, NS_MASON_NODE_INTERACTIVE);
                    }
                }
                _ => {}
            }
        }
        // Any text / label / button / input / image prop update invalidates leaf measurement
        wop if wop >= WOP_TEXT => {
            let _ = engine.mark_dirty(node_id);
        }
        _ => {}
    }
}

// ============================================================================
// Android 24-byte Packed Batch Drain (matches ns_android_napi_bridge.c 1-to-1)
// ============================================================================

const ANDROID_BATCH_WORDS_PER_OP: usize = 6;
const ANDROID_BACKEND_MASON: u32 = 2;

const AB_CREATE_VIEW: i32 = 1;
const AB_DESTROY_VIEW: i32 = 2;
const AB_ATTACH_CHILD: i32 = 3;
const AB_DETACH_CHILD: i32 = 4;
const AB_HOST_OP: i32 = 5;
const AB_WIDGET_PROP: i32 = 7;
const AB_WIDGET_STR: i32 = 8;
const AB_LAYOUT_F32: i32 = 9;
const AB_LAYOUT_I32: i32 = 10;
const AB_LAYOUT_EDGES_F32: i32 = 11;
const AB_LAYOUT_RESET: i32 = 12;
const AB_LAYOUT_COMPUTE: i32 = 13;
const AB_SET_ROOT: i32 = 14;
const AB_LAYOUT_STR: i32 = 16;
const AB_APPLY_CSS_BLOCK: i32 = 17;

const EDGE_ALL: u32 =
    NS_MASON_EDGE_TOP | NS_MASON_EDGE_RIGHT | NS_MASON_EDGE_BOTTOM | NS_MASON_EDGE_LEFT;

#[inline]
fn android_node_defaults(wop: u8) -> (LayoutMode, u32) {
    match wop {
        WOP_VIEW => (LayoutMode::CssFlex, NS_MASON_NODE_LAYOUT_ONLY),
        WOP_TEXT => (
            LayoutMode::CssBlock,
            NS_MASON_NODE_HAS_PAINT | NS_MASON_NODE_CUSTOM_MEASURE | NS_MASON_NODE_TEXT_MEASURE,
        ),
        WOP_IMAGE => (
            LayoutMode::CssBlock,
            NS_MASON_NODE_HAS_PAINT | NS_MASON_NODE_CUSTOM_MEASURE,
        ),
        WOP_BUTTON => (
            LayoutMode::CssFlex,
            NS_MASON_NODE_HAS_PAINT
                | NS_MASON_NODE_INTERACTIVE
                | NS_MASON_NODE_CUSTOM_MEASURE
                | NS_MASON_NODE_TEXT_MEASURE,
        ),
        WOP_SCROLL => (
            LayoutMode::CssFlex,
            NS_MASON_NODE_HAS_PAINT | NS_MASON_NODE_CLIPS,
        ),
        WOP_INPUT | WOP_SWITCH | WOP_SLIDER => (
            LayoutMode::CssBlock,
            NS_MASON_NODE_HAS_PAINT | NS_MASON_NODE_INTERACTIVE | NS_MASON_NODE_CUSTOM_MEASURE,
        ),
        _ => (LayoutMode::CssFlex, NS_MASON_NODE_LAYOUT_ONLY),
    }
}

#[inline]
fn apply_android_default_style(engine: &mut MasonEngine, node_id: u32, wop: u8) {
    let _ = engine.set_style_i32(node_id, PROP_BOX_SIZING, 0); // BorderBox
    match wop {
        WOP_VIEW => {
            let _ = engine.set_style_i32(node_id, PROP_FLEX_DIRECTION, 1); // Column
            let _ = engine.set_style_i32(node_id, PROP_ALIGN_ITEMS, 0); // Stretch
        }
        WOP_SCROLL => {
            let _ = engine.set_style_i32(node_id, PROP_FLEX_DIRECTION, 1); // Column
            let _ = engine.set_style_i32(node_id, PROP_ALIGN_ITEMS, 0); // Stretch
            let _ = engine.set_style_f32(node_id, PROP_FLEX_SHRINK, 1.0, NS_MASON_UNIT_POINTS);
            let _ = engine.set_style_f32(node_id, PROP_MIN_WIDTH, 0.0, NS_MASON_UNIT_POINTS);
            let _ = engine.set_style_f32(node_id, PROP_MIN_HEIGHT, 0.0, NS_MASON_UNIT_POINTS);
            let _ = engine.set_style_i32(node_id, PROP_OVERFLOW_X, 2); // Hidden
            let _ = engine.set_style_i32(node_id, PROP_OVERFLOW_Y, 3); // Scroll
        }
        WOP_BUTTON => {
            let _ = engine.set_style_i32(node_id, PROP_ALIGN_ITEMS, 3); // Center
            let _ = engine.set_style_i32(node_id, PROP_JUSTIFY_CONTENT, 2); // Center
        }
        WOP_INPUT => {
            let _ = engine.set_style_f32(node_id, PROP_HEIGHT, 46.0, NS_MASON_UNIT_POINTS);
            let _ = engine.set_style_f32(node_id, PROP_MIN_HEIGHT, 36.0, NS_MASON_UNIT_POINTS);
        }
        WOP_SWITCH => {
            let _ = engine.set_style_f32(node_id, PROP_WIDTH, 56.0, NS_MASON_UNIT_POINTS);
            let _ = engine.set_style_f32(node_id, PROP_HEIGHT, 34.0, NS_MASON_UNIT_POINTS);
        }
        WOP_SLIDER => {
            let _ = engine.set_style_f32(node_id, PROP_FLEX_SHRINK, 1.0, NS_MASON_UNIT_POINTS);
            let _ = engine.set_style_f32(node_id, PROP_HEIGHT, 36.0, NS_MASON_UNIT_POINTS);
            let _ = engine.set_style_f32(node_id, PROP_MIN_WIDTH, 80.0, NS_MASON_UNIT_POINTS);
        }
        _ => {}
    }
}

#[inline]
fn parse_overflow_str(raw: &str) -> i32 {
    let t = raw.trim();
    if t.eq_ignore_ascii_case("clip") {
        1
    } else if t.eq_ignore_ascii_case("hidden") {
        2
    } else if t.eq_ignore_ascii_case("scroll") || t.eq_ignore_ascii_case("auto") {
        3
    } else {
        0
    }
}

/// Drain an Android `executeBatch` packed 24-byte (`6 x i32`) command buffer + UTF-8 slab
/// directly in Rust in a single JNI crossing.
///
/// Returns `>= 0` (number of Mason ops processed) on success, or `-100` if the batch contains
/// an explicit `BATCH_LAYOUT_COMPUTE` op and should be dispatched op-by-op on the Kotlin side.
///
/// # Safety
/// `ops_ptr` must point to `op_count * 6` readable `i32`s; `slab_ptr` (when `slab_len > 0`)
/// must point to `slab_len` readable bytes; `out_visual_dirty_ids` (when non-null) must point
/// to `max_visual_dirty_ids` writable `u32`s.
pub unsafe fn drain_android_batch(
    engine: &mut MasonEngine,
    ops_ptr: *const i32,
    op_count: u32,
    slab_ptr: *const u8,
    slab_len: u32,
    default_backend_id: u32,
    out_visual_dirty_ids: *mut u32,
    max_visual_dirty_ids: u32,
    out_visual_dirty_count: *mut u32,
) -> i32 {
    if !out_visual_dirty_count.is_null() {
        *out_visual_dirty_count = 0;
    }
    if ops_ptr.is_null() || op_count == 0 {
        return 0;
    }

    let ops = core::slice::from_raw_parts(ops_ptr, (op_count as usize) * ANDROID_BATCH_WORDS_PER_OP);
    let slab: &[u8] = if !slab_ptr.is_null() && slab_len > 0 {
        core::slice::from_raw_parts(slab_ptr, slab_len as usize)
    } else {
        &[]
    };

    // If the batch contains an explicit mid-batch COMPUTE_LAYOUT, bail cleanly before mutating
    // engine state so the caller runs exact op-by-op order.
    for i in 0..(op_count as usize) {
        if ops[i * ANDROID_BATCH_WORDS_PER_OP] == AB_LAYOUT_COMPUTE {
            return -100;
        }
    }

    let mut processed: i32 = 0;
    let mut visual_dirty_total: u32 = 0;
    let mut last_visual_dirty_id: u32 = 0;

    for i in 0..(op_count as usize) {
        let base = i * ANDROID_BATCH_WORDS_PER_OP;
        let tag = ops[base];
        let a0 = ops[base + 1];
        let a1 = ops[base + 2];
        let a2 = ops[base + 3];
        let a3 = ops[base + 4];

        match tag {
            AB_CREATE_VIEW => {
                let node_id = a0 as u32;
                let bid = {
                    let raw = (a2 as u32) & 0xff;
                    if raw == 0 { default_backend_id } else { raw }
                };
                if bid == ANDROID_BACKEND_MASON && node_id != 0 && !engine.has_node(node_id) {
                    let wop = (a1 & 0xff) as u8;
                    let (mode, flags) = android_node_defaults(wop);
                    if engine.create_node(node_id, mode, flags) == NS_MASON_OK {
                        engine.set_widget_opcode(node_id, wop);
                        apply_android_default_style(engine, node_id, wop);
                        processed += 1;
                    }
                }
            }

            AB_DESTROY_VIEW => {
                let node_id = a0 as u32;
                if engine.has_node(node_id) {
                    let _ = engine.destroy_node(node_id);
                    processed += 1;
                }
            }

            AB_ATTACH_CHILD => {
                let parent_id = a0 as u32;
                let child_id = a1 as u32;
                if parent_id != child_id && engine.has_node(parent_id) && engine.has_node(child_id) {
                    let _ = engine.insert_child_at(parent_id, child_id, a2);
                    processed += 1;
                }
            }

            AB_DETACH_CHILD => {
                let parent_id = a0 as u32;
                let child_id = a1 as u32;
                if engine.has_node(parent_id) && engine.has_node(child_id) {
                    let _ = engine.remove_child(parent_id, child_id);
                    processed += 1;
                }
            }

            AB_HOST_OP => {
                let opcode = (a0 & 0xff) as u8;
                let node_id = a2 as u32;
                if engine.has_node(node_id) {
                    let arg0 = a3 as u32;
                    match opcode {
                        OP_HOST_SET_BG_COLOR => {
                            if (arg0 & 0xff) != 0 {
                                let _ = engine.set_node_flags(
                                    node_id,
                                    NS_MASON_NODE_HAS_PAINT,
                                    NS_MASON_NODE_LAYOUT_ONLY,
                                );
                            }
                            processed += 1;
                        }
                        OP_HOST_SET_OPACITY => {
                            let op = f32::from_bits(arg0);
                            if op.is_finite() && op < 0.999 {
                                let _ = engine.set_node_flags(
                                    node_id,
                                    NS_MASON_NODE_HAS_OPACITY,
                                    NS_MASON_NODE_LAYOUT_ONLY,
                                );
                            }
                            processed += 1;
                        }
                        OP_HOST_SET_VISIBILITY => {
                            if arg0 == 2 {
                                let _ = engine.set_node_flags(node_id, NS_MASON_NODE_COLLAPSED, 0);
                            } else {
                                let _ = engine.set_node_flags(node_id, 0, NS_MASON_NODE_COLLAPSED);
                            }
                            processed += 1;
                        }
                        OP_HOST_SET_CLIP => {
                            let clip = arg0 != 0;
                            if clip {
                                let _ = engine.set_node_flags(
                                    node_id,
                                    NS_MASON_NODE_CLIPS,
                                    NS_MASON_NODE_LAYOUT_ONLY,
                                );
                            }
                            if engine.widget_opcode(node_id) != WOP_SCROLL {
                                let ov = if clip { 2 } else { 0 };
                                let _ = engine.set_style_i32(node_id, PROP_OVERFLOW_X, ov);
                                let _ = engine.set_style_i32(node_id, PROP_OVERFLOW_Y, ov);
                            }
                            processed += 1;
                        }
                        _ => {}
                    }
                }
            }

            AB_WIDGET_PROP => {
                let wop = (a0 & 0xff) as u8;
                let node_id = a1 as u32;
                let prop_id = a2;
                let arg0 = a3 as u32;
                if engine.has_node(node_id) {
                    match wop {
                        WOP_VIEW | WOP_SCROLL => match prop_id {
                            1 => {
                                // CORNER_RADIUS
                                let r = f32::from_bits(arg0);
                                if r.is_finite() && r > 0.0 {
                                    let _ = engine.set_node_flags(
                                        node_id,
                                        NS_MASON_NODE_HAS_PAINT,
                                        NS_MASON_NODE_LAYOUT_ONLY,
                                    );
                                }
                                processed += 1;
                            }
                            2 => {
                                // BORDER_WIDTH
                                let dp = f32::from_bits(arg0).max(0.0);
                                let _ = engine.set_edge_f32(
                                    node_id,
                                    PROP_BORDER,
                                    EDGE_ALL,
                                    dp,
                                    NS_MASON_UNIT_POINTS,
                                );
                                if dp > 0.0 {
                                    let _ = engine.set_node_flags(
                                        node_id,
                                        NS_MASON_NODE_HAS_PAINT,
                                        NS_MASON_NODE_LAYOUT_ONLY,
                                    );
                                }
                                processed += 1;
                            }
                            3 => {
                                // BORDER_COLOR
                                if (arg0 & 0xff) != 0 {
                                    let _ = engine.set_node_flags(
                                        node_id,
                                        NS_MASON_NODE_HAS_PAINT,
                                        NS_MASON_NODE_LAYOUT_ONLY,
                                    );
                                }
                                processed += 1;
                            }
                            _ => {}
                        },
                        WOP_TEXT | WOP_BUTTON => {
                            if prop_id == 2 || prop_id == 5 || prop_id == 6 || prop_id == 7 {
                                let _ = engine.mark_dirty(node_id);
                                processed += 1;
                            }
                        }
                        _ => {}
                    }
                }
            }

            AB_WIDGET_STR => {
                let wop = (a0 & 0xff) as u8;
                let node_id = a1 as u32;
                let prop_id = a2;
                if engine.has_node(node_id) {
                    if ((wop == WOP_TEXT || wop == WOP_BUTTON)
                        && (prop_id == 1 || prop_id == 9 || prop_id == 120))
                        || (wop == WOP_IMAGE && prop_id == 1)
                    {
                        let _ = engine.mark_dirty(node_id);
                        processed += 1;
                    }
                }
            }

            AB_LAYOUT_F32 => {
                let node_id = a0 as u32;
                if engine.has_node(node_id) {
                    let _ = engine.set_style_f32(
                        node_id,
                        a1 as u16,
                        f32::from_bits(a2 as u32),
                        a3 as u32,
                    );
                    processed += 1;
                }
            }

            AB_LAYOUT_I32 => {
                let node_id = a0 as u32;
                if engine.has_node(node_id) {
                    let _ = engine.set_style_i32(node_id, a1 as u16, a2);
                    processed += 1;
                }
            }

            AB_LAYOUT_EDGES_F32 => {
                let node_id = a0 as u32;
                if engine.has_node(node_id) {
                    let val = f32::from_bits(a2 as u32);
                    let mask = if a3 == 0 { EDGE_ALL } else { a3 as u32 };
                    let unit = if val.is_nan() {
                        NS_MASON_UNIT_AUTO
                    } else {
                        NS_MASON_UNIT_POINTS
                    };
                    let _ = engine.set_edge_f32(node_id, a1 as u16, mask, val, unit);
                    processed += 1;
                }
            }

            AB_LAYOUT_RESET => {
                let node_id = a0 as u32;
                if engine.has_node(node_id) {
                    let wop = engine.widget_opcode(node_id);
                    let _ = engine.set_style_i32(node_id, PROP_DISPLAY, 0);
                    apply_android_default_style(engine, node_id, wop);
                    processed += 1;
                }
            }

            AB_SET_ROOT => {
                let node_id = a0 as u32;
                if engine.has_node(node_id) {
                    engine.set_root(node_id);
                    let _ = engine.set_node_flags(
                        node_id,
                        NS_MASON_NODE_IS_ROOT | NS_MASON_NODE_HAS_PAINT,
                        NS_MASON_NODE_LAYOUT_ONLY,
                    );
                    processed += 1;
                }
            }

            AB_LAYOUT_STR => {
                let node_id = a0 as u32;
                let prop_id = a1 as u16;
                if prop_id < 100 && engine.has_node(node_id) {
                    let off = a2 as usize;
                    let len = a3 as usize;
                    if let Some(end) = off.checked_add(len).filter(|&e| e <= slab.len()) {
                        if let Ok(s) = core::str::from_utf8(&slab[off..end]) {
                            if prop_id == PROP_OVERFLOW_X || prop_id == PROP_OVERFLOW_Y {
                                let ov = parse_overflow_str(s);
                                let _ = engine.set_style_i32(node_id, prop_id, ov);
                                if ov != 0 {
                                    let _ = engine.set_node_flags(
                                        node_id,
                                        NS_MASON_NODE_CLIPS,
                                        NS_MASON_NODE_LAYOUT_ONLY,
                                    );
                                }
                            } else {
                                let _ = engine.set_style_str(node_id, prop_id, s);
                            }
                            processed += 1;
                        }
                    }
                }
            }

            AB_APPLY_CSS_BLOCK => {
                let node_id = a0 as u32;
                if engine.has_node(node_id) {
                    let off = a1 as usize;
                    let len = a2 as usize;
                    if let Some(end) = off.checked_add(len).filter(|&e| e <= slab.len()) {
                        if let Ok(s) = core::str::from_utf8(&slab[off..end]) {
                            let had_visual = engine
                                .visual_summary(node_id)
                                .map(|(vf, pe, of, dir, vis)| {
                                    vf != 0 || pe != 0 || of != 0 || dir != 0 || vis != 0
                                })
                                .unwrap_or(false);
                            if engine.apply_css_block(node_id, s) == NS_MASON_OK {
                                if let Some((vflags, pe, ofit, dir, vis)) =
                                    engine.visual_summary(node_id)
                                {
                                    let mut req_flags = 0u32;
                                    if (vflags
                                        & (NS_MASON_VISUAL_HAS_BG_COLOR
                                            | NS_MASON_VISUAL_HAS_GRADIENT
                                            | NS_MASON_VISUAL_HAS_BORDER
                                            | NS_MASON_VISUAL_HAS_RADIUS
                                            | NS_MASON_VISUAL_HAS_BOX_SHADOW
                                            | NS_MASON_VISUAL_HAS_FILTER
                                            | NS_MASON_VISUAL_HAS_BACKDROP
                                            | NS_MASON_VISUAL_HAS_Z_INDEX))
                                        != 0
                                    {
                                        req_flags |= NS_MASON_NODE_HAS_PAINT;
                                    }
                                    if (vflags & NS_MASON_VISUAL_HAS_CLIP_PATH) != 0 {
                                        req_flags |= NS_MASON_NODE_CLIPS;
                                    }
                                    if (vflags & NS_MASON_VISUAL_HAS_TRANSFORM) != 0 {
                                        req_flags |= NS_MASON_NODE_HAS_TRANSFORM;
                                    }
                                    if (vflags & NS_MASON_VISUAL_HAS_OPACITY) != 0 {
                                        req_flags |= NS_MASON_NODE_HAS_OPACITY;
                                    }
                                    if req_flags != 0 {
                                        let _ = engine.set_node_flags(
                                            node_id,
                                            req_flags,
                                            NS_MASON_NODE_LAYOUT_ONLY,
                                        );
                                    }
                                    if (vflags & NS_MASON_VISUAL_HAS_TEXT_STYLE) != 0
                                        && (engine.node_flags_of(node_id)
                                            & NS_MASON_NODE_TEXT_MEASURE)
                                            != 0
                                    {
                                        let _ = engine.mark_dirty(node_id);
                                    }
                                    let has_any = vflags != 0
                                        || pe != 0
                                        || ofit != 0
                                        || dir != 0
                                        || vis != 0;
                                    if (has_any || had_visual) && node_id != last_visual_dirty_id {
                                        if !out_visual_dirty_ids.is_null()
                                            && visual_dirty_total < max_visual_dirty_ids
                                        {
                                            *out_visual_dirty_ids.add(visual_dirty_total as usize) =
                                                node_id;
                                        }
                                        visual_dirty_total += 1;
                                        last_visual_dirty_id = node_id;
                                    }
                                }
                                processed += 1;
                            }
                        }
                    }
                }
            }

            _ => {}
        }
    }

    if !out_visual_dirty_count.is_null() {
        *out_visual_dirty_count = visual_dirty_total;
    }
    processed
}
