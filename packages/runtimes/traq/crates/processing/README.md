# traQ processing presets

Composes plain-text rendering and reference extraction for traQ. The crate
does not normally depend on a parser or codec: implementations are supplied by
`commonmark-text`, `extensions-text`, `traq-text`, and `traq-extraction` and consume
the native AST directly.

```rust
use markdown_extractor::Extractor;
use markdown_renderer::Renderer;
use traq_markdown_processing::presets::traq;

let renderer = Renderer::new(&traq::plain_text::preset("https://q.example.test")?);
let extractor = Extractor::new(&traq::references::preset()?);
let validated = document.as_view();
let text = renderer.render(validated)?;
let references = extractor.extract(validated)?;
```

Run the full example with `cargo run -p traq-markdown-processing --example
plain_text` from the repository root. It passes an AST directly between
consumers and serializes only the final result.

## Configure a preset

`plain_text::builder(origin)` and `references::builder()` return editable
builders. After adding or removing plugins, call `build()` and pass the preset to
the generic renderer or extractor. Existing runtime instances retain their own
configuration.

Plain-text output normalizes all whitespace runs to one space. Spoilers retain
newlines while they are rendered, then mask other Unicode scalar values with
`█`. `origin` may be empty to disable special attachment and citation display;
otherwise it is limited to 2,048 UTF-8 bytes. Exact `/files/{uuid}` and
`/messages/{uuid}` URLs below that origin are recognized after removing a query
or fragment. UUIDs normalize to lowercase. Other paths and URLs requiring
normalization are ordinary links.
The standalone `presets::traq::message::Extractor::new(origin)` constructor also
checks this byte limit and returns `Result<Extractor>`.

## Extraction and embeddings

Reference extraction returns normalized user, group, and channel IDs while
preserving order, duplicates, and references inside spoilers. Code text does not
produce reference nodes. `extraction::Extractor` collects references, message
text, and attachment and citation IDs in one AST traversal after validation.
Message extraction preserves
explicit Markdown links, and excludes code and math strings from attachment and
citation discovery. Identity lookup and notification delivery remain application
responsibilities.

`embedding::plan(&document)` identifies references in recognized ordinary text;
it does not create new references in code, math, links, images, or existing
embeddings. Candidate spans are UTF-8 byte offsets in the original source.
Pass the plan and an application name resolver to `EmbedReferences` (Go) or
`embedReferences` (TypeScript) to replace only resolved ranges. Call
`embedding::unembed(&document)` to restore labels for copying. Use `mentionsUser`
on the parsed references for mention checks.

The public Rust APIs are `extraction::Extractor::extract(&MutableDocument)` and
`rendering::PlainTextRenderer::render(&MutableDocument)`. They do not select grammars
or reparse source. `extract` and `render` can share one
immutable AST validation. By default, validation allows 65,536 source bytes,
8 MiB of plugin-owned payload, 16,384 nodes, and depth 64. External plugin
nodes must declare `NodeData::structure` and `NodeData::payload_bytes`; validation
checks these contracts before any handler clones or renders the payload. Use
`DocumentView::with_limits(&document, parser_limits.document)` or the
equivalent codec limits to pass a document produced with custom limits to these
methods. The standalone message and embedding APIs also accept a validated
document. Source replacement is applied by span order: an outer
replacement wins for equal or nested spans. Public AST consumers require
source-ordered, non-overlapping siblings.
