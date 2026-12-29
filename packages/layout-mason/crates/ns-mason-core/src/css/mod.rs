//! Pure headless W3C CSS parsing & visual style engine for `ns-mason-core` v2.1.0.
//!
//! Modules follow single-responsibility design:
//! - `color`: CSS Color Level 4 parser via `csscolorparser` + `currentColor` / `transparent`
//! - `calc`: CSS length units (`px`, `dp`, `pt`, `pc`, `in`, `cm`, `mm`, `em`, `rem`, `vw`, `vh`, `vmin`, `vmax`, `%`)
//!   + recursive-descent `calc()`, `min()`, `max()`, `clamp()` evaluator
//! - `logical`: CSS Logical Properties with physical-vs-logical last-write-wins precedence
//!   respecting `direction` (`ltr`/`rtl`) and `writing-mode` (`horizontal-tb`/`vertical-rl`/`vertical-lr`)
//! - `visual`: Compact fixed-size `#[repr(C)]` visual & typography structs + value parsers
//! - `declarations`: Single-pass `apply_css_block` CSS declaration list dispatcher

pub mod calc;
pub mod color;
pub mod declarations;
pub mod logical;
pub mod visual;
