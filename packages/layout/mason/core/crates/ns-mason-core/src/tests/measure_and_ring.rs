use core::ffi::c_void;
use std::sync::atomic::{AtomicU32, Ordering};

use crate::engine::MasonEngine;
use crate::ffi::*;
use crate::measure::MeasureBinding;
use crate::ring::*;
use crate::style::*;
use crate::types::*;

use super::{assert_approx, mock_text_measure};

#[test]
fn test_measure_cache_hit_rate_on_flex_grow_text_tree() {
    let mut eng = MasonEngine::new(64);
    eng.create_node(1, LayoutMode::CssFlex, NS_MASON_NODE_IS_ROOT);
    eng.set_style_i32(1, PROP_FLEX_DIRECTION, 1); // Column
    eng.set_style_f32(1, PROP_WIDTH, 320.0, NS_MASON_UNIT_POINTS);

    // Create 10 flex-row cards each with a flex-grow text leaf measured via callback
    let mut next_id = 2u32;
    let mut row_ids = Vec::new();
    for _ in 0..10 {
        let row_id = next_id;
        next_id += 1;
        row_ids.push(row_id);
        eng.create_node(row_id, LayoutMode::CssFlex, NS_MASON_NODE_LAYOUT_ONLY);
        eng.set_style_i32(row_id, PROP_FLEX_DIRECTION, 0); // Row
        eng.append_child(1, row_id);

        let badge_id = next_id;
        next_id += 1;
        eng.create_node(badge_id, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.set_style_f32(badge_id, PROP_WIDTH, 48.0, NS_MASON_UNIT_POINTS);
        eng.set_style_f32(badge_id, PROP_HEIGHT, 24.0, NS_MASON_UNIT_POINTS);
        eng.append_child(row_id, badge_id);

        let text_id = next_id;
        next_id += 1;
        eng.create_node(text_id, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.set_style_f32(text_id, PROP_FLEX_GROW, 1.0, NS_MASON_UNIT_POINTS);
        eng.set_style_f32(text_id, PROP_FLEX_SHRINK, 1.0, NS_MASON_UNIT_POINTS);
        eng.set_measure_callback(
            text_id,
            Some(MeasureBinding {
                callback: mock_text_measure,
                user_ctx: core::ptr::null_mut(),
            }),
        );
        eng.append_child(row_id, text_id);
    }

    // Initial layout in 320x640 viewport
    eng.compute_layout(1, 320.0, 640.0);

    // Trigger repeated row relayouts (changing row padding/gap without mutating text content)
    // so Taffy must re-measure flex-grow text leaves -> MeasureCache absorbs redundant calls!
    for step in 0..4 {
        let pad = if step % 2 == 0 { 0.0 } else { 4.0 };
        for &rid in &row_ids {
            eng.set_edge_f32(rid, PROP_PADDING, NS_MASON_EDGE_TOP, pad, NS_MASON_UNIT_POINTS);
        }
        eng.compute_layout(1, 320.0, 640.0);
    }

    let stats = eng.get_stats();
    let total = stats.measure_calls + stats.measure_cache_hits;
    assert!(total > 0, "expected measure activity");
    let hit_rate = stats.measure_cache_hits as f64 / total as f64;
    assert!(
        hit_rate > 0.50,
        "expected >50% measure cache hit rate, got {:.1}% (calls={}, hits={})",
        hit_rate * 100.0,
        stats.measure_calls,
        stats.measure_cache_hits
    );
}

#[test]
fn test_sab_ring_buffer_decode_and_layout() {
    // Allocate an aligned @ns-experiment/kernel CommandRingBuffer in memory
    let capacity: u32 = 64;
    let slab_capacity: u32 = 1024;
    let slab_offset: u32 = RING_HEADER_BYTES as u32 + capacity * (RING_SLOT_BYTES as u32);
    let total_bytes = (slab_offset + slab_capacity) as usize;
    let mut words = vec![0u32; (total_bytes + 3) / 4];

    // Initialize header
    words[RING_WORD_MAGIC] = RING_MAGIC;
    words[RING_WORD_VERSION] = RING_VERSION;
    words[RING_WORD_CAPACITY] = capacity;
    words[RING_WORD_SLOT_BYTES] = RING_SLOT_BYTES as u32;
    words[RING_WORD_SLAB_OFFSET] = slab_offset;
    words[RING_WORD_SLAB_CAPACITY] = slab_capacity;

    let mut write_idx: u32 = 0;
    let mut slab_pos: u32 = 0;

    let push = |words: &mut [u32],
                write_idx: &mut u32,
                opcode: u8,
                flags: u8,
                prop_id: u16,
                node_id: u32,
                arg0: u32,
                arg1: u32| {
        let slot_word_base =
            RING_HEADER_WORDS + ((*write_idx & (capacity - 1)) as usize) * RING_SLOT_WORDS;
        words[slot_word_base] =
            (opcode as u32) | ((flags as u32) << 8) | ((prop_id as u32) << 16);
        words[slot_word_base + 1] = node_id;
        words[slot_word_base + 2] = arg0;
        words[slot_word_base + 3] = arg1;
        *write_idx += 1;
    };

    let push_str = |words: &mut [u32],
                    write_idx: &mut u32,
                    slab_pos: &mut u32,
                    opcode: u8,
                    prop_id: u16,
                    node_id: u32,
                    text: &str| {
        let bytes = text.as_bytes();
        let off = *slab_pos;
        let buf_bytes = unsafe {
            core::slice::from_raw_parts_mut(words.as_mut_ptr() as *mut u8, words.len() * 4)
        };
        let dst = (slab_offset + off) as usize;
        buf_bytes[dst..dst + bytes.len()].copy_from_slice(bytes);
        *slab_pos += bytes.len() as u32;
        push(
            words,
            write_idx,
            opcode,
            CMD_FLAG_SLAB_PAYLOAD,
            prop_id,
            node_id,
            off,
            bytes.len() as u32,
        );
    };

    // 1. Create root CSS Grid node via WOP_VIEW + display=Grid + grid-template-columns via OP_LAYOUT_SET_STR
    push(&mut words, &mut write_idx, OP_CREATE_NODE, 0, 0, 1, WOP_VIEW as u32, 0);
    push(&mut words, &mut write_idx, OP_SET_ROOT, 0, 0, 1, 0, 0);
    push(&mut words, &mut write_idx, OP_LAYOUT_SET_I32, 0, PROP_DISPLAY, 1, 3, 0); // Grid
    push(&mut words, &mut write_idx, OP_LAYOUT_SET_F32, 0, PROP_WIDTH, 1, 300.0f32.to_bits(), NS_MASON_UNIT_POINTS);
    push(&mut words, &mut write_idx, OP_LAYOUT_SET_F32, 0, PROP_HEIGHT, 1, 100.0f32.to_bits(), NS_MASON_UNIT_POINTS);
    push_str(&mut words, &mut write_idx, &mut slab_pos, OP_LAYOUT_SET_STR, PROP_GRID_TEMPLATE_COLS, 1, "100px 1fr");

    // 2. Create two children (node 2 painted via HOST_SET_BG_COLOR, node 3 layout-only)
    push(&mut words, &mut write_idx, OP_CREATE_NODE, 0, 0, 2, WOP_VIEW as u32, 0);
    push(&mut words, &mut write_idx, OP_HOST_SET_BG_COLOR, 0, 0, 2, 0xff0000ff, 0);
    push(&mut words, &mut write_idx, OP_APPEND_CHILD, 0, 0, 1, 2, 0);

    push(&mut words, &mut write_idx, OP_CREATE_NODE, 0, 0, 3, WOP_VIEW as u32, 0);
    push(&mut words, &mut write_idx, OP_APPEND_CHILD, 0, 0, 1, 3, 0);

    // Publish write_idx and slab_write_pos
    words[RING_WORD_SLAB_WRITE_POS] = slab_pos;
    words[RING_WORD_WRITE_IDX] = write_idx;

    unsafe {
        let eng = ns_mason_create(32);
        assert!(!eng.is_null());
        assert_eq!(ns_mason_version(), NS_MASON_VERSION);

        let drained = ns_mason_drain_ring(eng, words.as_mut_ptr() as *mut u8, total_bytes);
        assert_eq!(drained, write_idx as i32);

        // Verify ring read_idx caught up and slab was CAS-reset to 0!
        let header = core::slice::from_raw_parts(words.as_ptr() as *const AtomicU32, RING_HEADER_WORDS);
        assert_eq!(header[RING_WORD_READ_IDX].load(Ordering::Acquire), write_idx);
        assert_eq!(header[RING_WORD_SLAB_WRITE_POS].load(Ordering::Acquire), 0);
        assert_eq!(header[RING_WORD_SLAB_RESET_EPOCH].load(Ordering::Acquire), 1);

        let mut out = [NsLayoutRect::default(); 8];
        let dirty = ns_mason_compute_and_collect(eng, 1, 300.0, 100.0, out.as_mut_ptr(), 8);
        assert_eq!(dirty, 3);

        let mut r2 = NsLayoutRect::default();
        let mut r3 = NsLayoutRect::default();
        assert_eq!(ns_mason_get_rect(eng, 2, &mut r2), NS_MASON_OK);
        assert_eq!(ns_mason_get_rect(eng, 3, &mut r3), NS_MASON_OK);

        assert_approx(r2.width, 100.0, "ring grid col 1");
        assert_eq!(r2.flags & NS_MASON_RECT_FLATTENED, 0); // has bgColor -> not flattened
        assert_approx(r3.x, 100.0, "ring grid col 2 x");
        assert_approx(r3.width, 200.0, "ring grid col 2 w");
        assert_ne!(r3.flags & NS_MASON_RECT_FLATTENED, 0); // pure layout-only WOP_VIEW -> flattened!

        ns_mason_destroy(eng);
    }
}

#[test]
fn test_collapsed_container_with_measured_leaf_children_no_panic() {
    let mut eng = MasonEngine::new(16);
    eng.create_node(1, LayoutMode::CssFlex, NS_MASON_NODE_IS_ROOT);
    eng.set_style_i32(1, PROP_FLEX_DIRECTION, 1); // Column
    eng.set_style_f32(1, PROP_WIDTH, 300.0, NS_MASON_UNIT_POINTS);

    // Card container 2 with a custom-measure text leaf child 3 and nested container 4 -> leaf 5
    eng.create_node(2, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
    eng.append_child(1, 2);

    eng.create_node(3, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
    eng.set_measure_callback(
        3,
        Some(MeasureBinding {
            callback: mock_text_measure,
            user_ctx: core::ptr::null_mut(),
        }),
    );
    eng.append_child(2, 3);

    eng.create_node(4, LayoutMode::MobileStack, NS_MASON_NODE_LAYOUT_ONLY);
    eng.append_child(2, 4);

    eng.create_node(5, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
    eng.set_measure_callback(
        5,
        Some(MeasureBinding {
            callback: mock_text_measure,
            user_ctx: core::ptr::null_mut(),
        }),
    );
    eng.append_child(4, 5);

    // Sibling card 6 stays visible
    eng.create_node(6, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
    eng.set_style_f32(6, PROP_HEIGHT, 40.0, NS_MASON_UNIT_POINTS);
    eng.append_child(1, 6);

    // Pass 1: visible
    eng.compute_layout(1, 300.0, 400.0);
    assert!(eng.get_rect(3).unwrap().height > 0.0);
    assert!(eng.get_rect(6).unwrap().y > 0.0);

    // Pass 2: collapse container 2 (leaves 3 & 5 remain non-collapsed!) -> must NOT panic
    eng.set_node_flags(2, NS_MASON_NODE_COLLAPSED, 0);
    eng.compute_layout(1, 300.0, 400.0);
    let r2 = eng.get_rect(2).unwrap();
    let r3 = eng.get_rect(3).unwrap();
    let r5 = eng.get_rect(5).unwrap();
    let r6 = eng.get_rect(6).unwrap();
    assert_approx(r2.width, 0.0, "collapsed container w");
    assert_approx(r2.height, 0.0, "collapsed container h");
    assert_approx(r3.width, 0.0, "hidden leaf 3 w");
    assert_approx(r3.height, 0.0, "hidden leaf 3 h");
    assert_approx(r5.width, 0.0, "hidden nested leaf 5 w");
    assert_approx(r6.y, 0.0, "sibling shifts to y=0");

    // Pass 3: un-collapse container 2 -> restores layout cleanly
    eng.set_node_flags(2, 0, NS_MASON_NODE_COLLAPSED);
    eng.compute_layout(1, 300.0, 400.0);
    assert!(eng.get_rect(3).unwrap().height > 0.0);
    assert!(eng.get_rect(6).unwrap().y > 0.0);
}

#[test]
fn test_sab_ring_op_apply_css_block_and_v21_ffi() {
    use crate::css::visual::NsVisualStyle;

    assert_eq!(NS_MASON_VERSION, 0x0002_0100);
    assert_eq!(core::mem::size_of::<NsVisualStyle>(), 952);

    let capacity: u32 = 32;
    let slab_capacity: u32 = 1024;
    let slab_offset: u32 = RING_HEADER_BYTES as u32 + capacity * (RING_SLOT_BYTES as u32);
    let total_bytes = (slab_offset + slab_capacity) as usize;
    let mut words = vec![0u32; (total_bytes + 3) / 4];

    words[RING_WORD_MAGIC] = RING_MAGIC;
    words[RING_WORD_VERSION] = RING_VERSION;
    words[RING_WORD_CAPACITY] = capacity;
    words[RING_WORD_SLOT_BYTES] = RING_SLOT_BYTES as u32;
    words[RING_WORD_SLAB_OFFSET] = slab_offset;
    words[RING_WORD_SLAB_CAPACITY] = slab_capacity;

    let mut write_idx: u32 = 0;
    let mut slab_pos: u32 = 0;

    let push = |words: &mut [u32], write_idx: &mut u32, op: u8, flags: u8, prop: u16, nid: u32, a0: u32, a1: u32| {
        let base = RING_HEADER_WORDS + ((*write_idx & (capacity - 1)) as usize) * RING_SLOT_WORDS;
        words[base] = (op as u32) | ((flags as u32) << 8) | ((prop as u32) << 16);
        words[base + 1] = nid;
        words[base + 2] = a0;
        words[base + 3] = a1;
        *write_idx += 1;
    };

    let css = "display: flex; width: 20rem; height: 100px; background-color: cornflowerblue; z-index: 42;";
    let css_bytes = css.as_bytes();
    let buf_bytes = unsafe {
        core::slice::from_raw_parts_mut(words.as_mut_ptr() as *mut u8, words.len() * 4)
    };
    buf_bytes[slab_offset as usize..slab_offset as usize + css_bytes.len()].copy_from_slice(css_bytes);
    slab_pos += css_bytes.len() as u32;

    push(&mut words, &mut write_idx, OP_CREATE_NODE, 0, 0, 1, WOP_VIEW as u32, 0);
    push(&mut words, &mut write_idx, OP_SET_ROOT, 0, 0, 1, 0, 0);
    push(&mut words, &mut write_idx, OP_APPLY_CSS_BLOCK, CMD_FLAG_SLAB_PAYLOAD, 0, 1, 0, css_bytes.len() as u32);

    words[RING_WORD_SLAB_WRITE_POS] = slab_pos;
    words[RING_WORD_WRITE_IDX] = write_idx;

    unsafe {
        let eng = ns_mason_create(16);
        assert_eq!(ns_mason_version(), 0x0002_0100);
        assert_eq!(ns_mason_set_viewport_basis(eng, 1280.0, 720.0, 16.0, 1.0), NS_MASON_OK);
        assert_eq!(ns_mason_drain_ring(eng, words.as_mut_ptr() as *mut u8, total_bytes), 3);

        let mut out_rect = NsLayoutRect::default();
        assert_eq!(ns_mason_compute_and_collect(eng, 1, 1280.0, 720.0, &mut out_rect, 1), 1);
        assert_approx(out_rect.width, 320.0, "20rem = 320px via SAB 0x25");
        assert_approx(out_rect.height, 100.0, "height 100px via SAB 0x25");

        let mut vis = NsVisualStyle::default();
        assert_eq!(ns_mason_get_visual_style(eng, 1, &mut vis), NS_MASON_OK);
        assert_eq!(vis.background_color, 0x6495_EDFF);
        assert_eq!(vis.z_index, 42);

        ns_mason_destroy(eng);
    }
}

#[test]
fn test_measure_cache_text_subsumption_and_known_width() {
    static CALLS: AtomicU32 = AtomicU32::new(0);
    extern "C" fn fake_text_measure(
        _ctx: *mut c_void,
        _node_id: NodeId,
        known_w: f32,
        _known_h: f32,
        avail_w: f32,
        _avail_h: f32,
    ) -> NsMeasureSize {
        CALLS.fetch_add(1, Ordering::Relaxed);
        // Unwrapped single-line text is 50x18; wraps to 2 lines (36) if width < 50
        let w = if known_w >= 0.0 {
            known_w
        } else if avail_w >= 0.0 {
            avail_w.min(50.0)
        } else {
            50.0
        };
        let h = if w < 50.0 { 36.0 } else { 18.0 };
        NsMeasureSize { width: w, height: h }
    }

    CALLS.store(0, Ordering::Relaxed);
    let mut eng = MasonEngine::new(16);
    eng.create_node(1, LayoutMode::CssFlex, NS_MASON_NODE_IS_ROOT);
    eng.set_style_i32(1, PROP_FLEX_DIRECTION, 1); // Column
    eng.set_style_i32(1, PROP_ALIGN_ITEMS, 0); // Stretch
    eng.set_style_f32(1, PROP_WIDTH, 100.0, NS_MASON_UNIT_POINTS);

    // Text leaf: `avail_h = MinContent` is subsumed by `MaxContent`, cutting calls from 3 -> <=2
    eng.create_node(
        2,
        LayoutMode::CssBlock,
        NS_MASON_NODE_HAS_PAINT | NS_MASON_NODE_CUSTOM_MEASURE | NS_MASON_NODE_TEXT_MEASURE,
    );
    eng.append_child(1, 2);
    eng.set_measure_callback(
        0,
        Some(MeasureBinding {
            callback: fake_text_measure,
            user_ctx: core::ptr::null_mut(),
        }),
    );

    let mut rects = [NsLayoutRect::default(); 4];
    let dirty = eng.compute_and_collect(1, 100.0, 200.0, Some(&mut rects));
    assert_eq!(dirty, 2);
    let r2 = eng.get_rect(2).unwrap();
    assert_approx(r2.width, 100.0, "stretched text width");
    assert_approx(r2.height, 18.0, "single-line text height");
    assert!(
        CALLS.load(Ordering::Relaxed) <= 2,
        "expected <= 2 measure calls (MinContent subsumed), got {}",
        CALLS.load(Ordering::Relaxed)
    );
}

#[test]
fn test_drain_android_batch_single_call() {
    let mut ops: Vec<i32> = Vec::new();
    let mut slab: Vec<u8> = Vec::new();
    let mut push_op = |tag: i32, a0: i32, a1: i32, a2: i32, a3: i32, a4: i32| {
        ops.extend_from_slice(&[tag, a0, a1, a2, a3, a4]);
    };

    // Node 1: root flex container (BACKEND_MASON = 2)
    push_op(1, 1, WOP_VIEW as i32, 2, 0, 0);
    push_op(9, 1, PROP_WIDTH as i32, 300.0f32.to_bits() as i32, NS_MASON_UNIT_POINTS as i32, 0);
    push_op(11, 1, PROP_PADDING as i32, 10.0f32.to_bits() as i32, 0x0f, 0);
    push_op(14, 1, 0, 0, 0, 0); // SET_ROOT

    // Node 2: non-mason standard node (backend=1) -> must be ignored cleanly!
    push_op(1, 2, WOP_VIEW as i32, 1, 0, 0);

    // Node 3: painted child with CSS block
    push_op(1, 3, WOP_VIEW as i32, 2, 0, 0);
    let css = b"height: 40px; background-color: #112233; border-radius: 8px";
    let css_off = slab.len() as i32;
    slab.extend_from_slice(css);
    push_op(17, 3, css_off, css.len() as i32, 0, 0); // APPLY_CSS_BLOCK
    push_op(3, 1, 3, -1, 0, 0); // ATTACH_CHILD

    unsafe {
        let eng = ns_mason_create(16);
        let mut dirty_vis = [0u32; 16];
        let mut dirty_vis_count = 0u32;
        let processed = ns_mason_drain_android_batch(
            eng,
            ops.as_ptr(),
            (ops.len() / 6) as u32,
            slab.as_ptr(),
            slab.len() as u32,
            2,
            dirty_vis.as_mut_ptr(),
            dirty_vis.len() as u32,
            &mut dirty_vis_count,
        );
        assert!(processed >= 6);
        assert_eq!(dirty_vis_count, 1);
        assert_eq!(dirty_vis[0], 3);

        let mut out_rects = [NsLayoutRect::default(); 8];
        let dirty = ns_mason_compute_and_collect(eng, 1, 300.0, 400.0, out_rects.as_mut_ptr(), 8);
        assert_eq!(dirty, 2); // root (1) + child (3); standard node (2) ignored

        let mut r3 = NsLayoutRect::default();
        assert_eq!(ns_mason_get_rect(eng, 3, &mut r3), NS_MASON_OK);
        assert_approx(r3.x, 10.0, "batch child x");
        assert_approx(r3.y, 10.0, "batch child y");
        assert_approx(r3.width, 280.0, "batch child w");
        assert_approx(r3.height, 40.0, "batch child h");
        assert_eq!(r3.flags & NS_MASON_RECT_FLATTENED, 0, "painted child must not be flattened");

        ns_mason_destroy(eng);
    }
}

#[test]
fn test_physical_px_rounding_preserves_exact_text_width_at_fractional_dpi() {
    let mut eng = MasonEngine::new(16);
    let density = 2.625_f32; // Pixel 7 density (1080px / 2.625 = 411.42856dp)
    let vp_w_dp = 1080.0_f32 / density;
    let vp_h_dp = 2400.0_f32 / density;
    eng.set_viewport_basis(vp_w_dp, vp_h_dp, 16.0, density);

    eng.create_node(1, LayoutMode::CssFlex, NS_MASON_NODE_IS_ROOT | NS_MASON_NODE_HAS_PAINT);
    eng.set_style_i32(1, PROP_FLEX_DIRECTION, 1); // Column
    eng.set_style_f32(1, PROP_WIDTH, 100.0, NS_MASON_UNIT_PERCENT);

    // Layout-only padded container (12dp all around -> inner width = 387.42856dp = 1017px)
    eng.create_node(2, LayoutMode::CssFlex, NS_MASON_NODE_LAYOUT_ONLY);
    eng.set_style_i32(2, PROP_FLEX_DIRECTION, 1); // Column
    eng.set_edge_f32(2, PROP_PADDING, 0x0f, 12.0, NS_MASON_UNIT_POINTS);
    eng.append_child(1, 2);

    // Text leaf measured in exact physical px
    eng.create_node(
        3,
        LayoutMode::CssBlock,
        NS_MASON_NODE_HAS_PAINT | NS_MASON_NODE_CUSTOM_MEASURE | NS_MASON_NODE_TEXT_MEASURE,
    );
    eng.append_child(2, 3);

    extern "C" fn px_exact_measure(
        _ctx: *mut c_void,
        _node_id: NodeId,
        known_w: f32,
        _known_h: f32,
        avail_w: f32,
        _avail_h: f32,
    ) -> NsMeasureSize {
        let d = 2.625_f32;
        let w_dp = if known_w >= 0.0 { known_w } else { avail_w };
        let w_px = (w_dp * d).round();
        NsMeasureSize {
            width: w_px / d,
            height: 158.0 / d,
        }
    }
    eng.set_measure_callback(
        3,
        Some(MeasureBinding {
            callback: px_exact_measure,
            user_ctx: core::ptr::null_mut(),
        }),
    );

    let mut rects = [NsLayoutRect::default(); 8];
    let dirty = eng.compute_and_collect(1, vp_w_dp, vp_h_dp, Some(&mut rects));
    assert_eq!(dirty, 3);

    let r1 = eng.get_rect(1).unwrap();
    let r3 = eng.get_rect(3).unwrap();
    // Root width snaps cleanly to full 1080 physical px (not truncated 411dp = 1079px)
    assert_eq!((r1.width * density).round() as i32, 1080);
    // Text leaf snaps to exact 1017px (matching measureNode width) and 158px height!
    let l_px = (r3.flat_x * density).round() as i32;
    let r_px = ((r3.flat_x + r3.width) * density).round() as i32;
    let t_px = (r3.flat_y * density).round() as i32;
    let b_px = ((r3.flat_y + r3.height) * density).round() as i32;
    assert_eq!(r_px - l_px, 1017, "text width px must match measureNode (1017px)");
    assert_eq!(b_px - t_px, 158, "text height px must match measureNode (158px)");
}

#[test]
fn test_tree_fanout_m_resize_incremental() {
    let mut eng = MasonEngine::new(1200);
    let density = 2.625_f32;
    let vp_w_dp = 1080.0_f32 / density;
    let vp_h_dp = 2400.0_f32 / density;
    eng.set_viewport_basis(vp_w_dp, vp_h_dp, 16.0, density);

    let mut next_id: u32 = 1;
    fn make_view(eng: &mut MasonEngine, next_id: &mut u32, flags: u32) -> u32 {
        let id = *next_id;
        *next_id += 1;
        eng.create_node(id, LayoutMode::CssFlex, flags);
        eng.set_style_i32(id, PROP_BOX_SIZING, 0);
        eng.set_style_i32(id, PROP_FLEX_DIRECTION, 1); // Column
        eng.set_style_i32(id, PROP_ALIGN_ITEMS, 0); // Stretch
        id
    }

    // Shell: root -> scroll -> outer -> frame -> [treeRoot, sentinel]
    let root = make_view(&mut eng, &mut next_id, NS_MASON_NODE_IS_ROOT | NS_MASON_NODE_HAS_PAINT);
    eng.set_style_f32(root, PROP_WIDTH, 100.0, NS_MASON_UNIT_PERCENT);
    eng.set_style_f32(root, PROP_HEIGHT, 100.0, NS_MASON_UNIT_PERCENT);

    let scroll = make_view(&mut eng, &mut next_id, NS_MASON_NODE_HAS_PAINT | NS_MASON_NODE_CLIPS);
    eng.set_style_f32(scroll, PROP_FLEX_GROW, 1.0, NS_MASON_UNIT_POINTS);
    eng.set_style_f32(scroll, PROP_FLEX_SHRINK, 1.0, NS_MASON_UNIT_POINTS);
    eng.set_style_f32(scroll, PROP_FLEX_BASIS, 0.0, NS_MASON_UNIT_POINTS);
    eng.set_style_f32(scroll, PROP_MIN_HEIGHT, 0.0, NS_MASON_UNIT_POINTS);
    eng.set_style_i32(scroll, PROP_OVERFLOW_X, 2);
    eng.set_style_i32(scroll, PROP_OVERFLOW_Y, 3);
    eng.append_child(root, scroll);

    let outer = make_view(&mut eng, &mut next_id, NS_MASON_NODE_LAYOUT_ONLY);
    eng.set_style_f32(outer, PROP_WIDTH, 100.0, NS_MASON_UNIT_PERCENT);
    eng.set_style_f32(outer, PROP_FLEX_SHRINK, 0.0, NS_MASON_UNIT_POINTS);
    eng.set_style_i32(outer, PROP_ALIGN_ITEMS, 1); // FlexStart
    eng.append_child(scroll, outer);

    let frame = make_view(&mut eng, &mut next_id, NS_MASON_NODE_LAYOUT_ONLY);
    eng.set_style_f32(frame, PROP_WIDTH, 100.0, NS_MASON_UNIT_PERCENT);
    eng.set_style_f32(frame, PROP_FLEX_SHRINK, 0.0, NS_MASON_UNIT_POINTS);
    eng.append_child(outer, frame);

    fn build_tree(eng: &mut MasonEngine, next_id: &mut u32, depth: u32, max_depth: u32, in_row: bool) -> u32 {
        let id = *next_id;
        *next_id += 1;
        eng.create_node(id, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.set_style_i32(id, PROP_BOX_SIZING, 0);
        eng.set_style_i32(id, PROP_FLEX_DIRECTION, 1);
        eng.set_style_i32(id, PROP_ALIGN_ITEMS, 0);
        if in_row {
            eng.set_style_f32(id, PROP_FLEX_GROW, 1.0, NS_MASON_UNIT_POINTS);
            eng.set_style_f32(id, PROP_FLEX_SHRINK, 1.0, NS_MASON_UNIT_POINTS);
            eng.set_style_f32(id, PROP_FLEX_BASIS, 0.0, NS_MASON_UNIT_POINTS);
            eng.set_style_f32(id, PROP_MIN_WIDTH, 0.0, NS_MASON_UNIT_POINTS);
        }
        if depth == max_depth {
            eng.set_style_f32(id, PROP_HEIGHT, 12.0, NS_MASON_UNIT_POINTS);
            return id;
        }
        eng.set_edge_f32(id, PROP_PADDING, 0x0f, 1.0, NS_MASON_UNIT_POINTS);
        eng.set_edge_f32(id, PROP_BORDER, 0x0f, 1.0, NS_MASON_UNIT_POINTS);
        let is_row = depth % 2 == 0;
        if is_row {
            eng.set_style_i32(id, PROP_FLEX_DIRECTION, 0); // Row
        }
        for _ in 0..3 {
            let c = build_tree(eng, next_id, depth + 1, max_depth, is_row);
            eng.append_child(id, c);
        }
        id
    }

    let tree_root = build_tree(&mut eng, &mut next_id, 0, 6, false);
    eng.append_child(frame, tree_root);
    let sentinel = make_view(&mut eng, &mut next_id, NS_MASON_NODE_HAS_PAINT);
    eng.set_style_f32(sentinel, PROP_HEIGHT, 1.0, NS_MASON_UNIT_POINTS);
    eng.set_style_f32(sentinel, PROP_FLEX_SHRINK, 0.0, NS_MASON_UNIT_POINTS);
    eng.append_child(frame, sentinel);

    let mut rects = vec![NsLayoutRect::default(); 2048];
    eng.dbg_calls = 0; eng.dbg_cache_hits = 0; eng.dbg_compute_size_misses = 0; eng.dbg_perform_layout_misses = 0;
    let d1 = eng.compute_and_collect(root, vp_w_dp, vp_h_dp, Some(&mut rects));
    let st1 = eng.get_stats();
    let m_dbg = (eng.dbg_calls, eng.dbg_cache_hits, eng.dbg_compute_size_misses, eng.dbg_perform_layout_misses);
    let w_before = eng.get_rect(frame).unwrap().width;
    assert_eq!((w_before * density).round() as i32, 1080);

    eng.set_style_f32(frame, PROP_WIDTH, 80.0, NS_MASON_UNIT_PERCENT);
    eng.dbg_calls = 0; eng.dbg_cache_hits = 0; eng.dbg_compute_size_misses = 0; eng.dbg_perform_layout_misses = 0;
    let d2 = eng.compute_and_collect(root, vp_w_dp, vp_h_dp, Some(&mut rects));
    let st2 = eng.get_stats();
    let s_dbg = (eng.dbg_calls, eng.dbg_cache_hits, eng.dbg_compute_size_misses, eng.dbg_perform_layout_misses);
    let w_shrink = eng.get_rect(frame).unwrap().width;
    assert_eq!((w_shrink * density).round() as i32, 864);

    eng.set_style_f32(frame, PROP_WIDTH, 100.0, NS_MASON_UNIT_PERCENT);
    eng.dbg_calls = 0; eng.dbg_cache_hits = 0; eng.dbg_compute_size_misses = 0; eng.dbg_perform_layout_misses = 0;
    let d3 = eng.compute_and_collect(root, vp_w_dp, vp_h_dp, Some(&mut rects));
    let st3 = eng.get_stats();
    let g_dbg = (eng.dbg_calls, eng.dbg_cache_hits, eng.dbg_compute_size_misses, eng.dbg_perform_layout_misses);
    let w_grow = eng.get_rect(frame).unwrap().width;
    assert_eq!((w_grow * density).round() as i32, 1080);

    assert_eq!(d1, 1098);
    assert_eq!(d2, 1095);
    assert_eq!(d3, 1095);
    // Guard against Taffy 1-way cache slot thrashing (was 18,810 shrink / 9,008 grow misses!)
    assert!(
        s_dbg.2 < 4000,
        "shrink ComputeSize misses regressed (expected < 4000, got {})",
        s_dbg.2
    );
    assert!(
        g_dbg.2 < 100,
        "grow ComputeSize misses regressed (expected < 100, got {})",
        g_dbg.2
    );
    let _ = (st1, st2, st3, m_dbg);
}
