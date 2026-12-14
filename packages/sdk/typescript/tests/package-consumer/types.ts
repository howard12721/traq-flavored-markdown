import { DocumentContext } from '@traq-flavored-markdown/core'
import type { ReadonlyNode as UnknownNode } from '@traq-flavored-markdown/core'
import {
  type Reference,
  names
} from '@traq-flavored-markdown/plugin-traq/nodes'
import { analyzeForEditing } from '@traq-flavored-markdown/profile-traq/editor'
import type { NodeVariant } from '@traq-flavored-markdown/profile-traq/nodes'
import { createRuntime } from '@traq-flavored-markdown/runtime-traq/node'
import type {
  EmbeddedKind,
  Extraction,
  PlainTextOptions
} from '@traq-flavored-markdown/runtime-traq/processing'
import type {
  DocumentBuilder,
  DocumentResults,
  ParsedDocument,
  ReadonlyDocument,
  SyntaxTree
} from '@traq-flavored-markdown/sdk'
import type { EditorPrefix } from '@traq-flavored-markdown/sdk/editor'

import {
  createHtmlRenderer as composeHtml,
  isKnownNode,
  loadRuntime,
  presets,
  schema
} from '../../../../../tests/support/markdown-host.ts'

const runtime = await createRuntime()
const parser = runtime.createParser(presets.traq.v1)
const document: ParsedDocument<NodeVariant> = parser.parse('text').ast()
const captured = parser.parseWithSyntax('**text**')
const editing = analyzeForEditing(captured)
const prefix: EditorPrefix | undefined = editing.lines[0]?.containers[0]?.prefix
void prefix

const selected = editing.nodes[0]
if (!selected) throw new Error('Expected an editor node')

const sourceFacts = captured.syntaxFor(selected.node)
// @ts-expect-error source facts belong to the immutable parsed snapshot.
sourceFacts.children.push(sourceFacts)
const offset: number = captured.document.source.utf16Offset(0)
void offset

for (const node of document.document.children) {
  if (node.kind === names.Reference) {
    const reference: Reference = node.data
    const id: string = reference.id
    void id
  }
}

declare const unknownNode: UnknownNode

if (isKnownNode(unknownNode) && unknownNode.kind === names.Reference) {
  const id: string = unknownNode.data.id
  void id
}

declare const storedGrammarVersion: string

// @ts-expect-error A grammar recipe is required.
runtime.createParser(storedGrammarVersion)
const extractor = runtime.createExtractor({ origin: '' })
const output: Extraction = extractor.extract(document)
const plainText: string = runtime.createPlainTextRenderer().render(document)

const pending: DocumentBuilder<NodeVariant> = parser.parse('text')
const ast = pending.materialize()
const text = runtime
  .createPlainTextRenderer({ whitespace: 'preserve' })
  .render(pending)
const processed: DocumentResults = pending.collect()
const processedText: string = processed.get(text)
const processedDocument: ReadonlyDocument = processed.get(ast).document
const snapshot = new DocumentContext(processedDocument)
runtime.createPlainTextRenderer().render(snapshot.document)

const customHtml: string = composeHtml({ math: { render: tex => tex } }).render(
  snapshot.document
)

const snapshotNode = snapshot.document.children[0]

if (
  snapshotNode &&
  isKnownNode(snapshotNode) &&
  snapshotNode.kind === names.Stamp
) {
  // @ts-expect-error generated guards preserve snapshot payload ownership
  snapshotNode.data.effects.animations.push('rotate')
}

runtime.createExtractor({})
const mentions: string[] = output.references.mentions
const browserRuntime = await loadRuntime()
const browserParser = browserRuntime.createParser(presets.traq.v1)
const browserDocument: ParsedDocument = browserParser.parse('text').ast()
const browserSyntax: SyntaxTree = browserParser.parseWithSyntax('text').syntax
const browserOptions: PlainTextOptions = { whitespace: 'preserve' }
const embeddedKind: EmbeddedKind | undefined =
  output.references.embeddings[0]?.type
schema.createDocument(browserDocument)
browserRuntime.createPlainTextRenderer(browserOptions)
void [browserSyntax, embeddedKind]

browserRuntime.createExtractor({ origin: '' })
browserRuntime.createPlainTextRenderer({})
void [mentions, plainText, customHtml, processedText]
// @ts-expect-error The runtime package owns the shared browser runtime's lifetime.
browserRuntime.dispose()
// @ts-expect-error Extractor has no host AST parsing API
extractor.parse('x')
// @ts-expect-error ExtractorOptions are generated from Rust
runtime.createExtractor({ origin: 4 })
runtime.dispose()
