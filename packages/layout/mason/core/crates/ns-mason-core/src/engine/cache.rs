use taffy::geometry::Size;
use taffy::style::AvailableSpace;
use taffy::tree::{LayoutOutput, RunMode};

use crate::types::NodeId;

const DIFF_EPSILON: f32 = 1e-4;

#[derive(Copy, Clone, Debug, PartialEq)]
pub(super) struct EmittedSnapshot {
    pub(super) flat_parent_id: NodeId,
    pub(super) x: f32,
    pub(super) y: f32,
    pub(super) width: f32,
    pub(super) height: f32,
    pub(super) flat_x: f32,
    pub(super) flat_y: f32,
    pub(super) rect_flags: u32,
}

impl EmittedSnapshot {
    #[inline]
    pub(super) fn approx_eq(&self, other: &Self) -> bool {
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
pub(super) struct LayoutCache {
    final_layout: Option<FinalLayoutEntry>,
    measure_len: u8,
    measure_next: u8,
    measure_entries: [MeasureLayoutEntry; LAYOUT_CACHE_CAP],
}

impl LayoutCache {
    #[inline]
    pub(super) const fn new() -> Self {
        Self {
            final_layout: None,
            measure_len: 0,
            measure_next: 0,
            measure_entries: [MeasureLayoutEntry::EMPTY; LAYOUT_CACHE_CAP],
        }
    }

    #[inline]
    pub(super) fn get(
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
    pub(super) fn store(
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
    pub(super) fn clear(&mut self) {
        self.final_layout = None;
        self.measure_len = 0;
        self.measure_next = 0;
    }
}
