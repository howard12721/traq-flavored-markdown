use crate::{AnyPayload, NodeData, NodeRole, Span};
use crate::{Document, ValidationError, ValidationLimits, ValidationStats, validation::validate};

#[derive(Debug, Clone, PartialEq)]
pub struct MutableNode {
    pub span: Span,
    pub payload: AnyPayload,
    pub children: Vec<MutableNode>,
}

impl MutableNode {
    pub fn new(span: Span, data: impl Into<AnyPayload>, children: Vec<MutableNode>) -> Self {
        Self {
            span,
            payload: data.into(),
            children,
        }
    }

    pub fn leaf(span: Span, data: impl Into<AnyPayload>) -> Self {
        Self::new(span, data, vec![])
    }

    pub fn payload<T: NodeData>(&self) -> Option<&T> {
        self.payload.downcast_ref()
    }

    pub fn payload_mut<T: NodeData>(&mut self) -> Option<&mut T> {
        self.payload.downcast_mut()
    }

    pub fn payload_type_id(&self) -> std::any::TypeId {
        self.payload.payload_type_id()
    }

    pub fn payload_type_name(&self) -> &'static str {
        self.payload.payload_type_name()
    }

    pub fn role(&self) -> NodeRole {
        self.payload.role()
    }

    pub fn payload_bytes(&self) -> usize {
        self.payload.payload_bytes()
    }

    /// Run this node's type-owned check.
    pub fn validate(&self) -> Result<(), crate::PayloadError> {
        self.payload.validate(&self.children)
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct MutableDocument {
    pub source: String,
    pub children: Vec<MutableNode>,
}

impl MutableDocument {
    pub fn validate(&self) -> Result<ValidationStats, ValidationError> {
        self.validate_with_limits(ValidationLimits::default())
    }

    pub fn validate_with_limits(
        &self,
        limits: ValidationLimits,
    ) -> Result<ValidationStats, ValidationError> {
        validate(self, limits)
    }

    /// Finish editing and retain the checked document for every consumer.
    pub fn finish(self) -> Result<Document, ValidationError> {
        Document::new(self)
    }

    pub fn finish_with_limits(self, limits: ValidationLimits) -> Result<Document, ValidationError> {
        Document::with_limits(self, limits)
    }
}
