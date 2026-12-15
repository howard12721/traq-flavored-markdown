//! Typed syntax trees with no grammar, serialization, or contract registry dependency.
#![doc = include_str!("../README.md")]
#![forbid(unsafe_code)]

mod data;
mod fields;
pub use fields::{PayloadFields, PayloadLength};
mod source;
pub use source::{SourceEdit, SourceError, SourceText};
mod structure;
pub use structure::{ChildArity, ChildStructure, NodeStructure, PayloadType};
mod flat;
pub use flat::{Children, Node, NodeId};
mod document;
mod mutable;
mod validation;
mod walk;

pub use data::{AnyPayload, NodeData, NodeRole, PayloadError};
pub use document::Document;
pub use mutable::{MutableDocument, MutableNode};

pub use validation::{ValidationError, ValidationErrorKind, ValidationLimits, ValidationStats};

pub use walk::Visit;

/// A half-open UTF-8 byte range in the original source.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct Span {
    pub start: usize,
    pub end: usize,
}

impl Span {
    /// Check containment, source order, and UTF-8 boundaries for one child.
    pub fn is_valid_child_of(self, parent: Span, previous_end: usize, source: &str) -> bool {
        self.start <= self.end
            && self.start >= parent.start
            && self.start >= previous_end
            && self.end <= parent.end
            && source.is_char_boundary(self.start)
            && source.is_char_boundary(self.end)
    }
}
