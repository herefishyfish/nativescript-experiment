//! Compact fixed-size `#[repr(C)]` visual & typography structs and CSS value parsers.
//!
//! All structs match `packages/layout-mason/native/ns_mason.h` v2.1.0 byte-for-byte with
//! 4-byte natural alignment and zero implicit padding.

mod border;
mod effects;
mod enums;
mod gradient;
mod tokens;
mod types;

pub use border::*;
pub use effects::*;
pub use enums::*;
pub use gradient::*;
pub use tokens::*;
pub use types::*;
