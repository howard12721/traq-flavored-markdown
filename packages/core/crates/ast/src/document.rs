use crate::{
    Children, MutableDocument, Node, NodeId, ValidationError, ValidationLimits, ValidationStats,
    flat::Tree, validation::validate,
};

/// An immutable owner carrying validation across parser, codec, and consumer
/// boundaries. Mutable access consumes the owner and discards its proof.
///
/// ```compile_fail
/// let mut document = markdown_ast::MutableDocument { source: String::new(), children: vec![] }.finish().unwrap();
/// document.source.push('x');
/// ```
#[derive(Debug, Clone, PartialEq)]
pub struct Document {
    source: String,
    tree: Tree,
    stats: ValidationStats,
}

impl Document {
    pub fn new(document: MutableDocument) -> Result<Self, ValidationError> {
        Self::with_limits(document, ValidationLimits::default())
    }

    pub fn with_limits(
        document: MutableDocument,
        limits: ValidationLimits,
    ) -> Result<Self, ValidationError> {
        let stats = validate(&document, limits)?;

        Ok(Self {
            source: document.source,
            tree: Tree::build(document.children, stats.nodes, stats.depth),
            stats,
        })
    }

    pub fn source(&self) -> &str {
        &self.source
    }

    pub fn children(&self) -> Children<'_> {
        self.tree.roots()
    }

    pub fn first_child(&self) -> Option<Node<'_>> {
        self.nodes().next()
    }

    pub fn node(&self, id: NodeId) -> Option<Node<'_>> {
        self.tree.get(id)
    }

    pub fn nodes(&self) -> impl ExactSizeIterator<Item = Node<'_>> {
        self.tree.nodes()
    }

    pub fn stats(&self) -> ValidationStats {
        self.stats
    }

    pub fn node_count(&self) -> usize {
        self.stats.nodes
    }

    pub fn check_limits(&self, limits: ValidationLimits) -> Result<(), ValidationError> {
        self.stats.check(limits)
    }

    pub fn into_mutable(self) -> MutableDocument {
        self.tree.into_mutable(self.source)
    }
}
