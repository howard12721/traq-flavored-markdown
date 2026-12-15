use markdown_runtime_protocol::abi::Configuration;
use serde::Serialize;
use std::{collections::BTreeMap, sync::LazyLock};
use traq_markdown_grammar::bindings::{GrammarCatalog, syntax_catalog};

const CONTRACT_ID: &str = env!("MARKDOWN_CONTRACT_ID");

pub(super) fn configured() -> Configuration {
    Configuration {
        contract_id: CONTRACT_ID,
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Provenance {
    source_fingerprint: &'static str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RuntimeContract {
    contract_id: &'static str,
    protocol_id: &'static str,
    extensions: BTreeMap<&'static str, &'static str>,
    catalog: GrammarCatalog,
    provenance: Provenance,
    abi_version: u32,
    limits: markdown_runtime_protocol::limits::ArtifactLimits,
}

static CONTRACT: LazyLock<String> = LazyLock::new(|| {
    serde_json::to_string(&RuntimeContract {
        contract_id: CONTRACT_ID,
        protocol_id: env!("MARKDOWN_PROTOCOL_ID"),
        extensions: BTreeMap::from([("traq.processing", env!("MARKDOWN_PROCESSING_ID"))]),
        catalog: GrammarCatalog::from(syntax_catalog()),
        provenance: Provenance {
            source_fingerprint: env!("MARKDOWN_SOURCE_FINGERPRINT"),
        },
        abi_version: markdown_runtime_protocol::abi::VERSION,
        limits: markdown_runtime_protocol::limits::metadata(),
    })
    .expect("runtime contract is serializable")
});

#[unsafe(no_mangle)]
pub extern "C" fn contract_ptr() -> u32 {
    CONTRACT.as_ptr() as u32
}

#[unsafe(no_mangle)]
pub extern "C" fn contract_len() -> u32 {
    CONTRACT.len() as u32
}
