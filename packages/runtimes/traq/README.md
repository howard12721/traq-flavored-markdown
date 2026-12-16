# traQ Markdown runtime

This package assembles the traQ Rust plugins into a WebAssembly module and
ships it for TypeScript and Go. This package also provides the typed host
bindings for the traQ processing extension. The grammar recipe comes from
[`profile-traq`](../../profiles/traq/README.md).

For browsers, call `loadRuntime()` from
`@traq-flavored-markdown/runtime-traq/browser` to get the shared runtime. In
Node.js and Bun, call `createRuntime()` from
`@traq-flavored-markdown/runtime-traq/node` and dispose the runtime when finished.
Both entry points load the packaged Wasm with the traQ profile's schema.

Go applications can import
`github.com/traPtitech/traq-flavored-markdown/packages/runtimes/traq/go`
and call `traqruntime.NewRuntime(ctx)`. The runtime pairs the bundled Wasm
with the traQ profile's payload factory. Pass a recipe such as
`traqprofile.V1()` to `runtime.NewParser(ctx, recipe)`.

The [Kotlin Multiplatform binding](kotlin/README.md) uses the native C ABI on
Android, iOS, and the JVM. Its Gradle build compiles and packages the Rust
library for each requested target.

[Runnable Rust, Go, Kotlin, and TypeScript examples](../../../examples/traq/README.md)
cover parsing, grammar customization, document processing, and source spans.
Kotlin also demonstrates editing an AST. TypeScript shows how to render
message views and plan source edits.

## Document transport

The Wasm and C APIs exchange [binary documents](binary.md). Node IDs index the
preorder table and the optional syntax section. The runtime publishes the
ordered payload layout with its contract metadata. See the [measurements](binary.md#measurements)
for the change in transfer size and parsing time.

## Native C ABI

Build the native static and dynamic libraries from the repository root with
`cargo build --locked --profile native -p traq-markdown-c-api`. The library name
is `traq_markdown`. The [C header](include/traq_markdown.h) and
[C example](crates/c-api/tests/smoke.c) describe the API and its ownership rules.
The native profile enables unwinding so entry points can report caught panics
as `internal_error`. The workspace's regular release profile aborts on panic.

1. Compare `TFM_ABI_ID` from the C header with the NUL-terminated string from
   `tfm_abi_id()` using `strcmp`. Stop with an ABI mismatch error if the IDs
   differ. For a dynamically loaded library, first require the `tfm_abi_id`
   symbol. After a match, call `tfm_contract()` to read `contractId`, the
   grammar catalog and limits.
2. Call `tfm_parser_create(NULL, 0, &parser)` for traQ v1. For a custom grammar,
   pass the UTF-8 bytes and length of a grammar configuration such as
   `{"recipe":{"plugins":["commonmark/core"],"before":[]},"edits":[]}`.
   Success returns `{"ok":null}` and writes a new handle. Failure clears the handle.
3. Pass the handle, a byte range and either `TFM_MODE_DOCUMENT` or
   `TFM_MODE_INLINE` to a parsing operation. Calls can share a live handle across
   threads. Input is borrowed only until the call returns.
4. Read exactly `buffer.len` bytes from `buffer.data`. A successful response
   containing a document starts with the four bytes `TFMB`. Other responses
   contain UTF-8 JSON with one `ok` or `error` field.
   Release each buffer once with `tfm_buffer_free(buffer)`, including errors and
   responses from creation and contract queries.
5. After all calls finish, release the handle once with `tfm_parser_free(parser)`.
   Results remain valid until individually freed.

`tfm_parse` returns a standalone document. `tfm_parse_with_syntax` includes the syntax section.
Both accept raw Markdown including embedded NUL bytes. Spans count UTF-8 bytes.
`tfm_project_document` accepts a JSON request such as

```json
{
  "source": "**hello** :stamp:",
  "ast": true,
  "jobs": [
    { "kind": "plainText", "options": {} },
    { "kind": "extract", "options": { "origin": "https://q.example.test" } },
    { "kind": "planReferenceEmbedding" },
    { "kind": "unembedReferences" }
  ]
}
```

The runtime parses once and returns results in job order. With `ast: true`,
the final section of the frame holds the JSON results array. With `ast: false`,
read the array from `ok.results`. All operations use the limits reported by
`tfm_contract()`, including separate bounds for request bytes, Markdown source
bytes and serialized response bytes.

`TFM_ABI_ID` is the SHA-256 of the C declarations generated from the Rust FFI.
`tfm_abi_id()` uses the C calling convention and returns a pointer valid for the
lifetime of the loaded library. Use it before calling any operation that passes
or returns `TfmBuffer`.

`contractId` is the SHA-256 of the generated wire contract, including the
frame definition, payload layouts, request and response schemas, node contracts,
grammar catalog and limits. Exchange frames within a single build.

### Extract or render an existing AST

Use `tfm_extract` and `tfm_render` when the caller already has a document.
Pass the `data` and `len` of a successful `tfm_parse` buffer directly. Each
consumer validates the standalone frame and borrows it until the call returns.
Keep the buffer alive until all readers finish. For multiple results from raw Markdown,
`tfm_project_document` avoids the AST round trip.

| Create a handle        | Example options                                               | Operation     | Value of `ok`                                           |
| ---------------------- | ------------------------------------------------------------- | ------------- | ------------------------------------------------------- |
| `tfm_extractor_create` | `{"origin":"https://q.example.test"}`                         | `tfm_extract` | `messageText`, `attachments`, `citations`, `references` |
| `tfm_renderer_create`  | `{"origin":"https://q.example.test","whitespace":"preserve"}` | `tfm_render`  | Plain text string                                       |

Each create function accepts `(NULL, 0)` for the default options. An empty
`origin` leaves traQ URLs as text. The renderer defaults to `"collapse"` for
whitespace. For example, given the AST for `**hello**`, extraction keeps
`**hello**` in `messageText` and rendering returns `"hello"`.

Each handle owns its configuration and can be shared across threads. After
its last call completes, release it with `tfm_extractor_free` or
`tfm_renderer_free`. The same buffer ownership rules apply to all three
handle types.

## Collect document results

```ts
const origin = 'https://q.example.test'
const parser = runtime.createParser(v1)
const extractor = runtime.createExtractor({ origin })
const renderer = runtime.createPlainTextRenderer({ origin })
const document = parser.parse('**hello** :stamp:')
const extraction = extractor.extract(document)
const plainText = renderer.render(document)
const result = document.collect()

console.log(result.get(extraction), result.get(plainText))
```

`parse` and `parseInline` prepare a document using the configured parser.
`collect()` sends the source and the requested operations to Wasm in one request.
Native consumers share one parse. TypeScript consumers such as HTML renderers
share a validated AST returned in the same response. Use `document.ast()` to
get the AST immediately, or register it with `document.materialize()` and read
its result from `collect()`.

Configured extractors and renderers use the lifetime of their own session, including when registered
with a parser from another compatible runtime. `collect()` checks those sessions
before sending its request.

Go uses `Parse` and `ParseInline`, `Collect(ctx)`, and `ref.Get(result)`. Use
`AST(ctx)` for immediate access to the AST or `Materialize()` to request it
alongside the other results.

For an existing AST, TypeScript renderers and extractors also accept a
validated document directly. In Go, use `RenderDocument` and `ExtractDocument`.
Extractors and plain-text renderers default to an empty origin.

## Edit references

Register a plan to find names that need resolving, or request the original
Markdown with embedded references restored to their labels.

```ts
import {
  embedReferences,
  planReferenceEmbedding,
  unembedReferences
} from '@traq-flavored-markdown/runtime-traq/processing'

const input = parser.parse(source)
const plan = planReferenceEmbedding(input)
const embedded = embedReferences(source, input.collect().get(plan), resolve)

const message = parser.parse(embedded)
const restored = unembedReferences(message)
console.log(message.collect().get(restored))
```

Go exposes the same builder operations as `traqruntime.PlanReferenceEmbedding`
and `traqruntime.UnembedReferences`. Register either alongside message
extraction, rendering, or AST materialization to share the parse. These
operations use the document's parser session.

The runtime advertises the extension as `traq.processing`. The TypeScript
`supportsProcessing` property and Go `SupportsProcessing()` method report
whether the loaded artifact supports this contract. To use the bindings with
your own compatible Wasm, register `processingExtension` with the TypeScript
SDK and call `attachProcessing`. In Go, pass `traqruntime.ProcessingExtension()`
when calling `markdown.NewRuntime` and wrap the result
with `traqruntime.AttachProcessing`.
