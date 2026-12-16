//! Shared wire contract for the parser's optional source facts.
use serde::Serialize;

#[derive(Debug, Serialize, schemars::JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SyntaxSpan {
    pub start: u32,
    pub end: u32,
}

#[derive(Debug, Serialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum SyntaxMarkerKind {
    Open,
    Close,
    Prefix,
    Info,
    Separator,
    Definition,
}

#[derive(Debug, Serialize, schemars::JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SyntaxMarker {
    pub kind: SyntaxMarkerKind,
    pub spans: Vec<SyntaxSpan>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub columns: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
}

#[derive(Debug, Serialize, schemars::JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SourceSyntax {
    pub content: Vec<SyntaxSpan>,
    pub markers: Vec<SyntaxMarker>,
}

#[derive(Debug, Serialize, schemars::JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SyntaxRecords {
    /// Exactly one record per AST node, in preorder, including null facts.
    pub nodes: Vec<Option<SourceSyntax>>,
    pub detached: Vec<SyntaxMarker>,
}
