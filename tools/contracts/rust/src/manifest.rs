use crate::StructureContract;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;

#[derive(Debug, Serialize)]
pub struct NodeContract {
    pub group: String,
    pub schema: Value,
    pub structure: StructureContract,
}

#[derive(Debug, Serialize)]
pub struct NodeManifest {
    pub nodes: BTreeMap<String, NodeContract>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Provenance {
    pub source_fingerprint: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DocumentLimits {
    pub source_bytes: usize,
    pub payload_bytes: usize,
    pub nodes: usize,
    pub depth: usize,
}

impl From<markdown_ast::ValidationLimits> for DocumentLimits {
    fn from(limits: markdown_ast::ValidationLimits) -> Self {
        Self {
            source_bytes: limits.source_bytes,
            payload_bytes: limits.payload_bytes,
            nodes: limits.nodes,
            depth: limits.depth,
        }
    }
}

#[derive(Debug, Serialize)]
pub struct CoreContract {
    pub limits: DocumentLimits,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ArtifactLimits {
    pub input_bytes: usize,
    pub output_bytes: usize,
    pub memory_bytes: usize,
    pub document: DocumentLimits,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Operation {
    #[serde(flatten)]
    export: WasmExport,
    pub input: Input,
    pub result: Output,
    pub configuration: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub request_schema: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub response_schema: Option<String>,
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub projection_responses: BTreeMap<String, String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Input {
    Text,
    Json,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Output {
    Configuration,
    Document,
    Extraction,
    Text,
    Processing,
    Syntax,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum WasmType {
    I32,
}

#[derive(Debug, Serialize)]
pub struct WasmExport {
    #[serde(rename = "export")]
    name: &'static str,
    params: &'static [WasmType],
    #[serde(skip)]
    results: &'static [WasmType],
}

impl WasmExport {
    pub const fn new(
        name: &'static str,
        params: &'static [WasmType],
        results: &'static [WasmType],
    ) -> Self {
        Self {
            name,
            params,
            results,
        }
    }

    pub fn operation(self, input: Input, result: Output) -> Operation {
        Operation {
            export: self,
            input,
            result,
            configuration: matches!(result, Output::Configuration),
            request_schema: None,
            response_schema: None,
            projection_responses: BTreeMap::new(),
        }
    }

    fn signature(&self) -> Signature {
        Signature {
            params: self.params.to_vec(),
            results: self.results.to_vec(),
        }
    }
}

/// Collects the Wasm value types represented by Rust export signatures.
#[macro_export]
macro_rules! wasm_export_descriptors {
    ($(fn $name:ident($($arg:ident: $param:ident),*) -> $result:ident;)*) => {
        $(
            pub(super) const fn $name() -> $crate::WasmExport {
                $crate::WasmExport::new(
                    stringify!($name),
                    &[$($crate::wasm_export_descriptors!(@type $param)),*],
                    &[$crate::wasm_export_descriptors!(@type $result)],
                )
            }
        )*
    };
    (@type u32) => { $crate::WasmType::I32 };
    (@type i32) => { $crate::WasmType::I32 };
}

impl Operation {
    #[must_use]
    pub fn request_schema(mut self, name: &str) -> Self {
        self.request_schema = Some(name.into());
        self
    }

    #[must_use]
    pub fn response_schema(mut self, name: &str) -> Self {
        self.response_schema = Some(name.into());
        self
    }

    #[must_use]
    pub fn projection_response(mut self, kind: &str, schema: &str) -> Self {
        self.projection_responses.insert(kind.into(), schema.into());
        self
    }
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Signature {
    pub params: Vec<WasmType>,
    pub results: Vec<WasmType>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AbiContract {
    pub operations: BTreeMap<String, Operation>,
    pub exports: BTreeMap<String, Signature>,
    pub error: Value,
}

impl AbiContract {
    pub fn buffered<'a>(
        error: Value,
        transport: impl IntoIterator<Item = WasmExport>,
        operations: impl IntoIterator<Item = (&'a str, Operation)>,
    ) -> crate::Result<Self> {
        let mut abi = Self {
            error,
            operations: BTreeMap::new(),
            exports: BTreeMap::new(),
        };

        for export in transport {
            abi.add_export(&export)?;
        }

        abi.with_operations(operations)
    }

    pub fn with_operations<'a>(
        mut self,
        operations: impl IntoIterator<Item = (&'a str, Operation)>,
    ) -> crate::Result<Self> {
        for (name, operation) in operations {
            self.add_export(&operation.export)?;

            if self.operations.insert(name.into(), operation).is_some() {
                return Err(format!("duplicate ABI operation: {name}").into());
            }
        }

        Ok(self)
    }

    fn add_export(&mut self, export: &WasmExport) -> crate::Result<()> {
        if self
            .exports
            .insert(export.name.into(), export.signature())
            .is_some()
        {
            return Err(format!("duplicate ABI export: {}", export.name).into());
        }

        Ok(())
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Direction {
    Request,
    Response,
}

#[derive(Debug, Serialize)]
pub struct GrammarCatalogContract {
    pub schema: Value,
    pub value: Value,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtifactContract {
    pub contract_id: String,
    pub provenance: Provenance,
    pub abi: AbiContract,
    pub directions: BTreeMap<String, Direction>,
    pub processing: BTreeMap<String, Value>,
    pub grammar_catalog: GrammarCatalogContract,
    pub limits: ArtifactLimits,
    pub nodes: BTreeMap<String, NodeContract>,
}
