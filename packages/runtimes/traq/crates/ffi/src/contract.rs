use markdown_runtime_protocol::limits;
use serde::Serialize;
use traq_markdown_grammar::bindings::{GrammarCatalog, syntax_catalog};

pub(super) const ABI_VERSION: u32 = 1;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct NativeContract {
    abi_version: u32,
    catalog: GrammarCatalog,
    limits: NativeLimits,
}

// Native allocations have no Wasm linear-memory ceiling.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct NativeLimits {
    input_bytes: usize,
    output_bytes: usize,
    document: limits::DocumentLimits,
}

pub(super) fn metadata() -> NativeContract {
    let limits = limits::metadata();
    NativeContract {
        abi_version: ABI_VERSION,
        catalog: GrammarCatalog::from(syntax_catalog()),
        limits: NativeLimits {
            input_bytes: limits.input_bytes,
            output_bytes: limits.output_bytes,
            document: limits.document,
        },
    }
}
