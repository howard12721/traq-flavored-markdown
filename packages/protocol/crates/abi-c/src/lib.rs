//! Shared types for the Markdown C ABI.
#![forbid(unsafe_code)]

pub use markdown_runtime_wire::ParseMode;

/// Each result owns len read-only bytes. AST replies begin with TFM1.
/// Other replies contain UTF-8 JSON with one ok or error field.
/// Results survive subsequent calls and handle destruction. Release every result,
/// including errors, exactly once with tfm_buffer_free. Never use free().
#[repr(C)]
pub struct TfmBuffer {
    pub data: *const u8,
    pub len: usize,
}
