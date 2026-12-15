//! traQ V1 link recognition.
use std::sync::LazyLock;

use markdown_commonmark_contracts::{Link, LinkDestination, LinkDestinationKind, LinkForm, Text};
use markdown_extensions_syntax::linkify::{
    Destination, DestinationKind, LinkForm as RecognizedForm, Syntax, TldPattern,
};
use markdown_parser::{AnyPayload, Node, Span};

pub fn syntax() -> &'static markdown_extensions_syntax::linkify::Syntax {
    static SYNTAX: LazyLock<Syntax> =
        LazyLock::new(|| Syntax::with_tld_pattern(make_link, TldPattern::default()));

    &SYNTAX
}

fn make_link(
    form: RecognizedForm,
    destination: Destination,
    span: Span,
    label: String,
) -> (AnyPayload, Node) {
    let form = match form {
        RecognizedForm::Autolink => LinkForm::Autolink,
        RecognizedForm::Linkify => LinkForm::Linkify,
    };

    let kind = match destination.kind {
        DestinationKind::Absolute => LinkDestinationKind::Absolute,
        DestinationKind::SchemeRelative => LinkDestinationKind::SchemeRelative,
        DestinationKind::BareDomain => LinkDestinationKind::BareDomain,
        DestinationKind::Email => LinkDestinationKind::Email,
    };

    (
        AnyPayload::new(Link {
            destination: LinkDestination {
                kind,
                url: destination.url,
            },
            title: None,
            form,
        }),
        Node::leaf(span, Text { value: label }),
    )
}
