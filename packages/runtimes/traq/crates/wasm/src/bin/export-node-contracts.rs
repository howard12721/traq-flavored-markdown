#[path = "../memory.rs"]
mod memory;
#[path = "../node_metadata.rs"]
mod node_metadata;
#[path = "../processing_exports.rs"]
mod processing_exports;

#[cfg(test)]
#[path = "../node_contract_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "../compatibility_tests.rs"]
mod compatibility_tests;

use markdown_contract_export::{
    ArtifactContract, Direction, GrammarCatalogContract, Provenance, schema, write,
};
use markdown_runtime_abi_wasm::{
    WasmLimits,
    contracts::{ParserContract, parser_contract},
};
#[cfg(test)]
use markdown_runtime_wire::source_syntax;
use schemars::generate::Contract;
use traq_markdown_grammar::bindings::{GrammarCatalog, syntax_catalog};
use traq_markdown_processing::extraction::{Extraction, ExtractorOptions};
use traq_markdown_processing::presets::traq::embedding::ReferenceEmbeddingPlan;
use traq_markdown_processing::rendering::PlainTextOptions;
use traq_markdown_wire::nodes;

mod exports {
    use markdown_contract_export::wasm_export_descriptors;

    super::processing_exports::processing_wasm_exports!(wasm_export_descriptors);
}

fn main() -> markdown_contract_export::Result<()> {
    let directory = std::env::args_os()
        .nth(1)
        .ok_or("Pass the output directory")?;
    // Check that metadata and codec registrations agree before writing bindings.
    let _ = nodes::codec();

    let ParserContract {
        abi,
        mut directions,
        mut schemas,
        grammar_catalog,
    } = parser_contract()?;

    directions.extend([
        ("ExtractorOptions".into(), Direction::Request),
        ("PlainTextOptions".into(), Direction::Request),
        ("Extraction".into(), Direction::Response),
        ("ReferenceEmbeddingPlan".into(), Direction::Response),
        ("Text".into(), Direction::Response),
        ("DocumentProjections".into(), Direction::Request),
    ]);

    schemas.extend([
        (
            "ExtractorOptions".into(),
            schema::<ExtractorOptions>(Contract::Deserialize),
        ),
        (
            "PlainTextOptions".into(),
            schema::<PlainTextOptions>(Contract::Deserialize),
        ),
        (
            "Extraction".into(),
            schema::<Extraction>(Contract::Serialize),
        ),
        (
            "ReferenceEmbeddingPlan".into(),
            schema::<ReferenceEmbeddingPlan>(Contract::Serialize),
        ),
        ("Text".into(), schema::<String>(Contract::Serialize)),
        (
            "DocumentProjections".into(),
            schema::<traq_markdown_wire::DocumentProjections>(Contract::Deserialize),
        ),
    ]);

    let manifest = ArtifactContract {
        contract_id: env!("MARKDOWN_CONTRACT_ID").into(),
        provenance: Provenance {
            source_fingerprint: env!("MARKDOWN_SOURCE_FINGERPRINT").into(),
        },
        abi: abi.with_operations(processing_operations())?,
        directions,
        processing: schemas,
        grammar_catalog: GrammarCatalogContract {
            schema: grammar_catalog,
            value: serde_json::to_value(GrammarCatalog::from(syntax_catalog()))?,
        },
        limits: WasmLimits {
            wire: traq_markdown_wire::limits::metadata(),
            memory_bytes: memory::MEMORY_BYTES,
        },
        nodes: node_metadata::export()?.nodes,
    };

    write(directory, &manifest)
}

fn processing_operations() -> [(&'static str, markdown_contract_export::Operation); 5] {
    use markdown_contract_export::{Input, Output};

    [
        (
            "configureExtractor",
            exports::configure_extractor()
                .operation(Input::Json, Output::Configuration)
                .request_schema("ExtractorOptions"),
        ),
        (
            "configureRenderer",
            exports::configure_renderer()
                .operation(Input::Json, Output::Configuration)
                .request_schema("PlainTextOptions"),
        ),
        (
            "extract",
            exports::extract()
                .operation(Input::Document, Output::Extraction)
                .response_schema("Extraction"),
        ),
        (
            "render",
            exports::render().operation(Input::Document, Output::Text),
        ),
        (
            "projectDocument",
            exports::project_document()
                .operation(Input::Json, Output::Processing)
                .request_schema("DocumentProjections")
                .projection_response("extract", "Extraction")
                .projection_response("plainText", "Text")
                .projection_response("planReferenceEmbedding", "ReferenceEmbeddingPlan")
                .projection_response("unembedReferences", "Text"),
        ),
    ]
}
