use crate::generated_json_contract::JSON_CONTRACT_ID;
use markdown_runtime_protocol::limits;
use serde::Serialize;
use traq_markdown_grammar::bindings::{GrammarCatalog, syntax_catalog};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct NativeContract {
    json_contract_id: &'static str,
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
        json_contract_id: JSON_CONTRACT_ID,
        catalog: GrammarCatalog::from(syntax_catalog()),
        limits: NativeLimits {
            input_bytes: limits.input_bytes,
            output_bytes: limits.output_bytes,
            document: limits.document,
        },
    }
}
