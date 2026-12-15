//! Shared types for the Markdown C ABI.
#![forbid(unsafe_code)]

pub use markdown_runtime_wire::ParseMode;

/// Each result owns len bytes of read-only UTF-8 JSON, without a trailing NUL.
/// It contains either {"ok":...} or {"error":{"code":...,"message":...,...}}.
/// Results survive subsequent calls and handle destruction. Release every result,
/// including errors, exactly once with tfm_buffer_free. Never use free().
#[repr(C)]
pub struct TfmBuffer {
    pub data: *const u8,
    pub len: usize,
}
