use crate::{AnyPayload, MutableDocument, Node, NodeData, NodeRole, Span};

/// A preorder position local to a single immutable document.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct NodeId(usize);

impl NodeId {
    pub fn index(self) -> usize {
        self.0
    }
}

#[derive(Debug, Clone, PartialEq)]
struct Record {
    parent: Option<NodeId>,
    end: usize,
    span: Span,
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Tree {
    records: Vec<Record>,
    payloads: Vec<AnyPayload>,
}

impl Tree {
    pub(crate) fn build(roots: Vec<Node>, count: usize, depth: usize) -> Self {
        let mut records = Vec::with_capacity(count);
        let mut payloads = Vec::with_capacity(count);
        let mut stack = Vec::with_capacity(depth);

        stack.push((None::<NodeId>, roots.into_iter()));

        while let Some((parent, nodes)) = stack.last_mut() {
            if let Some(Node {
                span,
                payload,
                children,
            }) = nodes.next()
            {
                let id = NodeId(records.len());
                records.push(Record {
                    parent: *parent,
                    end: id.0 + 1,
                    span,
                });

                payloads.push(payload);

                if !children.is_empty() {
                    stack.push((Some(id), children.into_iter()));
                }
            } else {
                if let Some(id) = parent {
                    records[id.0].end = records.len();
                }

                stack.pop();
            }
        }

        Self { records, payloads }
    }

    pub(crate) fn into_mutable(self, source: String) -> MutableDocument {
        let mut roots = Vec::new();
        let mut stack: Vec<(usize, Node)> = Vec::new();

        for (i, (record, payload)) in self.records.into_iter().zip(self.payloads).enumerate() {
            stack.push((record.end, Node::leaf(record.span, payload)));

            while stack.last().is_some_and(|(end, _)| *end == i + 1) {
                let (_, node) = stack.pop().unwrap();

                if let Some((_, parent)) = stack.last_mut() {
                    parent.children.push(node);
                } else {
                    roots.push(node);
                }
            }
        }

        MutableDocument {
            source,
            children: roots,
        }
    }

    pub(crate) fn nodes(&self) -> impl ExactSizeIterator<Item = NodeRef<'_>> {
        (0..self.records.len()).map(|i| NodeRef {
            tree: self,
            id: NodeId(i),
        })
    }

    pub(crate) fn roots(&self) -> Children<'_> {
        Children(Sequence::Flat(self, 0, self.records.len()))
    }

    pub(crate) fn get(&self, id: NodeId) -> Option<NodeRef<'_>> {
        self.records.get(id.0)?;

        Some(NodeRef { tree: self, id })
    }
}

#[derive(Clone, Copy, Debug)]
pub struct NodeRef<'a> {
    tree: &'a Tree,
    id: NodeId,
}

impl<'a> NodeRef<'a> {
    pub fn id(self) -> NodeId {
        self.id
    }

    fn record(self) -> &'a Record {
        &self.tree.records[self.id.0]
    }

    pub fn span(self) -> Span {
        self.record().span
    }

    pub fn data(self) -> &'a AnyPayload {
        &self.tree.payloads[self.id.0]
    }

    pub fn payload<T: NodeData>(self) -> Option<&'a T> {
        self.data().downcast_ref()
    }

    pub fn parent(self) -> Option<Self> {
        self.record().parent.map(|id| Self { id, ..self })
    }

    pub fn next_sibling(self) -> Option<Self> {
        let next = self.tree.get(NodeId(self.record().end))?;
        (next.record().parent == self.record().parent).then_some(next)
    }

    pub fn first_child(self) -> Option<Self> {
        self.descendants().next()
    }

    pub fn children(self) -> impl Iterator<Item = Self> {
        std::iter::successors(self.first_child(), |node| node.next_sibling())
    }

    pub fn descendants(self) -> impl ExactSizeIterator<Item = Self> {
        (self.id.0 + 1..self.record().end).map(move |i| Self {
            id: NodeId(i),
            ..self
        })
    }

    pub fn ancestors(self) -> impl Iterator<Item = Self> {
        std::iter::successors(self.parent(), |node| node.parent())
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum Sequence<'a> {
    Flat(&'a Tree, usize, usize),
    Draft(&'a [Node]),
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Children<'a>(Sequence<'a>);

impl<'a> Children<'a> {
    pub(crate) fn draft(nodes: &'a [Node]) -> Self {
        Self(Sequence::Draft(nodes))
    }

    pub fn is_empty(&self) -> bool {
        match self.0 {
            Sequence::Flat(_, start, end) => start == end,
            Sequence::Draft(nodes) => nodes.is_empty(),
        }
    }
}

impl<'a> Iterator for Children<'a> {
    type Item = NodeView<'a>;

    fn next(&mut self) -> Option<Self::Item> {
        match &mut self.0 {
            Sequence::Flat(tree, start, end) => {
                if *start == *end {
                    return None;
                }

                let node = NodeRef {
                    tree,
                    id: NodeId(*start),
                };

                *start = node.record().end;
                Some(NodeView::Flat(node))
            }
            Sequence::Draft(nodes) => {
                let (node, rest) = nodes.split_first()?;
                *nodes = rest;
                Some(NodeView::Draft(node))
            }
        }
    }
}

/// A consumer can also visit a validated borrow of an editable draft.
#[derive(Debug, Clone, Copy)]
pub enum NodeView<'a> {
    Flat(NodeRef<'a>),
    Draft(&'a Node),
}

impl<'a> NodeView<'a> {
    pub fn span(self) -> Span {
        match self {
            Self::Flat(n) => n.span(),
            Self::Draft(n) => n.span,
        }
    }

    pub fn children(self) -> Children<'a> {
        match self {
            Self::Flat(n) => Children(Sequence::Flat(n.tree, n.id.0 + 1, n.record().end)),
            Self::Draft(n) => Children::draft(&n.children),
        }
    }

    pub fn data(self) -> &'a AnyPayload {
        match self {
            Self::Flat(n) => n.data(),
            Self::Draft(n) => &n.payload,
        }
    }

    pub fn payload<T: NodeData>(self) -> Option<&'a T> {
        self.data().downcast_ref()
    }

    pub fn role(self) -> NodeRole {
        self.data().role()
    }

    pub fn payload_type_id(self) -> std::any::TypeId {
        self.data().payload_type_id()
    }

    pub fn payload_type_name(self) -> &'static str {
        self.data().payload_type_name()
    }
}
