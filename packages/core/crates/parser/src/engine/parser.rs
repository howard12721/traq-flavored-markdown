use super::{
    Budget, Grammar, ParseError, ParseLimits, ParseResource, ParseState, block, inline,
    source::SourceView,
};
use markdown_ast::{Document, MutableDocument, ValidationErrorKind, ValidationLimits};

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct Parser {
    grammar: Grammar,
    limits: ParseLimits,
}

impl Parser {
    pub fn new(grammar: &Grammar) -> Self {
        Self {
            grammar: grammar.clone(),
            limits: ParseLimits::default(),
        }
    }

    #[must_use]
    pub fn with_limits(mut self, limits: ParseLimits) -> Self {
        self.limits = limits;
        self
    }

    pub fn parse(&self, source: &str) -> Result<Document, ParseError> {
        self.run(source, false, false).map(|parsed| parsed.document)
    }

    pub fn parse_inline(&self, source: &str) -> Result<Document, ParseError> {
        self.run(source, true, false).map(|parsed| parsed.document)
    }

    pub fn parse_with_syntax(
        &self,
        source: &str,
    ) -> Result<crate::syntax::ParsedSyntax, ParseError> {
        self.run(source, false, true)
    }

    pub fn parse_inline_with_syntax(
        &self,
        source: &str,
    ) -> Result<crate::syntax::ParsedSyntax, ParseError> {
        self.run(source, true, true)
    }

    fn run(
        &self,
        source: &str,
        inline_only: bool,
        capture: bool,
    ) -> Result<crate::syntax::ParsedSyntax, ParseError> {
        let grammar = &self.grammar;

        if source.len() > self.limits.document.source_bytes {
            return Err(ParseError::limit(ParseResource::SourceBytes, self.limits));
        }

        let mut view = SourceView::new(source);

        if capture {
            view.capture_syntax();
        }

        let mut budget = Budget::new(self.limits);
        let mut state = ParseState::default();

        let children = if inline_only {
            inline::parse(&view, grammar, &mut budget, &state)?
        } else {
            block::parse(&view, grammar, &mut budget, &mut state)?
        };

        let (nodes, syntax) = children.into_parts(capture)?;

        let document = MutableDocument {
            source: source.into(),
            children: nodes,
        };

        let remaining_work = budget.remaining_work();

        let document = Document::with_limits(
            document,
            ValidationLimits {
                nodes: self.limits.document.nodes.min(remaining_work),
                ..self.limits.document
            },
        )
        .map_err(|error| match error.kind {
            ValidationErrorKind::SourceBytes => {
                ParseError::limit(ParseResource::SourceBytes, self.limits)
            }
            ValidationErrorKind::PayloadBytes => {
                ParseError::limit(ParseResource::PayloadBytes, self.limits)
            }

            ValidationErrorKind::Nodes if remaining_work <= self.limits.document.nodes => {
                ParseError::limit(ParseResource::Work, self.limits)
            }

            ValidationErrorKind::Nodes => ParseError::limit(ParseResource::Nodes, self.limits),
            ValidationErrorKind::Depth => ParseError::limit(ParseResource::Depth, self.limits),

            _ => ParseError::InvalidDocument(error),
        })?;

        budget.spend(document.node_count())?;

        let syntax = if capture {
            crate::syntax::SyntaxTable::finish(
                syntax,
                budget.take_detached_syntax(),
                &document,
                &mut budget,
            )?
        } else {
            Default::default()
        };

        Ok(crate::syntax::ParsedSyntax { document, syntax })
    }
}
