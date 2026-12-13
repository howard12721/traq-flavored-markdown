# traQ Markdown runtime

This package assembles the traQ Rust plugins into a WebAssembly module and
ships it for TypeScript and Go. This package also provides the typed host
bindings for the traQ processing extension. The grammar recipe comes from
[`profile-traq`](../../profiles/traq/README.md).

For browsers, import `loadRuntime(schema)` from
`@traq-flavored-markdown/runtime-traq/browser`. Other TypeScript hosts can
load `@traq-flavored-markdown/runtime-traq/parser.wasm` and pass the bytes to
`createTraqRuntime(wasmBytes, schema)` from
`@traq-flavored-markdown/runtime-traq/processing`.

Go applications can import
`github.com/traPtitech/traq-flavored-markdown/packages/runtimes/traq/go`
and call `traqruntime.NewBundledRuntime(ctx, payloads)`. Use
`traqruntime.NewRuntime(ctx, wasmBytes, payloads)` to supply the artifact yourself.

[Runnable Rust, Go, and TypeScript examples](examples/README.md) cover parsing,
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

Native consumers use the lifetime of their own session, including when registered
with a parser from another compatible runtime. `collect()` checks those sessions
before sending its request.

Go uses `Parse` and `ParseInline`, `Collect(ctx)`, and `ref.Get(result)`. Use
`AST(ctx)` for immediate access to the AST or `Materialize()` to request it
alongside the other results.

For an existing AST, TypeScript renderers and extractors also accept a
validated document directly. In Go, use `RenderDocument` and `ExtractDocument`.
Native consumers default to an empty origin. Use `embedReferences` in
TypeScript or `EmbedReferences` in Go with the returned embedding plan and a
name resolver.

The runtime advertises the extension as `traq.processing`. The TypeScript
`supportsProcessing` property and Go `SupportsProcessing()` method report
whether the loaded artifact supports this contract. To use the bindings on
an SDK runtime, register `processingExtension` or `ProcessingExtension()`
and call `attachProcessing` or `AttachProcessing`.
