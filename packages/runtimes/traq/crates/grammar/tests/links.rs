use markdown_commonmark_contracts::{Image, Link, LinkDestinationKind, LinkForm};

use traq_markdown_grammar::presets;

#[test]
fn direct_and_reference_images_share_the_same_node_contract() {
    let parser = presets::traq::v1::parser();

    for source in [
        "![alt](https://trap.jp/a.png)",
        "![alt](https://example.com/a.png)",
        "![alt][image]\n\n[image]: https://example.com/a.png",
    ] {
        let document = parser.parse(source).unwrap();
        let paragraph = document.children().next().unwrap();

        assert_eq!(paragraph.children().count(), 1, "{source}");
        let image = paragraph
            .children()
            .next()
            .unwrap()
            .payload::<Image>()
            .unwrap();

        assert_eq!(image.label_source, "alt");
        assert!(image.destination.ends_with("/a.png"));
    }
}

#[test]
fn links_cannot_contain_other_links() {
    fn assert_no_nested_links(nodes: markdown_parser::Children<'_>, inside_link: bool) {
        for node in nodes {
            let is_link = node.payload::<Link>().is_some();

            assert!(!(inside_link && is_link), "{node:?}");
            assert_no_nested_links(node.children(), inside_link || is_link);
        }
    }

    let parser = presets::traq::v1::parser();

    for source in [
        "[<https://inner.example>](https://outer.example)",
        "[<a@example.com>](https://outer.example)",
        "[<trap.jp>](https://outer.example)",
        "[outer [inner](/inner)](/outer)",
    ] {
        let document = parser.parse_inline(source).unwrap();
        assert_no_nested_links(document.children(), false);

        assert!(
            document
                .children()
                .any(|node| node.payload::<Link>().is_some())
        );
    }
}

#[test]
fn images_remain_valid_inside_links_and_can_contain_autolink_labels() {
    let parser = presets::traq::v1::parser();
    let document = parser.parse_inline("[![alt](/image)](/page)").unwrap();
    let link = document.children().next().unwrap();

    assert_eq!(link.payload::<Link>().unwrap().destination.url, "/page");
    assert!(link.children().next().unwrap().payload::<Image>().is_some());

    let document = parser
        .parse_inline("![<https://example.com>](/image)")
        .unwrap();

    let image = document.children().next().unwrap();

    assert!(image.payload::<Image>().is_some());

    assert_eq!(
        image
            .children()
            .next()
            .unwrap()
            .payload::<Link>()
            .unwrap()
            .form,
        LinkForm::Autolink
    );
}

#[test]
fn destination_syntax_is_independent_of_rendering_policy() {
    let parser = presets::traq::v1::parser();

    for destination in [
        "javascript:alert",
        "vbscript:alert",
        "file:///a",
        "data:text/plain,hello",
        "data:image/png;base64,AA==",
    ] {
        for source in [
            format!("[x]({destination})"),
            format!("<{}>", destination),
            format!("[x][r]\n\n[r]: {destination}"),
        ] {
            let document = parser.parse(&source).unwrap();
            let link = document
                .children()
                .next()
                .unwrap()
                .children()
                .next()
                .unwrap()
                .payload::<Link>()
                .unwrap();

            assert_eq!(link.destination.url, destination, "{source}");
        }

        let document = parser
            .parse_inline(&format!("![x]({destination})"))
            .unwrap();

        assert_eq!(
            document
                .children()
                .next()
                .unwrap()
                .payload::<Image>()
                .unwrap()
                .destination,
            destination
        );
    }
}

#[test]
fn destinations_are_encoded_without_losing_source_notation() {
    let parser = presets::traq::v1::parser();

    for source in [
        "[x](<https://example.com/日本>)",
        "<https://example.com/日本>",
        "<example.com/日本>",
    ] {
        let document = parser.parse_inline(source).unwrap();

        assert_eq!(document.source(), source);

        assert_eq!(
            document
                .children()
                .next()
                .unwrap()
                .payload::<Link>()
                .unwrap()
                .destination
                .url,
            "https://example.com/%E6%97%A5%E6%9C%AC"
        );
    }
}

#[test]
fn scheme_less_angle_links_are_a_traq_extension() {
    let source = "<trap.jp> <README.md> <//trap.jp>";
    let commonmark = presets::commonmark::parser().parse_inline(source).unwrap();

    assert!(
        commonmark
            .children()
            .all(|node| node.payload::<Link>().is_none())
    );

    let traq = presets::traq::v1::parser().parse_inline(source).unwrap();

    let links: Vec<_> = traq
        .children()
        .filter_map(|node| node.payload::<Link>())
        .collect();

    assert_eq!(
        links
            .iter()
            .map(|link| link.destination.url.as_str())
            .collect::<Vec<_>>(),
        ["https://trap.jp", "https://readme.md", "https://trap.jp"]
    );

    assert!(links.iter().all(|link| link.form == LinkForm::Autolink));
}

#[test]
fn bare_scheme_urls_are_an_opt_in_traq_extension() {
    let source = "https://trap.jp http://localhost:3000 ftp://trap.jp info@trap.jp //trap.jp";
    let commonmark = presets::commonmark::parser().parse_inline(source).unwrap();

    assert!(
        commonmark
            .children()
            .all(|node| node.payload::<Link>().is_none())
    );

    let traq = presets::traq::v1::parser().parse_inline(source).unwrap();

    let links: Vec<_> = traq
        .children()
        .filter_map(|node| node.payload::<Link>())
        .collect();

    assert_eq!(links.len(), 5);
    assert!(links.iter().all(|link| link.form == LinkForm::Linkify));
}

#[test]
fn malformed_unicode_hosts_do_not_panic_or_lose_ports() {
    let parser = presets::traq::v1::parser();

    for (destination, encoded) in [
        ("http://😀!:80/path", "http://%F0%9F%98%80!:80/path"),
        ("http://abc.!é:80/path", "http://abc.!%C3%A9:80/path"),
    ] {
        let source = format!("[x]({destination})");
        let document = parser.parse_inline(&source).unwrap();

        assert_eq!(document.source(), source);

        assert_eq!(
            document
                .children()
                .next()
                .unwrap()
                .payload::<Link>()
                .unwrap()
                .destination
                .url,
            encoded
        );
    }
}

#[test]
fn destination_kind_tracks_the_url_independently_of_link_form() {
    use LinkDestinationKind::{Absolute, BareDomain, Email, Relative, SchemeRelative};
    use LinkForm::{Autolink, Explicit, Linkify};

    let parser = presets::traq::v1::parser();

    for (source, form, kind, url) in [
        ("https://trap.jp", Linkify, Absolute, "https://trap.jp"),
        ("trap.jp", Linkify, BareDomain, "https://trap.jp"),
        ("//trap.jp", Linkify, SchemeRelative, "https://trap.jp"),
        ("<trap.jp>", Autolink, BareDomain, "https://trap.jp"),
        ("<//trap.jp>", Autolink, SchemeRelative, "https://trap.jp"),
        ("info@trap.jp", Linkify, Email, "mailto:info@trap.jp"),
        ("<info@trap.jp>", Autolink, Email, "mailto:info@trap.jp"),
        (
            "<mailto:info@trap.jp>",
            Autolink,
            Absolute,
            "mailto:info@trap.jp",
        ),
        ("[trap](trap.jp)", Explicit, Relative, "trap.jp"),
        ("[trap](//trap.jp)", Explicit, SchemeRelative, "//trap.jp"),
        (
            "[trap][ref]\n\n[ref]: //trap.jp",
            Explicit,
            SchemeRelative,
            "//trap.jp",
        ),
    ] {
        let document = parser.parse(source).unwrap();
        let link = document
            .children()
            .next()
            .unwrap()
            .children()
            .next()
            .unwrap()
            .payload::<Link>()
            .unwrap();

        assert_eq!(link.form, form, "{source}");
        assert_eq!(link.destination.kind, kind, "{source}");
        assert_eq!(link.destination.url, url, "{source}");
    }
}
