use taffy::geometry::Rect;
use taffy::style::{Display, FlexDirection, LengthPercentageAuto, Style};
use taffy::tree::Layout;

use crate::css::visual::{NsTextVisual, NsVisualStyle};
use crate::grid_parser::GridAreaRect;
use crate::measure::{MeasureBinding, MeasureCache};
use crate::style::{MobileStyle, NodeCalcBindings, NodeStyle};
use crate::types::{
    LayoutMode, NodeId, NsLayoutRect, NS_MASON_NODE_CLIPS, NS_MASON_NODE_COLLAPSED,
    NS_MASON_RECT_COLLAPSED, NS_MASON_RECT_DIRTY, NS_MASON_RECT_FLATTENED, NS_MASON_RECT_NONE,
};

use super::cache::{EmittedSnapshot, LayoutCache};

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
pub(super) struct LayoutStyleSnapshot {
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
    pub(super) grid_template_areas: Option<Box<Vec<(String, GridAreaRect)>>>,
    pub(super) grid_area_name: Option<String>,
    calc_bindings: Option<Box<NodeCalcBindings>>,
    has_clip_flag: bool,
    is_collapsed: bool,
}

impl LayoutStyleSnapshot {
    #[inline]
    pub(super) fn capture(style: &NodeStyle, flags: u32) -> Self {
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
    pub(super) fn matches(&self, style: &NodeStyle, flags: u32) -> bool {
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
pub(super) struct TextMeasureSnapshot {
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
    pub(super) fn capture(visual: Option<&NsVisualStyle>) -> Self {
        match visual {
            Some(v) => Self::from_text(&v.text),
            None => Self::from_text(&NsTextVisual::default()),
        }
    }
}

pub(super) struct NodeEntry {
    pub(super) alive: bool,
    pub(super) id: NodeId,
    pub(super) parent: Option<usize>,
    pub(super) children: Vec<usize>,
    pub(super) style: NodeStyle,
    pub(super) visual: Option<Box<NsVisualStyle>>,
    pub(super) flags: u32,
    pub(super) widget_opcode: u8,
    pub(super) style_gen: u32,
    pub(super) last_font_family_hash: u64,
    pub(super) measure: Option<MeasureBinding>,
    pub(super) measure_cache: MeasureCache,
    pub(super) taffy_cache: LayoutCache,
    pub(super) unrounded_layout: Layout,
    pub(super) final_layout: Layout,
    pub(super) flat_parent_id: NodeId,
    pub(super) flat_x: f32,
    pub(super) flat_y: f32,
    pub(super) flattened: bool,
    pub(super) last_emitted: Option<EmittedSnapshot>,
}

impl NodeEntry {
    pub(super) fn new(id: NodeId, layout_mode: LayoutMode, flags: u32) -> Self {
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
    pub(super) fn visual_mut(&mut self) -> &mut NsVisualStyle {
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
    pub(super) fn is_collapsed(&self) -> bool {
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
    pub(super) fn snapshot(&self) -> EmittedSnapshot {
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
    pub(super) fn to_layout_rect(&self, dirty: bool) -> NsLayoutRect {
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
