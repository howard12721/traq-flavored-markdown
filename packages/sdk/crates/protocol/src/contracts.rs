use crate::{abi, limits, source_syntax::SyntaxRecords};
use markdown_contract_export::{
    AbiContract, ArtifactLimits, Direction, Input, Operation, Output, WasmType, schema,
};
use markdown_runtime_grammar::{GrammarCatalog, GrammarConfiguration};
use schemars::generate::Contract;
use serde::Serialize;
use serde_json::Value;
use std::collections::BTreeMap;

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
            (
                "configureGrammar",
                Operation::new(
                    "configure_grammar",
                    Input::Json,
                    vec![],
                    Output::Configuration,
                )
                .request_schema("GrammarConfiguration"),
            ),
            (
                "parse",
                Operation::new("parse", Input::Text, vec![WasmType::I32], Output::Document),
            ),
            (
                "parseWithSyntax",
                Operation::new(
                    "parse_with_syntax",
                    Input::Text,
                    vec![WasmType::I32],
                    Output::Syntax,
                )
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
