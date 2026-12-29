//! Direct zero-copy `@ns-experiment/kernel` `SharedArrayBuffer` `CommandRingBuffer` consumer.
//!
//! Byte-for-byte aligned with `packages/kernel/src/abi.ts`, `packages/kernel/src/ring.ts`,
//! and `packages/host/native/desktop/NsDesktopTypes.h`.

use core::sync::atomic::{AtomicU32, Ordering};

use crate::engine::MasonEngine;
use crate::style::{PROP_GRID_TEMPLATE_COLS, PROP_GRID_TEMPLATE_ROWS};
use crate::types::{
    LayoutMode, NS_MASON_ERR_INVALID_RING, NS_MASON_NODE_CLIPS, NS_MASON_NODE_COLLAPSED,
    NS_MASON_NODE_CUSTOM_MEASURE, NS_MASON_NODE_HAS_OPACITY, NS_MASON_NODE_HAS_PAINT,
    NS_MASON_NODE_HAS_TRANSFORM, NS_MASON_NODE_INTERACTIVE, NS_MASON_NODE_IS_ROOT,
    NS_MASON_NODE_LAYOUT_ONLY, NS_MASON_NODE_NONE, NS_MASON_UNIT_POINTS,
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
