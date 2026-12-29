//! Core C-ABI-compatible types, constants, enums, and error codes for `ns-mason-core`.

use core::ffi::c_void;

pub const NS_MASON_V2_ABI_MAJOR: u32 = 2;
pub const NS_MASON_V2_ABI_MINOR: u32 = 1;
pub const NS_MASON_V2_ABI_PATCH: u32 = 0;

pub const NS_MASON_VERSION: u32 =
    (NS_MASON_V2_ABI_MAJOR << 16) | (NS_MASON_V2_ABI_MINOR << 8) | NS_MASON_V2_ABI_PATCH;

pub const NS_MASON_DIM_INDEFINITE: f32 = -1.0;
pub const NS_MASON_AVAIL_MAX_CONTENT: f32 = -1.0;
pub const NS_MASON_AVAIL_MIN_CONTENT: f32 = -2.0;

pub type NodeId = u32;
pub const NODE_ID_NULL: NodeId = 0;

// Status / error codes
pub const NS_MASON_OK: i32 = 0;
pub const NS_MASON_ERR_NULL_PTR: i32 = -1;
pub const NS_MASON_ERR_INVALID_NODE: i32 = -2;
pub const NS_MASON_ERR_DUPLICATE_NODE: i32 = -3;
pub const NS_MASON_ERR_INVALID_ARG: i32 = -4;
pub const NS_MASON_ERR_INVALID_RING: i32 = -5;
pub const NS_MASON_ERR_INVALID_UTF8: i32 = -6;
pub const NS_MASON_ERR_CYCLE: i32 = -7;

// Node capability / flattening flags
pub const NS_MASON_NODE_NONE: u32 = 0;
pub const NS_MASON_NODE_LAYOUT_ONLY: u32 = 1 << 0;
pub const NS_MASON_NODE_HAS_PAINT: u32 = 1 << 1;
pub const NS_MASON_NODE_CLIPS: u32 = 1 << 2;
pub const NS_MASON_NODE_INTERACTIVE: u32 = 1 << 3;
pub const NS_MASON_NODE_HAS_TRANSFORM: u32 = 1 << 4;
pub const NS_MASON_NODE_HAS_OPACITY: u32 = 1 << 5;
pub const NS_MASON_NODE_COLLAPSED: u32 = 1 << 6;
pub const NS_MASON_NODE_IS_ROOT: u32 = 1 << 7;
pub const NS_MASON_NODE_CUSTOM_MEASURE: u32 = 1 << 8;
/// Leaf text node whose height at `EXACTLY(W)` matches `AT_MOST(W)` and is invariant for `W >= natural_width`.
pub const NS_MASON_NODE_TEXT_MEASURE: u32 = 1 << 9;

/// Flags that prevent a node from being flattened away even if `NS_MASON_NODE_LAYOUT_ONLY` is set.
pub const NS_MASON_NODE_NON_FLATTENABLE_MASK: u32 = NS_MASON_NODE_HAS_PAINT
    | NS_MASON_NODE_CLIPS
    | NS_MASON_NODE_INTERACTIVE
    | NS_MASON_NODE_HAS_TRANSFORM
    | NS_MASON_NODE_HAS_OPACITY
    | NS_MASON_NODE_IS_ROOT;

// Output rect flags
pub const NS_MASON_RECT_NONE: u32 = 0;
pub const NS_MASON_RECT_FLATTENED: u32 = 1 << 0;
pub const NS_MASON_RECT_COLLAPSED: u32 = 1 << 1;
pub const NS_MASON_RECT_DIRTY: u32 = 1 << 2;

// Style units (aligned with @ns-experiment/kernel StyleUnit)
pub const NS_MASON_UNIT_AUTO: u32 = 0;
pub const NS_MASON_UNIT_POINTS: u32 = 1;
pub const NS_MASON_UNIT_PERCENT: u32 = 2;

// Edge bitmask (aligned with @ns-experiment/kernel EdgeMask)
pub const NS_MASON_EDGE_TOP: u32 = 1 << 0;
pub const NS_MASON_EDGE_RIGHT: u32 = 1 << 1;
pub const NS_MASON_EDGE_BOTTOM: u32 = 1 << 2;
pub const NS_MASON_EDGE_LEFT: u32 = 1 << 3;

/// Unified container layout mode supporting both Web CSS and NativeScript Mobile containers
/// inside the same tree.
#[repr(u8)]
#[derive(Copy, Clone, Debug, PartialEq, Eq, Default)]
pub enum LayoutMode {
    #[default]
    CssFlex = 0,
    CssGrid = 1,
    CssBlock = 2,
    None = 3,
    MobileStack = 4,
    MobileDock = 5,
    MobileWrap = 6,
    MobileAbsolute = 7,
    MobileGrid = 8,
}

impl LayoutMode {
    #[inline]
    pub fn from_u8(v: u8) -> Option<Self> {
        match v {
            0 => Some(Self::CssFlex),
            1 => Some(Self::CssGrid),
            2 => Some(Self::CssBlock),
            3 => Some(Self::None),
            4 => Some(Self::MobileStack),
            5 => Some(Self::MobileDock),
            6 => Some(Self::MobileWrap),
            7 => Some(Self::MobileAbsolute),
            8 => Some(Self::MobileGrid),
            _ => None,
        }
    }

    #[inline]
    pub fn is_mobile(self) -> bool {
        matches!(
            self,
            Self::MobileStack
                | Self::MobileDock
                | Self::MobileWrap
                | Self::MobileAbsolute
                | Self::MobileGrid
        )
    }
}

/// Computed & flattened layout rectangle emitted across the C ABI.
#[repr(C)]
#[derive(Copy, Clone, Debug, Default, PartialEq)]
pub struct NsLayoutRect {
    pub node_id: NodeId,
    pub flat_parent_id: NodeId,
    pub x: f32,
    pub y: f32,
    pub width: f32,
    pub height: f32,
    pub flat_x: f32,
    pub flat_y: f32,
    pub flags: u32,
}

/// Engine telemetry & performance counters returned by `ns_mason_get_stats`.
#[repr(C)]
#[derive(Copy, Clone, Debug, Default, PartialEq, Eq)]
pub struct NsMasonStats {
    pub node_count: u32,
    pub dirty_rect_count: u32,
    pub measure_calls: u64,
    pub measure_cache_hits: u64,
    pub flattened_nodes: u32,
    pub layout_us: u32,
}

/// Intrinsic size returned by a host measure callback.
#[repr(C)]
#[derive(Copy, Clone, Debug, Default, PartialEq)]
pub struct NsMeasureSize {
    pub width: f32,
    pub height: f32,
}

/// C ABI measure callback function pointer type.
pub type NsMeasureCallback = extern "C" fn(
    user_ctx: *mut c_void,
    node_id: NodeId,
    known_width: f32,
    known_height: f32,
    available_width: f32,
    available_height: f32,
) -> NsMeasureSize;

/// NativeScript MobileGrid track unit (`auto`, `px`, `*` / `2*`).
#[derive(Copy, Clone, Debug, PartialEq)]
pub enum MobileGridTrack {
    Pixel(f32),
    Auto,
    Star(f32),
}

impl Default for MobileGridTrack {
    fn default() -> Self {
        Self::Star(1.0)
    }
}
