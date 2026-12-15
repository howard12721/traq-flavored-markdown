use markdown_ast::{
    MutableDocument, MutableNode, NodeData, NodeRole, Span, ValidationErrorKind, ValidationLimits,
};
use markdown_extensions_contracts::{
    Alignment, BlockMath, Cell, HeaderRow, InlineMath, Row, Table,
};

fn span() -> Span {
    Span { start: 0, end: 0 }
}

fn cell() -> MutableNode {
    MutableNode::leaf(span(), Cell {})
}

fn row(header: bool, cells: Vec<MutableNode>) -> MutableNode {
    MutableNode::new(
        span(),
        if header {
            markdown_ast::AnyPayload::new(HeaderRow {})
        } else {
            markdown_ast::AnyPayload::new(Row {})
        },
        cells,
    )
}

fn table(rows: Vec<MutableNode>) -> MutableDocument {
    MutableDocument {
        source: String::new(),
        children: vec![MutableNode::new(
            span(),
            Table {
                alignments: vec![None, Some(Alignment::Right)],
            },
            rows,
        )],
    }
}

#[test]
fn tables_have_one_header_and_columns_are_defined_once() {
    let header = || row(true, vec![cell(), cell()]);
    let body = || row(false, vec![cell(), cell()]);

    assert!(
        table(vec![header(), body()])
            .validate_with_limits(ValidationLimits::default())
            .is_ok()
    );

    for rows in [
        vec![],
        vec![body()],
        vec![header(), header()],
        vec![header(), row(false, vec![cell()])],
        vec![
            header(),
            row(
                false,
                vec![
                    cell(),
                    MutableNode::leaf(span(), Table { alignments: vec![] }),
                ],
            ),
        ],
    ] {
        assert_eq!(
            table(rows)
                .validate_with_limits(ValidationLimits::default())
                .map_err(|error| error.kind),
            Err(ValidationErrorKind::InvalidNode)
        );
    }

    let mut empty_columns = table(vec![header()]);

    empty_columns.children[0]
        .payload_mut::<Table>()
        .unwrap()
        .alignments
        .clear();

    assert!(
        empty_columns
            .validate_with_limits(ValidationLimits::default())
            .is_err()
    );
}

#[test]
fn math_nodes_are_leaves() {
    let child = cell();

    assert!(
        MutableNode::new(span(), InlineMath { tex: "x".into() }, vec![child.clone()],)
            .validate()
            .is_err()
    );

    assert!(
        MutableNode::new(span(), BlockMath { tex: "x".into() }, vec![child],)
            .validate()
            .is_err()
    );
}

#[derive(Clone, Debug, PartialEq)]
struct ExternalInline;

impl NodeData for ExternalInline {
    fn structure() -> &'static markdown_ast::NodeStructure {
        static STRUCTURE: markdown_ast::NodeStructure = markdown_ast::NodeStructure {
            role: NodeRole::Inline,
            children: markdown_ast::ChildStructure::Any,
        };

        &STRUCTURE
    }

    fn payload_bytes(&self) -> usize {
        0
    }
}

#[derive(Clone, Debug, PartialEq)]
struct ExternalBlock;

impl NodeData for ExternalBlock {
    fn structure() -> &'static markdown_ast::NodeStructure {
        static STRUCTURE: markdown_ast::NodeStructure = markdown_ast::NodeStructure {
            role: NodeRole::Block,
            children: markdown_ast::ChildStructure::Any,
        };

        &STRUCTURE
    }

    fn payload_bytes(&self) -> usize {
        0
    }
}

#[test]
fn table_cells_accept_external_inline_nodes_only() {
    assert!(
        MutableNode::new(
            span(),
            Cell {},
            vec![MutableNode::leaf(span(), ExternalInline)]
        )
        .validate()
        .is_ok()
    );

    assert!(
        MutableNode::new(
            span(),
            Cell {},
            vec![MutableNode::leaf(span(), ExternalBlock)]
        )
        .validate()
        .is_err()
    );
}
