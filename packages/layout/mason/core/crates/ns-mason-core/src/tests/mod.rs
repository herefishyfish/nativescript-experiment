mod css_layout;
mod css_visual;
mod layout;
mod measure_and_ring;

use core::ffi::c_void;

use crate::types::{NodeId, NsMeasureSize};

pub(super) fn assert_approx(actual: f32, expected: f32, label: &str) {
    assert!(
        (actual - expected).abs() <= 1.0,
        "{label}: expected {expected}, got {actual}"
    );
}

pub(super) extern "C" fn mock_text_measure(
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
