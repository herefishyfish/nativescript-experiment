use crate::engine::MasonEngine;
use crate::style::*;
use crate::types::*;

use super::assert_approx;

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
