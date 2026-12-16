# traQ Markdown profile

The traQ v1 recipe selects syntax plugins and defines their rule precedence.
Rust, TypeScript, Go, and Kotlin share [the same recipe](go/v1.json). Each rule path
identifies a plugin, a phase, and a rule within that plugin.

In TypeScript, import `v1` from `@traq-flavored-markdown/profile-traq` and pass
it to `runtime.grammar(v1).build()`. In Go, pass `traqprofile.V1()` to
`runtime.NewParser(ctx, ...)` or `runtime.NewGrammarBuilder(...)`.
The profile's `/nodes` entry point supplies a TypeScript document schema for
the bundled traQ runtime. Applications can also compose node definitions from
individual plugins and pass their own schema to the SDK. In Go,
`traqprofile.NewPayload` supplies the payload factory used by the bundled runtime.

In Kotlin Multiplatform, `jp.traq.markdown:profile-traq` exports `schema`
and the `v1` grammar recipe in `jp.traq.markdown.profile.traq`. The generated
recipe is initialized once from Kotlin literals and immutable lists. The schema
combines `plugin-commonmark`, `plugin-extensions` and `plugin-traq` for
building and validating documents without a native parser. Each plugin
owns its payload types, schema and `Syntax` constants.

`jp.traq.markdown:runtime-traq` includes the profile and provides
`withParser(v1) { ... }` to parse Markdown with the recipe.
Customize it with `withParser(v1, configure = { removePlugin(MATH) }) { ... }`
in the [Kotlin DSL](../../sdk/README.md#kotlin-multiplatform).

The Rust feature assembly also connects link recognition to CommonMark
payload construction. The extensions plugin provides the recognizer and the
profile chooses the AST representation used by traQ.

## Render a message

Import the traQ renderer to compose the CommonMark, extension, and traQ HTML
handlers. It uses the same node definitions as the profile schema.

```ts
import { v1 } from '@traq-flavored-markdown/profile-traq'
import '@traq-flavored-markdown/profile-traq/index.css'
import { createMessageRenderer } from '@traq-flavored-markdown/profile-traq/renderer'

const parser = runtime.createParser(v1)
const document = parser.parse('**hello** :stamp:')

const view = createMessageRenderer({ origin: 'https://q.example.test' })

const standard = view.renderStandard(document)
const condensed = view.renderCondensed(document)
const resourceLinks = view.extractResourceLinks(document)

const result = document.collect()

console.log(
  result.get(standard),
  result.get(condensed),
  result.get(resourceLinks)
)
parser.dispose()
```

The runtime in this example is created with the schema from
`@traq-flavored-markdown/profile-traq/nodes` or a compatible application schema.

Register the outputs you need before calling `collect()`. Both views return HTML.
`extractResourceLinks` returns traQ file and message IDs and external HTTP(S)
links. Each external link includes the parsed link's Markdown `form` and
`destination: { kind, url }`. Bare domains such as `trap.jp` and `docs.rs` link
to HTTPS using the linkify plugin's default TLD pattern.
These consumers share link analysis within one collection.
Use `document.materialize()` to include the AST among the results. Each consumer
also accepts an existing core document and returns its result directly.

The traQ runtime extractor returns source-preserving message text, references,
and attachment and citation IDs. Complete Rust, Go, and
TypeScript programs are in
[traQ examples](../../../examples/traq/README.md).

For direct HTML, `createHtmlRenderer(options)` returns a renderer. `createHtmlPreset(options)`
returns a preset for the core `createRenderer()` composition API. Both accept
third-party renderer plugins through `plugins`; `configurePlugins` can replace
built-in handlers by returning updated plugin values:

```ts
import { PluginDeclaration } from '@traq-flavored-markdown/core/definitions'
import { RenderPlugin } from '@traq-flavored-markdown/core/renderer'
import { definitions } from '@traq-flavored-markdown/plugin-commonmark/nodes'
import { createHtmlRenderer } from '@traq-flavored-markdown/profile-traq/renderer'

const annotation = new RenderPlugin(new PluginDeclaration('app')).withHandler(
  'app::Annotation',
  (_node, context) => context.renderChildren()
)

const view = createHtmlRenderer({
  plugins: [annotation],
  configurePlugins(plugins) {
    return {
      ...plugins,
      common: plugins.common.withReplacedHandler(
        definitions.Strong,
        (_node, context) => '<b>' + context.renderChildren() + '</b>'
      )
    }
  }
})

const rendered = view.render(document)
```

Install and import the optional adapters where you configure your renderer:

```ts
import { createHighlighter } from '@traq-flavored-markdown/plugin-commonmark/highlight'
import { createMathRenderer } from '@traq-flavored-markdown/plugin-extensions/math'
import { createPresentationAdapters } from '@traq-flavored-markdown/profile-traq/adapters'

const adapters = createPresentationAdapters({
  createHighlighter,
  createMathRenderer
})
const view = createHtmlRenderer(adapters())
```

Custom `code.highlight` and `math.render` callbacks need neither dependency.
Without adapters, code and math preserve escaped source.
For browser display, import `katex/dist/katex.min.css` and a Highlight.js theme
alongside the traQ profile stylesheet when using those adapters.

`RenderPlugin.withHandler()` and `RenderPlugin.withReplacedHandler()` return new values. Keep the returned
plugin when composing a preset; existing plugins and presets are unchanged.

Built-in plugin groups are `common`, `extensions`, and `traq`. Generated node
definitions carry the node kind, payload validator, and child-structure contract,
so handlers infer their data types and invalid known nodes fail before rendering.
Custom nodes nested inside a known paragraph must use a definition with
`role: 'inline'` and extend the `schema` option independently of renderer plugins; see the [core API guide](../../core/README.md) for `defineNode`.
Applications can opt into `schema.withUnknownNodes()` to preserve unknown roots
and children of unconstrained parents; they use the escaped-source fallback
unless an application plugin handles them.

Display options are grouped by responsibility:

| Option                                                                 | Purpose                                                |
| ---------------------------------------------------------------------- | ------------------------------------------------------ |
| `links.validate`, `links.attributes`                                   | Destination policy and ordinary-link anchor attributes |
| `images.validate`, `images.domains`                                    | Markdown image destination policy                      |
| `code.highlight`                                                       | Optional trusted code HTML adapter                     |
| `math.render`, `math.renderCondensed`                                  | Optional trusted math HTML adapter                     |
| `references.resolve`                                                   | Application reference labels, routes, and highlighting |
| `stamps.resolve`, `stamps.validateUrl`                                 | Stamp lookup and resolved image policy                 |
| `presentation.breaks`, `presentation.rawHtml`, `presentation.xhtmlOut` | Line breaks, raw HTML, and void-tag style              |

`labels.file` and `labels.message` replace resource link text independently
of URL classification. `images.domains` replaces the default HTTPS image domain
list; `images.validate` supplies a complete custom policy.

For example, `references.resolve(reference)` returns
`{ href, label, highlight }`, while `stamps.resolve(stamp)` returns
`{ url, title }`. Both may return `undefined` when unresolved. The renderer does
not know application stores or API endpoint layouts. Custom HTML adapters are
trusted code; escape document values before including them in generated HTML.

Direct rendering also supports repeated views with
`const session = createHtmlRenderer().createSession(document)`. Call `session.render(plan)`
with `roots`, `omittedNodes`, `childText`, or `rootSeparator` to change presentation
without editing the source AST. A plan may reference original or snapshot nodes
from that document; foreign nodes are rejected before handlers run.

The `@traq-flavored-markdown/profile-traq/messages` entry point exposes
message analysis, resource link classification, and reference embedding.

## Display policy

The TypeScript `createHtmlRenderer()` renderer applies traQ display policy to CommonMark
nodes: raw HTML is escaped, links use a restricted scheme list (including
`tel`, `sms`, and `geo`), and rejected links display their escaped Markdown
source. The CommonMark plugin's `createSpecHtmlRenderer()` renderer is for specification output
and can emit unsafe HTML; it is not used for message display.

traQ's `spacing` syntax preserves additional blank lines with their source spans
and container structure. Empty quote visibility is a presentation choice: the
standard traQ renderer supplies a line break without inserting an AST node.
Links and both direct and reference images use CommonMark parsing. URL encoding
belongs to parsing; URL scheme and image domain restrictions belong to each
renderer. The standard traQ view displays HTTPS images from its allowed domains.
An image inside a link uses the outer destination, which must pass the link
policy. The image policy determines whether the link contains the image or
its formatted label. A rejected standalone image with a nonempty URL links to
that URL when it passes the link policy. Image links with an empty label use
`[[画像]]` by default. Applications can override the text with `labels.image`.
Fallback labels retain inline formatting and display descendant link and
reference labels as text. Displayed images use plain-text `alt` attributes.
Rejected ordinary links keep their formatted labels.
These rules apply to both direct and reference images. Applications can
supply `images.validate` and `links.validate` independently. Explicit `undefined`
options use the same display defaults as omitted options.

## Styling messages

The profile's `index.css` bundles the plugin styles inside
`@scope (.markdown-body, .markdown-inline-body)`. Import the profile once for
message views. For standalone markup, import the corresponding plugin's
`index.css` instead.

Set these custom properties on a Markdown container or an ancestor.

| Element                                 | Theme properties                                                |
| --------------------------------------- | --------------------------------------------------------------- |
| Links                                   | `--tfm-link-color`                                              |
| Mentions and channel links              | `--tfm-mention-color`, `--tfm-mention-bg`                       |
| Highlighted mentions                    | `--tfm-mention-highlight-color`, `--tfm-mention-highlight-bg`   |
| Code and filename                       | `--tfm-code-bg`, `--tfm-code-filename-bg`                       |
| Table rows                              | `--tfm-table-row-bg`, `--tfm-table-row-alt-bg`                  |
| Table borders                           | `--tfm-table-row-border-color`, `--tfm-table-cell-border-color` |
| Spoilers                                | `--tfm-spoiler-bg`, `--tfm-spoiler-revealed-bg`                 |
| Highlighted text                        | `--tfm-mark-color`, `--tfm-mark-bg`                             |
| Quotes                                  | `--tfm-quote-text-color`, `--tfm-quote-bar-color`               |
| Horizontal rules and level-six headings | `--tfm-hr-color`, `--tfm-h6-color`                              |

The stylesheet shares stamp sizes through `--tfm-stamp-normal-size`,
`--tfm-stamp-small-size`, `--tfm-stamp-large-size`, and
`--tfm-stamp-ex-large-size`. Compact message views use the normal size for large
stamps and their effects. Animation keyframes use the `tfm-stamp-` prefix.

## Editing source

`parseWithSyntax` and `parseInlineWithSyntax` return a `ParsedSyntax` containing
the usual immutable `document` and optional parser-owned source facts:

```ts
import { analyzeForEditing } from '@traq-flavored-markdown/profile-traq/editor'
import { createHtmlRenderer } from '@traq-flavored-markdown/profile-traq/renderer'

const parsed = parser.parseWithSyntax('> **hello**')
const editing = analyzeForEditing(parsed)
const session = createHtmlRenderer().createSession(parsed.document)
const entry = editing.nodes.find(
  entry => entry.node.kind === 'commonmark.strong'
)!
const html = session.render({ roots: [entry.node] })
```

The document can be passed to renderers and extractors directly. Original-byte
facts are available through `parsed.syntaxFor(node)` and `parsed.syntax`;
foreign nodes are rejected. Facts and the accompanying AST are immutable owned
snapshots. The native Rust parser exposes the same path as `parse_with_syntax`
and `parse_inline_with_syntax`. Ordinary parsing skips syntax capture.

`analyzeForEditing` reuses the captured facts and returns `nodes`, `lines`, and
`detached` definition markers. All editing ranges use half-open UTF-16
`{ from, to }` coordinates into the original input string. Nodes retain their
original AST identity and envelope range for subtree rendering, plus separate
content and marker ranges. A content or marker may have multiple ranges across removed container
prefixes. Line contexts expose quote/list ancestry, actual prefixes, continuation
strings, list marker spelling, missing indentation, and block-literal status.
Prefix text preserves whole authored tabs and expresses partial tabs as spaces.
The SDK supplies no CSS classes, DOM decorations, selection state, or IME policy.
Repeated analysis of the same parsed snapshot reuses the result.

`describeSource(editing)` describes source regions for styles, links, literals,
headings, tables, line containers, and inline previews such as images and stamps.
Each region retains its `node`, an envelope `range`, and separate `content`
and `markers` range arrays. In particular, multiline content across quote/list prefixes remains
disjoint. This view omits a block's final line ending from its display envelope;
the original facts remain available in `editing.nodes`. The stamp preview carries
an editing policy that reveals source on a move from the boundary and deletes its
closing character immediately on Backspace. The consuming editor chooses the DOM
and styling. Hosts can describe custom node kinds using `editing.nodes`.

Line breaks and indentation can be planned without an editor framework:

```ts
import { analyzeForEditing } from '@traq-flavored-markdown/profile-traq/editor'
import { planIndent, planLineBreak } from '@traq-flavored-markdown/sdk/editor'

const source = '> 12. item'
const selection = { from: source.length, to: source.length }
const plan = planLineBreak(source, selection, {
  analyze: text => analyzeForEditing(parser.parseWithSyntax(text))
})
// plan inserts "\n> 13. " and places the selection after that prefix.
// continueItem: true keeps the current list item (a soft line break).
const indentation = planIndent(source, { from: 0, to: source.length })
```

Each immutable plan contains ordered, disjoint `changes` in the **original**
UTF-16 source and a `selection` in the **resulting** source. Apply changes from
last to first, or map their positions through the editor's transactions. A list
break may also return `completion`, including resulting prefix coordinates and
continuation/child spellings for editor-specific follow-up keys. CRLF/CR line
endings are preserved. Invalid ranges, including surrogate-pair interiors, throw
`RangeError`. Reference atoms, selection direction, Undo boundaries, composition,
and DOM updates belong to the integrating editor.

`SourceText.utf16Offset(byteOffset)` and `byteOffset(utf16Offset)` provide cached
coordinate conversion; invalid UTF-8 boundaries and positions inside surrogate
pairs are rejected. CRLF, NUL, and BOM remain in the original string. If an editor
projects reference chips to `U+FFFC`, parse that projected string for editing;
mapping chips to serialized message JSON remains an editor concern.
