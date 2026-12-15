use markdown_ast::ValidationLimits;

#[derive(Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DocumentLimits {
    pub source_bytes: usize,
    pub payload_bytes: usize,
    pub nodes: usize,
    pub depth: usize,
}

impl From<ValidationLimits> for DocumentLimits {
    fn from(limits: ValidationLimits) -> Self {
        Self {
            source_bytes: limits.source_bytes,
            payload_bytes: limits.payload_bytes,
            nodes: limits.nodes,
            depth: limits.depth,
        }
    }
}

#[derive(Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WireLimits {
    pub input_bytes: usize,
    pub output_bytes: usize,
    pub document: DocumentLimits,
}
