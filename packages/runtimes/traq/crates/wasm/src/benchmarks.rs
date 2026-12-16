use markdown_ast::Document;
use std::{hint::black_box, time::Instant};
use traq_markdown_processing::{extraction::Extractor, rendering::PlainTextRenderer};

fn measure<T>(name: &str, iterations: u32, mut operation: impl FnMut() -> T) {
    black_box(operation());
    let start = Instant::now();

    for _ in 0..iterations {
        black_box(operation());
    }

    eprintln!(
        "{name}: {:?}/iteration ({iterations} iterations)",
        start.elapsed() / iterations
    );
}

#[test]
#[ignore = "manual native pipeline benchmark; run in release mode"]
fn benchmark_pipeline_stages() {
    let parser = traq_markdown_grammar::presets::traq::v1::parser();
    let extractor = Extractor::new(Default::default()).unwrap();
    let renderer = PlainTextRenderer::new(Default::default()).unwrap();
    let process = |document: &Document| {
        (
            extractor.extract(document).unwrap(),
            renderer.render(document).unwrap(),
        )
    };
    let codec = traq_markdown_wire::nodes::codec();
    let source =
        "## 日😀\n\n> **bold** and [link](https://example.com) :stamp:\n\n- a\n- b\n\n".repeat(40);
    let document = parser.parse(&source).unwrap();
    let bytes = codec.encode(&document).unwrap();

    eprintln!(
        "{} source bytes, {} nodes",
        source.len(),
        document.node_count()
    );

    let parsed = parser.parse_with_syntax(&source).unwrap();

    measure("TFMB encode with syntax", 200, || {
        traq_markdown_wire::binary::encode(
            black_box(&parsed.document),
            Some(&parsed.syntax),
            &[],
            false,
        )
        .unwrap()
    });

    let binary = traq_markdown_wire::binary::encode(&document, None, &[], true).unwrap();
    eprintln!("JSON {} bytes, TFMB {} bytes", bytes.len(), binary.len());

    measure("TFMB encode", 200, || {
        traq_markdown_wire::binary::encode(black_box(&document), None, &[], true).unwrap()
    });

    measure("TFMB decode", 200, || {
        traq_markdown_wire::binary::decode(black_box(&binary)).unwrap()
    });

    measure("parse", 200, || parser.parse(black_box(&source)).unwrap());

    measure("parse with syntax", 200, || {
        parser.parse_with_syntax(black_box(&source)).unwrap()
    });

    measure("flat preorder spans", 2000, || {
        black_box(&document)
            .nodes()
            .map(|node| node.span().start)
            .sum::<usize>()
    });

    measure("JSON encode", 200, || {
        codec.encode(black_box(&document)).unwrap()
    });

    measure("JSON decode", 200, || {
        codec.decode(black_box(&bytes)).unwrap()
    });

    measure("process existing document", 200, || {
        process(black_box(&document))
    });

    measure("parse and process native document", 200, || {
        let parsed = parser.parse(black_box(&source)).unwrap();
        process(&parsed)
    });
}
