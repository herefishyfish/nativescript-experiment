//! CSS Logical Properties mapping & physical-vs-logical last-write-wins tracking.
//!
//! Supports `direction: ltr | rtl` and `writing-mode: horizontal-tb | vertical-rl | vertical-lr` for:
//! - `margin-inline*`, `margin-block*`
//! - `padding-inline*`, `padding-block*`
//! - `inset`, `inset-inline*`, `inset-block*`
//! - `inline-size`, `block-size`, `min-inline-size`, `max-inline-size`, `min-block-size`, `max-block-size`
//! - `border-inline*`, `border-block*` (shorthand, width, color, style)
//! - `border-start-start-radius`, `border-start-end-radius`, `border-end-start-radius`, `border-end-end-radius`

use taffy::geometry::{Rect, Size};
use taffy::style::{Dimension, LengthPercentage, LengthPercentageAuto};

pub const DIR_LTR: u8 = 0;
pub const DIR_RTL: u8 = 1;

pub const WRITING_HORIZONTAL_TB: u8 = 0;
pub const WRITING_VERTICAL_RL: u8 = 1;
pub const WRITING_VERTICAL_LR: u8 = 2;

/// Physical box side indexed TRBL (0=Top, 1=Right, 2=Bottom, 3=Left).
#[repr(u8)]
#[derive(Copy, Clone, Debug, PartialEq, Eq)]
pub enum PhysicalEdge {
    Top = 0,
    Right = 1,
    Bottom = 2,
    Left = 3,
}

/// Logical flow-relative box side.
#[repr(u8)]
#[derive(Copy, Clone, Debug, PartialEq, Eq)]
pub enum LogicalEdge {
    InlineStart = 0,
    InlineEnd = 1,
    BlockStart = 2,
    BlockEnd = 3,
}

/// Physical corner indexed TL, TR, BR, BL.
#[repr(u8)]
#[derive(Copy, Clone, Debug, PartialEq, Eq)]
pub enum PhysicalCorner {
    TopLeft = 0,
    TopRight = 1,
    BottomRight = 2,
    BottomLeft = 3,
}

/// Logical flow-relative corner (`start-start`, `start-end`, `end-start`, `end-end`).
#[repr(u8)]
#[derive(Copy, Clone, Debug, PartialEq, Eq)]
pub enum LogicalCorner {
    StartStart = 0,
    StartEnd = 1,
    EndStart = 2,
    EndEnd = 3,
}

/// Map a logical edge to a physical edge for the given `(direction, writing_mode)`.
#[inline]
pub const fn map_logical_edge(edge: LogicalEdge, direction: u8, writing_mode: u8) -> PhysicalEdge {
    let rtl = direction == DIR_RTL;
    match writing_mode {
        WRITING_VERTICAL_RL => match edge {
            LogicalEdge::InlineStart => if rtl { PhysicalEdge::Bottom } else { PhysicalEdge::Top },
            LogicalEdge::InlineEnd => if rtl { PhysicalEdge::Top } else { PhysicalEdge::Bottom },
            LogicalEdge::BlockStart => PhysicalEdge::Right,
            LogicalEdge::BlockEnd => PhysicalEdge::Left,
        },
        WRITING_VERTICAL_LR => match edge {
            LogicalEdge::InlineStart => if rtl { PhysicalEdge::Bottom } else { PhysicalEdge::Top },
            LogicalEdge::InlineEnd => if rtl { PhysicalEdge::Top } else { PhysicalEdge::Bottom },
            LogicalEdge::BlockStart => PhysicalEdge::Left,
            LogicalEdge::BlockEnd => PhysicalEdge::Right,
        },
        _ => match edge {
            // horizontal-tb
            LogicalEdge::InlineStart => if rtl { PhysicalEdge::Right } else { PhysicalEdge::Left },
            LogicalEdge::InlineEnd => if rtl { PhysicalEdge::Left } else { PhysicalEdge::Right },
            LogicalEdge::BlockStart => PhysicalEdge::Top,
            LogicalEdge::BlockEnd => PhysicalEdge::Bottom,
        },
    }
}

/// Returns `true` when the inline axis is horizontal (`writing-mode: horizontal-tb`).
#[inline]
pub const fn is_inline_horizontal(writing_mode: u8) -> bool {
    writing_mode == WRITING_HORIZONTAL_TB
}

/// Map a logical corner to a physical corner for the given `(direction, writing_mode)`.
#[inline]
pub const fn map_logical_corner(
    corner: LogicalCorner,
    direction: u8,
    writing_mode: u8,
) -> PhysicalCorner {
    let (b_edge, i_edge) = match corner {
        LogicalCorner::StartStart => (LogicalEdge::BlockStart, LogicalEdge::InlineStart),
        LogicalCorner::StartEnd => (LogicalEdge::BlockStart, LogicalEdge::InlineEnd),
        LogicalCorner::EndStart => (LogicalEdge::BlockEnd, LogicalEdge::InlineStart),
        LogicalCorner::EndEnd => (LogicalEdge::BlockEnd, LogicalEdge::InlineEnd),
    };
    let p1 = map_logical_edge(b_edge, direction, writing_mode);
    let p2 = map_logical_edge(i_edge, direction, writing_mode);
    match (p1, p2) {
        (PhysicalEdge::Top, PhysicalEdge::Left) | (PhysicalEdge::Left, PhysicalEdge::Top) => {
            PhysicalCorner::TopLeft
        }
        (PhysicalEdge::Top, PhysicalEdge::Right) | (PhysicalEdge::Right, PhysicalEdge::Top) => {
            PhysicalCorner::TopRight
        }
        (PhysicalEdge::Bottom, PhysicalEdge::Right)
        | (PhysicalEdge::Right, PhysicalEdge::Bottom) => PhysicalCorner::BottomRight,
        _ => PhysicalCorner::BottomLeft,
    }
}

/// Helper for indexing a Taffy `Rect<T>` by `PhysicalEdge`.
#[inline]
pub fn set_rect_edge<T>(rect: &mut Rect<T>, edge: PhysicalEdge, value: T) {
    match edge {
        PhysicalEdge::Top => rect.top = value,
        PhysicalEdge::Right => rect.right = value,
        PhysicalEdge::Bottom => rect.bottom = value,
        PhysicalEdge::Left => rect.left = value,
    }
}

#[derive(Copy, Clone, Debug)]
struct Stamped<T: Copy> {
    val: T,
    seq: u32,
}

/// Lazily-allocated per-node physical-vs-logical precedence store.
///
/// Tracks the write sequence number (`seq`) of every physical and logical property written to a
/// node so that changing `direction` (`ltr` <-> `rtl`) or `writing-mode` dynamically re-resolves
/// all logical properties while strictly respecting CSS last-write-wins precedence against
/// physical properties.
#[derive(Clone, Debug, Default)]
pub struct LogicalStore {
    seq: u32,
    // Physical values + stamps [Top, Right, Bottom, Left]
    phys_margin: [Option<Stamped<LengthPercentageAuto>>; 4],
    log_margin: [Option<Stamped<LengthPercentageAuto>>; 4],

    phys_padding: [Option<Stamped<LengthPercentage>>; 4],
    log_padding: [Option<Stamped<LengthPercentage>>; 4],

    phys_inset: [Option<Stamped<LengthPercentageAuto>>; 4],
    log_inset: [Option<Stamped<LengthPercentageAuto>>; 4],

    phys_border_w: [Option<Stamped<LengthPercentage>>; 4],
    log_border_w: [Option<Stamped<LengthPercentage>>; 4],

    phys_border_c: [Option<Stamped<u32>>; 4],
    log_border_c: [Option<Stamped<u32>>; 4],

    phys_border_s: [Option<Stamped<u8>>; 4],
    log_border_s: [Option<Stamped<u8>>; 4],

    // Size [0=width, 1=height] vs logical [0=inline, 1=block]
    phys_size: [Option<Stamped<Dimension>>; 2],
    log_size: [Option<Stamped<Dimension>>; 2],

    phys_min_size: [Option<Stamped<Dimension>>; 2],
    log_min_size: [Option<Stamped<Dimension>>; 2],

    phys_max_size: [Option<Stamped<Dimension>>; 2],
    log_max_size: [Option<Stamped<Dimension>>; 2],

    // Border radius: (rx, ry, is_pct)
    phys_radius: [Option<Stamped<(f32, f32, u8)>>; 4],
    log_radius: [Option<Stamped<(f32, f32, u8)>>; 4],
}

impl LogicalStore {
    #[inline]
    fn next_seq(&mut self) -> u32 {
        self.seq = self.seq.wrapping_add(1);
        if self.seq == 0 {
            self.seq = 1;
        }
        self.seq
    }

    pub fn set_phys_margin(&mut self, edge: PhysicalEdge, val: LengthPercentageAuto) {
        let seq = self.next_seq();
        self.phys_margin[edge as usize] = Some(Stamped { val, seq });
    }
    pub fn set_log_margin(&mut self, edge: LogicalEdge, val: LengthPercentageAuto) {
        let seq = self.next_seq();
        self.log_margin[edge as usize] = Some(Stamped { val, seq });
    }

    pub fn set_phys_padding(&mut self, edge: PhysicalEdge, val: LengthPercentage) {
        let seq = self.next_seq();
        self.phys_padding[edge as usize] = Some(Stamped { val, seq });
    }
    pub fn set_log_padding(&mut self, edge: LogicalEdge, val: LengthPercentage) {
        let seq = self.next_seq();
        self.log_padding[edge as usize] = Some(Stamped { val, seq });
    }

    pub fn set_phys_inset(&mut self, edge: PhysicalEdge, val: LengthPercentageAuto) {
        let seq = self.next_seq();
        self.phys_inset[edge as usize] = Some(Stamped { val, seq });
    }
    pub fn set_log_inset(&mut self, edge: LogicalEdge, val: LengthPercentageAuto) {
        let seq = self.next_seq();
        self.log_inset[edge as usize] = Some(Stamped { val, seq });
    }

    pub fn set_phys_border_width(&mut self, edge: PhysicalEdge, val: LengthPercentage) {
        let seq = self.next_seq();
        self.phys_border_w[edge as usize] = Some(Stamped { val, seq });
    }
    pub fn set_log_border_width(&mut self, edge: LogicalEdge, val: LengthPercentage) {
        let seq = self.next_seq();
        self.log_border_w[edge as usize] = Some(Stamped { val, seq });
    }

    pub fn set_phys_border_color(&mut self, edge: PhysicalEdge, rgba: u32) {
        let seq = self.next_seq();
        self.phys_border_c[edge as usize] = Some(Stamped { val: rgba, seq });
    }
    pub fn set_log_border_color(&mut self, edge: LogicalEdge, rgba: u32) {
        let seq = self.next_seq();
        self.log_border_c[edge as usize] = Some(Stamped { val: rgba, seq });
    }

    pub fn set_phys_border_style(&mut self, edge: PhysicalEdge, style: u8) {
        let seq = self.next_seq();
        self.phys_border_s[edge as usize] = Some(Stamped { val: style, seq });
    }
    pub fn set_log_border_style(&mut self, edge: LogicalEdge, style: u8) {
        let seq = self.next_seq();
        self.log_border_s[edge as usize] = Some(Stamped { val: style, seq });
    }

    pub fn set_phys_size(&mut self, is_height: bool, val: Dimension) {
        let seq = self.next_seq();
        self.phys_size[is_height as usize] = Some(Stamped { val, seq });
    }
    pub fn set_log_size(&mut self, is_block: bool, val: Dimension) {
        let seq = self.next_seq();
        self.log_size[is_block as usize] = Some(Stamped { val, seq });
    }

    pub fn set_phys_min_size(&mut self, is_height: bool, val: Dimension) {
        let seq = self.next_seq();
        self.phys_min_size[is_height as usize] = Some(Stamped { val, seq });
    }
    pub fn set_log_min_size(&mut self, is_block: bool, val: Dimension) {
        let seq = self.next_seq();
        self.log_min_size[is_block as usize] = Some(Stamped { val, seq });
    }

    pub fn set_phys_max_size(&mut self, is_height: bool, val: Dimension) {
        let seq = self.next_seq();
        self.phys_max_size[is_height as usize] = Some(Stamped { val, seq });
    }
    pub fn set_log_max_size(&mut self, is_block: bool, val: Dimension) {
        let seq = self.next_seq();
        self.log_max_size[is_block as usize] = Some(Stamped { val, seq });
    }

    pub fn set_phys_radius(&mut self, corner: PhysicalCorner, rx: f32, ry: f32, is_pct: u8) {
        let seq = self.next_seq();
        self.phys_radius[corner as usize] = Some(Stamped {
            val: (rx, ry, is_pct),
            seq,
        });
    }
    pub fn set_log_radius(&mut self, corner: LogicalCorner, rx: f32, ry: f32, is_pct: u8) {
        let seq = self.next_seq();
        self.log_radius[corner as usize] = Some(Stamped {
            val: (rx, ry, is_pct),
            seq,
        });
    }

    /// Resolve all recorded physical + logical edges/sizes/radii into target Taffy & border fields
    /// for the active `(direction, writing_mode)`.
    #[allow(clippy::too_many_arguments)]
    pub fn resolve_all(
        &self,
        direction: u8,
        writing_mode: u8,
        margin: &mut Rect<LengthPercentageAuto>,
        padding: &mut Rect<LengthPercentage>,
        inset: &mut Rect<LengthPercentageAuto>,
        border: &mut Rect<LengthPercentage>,
        size: &mut Size<Dimension>,
        min_size: &mut Size<Dimension>,
        max_size: &mut Size<Dimension>,
        border_w_visual: Option<&mut [f32; 4]>,
        border_c_visual: Option<&mut [u32; 4]>,
        border_s_visual: Option<&mut [u8; 4]>,
        radius_visual: Option<(&mut [f32; 4], &mut [f32; 4], &mut [u8; 4])>,
    ) {
        resolve_edges_rect(
            &self.phys_margin,
            &self.log_margin,
            direction,
            writing_mode,
            margin,
            LengthPercentageAuto::Length(0.0),
        );
        resolve_edges_rect(
            &self.phys_padding,
            &self.log_padding,
            direction,
            writing_mode,
            padding,
            LengthPercentage::Length(0.0),
        );
        resolve_edges_rect(
            &self.phys_inset,
            &self.log_inset,
            direction,
            writing_mode,
            inset,
            LengthPercentageAuto::Auto,
        );
        resolve_edges_rect(
            &self.phys_border_w,
            &self.log_border_w,
            direction,
            writing_mode,
            border,
            LengthPercentage::Length(0.0),
        );

        resolve_axis_pair(&self.phys_size, &self.log_size, writing_mode, size);
        resolve_axis_pair(&self.phys_min_size, &self.log_min_size, writing_mode, min_size);
        resolve_axis_pair(&self.phys_max_size, &self.log_max_size, writing_mode, max_size);

        if let Some(bw) = border_w_visual {
            let has_log = self.log_border_w.iter().any(|x| x.is_some());
            let resolved = resolve_edges_array(
                &self.phys_border_w,
                &self.log_border_w,
                direction,
                writing_mode,
            );
            for i in 0..4 {
                if let Some(lp) = resolved[i] {
                    bw[i] = match lp {
                        LengthPercentage::Length(v) => v,
                        LengthPercentage::Percent(p) => p,
                    };
                } else if has_log {
                    bw[i] = 0.0;
                }
            }
        }
        if let Some(bc) = border_c_visual {
            let resolved = resolve_edges_array(
                &self.phys_border_c,
                &self.log_border_c,
                direction,
                writing_mode,
            );
            for i in 0..4 {
                if let Some(c) = resolved[i] {
                    bc[i] = c;
                }
            }
        }
        if let Some(bs) = border_s_visual {
            let has_log = self.log_border_s.iter().any(|x| x.is_some());
            let resolved = resolve_edges_array(
                &self.phys_border_s,
                &self.log_border_s,
                direction,
                writing_mode,
            );
            for i in 0..4 {
                if let Some(s) = resolved[i] {
                    bs[i] = s;
                } else if has_log {
                    bs[i] = 0;
                }
            }
        }
        if let Some((rx, ry, is_pct)) = radius_visual {
            let has_log = self.log_radius.iter().any(|x| x.is_some());
            let mut best: [Option<Stamped<(f32, f32, u8)>>; 4] = self.phys_radius;
            for l_idx in 0..4 {
                if let Some(st) = self.log_radius[l_idx] {
                    let lc = match l_idx {
                        0 => LogicalCorner::StartStart,
                        1 => LogicalCorner::StartEnd,
                        2 => LogicalCorner::EndStart,
                        _ => LogicalCorner::EndEnd,
                    };
                    let pc = map_logical_corner(lc, direction, writing_mode) as usize;
                    if best[pc].map(|cur| st.seq > cur.seq).unwrap_or(true) {
                        best[pc] = Some(st);
                    }
                }
            }
            for i in 0..4 {
                if let Some(st) = best[i] {
                    rx[i] = st.val.0;
                    ry[i] = st.val.1;
                    is_pct[i] = st.val.2;
                } else if has_log {
                    rx[i] = 0.0;
                    ry[i] = 0.0;
                    is_pct[i] = 0;
                }
            }
        }
    }
}

fn resolve_edges_array<T: Copy>(
    phys: &[Option<Stamped<T>>; 4],
    log: &[Option<Stamped<T>>; 4],
    direction: u8,
    writing_mode: u8,
) -> [Option<T>; 4] {
    let mut best: [Option<Stamped<T>>; 4] = *phys;
    for l_idx in 0..4 {
        if let Some(st) = log[l_idx] {
            let le = match l_idx {
                0 => LogicalEdge::InlineStart,
                1 => LogicalEdge::InlineEnd,
                2 => LogicalEdge::BlockStart,
                _ => LogicalEdge::BlockEnd,
            };
            let pe = map_logical_edge(le, direction, writing_mode) as usize;
            if best[pe].map(|cur| st.seq > cur.seq).unwrap_or(true) {
                best[pe] = Some(st);
            }
        }
    }
    [
        best[0].map(|s| s.val),
        best[1].map(|s| s.val),
        best[2].map(|s| s.val),
        best[3].map(|s| s.val),
    ]
}

fn resolve_edges_rect<T: Copy>(
    phys: &[Option<Stamped<T>>; 4],
    log: &[Option<Stamped<T>>; 4],
    direction: u8,
    writing_mode: u8,
    rect: &mut Rect<T>,
    default_val: T,
) {
    let has_any_log = log.iter().any(|x| x.is_some());
    let has_any_phys = phys.iter().any(|x| x.is_some());
    if !has_any_log && !has_any_phys {
        return;
    }
    let resolved = resolve_edges_array(phys, log, direction, writing_mode);
    // When logical properties exist, reset unmapped edges to default so switching LTR <-> RTL
    // clears the previously-mapped physical side cleanly.
    if has_any_log {
        rect.top = resolved[0].unwrap_or(default_val);
        rect.right = resolved[1].unwrap_or(default_val);
        rect.bottom = resolved[2].unwrap_or(default_val);
        rect.left = resolved[3].unwrap_or(default_val);
    } else {
        if let Some(v) = resolved[0] {
            rect.top = v;
        }
        if let Some(v) = resolved[1] {
            rect.right = v;
        }
        if let Some(v) = resolved[2] {
            rect.bottom = v;
        }
        if let Some(v) = resolved[3] {
            rect.left = v;
        }
    }
}

fn resolve_axis_pair(
    phys: &[Option<Stamped<Dimension>>; 2],
    log: &[Option<Stamped<Dimension>>; 2],
    writing_mode: u8,
    target: &mut Size<Dimension>,
) {
    let has_any_log = log[0].is_some() || log[1].is_some();
    if !has_any_log && phys[0].is_none() && phys[1].is_none() {
        return;
    }
    let mut best = *phys;
    let inline_is_w = is_inline_horizontal(writing_mode);
    if let Some(st) = log[0] {
        let p_idx = if inline_is_w { 0 } else { 1 };
        if best[p_idx].map(|cur| st.seq > cur.seq).unwrap_or(true) {
            best[p_idx] = Some(st);
        }
    }
    if let Some(st) = log[1] {
        let p_idx = if inline_is_w { 1 } else { 0 };
        if best[p_idx].map(|cur| st.seq > cur.seq).unwrap_or(true) {
            best[p_idx] = Some(st);
        }
    }
    if has_any_log {
        target.width = best[0].map(|s| s.val).unwrap_or(Dimension::Auto);
        target.height = best[1].map(|s| s.val).unwrap_or(Dimension::Auto);
    } else {
        if let Some(s) = best[0] {
            target.width = s.val;
        }
        if let Some(s) = best[1] {
            target.height = s.val;
        }
    }
}
