use crate::engine::MasonEngine;
use crate::style::*;
use crate::types::*;

use super::assert_approx;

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
