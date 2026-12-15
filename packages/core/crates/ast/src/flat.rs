use crate::{AnyPayload, MutableDocument, MutableNode, NodeData, NodeRole, Span};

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
    pub(crate) fn build(roots: Vec<MutableNode>, count: usize, depth: usize) -> Self {
        let mut records = Vec::with_capacity(count);
        let mut payloads = Vec::with_capacity(count);
        let mut stack = Vec::with_capacity(depth);

        stack.push((None::<NodeId>, roots.into_iter()));

        while let Some((parent, nodes)) = stack.last_mut() {
            if let Some(MutableNode {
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
        let mut stack: Vec<(usize, MutableNode)> = Vec::new();

        for (i, (record, payload)) in self.records.into_iter().zip(self.payloads).enumerate() {
            stack.push((record.end, MutableNode::leaf(record.span, payload)));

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

    pub(crate) fn nodes(&self) -> impl ExactSizeIterator<Item = Node<'_>> {
        (0..self.records.len()).map(|i| Node {
            tree: self,
            id: NodeId(i),
        })
    }

    pub(crate) fn roots(&self) -> Children<'_> {
        Children(self.get(NodeId(0)))
    }

    pub(crate) fn get(&self, id: NodeId) -> Option<Node<'_>> {
        self.records.get(id.0)?;

        Some(Node { tree: self, id })
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Node<'a> {
    tree: &'a Tree,
    id: NodeId,
}

impl<'a> Node<'a> {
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

    pub fn children(self) -> Children<'a> {
        Children(self.first_child())
    }

    /// Child indices from the document root, computed only for diagnostics.
    pub fn path(self) -> Vec<usize> {
        let mut path = Vec::new();

        for node in std::iter::once(self).chain(self.ancestors()) {
            let siblings = node
                .parent()
                .map_or_else(|| self.tree.roots(), |parent| parent.children());

            path.push(
                siblings
                    .take_while(|sibling| sibling.id() != node.id())
                    .count(),
            );
        }

        path.reverse();
        path
    }

    pub fn subtree_end(self) -> usize {
        self.record().end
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

#[derive(Clone, Copy, Debug)]
pub struct Children<'a>(Option<Node<'a>>);

impl Children<'_> {
    pub fn is_empty(&self) -> bool {
        self.0.is_none()
    }
}

impl<'a> Iterator for Children<'a> {
    type Item = Node<'a>;

    fn next(&mut self) -> Option<Self::Item> {
        let node = self.0?;
        self.0 = node.next_sibling();
        Some(node)
    }
}
