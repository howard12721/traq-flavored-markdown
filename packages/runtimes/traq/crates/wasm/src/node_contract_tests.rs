use crate::nodes;
use markdown_ast::{MutableDocument, MutableNode, Span};
use markdown_commonmark_contracts::{Heading, Text};
use markdown_definitions::WireTypeKey;
use serde_json::Value;

#[test]
fn edited_grammar_matches_native_builder_and_shared_host_fixture() {
    use traq_markdown_grammar::{
        Parser,
        bindings::{GrammarConfiguration, GrammarEdit},
        presets,
        syntax::extensions,
    };

    let fixture: Value = serde_json::from_str(include_str!(
        "../../../../../../tests/fixtures/traq/grammar-builder.json"
    ))
    .unwrap();
    let source = fixture["source"].as_str().unwrap();
    let edited = GrammarConfiguration {
        recipe: traq_markdown_features::GrammarProfile::TraqV1
            .recipe()
            .clone(),
        edits: vec![GrammarEdit::RemovePlugin {
            plugin: "extensions/math".into(),
        }],
    }
    .compile(traq_markdown_grammar::bindings::syntax_catalog())
    .unwrap();
    let mut builder = presets::traq::v1::builder();
    let math = builder.registration(extensions::math::plugin()).unwrap();
    builder.remove(&math).unwrap();
    let native = builder.build().unwrap();

    let parsed = Parser::new(&edited)
        .parse_inline_with_syntax(source)
        .unwrap();
    let expected = Parser::new(&native)
        .parse_inline_with_syntax(source)
        .unwrap();

    assert_eq!(parsed.document, expected.document);
    assert_eq!(parsed.syntax, expected.syntax);

    let ast: Value =
        serde_json::from_slice(&nodes::codec().encode(&parsed.document).unwrap()).unwrap();
    assert_eq!(ast["children"], fixture["children"]);

    let syntax = parsed.syntax.nodes[1].as_ref().unwrap();
    let expected = fixture["markers"].as_array().unwrap();
    assert_eq!(syntax.markers.len(), expected.len());

    for (marker, expected) in syntax.markers.iter().zip(expected) {
        use traq_markdown_grammar::{MarkerKind, SyntaxMarker};

        let SyntaxMarker::Marker { kind, spans } = marker else {
            panic!("unexpected prefix");
        };

        let tag = match kind {
            MarkerKind::Open => "open",
            MarkerKind::Close => "close",
            _ => panic!("unexpected marker"),
        };

        assert_eq!(expected["kind"], tag);
        assert_eq!(spans.len(), 1);
        assert_eq!(expected["spans"][0]["start"], spans[0].start);
        assert_eq!(expected["spans"][0]["end"], spans[0].end);
    }
}

#[test]
fn exported_types_cover_public_fixtures_and_roundtrip_the_native_tree() {
    let metadata = crate::node_metadata::export().unwrap().nodes;

    let payloads: usize = traq_markdown_features::all()
        .iter()
        .map(|feature| feature.contract.payloads.len())
        .sum();

    assert_eq!(metadata.len(), payloads);
    let commonmark = traq_markdown_grammar::presets::commonmark::parser();
    let traq = traq_markdown_grammar::presets::traq::v1::parser();
    let mut count = 0;

    for (file, parser, directory) in [
        (
            "commonmark-0.31.2.json",
            &commonmark,
            "../../../../../tests/fixtures",
        ),
        (
            "traq-v1-extensions.json",
            &traq,
            "../../../../../tests/fixtures/traq",
        ),
    ] {
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join(directory)
            .join(file);

        let cases: Vec<Value> = serde_json::from_slice(&std::fs::read(path).unwrap()).unwrap();

        for case in cases {
            let document = parser
                .parse(
                    case["markdown"]
                        .as_str()
                        .or_else(|| case["source"].as_str())
                        .unwrap(),
                )
                .unwrap();

            let bytes = traq_markdown_wire::binary::encode(&document, None, &[], true).unwrap();
            assert_eq!(
                traq_markdown_wire::binary::decode(&bytes).unwrap(),
                document
            );

            let json = nodes::codec().encode(&document).unwrap();

            assert_eq!(nodes::codec().decode(&json).unwrap(), document);
            let value: Value = serde_json::from_slice(&json).unwrap();
            let mut pending: Vec<_> = value["children"].as_array().unwrap().iter().collect();

            while let Some(node) = pending.pop() {
                assert!(metadata.contains_key(node["kind"].as_str().unwrap()));
                assert!(node["data"].is_object());
                assert!(node.get("name").is_none());

                if let Some(children) = node["children"].as_array() {
                    pending.extend(children);
                }
            }

            count += 1;
        }
    }

    assert_eq!(count, 673);
}

#[test]
fn native_semantic_validation_is_applied_at_both_codec_boundaries() {
    let document = MutableDocument {
        source: "x".into(),
        children: vec![MutableNode::leaf(
            Span { start: 0, end: 1 },
            Heading { level: 7 },
        )],
    };

    assert!(document.finish().is_err());

    let json = serde_json::json!({"source":"x", "children":[{
        "kind":Heading::wire_key(),"span":{"start":0,"end":1},"data":{"level":7}
    }]});

    assert!(
        nodes::codec()
            .decode(&serde_json::to_vec(&json).unwrap())
            .is_err()
    );

    let child = MutableNode::leaf(Span { start: 0, end: 1 }, Text { value: "x".into() });

    let document = MutableDocument {
        source: "x".into(),
        children: vec![MutableNode::new(
            Span { start: 0, end: 1 },
            Text { value: "x".into() },
            vec![child],
        )],
    };

    assert!(document.finish().is_err());
}
