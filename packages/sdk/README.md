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

| Location                      | Purpose                                    |
| ----------------------------- | ------------------------------------------ |
| `typescript`, `go`, `scripts` | Host bindings and generated contract types |

The shared [protocol crates](../protocol/crates/) define the grammar and wire
contracts used by the SDK and runtime implementations.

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
import { v1 } from '@traq-flavored-markdown/profile-traq'
import { loadRuntime } from '@traq-flavored-markdown/runtime-traq/browser'

const runtime = await loadRuntime()
const parser = runtime.createParser(v1)
const document = parser.parse('**hello** :stamp:').ast()
parser.dispose()
```

The browser entry point fetches the packaged Wasm once and shares a runtime
configured with the traQ profile schema. Dispose each parser when you finish
using it.

The parser returns a document builder. Call `ast()` to get the validated
document immediately. Register renderers and extractors with the builder to
share a parse, then call `collect()` and read each result using its reference.
Use `materialize()` to request the validated AST alongside the other results.
Read its immutable tree through `document.document` and its source through
`document.source`.
After `parser.parseWithSyntax(source)`, read the facts for an owned node with
`parsed.syntaxFor(node).source` or `parsed.syntax.nodes[parsed.document.id(node)].source`.
The entry is null when the parser recorded no facts for that node.
Use `document.toMutable()` for an independent editable draft.
Plugin node exports provide the validators and concrete payload types.

### Node.js and Bun

Import `createRuntime` from `@traq-flavored-markdown/runtime-traq/node` and call
it without arguments to load the packaged Wasm with the traQ profile schema.
Dispose the runtime when its sessions are no longer needed.

Use `createRuntime(wasmBytes, schema)` from the SDK when supplying your own Wasm
or document schema.

### Go

```go
import (
    traqprofile "github.com/traPtitech/traq-flavored-markdown/packages/profiles/traq/go"
    traqruntime "github.com/traPtitech/traq-flavored-markdown/packages/runtimes/traq/go"
)

runtime, err := traqruntime.NewRuntime(ctx)
if err != nil {
    return err
}
defer runtime.Close()

parser, err := runtime.NewParser(ctx, traqprofile.V1())
if err != nil {
    return err
}
defer parser.Close()

document, err := parser.Parse("**hello** :stamp:").AST(ctx)
if err != nil {
    return err
}
```

The traQ runtime embeds the Wasm artifact and uses the profile's payload
factory. Use `markdown.NewRuntime(ctx, wasmBytes, payloads)` from the SDK to
load your own artifact with a matching Go payload factory. The Go modules and
npm packages share the release version.

`Parse` and `ParseInline` return a builder. `AST(ctx)` returns an immutable
`markdown.Document`, and `Materialize()` requests the same tree as part of
`Collect(ctx)`. Iterate `document.Nodes()` in preorder or navigate with
`Children`, `Parent` and `NextSibling`. Use `document.NodeAt(id)` to look up
a node and `node.DecodePayload` for its concrete Rust-generated payload type.
For a `ParseWithSyntax` result, `parsed.Syntax.Nodes[node.ID()]` holds the
optional source facts. IDs are local to the parsed document. Calls to one parser are serialized. For
parallel parsing, create multiple parsers from the same runtime. Cancellation
during Wasm execution interrupts the call and the next request recreates its
session from the original configuration. The runtime closes all its sessions.

Call `ToMutable` to edit a detached draft, then `markdown.NewDocument` to validate
and own the resulting tree with the same payload factory. Use
`traqprofile.NewPayload` for documents from the bundled traQ runtime. Invalid UTF-8,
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
Use `markdown.CallDocument` for Go operations with a document input. The SDK
encodes the document using the negotiated binary layout. The runtime can reuse a
parsed document's validated frame across calls. JSON remains available for
configuration, errors, projection results and explicit document import or export.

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
`runtime.NewGrammarBuilder`. The recipe uses symbolic plugin and rule names
resolved by the loaded Wasm.

Start from an empty draft with `runtime.grammar()` or
`runtime.NewGrammarBuilder(markdown.GrammarRecipe{})`.
Use `runtime.getGrammarCatalog()` or `runtime.GetGrammarCatalog()` to inspect
the available rules and their phases. Rule IDs used by ordering edits belong
to that runtime's catalog.

The generated TypeScript and Go builders can add or remove plugins, move a
rule within its phase, or set an explicit rule order. They send the entire
draft in one configuration request. Later edits affect future builds.

When you persist grammar choices alongside messages, keep the mapping from your
application's stored version to its recipe in your application.
