use taffy::compute::compute_hidden_layout;
use taffy::geometry::{Rect, Size};
use taffy::style::AvailableSpace;
use taffy::tree::{LayoutInput, LayoutOutput, RunMode};

use crate::types::MobileGridTrack;

use super::helpers::{
    collect_children, finalize_outer_size, measure_child, place_child_aligned,
    resolve_container_box, resolve_dim, resolve_lp, resolve_margin,
};
use super::MobileLayoutTree;

/// NativeScript `GridLayout` (`rows`/`columns` with `auto`, `px`, `*` / `2*`, 0-based `row`/`col`/`rowSpan`/`colSpan`).
pub fn compute_mobile_grid_layout<T: MobileLayoutTree>(
    tree: &mut T,
    node_id: taffy::NodeId,
    inputs: LayoutInput,
) -> LayoutOutput {
    let (rbox, mut rows, mut cols, r_gap_lp, c_gap_lp, style_clone) = {
        let style = tree.mobile_node_style(node_id);
        (
            resolve_container_box(style, inputs),
            style.mobile.grid_rows.clone(),
            style.mobile.grid_cols.clone(),
            style.taffy.gap.height,
            style.taffy.gap.width,
            style.clone(),
        )
    };

    if rows.is_empty() {
        rows.push(MobileGridTrack::Star(1.0));
    }
    if cols.is_empty() {
        cols.push(MobileGridTrack::Star(1.0));
    }

    let n_r = rows.len();
    let n_c = cols.len();
    let r_gap = resolve_lp(r_gap_lp, rbox.inner_avail_h);
    let c_gap = resolve_lp(c_gap_lp, rbox.inner_avail_w);
    let parent_inner = Size {
        width: rbox.inner_avail_w,
        height: rbox.inner_avail_h,
    };

    let mut col_w = vec![0.0f32; n_c];
    let mut row_h = vec![0.0f32; n_r];
    let mut star_sum_w = 0.0f32;
    let mut star_sum_h = 0.0f32;

    for (c, &tr) in cols.iter().enumerate() {
        match tr {
            MobileGridTrack::Pixel(v) => col_w[c] = v.max(0.0),
            MobileGridTrack::Star(w) => star_sum_w += w.max(0.0),
            MobileGridTrack::Auto => {}
        }
    }
    for (r, &tr) in rows.iter().enumerate() {
        match tr {
            MobileGridTrack::Pixel(v) => row_h[r] = v.max(0.0),
            MobileGridTrack::Star(w) => star_sum_h += w.max(0.0),
            MobileGridTrack::Auto => {}
        }
    }

    let children = collect_children(tree, node_id);
    struct CellChild {
        cid: taffy::NodeId,
        order: u32,
        r: usize,
        c: usize,
        rs: usize,
        cs: usize,
        margin: Rect<f32>,
        h_align: u8,
        v_align: u8,
        measured: Size<f32>,
        collapsed: bool,
    }

    let mut cells: Vec<CellChild> = Vec::with_capacity(children.len());
    for (order, &cid) in children.iter().enumerate() {
        if tree.mobile_is_collapsed(cid) {
            cells.push(CellChild {
                cid,
                order: order as u32,
                r: 0,
                c: 0,
                rs: 1,
                cs: 1,
                margin: Rect::zero(),
                h_align: 0,
                v_align: 0,
                measured: Size::ZERO,
                collapsed: true,
            });
            continue;
        }
        let (r, c, rs, cs, margin, h_align, v_align) = {
            let st = tree.mobile_node_style(cid);
            let r = (st.mobile.grid_row as usize).min(n_r - 1);
            let c = (st.mobile.grid_col as usize).min(n_c - 1);
            let rs = (st.mobile.grid_row_span as usize).clamp(1, n_r - r);
            let cs = (st.mobile.grid_col_span as usize).clamp(1, n_c - c);
            (
                r,
                c,
                rs,
                cs,
                resolve_margin(st, parent_inner.width),
                st.mobile.h_align,
                st.mobile.v_align,
            )
        };
        cells.push(CellChild {
            cid,
            order: order as u32,
            r,
            c,
            rs,
            cs,
            margin,
            h_align,
            v_align,
            measured: Size::ZERO,
            collapsed: false,
        });
    }

    // Pass 1: measure children in Auto tracks
    for cell in &mut cells {
        if cell.collapsed {
            continue;
        }
        let auto_c = cell.cs == 1 && matches!(cols[cell.c], MobileGridTrack::Auto);
        let auto_r = cell.rs == 1 && matches!(rows[cell.r], MobileGridTrack::Auto);
        if !auto_c && !auto_r {
            continue;
        }
        let mh = cell.margin.left + cell.margin.right;
        let mv = cell.margin.top + cell.margin.bottom;

        let aw = if cell.cs == 1 && matches!(cols[cell.c], MobileGridTrack::Pixel(_)) {
            AvailableSpace::Definite((col_w[cell.c] - mh).max(0.0))
        } else if auto_c {
            AvailableSpace::MaxContent
        } else {
            rbox.inner_avail_w
                .map(|w| AvailableSpace::Definite((w - mh).max(0.0)))
                .unwrap_or(AvailableSpace::MaxContent)
        };
        let ah = if cell.rs == 1 && matches!(rows[cell.r], MobileGridTrack::Pixel(_)) {
            AvailableSpace::Definite((row_h[cell.r] - mv).max(0.0))
        } else if auto_r {
            AvailableSpace::MaxContent
        } else {
            rbox.inner_avail_h
                .map(|h| AvailableSpace::Definite((h - mv).max(0.0)))
                .unwrap_or(AvailableSpace::MaxContent)
        };

        let sz = measure_child(tree, cell.cid, None, None, aw, ah, parent_inner);
        cell.measured = sz;
        if auto_c {
            col_w[cell.c] = col_w[cell.c].max(sz.width + mh);
        }
        if auto_r {
            row_h[cell.r] = row_h[cell.r].max(sz.height + mv);
        }
    }

    // Distribute remaining definite space to Star tracks
    let used_w = c_gap * (n_c.saturating_sub(1) as f32)
        + cols
            .iter()
            .enumerate()
            .filter(|&(_, tr)| !matches!(tr, MobileGridTrack::Star(_)))
            .map(|(i, _)| col_w[i])
            .sum::<f32>();
    let used_h = r_gap * (n_r.saturating_sub(1) as f32)
        + rows
            .iter()
            .enumerate()
            .filter(|&(_, tr)| !matches!(tr, MobileGridTrack::Star(_)))
            .map(|(i, _)| row_h[i])
            .sum::<f32>();

    if star_sum_w > 0.0 {
        if let Some(avail_w) = rbox.inner_avail_w {
            let rem = (avail_w - used_w).max(0.0);
            for (c, &tr) in cols.iter().enumerate() {
                if let MobileGridTrack::Star(w) = tr {
                    col_w[c] = rem * (w / star_sum_w);
                }
            }
        }
    }
    if star_sum_h > 0.0 {
        if let Some(avail_h) = rbox.inner_avail_h {
            let rem = (avail_h - used_h).max(0.0);
            for (r, &tr) in rows.iter().enumerate() {
                if let MobileGridTrack::Star(w) = tr {
                    row_h[r] = rem * (w / star_sum_h);
                }
            }
        }
    }

    // Pass 2: measure all children in resolved column widths to finalize auto rows & unbound stars
    for cell in &mut cells {
        if cell.collapsed {
            continue;
        }
        let cell_w: f32 = c_gap * (cell.cs.saturating_sub(1) as f32)
            + (0..cell.cs).map(|k| col_w[cell.c + k]).sum::<f32>();
        let cell_h: f32 = r_gap * (cell.rs.saturating_sub(1) as f32)
            + (0..cell.rs).map(|k| row_h[cell.r + k]).sum::<f32>();
        let mh = cell.margin.left + cell.margin.right;
        let mv = cell.margin.top + cell.margin.bottom;

        let col_star_unbound =
            matches!(cols[cell.c], MobileGridTrack::Star(_)) && rbox.inner_avail_w.is_none();
        let row_is_auto = cell.rs == 1 && matches!(rows[cell.r], MobileGridTrack::Auto);
        let row_star_unbound =
            matches!(rows[cell.r], MobileGridTrack::Star(_)) && rbox.inner_avail_h.is_none();

        let (has_exp_w, has_exp_h) = {
            let cs = tree.mobile_node_style(cell.cid);
            (
                resolve_dim(cs.taffy.size.width, Some(cell_w)).is_some(),
                resolve_dim(cs.taffy.size.height, Some(cell_h)).is_some(),
            )
        };

        let kw = if !col_star_unbound && cell.h_align == 0 && !has_exp_w {
            Some((cell_w - mh).max(0.0))
        } else {
            None
        };
        let kh = if !row_is_auto && !row_star_unbound && cell.v_align == 0 && !has_exp_h {
            Some((cell_h - mv).max(0.0))
        } else {
            None
        };
        let aw = if col_star_unbound {
            AvailableSpace::MaxContent
        } else {
            AvailableSpace::Definite((cell_w - mh).max(0.0))
        };
        let ah = if row_is_auto || row_star_unbound {
            AvailableSpace::MaxContent
        } else {
            AvailableSpace::Definite((cell_h - mv).max(0.0))
        };

        let sz = measure_child(tree, cell.cid, kw, kh, aw, ah, parent_inner);
        cell.measured = sz;
        if row_is_auto {
            row_h[cell.r] = row_h[cell.r].max(sz.height + mv);
        }
        if col_star_unbound && cell.cs == 1 {
            col_w[cell.c] = col_w[cell.c].max(sz.width + mh);
        }
        if row_star_unbound && cell.rs == 1 {
            row_h[cell.r] = row_h[cell.r].max(sz.height + mv);
        }
    }

    let total_w = c_gap * (n_c.saturating_sub(1) as f32) + col_w.iter().sum::<f32>();
    let total_h = r_gap * (n_r.saturating_sub(1) as f32) + row_h.iter().sum::<f32>();
    let outer = finalize_outer_size(&rbox, &style_clone, total_w, total_h);

    if inputs.run_mode == RunMode::PerformLayout {
        // Re-distribute stars against final outer size if container was stretched/constrained
        let final_inner_w = (outer.width - rbox.pb_sum.width).max(0.0);
        let final_inner_h = (outer.height - rbox.pb_sum.height).max(0.0);
        if star_sum_w > 0.0 && rbox.inner_avail_w.is_none() {
            let fixed_w = c_gap * (n_c.saturating_sub(1) as f32)
                + cols
                    .iter()
                    .enumerate()
                    .filter(|&(_, tr)| !matches!(tr, MobileGridTrack::Star(_)))
                    .map(|(i, _)| col_w[i])
                    .sum::<f32>();
            let rem = (final_inner_w - fixed_w).max(0.0);
            for (c, &tr) in cols.iter().enumerate() {
                if let MobileGridTrack::Star(w) = tr {
                    col_w[c] = rem * (w / star_sum_w);
                }
            }
        }
        if star_sum_h > 0.0 && rbox.inner_avail_h.is_none() {
            let fixed_h = r_gap * (n_r.saturating_sub(1) as f32)
                + rows
                    .iter()
                    .enumerate()
                    .filter(|&(_, tr)| !matches!(tr, MobileGridTrack::Star(_)))
                    .map(|(i, _)| row_h[i])
                    .sum::<f32>();
            let rem = (final_inner_h - fixed_h).max(0.0);
            for (r, &tr) in rows.iter().enumerate() {
                if let MobileGridTrack::Star(w) = tr {
                    row_h[r] = rem * (w / star_sum_h);
                }
            }
        }

        let mut col_x = Vec::with_capacity(n_c);
        let mut cx = rbox.pb.left;
        for (c, &w) in col_w.iter().enumerate() {
            if c > 0 {
                cx += c_gap;
            }
            col_x.push(cx);
            cx += w;
        }

        let mut row_y = Vec::with_capacity(n_r);
        let mut ry = rbox.pb.top;
        for (r, &h) in row_h.iter().enumerate() {
            if r > 0 {
                ry += r_gap;
            }
            row_y.push(ry);
            ry += h;
        }

        let final_inner = Size {
            width: Some(final_inner_w),
            height: Some(final_inner_h),
        };

        for cell in cells {
            if cell.collapsed {
                compute_hidden_layout(tree, cell.cid);
                continue;
            }
            let x0 = col_x[cell.c];
            let y0 = row_y[cell.r];
            let x1 = col_x[cell.c + cell.cs - 1] + col_w[cell.c + cell.cs - 1];
            let y1 = row_y[cell.r + cell.rs - 1] + row_h[cell.r + cell.rs - 1];
            place_child_aligned(
                tree,
                cell.cid,
                cell.order,
                x0,
                y0,
                x1,
                y1,
                cell.measured,
                final_inner,
            );
        }
    }

    LayoutOutput::from_outer_size(outer)
}
