use markdown_parser::grammar::SyntaxPlugin;
use markdown_parser::rules::inline::{InlineAction, InlineMatch, InlineRule, TextMatch, TextRule};
use markdown_parser::{AnyPayload, Node, Span};
use regex::Regex;

mod path;
mod recognize;
mod tld;

pub use tld::TldPattern;

#[derive(Debug, Clone, Copy)]
pub enum LinkForm {
    Autolink,
    Linkify,
}

#[derive(Debug, Clone, Copy)]
pub enum DestinationKind {
    Absolute,
    SchemeRelative,
    BareDomain,
    Email,
}

pub struct Destination {
    pub kind: DestinationKind,
    pub url: String,
}

/// Provide the link payload and its label node for the selected document schema.
pub type LinkFactory = fn(LinkForm, Destination, Span, String) -> (AnyPayload, Node);

fn inline_rule(make_link: LinkFactory) -> InlineRule {
    InlineRule::new(b"<hHfF/", move |input, budget| {
        if !input.tail().starts_with('<') {
            if input.inside_brackets
                || !["http://", "https://", "ftp://", "//"]
                    .iter()
                    .any(|prefix| {
                        input
                            .tail()
                            .get(..prefix.len())
                            .is_some_and(|value| value.eq_ignore_ascii_case(prefix))
                    })
            {
                return Ok(None);
            }

            let length = recognize::scan_len(input.tail());
            budget.spend(length)?;

            let Some(found) = recognize::bare_at(input.source.text(), input.position.get(), length)
            else {
                return Ok(None);
            };

            let range = input.source.range(found.start..found.end)?;
            let span = input.source.span_for(range.clone())?;
            let (payload, label) =
                make_link(LinkForm::Linkify, found.destination, span, found.label);

            return Ok(Some(InlineMatch {
                end: range.end,
                action: InlineAction::Node {
                    syntax: None,
                    payload,
                    children: vec![label],
                    inhibit_brackets: false,
                },
            }));
        }

        let start = input.position + 1;
        let mut end = start;
        let source = input.source.text();

        while end.get() < source.len() && source.as_bytes()[end.get()] != b'>' {
            budget.spend(1)?;

            if source.as_bytes()[end.get()] <= 32 || source.as_bytes()[end.get()] == b'<' {
                return Ok(None);
            }

            end += 1;
        }

        if end.get() == source.len() {
            return Ok(None);
        }

        let value = &source[start.get()..end.get()];

        let Some(destination) = recognize::destination(value) else {
            return Ok(None);
        };

        let span = input.source.span_for(start..end)?;
        let (payload, label) = make_link(LinkForm::Autolink, destination, span, value.into());

        Ok(Some(InlineMatch {
            end: end + 1,
            action: InlineAction::Node {
                syntax: input.source.syntax(
                    &[start..end],
                    &[
                        (
                            markdown_parser::syntax::MarkerKind::Open,
                            input.position..start,
                        ),
                        (markdown_parser::syntax::MarkerKind::Close, end..end + 1),
                    ],
                    budget,
                )?,
                payload,
                children: vec![label],
                inhibit_brackets: true,
            },
        }))
    })
    .named("linkify")
}

fn text_rule(make_link: LinkFactory, pattern: Regex) -> TextRule {
    TextRule::new(move |input, budget| {
        recognize::bare_urls(input.text(), &pattern, budget)?
            .into_iter()
            .filter(|found| !(input.after_decoded_text && found.start == 0))
            .map(|found| {
                let start = input.range.start + found.start;
                let end = input.range.start + found.end;
                let span = input.source.span_for(start..end)?;
                let (payload, label) =
                    make_link(LinkForm::Linkify, found.destination, span, found.label);

                Ok(TextMatch {
                    start,
                    end,
                    payload,
                    children: vec![label],
                })
            })
            .collect()
    })
    .named("linkify")
}

/// Linkifies scheme URLs, scheme-relative URLs and email addresses, and extends
/// angle autolinks with scheme-less domains. Profiles can enable bare domains by TLD.
pub struct Syntax {
    pub plugin: SyntaxPlugin,
    pub inline: InlineRule,
    pub text: TextRule,
}

impl Syntax {
    pub fn new(make_link: LinkFactory) -> Self {
        Self::with_bare_domains(make_link, &[])
    }

    pub fn with_bare_domains(make_link: LinkFactory, tlds: &[&str]) -> Self {
        Self::with_tld_pattern(make_link, TldPattern::from_tlds(tlds.iter().copied()))
    }

    pub fn with_tld_pattern(make_link: LinkFactory, tld_pattern: TldPattern) -> Self {
        let inline = inline_rule(make_link);
        let text = text_rule(
            make_link,
            recognize::bare_pattern(tld_pattern.into_regex_source().as_deref()),
        );

        let mut plugin = SyntaxPlugin::new(&markdown_extensions_contracts::declarations().linkify);
        plugin.add(&inline);
        plugin.add(&text);

        Self {
            plugin,
            inline,
            text,
        }
    }
}
