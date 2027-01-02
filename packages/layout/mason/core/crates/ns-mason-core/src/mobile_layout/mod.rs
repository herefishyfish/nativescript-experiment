//! Native solvers for NativeScript mobile layout containers (`MobileStack`, `MobileDock`,
//! `MobileWrap`, `MobileAbsolute`, `MobileGrid`) operating directly on `LayoutPartialTree`.
//!
//! Because every solver dispatches child layout via `LayoutPartialTree::compute_child_layout`,
//! Web CSS containers (`CssFlex`, `CssGrid`, `CssBlock`) and NativeScript mobile containers
//! nest arbitrarily inside each other with zero wrapper boxes and full `CacheTree` caching.

mod grid;
mod helpers;
mod stack_dock;
mod wrap_absolute;

use taffy::tree::LayoutPartialTree;
use taffy::CacheTree;

use crate::style::NodeStyle;

/// Extension trait implemented by `MasonEngine` so mobile solvers can read styles and commit
/// child layouts cleanly without exposing internal arena details.
pub trait MobileLayoutTree: LayoutPartialTree + CacheTree {
    fn mobile_node_style(&self, node_id: taffy::NodeId) -> &NodeStyle;
    fn mobile_is_collapsed(&self, node_id: taffy::NodeId) -> bool;
}

pub use grid::compute_mobile_grid_layout;
pub use stack_dock::{compute_dock_layout, compute_stack_layout};
pub use wrap_absolute::{compute_absolute_layout, compute_wrap_layout};
