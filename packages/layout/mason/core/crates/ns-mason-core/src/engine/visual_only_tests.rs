use core::ffi::c_void;
use std::sync::atomic::{AtomicU32, Ordering};

use super::MasonEngine;
use crate::ffi::{ns_mason_apply_css_block, ns_mason_apply_css_block_ex};
use crate::measure::MeasureBinding;
use crate::types::{
    LayoutMode, NodeId, NsLayoutRect, NsMeasureSize, NS_MASON_NODE_CUSTOM_MEASURE,
    NS_MASON_NODE_HAS_PAINT, NS_MASON_NODE_IS_ROOT, NS_MASON_NODE_TEXT_MEASURE, NS_MASON_OK,
};

extern "C" fn counting_measure(
    user_ctx: *mut c_void,
    _node_id: NodeId,
    known_w: f32,
    known_h: f32,
    avail_w: f32,
    _avail_h: f32,
) -> NsMeasureSize {
    let counter = unsafe { &*(user_ctx as *const AtomicU32) };
    counter.fetch_add(1, Ordering::Relaxed);
    let w = if known_w >= 0.0 {
        known_w
    } else if avail_w >= 0.0 {
        avail_w.min(120.0)
    } else {
        120.0
    };
    let h = if known_h >= 0.0 { known_h } else { 20.0 };
    NsMeasureSize {
        width: w,
        height: h,
    }
}

#[test]
fn test_visual_only_css_block_zero_layout_churn_and_zero_measures() {
    let mut eng = MasonEngine::new(16);
    let measure_count = AtomicU32::new(0);
    let binding = MeasureBinding {
        callback: counting_measure,
        user_ctx: (&measure_count as *const AtomicU32) as *mut c_void,
    };
    eng.set_measure_callback(0, Some(binding));

    eng.create_node(1, LayoutMode::CssFlex, NS_MASON_NODE_IS_ROOT);
    eng.apply_css_block_ex(1, "display: flex; flex-direction: column; width: 400px; height: 200px; padding: 8px; gap: 6px;");

    eng.create_node(2, LayoutMode::CssFlex, NS_MASON_NODE_HAS_PAINT);
    eng.apply_css_block_ex(2, "display: flex; flex-direction: row; height: 40px; padding: 4px 12px; background-color: #1e1e2e; border: 1px solid #333; border-radius: 6px;");
    eng.append_child(1, 2);

    eng.create_node(
        3,
        LayoutMode::CssBlock,
        NS_MASON_NODE_HAS_PAINT | NS_MASON_NODE_CUSTOM_MEASURE | NS_MASON_NODE_TEXT_MEASURE,
    );
    eng.apply_css_block_ex(
        3,
        "display: block; flex-grow: 1; font-size: 14px; font-weight: 500; font-family: 'Inter', sans-serif; color: #cccccc; white-space: nowrap; text-overflow: ellipsis;",
    );
    eng.append_child(2, 3);

    // Initial layout pass warms Taffy caches and MeasureCache
    let mut rects = [NsLayoutRect::default(); 8];
    let dirty0 = eng.compute_and_collect(1, 400.0, 200.0, Some(&mut rects));
    assert_eq!(dirty0, 3);
    let initial_measures = measure_count.load(Ordering::Relaxed);
    assert!(initial_measures > 0, "expected initial layout to measure text leaf");

    // Reset counters and apply FULL CSS blocks where ONLY visual props changed (background-color, color, border-color, opacity, box-shadow, cursor, z-index, visibility: hidden/visible)
    measure_count.store(0, Ordering::Relaxed);
    eng.dbg_compute_size_misses = 0;
    eng.dbg_perform_layout_misses = 0;

    let hover_row_css = "display: flex; flex-direction: row; height: 40px; padding: 4px 12px; background-color: #2e2e44; border: 1px solid #666; border-radius: 8px; opacity: 0.95; box-shadow: 0 2px 6px rgba(0,0,0,0.4); cursor: pointer; z-index: 2; visibility: visible;";
    let hover_text_css = "display: block; flex-grow: 1; font-size: 14px; font-weight: 500; font-family: 'Inter', sans-serif; color: #ffffff; white-space: nowrap; text-overflow: ellipsis; visibility: hidden;";

    let rc_row = unsafe {
        ns_mason_apply_css_block_ex(
            &mut eng as *mut MasonEngine,
            2,
            hover_row_css.as_ptr(),
            hover_row_css.len(),
        )
    };
    let rc_text = unsafe {
        ns_mason_apply_css_block_ex(
            &mut eng as *mut MasonEngine,
            3,
            hover_text_css.as_ptr(),
            hover_text_css.len(),
        )
    };
    assert_eq!(rc_row, 0, "visual-only hover CSS on container must return layout_changed=0");
    assert_eq!(rc_text, 0, "visual-only hover CSS on text leaf must return layout_changed=0");

    // Legacy ns_mason_apply_css_block still returns NS_MASON_OK (0)
    let rc_legacy = unsafe {
        ns_mason_apply_css_block(
            &mut eng as *mut MasonEngine,
            3,
            hover_text_css.as_ptr(),
            hover_text_css.len(),
        )
    };
    assert_eq!(rc_legacy, NS_MASON_OK);

    // Verify visual updates actually took effect
    let v2 = eng.get_visual_style(2).unwrap();
    assert_eq!(v2.background_color, 0x2e2e44ff);
    let v3 = eng.get_visual_style(3).unwrap();
    assert_eq!(v3.text.color, 0xffffffff);
    assert_eq!(v3.visibility, 1); // hidden

    // Subsequent compute_and_collect must run ZERO measure callbacks and ZERO Taffy cache misses!
    let dirty1 = eng.compute_and_collect(1, 400.0, 200.0, Some(&mut rects));
    assert_eq!(dirty1, 0, "visual-only update must produce 0 dirty layout rects");
    assert_eq!(
        measure_count.load(Ordering::Relaxed),
        0,
        "visual-only update must run 0 measure callbacks"
    );
    assert_eq!(eng.dbg_perform_layout_misses, 0, "ancestors must stay Taffy-cache hot");

    // Now change a layout-affecting property (height: 48px) and a typography-affecting property (font-size: 18px)
    let resized_row_css = "display: flex; flex-direction: row; height: 48px; padding: 4px 12px; background-color: #2e2e44;";
    let rc_resize = eng.apply_css_block_ex(2, resized_row_css);
    assert_eq!(rc_resize, 1, "height change must return layout_changed=1");

    let bigger_font_css = "display: block; flex-grow: 1; font-size: 18px; font-weight: 500; font-family: 'Inter', sans-serif; color: #ffffff;";
    let rc_font = eng.apply_css_block_ex(3, bigger_font_css);
    assert_eq!(rc_font, 1, "font-size change must return layout_changed=1");

    let dirty2 = eng.compute_and_collect(1, 400.0, 200.0, Some(&mut rects));
    assert!(dirty2 > 0, "layout change must emit dirty rects");
    assert!(
        measure_count.load(Ordering::Relaxed) > 0,
        "font-size change must re-measure text leaf"
    );

    // Changing font-family must also return 1, while repeating the same font-family returns 0
    assert_eq!(eng.apply_css_block_ex(3, "font-family: 'Roboto', sans-serif;"), 1);
    assert_eq!(eng.apply_css_block_ex(3, "font-family: 'Roboto', sans-serif; color: #aabbcc;"), 0);
}
