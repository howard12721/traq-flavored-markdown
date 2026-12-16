//! Shared messages and resource limits for Markdown runtimes.
#![forbid(unsafe_code)]

pub mod limits;
mod messages;
#[cfg(feature = "contracts")]
pub mod source_syntax;

pub use messages::{Error, ErrorCode, ErrorSpan, ParseMode, describe_error, wire_span};
