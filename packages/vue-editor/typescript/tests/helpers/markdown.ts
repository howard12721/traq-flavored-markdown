import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'

import {
  analyzeForEditing,
  describeSource
} from '@traq-flavored-markdown/profile-traq/editor'
import { afterAll, vi } from 'vitest'

import {
  createHtmlRenderer,
  createRuntime,
  presets
} from '../../../../../tests/support/traq-markdown.ts'
import { markdownFormats as formats } from '../../src/internal/markdown/formats.js'
import type { MarkdownFormat } from '../../src/internal/markdown/formats.js'
import { renderMarkdownWidget as widget } from '../../src/internal/markdown/widget.js'
import type { MarkdownServices } from '../../src/types.js'

// Real published parser bytes; no application loader, stores or network requests.
const runtime = await createRuntime(
  await readFile(
    createRequire(import.meta.url).resolve(
      '@traq-flavored-markdown/runtime-traq/parser.wasm'
    )
  )
)

afterAll(() => runtime.dispose())
export const markdownParser = runtime.createParser(presets.traq.v1)

export const analyzeMarkdownSource = (source: string) =>
  describeSource(analyzeForEditing(markdownParser.parseWithSyntax(source)))

const renderer = createHtmlRenderer()

export const renderPreview = vi.fn<MarkdownServices['render']>(
  (document, node) => renderer.createSession(document).render({ roots: [node] })
)

export const markdownServices: MarkdownServices = {
  analyze: analyzeMarkdownSource,
  render: renderPreview
}

export const markdownFormats = (source: string) =>
  formats(analyzeMarkdownSource(source))

export const renderMarkdownWidget = (
  format: Extract<MarkdownFormat, { kind: 'rendered-inline' }>
) => widget(format, renderPreview)

const render = (document: ReturnType<typeof markdownParser.parse>) => {
  const html = renderer.render(document)
  return { renderedText: document.collect().get(html) }
}

export const getMarkdownRenderer = () => ({
  render: (source: string) => render(markdownParser.parse(source))
})

export const renderInline = (source: string) =>
  render(markdownParser.parseInline(source))
