//! `MasonEngine`: dense arena + Taffy `LayoutPartialTree` / `CacheTree` / `RoundTree` +
//! hybrid NativeScript mobile containers + view flattening + incremental dirty-rect diffing.

use std::time::Instant;

use taffy::compute::{
    compute_block_layout, compute_flexbox_layout, compute_grid_layout, compute_hidden_layout,
    compute_leaf_layout, compute_root_layout, round_layout,
};
use taffy::geometry::{Point, Rect, Size};
use taffy::style::{
    AvailableSpace, Dimension, Display, FlexDirection, LengthPercentage, LengthPercentageAuto,
    Style,
};
use taffy::style_helpers::TaffyGridLine;
use taffy::tree::{
    Layout, LayoutBlockContainer, LayoutFlexboxContainer, LayoutGridContainer, LayoutInput,
    LayoutOutput, LayoutPartialTree, RequestedAxis, RoundTree, RunMode, SizingMode,
    TraversePartialTree, TraverseTree,
};
use taffy::CacheTree;

use crate::css::calc::CssBasis;
use crate::css::declarations::apply_css_declarations;
use crate::css::visual::{
    NsTextVisual, NsVisualStyle, NS_MASON_VISUAL_HAS_Z_INDEX, NS_MASON_VISUAL_IS_FIXED,
    NS_MASON_VISUAL_IS_STICKY,
};
use crate::flatten::{flatten_subtree, is_node_flattened, FlattenTree};
use crate::grid_parser::GridAreaRect;
use crate::measure::{MeasureBinding, MeasureCache, MeasureCacheKey};
use crate::mobile_layout::{
    compute_absolute_layout, compute_dock_layout, compute_mobile_grid_layout,
    compute_stack_layout, compute_wrap_layout, MobileLayoutTree,
};
use crate::style::{
    apply_edge_f32, apply_style_f32, apply_style_i32, apply_style_str, MobileStyle,
    NodeCalcBindings, NodeStyle, POSITION_FIXED, POSITION_STICKY, PROP_DIRECTION, PROP_GRID_AREA,
    PROP_GRID_TEMPLATE_AREAS, PROP_POSITION_TYPE, PROP_WRITING_MODE, PROP_Z_INDEX,
};
use crate::types::{
    LayoutMode, NodeId, NsLayoutRect, NsMasonStats, NODE_ID_NULL, NS_MASON_ERR_CYCLE,
    NS_MASON_ERR_DUPLICATE_NODE, NS_MASON_ERR_INVALID_ARG, NS_MASON_ERR_INVALID_NODE,
    NS_MASON_NODE_CLIPS, NS_MASON_NODE_COLLAPSED, NS_MASON_NODE_CUSTOM_MEASURE,
    NS_MASON_NODE_TEXT_MEASURE, NS_MASON_OK, NS_MASON_RECT_COLLAPSED, NS_MASON_RECT_DIRTY,
    NS_MASON_RECT_FLATTENED, NS_MASON_RECT_NONE,
};

const SLOT_EMPTY: u32 = u32::MAX;
const DIFF_EPSILON: f32 = 1e-4;

#[derive(Copy, Clone, Debug, PartialEq)]
struct EmittedSnapshot {
    flat_parent_id: NodeId,
    x: f32,
    y: f32,
    width: f32,
    height: f32,
    flat_x: f32,
    flat_y: f32,
    rect_flags: u32,
}

impl EmittedSnapshot {
    #[inline]
    fn approx_eq(&self, other: &Self) -> bool {
        self.flat_parent_id == other.flat_parent_id
            && self.rect_flags == other.rect_flags
            && (self.x - other.x).abs() <= DIFF_EPSILON
            && (self.y - other.y).abs() <= DIFF_EPSILON
            && (self.width - other.width).abs() <= DIFF_EPSILON
            && (self.height - other.height).abs() <= DIFF_EPSILON
            && (self.flat_x - other.flat_x).abs() <= DIFF_EPSILON
            && (self.flat_y - other.flat_y).abs() <= DIFF_EPSILON
    }
}

const LAYOUT_CACHE_CAP: usize = 12;

const ME_HAS_KW: u8 = 1 << 0;
const ME_HAS_KH: u8 = 1 << 1;
const ME_AW_SHIFT: u8 = 2;
const ME_AH_SHIFT: u8 = 4;
const ME_AVAIL_MASK: u8 = 0x03;
const AVAIL_DEF: u8 = 0;
const AVAIL_MIN: u8 = 1;
const AVAIL_MAX: u8 = 2;

#[inline]
fn encode_avail_space(a: AvailableSpace) -> (u8, f32) {
    match a {
        AvailableSpace::Definite(v) => (AVAIL_DEF, v),
        AvailableSpace::MinContent => (AVAIL_MIN, 0.0),
        AvailableSpace::MaxContent => (AVAIL_MAX, 0.0),
    }
}

#[derive(Copy, Clone, Debug)]
struct FinalLayoutEntry {
    known_dimensions: Size<Option<f32>>,
    available_space: Size<AvailableSpace>,
    content: LayoutOutput,
}

/// Compact 28-byte `ComputeSize` cache entry (vs 40 bytes for uncompressed `Size<Option<f32>>` +
/// `Size<AvailableSpace>` + `Size<f32>`), fitting 12 associative entries in 336 bytes — smaller
/// than Taffy's 1-way 9-slot `Cache` while eliminating conflict thrashing on deep flex trees.
#[derive(Copy, Clone, Debug)]
struct MeasureLayoutEntry {
    known_w: f32,
    known_h: f32,
    avail_w: f32,
    avail_h: f32,
    out_w: f32,
    out_h: f32,
    flags: u8,
}

impl MeasureLayoutEntry {
    const EMPTY: Self = Self {
        known_w: 0.0,
        known_h: 0.0,
        avail_w: 0.0,
        avail_h: 0.0,
        out_w: 0.0,
        out_h: 0.0,
        flags: 0,
    };

    #[inline]
    fn from_parts(
        known: Size<Option<f32>>,
        avail: Size<AvailableSpace>,
        size: Size<f32>,
    ) -> Self {
        let mut flags = 0u8;
        let known_w = match known.width {
            Some(v) => {
                flags |= ME_HAS_KW;
                v
            }
            None => 0.0,
        };
        let known_h = match known.height {
            Some(v) => {
                flags |= ME_HAS_KH;
                v
            }
            None => 0.0,
        };
        let (aw_kind, avail_w) = encode_avail_space(avail.width);
        let (ah_kind, avail_h) = encode_avail_space(avail.height);
        flags |= (aw_kind << ME_AW_SHIFT) | (ah_kind << ME_AH_SHIFT);
        Self {
            known_w,
            known_h,
            avail_w,
            avail_h,
            out_w: size.width,
            out_h: size.height,
            flags,
        }
    }

    #[inline]
    fn matches(
        &self,
        kw: Option<f32>,
        kh: Option<f32>,
        aw_kind: u8,
        aw_val: f32,
        ah_kind: u8,
        ah_val: f32,
    ) -> bool {
        let f = self.flags;
        let w_match = match kw {
            Some(w) => ((f & ME_HAS_KW) != 0 && self.known_w == w) || self.out_w == w,
            None => {
                (f & ME_HAS_KW) == 0 && {
                    let ek = (f >> ME_AW_SHIFT) & ME_AVAIL_MASK;
                    ek == aw_kind && (ek != AVAIL_DEF || (self.avail_w - aw_val).abs() < f32::EPSILON)
                }
            }
        };
        if !w_match {
            return false;
        }
        match kh {
            Some(h) => ((f & ME_HAS_KH) != 0 && self.known_h == h) || self.out_h == h,
            None => {
                (f & ME_HAS_KH) == 0 && {
                    let ek = (f >> ME_AH_SHIFT) & ME_AVAIL_MASK;
                    ek == ah_kind && (ek != AVAIL_DEF || (self.avail_h - ah_val).abs() < f32::EPSILON)
                }
            }
        }
    }
}

/// Associative per-node layout cache replacing Taffy's 1-way direct-mapped 9-slot `Cache`.
///
/// Eliminates severe slot-1/slot-2 conflict thrashing in nested alternating row/column flex
/// trees (where `flex-basis: 0` probes `kw=Some(padding+border)` alongside `kw=Some(W)` and
/// `avail_h=Definite(H)` alongside `avail_h=MaxContent` in the same layout pass) while
/// preserving Taffy's exact matching semantics and O(1) `clear()`.
struct LayoutCache {
    final_layout: Option<FinalLayoutEntry>,
    measure_len: u8,
    measure_next: u8,
    measure_entries: [MeasureLayoutEntry; LAYOUT_CACHE_CAP],
}

impl LayoutCache {
    #[inline]
    const fn new() -> Self {
        Self {
            final_layout: None,
            measure_len: 0,
            measure_next: 0,
            measure_entries: [MeasureLayoutEntry::EMPTY; LAYOUT_CACHE_CAP],
        }
    }

    #[inline]
    fn get(
        &self,
        known_dimensions: Size<Option<f32>>,
        available_space: Size<AvailableSpace>,
        run_mode: RunMode,
    ) -> Option<LayoutOutput> {
        match run_mode {
            RunMode::PerformLayout => {
                let entry = self.final_layout?;
                let cached_size = entry.content.size;
                if (known_dimensions.width == entry.known_dimensions.width
                    || known_dimensions.width == Some(cached_size.width))
                    && (known_dimensions.height == entry.known_dimensions.height
                        || known_dimensions.height == Some(cached_size.height))
                    && (known_dimensions.width.is_some()
                        || entry.available_space.width.is_roughly_equal(available_space.width))
                    && (known_dimensions.height.is_some()
                        || entry.available_space.height.is_roughly_equal(available_space.height))
                {
                    Some(entry.content)
                } else {
                    None
                }
            }
            RunMode::ComputeSize => {
                let n = self.measure_len as usize;
                if n == 0 {
                    return None;
                }
                let kw = known_dimensions.width;
                let kh = known_dimensions.height;
                let (aw_kind, aw_val) = encode_avail_space(available_space.width);
                let (ah_kind, ah_val) = encode_avail_space(available_space.height);
                for i in 0..n {
                    let entry = &self.measure_entries[i];
                    if entry.matches(kw, kh, aw_kind, aw_val, ah_kind, ah_val) {
                        return Some(LayoutOutput::from_outer_size(Size {
                            width: entry.out_w,
                            height: entry.out_h,
                        }));
                    }
                }
                None
            }
            RunMode::PerformHiddenLayout => None,
        }
    }

    #[inline]
    fn store(
        &mut self,
        known_dimensions: Size<Option<f32>>,
        available_space: Size<AvailableSpace>,
        run_mode: RunMode,
        layout_output: LayoutOutput,
    ) {
        match run_mode {
            RunMode::PerformLayout => {
                self.final_layout = Some(FinalLayoutEntry {
                    known_dimensions,
                    available_space,
                    content: layout_output,
                });
            }
            RunMode::ComputeSize => {
                let n = self.measure_len as usize;
                let entry = MeasureLayoutEntry::from_parts(
                    known_dimensions,
                    available_space,
                    layout_output.size,
                );
                if n < LAYOUT_CACHE_CAP {
                    self.measure_entries[n] = entry;
                    self.measure_len = (n + 1) as u8;
                } else {
                    let idx = self.measure_next as usize;
                    self.measure_entries[idx] = entry;
                    self.measure_next = if idx + 1 == LAYOUT_CACHE_CAP {
                        0
                    } else {
                        (idx + 1) as u8
                    };
                }
            }
            RunMode::PerformHiddenLayout => {}
        }
    }

    #[inline]
    fn clear(&mut self) {
        self.final_layout = None;
        self.measure_len = 0;
        self.measure_next = 0;
    }
}

#[inline]
fn opt_f32_pair_eq(a: Option<(f32, f32)>, b: Option<(f32, f32)>) -> bool {
    match (a, b) {
        (None, None) => true,
        (Some((ax, ay)), Some((bx, by))) => ax.to_bits() == bx.to_bits() && ay.to_bits() == by.to_bits(),
        _ => false,
    }
}

#[inline]
fn opt_f32_pair4_eq(a: &[Option<(f32, f32)>; 4], b: &[Option<(f32, f32)>; 4]) -> bool {
    opt_f32_pair_eq(a[0], b[0])
        && opt_f32_pair_eq(a[1], b[1])
        && opt_f32_pair_eq(a[2], b[2])
        && opt_f32_pair_eq(a[3], b[3])
}

#[inline]
fn calc_bindings_eq(a: Option<&NodeCalcBindings>, b: Option<&NodeCalcBindings>) -> bool {
    match (a, b) {
        (None, None) => true,
        (Some(x), Some(y)) => {
            opt_f32_pair_eq(x.width, y.width)
                && opt_f32_pair_eq(x.height, y.height)
                && opt_f32_pair_eq(x.min_width, y.min_width)
                && opt_f32_pair_eq(x.min_height, y.min_height)
                && opt_f32_pair_eq(x.max_width, y.max_width)
                && opt_f32_pair_eq(x.max_height, y.max_height)
                && opt_f32_pair_eq(x.flex_basis, y.flex_basis)
                && opt_f32_pair4_eq(&x.margin, &y.margin)
                && opt_f32_pair4_eq(&x.padding, &y.padding)
                && opt_f32_pair4_eq(&x.inset, &y.inset)
        }
        (Some(x), None) => x.is_empty(),
        (None, Some(y)) => y.is_empty(),
    }
}

#[inline]
fn mobile_style_eq(a: &MobileStyle, b: &MobileStyle) -> bool {
    a.orientation == b.orientation
        && a.h_align == b.h_align
        && a.v_align == b.v_align
        && a.dock == b.dock
        && a.stretch_last_child == b.stretch_last_child
        && a.wrap_item_width.to_bits() == b.wrap_item_width.to_bits()
        && a.wrap_item_height.to_bits() == b.wrap_item_height.to_bits()
        && a.abs_left.to_bits() == b.abs_left.to_bits()
        && a.abs_top.to_bits() == b.abs_top.to_bits()
        && a.grid_row == b.grid_row
        && a.grid_col == b.grid_col
        && a.grid_row_span == b.grid_row_span
        && a.grid_col_span == b.grid_col_span
        && a.flex_order == b.flex_order
        && a.grid_rows == b.grid_rows
        && a.grid_cols == b.grid_cols
}

/// Snapshot of layout-affecting `NodeStyle` & node flags used to detect visual-only CSS updates.
struct LayoutStyleSnapshot {
    layout_mode: LayoutMode,
    taffy: Style,
    mobile: MobileStyle,
    css_display: u8,
    css_position: u8,
    css_flex_direction: FlexDirection,
    direction: u8,
    writing_mode: u8,
    css_float: u8,
    css_clear: u8,
    stored_inset: Rect<LengthPercentageAuto>,
    grid_template_areas: Option<Box<Vec<(String, GridAreaRect)>>>,
    grid_area_name: Option<String>,
    calc_bindings: Option<Box<NodeCalcBindings>>,
    has_clip_flag: bool,
    is_collapsed: bool,
}

impl LayoutStyleSnapshot {
    #[inline]
    fn capture(style: &NodeStyle, flags: u32) -> Self {
        Self {
            layout_mode: style.layout_mode,
            taffy: style.taffy.clone(),
            mobile: style.mobile.clone(),
            css_display: style.css_display,
            css_position: style.css_position,
            css_flex_direction: style.css_flex_direction,
            direction: style.direction,
            writing_mode: style.writing_mode,
            css_float: style.css_float,
            css_clear: style.css_clear,
            stored_inset: style.stored_inset,
            grid_template_areas: style.grid_template_areas.clone(),
            grid_area_name: style.grid_area_name.clone(),
            calc_bindings: style.calc_bindings.clone(),
            has_clip_flag: (flags & NS_MASON_NODE_CLIPS) != 0,
            is_collapsed: (flags & NS_MASON_NODE_COLLAPSED) != 0,
        }
    }

    #[inline]
    fn matches(&self, style: &NodeStyle, flags: u32) -> bool {
        self.layout_mode == style.layout_mode
            && self.css_display == style.css_display
            && self.css_position == style.css_position
            && self.css_flex_direction == style.css_flex_direction
            && self.direction == style.direction
            && self.writing_mode == style.writing_mode
            && self.css_float == style.css_float
            && self.css_clear == style.css_clear
            && self.stored_inset == style.stored_inset
            && self.has_clip_flag == ((flags & NS_MASON_NODE_CLIPS) != 0)
            && self.is_collapsed == ((flags & NS_MASON_NODE_COLLAPSED) != 0)
            && self.taffy == style.taffy
            && mobile_style_eq(&self.mobile, &style.mobile)
            && self.grid_area_name == style.grid_area_name
            && self.grid_template_areas == style.grid_template_areas
            && calc_bindings_eq(self.calc_bindings.as_deref(), style.calc_bindings.as_deref())
    }
}

/// Snapshot of typography fields that can affect intrinsic text measurement.
#[derive(Copy, Clone, PartialEq, Eq)]
struct TextMeasureSnapshot {
    font_size_bits: u32,
    font_weight: u16,
    font_style: u8,
    font_stretch: u8,
    line_height_bits: u32,
    line_height_is_px: u8,
    letter_spacing_bits: u32,
    word_spacing_bits: u32,
    white_space: u8,
    text_wrap: u8,
    line_clamp: u16,
    text_transform: u8,
    text_indent_bits: u32,
    text_overflow: u8,
}

impl TextMeasureSnapshot {
    #[inline]
    fn from_text(t: &NsTextVisual) -> Self {
        Self {
            font_size_bits: t.font_size.to_bits(),
            font_weight: t.font_weight,
            font_style: t.font_style,
            font_stretch: t.font_stretch,
            line_height_bits: t.line_height.to_bits(),
            line_height_is_px: t.line_height_is_px,
            letter_spacing_bits: t.letter_spacing.to_bits(),
            word_spacing_bits: t.word_spacing.to_bits(),
            white_space: t.white_space,
            text_wrap: t.text_wrap,
            line_clamp: t.line_clamp,
            text_transform: t.text_transform,
            text_indent_bits: t.text_indent.to_bits(),
            text_overflow: t.text_overflow,
        }
    }

    #[inline]
    fn capture(visual: Option<&NsVisualStyle>) -> Self {
        match visual {
            Some(v) => Self::from_text(&v.text),
            None => Self::from_text(&NsTextVisual::default()),
        }
    }
}

struct NodeEntry {
    alive: bool,
    id: NodeId,
    parent: Option<usize>,
    children: Vec<usize>,
    style: NodeStyle,
    visual: Option<Box<NsVisualStyle>>,
    flags: u32,
    widget_opcode: u8,
    style_gen: u32,
    last_font_family_hash: u64,
    measure: Option<MeasureBinding>,
    measure_cache: MeasureCache,
    taffy_cache: LayoutCache,
    unrounded_layout: Layout,
    final_layout: Layout,
    flat_parent_id: NodeId,
    flat_x: f32,
    flat_y: f32,
    flattened: bool,
    last_emitted: Option<EmittedSnapshot>,
}

impl NodeEntry {
    fn new(id: NodeId, layout_mode: LayoutMode, flags: u32) -> Self {
        Self {
            alive: true,
            id,
            parent: None,
            children: Vec::new(),
            style: NodeStyle::new(layout_mode),
            visual: None,
            flags,
            widget_opcode: 0,
            style_gen: 1,
            last_font_family_hash: 0,
            measure: None,
            measure_cache: MeasureCache::default(),
            taffy_cache: LayoutCache::new(),
            unrounded_layout: Layout::new(),
            final_layout: Layout::new(),
            flat_parent_id: 0,
            flat_x: 0.0,
            flat_y: 0.0,
            flattened: false,
            last_emitted: None,
        }
    }

    #[inline]
    fn visual_mut(&mut self) -> &mut NsVisualStyle {
        let dir = self.style.direction;
        let wm = self.style.writing_mode;
        let z = self.style.z_index;
        self.visual.get_or_insert_with(|| {
            let mut v = NsVisualStyle::default();
            v.direction = dir;
            v.writing_mode = wm;
            v.z_index = z;
            Box::new(v)
        })
    }

    #[inline]
    fn is_collapsed(&self) -> bool {
        self.style.layout_mode == LayoutMode::None
            || self.style.taffy.display == Display::None
            || (self.flags & NS_MASON_NODE_COLLAPSED) != 0
    }

    #[inline]
    fn current_rect_flags(&self) -> u32 {
        let mut rf = NS_MASON_RECT_NONE;
        if self.flattened {
            rf |= NS_MASON_RECT_FLATTENED;
        }
        if self.is_collapsed() {
            rf |= NS_MASON_RECT_COLLAPSED;
        }
        rf
    }

    #[inline]
    fn snapshot(&self) -> EmittedSnapshot {
        EmittedSnapshot {
            flat_parent_id: self.flat_parent_id,
            x: self.final_layout.location.x,
            y: self.final_layout.location.y,
            width: self.final_layout.size.width,
            height: self.final_layout.size.height,
            flat_x: self.flat_x,
            flat_y: self.flat_y,
            rect_flags: self.current_rect_flags(),
        }
    }

    #[inline]
    fn to_layout_rect(&self, dirty: bool) -> NsLayoutRect {
        let mut rf = self.current_rect_flags();
        if dirty {
            rf |= NS_MASON_RECT_DIRTY;
        }
        NsLayoutRect {
            node_id: self.id,
            flat_parent_id: self.flat_parent_id,
            x: self.final_layout.location.x,
            y: self.final_layout.location.y,
            width: self.final_layout.size.width,
            height: self.final_layout.size.height,
            flat_x: self.flat_x,
            flat_y: self.flat_y,
            flags: rf,
        }
    }
}

/// Core layout engine holding the node arena, hybrid Taffy/Mobile solvers, view flattening state,
/// and incremental dirty-rect diffing.
pub struct MasonEngine {
    nodes: Vec<NodeEntry>,
    free_slots: Vec<usize>,
    /// O(1) sparse-to-dense table mapping `node_id -> slot_idx` (or `SLOT_EMPTY`).
    id_to_slot: Vec<u32>,
    /// Fallback map for very large sparse IDs (> 65536) so we never over-allocate `id_to_slot`.
    overflow_id_map: std::collections::HashMap<NodeId, usize>,
    live_count: u32,
    root_id: NodeId,
    global_measure: Option<MeasureBinding>,
    stats: NsMasonStats,
    /// Viewport, root font-size, and DPI basis for CSS unit resolution (`vw`, `vh`, `rem`, `em`).
    viewport_basis: CssBasis,
    /// Fast-path flags avoiding tree pre/post-passes when no nodes use mixed `calc()` or `position: fixed`.
    has_calc_nodes: bool,
    has_fixed_nodes: bool,
    /// Reusable traversal buffers avoiding per-frame heap churn.
    collect_stack: Vec<usize>,
    dirty_slots: Vec<usize>,
    round_stack: Vec<(usize, f32, f32, f32, f32, NodeId, f32, f32)>,
    #[cfg(test)]
    pub(crate) dbg_calls: u32,
    #[cfg(test)]
    pub(crate) dbg_cache_hits: u32,
    #[cfg(test)]
    pub(crate) dbg_compute_size_misses: u32,
    #[cfg(test)]
    pub(crate) dbg_perform_layout_misses: u32,
}

const DIRECT_ID_TABLE_LIMIT: usize = 65_536;

impl MasonEngine {
    pub fn new(initial_capacity: u32) -> Self {
        let cap = (initial_capacity as usize).clamp(16, 1_048_576);
        let direct_cap = cap.min(DIRECT_ID_TABLE_LIMIT);
        Self {
            nodes: Vec::with_capacity(cap),
            free_slots: Vec::new(),
            id_to_slot: vec![SLOT_EMPTY; direct_cap],
            overflow_id_map: std::collections::HashMap::new(),
            live_count: 0,
            root_id: NODE_ID_NULL,
            global_measure: None,
            stats: NsMasonStats::default(),
            viewport_basis: CssBasis::default(),
            has_calc_nodes: false,
            has_fixed_nodes: false,
            collect_stack: Vec::with_capacity(64),
            dirty_slots: Vec::with_capacity(64),
            round_stack: Vec::with_capacity(64),
            #[cfg(test)]
            dbg_calls: 0,
            #[cfg(test)]
            dbg_cache_hits: 0,
            #[cfg(test)]
            dbg_compute_size_misses: 0,
            #[cfg(test)]
            dbg_perform_layout_misses: 0,
        }
    }

    /// Set the viewport, root font-size, and DPI basis used for `vw`, `vh`, `vmin`, `vmax`, `rem`, `em`.
    pub fn set_viewport_basis(
        &mut self,
        vw: f32,
        vh: f32,
        root_font_px: f32,
        dpi_scale: f32,
    ) -> i32 {
        if vw.is_finite() && vw >= 0.0 {
            self.viewport_basis.vw = vw;
        }
        if vh.is_finite() && vh >= 0.0 {
            self.viewport_basis.vh = vh;
        }
        if root_font_px.is_finite() && root_font_px > 0.0 {
            self.viewport_basis.root_font_px = root_font_px;
            self.viewport_basis.node_font_px = root_font_px;
        }
        if dpi_scale.is_finite() && dpi_scale > 0.0 {
            self.viewport_basis.dpi_scale = dpi_scale;
        }
        NS_MASON_OK
    }

    #[inline]
    pub fn root_id(&self) -> NodeId {
        self.root_id
    }

    #[inline]
    pub fn set_root(&mut self, root_id: NodeId) {
        self.root_id = root_id;
    }

    #[inline]
    pub fn has_node(&self, node_id: NodeId) -> bool {
        self.slot_of(node_id).is_some()
    }

    #[inline]
    pub fn set_widget_opcode(&mut self, node_id: NodeId, wop: u8) {
        if let Some(slot) = self.slot_of(node_id) {
            self.nodes[slot].widget_opcode = wop;
        }
    }

    #[inline]
    pub fn widget_opcode(&self, node_id: NodeId) -> u8 {
        self.slot_of(node_id)
            .map(|slot| self.nodes[slot].widget_opcode)
            .unwrap_or(0)
    }

    #[inline]
    pub fn node_flags_of(&self, node_id: NodeId) -> u32 {
        self.slot_of(node_id)
            .map(|slot| self.nodes[slot].flags)
            .unwrap_or(0)
    }

    /// Lightweight visual summary `(visual_flags, pointer_events, object_fit, direction, visibility)`
    /// avoiding a 952-byte struct copy when checking visual presence during batch drain.
    #[inline]
    pub fn visual_summary(&self, node_id: NodeId) -> Option<(u32, u8, u8, u8, u8)> {
        let slot = self.slot_of(node_id)?;
        let node = &self.nodes[slot];
        if let Some(ref v) = node.visual {
            Some((v.visual_flags, v.pointer_events, v.object_fit, v.direction, v.visibility))
        } else {
            Some((0, 0, 0, node.style.direction, 0))
        }
    }

    #[inline]
    fn slot_of(&self, node_id: NodeId) -> Option<usize> {
        if node_id == NODE_ID_NULL {
            return None;
        }
        let idx = node_id as usize;
        if idx < self.id_to_slot.len() {
            let slot = self.id_to_slot[idx];
            if slot != SLOT_EMPTY {
                let s = slot as usize;
                if self.nodes.get(s).map(|n| n.alive).unwrap_or(false) {
                    return Some(s);
                }
            }
            return None;
        }
        if idx < DIRECT_ID_TABLE_LIMIT {
            return None;
        }
        self.overflow_id_map.get(&node_id).copied()
    }

    #[inline]
    fn bind_id(&mut self, node_id: NodeId, slot: usize) {
        let idx = node_id as usize;
        if idx < DIRECT_ID_TABLE_LIMIT {
            if idx >= self.id_to_slot.len() {
                let new_len = (idx + 1).next_power_of_two().min(DIRECT_ID_TABLE_LIMIT);
                self.id_to_slot.resize(new_len, SLOT_EMPTY);
            }
            self.id_to_slot[idx] = slot as u32;
        } else {
            self.overflow_id_map.insert(node_id, slot);
        }
    }

    #[inline]
    fn unbind_id(&mut self, node_id: NodeId) {
        let idx = node_id as usize;
        if idx < self.id_to_slot.len() {
            self.id_to_slot[idx] = SLOT_EMPTY;
        } else if idx >= DIRECT_ID_TABLE_LIMIT {
            self.overflow_id_map.remove(&node_id);
        }
    }

    /// Invalidate Taffy layout cache up the ancestor chain from `slot`, keeping sibling subtrees warm!
    #[inline]
    fn invalidate_ancestors(&mut self, mut slot: usize) {
        loop {
            let node = &mut self.nodes[slot];
            node.taffy_cache.clear();
            match node.parent {
                Some(p) => slot = p,
                None => break,
            }
        }
    }

    pub fn create_node(&mut self, node_id: NodeId, layout_mode: LayoutMode, flags: u32) -> i32 {
        if node_id == NODE_ID_NULL {
            return NS_MASON_ERR_INVALID_NODE;
        }
        if self.slot_of(node_id).is_some() {
            return NS_MASON_ERR_DUPLICATE_NODE;
        }

        let entry = NodeEntry::new(node_id, layout_mode, flags);
        let slot = if let Some(free) = self.free_slots.pop() {
            self.nodes[free] = entry;
            free
        } else {
            let s = self.nodes.len();
            self.nodes.push(entry);
            s
        };

        self.bind_id(node_id, slot);
        self.live_count += 1;
        self.stats.node_count = self.live_count;
        NS_MASON_OK
    }

    pub fn destroy_node(&mut self, node_id: NodeId) -> i32 {
        let Some(slot) = self.slot_of(node_id) else {
            return NS_MASON_ERR_INVALID_NODE;
        };

        // Detach from parent first
        if let Some(parent_slot) = self.nodes[slot].parent.take() {
            self.nodes[parent_slot].children.retain(|&c| c != slot);
            self.invalidate_ancestors(parent_slot);
        }

        // Destroy subtree iteratively
        let mut stack = vec![slot];
        while let Some(cur) = stack.pop() {
            if !self.nodes[cur].alive {
                continue;
            }
            let children = core::mem::take(&mut self.nodes[cur].children);
            for ch in children {
                self.nodes[ch].parent = None;
                stack.push(ch);
            }
            let cur_id = self.nodes[cur].id;
            if self.root_id == cur_id {
                self.root_id = NODE_ID_NULL;
            }
            self.nodes[cur].alive = false;
            self.nodes[cur].parent = None;
            self.nodes[cur].visual = None;
            self.nodes[cur].measure = None;
            self.nodes[cur].last_emitted = None;
            self.unbind_id(cur_id);
            self.free_slots.push(cur);
            self.live_count = self.live_count.saturating_sub(1);
        }

        self.stats.node_count = self.live_count;
        NS_MASON_OK
    }

    fn would_create_cycle(&self, parent_slot: usize, child_slot: usize) -> bool {
        let mut cur = Some(parent_slot);
        while let Some(s) = cur {
            if s == child_slot {
                return true;
            }
            cur = self.nodes[s].parent;
        }
        false
    }

    fn detach_child_slot(&mut self, child_slot: usize) {
        if let Some(old_parent) = self.nodes[child_slot].parent.take() {
            self.nodes[old_parent].children.retain(|&c| c != child_slot);
            self.invalidate_ancestors(old_parent);
        }
    }

    pub fn append_child(&mut self, parent_id: NodeId, child_id: NodeId) -> i32 {
        let (Some(p_slot), Some(c_slot)) = (self.slot_of(parent_id), self.slot_of(child_id)) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        if self.would_create_cycle(p_slot, c_slot) {
            return NS_MASON_ERR_CYCLE;
        }
        self.detach_child_slot(c_slot);
        self.nodes[p_slot].children.push(c_slot);
        self.nodes[c_slot].parent = Some(p_slot);
        self.nodes[c_slot].last_emitted = None;
        self.resolve_child_grid_area(p_slot, c_slot);
        self.invalidate_ancestors(p_slot);
        NS_MASON_OK
    }

    pub fn insert_before(&mut self, parent_id: NodeId, child_id: NodeId, ref_child_id: NodeId) -> i32 {
        let (Some(p_slot), Some(c_slot)) = (self.slot_of(parent_id), self.slot_of(child_id)) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        if self.would_create_cycle(p_slot, c_slot) {
            return NS_MASON_ERR_CYCLE;
        }
        self.detach_child_slot(c_slot);
        if let Some(ref_slot) = self.slot_of(ref_child_id) {
            if let Some(pos) = self.nodes[p_slot].children.iter().position(|&c| c == ref_slot) {
                self.nodes[p_slot].children.insert(pos, c_slot);
            } else {
                self.nodes[p_slot].children.push(c_slot);
            }
        } else {
            self.nodes[p_slot].children.push(c_slot);
        }
        self.nodes[c_slot].parent = Some(p_slot);
        self.nodes[c_slot].last_emitted = None;
        self.resolve_child_grid_area(p_slot, c_slot);
        self.invalidate_ancestors(p_slot);
        NS_MASON_OK
    }

    pub fn insert_child_at(&mut self, parent_id: NodeId, child_id: NodeId, index: i32) -> i32 {
        let (Some(p_slot), Some(c_slot)) = (self.slot_of(parent_id), self.slot_of(child_id)) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        if self.would_create_cycle(p_slot, c_slot) {
            return NS_MASON_ERR_CYCLE;
        }
        self.detach_child_slot(c_slot);
        if index < 0 || (index as usize) >= self.nodes[p_slot].children.len() {
            self.nodes[p_slot].children.push(c_slot);
        } else {
            self.nodes[p_slot].children.insert(index as usize, c_slot);
        }
        self.nodes[c_slot].parent = Some(p_slot);
        self.nodes[c_slot].last_emitted = None;
        self.resolve_child_grid_area(p_slot, c_slot);
        self.invalidate_ancestors(p_slot);
        NS_MASON_OK
    }

    pub fn remove_child(&mut self, parent_id: NodeId, child_id: NodeId) -> i32 {
        let (Some(p_slot), Some(c_slot)) = (self.slot_of(parent_id), self.slot_of(child_id)) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        let before_len = self.nodes[p_slot].children.len();
        self.nodes[p_slot].children.retain(|&c| c != c_slot);
        if self.nodes[c_slot].parent == Some(p_slot) {
            self.nodes[c_slot].parent = None;
        }
        if self.nodes[p_slot].children.len() != before_len {
            self.invalidate_ancestors(p_slot);
        }
        NS_MASON_OK
    }

    pub fn set_style_f32(&mut self, node_id: NodeId, prop_id: u16, value: f32, unit: u32) -> i32 {
        let Some(slot) = self.slot_of(node_id) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        if !apply_style_f32(&mut self.nodes[slot].style, prop_id, value, unit) {
            return NS_MASON_ERR_INVALID_ARG;
        }
        self.nodes[slot].style_gen = self.nodes[slot].style_gen.wrapping_add(1);
        self.invalidate_ancestors(slot);
        NS_MASON_OK
    }

    pub fn set_style_i32(&mut self, node_id: NodeId, prop_id: u16, value: i32) -> i32 {
        let Some(slot) = self.slot_of(node_id) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        let node = &mut self.nodes[slot];
        if !apply_style_i32(&mut node.style, &mut node.flags, prop_id, value) {
            return NS_MASON_ERR_INVALID_ARG;
        }
        match prop_id {
            PROP_DIRECTION | PROP_WRITING_MODE => {
                let dir = node.style.direction;
                let wm = node.style.writing_mode;
                if let Some(v) = node.visual.as_mut() {
                    v.direction = dir;
                    v.writing_mode = wm;
                }
                if let Some(ls) = node.style.logical.take() {
                    let mut stored_inset = node.style.stored_inset;
                    if let Some(v) = node.visual.as_mut() {
                        ls.resolve_all(
                            dir,
                            wm,
                            &mut node.style.taffy.margin,
                            &mut node.style.taffy.padding,
                            &mut stored_inset,
                            &mut node.style.taffy.border,
                            &mut node.style.taffy.size,
                            &mut node.style.taffy.min_size,
                            &mut node.style.taffy.max_size,
                            Some(&mut v.border.width),
                            Some(&mut v.border.color),
                            Some(&mut v.border.style),
                            Some((
                                &mut v.border.radius_x,
                                &mut v.border.radius_y,
                                &mut v.border.radius_is_percent,
                            )),
                        );
                    } else {
                        ls.resolve_all(
                            dir,
                            wm,
                            &mut node.style.taffy.margin,
                            &mut node.style.taffy.padding,
                            &mut stored_inset,
                            &mut node.style.taffy.border,
                            &mut node.style.taffy.size,
                            &mut node.style.taffy.min_size,
                            &mut node.style.taffy.max_size,
                            None,
                            None,
                            None,
                            None,
                        );
                    }
                    node.style.stored_inset = stored_inset;
                    node.style.sync_inset_for_position();
                    node.style.logical = Some(ls);
                }
            }
            PROP_Z_INDEX => {
                let z = node.style.z_index;
                let v = node.visual_mut();
                v.z_index = z;
                v.visual_flags |= NS_MASON_VISUAL_HAS_Z_INDEX;
            }
            PROP_POSITION_TYPE => {
                let pos = node.style.css_position;
                if pos == POSITION_FIXED {
                    let v = node.visual_mut();
                    v.visual_flags = (v.visual_flags & !NS_MASON_VISUAL_IS_STICKY) | NS_MASON_VISUAL_IS_FIXED;
                    self.has_fixed_nodes = true;
                } else if pos == POSITION_STICKY {
                    let v = node.visual_mut();
                    v.visual_flags = (v.visual_flags & !NS_MASON_VISUAL_IS_FIXED) | NS_MASON_VISUAL_IS_STICKY;
                } else if let Some(v) = node.visual.as_mut() {
                    v.visual_flags &= !(NS_MASON_VISUAL_IS_FIXED | NS_MASON_VISUAL_IS_STICKY);
                }
            }
            _ => {}
        }
        self.nodes[slot].style_gen = self.nodes[slot].style_gen.wrapping_add(1);
        self.invalidate_ancestors(slot);
        NS_MASON_OK
    }

    pub fn set_edge_f32(
        &mut self,
        node_id: NodeId,
        prop_id: u16,
        edge_mask: u32,
        value: f32,
        unit: u32,
    ) -> i32 {
        let Some(slot) = self.slot_of(node_id) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        if !apply_edge_f32(&mut self.nodes[slot].style, prop_id, edge_mask, value, unit) {
            return NS_MASON_ERR_INVALID_ARG;
        }
        self.nodes[slot].style_gen = self.nodes[slot].style_gen.wrapping_add(1);
        self.invalidate_ancestors(slot);
        NS_MASON_OK
    }

    pub fn set_style_str(&mut self, node_id: NodeId, prop_id: u16, value: &str) -> i32 {
        let Some(slot) = self.slot_of(node_id) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        if !apply_style_str(&mut self.nodes[slot].style, prop_id, value) {
            return NS_MASON_ERR_INVALID_ARG;
        }
        if prop_id == PROP_GRID_TEMPLATE_AREAS {
            self.resolve_children_grid_areas(slot);
        } else if prop_id == PROP_GRID_AREA {
            if let Some(p_slot) = self.nodes[slot].parent {
                self.resolve_child_grid_area(p_slot, slot);
            }
        }
        self.nodes[slot].style_gen = self.nodes[slot].style_gen.wrapping_add(1);
        self.invalidate_ancestors(slot);
        NS_MASON_OK
    }

    /// Apply a CSS declaration block (`"display: flex; color: rebeccapurple; padding-inline: 1rem;"`)
    /// directly onto `node_id` in a single pass.
    ///
    /// Returns:
    /// - `0`: applied successfully, NO layout-affecting or text-measure-affecting fields changed
    ///   (keeps `MeasureCache` hot and skips ancestor Taffy cache invalidation).
    /// - `1`: applied successfully and at least one layout-affecting or text-measure-affecting field changed.
    /// - `< 0`: error (`NS_MASON_ERR_*`).
    pub fn apply_css_block_ex(&mut self, node_id: NodeId, css_str: &str) -> i32 {
        let Some(slot) = self.slot_of(node_id) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        let basis = self.viewport_basis;
        let prev_layout = LayoutStyleSnapshot::capture(&self.nodes[slot].style, self.nodes[slot].flags);
        let prev_text = TextMeasureSnapshot::capture(self.nodes[slot].visual.as_deref());

        let outcome = {
            let node = &mut self.nodes[slot];
            let dir = node.style.direction;
            let wm = node.style.writing_mode;
            let z = node.style.z_index;
            let visual = node.visual.get_or_insert_with(|| {
                let mut v = NsVisualStyle::default();
                v.direction = dir;
                v.writing_mode = wm;
                v.z_index = z;
                Box::new(v)
            });
            apply_css_declarations(&mut node.style, visual, &mut node.flags, basis, css_str)
        };

        if self.nodes[slot]
            .style
            .calc_bindings
            .as_ref()
            .map(|cb| !cb.is_empty())
            .unwrap_or(false)
        {
            self.has_calc_nodes = true;
        }
        if self.nodes[slot].style.css_position == POSITION_FIXED {
            self.has_fixed_nodes = true;
        }

        let grid_areas_actually_changed = outcome.grid_areas_changed
            && (self.nodes[slot].style.grid_template_areas != prev_layout.grid_template_areas
                || self.nodes[slot].style.grid_area_name != prev_layout.grid_area_name);
        if grid_areas_actually_changed {
            self.resolve_children_grid_areas(slot);
            if let Some(p_slot) = self.nodes[slot].parent {
                self.resolve_child_grid_area(p_slot, slot);
            }
        }

        let mut font_family_changed = false;
        if let Some(h) = outcome.font_family_hash {
            if h != self.nodes[slot].last_font_family_hash {
                self.nodes[slot].last_font_family_hash = h;
                font_family_changed = true;
            }
        }

        let after_text = TextMeasureSnapshot::capture(self.nodes[slot].visual.as_deref());
        let layout_changed = font_family_changed
            || after_text != prev_text
            || !prev_layout.matches(&self.nodes[slot].style, self.nodes[slot].flags);

        if layout_changed {
            self.nodes[slot].style_gen = self.nodes[slot].style_gen.wrapping_add(1);
            self.invalidate_ancestors(slot);
            1
        } else {
            0
        }
    }

    /// Apply a CSS declaration block directly onto `node_id` in a single pass.
    /// Returns `NS_MASON_OK` (`0`) on success for full backward compatibility.
    pub fn apply_css_block(&mut self, node_id: NodeId, css_str: &str) -> i32 {
        let rc = self.apply_css_block_ex(node_id, css_str);
        if rc < 0 {
            rc
        } else {
            NS_MASON_OK
        }
    }

    /// O(1) lookup of a node's resolved visual & typography style.
    pub fn get_visual_style(&self, node_id: NodeId) -> Option<NsVisualStyle> {
        let slot = self.slot_of(node_id)?;
        let node = &self.nodes[slot];
        if let Some(ref v) = node.visual {
            Some(**v)
        } else {
            let mut v = NsVisualStyle::default();
            v.direction = node.style.direction;
            v.writing_mode = node.style.writing_mode;
            v.z_index = node.style.z_index;
            Some(v)
        }
    }

    /// Return children of `parent_id` in stable CSS paint order (`z-index` ascending, preserving
    /// DOM tree order for equal `z-index`). Returns total child count, or negative error code.
    pub fn get_paint_order(
        &self,
        parent_id: NodeId,
        out_child_ids: Option<&mut [NodeId]>,
    ) -> i32 {
        let Some(p_slot) = self.slot_of(parent_id) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        let children = &self.nodes[p_slot].children;
        let total = children.len();
        if let Some(out) = out_child_ids {
            if !out.is_empty() && total > 0 {
                let mut pairs: Vec<(NodeId, i32)> = Vec::with_capacity(total);
                for &c_slot in children {
                    let c = &self.nodes[c_slot];
                    pairs.push((c.id, c.style.z_index));
                }
                // Rust slice::sort_by_key is guaranteed stable -> equal z-index preserves DOM order!
                pairs.sort_by_key(|&(_, z)| z);
                let count = total.min(out.len());
                for i in 0..count {
                    out[i] = pairs[i].0;
                }
            }
        }
        total.min(i32::MAX as usize) as i32
    }

    fn resolve_child_grid_area(&mut self, parent_slot: usize, child_slot: usize) {
        let Some(area_name) = self.nodes[child_slot].style.grid_area_name.as_deref() else {
            return;
        };
        let Some(areas) = self.nodes[parent_slot].style.grid_template_areas.as_deref() else {
            return;
        };
        if let Some((_, rect)) = areas.iter().find(|(n, _)| n == area_name) {
            let row_start = rect.row_start;
            let row_end = rect.row_end;
            let col_start = rect.col_start;
            let col_end = rect.col_end;
            let taffy = &mut self.nodes[child_slot].style.taffy;
            taffy.grid_row.start = taffy::style::GridPlacement::from_line_index(row_start);
            taffy.grid_row.end = taffy::style::GridPlacement::from_line_index(row_end);
            taffy.grid_column.start = taffy::style::GridPlacement::from_line_index(col_start);
            taffy.grid_column.end = taffy::style::GridPlacement::from_line_index(col_end);
        }
    }

    fn resolve_children_grid_areas(&mut self, parent_slot: usize) {
        if self.nodes[parent_slot].style.grid_template_areas.is_none() {
            return;
        }
        let child_count = self.nodes[parent_slot].children.len();
        for i in 0..child_count {
            let c_slot = self.nodes[parent_slot].children[i];
            self.resolve_child_grid_area(parent_slot, c_slot);
        }
    }

    pub fn reset_style(&mut self, node_id: NodeId) -> i32 {
        let Some(slot) = self.slot_of(node_id) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        self.nodes[slot].style.reset();
        self.nodes[slot].visual = None;
        self.nodes[slot].last_font_family_hash = 0;
        self.nodes[slot].style_gen = self.nodes[slot].style_gen.wrapping_add(1);
        self.invalidate_ancestors(slot);
        NS_MASON_OK
    }

    pub fn set_node_flags(&mut self, node_id: NodeId, set_mask: u32, clear_mask: u32) -> i32 {
        let Some(slot) = self.slot_of(node_id) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        let prev = self.nodes[slot].flags;
        let next = (prev | set_mask) & !clear_mask;
        self.nodes[slot].flags = next;
        if (prev ^ next) & NS_MASON_NODE_COLLAPSED != 0 {
            self.invalidate_ancestors(slot);
        }
        NS_MASON_OK
    }

    pub fn mark_dirty(&mut self, node_id: NodeId) -> i32 {
        let Some(slot) = self.slot_of(node_id) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        self.nodes[slot].style_gen = self.nodes[slot].style_gen.wrapping_add(1);
        self.nodes[slot].measure_cache.clear();
        self.invalidate_ancestors(slot);
        NS_MASON_OK
    }

    pub fn set_measure_callback(
        &mut self,
        node_id: NodeId,
        binding: Option<MeasureBinding>,
    ) -> i32 {
        if node_id == NODE_ID_NULL {
            self.global_measure = binding;
            return NS_MASON_OK;
        }
        let Some(slot) = self.slot_of(node_id) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        self.nodes[slot].measure = binding;
        self.nodes[slot].measure_cache.clear();
        self.nodes[slot].style_gen = self.nodes[slot].style_gen.wrapping_add(1);
        self.invalidate_ancestors(slot);
        NS_MASON_OK
    }

    /// Compute incremental layout + pixel rounding + view flattening for `root_id`.
    pub fn compute_layout(
        &mut self,
        root_id: NodeId,
        avail_width: f32,
        avail_height: f32,
    ) -> i32 {
        let Some(root_slot) = self.slot_of(root_id) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        self.root_id = root_id;

        let t0 = Instant::now();

        let available_space = Size {
            width: if avail_width.is_finite() && avail_width >= 0.0 {
                AvailableSpace::Definite(avail_width)
            } else {
                AvailableSpace::MaxContent
            },
            height: if avail_height.is_finite() && avail_height >= 0.0 {
                AvailableSpace::Definite(avail_height)
            } else {
                AvailableSpace::MaxContent
            },
        };

        let root_taffy_id = taffy::NodeId::from(root_slot as u64);

        if self.has_calc_nodes {
            let vp_w = if avail_width.is_finite() && avail_width >= 0.0 {
                avail_width
            } else {
                self.viewport_basis.vw
            };
            let vp_h = if avail_height.is_finite() && avail_height >= 0.0 {
                avail_height
            } else {
                self.viewport_basis.vh
            };
            self.resolve_calc_subtree(root_slot, vp_w, vp_h);
        }

        compute_root_layout(self, root_taffy_id, available_space);
        let dpi_scale = self.viewport_basis.dpi_scale;
        let flattened = if dpi_scale.is_finite() && dpi_scale > 1.0 + 1e-4 {
            self.round_and_flatten_scaled(root_slot, dpi_scale)
        } else {
            round_layout(self, root_taffy_id);
            flatten_subtree(self, root_slot)
        };

        if self.has_fixed_nodes {
            let vp_w = if avail_width.is_finite() && avail_width >= 0.0 {
                avail_width
            } else {
                self.nodes[root_slot].final_layout.size.width
            };
            let vp_h = if avail_height.is_finite() && avail_height >= 0.0 {
                avail_height
            } else {
                self.nodes[root_slot].final_layout.size.height
            };
            self.apply_fixed_positions(root_slot, root_id, vp_w, vp_h);
        }

        let elapsed_us = t0.elapsed().as_micros().min(u32::MAX as u128) as u32;

        self.stats.node_count = self.live_count;
        self.stats.flattened_nodes = flattened;
        self.stats.layout_us = elapsed_us;

        NS_MASON_OK
    }

    /// Compute layout + flattening and collect only rects changed since last emitted frame.
    ///
    /// - If `out` is `Some(slice)` and `dirty_total <= slice.len()`: writes all changed rects,
    ///   commits their emitted snapshots, and returns `dirty_total`.
    /// - If `out` is `None` (or empty slice) OR `dirty_total > slice.len()` (caller buffer too
    ///   small): returns `dirty_total` WITHOUT committing emitted snapshots so the caller can grow
    ///   the buffer and retry without dropping the first `slice.len()` dirty rects.
    pub fn compute_and_collect(
        &mut self,
        root_id: NodeId,
        avail_width: f32,
        avail_height: f32,
        out: Option<&mut [NsLayoutRect]>,
    ) -> i32 {
        let rc = self.compute_layout(root_id, avail_width, avail_height);
        if rc != NS_MASON_OK {
            return rc;
        }
        let Some(root_slot) = self.slot_of(root_id) else {
            return NS_MASON_ERR_INVALID_NODE;
        };

        let commit = matches!(out.as_deref(), Some(s) if !s.is_empty());
        let mut out_slice = out;
        let mut written = 0usize;
        let mut dirty_total = 0u32;

        let mut stack = core::mem::take(&mut self.collect_stack);
        let mut dirty_slots = core::mem::take(&mut self.dirty_slots);
        stack.clear();
        dirty_slots.clear();
        stack.push(root_slot);

        while let Some(slot) = stack.pop() {
            let child_cnt = self.nodes[slot].children.len();
            for i in (0..child_cnt).rev() {
                let c = self.nodes[slot].children[i];
                stack.push(c);
            }

            let node = &self.nodes[slot];
            let snap = node.snapshot();
            let changed = match node.last_emitted {
                Some(prev) => !prev.approx_eq(&snap),
                None => true,
            };

            if changed {
                dirty_total += 1;
                if let Some(ref mut slice) = out_slice {
                    if written < slice.len() {
                        slice[written] = node.to_layout_rect(true);
                        written += 1;
                        dirty_slots.push(slot);
                    }
                }
            }
        }

        // Only commit emitted snapshots when the entire dirty set fit in `out_slice`.
        // Otherwise leave `last_emitted` untouched so a grow-and-retry pass collects all rects.
        if commit && (dirty_total as usize) <= written {
            for &slot in &dirty_slots {
                self.nodes[slot].last_emitted = Some(self.nodes[slot].snapshot());
            }
        }

        self.collect_stack = stack;
        self.dirty_slots = dirty_slots;
        self.stats.dirty_rect_count = dirty_total;
        dirty_total.min(i32::MAX as u32) as i32
    }

    pub fn get_rect(&self, node_id: NodeId) -> Option<NsLayoutRect> {
        let slot = self.slot_of(node_id)?;
        Some(self.nodes[slot].to_layout_rect(false))
    }

    pub fn get_stats(&self) -> NsMasonStats {
        self.stats
    }

    /// Resolve any mixed linear `% + px` `calc(...)` bindings top-down using each node's parent
    /// definite size (falling back to viewport dimensions).
    fn resolve_calc_subtree(&mut self, root_slot: usize, vp_w: f32, vp_h: f32) {
        let mut stack: Vec<(usize, f32, f32)> = Vec::with_capacity(32);
        stack.push((root_slot, vp_w, vp_h));

        while let Some((slot, ref_w, ref_h)) = stack.pop() {
            if let Some(cb) = self.nodes[slot].style.calc_bindings.clone() {
                let mut changed = false;
                let t = &mut self.nodes[slot].style.taffy;
                if let Some((px, pct)) = cb.width {
                    let v = Dimension::Length((ref_w * pct + px).max(0.0));
                    if t.size.width != v {
                        t.size.width = v;
                        changed = true;
                    }
                }
                if let Some((px, pct)) = cb.height {
                    let v = Dimension::Length((ref_h * pct + px).max(0.0));
                    if t.size.height != v {
                        t.size.height = v;
                        changed = true;
                    }
                }
                if let Some((px, pct)) = cb.min_width {
                    let v = Dimension::Length((ref_w * pct + px).max(0.0));
                    if t.min_size.width != v {
                        t.min_size.width = v;
                        changed = true;
                    }
                }
                if let Some((px, pct)) = cb.min_height {
                    let v = Dimension::Length((ref_h * pct + px).max(0.0));
                    if t.min_size.height != v {
                        t.min_size.height = v;
                        changed = true;
                    }
                }
                if let Some((px, pct)) = cb.max_width {
                    let v = Dimension::Length((ref_w * pct + px).max(0.0));
                    if t.max_size.width != v {
                        t.max_size.width = v;
                        changed = true;
                    }
                }
                if let Some((px, pct)) = cb.max_height {
                    let v = Dimension::Length((ref_h * pct + px).max(0.0));
                    if t.max_size.height != v {
                        t.max_size.height = v;
                        changed = true;
                    }
                }
                if let Some((px, pct)) = cb.flex_basis {
                    let v = Dimension::Length((ref_w * pct + px).max(0.0));
                    if t.flex_basis != v {
                        t.flex_basis = v;
                        changed = true;
                    }
                }
                for (i, slot_m) in cb.margin.iter().enumerate() {
                    if let Some((px, pct)) = *slot_m {
                        let v = LengthPercentageAuto::Length(ref_w * pct + px);
                        match i {
                            0 => { if t.margin.top != v { t.margin.top = v; changed = true; } }
                            1 => { if t.margin.right != v { t.margin.right = v; changed = true; } }
                            2 => { if t.margin.bottom != v { t.margin.bottom = v; changed = true; } }
                            _ => { if t.margin.left != v { t.margin.left = v; changed = true; } }
                        }
                    }
                }
                for (i, slot_p) in cb.padding.iter().enumerate() {
                    if let Some((px, pct)) = *slot_p {
                        let v = LengthPercentage::Length((ref_w * pct + px).max(0.0));
                        match i {
                            0 => { if t.padding.top != v { t.padding.top = v; changed = true; } }
                            1 => { if t.padding.right != v { t.padding.right = v; changed = true; } }
                            2 => { if t.padding.bottom != v { t.padding.bottom = v; changed = true; } }
                            _ => { if t.padding.left != v { t.padding.left = v; changed = true; } }
                        }
                    }
                }
                for (i, slot_in) in cb.inset.iter().enumerate() {
                    if let Some((px, pct)) = *slot_in {
                        let r = if i % 2 == 0 { ref_h } else { ref_w };
                        let v = LengthPercentageAuto::Length(r * pct + px);
                        let si = &mut self.nodes[slot].style.stored_inset;
                        match i {
                            0 => { if si.top != v { si.top = v; changed = true; } }
                            1 => { if si.right != v { si.right = v; changed = true; } }
                            2 => { if si.bottom != v { si.bottom = v; changed = true; } }
                            _ => { if si.left != v { si.left = v; changed = true; } }
                        }
                    }
                }
                if changed {
                    self.nodes[slot].style.sync_inset_for_position();
                    self.invalidate_ancestors(slot);
                }
            }

            // Determine inner reference width/height to propagate to children
            let node_t = &self.nodes[slot].style.taffy;
            let next_w = match node_t.size.width {
                Dimension::Length(v) if v.is_finite() => v,
                Dimension::Percent(p) if p.is_finite() => ref_w * p,
                _ => ref_w,
            };
            let next_h = match node_t.size.height {
                Dimension::Length(v) if v.is_finite() => v,
                Dimension::Percent(p) if p.is_finite() => ref_h * p,
                _ => ref_h,
            };
            let child_cnt = self.nodes[slot].children.len();
            for i in 0..child_cnt {
                let c = self.nodes[slot].children[i];
                stack.push((c, next_w, next_h));
            }
        }
    }

    /// Position all `position: fixed` nodes relative to the root viewport `(0, 0, vp_w, vp_h)`.
    fn apply_fixed_positions(&mut self, root_slot: usize, root_id: NodeId, vp_w: f32, vp_h: f32) {
        let mut fixed_slots: Vec<usize> = Vec::new();
        let mut stack: Vec<usize> = vec![root_slot];
        while let Some(slot) = stack.pop() {
            if slot != root_slot && self.nodes[slot].style.css_position == POSITION_FIXED {
                fixed_slots.push(slot);
            }
            for &c in &self.nodes[slot].children {
                stack.push(c);
            }
        }

        let resolve_lpa = |v: LengthPercentageAuto, basis: f32| -> Option<f32> {
            match v {
                LengthPercentageAuto::Length(px) if px.is_finite() => Some(px),
                LengthPercentageAuto::Percent(p) if p.is_finite() => Some(basis * p),
                _ => None,
            }
        };

        for slot in fixed_slots {
            let (inset, margin, cur_w, cur_h, exp_w, exp_h, has_children) = {
                let n = &self.nodes[slot];
                let s = &n.style.taffy;
                let ew = match s.size.width {
                    Dimension::Length(v) if v.is_finite() => Some(v.max(0.0)),
                    Dimension::Percent(p) if p.is_finite() => Some((vp_w * p).max(0.0)),
                    _ => None,
                };
                let eh = match s.size.height {
                    Dimension::Length(v) if v.is_finite() => Some(v.max(0.0)),
                    Dimension::Percent(p) if p.is_finite() => Some((vp_h * p).max(0.0)),
                    _ => None,
                };
                (
                    n.style.stored_inset,
                    s.margin,
                    n.final_layout.size.width,
                    n.final_layout.size.height,
                    ew,
                    eh,
                    !n.children.is_empty(),
                )
            };

            let ml = resolve_lpa(margin.left, vp_w).unwrap_or(0.0);
            let mr = resolve_lpa(margin.right, vp_w).unwrap_or(0.0);
            let mt = resolve_lpa(margin.top, vp_h).unwrap_or(0.0);
            let mb = resolve_lpa(margin.bottom, vp_h).unwrap_or(0.0);

            let il = resolve_lpa(inset.left, vp_w);
            let ir = resolve_lpa(inset.right, vp_w);
            let it = resolve_lpa(inset.top, vp_h);
            let ib = resolve_lpa(inset.bottom, vp_h);

            let w = if let Some(ew) = exp_w {
                ew
            } else if let (Some(l), Some(r)) = (il, ir) {
                (vp_w - l - r - ml - mr).max(0.0)
            } else {
                cur_w
            };

            let h = if let Some(eh) = exp_h {
                eh
            } else if let (Some(t), Some(b)) = (it, ib) {
                (vp_h - t - b - mt - mb).max(0.0)
            } else {
                cur_h
            };

            let x = if let Some(l) = il {
                l + ml
            } else if let Some(r) = ir {
                vp_w - r - mr - w
            } else {
                self.nodes[slot].flat_x
            };

            let y = if let Some(t) = it {
                t + mt
            } else if let Some(b) = ib {
                vp_h - b - mb - h
            } else {
                self.nodes[slot].flat_y
            };

            let size_changed = (w - cur_w).abs() > 0.5 || (h - cur_h).abs() > 0.5;
            if size_changed && has_children {
                let tid = taffy::NodeId::from(slot as u64);
                self.nodes[slot].taffy_cache.clear();
                let _ = self.compute_child_layout(
                    tid,
                    LayoutInput {
                        run_mode: RunMode::PerformLayout,
                        sizing_mode: SizingMode::InherentSize,
                        axis: RequestedAxis::Both,
                        known_dimensions: Size {
                            width: Some(w),
                            height: Some(h),
                        },
                        parent_size: Size {
                            width: Some(vp_w),
                            height: Some(vp_h),
                        },
                        available_space: Size {
                            width: AvailableSpace::Definite(w),
                            height: AvailableSpace::Definite(h),
                        },
                        vertical_margins_are_collapsible: taffy::geometry::Line::FALSE,
                    },
                );
                let dpi_scale = self.viewport_basis.dpi_scale;
                if dpi_scale.is_finite() && dpi_scale > 1.0 + 1e-4 {
                    let _ = self.round_and_flatten_scaled(slot, dpi_scale);
                } else {
                    round_layout(self, tid);
                    let _ = flatten_subtree(self, slot);
                }
            }

            let dpi_scale = self.viewport_basis.dpi_scale;
            let snap = |v: f32| -> f32 {
                if dpi_scale.is_finite() && dpi_scale > 1.0 + 1e-4 {
                    (v * dpi_scale).round() / dpi_scale
                } else {
                    v.round()
                }
            };
            let node = &mut self.nodes[slot];
            let sx = snap(x);
            let sy = snap(y);
            let sw = snap(w);
            let sh = snap(h);
            node.final_layout.location = Point { x: sx, y: sy };
            node.final_layout.size = Size {
                width: sw,
                height: sh,
            };
            node.flat_parent_id = root_id;
            node.flat_x = sx;
            node.flat_y = sy;
        }
    }

    /// Fused cumulative edge-snapping layout rounding (in physical pixels, `scale = dpi_scale`)
    /// and top-down view flattening in a single zero-allocation DFS pass.
    fn round_and_flatten_scaled(&mut self, root_slot: usize, scale: f32) -> u32 {
        let inv_scale = 1.0 / scale;
        let mut flattened_count: u32 = 0;
        let mut stack = core::mem::take(&mut self.round_stack);
        stack.clear();
        // Tuple: (slot, parent_cum_x_dp, parent_cum_y_dp, parent_snapped_x_px, parent_snapped_y_px,
        //         flat_parent_id, flat_offset_x, flat_offset_y)
        stack.push((root_slot, 0.0, 0.0, 0.0, 0.0, 0, 0.0, 0.0));

        while let Some((
            slot,
            cum_x,
            cum_y,
            parent_x_px,
            parent_y_px,
            flat_parent_id,
            offset_x,
            offset_y,
        )) = stack.pop()
        {
            let node = &mut self.nodes[slot];
            let unrounded = node.unrounded_layout;
            let abs_x = cum_x + unrounded.location.x;
            let abs_y = cum_y + unrounded.location.y;

            let node_l_px = (abs_x * scale).round();
            let node_t_px = (abs_y * scale).round();
            let node_r_px = ((abs_x + unrounded.size.width) * scale).round();
            let node_b_px = ((abs_y + unrounded.size.height) * scale).round();

            let loc_x = (node_l_px - parent_x_px) * inv_scale;
            let loc_y = (node_t_px - parent_y_px) * inv_scale;

            let mut final_layout = unrounded;
            final_layout.location.x = loc_x;
            final_layout.location.y = loc_y;
            final_layout.size.width = (node_r_px - node_l_px).max(0.0) * inv_scale;
            final_layout.size.height = (node_b_px - node_t_px).max(0.0) * inv_scale;

            final_layout.padding.left = (unrounded.padding.left * scale).round() * inv_scale;
            final_layout.padding.right = (unrounded.padding.right * scale).round() * inv_scale;
            final_layout.padding.top = (unrounded.padding.top * scale).round() * inv_scale;
            final_layout.padding.bottom = (unrounded.padding.bottom * scale).round() * inv_scale;
            final_layout.border.left = (unrounded.border.left * scale).round() * inv_scale;
            final_layout.border.right = (unrounded.border.right * scale).round() * inv_scale;
            final_layout.border.top = (unrounded.border.top * scale).round() * inv_scale;
            final_layout.border.bottom = (unrounded.border.bottom * scale).round() * inv_scale;

            node.final_layout = final_layout;

            let (next_parent, next_ox, next_oy) = if slot == root_slot {
                node.flat_parent_id = 0;
                node.flat_x = loc_x;
                node.flat_y = loc_y;
                node.flattened = false;
                (node.id, 0.0, 0.0)
            } else {
                let flat_x = offset_x + loc_x;
                let flat_y = offset_y + loc_y;
                let flattened = is_node_flattened(node.flags);
                node.flat_parent_id = flat_parent_id;
                node.flat_x = flat_x;
                node.flat_y = flat_y;
                node.flattened = flattened;
                if flattened {
                    flattened_count += 1;
                    (flat_parent_id, flat_x, flat_y)
                } else {
                    (node.id, 0.0, 0.0)
                }
            };

            let child_cnt = node.children.len();
            for i in (0..child_cnt).rev() {
                let c = node.children[i];
                stack.push((c, abs_x, abs_y, node_l_px, node_t_px, next_parent, next_ox, next_oy));
            }
        }

        self.round_stack = stack;
        flattened_count
    }

    #[inline]
    fn resolve_measure_binding(&self, slot: usize) -> Option<MeasureBinding> {
        let node = &self.nodes[slot];
        if node.measure.is_some() {
            return node.measure;
        }
        if (node.flags & NS_MASON_NODE_CUSTOM_MEASURE) != 0 {
            return self.global_measure;
        }
        None
    }

    fn measure_leaf_with_cache(
        &mut self,
        slot: usize,
        known_dimensions: Size<Option<f32>>,
        available_space: Size<AvailableSpace>,
    ) -> Size<f32> {
        let Some(binding) = self.resolve_measure_binding(slot) else {
            return Size::ZERO;
        };
        let node_id = self.nodes[slot].id;
        let style_gen = self.nodes[slot].style_gen;
        let is_text_leaf = (self.nodes[slot].flags & NS_MASON_NODE_TEXT_MEASURE) != 0;
        let key = MeasureCacheKey::new(known_dimensions, available_space, style_gen);

        if let Some(hit) =
            self.nodes[slot]
                .measure_cache
                .lookup(&key, known_dimensions, is_text_leaf)
        {
            self.stats.measure_cache_hits += 1;
            return hit;
        }

        self.stats.measure_calls += 1;
        let measured = binding.invoke(node_id, known_dimensions, available_space);
        self.nodes[slot].measure_cache.store(key, measured);
        measured
    }
}

// ============================================================================
// Taffy Trait Implementations (Hybrid CSS + Mobile Tree)
// ============================================================================

pub struct SlotChildIter<'a> {
    slice: &'a [usize],
    index: usize,
}

impl<'a> Iterator for SlotChildIter<'a> {
    type Item = taffy::NodeId;

    #[inline]
    fn next(&mut self) -> Option<Self::Item> {
        let &slot = self.slice.get(self.index)?;
        self.index += 1;
        Some(taffy::NodeId::from(slot as u64))
    }

    #[inline]
    fn size_hint(&self) -> (usize, Option<usize>) {
        let rem = self.slice.len().saturating_sub(self.index);
        (rem, Some(rem))
    }
}

impl<'a> ExactSizeIterator for SlotChildIter<'a> {}

#[inline]
fn to_slot(node_id: taffy::NodeId) -> usize {
    u64::from(node_id) as usize
}

impl TraversePartialTree for MasonEngine {
    type ChildIter<'a> = SlotChildIter<'a>;

    #[inline]
    fn child_ids(&self, parent_node_id: taffy::NodeId) -> Self::ChildIter<'_> {
        let slot = to_slot(parent_node_id);
        SlotChildIter {
            slice: &self.nodes[slot].children,
            index: 0,
        }
    }

    #[inline]
    fn child_count(&self, parent_node_id: taffy::NodeId) -> usize {
        self.nodes[to_slot(parent_node_id)].children.len()
    }

    #[inline]
    fn get_child_id(&self, parent_node_id: taffy::NodeId, child_index: usize) -> taffy::NodeId {
        let c_slot = self.nodes[to_slot(parent_node_id)].children[child_index];
        taffy::NodeId::from(c_slot as u64)
    }
}

impl TraverseTree for MasonEngine {}

impl CacheTree for MasonEngine {
    #[inline]
    fn cache_get(
        &self,
        node_id: taffy::NodeId,
        known_dimensions: Size<Option<f32>>,
        available_space: Size<AvailableSpace>,
        run_mode: RunMode,
    ) -> Option<LayoutOutput> {
        self.nodes[to_slot(node_id)]
            .taffy_cache
            .get(known_dimensions, available_space, run_mode)
    }

    #[inline]
    fn cache_store(
        &mut self,
        node_id: taffy::NodeId,
        known_dimensions: Size<Option<f32>>,
        available_space: Size<AvailableSpace>,
        run_mode: RunMode,
        layout_output: LayoutOutput,
    ) {
        self.nodes[to_slot(node_id)].taffy_cache.store(
            known_dimensions,
            available_space,
            run_mode,
            layout_output,
        );
    }

    #[inline]
    fn cache_clear(&mut self, node_id: taffy::NodeId) {
        self.nodes[to_slot(node_id)].taffy_cache.clear();
    }
}

impl LayoutPartialTree for MasonEngine {
    type CoreContainerStyle<'a> = &'a Style;

    #[inline]
    fn get_core_container_style(&self, node_id: taffy::NodeId) -> Self::CoreContainerStyle<'_> {
        &self.nodes[to_slot(node_id)].style.taffy
    }

    #[inline]
    fn set_unrounded_layout(&mut self, node_id: taffy::NodeId, layout: &Layout) {
        self.nodes[to_slot(node_id)].unrounded_layout = *layout;
    }

    fn compute_child_layout(&mut self, node_id: taffy::NodeId, inputs: LayoutInput) -> LayoutOutput {
        #[cfg(test)]
        {
            self.dbg_calls += 1;
        }
        if inputs.run_mode == RunMode::PerformHiddenLayout {
            return compute_hidden_layout(self, node_id);
        }

        if let Some(cached) = self.cache_get(
            node_id,
            inputs.known_dimensions,
            inputs.available_space,
            inputs.run_mode,
        ) {
            #[cfg(test)]
            {
                self.dbg_cache_hits += 1;
            }
            let slot = to_slot(node_id);
            if self.nodes[slot].children.is_empty() && self.resolve_measure_binding(slot).is_some() {
                self.stats.measure_cache_hits += 1;
            }
            return cached;
        }
        #[cfg(test)]
        {
            if inputs.run_mode == RunMode::ComputeSize {
                self.dbg_compute_size_misses += 1;
            } else {
                self.dbg_perform_layout_misses += 1;
            }
        }

        let output = {
            let slot = to_slot(node_id);
            let is_collapsed = self.nodes[slot].is_collapsed();
            if is_collapsed {
                compute_hidden_layout(self, node_id)
            } else {
                let has_children = !self.nodes[slot].children.is_empty();
                let has_measure = self.resolve_measure_binding(slot).is_some();
                let mode = self.nodes[slot].style.layout_mode;

                if !has_children {
                    if has_measure {
                        // In Taffy without `content_size`, `PerformLayout` with both known
                        // dimensions set discards the measure callback's return value; avoid
                        // invoking the host callback redundantly by passing a no-op measurer.
                        if inputs.run_mode == RunMode::PerformLayout
                            && inputs.known_dimensions.width.is_some()
                            && inputs.known_dimensions.height.is_some()
                        {
                            self.stats.measure_cache_hits += 1;
                            let style = &self.nodes[slot].style.taffy;
                            compute_leaf_layout(inputs, style, |_, _| Size::ZERO)
                        } else {
                            let style = self.nodes[slot].style.taffy.clone();
                            compute_leaf_layout(inputs, &style, |known_dims, avail_space| {
                                self.measure_leaf_with_cache(slot, known_dims, avail_space)
                            })
                        }
                    } else {
                        let style = &self.nodes[slot].style.taffy;
                        compute_leaf_layout(inputs, style, |_, _| Size::ZERO)
                    }
                } else {
                    match mode {
                        LayoutMode::None => compute_hidden_layout(self, node_id),
                        LayoutMode::CssFlex => compute_flexbox_layout(self, node_id, inputs),
                        LayoutMode::CssGrid => compute_grid_layout(self, node_id, inputs),
                        LayoutMode::CssBlock => compute_block_layout(self, node_id, inputs),
                        LayoutMode::MobileStack => compute_stack_layout(self, node_id, inputs),
                        LayoutMode::MobileDock => compute_dock_layout(self, node_id, inputs),
                        LayoutMode::MobileWrap => compute_wrap_layout(self, node_id, inputs),
                        LayoutMode::MobileAbsolute => compute_absolute_layout(self, node_id, inputs),
                        LayoutMode::MobileGrid => compute_mobile_grid_layout(self, node_id, inputs),
                    }
                }
            }
        };

        self.cache_store(
            node_id,
            inputs.known_dimensions,
            inputs.available_space,
            inputs.run_mode,
            output,
        );
        output
    }
}

impl LayoutFlexboxContainer for MasonEngine {
    type FlexboxContainerStyle<'a> = &'a Style;
    type FlexboxItemStyle<'a> = &'a Style;

    #[inline]
    fn get_flexbox_container_style(&self, node_id: taffy::NodeId) -> Self::FlexboxContainerStyle<'_> {
        &self.nodes[to_slot(node_id)].style.taffy
    }

    #[inline]
    fn get_flexbox_child_style(&self, child_node_id: taffy::NodeId) -> Self::FlexboxItemStyle<'_> {
        &self.nodes[to_slot(child_node_id)].style.taffy
    }
}

impl LayoutGridContainer for MasonEngine {
    type GridContainerStyle<'a> = &'a Style;
    type GridItemStyle<'a> = &'a Style;

    #[inline]
    fn get_grid_container_style(&self, node_id: taffy::NodeId) -> Self::GridContainerStyle<'_> {
        &self.nodes[to_slot(node_id)].style.taffy
    }

    #[inline]
    fn get_grid_child_style(&self, child_node_id: taffy::NodeId) -> Self::GridItemStyle<'_> {
        &self.nodes[to_slot(child_node_id)].style.taffy
    }
}

impl LayoutBlockContainer for MasonEngine {
    type BlockContainerStyle<'a> = &'a Style;
    type BlockItemStyle<'a> = &'a Style;

    #[inline]
    fn get_block_container_style(&self, node_id: taffy::NodeId) -> Self::BlockContainerStyle<'_> {
        &self.nodes[to_slot(node_id)].style.taffy
    }

    #[inline]
    fn get_block_child_style(&self, child_node_id: taffy::NodeId) -> Self::BlockItemStyle<'_> {
        &self.nodes[to_slot(child_node_id)].style.taffy
    }
}

impl RoundTree for MasonEngine {
    #[inline]
    fn get_unrounded_layout(&self, node_id: taffy::NodeId) -> &Layout {
        &self.nodes[to_slot(node_id)].unrounded_layout
    }

    #[inline]
    fn set_final_layout(&mut self, node_id: taffy::NodeId, layout: &Layout) {
        self.nodes[to_slot(node_id)].final_layout = *layout;
    }
}

impl MobileLayoutTree for MasonEngine {
    #[inline]
    fn mobile_node_style(&self, node_id: taffy::NodeId) -> &NodeStyle {
        &self.nodes[to_slot(node_id)].style
    }

    #[inline]
    fn mobile_is_collapsed(&self, node_id: taffy::NodeId) -> bool {
        self.nodes[to_slot(node_id)].is_collapsed()
    }
}

impl FlattenTree for MasonEngine {
    #[inline]
    fn child_count(&self, slot: usize) -> usize {
        self.nodes[slot].children.len()
    }

    #[inline]
    fn child_at(&self, slot: usize, idx: usize) -> usize {
        self.nodes[slot].children[idx]
    }

    #[inline]
    fn node_id(&self, slot: usize) -> NodeId {
        self.nodes[slot].id
    }

    #[inline]
    fn node_flags(&self, slot: usize) -> u32 {
        self.nodes[slot].flags
    }

    #[inline]
    fn local_xy(&self, slot: usize) -> (f32, f32) {
        let loc = self.nodes[slot].final_layout.location;
        (loc.x, loc.y)
    }

    #[inline]
    fn set_flat_coords(
        &mut self,
        slot: usize,
        flat_parent_id: NodeId,
        flat_x: f32,
        flat_y: f32,
        flattened: bool,
    ) {
        let node = &mut self.nodes[slot];
        node.flat_parent_id = flat_parent_id;
        node.flat_x = flat_x;
        node.flat_y = flat_y;
        node.flattened = flattened;
    }
}

#[cfg(test)]
mod visual_only_tests {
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
}
