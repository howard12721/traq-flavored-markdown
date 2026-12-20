# Markdown core

The grammar-independent foundation of the engine. It contains no CommonMark or
traP syntax, node types, or presets.

| Crate                                                  | Purpose                                                  |
| ------------------------------------------------------ | -------------------------------------------------------- |
| `markdown-ast`                                         | Typed AST, source text, and UTF-8 spans                  |
| `markdown-definitions` / `markdown-definitions-derive` | Shared declarations and node-type metadata               |
| `markdown-parser`                                      | Grammar composition, rule execution, and resource limits |
| `markdown-renderer`                                    | Typed AST rendering framework                            |
| `markdown-extractor`                                   | Typed AST extraction framework                           |
| `markdown-codec`                                       | JSON encoding and decoding for registered node contracts |

Each crate documents its own API.

## Package boundaries

Core does not depend on extensions. It provides the layers used by:

- the CommonMark plugin, which implements CommonMark;
- the extensions plugin, which implements math, tables, and other optional syntax;
- the traQ plugin, which implements traP extensions;
- the SDK, which provides host bindings and grammar configuration.

Parsers, renderers, and extractors share native ASTs without depending on the
codec. The AST crate itself uses only the standard library, so applications that
only inspect ASTs do not need parser, renderer, or serialization dependencies.

## Kotlin Multiplatform

Use `jp.traq.markdown:core` in `commonMain` for the generic document model,
source editing and schema validation. It depends only on the Kotlin standard
library. Define your own payloads with `Payload` and register them with
`DocumentSchema` and `jp.traq.markdown.core.schema.nodeDefinition`.

Each plugin supplies its payloads and schema in a separate module. The
example below uses `implementation("jp.traq.markdown:plugin-commonmark")`,
which includes Core. Combine schemas with `+` or depend on
`jp.traq.markdown:profile-traq` for the [traQ schema](../profiles/traq/README.md).
All these modules work without a native library.

```kotlin
import jp.traq.markdown.core.*
import jp.traq.markdown.plugins.commonmark.Text
import jp.traq.markdown.plugins.commonmark.node
import jp.traq.markdown.plugins.commonmark.schema

fun editText(): Document {
    val original = schema.buildDocument(SourceText("one")) {
        node(Span(0, 3), Text("one"))
    }

    val edited = original.toMutable()
    val node = edited.children.single()
    edited.source = original.sourceText.replace(listOf(SourceEdit(node.span, "手紙")))
    node.span = Span(0, SourceText(edited.source).byteLength)
    node.payload = Text(edited.source)
    return schema.createDocument(edited)
}
```

`buildDocument` builds a tree directly. Import a plugin's `node` extensions to
select the kind from the payload type. Only containers accept a child block.
For custom kinds use `node(kind, span, payload)` and an optional child block.
`createDocument` takes a mutable draft. Both validate UTF-8 spans, payload
types, child rules and limits.
Each document owns a read-only tree. Both `document.children` and
`node.children` return the same list on repeated access. Retaining a node
keeps its subtree alive without retaining the source or ancestors.

Use `document.walk()` for visits with the parent, sibling index and depth.
Navigate with `document.parentOf(node)` or `document.nextSiblingOf(node)`.
Use `document.indexOf(node)` for the zero-based preorder position in this
snapshot. All three operations take constant time and reject nodes from other
documents. Positions can change after an edit.
Use `document.nodeCount` for the total number of nodes.

Read a detached payload with `node.payload`. Use `node.payloadAs<Text>()`
to return null on a type mismatch or `node.requirePayload<Text>()` to throw
`ValidationError`. Error paths use the shared contract's `data` field.
Core reconstructs handwritten records and copies nested lists when building
and reading a snapshot. Generated records with immutable fields reuse the
stored value.

`Span` uses half-open UTF-8 byte ranges. `document.slice(span)` returns the
original Markdown. `SourceText.byteOffset` and `utf16Offset` convert between
Kotlin string indices and byte boundaries. `replace` takes ordered, disjoint
edits in the original coordinates. Update affected spans and payloads when
editing the tree, or reparse the returned text to recompute them.

Catch `ValidationError` to inspect `code`, `path`, optional `resource` and
`span`. The shared limits are available in `documentLimits`.

Codecs that inspect schema fields or construct records from untyped values
must opt in to `jp.traq.markdown.core.schema.SchemaIntrospectionApi`.
Defining nodes and using typed field keys require no opt-in.

### Define a Kotlin node

Declare the fields and constructor of each payload in the node schema. The bundled plugins generate
these declarations from the Rust contracts. A custom plugin can write them
directly.

```kotlin
import jp.traq.markdown.core.*
import jp.traq.markdown.core.schema.*

data class Badge(val label: String) : Payload

val badge = nodeDefinition<Badge>(
    role = "inline",
    children = Children.Leaf,
    payload = record(Badge::label, StringShape, ::Badge),
)
val badges = DocumentSchema(mapOf("app.badge" to badge))
```

Core validates Unicode and counts UTF-8 bytes across the entire document.
Use `singleton(MyObject)` for a fieldless object. For multiple fields, use
typed keys to connect each property to its constructor argument. Use
`NullableShape` for optional values, `Enumeration` for enum constants and
`Choice` for the branches of a sealed type. Each variant must match its
registered runtime class exactly. Only registered enum values are
valid. `IntShape` accepts zero through `Int.MAX_VALUE`, `LongShape` accepts
zero through `0xffffffffL`, and `DoubleShape` requires finite values. These
constraints apply during both direct construction and draft validation.

```kotlin
data class Tags(val names: List<String>, val visible: Boolean) : Payload

val tags = nodeDefinition<Tags>(
    role = "inline",
    children = Children.Leaf,
    payload = record<Tags> {
        val names = field(Tags::names, ListShape(StringShape))
        val visible = field(Tags::visible, BooleanShape)
        construct { Tags(it[names], it[visible]) }
    },
)
```

By default, `field(Tags::names, shape)` uses the Kotlin property name.
Use `field("names", Tags::labels, shape)` to preserve the schema name
after renaming a property. Generated schemas always provide explicit names.

Kotlin counts one unit per list element plus the contents of nested fields.
Handwritten schemas must declare every field and construct independent
records from the supplied values. Use `singleton` only for immutable objects.
Use `record<T>(immutable = true)` or `immutableRecord` only for types with
immutable properties. Nested records and lists still follow their own copy
rules. The SDK uses the same declarations to read and write
typed payloads.

## TypeScript and Go

`@traq-flavored-markdown/core` exports explicit `MutableDocument`/`MutableNode` drafts,
`ReadonlyDocument`/`ReadonlyNode` snapshots, `SourceText`, `DocumentSchema`, and
`DocumentContext<Variant>`. A schema owns immutable node definitions independently
of render handlers. It validates payloads and child structure even when no HTML
handler renders a node. Generated plugin `/nodes` entrypoints export `schema`,
`definitions`, `names`, and the discriminated `NodeVariant` union.

`schema.createDocument(rawDocument)` validates and snapshots the complete tree. The
result owns deeply frozen source data, spans, children, and payloads. It preserves
the schema's node union for traversal and accepts reuse by independent consumers.
`context.toMutable()` makes an independent draft; validate that draft again after
editing. `SourceText` slices and edits UTF-8 byte spans while preserving BOM, CRLF,
and NUL. `DocumentValidationError` exposes `code`, `path`, and optional `resource`.

Node IDs run from zero to `context.nodeCount - 1` in preorder. Resolve
a node with `context.nodeAt(id)` and its ID with `context.id(node)`.
Use `context.children(parent)`, `context.parent(node)` and
`context.nextSibling(node)` for navigation. The exclusive bound
`context.subtreeEnd(node)` lets a scan skip all descendants at once.
A new snapshot assigns new IDs.

The `/validation` entrypoint provides `JsonSnapshot` for deeply frozen payloads
sharing a cumulative budget, and `encodeJson(value, limits)` for one complete
wire JSON string. These replace the two modes of `JsonBoundary.read()`. Reuse a
`JsonSnapshot` across payloads in one document; call `encodeJson` for each request.

`SourceText.utf16Offset(byteOffset)` and `byteOffset(utf16Offset)` translate
between original byte boundaries and JavaScript string offsets. The conversion
index is cached on first use. Invalid UTF-8 boundaries and positions inside a
UTF-16 surrogate pair are rejected; line endings and source characters are not
normalized during conversion.

Schemas reject unknown nodes by default. `schema.withUnknownNodes()` preserves
opaque application nodes while validating known contracts; unknown children do
not bypass a known parent's child constraints. Extend a schema with typed
application contracts before using custom nodes inside constrained parents:

```ts
import { defineNode } from '@traq-flavored-markdown/core'
import { schema } from '@traq-flavored-markdown/plugin-commonmark/nodes'

const mention = defineNode<{ kind: 'app.mention'; data: { id: string } }>(
  'app.mention',
  data =>
    typeof data === 'object' &&
    data !== null &&
    'id' in data &&
    typeof data.id === 'string',
  { role: 'inline', children: { kind: 'leaf' } }
)
const applicationSchema = schema.extend([mention])
const context = applicationSchema.document(rawDocument)
```

`RenderPlugin.withHandler(definition, handler)` infers validated payload types.
`withReplacedHandler` replaces a handler. Both return a new immutable plugin;
retain the returned value. String registrations handle opaque nodes.
`PluginDeclaration` names a plugin; `PresetBuilder` composes handlers into an
`HtmlPreset`. Registration handles support replacement and removal.

`createRenderer(preset, { schema })` accepts external trees under an explicit
schema. A renderer without a schema accepts previously validated contexts; typed
handlers require their node contracts to be present. `createSession(context)`
reuses ownership across renders. `RenderPlan` selects roots, omits nodes, and
replaces rendered children with escaped text. Plan nodes must belong to the
document. `ctx.renderChildren()` accepts a separator or joining callback,
`ctx.renderNode(node)` retains original ancestry, and `ctx.parent(definition)` or
`ctx.matches(node, definition)` narrows validated nodes without rerunning payload
guards. The default fallback emits escaped original source.

Anchor handlers use `ctx.renderChildren('', { insideLink: true })` to render
their labels. Descendants receive `ctx.insideLink` and keep their labels without
emitting another anchor. This state is inherited through `ctx.renderNode` and
cannot be disabled inside an existing link; it does not leak into later renders.

Cached narrowing accepts snapshot nodes only. Resolve a caller's original mutable
node with `context.node(original)` before calling `context.matches`; later edits
to the caller's node do not acquire the snapshot's validation guarantees.

Generic URL defaults `validateLink` and `validateImage` live in `core/html`.
Applications and plugins can select policy without depending on CommonMark.

The Go module `github.com/traPtitech/traq-flavored-markdown/packages/core/go`
owns the shared `ast`, binary and JSON `contract`, and Wasm `binding` packages. It has no CommonMark or traQ
preset dependency; extension modules provide node payload types.
