//! `ns-mason-core`: Pure headless Rust + Taffy layout engine for NativeScript.
//!
//! Unifies first-class Web CSS Layout (Flexbox, Grid, Block, Absolute/Relative, AspectRatio, Gap)
//! and NativeScript Mobile Layouts (Stack, Dock, Wrap, Absolute, MobileGrid) in a single tree
//! with zero wrapper boxes, view flattening, incremental dirty-rect diffing, 2-slot quantized
//! measurement caching, and zero-copy `@ns-experiment/kernel` SharedArrayBuffer ring consumption.

pub mod css;
pub mod engine;
pub mod ffi;
pub mod flatten;
pub mod grid_parser;
pub mod measure;
pub mod mobile_layout;
pub mod ring;
pub mod style;
pub mod types;

pub use css::visual::{
    NsBorderSpec, NsClipPath, NsFilterOp, NsGradient, NsGradientStop, NsShadow, NsTextVisual,
    NsTransformVisual, NsVisualStyle,
};
pub use engine::MasonEngine;
pub use types::{
    LayoutMode, NodeId, NsLayoutRect, NsMasonStats, NsMeasureCallback, NsMeasureSize,
    NS_MASON_VERSION,
};

#[cfg(test)]
mod tests {
    use core::ffi::c_void;
    use std::sync::atomic::{AtomicU32, Ordering};

    use crate::engine::MasonEngine;
    use crate::ffi::*;
    use crate::measure::MeasureBinding;
    use crate::ring::*;
    use crate::style::*;
    use crate::types::*;

    fn assert_approx(actual: f32, expected: f32, label: &str) {
        assert!(
            (actual - expected).abs() <= 1.0,
            "{label}: expected {expected}, got {actual}"
        );
    }

    #[test]
    fn test_css_flexbox_row_grow_gap_padding() {
        let mut eng = MasonEngine::new(16);
        assert_eq!(eng.create_node(1, LayoutMode::CssFlex, NS_MASON_NODE_IS_ROOT), NS_MASON_OK);
        assert_eq!(eng.set_style_f32(1, PROP_WIDTH, 400.0, NS_MASON_UNIT_POINTS), NS_MASON_OK);
        assert_eq!(eng.set_style_f32(1, PROP_HEIGHT, 100.0, NS_MASON_UNIT_POINTS), NS_MASON_OK);
        assert_eq!(eng.set_edge_f32(1, PROP_PADDING, 0x0f, 10.0, NS_MASON_UNIT_POINTS), NS_MASON_OK);
        assert_eq!(eng.set_style_f32(1, PROP_COLUMN_GAP, 20.0, NS_MASON_UNIT_POINTS), NS_MASON_OK);

        // Inner width = 400 - 20 = 380, minus 20 gap = 360 -> 1:2 flex grow => 120 and 240
        assert_eq!(eng.create_node(2, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT), NS_MASON_OK);
        assert_eq!(eng.set_style_f32(2, PROP_FLEX_GROW, 1.0, NS_MASON_UNIT_POINTS), NS_MASON_OK);
        assert_eq!(eng.create_node(3, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT), NS_MASON_OK);
        assert_eq!(eng.set_style_f32(3, PROP_FLEX_GROW, 2.0, NS_MASON_UNIT_POINTS), NS_MASON_OK);

        assert_eq!(eng.append_child(1, 2), NS_MASON_OK);
        assert_eq!(eng.append_child(1, 3), NS_MASON_OK);

        let mut rects = [NsLayoutRect::default(); 8];
        let dirty = eng.compute_and_collect(1, 400.0, 100.0, Some(&mut rects));
        assert_eq!(dirty, 3);

        let r2 = eng.get_rect(2).unwrap();
        let r3 = eng.get_rect(3).unwrap();
        assert_approx(r2.x, 10.0, "r2.x");
        assert_approx(r2.y, 10.0, "r2.y");
        assert_approx(r2.width, 120.0, "r2.w");
        assert_approx(r2.height, 80.0, "r2.h");
        assert_approx(r3.x, 150.0, "r3.x");
        assert_approx(r3.width, 240.0, "r3.w");
    }

    #[test]
    fn test_css_grid_fr_repeat_minmax_span_auto_placement() {
        let mut eng = MasonEngine::new(32);
        eng.create_node(1, LayoutMode::CssGrid, NS_MASON_NODE_IS_ROOT);
        eng.set_style_f32(1, PROP_WIDTH, 620.0, NS_MASON_UNIT_POINTS);
        eng.set_style_f32(1, PROP_HEIGHT, 310.0, NS_MASON_UNIT_POINTS);
        eng.set_style_f32(1, PROP_GAP, 10.0, NS_MASON_UNIT_POINTS);
        // 3 columns: 100px, minmax(100px, 1fr), 2fr -> available after 20px gap = 600 -> 100 + 500 -> 1fr=166.67, 2fr=333.33
        // Let's use repeat(3, 1fr) for clean exact math: (620 - 20) / 3 = 200px each!
        assert_eq!(
            eng.set_style_str(1, PROP_GRID_TEMPLATE_COLS, "repeat(3, minmax(100px, 1fr))"),
            NS_MASON_OK
        );
        assert_eq!(
            eng.set_style_str(1, PROP_GRID_TEMPLATE_ROWS, "100px 1fr"),
            NS_MASON_OK
        );

        // Child 2: spans 2 columns in row 1 -> width = 200 + 10 + 200 = 410, height = 100
        eng.create_node(2, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        assert_eq!(eng.set_style_str(2, PROP_GRID_COLUMN, "1 / span 2"), NS_MASON_OK);
        eng.append_child(1, 2);

        // Child 3: auto-placed into col 3, row 1 -> x = 420, w = 200, h = 100
        eng.create_node(3, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.append_child(1, 3);

        // Child 4: auto-placed into col 1, row 2 -> x = 0, y = 110, w = 200, h = 200
        eng.create_node(4, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.append_child(1, 4);

        // Child 5: explicit col 2 / 4, row 2 -> x = 210, y = 110, w = 410, h = 200
        eng.create_node(5, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        assert_eq!(eng.set_style_str(5, PROP_GRID_COLUMN, "2 / 4"), NS_MASON_OK);
        assert_eq!(eng.set_style_str(5, PROP_GRID_ROW_SHORTHAND, "2"), NS_MASON_OK);
        eng.append_child(1, 5);

        let dirty = eng.compute_and_collect(1, 620.0, 310.0, None);
        assert_eq!(dirty, 5);

        let r2 = eng.get_rect(2).unwrap();
        let r3 = eng.get_rect(3).unwrap();
        let r4 = eng.get_rect(4).unwrap();
        let r5 = eng.get_rect(5).unwrap();

        assert_approx(r2.x, 0.0, "grid r2.x");
        assert_approx(r2.width, 410.0, "grid r2.w");
        assert_approx(r2.height, 100.0, "grid r2.h");

        assert_approx(r3.x, 420.0, "grid r3.x");
        assert_approx(r3.width, 200.0, "grid r3.w");
        assert_approx(r3.height, 100.0, "grid r3.h");

        assert_approx(r4.x, 0.0, "grid r4.x");
        assert_approx(r4.y, 110.0, "grid r4.y");
        assert_approx(r4.width, 200.0, "grid r4.w");
        assert_approx(r4.height, 200.0, "grid r4.h");

        assert_approx(r5.x, 210.0, "grid r5.x");
        assert_approx(r5.y, 110.0, "grid r5.y");
        assert_approx(r5.width, 410.0, "grid r5.w");
        assert_approx(r5.height, 200.0, "grid r5.h");
    }

    #[test]
    fn test_css_block_position_absolute_and_aspect_ratio() {
        let mut eng = MasonEngine::new(16);
        eng.create_node(1, LayoutMode::CssBlock, NS_MASON_NODE_IS_ROOT);
        eng.set_style_f32(1, PROP_WIDTH, 300.0, NS_MASON_UNIT_POINTS);
        eng.set_style_f32(1, PROP_HEIGHT, 400.0, NS_MASON_UNIT_POINTS);

        // Block child 2 with aspect_ratio = 2.0 and width = 200 -> height = 100
        eng.create_node(2, LayoutMode::CssBlock, NS_MASON_NODE_HAS_PAINT);
        eng.set_style_f32(2, PROP_WIDTH, 200.0, NS_MASON_UNIT_POINTS);
        eng.set_style_f32(2, PROP_ASPECT_RATIO, 2.0, NS_MASON_UNIT_POINTS);
        eng.append_child(1, 2);

        // Block child 3 stacks below child 2 at y = 100
        eng.create_node(3, LayoutMode::CssBlock, NS_MASON_NODE_HAS_PAINT);
        eng.set_style_f32(3, PROP_HEIGHT, 50.0, NS_MASON_UNIT_POINTS);
        eng.append_child(1, 3);

        // Absolute positioned child 4 at right: 20, bottom: 30, size 60x40 -> x=220, y=330
        eng.create_node(4, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.set_style_i32(4, PROP_POSITION_TYPE, 1); // Absolute
        eng.set_style_f32(4, PROP_WIDTH, 60.0, NS_MASON_UNIT_POINTS);
        eng.set_style_f32(4, PROP_HEIGHT, 40.0, NS_MASON_UNIT_POINTS);
        eng.set_edge_f32(4, PROP_INSET, NS_MASON_EDGE_RIGHT, 20.0, NS_MASON_UNIT_POINTS);
        eng.set_edge_f32(4, PROP_INSET, NS_MASON_EDGE_BOTTOM, 30.0, NS_MASON_UNIT_POINTS);
        eng.append_child(1, 4);

        eng.compute_layout(1, 300.0, 400.0);

        let r2 = eng.get_rect(2).unwrap();
        let r3 = eng.get_rect(3).unwrap();
        let r4 = eng.get_rect(4).unwrap();

        assert_approx(r2.width, 200.0, "block aspect w");
        assert_approx(r2.height, 100.0, "block aspect h");
        assert_approx(r3.y, 100.0, "block flow y");
        assert_approx(r3.width, 300.0, "block full width");
        assert_approx(r4.x, 220.0, "abs x");
        assert_approx(r4.y, 330.0, "abs y");
        assert_approx(r4.width, 60.0, "abs w");
        assert_approx(r4.height, 40.0, "abs h");
    }

    #[test]
    fn test_hybrid_mobile_inside_css_grid_and_css_grid_inside_mobile_stack() {
        let mut eng = MasonEngine::new(32);

        // Root: MobileStack (vertical) 400x500
        eng.create_node(1, LayoutMode::MobileStack, NS_MASON_NODE_IS_ROOT);
        eng.set_style_f32(1, PROP_WIDTH, 400.0, NS_MASON_UNIT_POINTS);
        eng.set_style_f32(1, PROP_HEIGHT, 500.0, NS_MASON_UNIT_POINTS);
        eng.set_style_f32(1, PROP_ROW_GAP, 10.0, NS_MASON_UNIT_POINTS);

        // Child 2: Header box (height 60)
        eng.create_node(2, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.set_style_f32(2, PROP_HEIGHT, 60.0, NS_MASON_UNIT_POINTS);
        eng.append_child(1, 2);

        // Child 3: CSS Grid inside MobileStack! 2 equal columns, height 200
        eng.create_node(3, LayoutMode::CssGrid, NS_MASON_NODE_HAS_PAINT);
        eng.set_style_f32(3, PROP_HEIGHT, 200.0, NS_MASON_UNIT_POINTS);
        eng.set_style_str(3, PROP_GRID_TEMPLATE_COLS, "1fr 1fr");
        eng.set_style_str(3, PROP_GRID_TEMPLATE_ROWS, "1fr");
        eng.append_child(1, 3);

        // Child 4 (inside CSS Grid col 1): MobileDock!
        eng.create_node(4, LayoutMode::MobileDock, NS_MASON_NODE_HAS_PAINT);
        eng.append_child(3, 4);

        // Dock children: Top bar (height 40) + Stretched body (remaining 160)
        eng.create_node(5, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.set_style_i32(5, PROP_DOCK, 1); // Top
        eng.set_style_f32(5, PROP_HEIGHT, 40.0, NS_MASON_UNIT_POINTS);
        eng.append_child(4, 5);

        eng.create_node(6, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.append_child(4, 6);

        // Child 7 (inside CSS Grid col 2): MobileWrap with 90x40 items -> 2 per row in 200px col!
        eng.create_node(7, LayoutMode::MobileWrap, NS_MASON_NODE_HAS_PAINT);
        eng.set_style_f32(7, PROP_WRAP_ITEM_WIDTH, 90.0, NS_MASON_UNIT_POINTS);
        eng.set_style_f32(7, PROP_WRAP_ITEM_HEIGHT, 40.0, NS_MASON_UNIT_POINTS);
        eng.append_child(3, 7);

        for cid in 8..=10 {
            eng.create_node(cid, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
            eng.append_child(7, cid);
        }

        // Child 11 (inside MobileStack below CSS Grid): MobileGrid ("auto, *, 2*")
        eng.create_node(11, LayoutMode::MobileGrid, NS_MASON_NODE_HAS_PAINT);
        eng.set_style_f32(11, PROP_HEIGHT, 100.0, NS_MASON_UNIT_POINTS);
        eng.set_style_str(11, PROP_GRID_TEMPLATE_COLS, "100, *, 2*");
        eng.set_style_str(11, PROP_GRID_TEMPLATE_ROWS, "*");
        eng.append_child(1, 11);

        eng.create_node(12, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.set_style_i32(12, PROP_GRID_COL, 0);
        eng.append_child(11, 12);

        eng.create_node(13, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.set_style_i32(13, PROP_GRID_COL, 1);
        eng.append_child(11, 13);

        eng.create_node(14, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.set_style_i32(14, PROP_GRID_COL, 2);
        eng.append_child(11, 14);

        eng.compute_layout(1, 400.0, 500.0);

        // Verify CSS Grid inside MobileStack
        let r3 = eng.get_rect(3).unwrap();
        assert_approx(r3.y, 70.0, "css grid y below header+gap");
        assert_approx(r3.width, 400.0, "css grid stretched width");
        assert_approx(r3.height, 200.0, "css grid height");

        // Verify MobileDock inside CSS Grid col 1
        let r5 = eng.get_rect(5).unwrap();
        let r6 = eng.get_rect(6).unwrap();
        assert_approx(r5.height, 40.0, "dock top h");
        assert_approx(r5.width, 200.0, "dock top w");
        assert_approx(r6.y, 40.0, "dock body y");
        assert_approx(r6.height, 160.0, "dock body stretched h");
        assert_approx(r6.width, 200.0, "dock body w");

        // Verify MobileWrap inside CSS Grid col 2 (items 8, 9 on row 1; item 10 wraps to row 2)
        let r8 = eng.get_rect(8).unwrap();
        let r9 = eng.get_rect(9).unwrap();
        let r10 = eng.get_rect(10).unwrap();
        assert_approx(r8.x, 0.0, "wrap item 0 x");
        assert_approx(r9.x, 90.0, "wrap item 1 x");
        assert_approx(r10.x, 0.0, "wrap item 2 wrapped x");
        assert_approx(r10.y, 40.0, "wrap item 2 wrapped y");

        // Verify MobileGrid below CSS Grid: 100 + 100(*) + 200(2*) = 400
        let r11 = eng.get_rect(11).unwrap();
        let r12 = eng.get_rect(12).unwrap();
        let r13 = eng.get_rect(13).unwrap();
        let r14 = eng.get_rect(14).unwrap();
        assert_approx(r11.y, 280.0, "mobile grid y");
        assert_approx(r12.width, 100.0, "mobile grid col 0");
        assert_approx(r13.x, 100.0, "mobile grid col 1 x");
        assert_approx(r13.width, 100.0, "mobile grid col 1 w");
        assert_approx(r14.x, 200.0, "mobile grid col 2 x");
        assert_approx(r14.width, 200.0, "mobile grid col 2 w");
    }

    #[test]
    fn test_view_flattening_and_incremental_dirty_rects() {
        let mut eng = MasonEngine::new(16);
        // Root (1): painted/root
        eng.create_node(1, LayoutMode::CssFlex, NS_MASON_NODE_IS_ROOT | NS_MASON_NODE_HAS_PAINT);
        eng.set_style_f32(1, PROP_WIDTH, 400.0, NS_MASON_UNIT_POINTS);
        eng.set_style_f32(1, PROP_HEIGHT, 300.0, NS_MASON_UNIT_POINTS);
        eng.set_edge_f32(1, PROP_PADDING, 0x0f, 16.0, NS_MASON_UNIT_POINTS);

        // Node 2: pure layout-only container (flattened!)
        eng.create_node(2, LayoutMode::CssFlex, NS_MASON_NODE_LAYOUT_ONLY);
        eng.set_style_f32(2, PROP_WIDTH, 200.0, NS_MASON_UNIT_POINTS);
        eng.set_style_f32(2, PROP_HEIGHT, 100.0, NS_MASON_UNIT_POINTS);
        eng.set_edge_f32(2, PROP_PADDING, 0x0f, 10.0, NS_MASON_UNIT_POINTS);
        eng.append_child(1, 2);

        // Node 3: nested pure layout-only container (also flattened!)
        eng.create_node(3, LayoutMode::CssFlex, NS_MASON_NODE_LAYOUT_ONLY);
        eng.set_style_f32(3, PROP_WIDTH, 150.0, NS_MASON_UNIT_POINTS);
        eng.set_style_f32(3, PROP_HEIGHT, 60.0, NS_MASON_UNIT_POINTS);
        eng.set_edge_f32(3, PROP_MARGIN, NS_MASON_EDGE_LEFT | NS_MASON_EDGE_TOP, 5.0, NS_MASON_UNIT_POINTS);
        eng.append_child(2, 3);

        // Node 4: painted leaf inside node 3 -> flat_parent should be 1 (root!),
        // flat_x = 16 (pad 1) + 10 (pad 2) + 5 (margin 3) + 4 (margin 4) = 35
        eng.create_node(4, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.set_style_f32(4, PROP_WIDTH, 80.0, NS_MASON_UNIT_POINTS);
        eng.set_style_f32(4, PROP_HEIGHT, 30.0, NS_MASON_UNIT_POINTS);
        eng.set_edge_f32(4, PROP_MARGIN, NS_MASON_EDGE_LEFT | NS_MASON_EDGE_TOP, 4.0, NS_MASON_UNIT_POINTS);
        eng.append_child(3, 4);

        // Node 5: sibling painted box (untouched on second frame)
        eng.create_node(5, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.set_style_f32(5, PROP_WIDTH, 50.0, NS_MASON_UNIT_POINTS);
        eng.set_style_f32(5, PROP_HEIGHT, 50.0, NS_MASON_UNIT_POINTS);
        eng.append_child(1, 5);

        let mut buf = [NsLayoutRect::default(); 16];
        let count1 = eng.compute_and_collect(1, 400.0, 300.0, Some(&mut buf));
        assert_eq!(count1, 5);

        let stats = eng.get_stats();
        assert_eq!(stats.flattened_nodes, 2);

        let r2 = eng.get_rect(2).unwrap();
        let r4 = eng.get_rect(4).unwrap();
        assert_ne!(r2.flags & NS_MASON_RECT_FLATTENED, 0);
        assert_eq!(r4.flags & NS_MASON_RECT_FLATTENED, 0);
        assert_eq!(r4.flat_parent_id, 1);
        assert_approx(r4.flat_x, 35.0, "flat_x through 2 flattened wrappers");
        assert_approx(r4.flat_y, 35.0, "flat_y through 2 flattened wrappers");

        // Second frame with no changes -> 0 dirty rects!
        let count2 = eng.compute_and_collect(1, 400.0, 300.0, Some(&mut buf));
        assert_eq!(count2, 0);

        // Mutate ONLY node 4's height -> ONLY node 4 changes rect!
        eng.set_style_f32(4, PROP_HEIGHT, 42.0, NS_MASON_UNIT_POINTS);
        let count3 = eng.compute_and_collect(1, 400.0, 300.0, Some(&mut buf));
        assert_eq!(count3, 1);
        assert_eq!(buf[0].node_id, 4);
        assert_approx(buf[0].height, 42.0, "incremental dirty rect h");
    }

    #[test]
    fn test_compute_and_collect_overflow_retry_preserves_all_dirty_rects() {
        let mut eng = MasonEngine::new(16);
        eng.create_node(1, LayoutMode::CssFlex, NS_MASON_NODE_IS_ROOT | NS_MASON_NODE_HAS_PAINT);
        eng.set_style_i32(1, PROP_FLEX_DIRECTION, 1); // Column
        eng.set_style_f32(1, PROP_WIDTH, 200.0, NS_MASON_UNIT_POINTS);
        for id in 2..=6 {
            eng.create_node(id, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
            eng.set_style_f32(id, PROP_HEIGHT, 20.0, NS_MASON_UNIT_POINTS);
            eng.append_child(1, id);
        }

        // First call with an undersized buffer (cap=2 < 6 dirty nodes) must NOT commit snapshots
        let mut small = [NsLayoutRect::default(); 2];
        let needed = eng.compute_and_collect(1, 200.0, 400.0, Some(&mut small));
        assert_eq!(needed, 6);

        // Retry with full capacity must still return ALL 6 dirty nodes (including the first 2!)
        let mut full = [NsLayoutRect::default(); 8];
        let collected = eng.compute_and_collect(1, 200.0, 400.0, Some(&mut full));
        assert_eq!(collected, 6);

        // Subsequent unchanged pass must now report 0 dirty rects
        let steady = eng.compute_and_collect(1, 200.0, 400.0, Some(&mut full));
        assert_eq!(steady, 0);
    }

    extern "C" fn mock_text_measure(
        _ctx: *mut c_void,
        node_id: NodeId,
        known_w: f32,
        known_h: f32,
        avail_w: f32,
        _avail_h: f32,
    ) -> NsMeasureSize {
        let char_count = 20.0 + (node_id % 5) as f32 * 4.0;
        let single_line_w = char_count * 8.0;
        let w = if known_w >= 0.0 {
            known_w
        } else if avail_w >= 0.0 {
            single_line_w.min(avail_w)
        } else {
            single_line_w
        };
        let lines = if w > 0.0 {
            (single_line_w / w).ceil().max(1.0)
        } else {
            1.0
        };
        let h = if known_h >= 0.0 { known_h } else { lines * 18.0 };
        NsMeasureSize { width: w, height: h }
    }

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
    fn test_mobile_absolute_and_tree_mutations() {
        let mut eng = MasonEngine::new(16);
        eng.create_node(1, LayoutMode::MobileAbsolute, NS_MASON_NODE_IS_ROOT);
        eng.set_style_f32(1, PROP_WIDTH, 300.0, NS_MASON_UNIT_POINTS);
        eng.set_style_f32(1, PROP_HEIGHT, 200.0, NS_MASON_UNIT_POINTS);

        eng.create_node(2, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.set_style_f32(2, PROP_ABS_LEFT, 25.0, NS_MASON_UNIT_POINTS);
        eng.set_style_f32(2, PROP_ABS_TOP, 40.0, NS_MASON_UNIT_POINTS);
        eng.set_style_f32(2, PROP_WIDTH, 80.0, NS_MASON_UNIT_POINTS);
        eng.set_style_f32(2, PROP_HEIGHT, 30.0, NS_MASON_UNIT_POINTS);

        eng.create_node(3, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.set_style_f32(3, PROP_ABS_LEFT, 100.0, NS_MASON_UNIT_POINTS);
        eng.set_style_f32(3, PROP_ABS_TOP, 10.0, NS_MASON_UNIT_POINTS);
        eng.set_style_f32(3, PROP_WIDTH, 50.0, NS_MASON_UNIT_POINTS);
        eng.set_style_f32(3, PROP_HEIGHT, 50.0, NS_MASON_UNIT_POINTS);

        assert_eq!(eng.append_child(1, 3), NS_MASON_OK);
        assert_eq!(eng.insert_before(1, 2, 3), NS_MASON_OK);
        // Cycle detection must reject making parent a child of its descendant
        assert_eq!(eng.append_child(2, 1), NS_MASON_ERR_CYCLE);

        eng.compute_layout(1, 300.0, 200.0);
        let r2 = eng.get_rect(2).unwrap();
        let r3 = eng.get_rect(3).unwrap();
        assert_approx(r2.x, 25.0, "mobile abs x");
        assert_approx(r2.y, 40.0, "mobile abs y");
        assert_approx(r2.width, 80.0, "mobile abs w");
        assert_approx(r3.x, 100.0, "mobile abs 3 x");

        // Remove and destroy node 3, then reuse node ID 3 cleanly
        assert_eq!(eng.remove_child(1, 3), NS_MASON_OK);
        assert_eq!(eng.destroy_node(3), NS_MASON_OK);
        assert_eq!(eng.get_stats().node_count, 2);
        assert_eq!(eng.create_node(3, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT), NS_MASON_OK);
        assert_eq!(eng.get_stats().node_count, 3);
    }

    #[test]
    fn test_grid_parser_css_and_nativescript_syntax() {
        use crate::grid_parser::*;
        use taffy::style::{GridAutoFlow, GridPlacement, TrackSizingFunction};
        use taffy::style_helpers::{TaffyGridLine, TaffyGridSpan};

        let tracks = parse_template_tracks("200px minmax(100px, 1fr) repeat(2, 50%) auto min-content max-content");
        assert_eq!(tracks.len(), 6);
        assert!(matches!(tracks[2], TrackSizingFunction::Repeat(_, _)));

        // NativeScript comma-separated star syntax
        let ns_tracks = parse_template_tracks("auto, *, 2*, 120px");
        assert_eq!(ns_tracks.len(), 4);
        let ns_mobile = parse_mobile_grid_tracks("auto, *, 2*, 120");
        assert_eq!(
            ns_mobile,
            vec![
                MobileGridTrack::Auto,
                MobileGridTrack::Star(1.0),
                MobileGridTrack::Star(2.0),
                MobileGridTrack::Pixel(120.0),
            ]
        );

        let line = parse_grid_line("2 / span 3");
        assert_eq!(line.start, GridPlacement::from_line_index(2));
        assert_eq!(line.end, GridPlacement::from_span(3));

        assert_eq!(parse_grid_auto_flow("column dense"), Some(GridAutoFlow::ColumnDense));
        assert_eq!(parse_grid_auto_flow("row"), Some(GridAutoFlow::Row));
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

    // ========================================================================
    // v2.1.0 W3C CSS Engine Tests
    // ========================================================================

    #[test]
    fn test_css_color_level4_all_formats() {
        use crate::css::color::{parse_css_color, resolve_color, ParsedColor};

        assert_eq!(parse_css_color("transparent"), Some(ParsedColor::Rgba(0x0000_0000)));
        assert_eq!(parse_css_color("currentColor"), Some(ParsedColor::CurrentColor));
        assert_eq!(resolve_color(ParsedColor::CurrentColor, 0x1122_33FF), 0x1122_33FF);

        // Named CSS colors (via csscolorparser)
        assert_eq!(parse_css_color("rebeccapurple"), Some(ParsedColor::Rgba(0x6633_99FF)));
        assert_eq!(parse_css_color("cornflowerblue"), Some(ParsedColor::Rgba(0x6495_EDFF)));
        assert_eq!(parse_css_color("papayawhip"), Some(ParsedColor::Rgba(0xFFEF_D5FF)));

        // Hex (#rgb, #rgba, #rrggbb, #rrggbbaa)
        assert_eq!(parse_css_color("#f0a"), Some(ParsedColor::Rgba(0xFF00_AAFF)));
        assert_eq!(parse_css_color("#11223380"), Some(ParsedColor::Rgba(0x1122_3380)));

        // Legacy & modern rgb/rgba/hsl/hwb
        assert_eq!(parse_css_color("rgb(255, 128, 0)"), Some(ParsedColor::Rgba(0xFF80_00FF)));
        assert_eq!(parse_css_color("rgb(255 0 128 / 50%)"), Some(ParsedColor::Rgba(0xFF00_8080)));
        assert_eq!(parse_css_color("hsl(120deg 100% 50%)"), Some(ParsedColor::Rgba(0x00FF_00FF)));
        assert_eq!(parse_css_color("hwb(0 0% 0%)"), Some(ParsedColor::Rgba(0xFF00_00FF)));

        // CSS Color 4 perceptual spaces: lab(), lch(), oklab(), oklch()
        assert!(matches!(parse_css_color("lab(50% 40 59.5)"), Some(ParsedColor::Rgba(_))));
        assert!(matches!(parse_css_color("lch(52.2% 72.2 50)"), Some(ParsedColor::Rgba(_))));
        assert!(matches!(parse_css_color("oklab(59% 0.1 0.1)"), Some(ParsedColor::Rgba(_))));
        assert!(matches!(parse_css_color("oklch(60% 0.15 50)"), Some(ParsedColor::Rgba(_))));
    }

    #[test]
    fn test_css_units_and_calc_min_max_clamp() {
        use crate::css::calc::{parse_css_length, CssBasis, CssLengthValue};

        let basis = CssBasis {
            vw: 1000.0,
            vh: 500.0,
            root_font_px: 16.0,
            node_font_px: 20.0,
            dpi_scale: 2.0,
        };

        assert_eq!(parse_css_length("24px", &basis), Some(CssLengthValue::Px(24.0)));
        assert_eq!(parse_css_length("24dp", &basis), Some(CssLengthValue::Px(24.0)));
        assert_eq!(parse_css_length("12pt", &basis), Some(CssLengthValue::Px(16.0)));
        assert_eq!(parse_css_length("1in", &basis), Some(CssLengthValue::Px(96.0)));
        assert_eq!(parse_css_length("2rem", &basis), Some(CssLengthValue::Px(32.0)));
        assert_eq!(parse_css_length("1.5em", &basis), Some(CssLengthValue::Px(30.0)));
        assert_eq!(parse_css_length("10vw", &basis), Some(CssLengthValue::Px(100.0)));
        assert_eq!(parse_css_length("20vh", &basis), Some(CssLengthValue::Px(100.0)));
        assert_eq!(parse_css_length("10vmin", &basis), Some(CssLengthValue::Px(50.0)));
        assert_eq!(parse_css_length("10vmax", &basis), Some(CssLengthValue::Px(100.0)));

        // calc() with nested parens, units, and mixed % + px
        assert_eq!(
            parse_css_length("calc((2rem + 8px) * 2 / 4)", &basis),
            Some(CssLengthValue::Px(20.0))
        );
        assert_eq!(
            parse_css_length("calc(50% - 16px)", &basis),
            Some(CssLengthValue::Calc { px: -16.0, pct: 0.5 })
        );
        assert_eq!(
            parse_css_length("min(200px, 10vw, 20rem)", &basis),
            Some(CssLengthValue::Px(100.0))
        );
        assert_eq!(
            parse_css_length("max(50px, 2rem, 80px)", &basis),
            Some(CssLengthValue::Px(80.0))
        );
        assert_eq!(
            parse_css_length("clamp(100px, 15vw, 120px)", &basis),
            Some(CssLengthValue::Px(120.0))
        );
        assert_eq!(
            parse_css_length("clamp(100px, 5vw, 200px)", &basis),
            Some(CssLengthValue::Px(100.0))
        );

        // End-to-end mixed `calc(50% - 10px)` inside a 400px container -> 190px!
        let mut eng = MasonEngine::new(16);
        eng.set_viewport_basis(1000.0, 500.0, 16.0, 1.0);
        eng.create_node(1, LayoutMode::CssFlex, NS_MASON_NODE_IS_ROOT);
        eng.apply_css_block(1, "width: 400px; height: 200px;");
        eng.create_node(2, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.apply_css_block(2, "width: calc(50% - 10px); height: clamp(40px, 2rem, 100px);");
        eng.append_child(1, 2);

        eng.compute_layout(1, 1000.0, 500.0);
        let r2 = eng.get_rect(2).unwrap();
        assert_approx(r2.width, 190.0, "calc(50% - 10px) of 400px");
        assert_approx(r2.height, 40.0, "clamp(40px, 2rem=32px, 100px)");
    }

    #[test]
    fn test_css_logical_properties_ltr_vs_rtl_and_precedence() {
        // LTR: margin-inline-start -> left; border-start-start-radius -> top-left
        let mut eng = MasonEngine::new(16);
        eng.create_node(1, LayoutMode::CssBlock, NS_MASON_NODE_IS_ROOT);
        eng.apply_css_block(1, "width: 300px; height: 200px;");

        eng.create_node(2, LayoutMode::CssBlock, NS_MASON_NODE_HAS_PAINT);
        eng.apply_css_block(
            2,
            "inline-size: 100px; block-size: 50px; margin-left: 5px; margin-inline-start: 25px; border-start-start-radius: 12px;",
        );
        eng.append_child(1, 2);
        eng.compute_layout(1, 300.0, 200.0);

        let r2_ltr = eng.get_rect(2).unwrap();
        assert_approx(r2_ltr.x, 25.0, "LTR last-write-wins margin-inline-start over margin-left");
        assert_approx(r2_ltr.width, 100.0, "inline-size -> width");
        assert_approx(r2_ltr.height, 50.0, "block-size -> height");
        let v2_ltr = eng.get_visual_style(2).unwrap();
        assert_approx(v2_ltr.border.radius_x[0], 12.0, "LTR start-start -> top-left");

        // Switch node 2 to RTL: margin-inline-start now maps to RIGHT, while earlier margin-left=5px still applies on LEFT!
        // And border-start-start-radius now maps to top-right (index 1)!
        eng.set_style_i32(2, PROP_DIRECTION, 1);
        eng.compute_layout(1, 300.0, 200.0);
        let r2_rtl = eng.get_rect(2).unwrap();
        assert_approx(r2_rtl.x, 5.0, "RTL restores physical margin-left=5 while inline-start moves to right");
        let v2_rtl = eng.get_visual_style(2).unwrap();
        assert_eq!(v2_rtl.direction, 1);
        assert_approx(v2_rtl.border.radius_x[1], 12.0, "RTL start-start -> top-right");

        // Physical override after logical wins in LTR:
        eng.create_node(3, LayoutMode::CssBlock, NS_MASON_NODE_HAS_PAINT);
        eng.apply_css_block(
            3,
            "width: 80px; height: 40px; margin-inline-start: 30px; margin-left: 10px;",
        );
        eng.append_child(1, 3);
        eng.compute_layout(1, 300.0, 200.0);
        assert_approx(eng.get_rect(3).unwrap().x, 10.0, "physical margin-left after margin-inline-start wins");
    }

    #[test]
    fn test_css_grid_template_areas_and_auto_fit() {
        let mut eng = MasonEngine::new(16);
        eng.create_node(1, LayoutMode::CssGrid, NS_MASON_NODE_IS_ROOT);
        eng.apply_css_block(
            1,
            r#"
            display: grid;
            width: 600px;
            height: 400px;
            grid-template-columns: 150px 1fr;
            grid-template-rows: 60px 1fr 40px;
            grid-template-areas: "header header" "nav main" "footer footer";
            "#,
        );

        eng.create_node(2, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.apply_css_block(2, "grid-area: header;");
        eng.append_child(1, 2);

        eng.create_node(3, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.apply_css_block(3, "grid-area: nav;");
        eng.append_child(1, 3);

        eng.create_node(4, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.apply_css_block(4, "grid-area: main;");
        eng.append_child(1, 4);

        eng.create_node(5, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.apply_css_block(5, "grid-area: footer;");
        eng.append_child(1, 5);

        eng.compute_layout(1, 600.0, 400.0);

        let rh = eng.get_rect(2).unwrap();
        let rn = eng.get_rect(3).unwrap();
        let rm = eng.get_rect(4).unwrap();
        let rf = eng.get_rect(5).unwrap();

        assert_approx(rh.width, 600.0, "header spans both cols");
        assert_approx(rh.height, 60.0, "header h");
        assert_approx(rn.x, 0.0, "nav x");
        assert_approx(rn.y, 60.0, "nav y");
        assert_approx(rn.width, 150.0, "nav w");
        assert_approx(rn.height, 300.0, "nav h");
        assert_approx(rm.x, 150.0, "main x");
        assert_approx(rm.y, 60.0, "main y");
        assert_approx(rm.width, 450.0, "main w");
        assert_approx(rf.y, 360.0, "footer y");
        assert_approx(rf.width, 600.0, "footer spans both cols");
        assert_approx(rf.height, 40.0, "footer h");
    }

    #[test]
    fn test_position_fixed_and_z_index_paint_order() {
        let mut eng = MasonEngine::new(16);
        eng.create_node(1, LayoutMode::CssFlex, NS_MASON_NODE_IS_ROOT | NS_MASON_NODE_HAS_PAINT);
        eng.apply_css_block(1, "width: 800px; height: 600px; padding: 50px;");

        // Nested wrapper at (50, 50)
        eng.create_node(2, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.apply_css_block(2, "width: 200px; height: 200px; z-index: 10;");
        eng.append_child(1, 2);

        // Fixed FAB deeply nested inside node 2: pinned to viewport bottom-right!
        eng.create_node(3, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.apply_css_block(3, "position: fixed; right: 20px; bottom: 30px; width: 60px; height: 60px;");
        eng.append_child(2, 3);

        // Siblings under root with z-indices to verify stable ascending paint order
        eng.create_node(4, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.apply_css_block(4, "z-index: -1;");
        eng.append_child(1, 4);

        eng.create_node(5, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.apply_css_block(5, "z-index: 0;");
        eng.append_child(1, 5);

        eng.create_node(6, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.apply_css_block(6, "z-index: 10;"); // tie with node 2 -> must come AFTER node 2
        eng.append_child(1, 6);

        eng.compute_layout(1, 800.0, 600.0);

        let r3 = eng.get_rect(3).unwrap();
        assert_eq!(r3.flat_parent_id, 1);
        assert_approx(r3.flat_x, 720.0, "fixed right:20 in 800px viewport");
        assert_approx(r3.flat_y, 510.0, "fixed bottom:30 in 600px viewport");

        let mut order = [0u32; 8];
        let count = eng.get_paint_order(1, Some(&mut order));
        assert_eq!(count, 4);
        assert_eq!(&order[..4], &[4, 5, 2, 6]);
    }

    #[test]
    fn test_css_visual_gradients_shadows_filters_clip_transform_borders_typography() {
        use crate::css::visual::*;

        let mut eng = MasonEngine::new(16);
        eng.set_viewport_basis(1280.0, 720.0, 16.0, 1.0);
        eng.create_node(1, LayoutMode::CssFlex, NS_MASON_NODE_IS_ROOT);

        // Order-independent currentColor + comments + !important
        let css = r#"
            /* hero card */
            background-color: #102030ff !important;
            background-image: linear-gradient(to top right, #ff0000 0%, #00ff00, #0000ff 100%),
                              radial-gradient(circle at 25% 75%, white, black);
            background-clip: padding-box;
            background-size: cover;
            border-top: 2px solid currentColor;
            border-right: 4px dashed #00ff00;
            border-bottom: 3px dotted rebeccapurple;
            border-left: 1px double #ffffff;
            border-radius: 10px 20px / 5px 15px;
            box-shadow: 2px 4px 8px 1px rgba(0, 0, 0, 0.5), inset 0 1px 2px currentColor;
            filter: blur(4px) brightness(120%) hue-rotate(90deg) drop-shadow(2px 3px 5px #000);
            backdrop-filter: blur(12px) saturate(1.5);
            clip-path: inset(10px 20px round 8px);
            transform: translate(10px, 20px) scale(2, 3);
            transform-origin: 25% 75%;
            opacity: 0.85;
            mix-blend-mode: multiply;
            pointer-events: none;
            cursor: pointer;
            object-fit: cover;
            object-position: left bottom;
            list-style: square inside;
            color: #ff8800;
            font-size: 1.5rem;
            font-weight: bold;
            font-style: italic;
            font-stretch: condensed;
            line-height: 1.4;
            letter-spacing: 0.5px;
            word-spacing: 2px;
            text-align: center;
            text-decoration: underline line-through wavy #00aaff 2px;
            text-transform: uppercase;
            text-overflow: ellipsis;
            white-space: nowrap;
            text-wrap: balance;
            text-indent: 16px;
            -webkit-line-clamp: 3;
            vertical-align: middle;
            caret-color: currentColor;
            font-variant-numeric: tabular-nums slashed-zero;
            text-shadow: 1px 2px 3px #00000080, 0 0 4px currentColor;
        "#;

        assert_eq!(eng.apply_css_block(1, css), NS_MASON_OK);
        let v = eng.get_visual_style(1).unwrap();

        assert_eq!(v.background_color, 0x1020_30FF);
        assert_eq!(v.background_clip, BG_CLIP_PADDING_BOX);
        assert_eq!(v.background_size_mode, BG_SIZE_COVER);

        // Gradients (2 layers, linear angle = 45deg, interpolated middle stop = 0.5, radial circle at 0.25, 0.75)
        assert_eq!(v.gradient_count, 2);
        assert_eq!(v.gradients[0].kind, GRADIENT_LINEAR);
        assert_approx(v.gradients[0].angle_deg, 45.0, "to top right");
        assert_eq!(v.gradients[0].stop_count, 3);
        assert_approx(v.gradients[0].stops[1].position, 0.5, "interpolated stop");
        assert_eq!(v.gradients[1].kind, GRADIENT_RADIAL);
        assert_eq!(v.gradients[1].shape, 1); // circle
        assert_approx(v.gradients[1].center_x, 0.25, "radial cx");
        assert_approx(v.gradients[1].center_y, 0.75, "radial cy");

        // Per-side borders & elliptical radius
        assert_eq!(v.border.width, [2.0, 4.0, 3.0, 1.0]);
        assert_eq!(v.border.style, [BORDER_STYLE_SOLID, BORDER_STYLE_DASHED, BORDER_STYLE_DOTTED, BORDER_STYLE_DOUBLE]);
        assert_eq!(v.border.color[0], 0xFF88_00FF); // resolved currentColor!
        assert_eq!(v.border.color[2], 0x6633_99FF); // rebeccapurple
        assert_eq!(v.border.radius_x, [10.0, 20.0, 10.0, 20.0]);
        assert_eq!(v.border.radius_y, [5.0, 15.0, 5.0, 15.0]);

        // Box shadows (including inset + currentColor)
        assert_eq!(v.box_shadow_count, 2);
        assert_eq!(v.box_shadows[0].inset, 0);
        assert_approx(v.box_shadows[0].blur, 8.0, "shadow0 blur");
        assert_approx(v.box_shadows[0].spread, 1.0, "shadow0 spread");
        assert_eq!(v.box_shadows[1].inset, 1);
        assert_eq!(v.box_shadows[1].color_rgba, 0xFF88_00FF);

        // Filters & backdrop-filters
        assert_eq!(v.filter_count, 4);
        assert_eq!(v.filters[0].kind, FILTER_BLUR);
        assert_approx(v.filters[0].value, 4.0, "blur");
        assert_eq!(v.filters[1].kind, FILTER_BRIGHTNESS);
        assert_approx(v.filters[1].value, 1.2, "brightness");
        assert_eq!(v.filters[2].kind, FILTER_HUE_ROTATE);
        assert_approx(v.filters[2].value, 90.0, "hue-rotate");
        assert_eq!(v.filters[3].kind, FILTER_DROP_SHADOW);
        assert_approx(v.filters[3].aux_blur, 5.0, "drop-shadow blur");
        assert_eq!(v.backdrop_filter_count, 2);
        assert_eq!(v.backdrop_filters[0].kind, FILTER_BLUR);
        assert_approx(v.backdrop_filters[0].value, 12.0, "backdrop blur");
        assert_eq!(v.backdrop_filters[1].kind, FILTER_SATURATE);
        assert_approx(v.backdrop_filters[1].value, 1.5, "backdrop saturate");

        // Clip-path inset
        assert_eq!(v.clip_path.kind, CLIP_PATH_INSET);
        assert_eq!(&v.clip_path.params[..4], &[10.0, 20.0, 10.0, 20.0]);
        assert_approx(v.clip_path.round_radius, 8.0, "inset round");

        // Transform matrix: translate(10, 20) * scale(2, 3) => [2, 0, 0, 3, 10, 20]
        assert_eq!(v.transform.has_transform, 1);
        assert_approx(v.transform.matrix[0], 2.0, "mat a");
        assert_approx(v.transform.matrix[3], 3.0, "mat d");
        assert_approx(v.transform.matrix[4], 10.0, "mat tx");
        assert_approx(v.transform.matrix[5], 20.0, "mat ty");
        assert_approx(v.transform.origin_x, 0.25, "origin x");
        assert_approx(v.transform.origin_y, 0.75, "origin y");

        // Misc visual & Typography
        assert!((v.opacity - 0.85).abs() < 1e-4);
        assert_eq!(v.mix_blend_mode, 1); // multiply
        assert_eq!(v.pointer_events, 1); // none
        assert_eq!(v.cursor, 2); // pointer
        assert_eq!(v.object_fit, 2); // cover
        assert_approx(v.object_pos_x, 0.0, "obj pos left");
        assert_approx(v.object_pos_y, 1.0, "obj pos bottom");
        assert_eq!(v.list_style_type, 2); // square
        assert_eq!(v.list_style_position, 1); // inside

        assert_eq!(v.text.color, 0xFF88_00FF);
        assert_approx(v.text.font_size, 24.0, "1.5rem");
        assert_eq!(v.text.font_weight, 700);
        assert_eq!(v.text.font_style, 1);
        assert_eq!(v.text.font_stretch, 75);
        assert_approx(v.text.line_height, 1.4, "line-height");
        assert_eq!(v.text.line_height_is_px, 0);
        assert_eq!(v.text.decoration_line, TEXT_DECO_UNDERLINE | TEXT_DECO_LINE_THROUGH);
        assert_eq!(v.text.decoration_style, 4); // wavy
        assert_eq!(v.text.decoration_color, 0x00AA_FFFF);
        assert_approx(v.text.decoration_thickness, 2.0, "deco thickness");
        assert_eq!(v.text.text_transform, 2); // uppercase
        assert_eq!(v.text.text_overflow, 1); // ellipsis
        assert_eq!(v.text.white_space, 1); // nowrap
        assert_eq!(v.text.text_wrap, 2); // balance
        assert_approx(v.text.text_indent, 16.0, "text-indent");
        assert_eq!(v.text.line_clamp, 3);
        assert_eq!(v.text.vertical_align, 2); // middle
        assert_eq!(v.text.caret_color, 0xFF88_00FF);
        assert_eq!(v.text.font_variant_numeric, (1 << 0) | (1 << 3));
        assert_eq!(v.text.text_shadow_count, 2);
        assert_eq!(v.text.text_shadows[1].color_rgba, 0xFF88_00FF);

        // Conic gradient & polygon clip-path
        eng.apply_css_block(
            1,
            "background-image: repeating-conic-gradient(from 45deg at 50% 50%, red 0deg, blue 180deg); clip-path: polygon(50% 0%, 100% 100%, 0% 100%);",
        );
        let v2 = eng.get_visual_style(1).unwrap();
        assert_eq!(v2.gradients[0].kind, GRADIENT_CONIC);
        assert_eq!(v2.gradients[0].repeating, 1);
        assert_approx(v2.gradients[0].angle_deg, 45.0, "conic from 45deg");
        assert_eq!(v2.clip_path.kind, CLIP_PATH_POLYGON);
        assert_eq!(v2.clip_path.point_count, 3);
        assert_eq!(v2.clip_path.points_is_pct, 1);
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

    // ========================================================================
    // CSS Color 5 `color-mix()`, Shorthands, Gradients, Outline & Math Tests
    // ========================================================================

    #[test]
    fn test_css_color_mix_spaces_normalization_premul_nested_and_currentcolor() {
        use crate::css::color::{parse_and_resolve_color, parse_css_color, ParsedColor};

        // Verify modern CSS Color 4 formats (hex3/4/6/8, rgb/hsl/hwb/oklab/oklch with `/ a`)
        assert_eq!(parse_css_color("#f0a"), Some(ParsedColor::Rgba(0xFF00_AAFF)));
        assert_eq!(parse_css_color("#f0a8"), Some(ParsedColor::Rgba(0xFF00_AA88)));
        assert_eq!(parse_css_color("#ff00aa"), Some(ParsedColor::Rgba(0xFF00_AAFF)));
        assert_eq!(parse_css_color("#ff00aa80"), Some(ParsedColor::Rgba(0xFF00_AA80)));
        assert_eq!(
            parse_css_color("hsl(120 100% 50% / 50%)"),
            Some(ParsedColor::Rgba(0x00FF_0080))
        );
        assert!(matches!(
            parse_css_color("oklch(0.6 0.15 50 / 0.5)"),
            Some(ParsedColor::Rgba(c)) if (c & 0xFF) == 0x80
        ));
        assert!(matches!(
            parse_css_color("oklab(0.59 0.1 0.1 / 50%)"),
            Some(ParsedColor::Rgba(c)) if (c & 0xFF) == 0x80
        ));
        assert!(matches!(
            parse_css_color("hwb(120deg 0% 0% / 0.5)"),
            Some(ParsedColor::Rgba(c)) if (c & 0xFF) == 0x80
        ));

        // srgb equal mix (both percentages omitted -> 50% / 50%)
        assert_eq!(
            parse_css_color("color-mix(in srgb, #ff0000, #0000ff)"),
            Some(ParsedColor::Rgba(0x8000_80FF))
        );
        // srgb one percentage omitted (25% / 75%) & reversed `<p>% <color>` order
        assert_eq!(
            parse_css_color("color-mix(in srgb, red 25%, blue)"),
            Some(ParsedColor::Rgba(0x4000_BFFF))
        );
        assert_eq!(
            parse_css_color("color-mix(in srgb, 25% red, blue)"),
            Some(ParsedColor::Rgba(0x4000_BFFF))
        );
        assert_eq!(
            parse_css_color("color-mix(in srgb, red, 75% blue)"),
            Some(ParsedColor::Rgba(0x4000_BFFF))
        );

        // Percentage sum < 100%: alpha multiplier = sum (0.2 + 0.2 = 0.4 -> 0x66)
        assert_eq!(
            parse_css_color("color-mix(in srgb, red 20%, blue 20%)"),
            Some(ParsedColor::Rgba(0x8000_8066))
        );
        // Percentage sum > 100%: normalized weights (60/120 = 50%), alpha = 1.0
        assert_eq!(
            parse_css_color("color-mix(in srgb, red 60%, blue 60%)"),
            Some(ParsedColor::Rgba(0x8000_80FF))
        );
        // Both 0% -> invalid per CSS Color 5
        assert_eq!(parse_css_color("color-mix(in srgb, red 0%, blue 0%)"), None);

        // Premultiplied alpha: mixing pure red 40% with transparent stays pure red at 40% alpha!
        assert_eq!(
            parse_css_color("color-mix(in srgb, #ff0000 40%, transparent)"),
            Some(ParsedColor::Rgba(0xFF00_0066))
        );

        // srgb-linear: linear 0.5 -> sRGB ~0.7354 -> 0xBC (brighter than sRGB 0x80)
        assert_eq!(
            parse_css_color("color-mix(in srgb-linear, #ffffff, #000000)"),
            Some(ParsedColor::Rgba(0xBCBC_BCFF))
        );

        // hsl shorter vs longer hue interpolation (red=0deg, lime=120deg)
        assert_eq!(
            parse_css_color("color-mix(in hsl, #ff0000, #00ff00)"),
            Some(ParsedColor::Rgba(0xFFFF_00FF)) // 60deg yellow
        );
        assert_eq!(
            parse_css_color("color-mix(in hsl longer hue, #ff0000, #00ff00)"),
            Some(ParsedColor::Rgba(0x0000_FFFF)) // 240deg blue
        );

        // oklch & oklab interpolation + achromatic powerless hue carry-forward
        let oklch_rb = parse_and_resolve_color("color-mix(in oklch, red, blue)", 0x0000_00FF).unwrap();
        let oklch_rb_long =
            parse_and_resolve_color("color-mix(in oklch longer hue, red, blue)", 0x0000_00FF).unwrap();
        // Shorter hue between red (~29deg) & blue (~264deg) goes through magenta (high R & B, low G)
        let r_short = (oklch_rb >> 24) & 0xFF;
        let g_short = (oklch_rb >> 16) & 0xFF;
        let b_short = (oklch_rb >> 8) & 0xFF;
        assert!(r_short > g_short && b_short > g_short, "oklch shorter red+blue should be magenta/purple, got #{oklch_rb:08x}");
        // Longer hue goes through green (higher G)
        let g_long = (oklch_rb_long >> 16) & 0xFF;
        assert!(g_long > g_short, "oklch longer hue red+blue should pass through green, got #{oklch_rb_long:08x}");

        let oklab_mix = parse_and_resolve_color("color-mix(in oklab, #ff0000, #0000ff)", 0x0000_00FF).unwrap();
        assert_eq!(oklab_mix & 0xFF, 0xFF);

        // Achromatic carry-forward: mixing blue with white in oklch stays bluish (B > R and B > G)
        let oklch_bw = parse_and_resolve_color("color-mix(in oklch, #0000ff 50%, #ffffff)", 0x0000_00FF).unwrap();
        let r_bw = (oklch_bw >> 24) & 0xFF;
        let b_bw = (oklch_bw >> 8) & 0xFF;
        assert!(b_bw > r_bw, "oklch blue+white must carry forward blue hue, got #{oklch_bw:08x}");

        // Nested color-mix()
        let nested = parse_and_resolve_color(
            "color-mix(in srgb, color-mix(in srgb, #ff0000, #00ff00), #0000ff)",
            0x0000_00FF,
        )
        .unwrap();
        // (128, 128, 0) mixed 50% with (0, 0, 255) -> (64, 64, 128) = 0x4040_80FF
        assert_eq!(nested, 0x4040_80FF);

        // currentColor resolution inside color-mix() & inside CSS declaration block (order-independent!)
        assert_eq!(
            parse_and_resolve_color("color-mix(in srgb, currentColor 50%, #0000ff)", 0xFF00_00FF),
            Some(0x8000_80FF)
        );
        let mut eng = MasonEngine::new(8);
        eng.create_node(1, LayoutMode::CssFlex, NS_MASON_NODE_IS_ROOT);
        eng.apply_css_block(
            1,
            "background-color: color-mix(in srgb, currentColor 50%, #0000ff); \
             background-image: radial-gradient(color-mix(in srgb, currentColor 50%, white), color-mix(in oklch, red 30%, blue)), \
                               linear-gradient(90deg, color-mix(in srgb, #ff0000 50%, #0000ff) 0%, transparent 100%); \
             color: #ff0000;",
        );
        let v = eng.get_visual_style(1).unwrap();
        assert_eq!(v.background_color, 0x8000_80FF);
        assert_eq!(v.gradient_count, 2);
        assert_eq!(v.gradients[0].kind, crate::css::visual::GRADIENT_RADIAL);
        assert_eq!(v.gradients[0].stop_count, 2);
        assert_eq!(v.gradients[0].stops[0].color_rgba, 0xFF80_80FF);
        assert_eq!(v.gradients[1].kind, crate::css::visual::GRADIENT_LINEAR);
        assert_eq!(v.gradients[1].stops[0].color_rgba, 0x8000_80FF);
        assert_eq!(v.gradients[1].stops[1].color_rgba, 0x0000_0000);
    }

    #[test]
    fn test_css_shorthands_flex_inset_place_gap_overflow_box_sizing_and_border_logical() {
        let mut eng = MasonEngine::new(32);
        eng.set_viewport_basis(1000.0, 600.0, 16.0, 1.0);

        // 1. box-sizing: content-box vs border-box
        eng.create_node(1, LayoutMode::CssFlex, NS_MASON_NODE_IS_ROOT);
        eng.apply_css_block(1, "display: flex; flex-flow: row wrap; width: 400px; height: 300px; gap: 10px 20px;");

        eng.create_node(2, LayoutMode::CssBlock, NS_MASON_NODE_HAS_PAINT);
        eng.apply_css_block(2, "box-sizing: content-box; width: 100px; height: 50px; padding: 10px; border: 5px solid #333;");
        eng.append_child(1, 2);

        eng.create_node(3, LayoutMode::CssBlock, NS_MASON_NODE_HAS_PAINT);
        eng.apply_css_block(3, "box-sizing: border-box; width: 100px; height: 50px; padding: 10px; border: 5px solid #333;");
        eng.append_child(1, 3);

        eng.compute_layout(1, 400.0, 300.0);
        let r2 = eng.get_rect(2).unwrap();
        let r3 = eng.get_rect(3).unwrap();
        assert_approx(r2.width, 130.0, "content-box width = 100 + 20 pad + 10 border");
        assert_approx(r2.height, 80.0, "content-box height = 50 + 20 pad + 10 border");
        assert_approx(r3.width, 100.0, "border-box width = 100");
        assert_approx(r3.height, 50.0, "border-box height = 50");
        // column-gap = 20px -> child 3 starts at x = 130 + 20 = 150
        assert_approx(r3.x, 150.0, "gap 2-value column-gap = 20px");

        // 2. flex shorthand (none, auto, initial, 1/2/3-value, calc flex-basis) + flex-flow
        eng.create_node(10, LayoutMode::CssFlex, NS_MASON_NODE_IS_ROOT);
        eng.apply_css_block(10, "display: flex; flex-flow: row nowrap; width: 400px; height: 100px;");
        eng.create_node(11, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.apply_css_block(11, "flex: none; width: 80px;");
        eng.append_child(10, 11);
        eng.create_node(12, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.apply_css_block(12, "flex: 1 0 calc(25% - 20px);"); // basis = 80px, grows 1 part
        eng.append_child(10, 12);
        eng.create_node(13, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.apply_css_block(13, "flex: 2;"); // grow=2, shrink=1, basis=0
        eng.append_child(10, 13);
        eng.compute_layout(10, 400.0, 100.0);
        // Remaining free space = 400 - 80 - 80 - 0 = 240 -> 12 gets +80 (=160), 13 gets +160 (=160)
        assert_approx(eng.get_rect(11).unwrap().width, 80.0, "flex: none keeps 80px");
        assert_approx(eng.get_rect(12).unwrap().width, 160.0, "flex: 1 0 calc(25% - 20px)");
        assert_approx(eng.get_rect(13).unwrap().width, 160.0, "flex: 2");

        // 3. inset 1..4 values + inset-inline / inset-block
        eng.create_node(20, LayoutMode::CssFlex, NS_MASON_NODE_IS_ROOT);
        eng.apply_css_block(20, "width: 300px; height: 200px;");
        // inset 1-value: 10px all around -> (10, 10, 280, 180)
        eng.create_node(21, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.apply_css_block(21, "position: absolute; inset: 10px;");
        eng.append_child(20, 21);
        // inset 2-value: 20px 30px -> top/bottom=20, left/right=30 -> (30, 20, 240, 160)
        eng.create_node(22, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.apply_css_block(22, "position: absolute; inset: 20px 30px;");
        eng.append_child(20, 22);
        // inset 3-value: 10px 20px 30px -> top=10, right/left=20, bottom=30 -> (20, 10, 260, 160)
        eng.create_node(23, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.apply_css_block(23, "position: absolute; inset: 10px 20px 30px;");
        eng.append_child(20, 23);
        // inset 4-value: 5px 15px 25px 35px -> (35, 5, 250, 170)
        eng.create_node(24, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.apply_css_block(24, "position: absolute; inset: 5px 15px 25px 35px;");
        eng.append_child(20, 24);
        // inset-inline + inset-block in RTL: inline-start=40px -> right=40, inline-end=10px -> left=10
        eng.create_node(25, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.apply_css_block(25, "position: absolute; direction: rtl; inset-inline: 40px 10px; inset-block: 15px 25px;");
        eng.append_child(20, 25);

        eng.compute_layout(20, 300.0, 200.0);
        let r21 = eng.get_rect(21).unwrap();
        let r22 = eng.get_rect(22).unwrap();
        let r23 = eng.get_rect(23).unwrap();
        let r24 = eng.get_rect(24).unwrap();
        let r25 = eng.get_rect(25).unwrap();
        assert_approx(r21.x, 10.0, "inset 1 x");
        assert_approx(r21.width, 280.0, "inset 1 w");
        assert_approx(r22.x, 30.0, "inset 2 x");
        assert_approx(r22.y, 20.0, "inset 2 y");
        assert_approx(r22.width, 240.0, "inset 2 w");
        assert_approx(r23.y, 10.0, "inset 3 y");
        assert_approx(r23.height, 160.0, "inset 3 h");
        assert_approx(r24.x, 35.0, "inset 4 x");
        assert_approx(r24.width, 250.0, "inset 4 w");
        assert_approx(r24.height, 170.0, "inset 4 h");
        assert_approx(r25.x, 10.0, "RTL inset-inline end -> left=10");
        assert_approx(r25.width, 250.0, "RTL inset-inline w = 300 - 40 - 10");
        assert_approx(r25.y, 15.0, "inset-block start -> top=15");
        assert_approx(r25.height, 160.0, "inset-block h = 200 - 15 - 25");

        // 4. place-items, place-content, place-self in CSS Grid
        eng.create_node(30, LayoutMode::CssGrid, NS_MASON_NODE_IS_ROOT);
        eng.apply_css_block(
            30,
            "display: grid; width: 200px; height: 200px; grid-template-columns: 100px; grid-template-rows: 100px; \
             place-content: center center; place-items: center end;",
        );
        eng.create_node(31, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.apply_css_block(31, "width: 40px; height: 20px;");
        eng.append_child(30, 31);
        eng.compute_layout(30, 200.0, 200.0);
        // Track starts at (50, 50) (100x100 centered in 200x200).
        // Child 31 aligned center vertically (50 + 40 = 90) and end horizontally (50 + 60 = 110).
        let r31 = eng.get_rect(31).unwrap();
        assert_approx(r31.x, 110.0, "place-content + place-items justify-items: end");
        assert_approx(r31.y, 90.0, "place-content + place-items align-items: center");

        // Override child with place-self: start start -> (50, 50)
        eng.apply_css_block(31, "place-self: start start;");
        eng.compute_layout(30, 200.0, 200.0);
        let r31b = eng.get_rect(31).unwrap();
        assert_approx(r31b.x, 50.0, "place-self justify-self: start");
        assert_approx(r31b.y, 50.0, "place-self align-self: start");

        // 5. overflow 2-value + NS_MASON_NODE_CLIPS toggle
        eng.create_node(40, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.apply_css_block(40, "overflow: hidden scroll;");
        assert_ne!(eng.node_flags_of(40) & NS_MASON_NODE_CLIPS, 0, "overflow hidden scroll sets CLIPS");
        eng.apply_css_block(40, "overflow: visible visible;");
        assert_eq!(eng.node_flags_of(40) & NS_MASON_NODE_CLIPS, 0, "overflow visible visible clears CLIPS");

        // 6. border-inline / border-block + LTR->RTL visual border cleanup
        eng.create_node(50, LayoutMode::CssBlock, NS_MASON_NODE_HAS_PAINT);
        eng.apply_css_block(50, "border-inline-start: 4px solid #ff0000; border-block: 2px dashed #00ff00;");
        let v50_ltr = eng.get_visual_style(50).unwrap();
        assert_eq!(v50_ltr.border.width, [2.0, 0.0, 2.0, 4.0]); // T=2, R=0, B=2, L=4
        eng.set_style_i32(50, PROP_DIRECTION, 1); // RTL
        let v50_rtl = eng.get_visual_style(50).unwrap();
        assert_eq!(v50_rtl.border.width, [2.0, 4.0, 2.0, 0.0]); // T=2, R=4, B=2, L=0 (cleared!)
        assert_eq!(v50_rtl.border.style[3], crate::css::visual::BORDER_STYLE_NONE);
    }

    #[test]
    fn test_css_calc_everywhere_outline_bg_repeat_position_user_select_and_abi_offsets() {
        use crate::css::visual::*;

        // Pin ABI size & every struct field offset to match ns_mason_v2.h / NsMasonV2WinUI.cs / ns_mason_v2_jni.c
        assert_eq!(core::mem::size_of::<NsVisualStyle>(), 952);
        assert_eq!(core::mem::offset_of!(NsVisualStyle, border), 44);
        assert_eq!(core::mem::offset_of!(NsVisualStyle, gradients), 116);
        assert_eq!(core::mem::offset_of!(NsVisualStyle, box_shadows), 348);
        assert_eq!(core::mem::offset_of!(NsVisualStyle, filters), 444);
        assert_eq!(core::mem::offset_of!(NsVisualStyle, backdrop_filters), 588);
        assert_eq!(core::mem::offset_of!(NsVisualStyle, clip_path), 636);
        assert_eq!(core::mem::offset_of!(NsVisualStyle, transform), 804);
        assert_eq!(core::mem::offset_of!(NsVisualStyle, text), 848);

        let mut eng = MasonEngine::new(16);
        eng.set_viewport_basis(1000.0, 500.0, 16.0, 1.0);
        eng.create_node(1, LayoutMode::CssFlex, NS_MASON_NODE_IS_ROOT);
        eng.apply_css_block(
            1,
            "display: flex; width: 400px; height: 200px; \
             gap: calc(1rem - 6px) clamp(12px, 2vw, 30px); \
             padding: min(20px, 1rem) max(8px, 1rem);",
        );

        // Child with calc/min/max/clamp in width, height, margin, inset, font-size (including 1.5em no-double-scale!)
        // plus outline (must NOT change layout width!), background-position, background-repeat, user-select
        eng.create_node(2, LayoutMode::CssBlock, NS_MASON_NODE_HAS_PAINT);
        eng.apply_css_block(
            2,
            "width: calc(50% - 20px); height: clamp(30px, 10vh, 60px); \
             margin: calc(4px + 6px); font-size: 1.5em; \
             outline: 3px dashed #3b82f6; outline-offset: 2px; \
             background-image: radial-gradient(circle, #ff0000, #0000ff); \
             background-position: 25% 75%; background-repeat: no-repeat; \
             user-select: none;",
        );
        eng.append_child(1, 2);

        eng.compute_layout(1, 1000.0, 500.0);
        let r2 = eng.get_rect(2).unwrap();
        // Parent width=400 -> calc(50% - 20px) = 180px (outline does NOT add to box width!)
        assert_approx(r2.width, 180.0, "calc(50% - 20px) without outline affecting layout");
        // 10vh of 500 = 50 -> clamp(30, 50, 60) = 50px
        assert_approx(r2.height, 50.0, "clamp(30px, 10vh, 60px)");
        // Padding left = max(8, 16) = 16, margin left = 10 -> x = 26
        assert_approx(r2.x, 26.0, "padding max() + margin calc()");

        let v2 = eng.get_visual_style(2).unwrap();
        // 1.5em from default 16px = 24px (must NOT double-multiply to 36px!)
        assert_approx(v2.text.font_size, 24.0, "font-size: 1.5em single-scaled");
        assert_eq!(v2.outline_style, BORDER_STYLE_DASHED);
        assert_ne!(v2.visual_flags & NS_MASON_VISUAL_HAS_OUTLINE, 0);
        assert_eq!(v2.background_repeat, BG_REPEAT_NO_REPEAT);
        assert_eq!(v2.user_select, USER_SELECT_NONE);
        assert_approx(v2.gradients[0].center_x, 0.25, "background-position x");
        assert_approx(v2.gradients[0].center_y, 0.75, "background-position y");

        // Clearing outline: none clears HAS_OUTLINE flag
        eng.apply_css_block(2, "outline: none; background-repeat: repeat no-repeat; -webkit-user-select: text;");
        let v2b = eng.get_visual_style(2).unwrap();
        assert_eq!(v2b.outline_style, BORDER_STYLE_NONE);
        assert_eq!(v2b.visual_flags & NS_MASON_VISUAL_HAS_OUTLINE, 0);
        assert_eq!(v2b.background_repeat, BG_REPEAT_REPEAT_X);
        assert_eq!(v2b.user_select, USER_SELECT_TEXT);
    }
}
