//! Buffered Wasm ABI shared by Markdown hosts and modules.
#![forbid(unsafe_code)]

#[cfg(feature = "contracts")]
pub mod contracts;
mod wasm;

use markdown_runtime_wire::limits::WireLimits;
use serde::Serialize;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Configuration {
    pub contract_id: &'static str,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WasmLimits {
    #[serde(flatten)]
    pub wire: WireLimits,
    pub memory_bytes: usize,
}
