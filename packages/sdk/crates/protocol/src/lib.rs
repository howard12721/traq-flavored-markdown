//! Shared wire protocol for compatible Markdown runtimes.
#![forbid(unsafe_code)]

pub mod abi;
#[cfg(feature = "contracts")]
pub mod contracts;
pub mod limits;
pub mod source_syntax;
mod wasm;
