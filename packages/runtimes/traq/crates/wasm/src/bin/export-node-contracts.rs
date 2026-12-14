#[path = "../abi.rs"]
#[allow(
    dead_code,
    reason = "The native exporter shares ABI declarations without calling runtime error helpers"
)]
mod abi;

#[path = "../node_catalog.rs"]
mod node_catalog;

#[path = "../node_metadata.rs"]
mod node_metadata;

#[path = "../nodes.rs"]
mod nodes;

#[cfg(test)]
#[path = "../node_contract_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "../compatibility_tests.rs"]
mod compatibility_tests;

use markdown_contract_export::{
    ArtifactContract, Direction, GrammarCatalogContract, Provenance, schema, write,
};
use markdown_runtime_protocol::contracts::{ParserContract, parser_contract};
#[cfg(test)]
use markdown_runtime_protocol::source_syntax;
use schemars::generate::Contract;
use traq_markdown_grammar::bindings::{GrammarCatalog, syntax_catalog};
use traq_markdown_processing::extraction::{Extraction, ExtractorOptions};
use traq_markdown_processing::presets::traq::embedding::ReferenceEmbeddingPlan;
use traq_markdown_processing::rendering::PlainTextOptions;

fn main() -> markdown_contract_export::Result<()> {
    let directory = std::env::args_os()
        .nth(1)
        .ok_or("Pass the output directory")?;
    // Check that metadata and codec registrations agree before writing bindings.
    let _ = nodes::codec();

    let ParserContract {
        abi,
        limits,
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
            schema::<abi::DocumentProjections>(Contract::Deserialize),
        ),
    ]);

    let manifest = ArtifactContract {
        contract_id: abi::CONTRACT_ID.into(),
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
        limits,
        nodes: node_metadata::export()?.nodes,
    };

    write(directory, &manifest)
}

fn processing_operations() -> [(&'static str, markdown_contract_export::Operation); 5] {
    use markdown_contract_export::{Input, Operation, Output, WasmType};

    [
        (
            "configureExtractor",
            Operation::new(
                "configure_extractor",
                Input::Json,
                vec![],
                Output::Configuration,
            )
            .request_schema("ExtractorOptions"),
        ),
        (
            "configureRenderer",
            Operation::new(
                "configure_renderer",
                Input::Json,
                vec![],
                Output::Configuration,
            )
            .request_schema("PlainTextOptions"),
        ),
        (
            "extract",
            Operation::new("extract", Input::Json, vec![], Output::Extraction)
                .response_schema("Extraction"),
        ),
        (
            "render",
            Operation::new("render", Input::Json, vec![], Output::Text),
        ),
        (
            "projectDocument",
            Operation::new(
                "project_document",
                Input::Json,
                vec![WasmType::I32],
                Output::Processing,
            )
            .request_schema("DocumentProjections")
            .projection_response("extract", "Extraction")
            .projection_response("plainText", "Text")
            .projection_response("planReferenceEmbedding", "ReferenceEmbeddingPlan")
            .projection_response("unembedReferences", "Text"),
        ),
    ]
}
