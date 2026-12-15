use markdown_ast::{MutableNode, Span};
use markdown_traq_contracts::{
    BlankLine, Embedding, EmbeddingKind, Reference, ReferenceKind, Spoiler,
};

fn span() -> Span {
    Span { start: 0, end: 0 }
}

#[test]
fn references_embeddings_and_blank_lines_are_leaves() {
    let child = MutableNode::leaf(span(), BlankLine {});

    assert!(
        MutableNode::new(
            span(),
            Reference {
                kind: ReferenceKind::User,
                id: "id".into(),
                label: "label".into(),
            },
            vec![child.clone()],
        )
        .validate()
        .is_err()
    );

    assert!(
        MutableNode::new(
            span(),
            Embedding {
                kind: EmbeddingKind::File,
                id: "id".into(),
                label: "label".into(),
                literal: "{}".into(),
            },
            vec![child.clone()],
        )
        .validate()
        .is_err()
    );

    assert!(
        MutableNode::new(span(), BlankLine {}, vec![child.clone()])
            .validate()
            .is_err()
    );

    assert!(
        MutableNode::new(span(), Spoiler {}, vec![child])
            .validate()
            .is_err()
    );
}
