# Markdown runtime SDK

The SDK provides TypeScript and Go bindings for composing grammars and parsing
through a compatible Wasm module. The application supplies the module and its
AST contracts. [The traQ runtime](../runtimes/traq/README.md) provides a bundled
module and browser and Go loaders.

- npm: `@traq-flavored-markdown/sdk`
- Go module: `github.com/traPtitech/traq-flavored-markdown/packages/sdk/go`

For traQ HTML, styles, and editor policy, see the [traQ profile](../profiles/traq/README.md).
For native extraction and plain-text rendering, see the [traQ runtime](../runtimes/traq/README.md).

## Contents

| Location                      | Purpose                                     |
| ----------------------------- | ------------------------------------------- |
| `crates/grammar`              | Grammar registry and configuration bindings |
| `crates/protocol`             | Shared parser ABI, wire types, and exporter |
| `typescript`, `go`, `scripts` | Host bindings and generated contract types  |

Build artifacts are written to `dist/`; generated TypeScript and Go sources are
committed and must be regenerated from their Rust contracts.
Run `bun run scripts/generate-bindings.ts sdk` from the repository root to
regenerate them from the SDK parser contract.

## Parse Markdown

Applications select syntax from the plugin packages and supply the corresponding
node contracts. The runtime compiles each grammar on build and reuses it for
subsequent documents.

### Browser TypeScript

```ts
import { DocumentSchema } from '@traq-flavored-markdown/core'
import { definitions as commonmark } from '@traq-flavored-markdown/plugin-commonmark/nodes'
import { syntax as commonmarkSyntax } from '@traq-flavored-markdown/plugin-commonmark/syntax'
import { definitions as traq } from '@traq-flavored-markdown/plugin-traq/nodes'
import { syntax as traqSyntax } from '@traq-flavored-markdown/plugin-traq/syntax'
import { loadRuntime } from '@traq-flavored-markdown/runtime-traq/browser'

const schema = new DocumentSchema(Object.values({ ...commonmark, ...traq }))
const runtime = await loadRuntime(schema)
const draft = runtime
  .grammar()
  .addPlugin(commonmarkSyntax.core)
  .addPlugin(traqSyntax.stamp)
const parser = draft.build()
const document = parser.parse('**hello** :stamp:').ast()
parser.dispose()
```

The browser entry point fetches the packaged Wasm once and shares a runtime per
schema. Dispose each parser when you finish using it.

The parser returns a document builder. Call `ast()` to get the validated
document immediately. Register renderers and extractors with the builder to
share a parse, then call `collect()` and read each result using its reference.
Use `materialize()` to request the validated AST alongside the other results.
Read its immutable tree through `document.document` and its source through
`document.source`.
Use `document.toMutable()` for an independent editable draft.
Plugin node exports provide the validators and concrete payload types.

### Bun and other TypeScript hosts

Use `createRuntime(wasmBytes, schema)` with the same schema and grammar builder.
For Bun, resolve `@traq-flavored-markdown/runtime-traq/parser.wasm` and read it with
`Bun.file(...).bytes()`. Dispose the runtime when its sessions are no longer needed.

### Go

```go
import (
    commonmark "github.com/traPtitech/traq-flavored-markdown/packages/plugins/commonmark/go"
    traq "github.com/traPtitech/traq-flavored-markdown/packages/plugins/traq/go"
    traqruntime "github.com/traPtitech/traq-flavored-markdown/packages/runtimes/traq/go"
    "github.com/traPtitech/traq-flavored-markdown/packages/sdk/go"
)

payloads := markdown.CombinePayloadFactories(commonmark.NewPayload, traq.NewPayload)
runtime, err := traqruntime.NewBundledRuntime(ctx, payloads)
if err != nil {
    return err
}
defer runtime.Close()

parser, err := runtime.EmptyGrammar().
    AddPlugin(commonmark.SyntaxCore).
    AddPlugin(traq.SyntaxStamp).
    Build(ctx)
if err != nil {
    return err
}
defer parser.Close()

document, err := parser.Parse("**hello** :stamp:").AST(ctx)
if err != nil {
    return err
}
```

The runtime's Go module embeds the Wasm artifact. Use
`NewRuntime(ctx, wasmBytes, payloads)` to supply artifact bytes from your host.
The Go modules and npm packages share the release version.

`Parse` and `ParseInline` return a builder. `AST(ctx)` returns an immutable
`markdown.Document`, and `Materialize()` requests the same tree as part of
`Collect(ctx)`. Read nodes with
`Children`, `Kind`, `Span`, and `DecodePayload`; concrete payload types are
generated from Rust contracts. Calls to one parser are serialized. For
parallel parsing, create multiple parsers from the same runtime. Cancellation
during Wasm execution interrupts the call and the next request recreates its
session from the original configuration. The runtime closes all its sessions.

Call `ToMutable` to edit a detached draft, then `NewDocument` to validate and own
the resulting tree with the same payload factory. Invalid UTF-8,
missing wire fields, unordered or overlapping sibling spans, and spans that
split a UTF-8 character are rejected before consumers run. Source bytes,
including a leading BOM, CRLF, and NUL, are preserved.

Go failures expose `*markdown.Error` with a stable `Code` and optional
`Resource`, `Path`, `Offset`, `Span`, `Phase`, `Rule`, and `PayloadType`.
Use `errors.As` to inspect them.
Domain errors leave an instance usable; a Wasm trap or malformed response
closes that instance. A later call reports `disposed`.

The SDK checks the shared parser protocol ID and reads the module's grammar
catalog. The module's own contract ID binds configured sessions to that
artifact.

## Runtime extensions

A module can advertise named extension contracts in its `extensions` metadata.
Each host binding supplies its extension name, contract ID, and export signatures
to `createRuntime(bytes, schema, { extensions })` in TypeScript or
`markdown.NewRuntime(ctx, wasm, payloads, extensions...)` in Go.
Use `supportsExtension` or `SupportsExtension` to check availability.
An unavailable extension leaves the parser usable.

`openExtension` and `OpenExtension` configure an independent session.
Give the session an operation descriptor and a response decoder. Use
`session.call` in TypeScript or `markdown.CallExtension` in Go.
The SDK applies the shared wire envelope, limits, and lifecycle to each session.

TypeScript runtime failures are `MarkdownError` values with `code`, `operation`,
and optional `resource`, `path`, `offset`, `span`, `phase`, `rule`, and
`payloadType`. Invalid requests and native
domain errors leave an instance reusable. A trap or malformed Wasm response
closes the instance; later calls report `disposed`. `contract_mismatch` identifies
an artifact whose semantic contract differs from the generated SDK. The original
wire details are also retained in `cause`.

## HTML and source editing

Use `createRenderer(preset, { schema })` from the [core renderer](../core/README.md)
with the document schema and rendering plugins for your application.

The parser can collect exact source facts through `parseWithSyntax` and
`parseInlineWithSyntax`. The returned `ParsedSyntax` pairs the validated tree
with immutable marker spans in UTF-8 bytes.

The `@traq-flavored-markdown/sdk/editor` entry point provides
`createEditingAnalyzer`. Supply the functions that classify a node as a quote,
list item, or literal block and choose list continuation markers. The analyzer
translates the source facts into UTF-16 ranges and line contexts. Pass it to
`planLineBreak` when planning a source edit. `planIndent` plans indentation edits.

For the standard traQ editing policy and semantic source regions, import
`analyzeForEditing` and `describeSource` from
`@traq-flavored-markdown/profile-traq/editor`.

## Customize a grammar

Applications using traQ v1 can import the recipe from
`@traq-flavored-markdown/profile-traq` and pass `v1` to `runtime.grammar(v1)`.
Go applications can pass `traqprofile.V1()` from
`github.com/traPtitech/traq-flavored-markdown/packages/profiles/traq/go` to
`runtime.GrammarFromRecipe`. The recipe uses symbolic plugin and rule names
resolved by the loaded Wasm.

Start from an empty draft with `runtime.grammar()` or `runtime.EmptyGrammar()`.
Use `runtime.getGrammarCatalog()` or `runtime.GetGrammarCatalog()` to inspect the runtime's
available rules and their phases. Rule IDs and the numeric references inside
`Composition` belong to that catalog. To start from an existing composition,
pass its full value to `runtime.grammar(composition)` or
`runtime.GrammarFromComposition(composition)`.

The generated TypeScript and Go builders can add or remove plugins, move a
rule within its phase, or set an explicit rule order. They send the entire
draft in one configuration request. Later edits affect future builds.

When you persist grammar choices alongside messages, keep the mapping from your
application's stored version to its composition in your application.
