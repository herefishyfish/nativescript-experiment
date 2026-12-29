//! Compact style representation & mutation API mapping `@ns-experiment/kernel` `StyleProp` (1..59)
//! and extended CSS Grid / Web layout properties (60..89) onto `taffy::Style` + `MobileStyle`.

use taffy::geometry::{Point, Rect, Size};
use taffy::style::{
    AlignContent, AlignItems, AlignSelf, BoxSizing, Dimension, Display, FlexDirection, FlexWrap,
    GridAutoFlow, GridPlacement, JustifyContent, LengthPercentage, LengthPercentageAuto, Overflow,
    Position, Style,
};
use taffy::style_helpers::{TaffyGridLine, TaffyGridSpan};

use crate::css::logical::{LogicalStore, DIR_LTR, DIR_RTL, WRITING_HORIZONTAL_TB};
use crate::grid_parser::{
    parse_auto_tracks, parse_grid_area, parse_grid_auto_flow, parse_grid_line,
    parse_grid_placement, parse_grid_template_areas, parse_mobile_grid_tracks,
    parse_template_tracks, GridAreaRect, GridAreaSpec,
};
use crate::types::{
    LayoutMode, MobileGridTrack, NS_MASON_EDGE_BOTTOM, NS_MASON_EDGE_LEFT, NS_MASON_EDGE_RIGHT,
    NS_MASON_EDGE_TOP, NS_MASON_NODE_CLIPS, NS_MASON_NODE_LAYOUT_ONLY, NS_MASON_UNIT_AUTO,
    NS_MASON_UNIT_PERCENT, NS_MASON_UNIT_POINTS,
};

// Canonical kernel StyleProp (1..33)
pub const PROP_DISPLAY: u16 = 1;
pub const PROP_FLEX_DIRECTION: u16 = 2;
pub const PROP_FLEX_WRAP: u16 = 3;
pub const PROP_JUSTIFY_CONTENT: u16 = 4;
pub const PROP_ALIGN_ITEMS: u16 = 5;
pub const PROP_ALIGN_SELF: u16 = 6;
pub const PROP_POSITION_TYPE: u16 = 7;

pub const PROP_WIDTH: u16 = 10;
pub const PROP_HEIGHT: u16 = 11;
pub const PROP_MIN_WIDTH: u16 = 12;
pub const PROP_MIN_HEIGHT: u16 = 13;
pub const PROP_MAX_WIDTH: u16 = 14;
pub const PROP_MAX_HEIGHT: u16 = 15;
pub const PROP_FLEX_GROW: u16 = 16;
pub const PROP_FLEX_SHRINK: u16 = 17;
pub const PROP_FLEX_BASIS: u16 = 18;
pub const PROP_GAP: u16 = 19;
pub const PROP_ROW_GAP: u16 = 20;
pub const PROP_COLUMN_GAP: u16 = 21;
pub const PROP_ASPECT_RATIO: u16 = 22;

pub const PROP_MARGIN: u16 = 30;
pub const PROP_PADDING: u16 = 31;
pub const PROP_BORDER: u16 = 32;
pub const PROP_INSET: u16 = 33;

// Extended Mobile / Desktop compat props (40..59)
pub const PROP_ABS_LEFT: u16 = 40;
pub const PROP_ABS_TOP: u16 = 41;
pub const PROP_WRAP_ITEM_WIDTH: u16 = 42;
pub const PROP_WRAP_ITEM_HEIGHT: u16 = 43;

pub const PROP_HORIZONTAL_ALIGNMENT: u16 = 50;
pub const PROP_VERTICAL_ALIGNMENT: u16 = 51;
pub const PROP_ORIENTATION: u16 = 52;
pub const PROP_GRID_ROW: u16 = 53;
pub const PROP_GRID_COL: u16 = 54;
pub const PROP_GRID_ROW_SPAN: u16 = 55;
pub const PROP_GRID_COL_SPAN: u16 = 56;
pub const PROP_DOCK: u16 = 57;
pub const PROP_STRETCH_LAST_CHILD: u16 = 58;
pub const PROP_FLEX_ORDER: u16 = 59;

// Extended CSS Grid & Web props (60..89)
pub const PROP_GRID_TEMPLATE_COLS: u16 = 60;
pub const PROP_GRID_TEMPLATE_ROWS: u16 = 61;
pub const PROP_GRID_AUTO_FLOW: u16 = 62;
pub const PROP_GRID_AUTO_COLS: u16 = 63;
pub const PROP_GRID_AUTO_ROWS: u16 = 64;
pub const PROP_GRID_COL_START: u16 = 65;
pub const PROP_GRID_COL_END: u16 = 66;
pub const PROP_GRID_ROW_START: u16 = 67;
pub const PROP_GRID_ROW_END: u16 = 68;
pub const PROP_GRID_COLUMN: u16 = 69;
pub const PROP_GRID_ROW_SHORTHAND: u16 = 70;
pub const PROP_ALIGN_CONTENT: u16 = 71;
pub const PROP_JUSTIFY_ITEMS: u16 = 72;
pub const PROP_JUSTIFY_SELF: u16 = 73;
pub const PROP_OVERFLOW_X: u16 = 74;
pub const PROP_OVERFLOW_Y: u16 = 75;
pub const PROP_LAYOUT_MODE: u16 = 76;
pub const PROP_IS_LAYOUT_ONLY: u16 = 77;
pub const PROP_BOX_SIZING: u16 = 78;
pub const PROP_SCROLLBAR_WIDTH: u16 = 79;
pub const PROP_GRID_COL_SPAN_EXACT: u16 = 80;
pub const PROP_GRID_ROW_SPAN_EXACT: u16 = 81;

// Extended CSS v2.1.0 layout props (82..88)
pub const PROP_GRID_TEMPLATE_AREAS: u16 = 82;
pub const PROP_GRID_AREA: u16 = 83;
pub const PROP_DIRECTION: u16 = 84;
pub const PROP_WRITING_MODE: u16 = 85;
pub const PROP_Z_INDEX: u16 = 86;
pub const PROP_FLOAT: u16 = 87;
pub const PROP_CLEAR: u16 = 88;

// Extended display enum values (v2.0.0: 0..3; v2.1.0: 4..8)
pub const DISPLAY_FLEX: u8 = 0;
pub const DISPLAY_BLOCK: u8 = 1;
pub const DISPLAY_NONE: u8 = 2;
pub const DISPLAY_GRID: u8 = 3;
pub const DISPLAY_INLINE: u8 = 4;
pub const DISPLAY_INLINE_BLOCK: u8 = 5;
pub const DISPLAY_INLINE_FLEX: u8 = 6;
pub const DISPLAY_INLINE_GRID: u8 = 7;
pub const DISPLAY_FLOW_ROOT: u8 = 8;

// Extended position enum values (v2.0.0: 0..1; v2.1.0: 2..4)
pub const POSITION_RELATIVE: u8 = 0;
pub const POSITION_ABSOLUTE: u8 = 1;
pub const POSITION_STATIC: u8 = 2;
pub const POSITION_FIXED: u8 = 3;
pub const POSITION_STICKY: u8 = 4;

/// Mixed linear `% + px` calc expressions stored lazily for nodes using `calc(50% - 16px)` etc.
#[derive(Clone, Debug, Default)]
pub struct NodeCalcBindings {
    pub width: Option<(f32, f32)>,
    pub height: Option<(f32, f32)>,
    pub min_width: Option<(f32, f32)>,
    pub min_height: Option<(f32, f32)>,
    pub max_width: Option<(f32, f32)>,
    pub max_height: Option<(f32, f32)>,
    pub flex_basis: Option<(f32, f32)>,
    pub margin: [Option<(f32, f32)>; 4],
    pub padding: [Option<(f32, f32)>; 4],
    pub inset: [Option<(f32, f32)>; 4],
}

impl NodeCalcBindings {
    pub fn is_empty(&self) -> bool {
        self.width.is_none()
            && self.height.is_none()
            && self.min_width.is_none()
            && self.min_height.is_none()
            && self.max_width.is_none()
            && self.max_height.is_none()
            && self.flex_basis.is_none()
            && self.margin.iter().all(|x| x.is_none())
            && self.padding.iter().all(|x| x.is_none())
            && self.inset.iter().all(|x| x.is_none())
    }
}

/// Extra NativeScript mobile layout attributes that sit alongside `taffy::Style`.
#[derive(Clone, Debug)]
pub struct MobileStyle {
    /// 0 = vertical (Stack default), 1 = horizontal (Wrap default)
    pub orientation: u8,
    /// 0 = stretch, 1 = left, 2 = center, 3 = right
    pub h_align: u8,
    /// 0 = stretch, 1 = top, 2 = center, 3 = bottom
    pub v_align: u8,
    /// Dock edge: 0 = left, 1 = top, 2 = right, 3 = bottom
    pub dock: u8,
    /// DockLayout stretchLastChild (default true)
    pub stretch_last_child: bool,
    /// WrapLayout fixed itemWidth (< 0 means auto)
    pub wrap_item_width: f32,
    /// WrapLayout fixed itemHeight (< 0 means auto)
    pub wrap_item_height: f32,
    /// AbsoluteLayout left offset
    pub abs_left: f32,
    /// AbsoluteLayout top offset
    pub abs_top: f32,
    /// MobileGrid 0-based row / col / span
    pub grid_row: u16,
    pub grid_col: u16,
    pub grid_row_span: u16,
    pub grid_col_span: u16,
    /// MobileGrid explicit track definitions
    pub grid_rows: Vec<MobileGridTrack>,
    pub grid_cols: Vec<MobileGridTrack>,
    /// Flex order hint (for mobile or future ordering)
    pub flex_order: i32,
}

impl Default for MobileStyle {
    fn default() -> Self {
        Self {
            orientation: 0,
            h_align: 0,
            v_align: 0,
            dock: 0,
            stretch_last_child: true,
            wrap_item_width: -1.0,
            wrap_item_height: -1.0,
            abs_left: 0.0,
            abs_top: 0.0,
            grid_row: 0,
            grid_col: 0,
            grid_row_span: 1,
            grid_col_span: 1,
            grid_rows: Vec::new(),
            grid_cols: Vec::new(),
            flex_order: 0,
        }
    }
}

/// Complete style state for a single `MasonEngine` node.
#[derive(Clone, Debug)]
pub struct NodeStyle {
    pub layout_mode: LayoutMode,
    pub taffy: Style,
    pub mobile: MobileStyle,
    pub css_display: u8,
    pub css_position: u8,
    pub css_flex_direction: FlexDirection,
    pub direction: u8,
    pub writing_mode: u8,
    pub z_index: i32,
    pub css_float: u8,
    pub css_clear: u8,
    pub stored_inset: Rect<LengthPercentageAuto>,
    pub grid_template_areas: Option<Box<Vec<(String, GridAreaRect)>>>,
    pub grid_area_name: Option<String>,
    pub logical: Option<Box<LogicalStore>>,
    pub calc_bindings: Option<Box<NodeCalcBindings>>,
}

impl NodeStyle {
    pub fn new(layout_mode: LayoutMode) -> Self {
        let mut taffy = Style::DEFAULT;
        let (display, css_display) = match layout_mode {
            LayoutMode::CssFlex => (Display::Flex, DISPLAY_FLEX),
            LayoutMode::CssGrid => (Display::Grid, DISPLAY_GRID),
            LayoutMode::CssBlock => (Display::Block, DISPLAY_BLOCK),
            LayoutMode::None => (Display::None, DISPLAY_NONE),
            // Mobile containers keep non-None display for Taffy parent interactions
            _ => (Display::Flex, DISPLAY_FLEX),
        };
        taffy.display = display;
        let mut mobile = MobileStyle::default();
        if layout_mode == LayoutMode::MobileWrap {
            mobile.orientation = 1; // WrapLayout defaults to horizontal
        }
        Self {
            layout_mode,
            taffy,
            mobile,
            css_display,
            css_position: POSITION_RELATIVE,
            css_flex_direction: FlexDirection::Row,
            direction: DIR_LTR,
            writing_mode: WRITING_HORIZONTAL_TB,
            z_index: 0,
            css_float: 0,
            css_clear: 0,
            stored_inset: Rect::auto(),
            grid_template_areas: None,
            grid_area_name: None,
            logical: None,
            calc_bindings: None,
        }
    }

    pub fn reset(&mut self) {
        let mode = self.layout_mode;
        *self = Self::new(mode);
    }

    pub fn set_layout_mode(&mut self, mode: LayoutMode) {
        self.layout_mode = mode;
        let (display, css_display) = match mode {
            LayoutMode::CssFlex => (Display::Flex, DISPLAY_FLEX),
            LayoutMode::CssGrid => (Display::Grid, DISPLAY_GRID),
            LayoutMode::CssBlock => (Display::Block, DISPLAY_BLOCK),
            LayoutMode::None => (Display::None, DISPLAY_NONE),
            _ => (Display::Flex, DISPLAY_FLEX),
        };
        self.taffy.display = display;
        self.css_display = css_display;
        if mode == LayoutMode::MobileWrap && self.mobile.orientation == 0 {
            self.mobile.orientation = 1;
        }
    }

    /// Synchronize effective Taffy `flex_direction` with `css_flex_direction` and `direction` (LTR/RTL).
    #[inline]
    pub fn sync_flex_direction_for_rtl(&mut self) {
        self.taffy.flex_direction = if self.direction == DIR_RTL {
            match self.css_flex_direction {
                FlexDirection::Row => FlexDirection::RowReverse,
                FlexDirection::RowReverse => FlexDirection::Row,
                other => other,
            }
        } else {
            self.css_flex_direction
        };
    }

    /// Synchronize Taffy `inset` according to `css_position` (`position: static` ignores insets).
    #[inline]
    pub fn sync_inset_for_position(&mut self) {
        if self.css_position == POSITION_STATIC {
            self.taffy.inset = Rect::auto();
        } else {
            self.taffy.inset = self.stored_inset;
        }
    }

    #[inline]
    pub fn logical_mut(&mut self) -> &mut LogicalStore {
        self.logical.get_or_insert_with(|| Box::new(LogicalStore::default()))
    }

    #[inline]
    pub fn calc_mut(&mut self) -> &mut NodeCalcBindings {
        self.calc_bindings
            .get_or_insert_with(|| Box::new(NodeCalcBindings::default()))
    }
}

#[inline]
fn to_dimension(value: f32, unit: u32) -> Dimension {
    match unit {
        NS_MASON_UNIT_POINTS if value.is_finite() => Dimension::Length(value),
        NS_MASON_UNIT_PERCENT if value.is_finite() => Dimension::Percent(value / 100.0),
        _ => Dimension::Auto,
    }
}

#[inline]
fn to_length_pct(value: f32, unit: u32) -> LengthPercentage {
    match unit {
        NS_MASON_UNIT_PERCENT if value.is_finite() => LengthPercentage::Percent(value / 100.0),
        NS_MASON_UNIT_POINTS if value.is_finite() => LengthPercentage::Length(value.max(0.0)),
        _ => LengthPercentage::Length(0.0),
    }
}

#[inline]
fn to_length_pct_auto(value: f32, unit: u32) -> LengthPercentageAuto {
    match unit {
        NS_MASON_UNIT_POINTS if value.is_finite() => LengthPercentageAuto::Length(value),
        NS_MASON_UNIT_PERCENT if value.is_finite() => LengthPercentageAuto::Percent(value / 100.0),
        NS_MASON_UNIT_AUTO => LengthPercentageAuto::Auto,
        _ => LengthPercentageAuto::Auto,
    }
}

/// Apply a scalar or dimension `f32` property. Returns `true` if style changed / recognized.
pub fn apply_style_f32(style: &mut NodeStyle, prop_id: u16, value: f32, unit: u32) -> bool {
    match prop_id {
        PROP_WIDTH => style.taffy.size.width = to_dimension(value, unit),
        PROP_HEIGHT => style.taffy.size.height = to_dimension(value, unit),
        PROP_MIN_WIDTH => style.taffy.min_size.width = to_dimension(value, unit),
        PROP_MIN_HEIGHT => style.taffy.min_size.height = to_dimension(value, unit),
        PROP_MAX_WIDTH => style.taffy.max_size.width = to_dimension(value, unit),
        PROP_MAX_HEIGHT => style.taffy.max_size.height = to_dimension(value, unit),
        PROP_FLEX_GROW => style.taffy.flex_grow = if value.is_finite() { value.max(0.0) } else { 0.0 },
        PROP_FLEX_SHRINK => {
            style.taffy.flex_shrink = if value.is_finite() { value.max(0.0) } else { 1.0 }
        }
        PROP_FLEX_BASIS => style.taffy.flex_basis = to_dimension(value, unit),
        PROP_GAP => {
            let g = to_length_pct(value, if unit == NS_MASON_UNIT_AUTO { NS_MASON_UNIT_POINTS } else { unit });
            style.taffy.gap = Size { width: g, height: g };
        }
        PROP_ROW_GAP => {
            let g = to_length_pct(value, if unit == NS_MASON_UNIT_AUTO { NS_MASON_UNIT_POINTS } else { unit });
            style.taffy.gap.height = g;
        }
        PROP_COLUMN_GAP => {
            let g = to_length_pct(value, if unit == NS_MASON_UNIT_AUTO { NS_MASON_UNIT_POINTS } else { unit });
            style.taffy.gap.width = g;
        }
        PROP_ASPECT_RATIO => {
            if value.is_finite() && value > 0.0 {
                style.taffy.aspect_ratio = Some(value);
            } else {
                style.taffy.aspect_ratio = None;
            }
        }
        PROP_ABS_LEFT => {
            style.mobile.abs_left = if value.is_finite() { value } else { 0.0 };
        }
        PROP_ABS_TOP => {
            style.mobile.abs_top = if value.is_finite() { value } else { 0.0 };
        }
        PROP_WRAP_ITEM_WIDTH => {
            style.mobile.wrap_item_width = if value.is_finite() { value } else { -1.0 };
        }
        PROP_WRAP_ITEM_HEIGHT => {
            style.mobile.wrap_item_height = if value.is_finite() { value } else { -1.0 };
        }
        PROP_SCROLLBAR_WIDTH => {
            style.taffy.scrollbar_width = if value.is_finite() { value.max(0.0) } else { 0.0 };
        }
        _ => return false,
    }
    true
}

/// Apply an `i32` / enum property. May also mutate `node_flags` (e.g. `IS_LAYOUT_ONLY`, `OVERFLOW`).
pub fn apply_style_i32(
    style: &mut NodeStyle,
    node_flags: &mut u32,
    prop_id: u16,
    value: i32,
) -> bool {
    match prop_id {
        PROP_DISPLAY => match value {
            0 => {
                style.css_display = DISPLAY_FLEX;
                style.taffy.display = Display::Flex;
                if !style.layout_mode.is_mobile() {
                    style.layout_mode = LayoutMode::CssFlex;
                }
            }
            1 => {
                style.css_display = DISPLAY_BLOCK;
                style.taffy.display = Display::Block;
                style.layout_mode = LayoutMode::CssBlock;
            }
            2 => {
                style.css_display = DISPLAY_NONE;
                style.taffy.display = Display::None;
                style.layout_mode = LayoutMode::None;
            }
            3 => {
                style.css_display = DISPLAY_GRID;
                style.taffy.display = Display::Grid;
                style.layout_mode = LayoutMode::CssGrid;
            }
            4 => {
                // inline: shrink-wrapping horizontal row flow
                style.css_display = DISPLAY_INLINE;
                style.taffy.display = Display::Flex;
                style.layout_mode = LayoutMode::CssFlex;
                style.css_flex_direction = FlexDirection::Row;
                style.sync_flex_direction_for_rtl();
                style.taffy.flex_wrap = FlexWrap::Wrap;
            }
            5 => {
                // inline-block
                style.css_display = DISPLAY_INLINE_BLOCK;
                style.taffy.display = Display::Block;
                style.layout_mode = LayoutMode::CssBlock;
            }
            6 => {
                // inline-flex
                style.css_display = DISPLAY_INLINE_FLEX;
                style.taffy.display = Display::Flex;
                style.layout_mode = LayoutMode::CssFlex;
            }
            7 => {
                // inline-grid
                style.css_display = DISPLAY_INLINE_GRID;
                style.taffy.display = Display::Grid;
                style.layout_mode = LayoutMode::CssGrid;
            }
            8 => {
                // flow-root (new BFC)
                style.css_display = DISPLAY_FLOW_ROOT;
                style.taffy.display = Display::Block;
                style.layout_mode = LayoutMode::CssBlock;
            }
            _ => return false,
        },
        PROP_FLEX_DIRECTION => {
            style.css_flex_direction = match value {
                0 => FlexDirection::Row,
                1 => FlexDirection::Column,
                2 => FlexDirection::RowReverse,
                3 => FlexDirection::ColumnReverse,
                _ => FlexDirection::Row,
            };
            style.sync_flex_direction_for_rtl();
        }
        PROP_FLEX_WRAP => {
            style.taffy.flex_wrap = match value {
                0 => FlexWrap::NoWrap,
                1 => FlexWrap::Wrap,
                2 => FlexWrap::WrapReverse,
                _ => FlexWrap::NoWrap,
            };
        }
        PROP_JUSTIFY_CONTENT => {
            style.taffy.justify_content = match value {
                0 => Some(JustifyContent::FlexStart),
                1 => Some(JustifyContent::FlexEnd),
                2 => Some(JustifyContent::Center),
                3 => Some(JustifyContent::SpaceBetween),
                4 => Some(JustifyContent::SpaceAround),
                5 => Some(JustifyContent::SpaceEvenly),
                6 => Some(JustifyContent::Start),
                7 => Some(JustifyContent::End),
                8 => Some(JustifyContent::Stretch),
                _ => None,
            };
        }
        PROP_ALIGN_ITEMS => {
            style.taffy.align_items = match value {
                0 => Some(AlignItems::Stretch),
                1 => Some(AlignItems::FlexStart),
                2 => Some(AlignItems::FlexEnd),
                3 => Some(AlignItems::Center),
                4 => Some(AlignItems::Baseline),
                5 => Some(AlignItems::Start),
                6 => Some(AlignItems::End),
                _ => None,
            };
        }
        PROP_ALIGN_SELF => {
            style.taffy.align_self = match value {
                0 => None, // Auto
                1 => Some(AlignSelf::Stretch),
                2 => Some(AlignSelf::FlexStart),
                3 => Some(AlignSelf::FlexEnd),
                4 => Some(AlignSelf::Center),
                5 => Some(AlignSelf::Baseline),
                6 => Some(AlignSelf::Start),
                7 => Some(AlignSelf::End),
                _ => None,
            };
        }
        PROP_POSITION_TYPE => {
            style.css_position = match value {
                1 => POSITION_ABSOLUTE,
                2 => POSITION_STATIC,
                3 => POSITION_FIXED,
                4 => POSITION_STICKY,
                _ => POSITION_RELATIVE,
            };
            style.taffy.position = match style.css_position {
                POSITION_ABSOLUTE | POSITION_FIXED => Position::Absolute,
                _ => Position::Relative,
            };
            style.sync_inset_for_position();
        }
        PROP_HORIZONTAL_ALIGNMENT => {
            style.mobile.h_align = value.clamp(0, 3) as u8;
        }
        PROP_VERTICAL_ALIGNMENT => {
            style.mobile.v_align = value.clamp(0, 3) as u8;
        }
        PROP_ORIENTATION => {
            style.mobile.orientation = if value != 0 { 1 } else { 0 };
        }
        PROP_GRID_ROW => {
            let r = value.max(0) as u16;
            style.mobile.grid_row = r;
            style.taffy.grid_row.start = GridPlacement::from_line_index((r as i16).saturating_add(1));
        }
        PROP_GRID_COL => {
            let c = value.max(0) as u16;
            style.mobile.grid_col = c;
            style.taffy.grid_column.start =
                GridPlacement::from_line_index((c as i16).saturating_add(1));
        }
        PROP_GRID_ROW_SPAN => {
            let s = value.max(1) as u16;
            style.mobile.grid_row_span = s;
            style.taffy.grid_row.end = GridPlacement::from_span(s);
        }
        PROP_GRID_COL_SPAN => {
            let s = value.max(1) as u16;
            style.mobile.grid_col_span = s;
            style.taffy.grid_column.end = GridPlacement::from_span(s);
        }
        PROP_DOCK => {
            style.mobile.dock = value.clamp(0, 3) as u8;
        }
        PROP_STRETCH_LAST_CHILD => {
            style.mobile.stretch_last_child = value != 0;
        }
        PROP_FLEX_ORDER => {
            style.mobile.flex_order = value;
        }
        PROP_GRID_AUTO_FLOW => {
            style.taffy.grid_auto_flow = match value {
                1 => GridAutoFlow::Column,
                2 => GridAutoFlow::RowDense,
                3 => GridAutoFlow::ColumnDense,
                _ => GridAutoFlow::Row,
            };
        }
        PROP_GRID_COL_START => {
            style.taffy.grid_column.start = if value == 0 {
                GridPlacement::Auto
            } else {
                GridPlacement::from_line_index(value.clamp(i16::MIN as i32, i16::MAX as i32) as i16)
            };
        }
        PROP_GRID_COL_END => {
            style.taffy.grid_column.end = if value == 0 {
                GridPlacement::Auto
            } else {
                GridPlacement::from_line_index(value.clamp(i16::MIN as i32, i16::MAX as i32) as i16)
            };
        }
        PROP_GRID_ROW_START => {
            style.taffy.grid_row.start = if value == 0 {
                GridPlacement::Auto
            } else {
                GridPlacement::from_line_index(value.clamp(i16::MIN as i32, i16::MAX as i32) as i16)
            };
        }
        PROP_GRID_ROW_END => {
            style.taffy.grid_row.end = if value == 0 {
                GridPlacement::Auto
            } else {
                GridPlacement::from_line_index(value.clamp(i16::MIN as i32, i16::MAX as i32) as i16)
            };
        }
        PROP_GRID_COL_SPAN_EXACT => {
            style.taffy.grid_column.end = GridPlacement::from_span(value.max(1) as u16);
        }
        PROP_GRID_ROW_SPAN_EXACT => {
            style.taffy.grid_row.end = GridPlacement::from_span(value.max(1) as u16);
        }
        PROP_ALIGN_CONTENT => {
            style.taffy.align_content = match value {
                0 => Some(AlignContent::Stretch),
                1 => Some(AlignContent::FlexStart),
                2 => Some(AlignContent::FlexEnd),
                3 => Some(AlignContent::Center),
                4 => Some(AlignContent::SpaceBetween),
                5 => Some(AlignContent::SpaceAround),
                6 => Some(AlignContent::SpaceEvenly),
                7 => Some(AlignContent::Start),
                8 => Some(AlignContent::End),
                _ => None,
            };
        }
        PROP_JUSTIFY_ITEMS => {
            style.taffy.justify_items = match value {
                0 => Some(AlignItems::Stretch),
                1 => Some(AlignItems::FlexStart),
                2 => Some(AlignItems::FlexEnd),
                3 => Some(AlignItems::Center),
                4 => Some(AlignItems::Baseline),
                5 => Some(AlignItems::Start),
                6 => Some(AlignItems::End),
                _ => None,
            };
        }
        PROP_JUSTIFY_SELF => {
            style.taffy.justify_self = match value {
                0 => None,
                1 => Some(AlignSelf::Stretch),
                2 => Some(AlignSelf::FlexStart),
                3 => Some(AlignSelf::FlexEnd),
                4 => Some(AlignSelf::Center),
                5 => Some(AlignSelf::Baseline),
                6 => Some(AlignSelf::Start),
                7 => Some(AlignSelf::End),
                _ => None,
            };
        }
        PROP_OVERFLOW_X => {
            let ov = decode_overflow(value);
            style.taffy.overflow.x = ov;
            update_clip_flag(style.taffy.overflow, node_flags);
        }
        PROP_OVERFLOW_Y => {
            let ov = decode_overflow(value);
            style.taffy.overflow.y = ov;
            update_clip_flag(style.taffy.overflow, node_flags);
        }
        PROP_LAYOUT_MODE => {
            if let Some(mode) = LayoutMode::from_u8(value as u8) {
                style.set_layout_mode(mode);
            } else {
                return false;
            }
        }
        PROP_IS_LAYOUT_ONLY => {
            if value != 0 {
                *node_flags |= NS_MASON_NODE_LAYOUT_ONLY;
            } else {
                *node_flags &= !NS_MASON_NODE_LAYOUT_ONLY;
            }
        }
        PROP_BOX_SIZING => {
            style.taffy.box_sizing = if value == 1 {
                BoxSizing::ContentBox
            } else {
                BoxSizing::BorderBox
            };
        }
        PROP_DIRECTION => {
            style.direction = if value == 1 { DIR_RTL } else { DIR_LTR };
            style.sync_flex_direction_for_rtl();
        }
        PROP_WRITING_MODE => {
            style.writing_mode = value.clamp(0, 2) as u8;
        }
        PROP_Z_INDEX => {
            style.z_index = value;
        }
        PROP_FLOAT => {
            style.css_float = value.clamp(0, 4) as u8;
        }
        PROP_CLEAR => {
            style.css_clear = value.clamp(0, 5) as u8;
        }
        _ => return false,
    }
    true
}

#[inline]
fn decode_overflow(v: i32) -> Overflow {
    match v {
        1 => Overflow::Clip,
        2 => Overflow::Hidden,
        3 => Overflow::Scroll,
        _ => Overflow::Visible,
    }
}

#[inline]
fn update_clip_flag(overflow: Point<Overflow>, node_flags: &mut u32) {
    if overflow.x != Overflow::Visible || overflow.y != Overflow::Visible {
        *node_flags |= NS_MASON_NODE_CLIPS;
    }
}

/// Apply an edge `f32` property (`MARGIN`, `PADDING`, `BORDER`, `INSET`).
pub fn apply_edge_f32(
    style: &mut NodeStyle,
    prop_id: u16,
    edge_mask: u32,
    value: f32,
    unit: u32,
) -> bool {
    match prop_id {
        PROP_MARGIN => {
            let v = to_length_pct_auto(value, unit);
            apply_rect_mask(&mut style.taffy.margin, edge_mask, v);
        }
        PROP_PADDING => {
            let eff_unit = if unit == NS_MASON_UNIT_AUTO { NS_MASON_UNIT_POINTS } else { unit };
            let v = to_length_pct(value, eff_unit);
            apply_rect_mask(&mut style.taffy.padding, edge_mask, v);
        }
        PROP_BORDER => {
            let eff_unit = if unit == NS_MASON_UNIT_AUTO { NS_MASON_UNIT_POINTS } else { unit };
            let v = to_length_pct(value, eff_unit);
            apply_rect_mask(&mut style.taffy.border, edge_mask, v);
        }
        PROP_INSET => {
            let v = to_length_pct_auto(value, unit);
            apply_rect_mask(&mut style.stored_inset, edge_mask, v);
            style.sync_inset_for_position();
        }
        _ => return false,
    }
    true
}

#[inline]
fn apply_rect_mask<T: Copy>(rect: &mut Rect<T>, mask: u32, val: T) {
    if (mask & NS_MASON_EDGE_TOP) != 0 {
        rect.top = val;
    }
    if (mask & NS_MASON_EDGE_RIGHT) != 0 {
        rect.right = val;
    }
    if (mask & NS_MASON_EDGE_BOTTOM) != 0 {
        rect.bottom = val;
    }
    if (mask & NS_MASON_EDGE_LEFT) != 0 {
        rect.left = val;
    }
}

/// Apply a UTF-8 string style property (CSS Grid track templates, auto tracks, placements, flow).
pub fn apply_style_str(style: &mut NodeStyle, prop_id: u16, value: &str) -> bool {
    match prop_id {
        PROP_GRID_TEMPLATE_COLS => {
            style.taffy.grid_template_columns = parse_template_tracks(value);
            style.mobile.grid_cols = parse_mobile_grid_tracks(value);
        }
        PROP_GRID_TEMPLATE_ROWS => {
            style.taffy.grid_template_rows = parse_template_tracks(value);
            style.mobile.grid_rows = parse_mobile_grid_tracks(value);
        }
        PROP_GRID_AUTO_COLS => {
            style.taffy.grid_auto_columns = parse_auto_tracks(value);
        }
        PROP_GRID_AUTO_ROWS => {
            style.taffy.grid_auto_rows = parse_auto_tracks(value);
        }
        PROP_GRID_AUTO_FLOW => {
            if let Some(flow) = parse_grid_auto_flow(value) {
                style.taffy.grid_auto_flow = flow;
            } else {
                return false;
            }
        }
        PROP_GRID_COL_START => {
            style.taffy.grid_column.start = parse_grid_placement(value);
        }
        PROP_GRID_COL_END => {
            style.taffy.grid_column.end = parse_grid_placement(value);
        }
        PROP_GRID_ROW_START => {
            style.taffy.grid_row.start = parse_grid_placement(value);
        }
        PROP_GRID_ROW_END => {
            style.taffy.grid_row.end = parse_grid_placement(value);
        }
        PROP_GRID_COLUMN => {
            style.taffy.grid_column = parse_grid_line(value);
        }
        PROP_GRID_ROW_SHORTHAND => {
            style.taffy.grid_row = parse_grid_line(value);
        }
        PROP_GRID_TEMPLATE_AREAS => {
            let areas = parse_grid_template_areas(value);
            if areas.is_empty() {
                style.grid_template_areas = None;
            } else {
                style.grid_template_areas = Some(Box::new(areas));
            }
        }
        PROP_GRID_AREA => match parse_grid_area(value) {
            GridAreaSpec::Named(name) => {
                style.grid_area_name = Some(name);
            }
            GridAreaSpec::Lines { row, col } => {
                style.grid_area_name = None;
                style.taffy.grid_row = row;
                style.taffy.grid_column = col;
            }
        },
        _ => return false,
    }
    true
}
