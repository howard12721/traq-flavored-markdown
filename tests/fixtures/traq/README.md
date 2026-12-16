# Public test fixtures

- `traq-v1-commonmark.json`: fixed block and inline AST expectations for those
  inputs under the traQ V1 preset, captured on 2026-09-06 from the implementation
  previously checked against the prototype. This adaptation of the examples is
  also provided under CC BY-SA 4.0. It is a compatibility oracle, not the
  CommonMark HTML oracle.
- `traq-v1-extensions.json`: 21 synthetic inputs covering traQ and generic
  extensions, their opaque code contexts, malformed syntax, tabs and Unicode.

These fixtures contain no production messages. They allow tests to run without
the prototype, an application checkout, private corpora, or network access.
Expected ASTs are checked in as readable JSON. Changes to the accepted syntax
must be reviewed together with the fixture diff; ordinary builds never regenerate
expectations from the parser under test.

On 2026-09-08 the fixed AST expectations were mechanically converted to the
current structure: payload fields moved into `data`, and legacy kind/name pairs became
generated type keys. Source, payload values, spans, children and parse errors
were preserved. The new parser was compared against these converted snapshots;
it was not used to generate replacement expectations.

- `processing-plain-text.json`: 787 frozen plain-text expectations imported
  mechanically on 2026-09-08 from the previous shared-backend prototype: 60
  synthetic cases and 727 public compatibility cases, including 652 CommonMark
  inputs and Markdown/traQ regressions. Only names, input and
  existing plain-text expectations were copied; the new pipeline did not
  regenerate them. CommonMark-derived cases remain CC BY-SA 4.0 under the
  [root fixture attribution](../README.md). Other algorithm/fixture attribution is recorded in
  [the SDK notices](../../../packages/sdk/THIRD_PARTY_NOTICES.md). The origin for these expectations is
  `https://q.example.test`. Native Rust, Go, TypeScript, and Kotlin run this corpus.

On 2026-10-04, the unreleased traQ V1 grammar adopted CommonMark image parsing.
Reviewed AST changes cover CommonMark examples 517, 520, 531, 572, 574, 575,
578, 579, 580, and 581, plus the synthetic `images` case. Images now retain
their destination, title, label source, and children as image nodes; enclosing
links follow the CommonMark bracket rules. The corresponding plain-text
expectations (`public-517` through the listed examples, and `public-668`) render
image labels through the existing image handler. Inputs and all unrelated
expectations were retained. Empty quotes and URL presentation policy are tested
separately by focused grammar and renderer tests.

The same 2026-10-04 contract revision mechanically migrated list and table
payloads from those frozen expectations. List marker spelling was read from the
existing items and moved to the list's tagged `kind`; table alignment was read
from the existing cells and moved to the table, with the first row becoming
`generic.table_header_row`. Redundant item, row, and cell fields were removed.
This changed 80 CommonMark records and two extension records: 106 lists, 157
list items, one table, two rows, and four cells. The independently transformed
expectations matched the revised parser in both modes, with no other AST
differences and all 787 plain-text expectations unchanged. Sources, spans, and
child order were preserved.

On 2026-10-23, the unreleased code-block payload made `info` a semantic string:
CommonMark backslash escapes and character references are decoded while parsing,
so every renderer sees the same language name. The two block expectations for
CommonMark examples 24 and 34 were reviewed against the independent specification
HTML (`language-foo+bar` and `language-föö`) in the root fixture and edited by hand.
Source text, spans, literal code, inline-mode expectations, and every other
expectation are unchanged. No parser output was used to regenerate this fixture.

On 2026-10-24, the unreleased wire contract adopted plugin-owned
`extensions.*` kind names and camelCase payload fields. Existing kind strings
were mechanically renamed from `generic.*`, and `label_source` keys became
`labelSource`. Source text, spans, payload values, child order, parse failures,
and all 787 plain-text expectations were preserved. This migration did not use
parser output to generate expected trees.

On 2026-10-26, the unreleased traQ V1 grammar stopped linkifying bare domains,
URLs, and email addresses. Reviewed AST edits cover CommonMark examples 602,
608, 611, and 612 and the synthetic `text links` and `link punctuation` cases:
their former bare links become text, with adjacent text nodes merged.
CommonMark example 610 now exercises the opt-in scheme-less angle autolink
extension, targeting `https://foo.bar.baz` with the label `foo.bar.baz`.
The CommonMark preset and the independent specification fixture are unchanged.
The eight plain-text edits retain literal bare resource URLs and percent
escapes (`bare-file`, `bare-message`, `query-file`, `public-676`, `public-688`,
`public-699`), mask the full bare URL in `spoiler-file`, and remove the angle
delimiters from the new autolink in `public-610`. These expectations were
derived from the reviewed input and link policy, not regenerated from parser
output. All fixture sources and unrelated expectations were retained.

On 2026-10-29, bare HTTP(S), FTP, and email links were enabled again. The historical
expectations for CommonMark examples 602, 608, 611, and 612 and the synthetic
`link punctuation` case were restored. The `text links` case restores only the
explicit HTTPS URL and email address, retaining the bare domain as text.
The seven plain-text expectations for `bare-file`, `bare-message`, `query-file`,
`spoiler-file`, `public-676`, `public-688`, and `public-699` were restored from
the earlier frozen fixtures. Sources and unrelated expectations, including
scheme-less angle links, were preserved. No parser
output was used to regenerate expectations.

On 2026-11-01, bare URLs began stopping at either ASCII parenthesis while
retaining terminal underscores and hyphens; terminal tildes remain excluded.
In the synthetic `text links` case, the URL now ends at `a_` and `(b) ` belongs
to the following text node. Both block and inline ASTs were edited from the
authored source: link and label spans end at byte 34, and the following text
starts there. All source strings, unrelated AST expectations, and plain-text
expectations are preserved. These edits were derived from the accepted boundary
rules, without regenerating expected trees from parser output.

On 2026-11-02, balanced ASCII parentheses were restored inside bare URLs.
Unmatched closing parentheses still end a URL immediately, including before
following prose; unclosed openers remain outside the link. The `text links`
block and inline AST expectations were restored to the prior frozen values:
the URL includes `a_(b)` through byte 37 and the following text is one space.
Sources and all other expectations are preserved. The change was derived from
the authored source and the accepted boundary rules, without capturing new
expected trees from parser output.

On 2026-12-14, the traQ V1 profile enabled bare domains whose TLD is on its
allowlist. In the synthetic `text links` case, the source spelling
`example.com` occupies bytes 0–11 and links to `https://example.com`. The space
at bytes 11–12 stays a text node. Both mode expectations were edited from the
authored source.

On 2026-12-15, the link payload changed from a destination string to
`{ kind, url }`. The 211 link nodes in the two AST fixtures were migrated using
their frozen URLs, link forms, and authored source spans. Images, link labels,
and destination URL strings retain their fixture values.
