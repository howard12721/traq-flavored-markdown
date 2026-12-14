import { deepStrictEqual } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { argv } from 'node:process'

import { names } from '@traq-flavored-markdown/plugin-traq/nodes'
import { analyzeForEditing } from '@traq-flavored-markdown/profile-traq/editor'
import { createRuntime } from '@traq-flavored-markdown/runtime-traq/node'
import {
  planReferenceEmbedding,
  unembedReferences
} from '@traq-flavored-markdown/runtime-traq/processing'

import {
  createHtmlRenderer,
  presets
} from '../../../../../tests/support/markdown-host.ts'

const check = (condition: unknown, message: string) => {
  if (!condition) throw new Error(message)
}

const readBytes = async (url: URL) => new Uint8Array(await readFile(url))

for (const dependency of ['highlight.js', 'katex']) {
  let installed = false

  try {
    import.meta.resolve(dependency)
    installed = true
  } catch {}

  check(
    !installed,
    dependency + ' should be optional for runtime and custom renderers'
  )
}

const bytes = await readBytes(
  new URL(
    import.meta.resolve('@traq-flavored-markdown/runtime-traq/parser.wasm')
  )
)

const runtime = await createRuntime()
const parser = runtime.createParser(presets.traq.v1)
const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))

const hash = [...digest]
  .map(byte => byte.toString(16).padStart(2, '0'))
  .join('')

const expectedHash = argv[2]
check(hash === expectedHash, 'Packed Wasm hash does not match the contract')

try {
  const captured = parser.parseWithSyntax('😀 **hello**')
  const editing = analyzeForEditing(captured)

  const strong = editing.nodes.find(
    entry => entry.node.kind === 'commonmark.strong'
  )!

  deepStrictEqual(
    strong.content,
    [{ from: 5, to: 10 }],
    'Packed editor ranges must use original UTF-16 coordinates'
  )

  check(
    captured.syntaxFor(strong.node).source !== null,
    'Packed source facts did not bind to the document'
  )

  check(
    parser.parseInline(':stamp:').ast().document.children[0]?.kind ===
      names.Stamp,
    'Packed parser did not parse injected traQ syntax'
  )

  check(
    createHtmlRenderer({
      math: { render: tex => '<math>' + tex + '</math>' }
    }).render(parser.parseInline('$x$').ast()) === '<math>x</math>',
    'Custom adapters should work without bundled dependencies'
  )

  const extractor = runtime.createExtractor({ origin: '' })

  check(
    runtime
      .createPlainTextRenderer()
      .render(parser.parse('**hello**').ast()) === 'hello',
    'Packed native text renderer failed'
  )

  deepStrictEqual(
    extractor.extract(parser.parse('**hello**').ast()),
    {
      messageText: '**hello**',
      attachments: [],
      citations: [],
      references: {
        mentions: [],
        groupMentions: [],
        channelLinks: [],
        embeddings: []
      }
    },
    'Packed extractor returned an unexpected result'
  )

  const input = parser.parse(
    '@alice !{"type":"channel","id":"00000000-0000-0000-0000-000000000001","raw":"#general"}'
  )
  const plan = planReferenceEmbedding(input)
  const restored = unembedReferences(input)
  const edits = input.collect()

  check(
    edits.get(plan).candidates[0]?.name === 'alice',
    'Packed embedding plan missed an unresolved reference'
  )
  check(
    edits.get(restored) === '@alice #general',
    'Packed restoration did not preserve the reference label'
  )
} finally {
  runtime.dispose()
}

console.log('Packed TypeScript consumer passed')
