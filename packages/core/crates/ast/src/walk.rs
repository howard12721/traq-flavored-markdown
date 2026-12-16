use crate::{Document, Node};

#[derive(Debug, Clone, Copy)]
pub struct Visit<'a> {
    pub node: Node<'a>,
    pub index: usize,
    pub depth: usize,
}

impl Document {
    /// Keep inherited state only for subtrees still open in preorder.
    pub fn try_visit<'a, S, E>(
        &'a self,
        initial: S,
        mut visitor: impl FnMut(Visit<'a>, &S) -> Result<S, E>,
    ) -> Result<(), E> {
        let mut scopes = vec![(self.node_count(), 0, initial)];

        for node in self.nodes() {
            while scopes
                .last()
                .is_some_and(|(end, _, _)| *end <= node.id().index())
            {
                scopes.pop();
            }

            let depth = scopes.len();
            let (_, index, inherited) = scopes
                .last_mut()
                .expect("document scope contains every node");

            let next = visitor(
                Visit {
                    node,
                    index: *index,
                    depth,
                },
                inherited,
            )?;

            *index += 1;

            if node.subtree_end() > node.id().index() + 1 {
                scopes.push((node.subtree_end(), 0, next));
            }
        }

        Ok(())
    }
}
