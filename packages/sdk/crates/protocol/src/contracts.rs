use crate::{abi, limits, source_syntax::SyntaxRecords};
use markdown_contract_export::{AbiContract, ArtifactLimits, Direction, Input, Output, schema};
use markdown_runtime_grammar::{GrammarCatalog, GrammarConfiguration};
use schemars::generate::Contract;
use serde::Serialize;
use serde_json::Value;
use std::collections::BTreeMap;

mod exports {
    use markdown_contract_export::wasm_export_descriptors;

    crate::parser_wasm_exports!(wasm_export_descriptors);
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ParserContract {
    pub abi: AbiContract,
    pub limits: ArtifactLimits,
    pub directions: BTreeMap<String, Direction>,
    pub schemas: BTreeMap<String, Value>,
    pub grammar_catalog: Value,
}

pub fn parser_contract() -> markdown_contract_export::Result<ParserContract> {
    let abi = AbiContract::buffered(
        schema::<abi::Error>(Contract::Serialize),
        [
            exports::input_ptr(),
            exports::output_ptr(),
            exports::contract_ptr(),
            exports::contract_len(),
        ],
        [
            (
                "configureGrammar",
                exports::configure_grammar()
                    .operation(Input::Json, Output::Configuration)
                    .request_schema("GrammarConfiguration"),
            ),
            (
                "parse",
                exports::parse().operation(Input::Text, Output::Document),
            ),
            (
                "parseWithSyntax",
                exports::parse_with_syntax()
                    .operation(Input::Text, Output::Syntax)
                    .response_schema("SyntaxRecords"),
            ),
        ],
    )?;

    Ok(ParserContract {
        abi,
        limits: limits::metadata().into(),
        directions: BTreeMap::from([
            ("GrammarConfiguration".into(), Direction::Request),
            ("SyntaxRecords".into(), Direction::Response),
        ]),
        schemas: BTreeMap::from([
            (
                "GrammarConfiguration".into(),
                schema::<GrammarConfiguration>(Contract::Deserialize),
            ),
            (
                "SyntaxRecords".into(),
                schema::<SyntaxRecords>(Contract::Serialize),
            ),
        ]),
        grammar_catalog: schema::<GrammarCatalog>(Contract::Serialize),
    })
}
