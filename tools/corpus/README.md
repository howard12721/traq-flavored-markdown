# Corpus comparison tool

Run commands from the repository root after `bun install` and `bun run build`.
Use the repository's declared Bun, Rust, and Go toolchains.

```sh
bun run corpus:collect -- --env-file /absolute/path/to/credentials.env --out .private/corpora/sample
bun run corpus:compare -- --corpus .private/corpora/sample/messages.jsonl
bun run corpus:report -- --data .private/corpora/comparisons/<run-id>
bun run test:corpus
bun run --cwd tools/corpus test:go
```

The root commands delegate to this private workspace. While developing it, use
`bun run --cwd tools/corpus build`, `test`, or `typecheck`. Relative CLI paths
always resolve from the repository root, including through `--cwd`.
The comparison looks for sibling `traQ` and `traQ_S-UI` checkouts by default.
Use `--traq` and `--sui` to point it at other locations.
`examples/dummy.jsonl` is a synthetic input; it contains no production messages.

## Collection

Credentials come from an env file containing `TRAQ_API_BASE_URL` and
`BOT_ACCESS_TOKEN`, or from `--base-url` and `--token-file`. The token file
contains only the token. Collection makes GET requests, samples public channels
in deterministic order, and defaults to 100,000 messages with at most 2,000 per
channel. `--until`, `--max-channels`, `--channel-offset`, and `--per-channel`
control sampling. `--per-channel` bounds the inspected message window, including
duplicates, so repeated pages cannot make collection unbounded. Message IDs are
deduplicated across that window and across channels. Existing `messages.jsonl`
and manifest files are never overwritten. The manifest records `running`,
`complete`, or `failed`, including failures during output cleanup.

Each UTF-8 JSONL row requires a string `source`. Collection also writes the
original message UUID as `messageId`, pseudonymous `id` and `channel` fields,
and `isBot` when the account is known. A separate manifest records sampling.
The collector snapshots `GET /users?include-suspended=true` once and joins each
message's `userId` to the API's `bot` flag. It persists no user IDs or names.
An absent account, or an inaccessible user list, leaves `isBot` absent (unknown);
malformed user data fails collection. Original message
text is private data, even when identifiers are pseudonymous. Collection output
stays inside ignored `.private/corpora/`; logs omit message text and credentials.
Corpora containing only `source` are also accepted. Empty JSONL lines and CRLF
delimiters are handled identically in TypeScript and Go. Missing or null sources
are errors.

Reports from production traQ corpora use `messageId` for links to the original
messages. For older corpora with pseudonymous IDs only, collect again from
production and run a new comparison to get links.

## Comparison runs

By default, the comparison covers standard HTML, condensed HTML, and display plain
text. It defaults to 1,000,000 messages and 200 requested warmups. Each run
fetches S-UI master from origin and records the resolved commit. Pass
`--sui-ref <revision>` to use a local revision directly. The traQ baseline
defaults to the local `origin/master`. `--max`, `--warmups`, `--traq-ref`, `--sui-ref`,
and `--out` customize a run. `--origin` defaults to `https://q.trap.jp` and
controls which links the report treats as internal when classifying differences.

Use `--frontend-only` to compare only standard and condensed HTML (the report's
normal-rendering and inline profiles):

```sh
bun run corpus:compare -- --corpus .private/corpora/sample/messages.jsonl --frontend-only
```

This mode needs no traQ checkout or Go toolchain; `--traq` and `--traq-ref` are
unused. It skips preparing and running the plain-text worker and omits
`plain-text-results.json` and `plain-text-differences.jsonl`. The run records only
the two measured profiles, and its report shows only those profiles in the tabs,
summaries, timings, and baseline revisions. `corpus:report` can regenerate either
kind of completed run without additional options.

Every comparison creates a new directory, by default
`.private/corpora/comparisons/<run-id>`. An explicit `--out` must also name a
directory that does not exist. A failed or concurrent run cannot reuse another
run's result files. Baseline dependencies and a snapshot of the Go worker live
in a separate content-addressed cache at `.private/corpus-cache/`.

`run.json` records the run ID, corpus SHA-256, resolved application revisions,
candidate dirty state, actual Wasm and JavaScript digests, SDK contract and source
identities, dependency versions, environment, bounds, and warmups. Both workers
consume this same validated protocol. Results record the actual number of
warmups, including when the corpus is shorter than requested.

The baseline renderer version comes from S-UI's lockfile, and its KaTeX and
highlight.js versions must match the candidate. Reference and stamp lookups are
deterministic. The baseline Go parser comes from the selected traQ revision.
TypeScript and Go measure their own adapters in-process with alternating order;
corpus I/O and result persistence are excluded. Timings remain local reference
measurements, particularly on systems with coarse clocks.

Embedding comparisons use the ordered sequence of URL strings and typed file
or message IDs. This preserves duplicates and scheme changes. The report
rechecks saved embedding differences with the same projection, so older runs
can be compared across renderer output formats. S-UI applies its OGP display
policy separately after extracting those targets.

## Classification browser

The report starts with a two-level classification tree and an expandable list
of matching differences. Each rule has a description, a review decision and its
reason. A message can belong to multiple rules. Parent counts deduplicate these
messages; counts across different groups need not sum to the report total.
Counts follow the current profile, source search, exclusions and review-only
setting, independently of the selected category.

Classification runs mechanically on saved source and before/after outcomes when
generating the report. It does not execute the current renderer or use message
IDs or run-specific lookup tables. Rules cover image fallbacks, automatic link
recognition and boundaries, explicit link destinations, nested links, inline
resource labels, color spelling, KaTeX diagnostics, block wrappers, inline list
numbering, plain-text Markdown notation, text spacing and processing failures.
Plain-text rules also compare the authored Markdown with both saved outcomes to
verify combinations of heading and code-block markers, URL label changes, and
whitespace collapse, including Unicode whitespace.
Standard HTML rules verify source-backed URL boundaries, labels with invalid
UTF-8, unavailable link schemes, empty image destinations, and hex stamp lengths.
Rules and decisions live in `protocol/classification.ts`; normalization and
coverage checks live in `report/classify.ts`. Add synthetic before/after cases
when adding a rule, then regenerate the report for the saved run.

Classification and coverage are independent: a row can have recognized changes
and still contain an unexplained residual. **未説明の差分あり** selects all such
rows; **分類なし** selects the subset with no recognized changes. **要確認のみ**
retains any row with a residual or an undecided rule. A rule can mark a difference
as **表記差** when the report verifies a URL label spelling, an equivalent color
value, or a KaTeX diagnostic tooltip change. Rows explained entirely by accepted
changes and spelling differences are available through the classification tree.
Decisions belong to rules, and the browser displays them from the rule registry.

Completeness requires equality after recognized transformations or an existing
exact output-filter proof. Transformations apply only when they reduce the
changed output; opaque code and attribute changes are protected by specialized
rules. Broad whitespace/case rules remain undecided because they can change
meaning. Large or ambiguous changes can remain partially classified. A fully
classified row is not necessarily accepted or correct.

The classification index stores one bit per rule and a coverage bit, independently
of the seven normalization rules and their combinations. Category/review queries
use this index without decompressing every output chunk. The report validates
its classification version, known bits and row alignment; old generated reports
must be regenerated. Append rules without moving existing bits, and increment
the version if an existing rule's meaning or bit assignment changes.

`corpus:report` also writes `classification-summary.json` with per-profile group,
rule, residual and review counts. Both outputs are derived artifacts; regenerating
them leaves the verified comparison outcomes and provenance unchanged.

## Output exclusions and classification normalization

The viewer offers whitespace, letter-case, HTML spelling and BOT exclusions.
Other recognized differences are available through the classification tree and
review queue. The normalization helpers below support mechanical classification.
Each output is an outcome containing its kind (`html`, `text`, or `error`) and
value. Error status has a single representation. The whitespace and letter-case
filters cannot hide failures or changes of output kind. The letter-case filter
compares lowercased output strings, including HTML tags and attribute values.
The linked-image normalizer hides only the accepted fallback change for
`[![alt](image-url)](page-url)`: the legacy bracketed pair of links becomes one
link to `page-url` with the label `!alt`. Other changes in the same output remain
visible, including different link destinations, labels, and attributes.
The HTML spelling normalizer ignores equivalent character references, attribute
quotes, attribute order, ASCII whitespace around and between class names,
and the difference between `href="//host/path"` and
`href="https://host/path"`. This href comparison also applies to explicit links
and formatted labels, independently of link-policy normalization. Only the
`https:` prefix is completed; the host, port, path, query, fragment, other
attributes, and `http:` URLs retain their differences.
It parses HTML without executing scripts or fetching
resources, then rewrites only parsed opening tags and text. Text whitespace,
other attribute values, element order and explicit closing tags are preserved. CSS
declarations and class names are not reordered. Malformed HTML, duplicate
attributes and structures repaired by the parser are not normalized by this
option; other selected filters can still exclude their own recognized changes. The index is
built with `parse5`; `entities` preserves decoded text whitespace in elements
where HTML parsing would otherwise strip a leading newline.

The KaTeX normalizer ignores differences only in the text and diagnostic title of
real `katex-error` elements. Both outputs must have the same nonzero number of
explicitly closed `span` or `p` error elements with text-only contents. Their
layout tags and other attributes are retained; attribute quoting/order inside
these wrappers is normalized. Error-like text in code, scripts, templates, or
ordinary text is left intact. One-sided math failures, error count changes,
inline/block changes, and different surrounding content remain visible.
Classification checks the diagnostic title separately from the displayed error
body. Title changes use the spelling-difference decision. Changes to the
displayed formula or error structure stay eligible for review.

The link-policy normalizer distinguishes bare domains that lose their link,
gain an HTTPS link, or change from HTTP to HTTPS. HTTPS completion is accepted
for automatic links to bare domains. New domain links
must match the linkify TLD list or a Punycode ending. It also recognizes
bare HTTP(S)/FTP URLs and email addresses, completing
bare `//` URLs with HTTPS, and enabling scheme-less angle autolinks. It
checks the original Markdown and automatic link destinations before removing
only the corresponding markup. Explicit links, unexpected link attributes,
wrong destinations, unexpected linkified text, and missing required links remain
visible. HTTPS completion of `//` resource URLs can introduce resource labels and
trailing cards; these changes are also covered. Removing ordinary scheme URL or
email links, or changing existing scheme URL resource/card presentation, remains
visible. Ports and `@` characters in URL paths do not turn bare domains into
URI schemes or email authorities. Code and math bodies are protected locally;
literal delimiters elsewhere do not disable normalization of the entire message.
Distinct explicit link destinations, including links with formatted labels, stay
intact when the same domain also appears as bare text. Old automatic links inside
escaped HTML attributes can be removed while actual HTML links remain protected.
The `punycode` package verifies legacy bare-link destinations that used raw
Punycode rather than WHATWG host validation. This does not expand current URL or
email eligibility. Ambiguous notation is retained conservatively; the filter
does not execute Markdown or HTML.

The link-policy index also verifies current automatic URL boundaries against the
authored source: balanced parentheses remain inside, unmatched closers terminate
the URL, unclosed openers and trailing punctuation remain outside, and terminal
underscores/hyphens remain inside. Automatic scheme links immediately following
`[` are suppressed. Required links are counted by their verified current span,
so changes such as moving a terminal colon outside a link do not look like a
missing link. Source-backed strikethrough/emphasis exposed by these boundary
changes is normalized only around the affected URL. Encoded source spellings and
decoded labels are checked together. Explicit links, incorrect truncation of
balanced URLs, wrong destinations, literal code/math and unrelated formatting
changes remain visible.

The nested-link normalizer removes inner anchor tags while preserving the outer
link and its rich label. This accepts a potential change of click destination
from the inner reference to the outer URL. Outer destinations and attributes,
label content, and surrounding text are retained. Older captured image fallback
labels containing reference JSON are matched to the original Markdown only when
the removed reference anchor proves the same ID, raw label, and outer URL.
Unbalanced or ambiguous HTML is left visible. Code, preformatted text and other
literal contexts are protected. This is separate from link-policy and HTML
spelling normalization.
An explicit empty `href=""` is a valid destination and does not disable this
filter; missing href attributes remain protected.

The shared normalization index retains equality proofs for combinations of
whitespace, letter case, linked-image fallback, HTML spelling, KaTeX diagnostics,
link-policy differences and nested links. Classification uses these proofs to
check whether the complete output difference is explained. Viewer exclusions
select only the whitespace and letter-case bits. Execution errors and changes
of output kind always remain visible. The indexes are computed when generating
the report, so toggling exclusions does not decompress every output chunk.
Regenerate `differences.html` with `corpus:report` to update a saved run.

New comparisons create `authors.json`, a category index (`b` BOT, `h` human,
`u` unknown) aligned with measured input rows and bounded by `--max`. Its run ID,
corpus digest, length and file digest are verified. This index keeps both workers'
source-only rendering protocol and timings unchanged. Report generation uses
only the completed run, including after the original corpus is removed. Older
completed runs without this file remain readable with unknown authors.

After all selected workers succeed and input/artifact identities are rechecked, the tool
writes `complete.json` with the exact digest of every run file. Report generation
requires this manifest and verifies it before reading results. Modified,
incomplete, or mixed-run data cannot silently become a report. Completed run
directories can be moved and reported again.

The directory contains:

- `frontend-differences.jsonl` and `plain-text-differences.jsonl`: typed outcomes.
- `embedding-differences.jsonl`: resource-card differences.
- `frontend-results.json` and `plain-text-results.json`: per-profile counts and timing.
- `run.json` and `complete.json`: provenance and completion.
- `authors.json`: verified account categories in new runs, without identifiers.
- `message-ids.json`: verified message UUIDs, present when the corpus has `messageId` fields.
- `differences.html`: the searchable, paginated, self-contained offline report.
- `classification-summary.json`: machine-readable classification and review counts
  written when regenerating the report.

The report embeds compressed data, JavaScript, CSS, and fonts for Inter,
M PLUS 1p, and KaTeX. The viewer build prefers the generated M PLUS 1p assets
in S-UI's `public/fonts` directory and falls back to Fontsource when they are
absent. The comparison passes its S-UI checkout to the build. Set `TRAQ_SUI_DIR`
to select a different checkout when rebuilding a report separately.

Each preview
uses an isolated shadow tree with light theme defaults. The before column uses
the matching S-UI renderer styles from the comparison cache. If that package is
unavailable, a notice identifies the fallback to the current workspace styles
used for after. Stamps retain their dimensions with a placeholder and a tooltip.
Use a recent browser with
`DecompressionStream`. External images in rendered messages become placeholders,
and links within rendered messages are inert. If a difference has an original
message UUID, the before and after columns also offer direct links to the message
on `q.trap.jp` and `5350-prod.traq-preview.trapti.tech`, respectively. Review the
per-profile outcome counts alongside individual differences for parser failures.

## Ownership and verification

- `cli/` parses arguments and prints structured progress.
- `infrastructure/` owns paths, exclusive JSONL sinks, digests, Git, and Go module
  assembly. Subprocess execution uses the workspace's bounded process service.
- `collection/` owns API access, sampling, and source statistics.
- `protocol/` is the source of truth for source, run, outcome, and report data.
  TypeScript types are inferred from its portable schema. Go structs and its
  embedded validator schema are generated from that same definition.
- `comparison/` separates baseline preparation, immutable run lifecycle, adapter
  integration, and measurement. `comparison/go` is a standalone, dependency-free
  Go module; `go-app/main.go` only connects it to the legacy parser and SDK.
- `report/` filters and aggregates outcomes and assembles a validated report.
- `viewer/` separates bootstrap, repository queries, navigation, components, and
  inert HTML previews.

`bun run test:corpus` runs synthetic TypeScript units with no Go compiler,
credentials, application checkouts, or Vite build. The language-independent
protocol cases and measurement fixture are also consumed by Go tests.

After building the SDK, `bun run --cwd tools/corpus test:go` checks generated
protocol files, tests the standalone Go worker, and executes both real SDK
adapters against synthetic legacy shims through completion and report assembly.
No production service or external application checkout is involved.
Browser tests run through the repository's Playwright suite and exercise actual
decompression, query transitions, and inert previews.

After editing the protocol, run `bun run --cwd tools/corpus generate:protocol`
and review `comparison/go/generated_protocol.go` and `protocol_schema.json`.
Do not edit these generated files directly. `check:protocol` detects stale Go
types and schema. The ordinary corpus unit suite verifies the shared schema
without requiring Go.
