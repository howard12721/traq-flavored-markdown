use super::path::path_end;
use super::{Destination, DestinationKind};
use markdown_parser::{ParseError, rules::Budget};
use markdown_syntax::url::{encode, label};
use regex::Regex;
use std::{cmp::Reverse, sync::LazyLock};

const DOMAIN_LABEL: &str =
    r"[^\p{P}\p{Z}\p{C}<>｜](?:(?:[^\p{P}\p{Z}\p{C}<>｜]|-)*[^\p{P}\p{Z}\p{C}<>｜])?";

pub(super) struct Match {
    pub start: usize,
    pub end: usize,
    pub destination: Destination,
    pub label: String,
}

pub(super) fn bare_pattern(tlds: &[&str]) -> Regex {
    let host = format!(r"{DOMAIN_LABEL}(?:\.{DOMAIN_LABEL})*");
    let local = r"[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}";
    let mail_host = r"[a-z0-9](?:[a-z0-9-]*[a-z0-9])?";
    let mut pattern = format!(
        r"(?i)(?:(?:https?|ftp)://|(?P<relative>//))(?:[^\s@/\[\]()<>]{{1,50}}@)?(?P<host>{host}|\[[0-9a-f:.]+\])(?P<port>:[0-9]{{1,5}})?|(?P<mail>mailto:)?(?P<email>{local}@(?P<email_host>{mail_host}(?:\.{mail_host})+))"
    );

    if !tlds.is_empty() {
        let mut tlds = tlds
            .iter()
            .map(|tld| regex::escape(tld))
            .collect::<Vec<_>>();
        // Match .com before .co when both describe valid domain endings.
        tlds.sort_unstable_by_key(|tld| Reverse(tld.len()));
        let tlds = tlds.join("|");

        pattern.push_str(&format!(
            r"|(?P<bare_host>{host}\.(?-u:{tlds}))(?P<bare_port>:[0-9]{{1,5}})?"
        ));
    }

    Regex::new(&pattern).expect("valid linkify pattern")
}

pub(super) fn scan_len(tail: &str) -> usize {
    // Reject comment-like prefixes before scanning a potentially long path.
    if let Some(relative) = tail.strip_prefix("//") {
        let authority = relative
            .split(|ch: char| ch.is_whitespace() || ch.is_control() || "/?#".contains(ch))
            .next()
            .unwrap_or_default();
        if !authority.contains('.') && !authority.contains('[') {
            return 0;
        }
    }

    // Bound the initial scan at unmatched closing parentheses too, so adjacent
    // parenthesized URLs never rescan the full remaining line. Charge the
    // complete lookahead for unclosed openers before path validation rolls back.
    let mut parentheses = 0usize;

    for (position, ch) in tail.char_indices() {
        if ch.is_whitespace() || ch.is_control() || ch == ')' && parentheses == 0 {
            return position;
        }

        if ch == '(' {
            parentheses += 1;
        } else if ch == ')' {
            parentheses -= 1;
        }
    }

    tail.len()
}

pub(super) fn bare_at(text: &str, position: usize, length: usize) -> Option<Match> {
    static PATTERN: LazyLock<Regex> = LazyLock::new(|| bare_pattern(&[]));

    let candidate = PATTERN.captures(&text[position..position + length])?;
    if candidate.get(0)?.start() != 0 {
        return None;
    }

    bare_match(text, candidate, position)
}

pub(super) fn bare_urls(
    text: &str,
    pattern: &Regex,
    budget: &mut Budget,
) -> Result<Vec<Match>, ParseError> {
    let mut occupied = 0;
    let mut matches = vec![];

    for candidate in pattern.captures_iter(text) {
        let authority = candidate.get_match();
        if authority.start() < occupied {
            continue;
        }

        if let Some(found) = bare_match(text, candidate, 0) {
            // Text-rule fallback needs the same lookahead accounting as the
            // inline rule, including portions discarded by unclosed brackets.
            let lookahead = if text[authority.end()..].starts_with(['/', '?', '#']) {
                scan_len(&text[found.start..])
            } else {
                authority.len()
            };

            budget.spend(lookahead)?;
            occupied = found.end;
            matches.push(found);
        }
    }

    Ok(matches)
}

fn bare_match(text: &str, candidate: regex::Captures<'_>, offset: usize) -> Option<Match> {
    let matched = candidate.get(0)?;
    let start = offset + matched.start();
    let email = candidate.name("email").is_some();
    let relative = candidate.name("relative").is_some();
    let bare_host = candidate.name("bare_host");

    // Case-insensitive regex matching also accepts Unicode aliases of ASCII
    // letters. Bare email syntax uses the ASCII CommonMark character set.
    if email && !candidate.name("email")?.as_str().is_ascii() {
        return None;
    }

    if text[..start].chars().next_back().is_some_and(|ch| {
        ch.is_ascii_alphanumeric()
            || if email {
                ".!#$%&'*+/=?^_`{|}~-@".contains(ch)
            } else if relative {
                "+-/:;.&\\".contains(ch)
            } else if bare_host.is_some() {
                ".-+_@/:<\\".contains(ch)
            } else {
                matches!(ch, '+' | '[')
            }
    }) {
        return None;
    }

    let host = candidate
        .name("host")
        .or_else(|| candidate.name("email_host"))
        .or(bare_host)?
        .as_str();
    if relative && !host.contains('.') && !host.starts_with('[') {
        return None;
    }

    if host.starts_with('[') {
        host[1..host.len() - 1].parse::<std::net::Ipv6Addr>().ok()?;
    }

    if host.split('.').any(|part| part.encode_utf16().count() > 63) {
        return None;
    }

    let port = candidate
        .name("port")
        .or_else(|| candidate.name("bare_port"));

    if let Some(port) = port {
        port.as_str()[1..].parse::<u16>().ok()?;
    }

    let end = offset + matched.end();

    static TERMINATOR: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"^(?:[\p{P}\p{Z}\p{C}<>｜]|$)").expect("valid regular expression")
    });

    let prose_after_port =
        port.is_some() && text[end..].chars().next().is_some_and(|ch| !ch.is_ascii());
    if (!TERMINATOR.is_match(&text[end..]) && !prose_after_port)
        || text[end..].starts_with(['-', '_'])
        || bare_host.is_some() && text[end..].starts_with('@')
        || text[end..].strip_prefix('.').is_some_and(|tail| {
            let tail = tail.trim_start_matches('.');
            tail.starts_with('-') || !TERMINATOR.is_match(tail)
        })
    {
        return None;
    }

    let end = if email { end } else { path_end(text, end) };
    let raw = &text[start..end];

    let (kind, url) = if relative {
        let host_start = offset + candidate.name("host")?.start();

        (
            DestinationKind::SchemeRelative,
            encode(&format!(
                "https:{}{}{}",
                &text[start..host_start],
                host.to_ascii_lowercase(),
                &text[host_start + host.len()..end]
            )),
        )
    } else if bare_host.is_some() {
        (
            DestinationKind::BareDomain,
            https_destination(host, &text[start + host.len()..end]),
        )
    } else if email && candidate.name("mail").is_none() {
        (DestinationKind::Email, encode(&format!("mailto:{raw}")))
    } else {
        (DestinationKind::Absolute, encode(raw))
    };

    Some(Match {
        start,
        end,
        destination: Destination { kind, url },
        label: if email || bare_host.is_some() {
            raw.into()
        } else {
            label(raw)
        },
    })
}

pub(super) fn destination(value: &str) -> Option<Destination> {
    static AUTHORITY: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(&format!(
            r"^(?P<host>{DOMAIN_LABEL}(?:\.{DOMAIN_LABEL})+)(?::(?P<port>[0-9]{{1,5}}))?$"
        ))
        .expect("valid angle-domain authority pattern")
    });

    let (kind, value) = match value.strip_prefix("//") {
        Some(value) => (DestinationKind::SchemeRelative, value),
        None => (DestinationKind::BareDomain, value),
    };
    let authority_end = value.find(['/', '?', '#']).unwrap_or(value.len());
    let authority = &value[..authority_end];
    let matched = AUTHORITY.captures(authority)?;
    let host = matched.name("host")?.as_str();
    if host.split('.').any(|part| part.encode_utf16().count() > 63) {
        return None;
    }

    if let Some(port) = matched.name("port") {
        port.as_str().parse::<u16>().ok()?;
    }

    Some(Destination {
        kind,
        url: https_destination(host, &value[host.len()..]),
    })
}

fn https_destination(host: &str, suffix: &str) -> String {
    encode(&format!("https://{}{suffix}", host.to_ascii_lowercase()))
}
