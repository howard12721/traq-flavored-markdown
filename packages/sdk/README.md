# Markdown runtime SDK

The SDK provides grammar configuration, parsing, and document builders.
TypeScript and Go load a compatible Wasm module. Kotlin Multiplatform
delegates calls to a backend provided by the runtime. [The traQ runtime](../runtimes/traq/README.md)
supplies the engine and matching AST contracts.

- Gradle project: `jp.traq.markdown:sdk`
- npm: `@traq-flavored-markdown/sdk`
- Go module: `github.com/traPtitech/traq-flavored-markdown/packages/sdk/go`

For traQ HTML, styles, and editor policy, see the [traQ profile](../profiles/traq/README.md).
For native extraction and plain-text rendering, see the [traQ runtime](../runtimes/traq/README.md).

## Contents

| Location                                | Purpose                                    |
| --------------------------------------- | ------------------------------------------ |
| `typescript`, `go`, `kotlin`, `scripts` | Host bindings and generated contract types |

The shared [protocol crates](../protocol/crates/) define the grammar and wire
contracts used by the SDK and runtime implementations.

Generated TypeScript, Go, and Kotlin sources are committed and must be
regenerated from their Rust contracts.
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

### Kotlin Multiplatform

Applications can depend on the [traQ runtime](../runtimes/traq/kotlin/README.md)
in `commonMain`. It brings in `jp.traq.markdown:sdk` and provides the
`withParser` entry point for the SDK's parser and grammar DSL. Pass a recipe and optional edits to
`withParser` to reuse one compiled grammar throughout a block.

```kotlin
import jp.traq.markdown.plugins.traq.Syntax
import jp.traq.markdown.profile.traq.v1
import jp.traq.markdown.runtime.traq.withParser

fun parseMessages(sources: List<String>) = withParser(v1, configure = { removePlugin(Syntax.STAMP) }) {
    sources.map { parse(it) }
}
```

Pass a recipe, a named `configure` block, or both. `withParser(v1) { ... }`
reuses the native precompiled traQ grammar. With only `configure`, the parser
starts from `GrammarRecipe.Empty`. Add the required text provider with
`withParser(configure = { addPlugin(CORE) }) { ... }`.
Edits apply in order and support `moveRuleBefore` and `setRuleOrder`.
Use `inlineRule(plugin, name)`, `blockRule(plugin, name)` or
`textRule(plugin, name)` in the configuration block. For example,
`moveRuleBefore(inlineRule(MATH, "math"), inlineRule(CORE, "code"))`
resolves both names in the current runtime's catalog. Outside the DSL,
import `jp.traq.markdown.sdk.rule` and call
`capabilities.catalog.rule(MATH, "math", ParsePhase.INLINE)`.
Unknown or ambiguous names throw `IllegalArgumentException` before opening
the parser. The backend validates registration and ordering constraints.

Rule lookups return a `RuleRef` bound to the catalog that resolved it.
Use `rule(id)` in the DSL to resolve a numeric `RuleId` from `PluginSpec.rules`.
The DSL rejects references from another catalog. `moveRuleBefore` requires
two rules in the same phase. `setRuleOrder` takes the complete order across
all phases. A backend without a catalog validates numeric IDs and phases
itself. `GroupId`, `PluginId` and `RuleId` keep their unsigned 32-bit wire
values in a Kotlin `Long`.

`withParser` infers the runtime type of the parser. Use `Parser<*>` in helpers
that work with any runtime. A helper that selects traQ outputs takes
`Parser<Traq>`, where `Traq` is defined in `jp.traq.markdown.runtime.traq`.

`parse(source)` and `parseInline(source)` return a validated `Document`.
The [traQ runtime](../runtimes/traq/kotlin/README.md#process-a-message-with-the-kotlin-dsl)
provides overloads that take a trailing lambda. Select outputs together
and read the selected values from the returned `ParseResult`. For example,
`parse(source) { ast(); plainText() }` provides `requireDocument()` and
`requirePlainText()`. Requiring an unselected output throws
`IllegalStateException`. Use `Origin(baseUrl)` for a link origin.

Use `parseWithSyntax` or `parseInlineWithSyntax` for a document and source
markers. Syntax ranges and error spans use Core's UTF-8 `Span` type.
Use `document.slice(span)` for syntax ranges and `parsed.syntaxFor(node)`
to look up a node in the returned document. The result is null when there are no syntax facts
for that node. Passing a node from a different snapshot is an error.
`parsed.detachedMarkers` contains markers that belong to no individual node.

Read the grammar catalog and resource limits from the runtime's top-level
`capabilities` property. Import `jp.traq.markdown.profile.traq.schema` to
validate edited documents. The [Core API](../core/README.md#kotlin-multiplatform)
also supports walking and editing documents after the parser block ends.

#### Implementing a Kotlin runtime

Depend on `jp.traq.markdown:sdk` and the schemas your runtime supports.
Application code uses `jp.traq.markdown.sdk` and the runtime's DSL without
opting in. Runtime implementations opt in to `jp.traq.markdown.sdk.spi`
with `@OptIn(RuntimeImplementationApi::class)`. The Kotlin SDK works with UTF-8 and
[TFMB](../runtimes/traq/binary.md) byte arrays. The backend owns library
loading, ABI checks, memory access and cleanup of temporary buffers.

1. Define a public marker type for your runtime. Create a `RuntimeBinding<R, B>`
   with that marker as `R` and your parser backend type as `B`. Supply a
   `DocumentSchema`, the runtime's ordered payload layout and its input
   and output limits. The binding derives TFMB
   readers and writers from the [node schemas](../core/README.md#define-a-kotlin-node).
   It checks field names, types, enum labels and variant tags against the
   advertised layout before opening a backend. Use canonical node names in the
   layout. Supply `catalog` to enable named rule lookup. The binding takes a
   read-only snapshot including each plugin's rule IDs. Without a catalog,
   numeric edits still work and named lookup throws `IllegalStateException`.
   Aliases are accepted when constructing documents and resolve to the
   canonical name before encoding. If the backend uses the
   TFMB source text flag, pass its single-string node kind as `sourceTextKind`.
2. Implement `ParserBackend`. Return owned bytes from `parse` and
   `parseWithSyntax`. Release the backend's resources in `close()`.
3. Lend a `Parser<R>` to callers with `RuntimeBinding.withParser`. Declare
   runtime-specific extensions on `Parser<R>` with your concrete marker. The factory
   opens the backend with its precompiled grammar or uses
   `binding.encodeGrammar(recipe, configure)` to encode an explicit grammar.
   The runtime chooses how to represent the default in its own backend.

```kotlin
import jp.traq.markdown.sdk.GrammarRecipe
import jp.traq.markdown.sdk.spi.ParserBackend
import jp.traq.markdown.sdk.spi.RuntimeBinding
import jp.traq.markdown.sdk.spi.RuntimeImplementationApi

class ExampleRuntime private constructor()

@OptIn(RuntimeImplementationApi::class)
internal fun parseMessages(
    binding: RuntimeBinding<ExampleRuntime, ParserBackend>,
    open: (ByteArray) -> ParserBackend,
    recipe: GrammarRecipe,
    messages: List<String>,
) = binding.withParser(open = { open(binding.encodeGrammar(recipe)) }) {
    messages.map { parse(it) }
}
```

The SDK serializes calls on each backend, decodes replies outside the lock
and closes the backend when the block exits. If opening fails, the factory
must release any resources it acquired before throwing.

When exposing your own inline DSL, keep backend creation inside a non-inline
factory. `binding.openParser` and `binding.openConsumer` return a
`BackendSession` that the factory's caller must close. Borrow its value
inside `use`, for example `session.use { it.value.parse(source) }`. Prefer
`withParser` and `withConsumer` when the binding can manage the entire scope.

For runtime-specific operations, use `binding.call(parser, request) { backend, bytes -> ... }`
on the binding that opened the parser. The binding checks request size before
calling the backend and reply size before returning to the caller. Use
`binding.checkedInput(bytes)` to check options before opening a consumer.
Call `parser.checkOpen()` before invoking a request builder. Prepare the
request before the backend call.
Borrow the backend only inside the callback and return owned bytes. Decode
the reply in the runtime after the call. For TFMB replies with an extra section,
`binding.codec.decodeExtended(bytes, source)` returns the validated document
and the section's bytes. Use `binding.codec.encode(document)` for a standalone
frame. Decode custom response formats inside `decodeProtocol(context) { ... }`
to report malformed data as `ProtocolException`. Keep backend calls and
application callbacks outside that block so their own errors propagate.

For standalone processing, `RuntimeBinding.withConsumer` lends a
`DocumentConsumer` backed by a `DocumentBackend`. Its `consume(document)`
sends a standalone TFMB frame and returns the backend's bytes. Runtimes
using the shared JSON envelope can call `decodeReply` on those bytes.
See the [in-memory backend test](kotlin/src/commonTest/kotlin/jp/traq/markdown/sdk/spi/RuntimeBindingTest.kt)
for a complete example using a custom node type.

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
