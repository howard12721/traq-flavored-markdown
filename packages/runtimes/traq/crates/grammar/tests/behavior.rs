use markdown_commonmark_contracts::Link;

use markdown_parser::ParseError;
use markdown_parser::ParseLimits;
use markdown_parser::ValidationLimits;
use markdown_traq_contracts::{Stamp, StampKind};
use traq_markdown_grammar::presets;

fn has_link(nodes: markdown_parser::Children<'_>) -> bool {
    nodes
        .into_iter()
        .any(|node| node.payload::<Link>().is_some() || has_link(node.children()))
}

#[test]
fn stamp_parser_distinguishes_complete_colors_from_named_stamps() {
    let parser = presets::traq::v1::parser();

    for (source, expected) in [
        (
            ":foo0x123456:",
            StampKind::Normal {
                name: "foo0x123456".into(),
            },
        ),
        (
            ":0x1234567:",
            StampKind::Normal {
                name: "0x1234567".into(),
            },
        ),
        (":0x123456:", StampKind::HexColor { rgb: 0x123456 }),
    ] {
        let document = parser.parse_inline(source).unwrap();

        assert_eq!(document.children().count(), 1, "{source}");

        assert_eq!(
            document
                .children()
                .next()
                .unwrap()
                .payload::<Stamp>()
                .unwrap()
                .kind,
            expected
        );
    }

    let document = parser.parse_inline(":foohsl(0, 20%, 30%):").unwrap();

    assert!(
        document
            .children()
            .all(|node| node.payload::<Stamp>().is_none())
    );
}

#[test]
fn parser_and_dispatch_can_be_shared_without_leaking_references() {
    let parser = presets::traq::v1::parser();

    std::thread::scope(|scope| {
        for _ in 0..4 {
            scope.spawn(|| {
                for _ in 0..10 {
                    assert!(has_link(
                        parser.parse("[a][r]\n\n[r]: /here").unwrap().children()
                    ));

                    assert!(!has_link(parser.parse("[a][r]").unwrap().children()));
                }
            });
        }
    });
}

#[test]
fn limits_cover_multibyte_input_and_nested_results() {
    for (source, limits, resource) in [
        (
            "日本",
            ParseLimits {
                document: ValidationLimits {
                    source_bytes: 5,
                    ..ValidationLimits::default()
                },
                ..ParseLimits::default()
            },
            "source_bytes",
        ),
        (
            "**a *b***",
            ParseLimits {
                document: ValidationLimits {
                    depth: 2,
                    ..ValidationLimits::default()
                },
                ..ParseLimits::default()
            },
            "depth",
        ),
        (
            "*a* *b*",
            ParseLimits {
                document: ValidationLimits {
                    nodes: 2,
                    ..ValidationLimits::default()
                },
                ..ParseLimits::default()
            },
            "nodes",
        ),
    ] {
        assert!(
            matches!(presets::traq::v1::parser().with_limits(limits).parse(source),
            Err(ParseError::ResourceLimit { resource: actual, .. }) if actual.as_str() == resource)
        );
    }
}

#[test]
fn syntax_and_rendering_policy_are_separate() {
    let source = "[x](javascript:alert) <file:///a>";

    for parser in [presets::commonmark::parser(), presets::traq::v1::parser()] {
        let document = parser.parse_inline(source).unwrap();

        let destinations: Vec<_> = document
            .children()
            .filter_map(|node| node.payload::<Link>())
            .map(|link| link.destination.url.as_str())
            .collect();

        assert_eq!(destinations, ["javascript:alert", "file:///a"]);
    }
}

#[test]
fn intermediate_tokens_syntax_nesting_and_final_tree_limits_are_independent() {
    for (source, limits, resource) in [
        (
            "**a**",
            ParseLimits {
                tokens: 1,
                ..ParseLimits::default()
            },
            "tokens",
        ),
        (
            "[a](/url)",
            ParseLimits {
                nesting: 0,
                ..ParseLimits::default()
            },
            "nesting",
        ),
        (
            "*a*",
            ParseLimits {
                document: ValidationLimits {
                    depth: 1,
                    ..ValidationLimits::default()
                },
                ..ParseLimits::default()
            },
            "depth",
        ),
        (
            "a *b*",
            ParseLimits {
                document: ValidationLimits {
                    nodes: 1,
                    ..ValidationLimits::default()
                },
                ..ParseLimits::default()
            },
            "nodes",
        ),
    ] {
        let result = presets::traq::v1::parser()
            .with_limits(limits)
            .parse_inline(source);

        assert!(
            matches!(result, Err(ParseError::ResourceLimit { resource: actual, .. }) if actual.as_str() == resource),
            "{source}: {resource}"
        );
    }

    assert!(
        presets::traq::v1::parser()
            .with_limits(ParseLimits {
                nesting: 0,
                document: ValidationLimits {
                    nodes: 1,
                    ..ValidationLimits::default()
                },
                ..ParseLimits::default()
            })
            .parse_inline("ordinary text")
            .is_ok()
    );
}
