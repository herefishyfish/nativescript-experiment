//! Flat C ABI (`extern "C"`) matching `packages/layout-mason/native/ns_mason_v2.h` 1-to-1.

use core::ffi::c_void;

use crate::css::visual::NsVisualStyle;
use crate::engine::MasonEngine;
use crate::measure::MeasureBinding;
use crate::ring::{drain_android_batch, drain_ring};
use crate::types::{
    LayoutMode, NodeId, NsLayoutRect, NsMasonStats, NsMeasureCallback, NS_MASON_ERR_INVALID_ARG,
    NS_MASON_ERR_INVALID_NODE, NS_MASON_ERR_INVALID_UTF8, NS_MASON_ERR_NULL_PTR, NS_MASON_OK,
    NS_MASON_VERSION,
};

#[no_mangle]
pub extern "C" fn ns_mason_version() -> u32 {
    NS_MASON_VERSION
}

#[no_mangle]
pub extern "C" fn ns_mason_create(initial_capacity: u32) -> *mut MasonEngine {
    Box::into_raw(Box::new(MasonEngine::new(initial_capacity)))
}

#[no_mangle]
pub unsafe extern "C" fn ns_mason_destroy(engine: *mut MasonEngine) {
    if !engine.is_null() {
        drop(Box::from_raw(engine));
    }
}

#[no_mangle]
pub unsafe extern "C" fn ns_mason_create_node(
    engine: *mut MasonEngine,
    node_id: NodeId,
    layout_mode: u8,
    flags: u32,
) -> i32 {
    let Some(eng) = engine.as_mut() else {
        return NS_MASON_ERR_NULL_PTR;
    };
    let Some(mode) = LayoutMode::from_u8(layout_mode) else {
        return NS_MASON_ERR_INVALID_ARG;
    };
    eng.create_node(node_id, mode, flags)
}

#[no_mangle]
pub unsafe extern "C" fn ns_mason_destroy_node(
    engine: *mut MasonEngine,
    node_id: NodeId,
) -> i32 {
    let Some(eng) = engine.as_mut() else {
        return NS_MASON_ERR_NULL_PTR;
    };
    eng.destroy_node(node_id)
}

#[no_mangle]
pub unsafe extern "C" fn ns_mason_append_child(
    engine: *mut MasonEngine,
    parent_id: NodeId,
    child_id: NodeId,
) -> i32 {
    let Some(eng) = engine.as_mut() else {
        return NS_MASON_ERR_NULL_PTR;
    };
    eng.append_child(parent_id, child_id)
}

#[no_mangle]
pub unsafe extern "C" fn ns_mason_insert_before(
    engine: *mut MasonEngine,
    parent_id: NodeId,
    child_id: NodeId,
    ref_child_id: NodeId,
) -> i32 {
    let Some(eng) = engine.as_mut() else {
        return NS_MASON_ERR_NULL_PTR;
    };
    eng.insert_before(parent_id, child_id, ref_child_id)
}

#[no_mangle]
pub unsafe extern "C" fn ns_mason_remove_child(
    engine: *mut MasonEngine,
    parent_id: NodeId,
    child_id: NodeId,
) -> i32 {
    let Some(eng) = engine.as_mut() else {
        return NS_MASON_ERR_NULL_PTR;
    };
    eng.remove_child(parent_id, child_id)
}

#[no_mangle]
pub unsafe extern "C" fn ns_mason_set_style_f32(
    engine: *mut MasonEngine,
    node_id: NodeId,
    prop_id: u16,
    value: f32,
    unit: u32,
) -> i32 {
    let Some(eng) = engine.as_mut() else {
        return NS_MASON_ERR_NULL_PTR;
    };
    eng.set_style_f32(node_id, prop_id, value, unit)
}

#[no_mangle]
pub unsafe extern "C" fn ns_mason_set_style_i32(
    engine: *mut MasonEngine,
    node_id: NodeId,
    prop_id: u16,
    value: i32,
) -> i32 {
    let Some(eng) = engine.as_mut() else {
        return NS_MASON_ERR_NULL_PTR;
    };
    eng.set_style_i32(node_id, prop_id, value)
}

#[no_mangle]
pub unsafe extern "C" fn ns_mason_set_edge_f32(
    engine: *mut MasonEngine,
    node_id: NodeId,
    prop_id: u16,
    edge_mask: u32,
    value: f32,
    unit: u32,
) -> i32 {
    let Some(eng) = engine.as_mut() else {
        return NS_MASON_ERR_NULL_PTR;
    };
    eng.set_edge_f32(node_id, prop_id, edge_mask, value, unit)
}

#[no_mangle]
pub unsafe extern "C" fn ns_mason_set_style_str(
    engine: *mut MasonEngine,
    node_id: NodeId,
    prop_id: u16,
    utf8_ptr: *const u8,
    utf8_len: usize,
) -> i32 {
    let Some(eng) = engine.as_mut() else {
        return NS_MASON_ERR_NULL_PTR;
    };
    let s = if utf8_len == 0 {
        ""
    } else {
        if utf8_ptr.is_null() {
            return NS_MASON_ERR_NULL_PTR;
        }
        let bytes = core::slice::from_raw_parts(utf8_ptr, utf8_len);
        match core::str::from_utf8(bytes) {
            Ok(v) => v,
            Err(_) => return NS_MASON_ERR_INVALID_UTF8,
        }
    };
    eng.set_style_str(node_id, prop_id, s)
}

#[no_mangle]
pub unsafe extern "C" fn ns_mason_set_node_flags(
    engine: *mut MasonEngine,
    node_id: NodeId,
    set_mask: u32,
    clear_mask: u32,
) -> i32 {
    let Some(eng) = engine.as_mut() else {
        return NS_MASON_ERR_NULL_PTR;
    };
    eng.set_node_flags(node_id, set_mask, clear_mask)
}

#[no_mangle]
pub unsafe extern "C" fn ns_mason_mark_dirty(engine: *mut MasonEngine, node_id: NodeId) -> i32 {
    let Some(eng) = engine.as_mut() else {
        return NS_MASON_ERR_NULL_PTR;
    };
    eng.mark_dirty(node_id)
}

#[no_mangle]
pub unsafe extern "C" fn ns_mason_set_measure_callback(
    engine: *mut MasonEngine,
    node_id: NodeId,
    callback: Option<NsMeasureCallback>,
    user_ctx: *mut c_void,
) -> i32 {
    let Some(eng) = engine.as_mut() else {
        return NS_MASON_ERR_NULL_PTR;
    };
    let binding = callback.map(|cb| MeasureBinding {
        callback: cb,
        user_ctx,
    });
    eng.set_measure_callback(node_id, binding)
}

#[no_mangle]
pub unsafe extern "C" fn ns_mason_drain_ring(
    engine: *mut MasonEngine,
    ring_ptr: *mut u8,
    ring_byte_len: usize,
) -> i32 {
    let Some(eng) = engine.as_mut() else {
        return NS_MASON_ERR_NULL_PTR;
    };
    drain_ring(eng, ring_ptr, ring_byte_len)
}

#[no_mangle]
pub unsafe extern "C" fn ns_mason_drain_android_batch(
    engine: *mut MasonEngine,
    ops_ptr: *const i32,
    op_count: u32,
    slab_ptr: *const u8,
    slab_len: u32,
    default_backend_id: u32,
    out_visual_dirty_ids: *mut u32,
    max_visual_dirty_ids: u32,
    out_visual_dirty_count: *mut u32,
) -> i32 {
    let Some(eng) = engine.as_mut() else {
        return NS_MASON_ERR_NULL_PTR;
    };
    drain_android_batch(
        eng,
        ops_ptr,
        op_count,
        slab_ptr,
        slab_len,
        default_backend_id,
        out_visual_dirty_ids,
        max_visual_dirty_ids,
        out_visual_dirty_count,
    )
}

#[no_mangle]
pub unsafe extern "C" fn ns_mason_compute_and_collect(
    engine: *mut MasonEngine,
    root_id: NodeId,
    avail_width: f32,
    avail_height: f32,
    out_rects: *mut NsLayoutRect,
    max_rects: u32,
) -> i32 {
    let Some(eng) = engine.as_mut() else {
        return NS_MASON_ERR_NULL_PTR;
    };
    if out_rects.is_null() || max_rects == 0 {
        eng.compute_and_collect(root_id, avail_width, avail_height, None)
    } else {
        let slice = core::slice::from_raw_parts_mut(out_rects, max_rects as usize);
        eng.compute_and_collect(root_id, avail_width, avail_height, Some(slice))
    }
}

#[no_mangle]
pub unsafe extern "C" fn ns_mason_get_rect(
    engine: *const MasonEngine,
    node_id: NodeId,
    out_rect: *mut NsLayoutRect,
) -> i32 {
    let Some(eng) = engine.as_ref() else {
        return NS_MASON_ERR_NULL_PTR;
    };
    let Some(out) = out_rect.as_mut() else {
        return NS_MASON_ERR_NULL_PTR;
    };
    let Some(rect) = eng.get_rect(node_id) else {
        return NS_MASON_ERR_INVALID_NODE;
    };
    *out = rect;
    NS_MASON_OK
}

#[no_mangle]
pub unsafe extern "C" fn ns_mason_get_stats(
    engine: *const MasonEngine,
    out_stats: *mut NsMasonStats,
) -> i32 {
    let Some(eng) = engine.as_ref() else {
        return NS_MASON_ERR_NULL_PTR;
    };
    let Some(out) = out_stats.as_mut() else {
        return NS_MASON_ERR_NULL_PTR;
    };
    *out = eng.get_stats();
    NS_MASON_OK
}

#[no_mangle]
pub unsafe extern "C" fn ns_mason_set_viewport_basis(
    engine: *mut MasonEngine,
    vw: f32,
    vh: f32,
    root_font_px: f32,
    dpi_scale: f32,
) -> i32 {
    let Some(eng) = engine.as_mut() else {
        return NS_MASON_ERR_NULL_PTR;
    };
    eng.set_viewport_basis(vw, vh, root_font_px, dpi_scale)
}

#[no_mangle]
pub unsafe extern "C" fn ns_mason_apply_css_block(
    engine: *mut MasonEngine,
    node_id: NodeId,
    css_utf8: *const u8,
    css_len: usize,
) -> i32 {
    let Some(eng) = engine.as_mut() else {
        return NS_MASON_ERR_NULL_PTR;
    };
    let s = if css_len == 0 {
        ""
    } else {
        if css_utf8.is_null() {
            return NS_MASON_ERR_NULL_PTR;
        }
        let bytes = core::slice::from_raw_parts(css_utf8, css_len);
        match core::str::from_utf8(bytes) {
            Ok(v) => v,
            Err(_) => return NS_MASON_ERR_INVALID_UTF8,
        }
    };
    eng.apply_css_block(node_id, s)
}

/// Extended CSS declaration block applier returning:
/// - `0`: applied, NO layout-affecting or text-measure-affecting fields changed
/// - `1`: applied, layout-affecting or text-measure-affecting fields changed
/// - `< 0`: negative `ns_mason_status_t` error code
#[no_mangle]
pub unsafe extern "C" fn ns_mason_apply_css_block_ex(
    engine: *mut MasonEngine,
    node_id: NodeId,
    css_utf8: *const u8,
    css_len: usize,
) -> i32 {
    let Some(eng) = engine.as_mut() else {
        return NS_MASON_ERR_NULL_PTR;
    };
    let s = if css_len == 0 {
        ""
    } else {
        if css_utf8.is_null() {
            return NS_MASON_ERR_NULL_PTR;
        }
        let bytes = core::slice::from_raw_parts(css_utf8, css_len);
        match core::str::from_utf8(bytes) {
            Ok(v) => v,
            Err(_) => return NS_MASON_ERR_INVALID_UTF8,
        }
    };
    eng.apply_css_block_ex(node_id, s)
}

#[no_mangle]
pub unsafe extern "C" fn ns_mason_get_visual_style(
    engine: *const MasonEngine,
    node_id: NodeId,
    out_visual: *mut NsVisualStyle,
) -> i32 {
    let Some(eng) = engine.as_ref() else {
        return NS_MASON_ERR_NULL_PTR;
    };
    let Some(out) = out_visual.as_mut() else {
        return NS_MASON_ERR_NULL_PTR;
    };
    let Some(vis) = eng.get_visual_style(node_id) else {
        return NS_MASON_ERR_INVALID_NODE;
    };
    *out = vis;
    NS_MASON_OK
}

#[no_mangle]
pub unsafe extern "C" fn ns_mason_get_paint_order(
    engine: *const MasonEngine,
    parent_id: NodeId,
    out_child_ids: *mut NodeId,
    max_children: u32,
) -> i32 {
    let Some(eng) = engine.as_ref() else {
        return NS_MASON_ERR_NULL_PTR;
    };
    if out_child_ids.is_null() || max_children == 0 {
        eng.get_paint_order(parent_id, None)
    } else {
        let slice = core::slice::from_raw_parts_mut(out_child_ids, max_children as usize);
        eng.get_paint_order(parent_id, Some(slice))
    }
}
