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

[Runnable Rust, Go, and TypeScript examples](../../../examples/traq/README.md) cover parsing,
grammar customization, document processing, and source spans. TypeScript also
has examples for rendering message views and planning source edits.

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
