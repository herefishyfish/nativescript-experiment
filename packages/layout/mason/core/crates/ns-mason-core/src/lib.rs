//! `ns-mason-core`: Pure headless Rust + Taffy layout engine for NativeScript.
//!
//! Unifies first-class Web CSS Layout (Flexbox, Grid, Block, Absolute/Relative, AspectRatio, Gap)
//! and NativeScript Mobile Layouts (Stack, Dock, Wrap, Absolute, MobileGrid) in a single tree
//! with zero wrapper boxes, view flattening, incremental dirty-rect diffing, 2-slot quantized
//! measurement caching, and zero-copy `@ns-experiment/kernel` SharedArrayBuffer ring consumption.

pub mod css;
pub mod engine;
pub mod ffi;
pub mod flatten;
pub mod grid_parser;
pub mod measure;
pub mod mobile_layout;
pub mod ring;
pub mod style;
pub mod types;

pub use css::visual::{
    NsBorderSpec, NsClipPath, NsFilterOp, NsGradient, NsGradientStop, NsShadow, NsTextVisual,
    NsTransformVisual, NsVisualStyle,
};
pub use engine::MasonEngine;
pub use types::{
    LayoutMode, NodeId, NsLayoutRect, NsMasonStats, NsMeasureCallback, NsMeasureSize,
    NS_MASON_VERSION,
};

#[cfg(test)]
mod tests;
