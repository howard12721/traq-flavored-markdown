use markdown_contract_export::{AbiContract, Direction, Input, Output, schema};
use markdown_runtime_grammar::{GrammarCatalog, GrammarConfiguration};
use markdown_runtime_wire::{Error, source_syntax::SyntaxRecords};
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
    pub directions: BTreeMap<String, Direction>,
    pub schemas: BTreeMap<String, Value>,
    pub grammar_catalog: Value,
}

pub fn parser_contract() -> markdown_contract_export::Result<ParserContract> {
    let abi = AbiContract::buffered(
        schema::<Error>(Contract::Serialize),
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
