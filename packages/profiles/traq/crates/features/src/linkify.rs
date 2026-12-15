//! traQ V1 link recognition and the TLD policy for bare domains.
use std::sync::LazyLock;

use markdown_commonmark_contracts::{Link, LinkDestination, LinkDestinationKind, LinkForm, Text};
use markdown_extensions_syntax::linkify::{
    Destination, DestinationKind, LinkForm as RecognizedForm, Syntax,
};
use markdown_parser::{AnyPayload, Node, Span};

// Accept both the Unicode and DNS spellings of .みんな.
const BARE_DOMAIN_TLDS: &str = "
    academy agency ai app ar asia at au aws be bg bio biz blog br brother
    ca canon ch cl cloud cn co com community coop cz
    de design dev digital dk edu ee epson es eu events fi fm fr fyi
    games ge gg gl global gmo google gov gr group guide hk honda host hr ht hu
    id ie il im in info io is it jp ke kr kyoto kz
    la land li link live lt lu lv ly me media microsoft mobi moe ms museum mx my
    nagoya net network new news ng nhk nl no ntt nu nz
    okinawa one online org osaka panasonic pe ph pk press pro pt
    ro ru sa se sg sharp shop show si site sk social softbank space store studio
    team tech th to tokyo tools top toyota tr tv tw ua uk us
    vc vn wiki world ws xn--q9jyb4c xxx xyz yokohama za zone みんな
";

pub fn syntax() -> &'static markdown_extensions_syntax::linkify::Syntax {
    static SYNTAX: LazyLock<Syntax> = LazyLock::new(|| {
        let tlds = BARE_DOMAIN_TLDS
            .split_ascii_whitespace()
            .collect::<Vec<_>>();
        Syntax::with_bare_domains(make_link, &tlds)
    });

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
