use crate::{Children, DocumentView, NodeView};

/// One occurrence in validated document preorder.
#[derive(Debug, Clone, Copy)]
pub struct Visit<'a> {
    pub node: NodeView<'a>,
    pub parent: Option<NodeView<'a>>,
    pub index: usize,
    pub depth: usize,
}

pub struct Walk<'a> {
    stack: Vec<Frame<'a>>,
}

struct Frame<'a> {
    nodes: Children<'a>,
    parent: Option<NodeView<'a>>,
    index: usize,
}

impl<'a> Walk<'a> {
    pub(crate) fn new(nodes: Children<'a>) -> Self {
        Self {
            stack: vec![Frame {
                nodes,
                parent: None,
                index: 0,
            }],
        }
    }
}

impl<'a> DocumentView<'a> {
    pub fn walk(self) -> Walk<'a> {
        Walk::new(self.children())
    }

    /// Traverse with a value inherited by descendants. Sibling state is isolated,
    /// so independent collectors can compose their scopes as a tuple.
    pub fn try_visit<S, E>(
        self,
        initial: S,
        mut visitor: impl FnMut(Visit<'a>, &S) -> Result<S, E>,
    ) -> Result<(), E> {
        let mut scopes = vec![initial];

        for visit in self.walk() {
            scopes.truncate(visit.depth);
            let next = visitor(visit, &scopes[visit.depth - 1])?;
            scopes.push(next);
        }

        Ok(())
    }
}

impl<'a> Iterator for Walk<'a> {
    type Item = Visit<'a>;

    fn next(&mut self) -> Option<Self::Item> {
        loop {
            let depth = self.stack.len();
            let frame = self.stack.last_mut()?;

            let Some(node) = frame.nodes.next() else {
                self.stack.pop();
                continue;
            };

            let visit = Visit {
                node,
                parent: frame.parent,
                index: frame.index,
                depth,
            };

            frame.index += 1;

            if !node.children().is_empty() {
                self.stack.push(Frame {
                    nodes: node.children(),
                    parent: Some(node),
                    index: 0,
                });
            }

            return Some(visit);
        }
    }
}
