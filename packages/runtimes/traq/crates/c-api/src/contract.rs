use crate::generated_json_contract::JSON_CONTRACT_ID;
use markdown_runtime_wire::limits::WireLimits;
use serde::Serialize;
use traq_markdown_grammar::bindings::{GrammarCatalog, syntax_catalog};
use traq_markdown_wire::limits;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct NativeContract {
    json_contract_id: &'static str,
    catalog: GrammarCatalog,
    limits: WireLimits,
}

pub(super) fn metadata() -> NativeContract {
    NativeContract {
        json_contract_id: JSON_CONTRACT_ID,
        catalog: GrammarCatalog::from(syntax_catalog()),
        limits: limits::metadata(),
    }
}
