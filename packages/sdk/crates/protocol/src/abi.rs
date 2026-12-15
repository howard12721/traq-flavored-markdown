//! Shared parser modes, configuration replies, and wire errors.
use markdown_parser::{ParseError, ParsePhase};
use serde::Serialize;

#[derive(Clone, Copy)]
#[repr(u32)]
pub enum ParseMode {
    Document = 0,
    Inline = 1,
}

impl TryFrom<u32> for ParseMode {
    type Error = Error;

    fn try_from(value: u32) -> Result<Self, Self::Error> {
        const DOCUMENT: u32 = ParseMode::Document as u32;
        const INLINE: u32 = ParseMode::Inline as u32;

        match value {
            DOCUMENT => Ok(Self::Document),
            INLINE => Ok(Self::Inline),
            _ => Err(Error::new(
                ErrorCode::InvalidMode,
                format!("parse mode must be {DOCUMENT} or {INLINE}"),
            )),
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize)]
#[cfg_attr(feature = "contracts", derive(schemars::JsonSchema))]
#[serde(rename_all = "snake_case")]
pub enum ErrorCode {
    InvalidUtf8,
    InvalidRequest,
    InvalidDocument,
    InvalidMode,
    NotConfigured,
    ResourceLimit,
    InternalError,
}

#[derive(Debug, Clone, Serialize)]
#[cfg_attr(feature = "contracts", derive(schemars::JsonSchema))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ErrorSpan {
    pub start: u32,
    pub end: u32,
}

#[derive(Debug, Clone, Serialize)]
#[cfg_attr(feature = "contracts", derive(schemars::JsonSchema))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Error {
    pub code: ErrorCode,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub resource: Option<Box<str>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub path: Option<Box<str>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub offset: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub span: Option<ErrorSpan>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub phase: Option<ParsePhase>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rule: Option<Box<str>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub payload_type: Option<Box<str>>,
}

impl Error {
    pub fn new(code: ErrorCode, message: impl ToString) -> Self {
        Self {
            code,
            message: message.to_string(),
            resource: None,
            path: None,
            offset: None,
            span: None,
            phase: None,
            rule: None,
            payload_type: None,
        }
    }

    pub fn limit(resource: &str) -> Self {
        let mut error = Self::new(
            ErrorCode::ResourceLimit,
            format!("{resource} limit exceeded"),
        );

        error.resource = Some(resource.into());
        error
    }

    pub fn request(error: impl ToString) -> Self {
        Self::new(ErrorCode::InvalidRequest, error)
    }

    pub fn document(error: markdown_codec::Error) -> Self {
        if let Some(validation) = error.validation() {
            return Self::validation(validation);
        }

        let mut reply = if let Some(resource) = error.resource() {
            Self::limit(resource)
        } else {
            Self::new(ErrorCode::InvalidDocument, describe_error(&error))
        };

        reply.path = Some(wire_path(&error.path));
        reply.span = error.span.and_then(wire_span);
        reply
    }

    pub fn encoding(error: markdown_codec::Error) -> Self {
        if error.resource() == Some("json_bytes") {
            return Self::limit("output_bytes");
        }

        let limited = error.resource().is_some();
        let mut reply = Self::document(error);

        if !limited {
            reply.code = ErrorCode::InternalError;
        }

        reply
    }

    pub fn validation(validation: &markdown_ast::ValidationError) -> Self {
        let mut error = if let Some(resource) = validation.resource() {
            Self::limit(resource)
        } else {
            Self::new(ErrorCode::InvalidDocument, describe_error(validation))
        };

        error.path = Some(wire_path(&validation.path));
        error.span = validation.span.and_then(wire_span);
        error.payload_type = validation.payload_type.map(Into::into);
        error
    }

    pub fn not_configured() -> Self {
        Self::new(ErrorCode::NotConfigured, "operation is not configured")
    }
}

// The wire format has one message string rather than an Error::source chain.
// Render the complete chain here so native wrappers can add context without
// repeating their causes in their own Display implementations.
pub fn describe_error(error: &dyn std::error::Error) -> String {
    let mut message = error.to_string();
    let mut source = error.source();

    while let Some(cause) = source {
        message.push_str(": ");
        message.push_str(&cause.to_string());
        source = cause.source();
    }

    message
}

fn wire_path(indices: &[usize]) -> Box<str> {
    indices
        .iter()
        .fold(String::from("$"), |path, index| {
            format!("{path}.children[{index}]")
        })
        .into_boxed_str()
}

pub fn wire_span(span: markdown_ast::Span) -> Option<ErrorSpan> {
    Some(ErrorSpan {
        start: span.start.try_into().ok()?,
        end: span.end.try_into().ok()?,
    })
}

impl From<markdown_parser::ParseError> for Error {
    fn from(error: markdown_parser::ParseError) -> Self {
        match error {
            ParseError::ResourceLimit { resource, .. } => Self::limit(resource.as_str()),

            ParseError::InvalidRuleOutput {
                phase,
                rule,
                position,
                reason,
            } => {
                let mut reply = Self::new(ErrorCode::InternalError, reason);
                reply.phase = Some(phase);
                reply.rule = rule.map(String::into_boxed_str);
                reply.offset = position.try_into().ok();
                reply
            }

            ParseError::InvalidDocument(validation) => {
                let mut reply = Self::validation(&validation);
                reply.code = ErrorCode::InternalError;
                reply
            }
            error => Self::new(ErrorCode::InternalError, error),
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Configuration {
    pub contract_id: &'static str,
}
