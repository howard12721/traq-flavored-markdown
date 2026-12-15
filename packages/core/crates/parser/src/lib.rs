//! Reusable parsing mechanics. Syntax and node contracts are supplied by plugins.
#![forbid(unsafe_code)]
#![doc = include_str!("../README.md")]

mod engine;
pub use engine::{ParseError, ParseLimits, ParsePhase, ParseResource, Parser};
pub use grammar::{BuildError, Grammar, GrammarBuilder, SyntaxPlugin};

pub type Result<T> = std::result::Result<T, ParseError>;
pub type BuildResult<T> = std::result::Result<T, BuildError>;

pub use markdown_ast::{
    AnyPayload, Children, Document, DocumentView, MutableDocument, Node, NodeData, NodeId, NodeRef,
    NodeRole, NodeView, Span, ValidationLimits,
};

pub use markdown_definitions::RegistrationHandle;

/// Grammar composition and shared implementation snapshots.
pub mod grammar {
    pub use crate::engine::{BuildError, Grammar, GrammarBuilder, SyntaxPlugin};
    pub use markdown_definitions::{PluginDeclaration, PluginGroup};
}

/// Extension-facing rule inputs, matches, and per-parse state.
pub mod rules {
    pub use crate::engine::{Budget, Contribution, ParseState, Rule};
    pub use crate::engine::{block, inline};
}

/// Checked coordinates and source views supplied to syntax rules.
pub use engine::source;

/// Optional parser-owned source facts accompanying a parsed document.
pub use engine::syntax;
