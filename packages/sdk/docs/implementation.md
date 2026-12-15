# SDK implementation notes

This guide describes the native/host boundary. The [SDK README](../README.md)
owns public usage examples.

## Ownership and generated contracts

Rust owns grammar composition, parsing, typed payloads, and semantic validation.
[The feature table](../../profiles/traq/crates/features/src/table.rs) joins each feature's shared
declarations, node contracts, and implementation factories. Ordered profiles select
features and precedence independently. Grammar and plain-text assemblies use those
profiles; optional Cargo features
keep their parser and renderer dependencies separate. The SDK profile also owns
the frozen TLD policy passed to the configurable link recognizer.
[The traQ recipe](../../profiles/traq/go/v1.json) is shared by Rust, TypeScript,
and Go. [The node codec](../../runtimes/traq/crates/wasm/src/nodes.rs) registers the selected node
contracts. The bundled Wasm resolves recipes against its syntax registry.

A document is `{ source, children }`; a node is
`{ kind, span, data, children? }`. Spans address UTF-8 bytes in the original
source. Node identities are independent of Rust type names and package paths.
CommonMark, optional extensions, and traQ contracts have separate owners.
Generated TypeScript `NodeDefinition` values combine kind, payload validator, role,
and child-structure constraints;
the SDK publishes their wire union. The TypeScript host assembles its
`DocumentSchema` from the selected definitions and the Go host supplies the
selected payload factories.

The normalized contract model preserves request/response direction, defaults,
named references, and tagged unions. Request schemas use Rust deserialization
contracts; response schemas use serialization contracts. Unsupported constraints
and generated-name collisions fail generation. Output manifests define the
managed source files, so generation and stale-output checks use the same plan.

Payload guards alone do not validate tree shape or source spans. TypeScript
`DocumentContext` checks and owns an immutable snapshot before analysis or
rendering against an independent `DocumentSchema`. Parsing and processing return
this owner by default. Rust uses `Document` and borrows it as `&Document`; Go's
`Document` retains a read-only tree and checked wire snapshot. These values allow consumers to reuse the
boundary guarantee. User-owned mutable trees are not frozen or cached by identity.
Known parent constraints apply to custom nodes as well; custom TypeScript nodes
must declare their role before the context is validated. The Wasm wire codec
accepts the SDK's closed set of built-in contracts.

## Artifact identity and transport

[The parser contract exporter](../../protocol/crates/abi-wasm/src/contracts.rs) defines the
shared operations, argument shapes, required exports, and schemas for host bindings.
The traQ Wasm exporter uses that contract alongside the concrete node contracts,
grammar catalog, and traQ processing schemas. During assembly it verifies that
its parser contract matches the SDK contract. The TypeScript transport and core
Go binding use the generated descriptors. Each reply has exactly one outcome: `{ ok: value }` or
`{ error: { code, message, resource?, path?, offset?, span?, phase?, rule?, payloadType? } }`.
The generated error schema validates both host decoders; rule failures retain
their parser phase, registered rule, payload type, and source location.

The [SDK binding generator](../scripts/codegen/abi.ts) defines the host ceilings
and emits them for both TypeScript and Go. Each binding applies those ceilings
alongside the limits advertised by the Wasm artifact.

The semantic contract ID hashes the ABI, node and processing schemas, the rule registry,
and limits after projecting away documentation and generated type names.
Each operation references its request and response schema. Identity resolves
those references per operation, so moving a schema to a different operation
changes the ID while renaming a generated type does not. Processing helper types
must be reachable from an operation; they do not contribute duplicate schemas.
Source provenance identifies implementation inputs; the Wasm SHA-256
identifies the exact artifact. These serve different purposes. Contract matching
is a compatibility check, not a signature. The traQ runtime build binds the ID
into Wasm and records the artifact metadata in `dist/contract.json`.

`createRuntime` and `NewRuntime` compile once. Every parser, extractor, and native
plain-text renderer owns an independent instance. Browser
`loadRuntime()` compiles the bundled module once and shares a runtime configured
with the traQ profile schema.
A grammar builder sends all edits in its configuration request. Each processing
request uses that compiled grammar in Rust. Go
serializes calls to an instance and accepts cancellation contexts; TypeScript
calls are synchronous after compilation.

Runtime disposal closes all instances. Individual disposal is idempotent.
Documents and extracted results own their host data and survive later calls or
disposal. Domain errors leave the session reusable. Traps, invalid memory
ranges, malformed replies, and invalid success values close the affected
instance. Later calls report `disposed`. `MarkdownError` / `*markdown.Error`
expose codes and structured positions without requiring message-text parsing.

## Analysis and presentation

A parser selects a grammar and prepares a document builder. When the caller
collects results, the SDK sends native requests to the parser's configured Wasm
session. The runtime validates one native tree and shares it across the requested
operations. When a host consumer or the caller requests the AST, the SDK decodes
and validates the tree once. Existing host snapshots provide input to independent
consumers.

Core `Collector` and typed payload handlers share `AnalysisContext` with source,
node position, parent, depth, and scoped state. SDK collectors share one traversal for references, source-preserving message
text, source edits, and reference-embedding candidates. Native display plain text
is a separate consumer. Canonical reference identity is parsed once in the native payload and reused by
extraction, source text, and plain text; the authored ID is retained losslessly.
The bounded renderer writes into a sink and captures
children only for handlers that transform their output.
Its named whitespace policy selects collapsed display text or preserved spacing.
`TraqUrlClassifier` classifies absolute file and message URLs by a configured
lexical prefix; an empty origin disables it. It does not resolve relative URLs.

The traQ profile separates [message analysis](../../profiles/traq/typescript/src/traq/messages/analysis.ts),
[resource link classification](../../profiles/traq/typescript/src/traq/messages/resource-links.ts),
[display policy](../../profiles/traq/typescript/src/traq/profile/options.ts), and
[renderer assembly](../../profiles/traq/typescript/src/renderer/index.ts).
`runtime-traq` supplies source-oriented extraction and
[reference embedding](../../runtimes/traq/typescript/src/reference-embedding.ts)
for traQ messages.
`adapters/createPresentationAdapters` supplies optional highlighting and math.
`createMessageRenderer` registers standard HTML, condensed HTML, and resource
links as separate document consumers. Consumers collected together share one
document context and semantic analysis. Both HTML views use the same node
selections and omissions, with condensed-specific replacement text and separators.

Every visible node, including table rows and cells, passes through the same
renderer dispatcher. `renderChildren` applies node-bound replacement before
joining dispatched children. Table alignment belongs to the table; list kind
holds numbering semantics; stamp colors are numeric. Original notation remains
available through the source span or literal payload.

The traQ profile controls extra blank-line presentation, empty quote visibility,
URL/image policy, card suppression, and default adapters. Application reference
and stamp resolvers own stores and routes. Syntax parsing encodes URLs but does
not choose a renderer's destination policy.

## Source, limits, and persistence

Source APIs preserve BOM, CRLF, NUL, and Unicode while checking byte boundaries.
Reference embedding checks all candidate spans and original text before any
lookup callback runs, then applies disjoint source edits.

Transport limits and document limits are distinct: the Wasm input buffer accepts
1 MiB of request JSON, while source text is limited to 64 KiB. Documents also
bound payload bytes, nodes, and nesting. Output and parser work are bounded
independently. Generated artifact metadata records the applicable limits.
TypeScript request encoding checks plain data properties, Unicode, nesting, and
the encoded byte budget before allocating the Wasm input. It does not invoke
application getters or serialization hooks. Rejected requests retain their typed
error code and operation, and leave the session available for subsequent calls.

Store source text and its grammar version, and parse with that version when
reading it. Serialized ASTs are not a persistence format. Changes to the
unreleased contract and internal layout need no legacy API shim.
