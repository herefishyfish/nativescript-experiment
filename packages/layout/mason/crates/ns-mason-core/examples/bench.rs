//! Release benchmark for `ns-mason-core`:
//! Measures 500-node and 1,000-node CSS Grid + Flexbox full layout and incremental 1-node dirty
//! update latency in microseconds.

use std::time::Instant;

use ns_mason_core::style::*;
use ns_mason_core::types::*;
use ns_mason_core::MasonEngine;

fn build_grid_flex_tree(total_nodes: u32) -> (MasonEngine, u32) {
    let mut eng = MasonEngine::new(total_nodes + 16);
    // Root: 4-column CSS Grid dashboard
    eng.create_node(1, LayoutMode::CssGrid, NS_MASON_NODE_IS_ROOT | NS_MASON_NODE_HAS_PAINT);
    eng.set_style_f32(1, PROP_WIDTH, 1280.0, NS_MASON_UNIT_POINTS);
    eng.set_style_f32(1, PROP_GAP, 12.0, NS_MASON_UNIT_POINTS);
    eng.set_edge_f32(1, PROP_PADDING, 0x0f, 16.0, NS_MASON_UNIT_POINTS);
    eng.set_style_str(1, PROP_GRID_TEMPLATE_COLS, "repeat(4, minmax(120px, 1fr))");

    // Each card uses 5 nodes: card container (Flex column), header row (Flex row, layout-only),
    // title leaf, badge leaf, body leaf.
    let mut id = 2u32;
    let mut last_leaf_id = 1u32;
    while id + 4 <= total_nodes {
        let card = id;
        let header = id + 1;
        let title = id + 2;
        let badge = id + 3;
        let body = id + 4;
        id += 5;

        eng.create_node(card, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.set_style_i32(card, PROP_FLEX_DIRECTION, 1); // Column
        eng.set_style_f32(card, PROP_GAP, 8.0, NS_MASON_UNIT_POINTS);
        eng.set_edge_f32(card, PROP_PADDING, 0x0f, 12.0, NS_MASON_UNIT_POINTS);
        eng.append_child(1, card);

        eng.create_node(header, LayoutMode::CssFlex, NS_MASON_NODE_LAYOUT_ONLY);
        eng.set_style_i32(header, PROP_FLEX_DIRECTION, 0); // Row
        eng.set_style_f32(header, PROP_GAP, 6.0, NS_MASON_UNIT_POINTS);
        eng.append_child(card, header);

        eng.create_node(title, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.set_style_f32(title, PROP_FLEX_GROW, 1.0, NS_MASON_UNIT_POINTS);
        eng.set_style_f32(title, PROP_HEIGHT, 24.0, NS_MASON_UNIT_POINTS);
        eng.append_child(header, title);

        eng.create_node(badge, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.set_style_f32(badge, PROP_WIDTH, 48.0, NS_MASON_UNIT_POINTS);
        eng.set_style_f32(badge, PROP_HEIGHT, 24.0, NS_MASON_UNIT_POINTS);
        eng.append_child(header, badge);

        eng.create_node(body, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
        eng.set_style_f32(body, PROP_HEIGHT, 64.0, NS_MASON_UNIT_POINTS);
        eng.append_child(card, body);

        last_leaf_id = body;
    }

    (eng, last_leaf_id)
}

fn bench_size(target_nodes: u32, iters: u32) {
    let mut rects = vec![NsLayoutRect::default(); (target_nodes + 16) as usize];

    // Full cold layout benchmark (fresh dirty root each iteration)
    let mut full_us = Vec::with_capacity(iters as usize);
    for _ in 0..iters {
        let (mut eng, _) = build_grid_flex_tree(target_nodes);
        let t0 = Instant::now();
        let dirty = eng.compute_and_collect(1, 1280.0, -1.0, Some(&mut rects));
        let dt = t0.elapsed().as_secs_f64() * 1_000_000.0;
        assert!(dirty > 0);
        full_us.push(dt);
    }

    // Incremental 1-node dirty update benchmark (warm caches on all sibling cards!)
    let (mut eng, leaf_id) = build_grid_flex_tree(target_nodes);
    let initial_dirty = eng.compute_and_collect(1, 1280.0, -1.0, Some(&mut rects));
    let stats_after_full = eng.get_stats();

    let mut inc_us = Vec::with_capacity(iters as usize);
    let mut last_inc_dirty = 0;
    for i in 0..iters {
        let next_h = if i % 2 == 0 { 80.0 } else { 64.0 };
        eng.set_style_f32(leaf_id, PROP_HEIGHT, next_h, NS_MASON_UNIT_POINTS);
        let t0 = Instant::now();
        last_inc_dirty = eng.compute_and_collect(1, 1280.0, -1.0, Some(&mut rects));
        let dt = t0.elapsed().as_secs_f64() * 1_000_000.0;
        inc_us.push(dt);
    }

    full_us.sort_by(|a, b| a.total_cmp(b));
    inc_us.sort_by(|a, b| a.total_cmp(b));
    let med_full = full_us[full_us.len() / 2];
    let med_inc = inc_us[inc_us.len() / 2];

    println!(
        "{:>4} nodes (actual={}, flattened={}): full_median={:>7.1} us (dirty={}), 1-node_dirty_median={:>6.1} us (dirty={})",
        target_nodes,
        stats_after_full.node_count,
        stats_after_full.flattened_nodes,
        med_full,
        initial_dirty,
        med_inc,
        last_inc_dirty
    );
}

fn main() {
    println!("=== ns-mason-core Release Layout Benchmark (CSS Grid + Flexbox) ===");
    bench_size(500, 50);
    bench_size(1000, 50);
}
