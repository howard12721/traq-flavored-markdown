use traq_markdown_grammar::Document;
use traq_markdown_grammar::MutableDocument;
use traq_markdown_grammar::bindings;
use traq_markdown_processing::extraction::{Extractor, ExtractorOptions};

fn parse(source: &str) -> Document {
    bindings::parser("traq.v1").unwrap().parse(source).unwrap()
}

#[test]
fn extractor_consumes_ast_and_preserves_message_metadata() {
    let extractor = Extractor::new(ExtractorOptions {
        origin: "https://q.example.test".into(),
    })
    .unwrap();

    let id = "00000000-0000-0000-0000-000000000001";
    let user = format!(r#"!{{"type":"user","id":"{id}","raw":"@alice"}}"#);
    let file = format!(r#"!{{"type":"file","id":"{id}"}}"#);
    let citation = format!(r#"!{{"type":"message","id":"{id}"}}"#);

    let source =
        format!("**{user}**\n{file} !!{citation}!!\n<https://q.example.test/files/{id}>\n");

    let document = parse(&source);
    let result = extractor.extract(&document).unwrap();

    assert_eq!(result.references.mentions, [id]);
    assert_eq!(result.attachments, [id, id]);
    assert_eq!(result.citations, [id]);
    assert!(result.message_text.contains("**@alice**"));
    assert!(result.message_text.contains("!![引用メッセージ]!!"));
    assert_eq!(extractor.extract(&document).unwrap(), result);
    assert_eq!(document.source(), source);
}

#[test]
fn extractor_uses_supplied_ast_regardless_of_grammar() {
    let extractor = Extractor::new(ExtractorOptions::default()).unwrap();
    let source = r#"!{"type":"user","id":"00000000-0000-0000-0000-000000000001","raw":"@alice"}"#;

    let common = bindings::parser("commonmark")
        .unwrap()
        .parse(source)
        .unwrap();

    let traq = parse(source);

    assert!(
        extractor
            .extract(&common)
            .unwrap()
            .references
            .mentions
            .is_empty()
    );

    assert_eq!(
        extractor.extract(&traq).unwrap().references.mentions.len(),
        1
    );

    assert!(
        extractor
            .extract(&common)
            .unwrap()
            .references
            .mentions
            .is_empty()
    );
}

#[test]
fn invalid_ast_and_oversized_configuration_are_rejected() {
    assert!(
        Extractor::new(ExtractorOptions {
            origin: "x".repeat(2049)
        })
        .is_err()
    );

    let extractor = Extractor::new(ExtractorOptions::default()).unwrap();
    let mut invalid = parse("text").into_mutable();
    invalid.children[0].span.end += 1;

    assert!(extractor.extract(&invalid).is_err());

    assert_eq!(
        extractor.extract(&parse("**after**")).unwrap().message_text,
        "**after**"
    );
}

#[test]
fn source_edit_consumers_require_a_canonical_ast() {
    use traq_markdown_processing::presets::traq::{embedding, message};
    let parser = bindings::parser("traq.v1").unwrap();

    let user = |name: &str| {
        format!(r#"!{{"type":"user","id":"00000000-0000-0000-0000-000000000001","raw":"@{name}"}}"#)
    };

    let original = parser
        .parse_inline(&format!("{} {}", user("alice"), user("bob")))
        .unwrap();

    let extractor = Extractor::new(ExtractorOptions::default()).unwrap();

    let mut reordered = original.clone().into_mutable();
    reordered.children.reverse();
    let mut duplicated = original.clone().into_mutable();
    duplicated
        .children
        .extend(original.clone().into_mutable().children);
    let mut crossing = original.clone().into_mutable();
    crossing.children.last_mut().unwrap().span.start =
        original.children().next().unwrap().span().end - 1;

    for document in [reordered, duplicated, crossing] {
        assert_eq!(
            embedding::plan(&document).unwrap_err().code(),
            "invalid_node"
        );
        assert_eq!(
            embedding::unembed(&document).unwrap_err().code(),
            "invalid_node"
        );

        assert_eq!(
            message::Extractor::new("")
                .unwrap()
                .extract(&document)
                .unwrap_err()
                .code(),
            "invalid_node"
        );

        assert_eq!(
            extractor.extract(&document).unwrap_err().code(),
            "invalid_node"
        );
    }

    assert_eq!(
        extractor.extract(&original).unwrap().message_text,
        "@alice @bob"
    );

    let mentions = parser.parse_inline("@alice **@bob**").unwrap();
    let expected = embedding::plan(&mentions).unwrap();

    assert_eq!(embedding::plan(&mentions).unwrap(), expected);
}

#[test]
fn aggregate_extraction_validates_each_node_once() {
    use markdown_ast::{Node, NodeData, NodeRole, Span};

    use std::sync::{
        Arc,
        atomic::{AtomicUsize, Ordering},
    };

    #[derive(Clone, Debug)]
    struct Counted(Arc<AtomicUsize>);

    impl PartialEq for Counted {
        fn eq(&self, other: &Self) -> bool {
            Arc::ptr_eq(&self.0, &other.0)
        }
    }

    impl NodeData for Counted {
        fn structure() -> &'static markdown_ast::NodeStructure {
            static STRUCTURE: markdown_ast::NodeStructure = markdown_ast::NodeStructure {
                role: NodeRole::Opaque,
                children: markdown_ast::ChildStructure::Any,
            };

            &STRUCTURE
        }

        fn payload_bytes(&self) -> usize {
            0
        }

        fn validate_payload(&self, _: &[Node]) -> Result<(), markdown_ast::PayloadError> {
            let valid = {
                self.0.fetch_add(1, Ordering::Relaxed);
                true
            };

            if valid {
                Ok(())
            } else {
                Err(markdown_ast::PayloadError::new("custom payload invariant"))
            }
        }
    }

    let calls = Arc::new(AtomicUsize::new(0));

    let mut document = MutableDocument {
        source: String::new(),
        children: vec![Node::leaf(
            Span { start: 0, end: 0 },
            Counted(calls.clone()),
        )],
    };

    let extractor = Extractor::new(ExtractorOptions::default()).unwrap();
    extractor.extract(&document).unwrap();

    assert_eq!(calls.load(Ordering::Relaxed), 1);
    // Validation belongs to each call, never to a mutable AST's identity.
    document.children[0].span.end = 1;

    assert!(extractor.extract(&document).is_err());
}

#[test]
fn aggregate_analysis_matches_the_standalone_policies() {
    use markdown_extractor::Extractor as ReferenceExtractor;
    use traq_markdown_processing::presets::traq::{message, references};

    let origin = "https://q.example.test";
    let id = "00000000-0000-0000-0000-000000000001";
    let user = format!(r#"!{{"type":"user","id":"{id}","raw":"@alice"}}"#);
    let file = format!(r#"!{{"type":"file","id":"{id}"}}"#);
    let parser = bindings::parser("traq.v1").unwrap();

    let aggregate = Extractor::new(ExtractorOptions {
        origin: origin.into(),
    })
    .unwrap();

    let reference = ReferenceExtractor::new(&references::preset().unwrap());
    let message = message::Extractor::new(origin).unwrap();

    for source in [
        format!("{user} {file} https://q.example.test/files/{id}"),
        format!("@alice [@bob]({origin}/messages/{id}) ![@carol](/image) #general"),
        format!("!!{user}!! `{file}`\n\n> @someone"),
    ] {
        let document = parser.parse(&source).unwrap();
        let result = aggregate.extract(&document).unwrap();
        let standalone_message = message.extract(&document).unwrap();

        assert_eq!(
            result.references,
            reference.extract(&document).unwrap(),
            "{source}"
        );

        assert_eq!(
            result.message_text, standalone_message.source_text,
            "{source}"
        );

        assert_eq!(
            result.attachments, standalone_message.attachments,
            "{source}"
        );

        assert_eq!(result.citations, standalone_message.citations, "{source}");
    }
}

#[test]
fn custom_parser_limits_flow_through_validated_consumers() {
    use markdown_ast::{ValidationError, ValidationLimits};
    use traq_markdown_grammar::ParseLimits;
    use traq_markdown_processing::presets::traq::{embedding, message};
    use traq_markdown_processing::rendering::{PlainTextOptions, PlainTextRenderer};

    let source = "x".repeat(ValidationLimits::default().source_bytes + 1);

    let document_limits = ValidationLimits {
        source_bytes: source.len(),
        ..ValidationLimits::default()
    };

    let parser = bindings::parser("traq.v1")
        .unwrap()
        .with_limits(ParseLimits {
            document: document_limits,
            ..ParseLimits::default()
        });

    let document = parser.parse(&source).unwrap();

    assert!(matches!(
        document.check_limits(ValidationLimits::default()),
        Err(ValidationError {
            kind: markdown_ast::ValidationErrorKind::SourceBytes,
            ..
        })
    ));

    let validated = document.as_view();

    let renderer = PlainTextRenderer::new(PlainTextOptions::default()).unwrap();
    let extractor = Extractor::new(ExtractorOptions::default()).unwrap();

    assert_eq!(renderer.render(validated).unwrap(), source);
    assert_eq!(extractor.extract(validated).unwrap().message_text, source);

    assert_eq!(
        message::Extractor::new("")
            .unwrap()
            .extract(validated)
            .unwrap()
            .source_text,
        source
    );

    assert_eq!(embedding::unembed(validated).unwrap(), source);
}

#[test]
fn native_reference_payload_is_bounded_before_extraction() {
    use markdown_ast::{Node, Span, ValidationLimits};
    use markdown_traq_contracts::{Reference, ReferenceKind};
    use traq_markdown_processing::presets::traq::{embedding, message};

    let document = MutableDocument {
        source: String::new(),
        children: vec![Node::leaf(
            Span { start: 0, end: 0 },
            Reference {
                kind: ReferenceKind::User,
                id: String::new().into(),
                label: "x".repeat(ValidationLimits::default().payload_bytes + 1),
            },
        )],
    };

    let extractor = Extractor::new(ExtractorOptions::default()).unwrap();

    assert_eq!(
        extractor.extract(&document).unwrap_err().code(),
        "resource_limit"
    );

    assert_eq!(
        message::Extractor::new("")
            .unwrap()
            .extract(&document)
            .unwrap_err()
            .code(),
        "resource_limit"
    );

    assert_eq!(
        embedding::plan(&document).unwrap_err().code(),
        "resource_limit"
    );
}
