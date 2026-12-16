//! Composable CommonMark and traQ syntax distribution.
#![doc = include_str!("../README.md")]
#![forbid(unsafe_code)]

pub mod bindings;
pub mod presets;

pub mod syntax {
    pub use markdown_commonmark_syntax as commonmark;
    pub use markdown_extensions_syntax as extensions;
    pub use markdown_traq_syntax as traq;
}

pub use markdown_parser::syntax::{
    MarkerKind, ParsedSyntax, SourceSyntax, SyntaxMarker, SyntaxTable,
};
pub use markdown_parser::{
    AnyPayload, BuildError, Document, Grammar, GrammarBuilder, MutableDocument, MutableNode, Node,
    NodeId, NodeRole, ParseError, ParseLimits, ParsePhase, ParseResource, Parser, Span,
    SyntaxPlugin, ValidationLimits, grammar, rules, source,
};
