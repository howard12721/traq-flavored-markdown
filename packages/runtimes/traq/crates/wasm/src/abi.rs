use markdown_runtime_protocol::abi::{Configuration, Error, ErrorCode, describe_error, wire_span};

#[derive(serde::Deserialize)]
#[cfg_attr(feature = "contracts", derive(schemars::JsonSchema))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DocumentProjections {
    pub source: String,
    pub ast: bool,
    pub jobs: Vec<DocumentProjection>,
}

#[derive(serde::Deserialize)]
#[cfg_attr(feature = "contracts", derive(schemars::JsonSchema))]
#[serde(
    tag = "kind",
    content = "options",
    rename_all = "camelCase",
    deny_unknown_fields
)]
pub enum DocumentProjection {
    Extract(traq_markdown_processing::extraction::ExtractorOptions),
    PlainText(traq_markdown_processing::rendering::PlainTextOptions),
    PlanReferenceEmbedding,
    UnembedReferences,
}

pub const CONTRACT_ID: &str = match option_env!("MARKDOWN_CONTRACT_ID") {
    Some(value) => value,
    None => "development-unbound",
};

pub fn configured() -> Configuration {
    Configuration {
        contract_id: CONTRACT_ID,
    }
}

pub fn processing_error(error: traq_markdown_processing::Error) -> Error {
    if let Some(validation) = error.validation() {
        return Error::validation(validation);
    }

    if let Some(resource) = error.resource() {
        return Error::limit(resource);
    }

    let code = match error.category() {
        traq_markdown_processing::ErrorCategory::InvalidDocument => ErrorCode::InvalidDocument,
        traq_markdown_processing::ErrorCategory::ResourceLimit => ErrorCode::ResourceLimit,
        _ => ErrorCode::InternalError,
    };

    let mut reply = Error::new(code, describe_error(&error));

    match error {
        traq_markdown_processing::Error::InvalidEdit { span }
        | traq_markdown_processing::Error::OverlappingEdits { span, .. } => {
            reply.span = wire_span(span)
        }

        _ => {}
    }

    reply
}

#[cfg(test)]
mod tests {
    use super::{Error, ErrorCode, processing_error};
    use markdown_ast::{Span, ValidationError, ValidationErrorKind};

    #[test]
    fn validation_context_survives_codec_and_processing_boundaries() {
        let validation = ValidationError {
            kind: ValidationErrorKind::InvalidNode,
            path: vec![1, 2],
            span: Some(Span { start: 3, end: 7 }),
            payload_type: Some("example::Heading"),
            payload: None,
        };

        for error in [
            Error::validation(&validation),
            Error::document(validation.clone().into()),
            processing_error(validation.into()),
        ] {
            let wire = serde_json::to_value(error).unwrap();

            assert_eq!(wire["code"], "invalid_document");
            assert_eq!(wire["payloadType"], "example::Heading");
            assert_eq!(wire["path"], "$.children[1].children[2]");
            assert_eq!(wire["span"], serde_json::json!({"start": 3, "end": 7}));
        }
    }

    #[test]
    fn wire_messages_preserve_each_cause_once() {
        let json_error = serde_json::from_str::<serde_json::Value>("{").unwrap_err();
        let json_message = json_error.to_string();
        let reply = Error::document(json_error.into());

        assert!(matches!(reply.code, ErrorCode::InvalidDocument));
        assert_eq!(reply.message.matches(&json_message).count(), 1);
        assert!(reply.message.ends_with(&json_message));
        assert_ne!(reply.message, json_message);

        let handler = markdown_renderer::Error::Handler {
            message: "custom handler detail".into(),
        };

        let reply = processing_error(handler.into());

        assert!(matches!(reply.code, ErrorCode::InternalError));
        assert_eq!(reply.message.matches("custom handler detail").count(), 1);
        assert!(reply.message.contains(": "));
    }
}
