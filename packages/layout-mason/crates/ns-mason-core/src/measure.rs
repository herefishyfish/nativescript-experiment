//! 2-slot quantized per-node measurement cache eliminating redundant Taffy double-measure calls.

use core::ffi::c_void;
use taffy::geometry::Size;
use taffy::style::AvailableSpace;

use crate::types::{
    NodeId, NsMeasureCallback, NsMeasureSize, NS_MASON_AVAIL_MAX_CONTENT,
    NS_MASON_AVAIL_MIN_CONTENT, NS_MASON_DIM_INDEFINITE,
};

const QUANT_NONE: i32 = i32::MIN;
const QUANT_MIN_CONTENT: i32 = i32::MIN + 1;
const QUANT_MAX_CONTENT: i32 = i32::MIN + 2;
const QUANT_SCALE: f32 = 64.0;
const QUANT_CLAMP: f32 = 16_000_000.0;

#[inline]
fn quantize_known(dim: Option<f32>) -> i32 {
    match dim {
        Some(v) if v.is_finite() => (v.clamp(-QUANT_CLAMP, QUANT_CLAMP) * QUANT_SCALE).round() as i32,
        _ => QUANT_NONE,
    }
}

#[inline]
fn quantize_avail(space: AvailableSpace) -> i32 {
    match space {
        AvailableSpace::Definite(v) if v.is_finite() => {
            (v.clamp(-QUANT_CLAMP, QUANT_CLAMP) * QUANT_SCALE).round() as i32
        }
        AvailableSpace::MinContent => QUANT_MIN_CONTENT,
        AvailableSpace::MaxContent => QUANT_MAX_CONTENT,
        _ => QUANT_MAX_CONTENT,
    }
}

#[inline]
fn encode_known(dim: Option<f32>) -> f32 {
    match dim {
        Some(v) if v.is_finite() && v >= 0.0 => v,
        _ => NS_MASON_DIM_INDEFINITE,
    }
}

#[inline]
fn encode_avail(space: AvailableSpace) -> f32 {
    match space {
        AvailableSpace::Definite(v) if v.is_finite() && v >= 0.0 => v,
        AvailableSpace::MinContent => NS_MASON_AVAIL_MIN_CONTENT,
        AvailableSpace::MaxContent => NS_MASON_AVAIL_MAX_CONTENT,
        _ => NS_MASON_AVAIL_MAX_CONTENT,
    }
}

#[derive(Copy, Clone, Debug, PartialEq, Eq)]
pub struct MeasureCacheKey {
    pub known_w_q: i32,
    pub known_h_q: i32,
    pub avail_w_q: i32,
    pub avail_h_q: i32,
    pub style_gen: u32,
}

impl MeasureCacheKey {
    #[inline]
    pub fn new(
        known_dimensions: Size<Option<f32>>,
        available_space: Size<AvailableSpace>,
        style_gen: u32,
    ) -> Self {
        Self {
            known_w_q: quantize_known(known_dimensions.width),
            known_h_q: quantize_known(known_dimensions.height),
            avail_w_q: quantize_avail(available_space.width),
            avail_h_q: quantize_avail(available_space.height),
            style_gen,
        }
    }
}

#[derive(Copy, Clone, Debug)]
struct CacheSlot {
    valid: bool,
    key: MeasureCacheKey,
    result: Size<f32>,
}

impl Default for CacheSlot {
    fn default() -> Self {
        Self {
            valid: false,
            key: MeasureCacheKey {
                known_w_q: QUANT_NONE,
                known_h_q: QUANT_NONE,
                avail_w_q: QUANT_MAX_CONTENT,
                avail_h_q: QUANT_MAX_CONTENT,
                style_gen: 0,
            },
            result: Size::ZERO,
        }
    }
}

/// Compact 4-slot quantized measurement cache stored inline on each node.
/// Holds Taffy's full multi-pass measurement working set (`MinContent`, `MaxContent`,
/// `Definite(w)`, `PerformLayout`) without thrashing.
#[derive(Copy, Clone, Debug, Default)]
pub struct MeasureCache {
    slots: [CacheSlot; 4],
    next_slot: u8,
}

#[inline]
fn avail_subsumes(req_q: i32, cached_q: i32, measured_val: f32) -> bool {
    if req_q == cached_q {
        return true;
    }
    // MinContent never conflates with MaxContent or Definite
    if req_q == QUANT_MIN_CONTENT || cached_q == QUANT_MIN_CONTENT {
        return false;
    }
    let threshold_q = ((measured_val.clamp(0.0, QUANT_CLAMP) + 0.5) * QUANT_SCALE).ceil() as i32;
    let cached_unclamped = cached_q == QUANT_MAX_CONTENT || cached_q >= threshold_q;
    let req_unclamped = req_q == QUANT_MAX_CONTENT || req_q >= threshold_q;
    cached_unclamped && req_unclamped
}

impl MeasureCache {
    #[inline]
    pub fn lookup(
        &self,
        key: &MeasureCacheKey,
        known_dimensions: Size<Option<f32>>,
        is_text_leaf: bool,
    ) -> Option<Size<f32>> {
        // Fast path: exact match
        for slot in &self.slots {
            if slot.valid && slot.key == *key {
                return Some(slot.result);
            }
        }
        // Constraint-subsumption match: same style_gen & known_dimensions.
        // Note: when `known_w` (or `known_h`) is definite, the measure callback ignores
        // `available_width` (or `available_height`), so any cached `avail` value matches.
        for slot in &self.slots {
            if !slot.valid {
                continue;
            }
            if slot.key.style_gen != key.style_gen
                || slot.key.known_w_q != key.known_w_q
                || slot.key.known_h_q != key.known_h_q
            {
                continue;
            }
            let w_ok = if key.known_w_q == QUANT_NONE {
                avail_subsumes(key.avail_w_q, slot.key.avail_w_q, slot.result.width)
            } else {
                true
            };
            let h_ok = if key.known_h_q == QUANT_NONE {
                avail_subsumes(key.avail_h_q, slot.key.avail_h_q, slot.result.height)
                    || (is_text_leaf
                        && key.avail_h_q == QUANT_MIN_CONTENT
                        && slot.key.avail_h_q != QUANT_MIN_CONTENT
                        && (slot.key.avail_h_q == QUANT_MAX_CONTENT
                            || slot.key.avail_h_q
                                >= ((slot.result.height.clamp(0.0, QUANT_CLAMP) + 0.5)
                                    * QUANT_SCALE)
                                    .ceil() as i32))
            } else {
                true
            };
            if w_ok && h_ok {
                return Some(slot.result);
            }
        }
        // Text-leaf cross-mode subsumption:
        // 1. `None -> Some(kw)`: Android TextView produces identical height for `AT_MOST(W)` and
        //    `EXACTLY(W)`, and when text fits unwrapped at `cached_avail_w`, any `known_w >= mw`
        //    keeps the exact same height without re-measuring across JNI.
        // 2. `(None, None) -> (None, Some(kh))`: fixing `known_h` on a TextView never changes
        //    its horizontal width at the same/unclamped `avail_w`.
        if is_text_leaf && key.known_w_q != QUANT_NONE && key.known_h_q == QUANT_NONE {
            if let Some(kw) = known_dimensions.width {
                if kw.is_finite() && kw >= 0.0 {
                    for slot in &self.slots {
                        if !slot.valid
                            || slot.key.style_gen != key.style_gen
                            || slot.key.known_w_q != QUANT_NONE
                            || slot.key.known_h_q != QUANT_NONE
                        {
                            continue;
                        }
                        let h_ok = avail_subsumes(key.avail_h_q, slot.key.avail_h_q, slot.result.height)
                            || (key.avail_h_q == QUANT_MIN_CONTENT
                                && slot.key.avail_h_q != QUANT_MIN_CONTENT);
                        if !h_ok {
                            continue;
                        }
                        if slot.key.avail_w_q == key.known_w_q {
                            return Some(Size {
                                width: kw,
                                height: slot.result.height,
                            });
                        }
                        if slot.key.avail_w_q != QUANT_MIN_CONTENT {
                            let threshold_q =
                                ((slot.result.width.clamp(0.0, QUANT_CLAMP) + 0.5) * QUANT_SCALE)
                                    .ceil() as i32;
                            let cached_unclamped = slot.key.avail_w_q == QUANT_MAX_CONTENT
                                || slot.key.avail_w_q >= threshold_q;
                            let mw_q = quantize_known(Some(slot.result.width));
                            if cached_unclamped && key.known_w_q >= mw_q {
                                return Some(Size {
                                    width: kw,
                                    height: slot.result.height,
                                });
                            }
                        }
                    }
                }
            }
        } else if is_text_leaf && key.known_w_q == QUANT_NONE && key.known_h_q != QUANT_NONE {
            if let Some(kh) = known_dimensions.height {
                if kh.is_finite() && kh >= 0.0 {
                    for slot in &self.slots {
                        if !slot.valid
                            || slot.key.style_gen != key.style_gen
                            || slot.key.known_w_q != QUANT_NONE
                            || slot.key.known_h_q != QUANT_NONE
                        {
                            continue;
                        }
                        if avail_subsumes(key.avail_w_q, slot.key.avail_w_q, slot.result.width) {
                            return Some(Size {
                                width: slot.result.width,
                                height: kh,
                            });
                        }
                    }
                }
            }
        }
        None
    }

    #[inline]
    pub fn store(&mut self, key: MeasureCacheKey, result: Size<f32>) {
        // Update in-place if key already exists, else overwrite round-robin slot
        for slot in &mut self.slots {
            if slot.valid && slot.key == key {
                slot.result = result;
                return;
            }
        }
        let idx = (self.next_slot & 3) as usize;
        self.slots[idx] = CacheSlot {
            valid: true,
            key,
            result,
        };
        self.next_slot = (self.next_slot + 1) & 3;
    }

    #[inline]
    pub fn clear(&mut self) {
        for slot in &mut self.slots {
            slot.valid = false;
        }
    }
}

/// Stored FFI callback + opaque user context pointer.
#[derive(Copy, Clone)]
pub struct MeasureBinding {
    pub callback: NsMeasureCallback,
    pub user_ctx: *mut c_void,
}

impl core::fmt::Debug for MeasureBinding {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        f.debug_struct("MeasureBinding")
            .field("user_ctx", &self.user_ctx)
            .finish()
    }
}

impl MeasureBinding {
    /// Invoke the C ABI measure callback, sanitizing NaN / negative results to `0.0`.
    #[inline]
    pub fn invoke(
        self,
        node_id: NodeId,
        known_dimensions: Size<Option<f32>>,
        available_space: Size<AvailableSpace>,
    ) -> Size<f32> {
        let NsMeasureSize { width, height } = (self.callback)(
            self.user_ctx,
            node_id,
            encode_known(known_dimensions.width),
            encode_known(known_dimensions.height),
            encode_avail(available_space.width),
            encode_avail(available_space.height),
        );
        Size {
            width: if width.is_finite() && width > 0.0 { width } else { 0.0 },
            height: if height.is_finite() && height > 0.0 { height } else { 0.0 },
        }
    }
}
