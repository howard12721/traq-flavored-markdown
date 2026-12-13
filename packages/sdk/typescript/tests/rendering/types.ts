import type { ReadonlyDocument } from '@traq-flavored-markdown/core'
import { PluginDeclaration as Declaration } from '@traq-flavored-markdown/core/definitions'
import {
  PresetBuilder,
  type RenderContext,
  RenderPlugin,
  createRenderer
} from '@traq-flavored-markdown/core/renderer'
import {
  isKnownNode,
  names
} from '@traq-flavored-markdown/plugin-commonmark/nodes'
import { createHtmlPlugin } from '@traq-flavored-markdown/plugin-commonmark/renderer'
import type { ReferenceResolver } from '@traq-flavored-markdown/plugin-traq/renderer'

import * as rendering from '../../../../../tests/support/traq-markdown.ts'
import {
  createRuntime,
  presets
} from '../../../../../tests/support/traq-markdown.ts'

const runtime = await createRuntime(new Uint8Array())
const parser = runtime.createParser(presets.traq.v1)
const view = createRenderer(rendering.createHtmlPreset())
const directView = rendering.createHtmlRenderer()
const result: string = view.render(parser.parse('text').ast())

rendering.createHtmlRenderer({
  labels: { image: undefined },
  links: { validate: undefined },
  images: { validate: undefined, domains: ['example.test'] },
  presentation: { rawHtml: undefined },
  code: undefined
})

rendering.createHtmlRenderer({
  images: { validate: () => true, domains: undefined }
})

// @ts-expect-error Image options accept one validation policy at a time.
rendering.createHtmlRenderer({ images: { validate: () => true, domains: [] } })

const messageOptions: rendering.MessageRendererOptions = {
  origin: 'https://q.example.test'
}

const messageView: rendering.MessageRenderer =
  rendering.createMessageRenderer(messageOptions)

const standardView: rendering.MessageViewRenderer = messageView.standard
const renderedStandard: rendering.RenderedMessage = standardView.render(
  parser.parse('text').ast()
)

const messageHtml: string = renderedStandard.html

const condensedHtml: string = messageView.condensed.render(
  parser.parse('text').ast()
).html

const openDocument = {} as ReadonlyDocument
const openResult: string = view.render(openDocument)

const custom = createHtmlPlugin().withReplacedHandler(
  names.Link,
  (node, context) => {
    if (isKnownNode(node) && node.kind === names.Link) {
      const destination: string = node.data.destination
      return context.escape(destination) + context.renderChildren()
    }

    return context.fallback(node)
  }
)

const builder = new PresetBuilder().add(custom)
const declaration = Declaration.group('custom').plugin('annotation')

builder.add(
  new RenderPlugin(declaration).withHandler(
    'custom::annotation',
    (node, context) => context.renderChildren()
  )
)

const resolve: ReferenceResolver = ({ id }) => ({
  href: '#' + id,
  highlight: id === 'me'
})

createRenderer(
  rendering.createHtmlPreset({
    references: { resolve },
    math: { render: tex => tex },
    code: { highlight: code => ({ kind: 'content', html: code }) }
  })
)

// @ts-expect-error handlers return HTML strings
new RenderPlugin(declaration).withHandler('invalid', () => [])
// @ts-expect-error presets have runtime identity
createRenderer({})
// @ts-expect-error shared declarations are explicit objects
new RenderPlugin('name')
declare const context: RenderContext
const renderedChildren: string = context.renderChildren()

void [
  result,
  messageHtml,
  condensedHtml,
  openResult,
  renderedChildren,
  directView
]

// @ts-expect-error html returns a renderer; use createHtmlPreset for composition.
createRenderer(rendering.createHtmlRenderer())

const bothViews: rendering.RenderedMessageViews = messageView.render(
  parser.parse('text').ast()
)

const prepared: rendering.PreparedMessage = messageView.prepare(
  parser.parse('text').ast()
)
void [bothViews.standard.html, prepared.renderCondensed().html]
// @ts-expect-error Each message renderer exposes only render.
messageView.condensed.renderInline(parser.parse('text').ast())

// @ts-expect-error Core renderers also expose only render.
view.renderInline(parser.parseInline('text').ast())

// @ts-expect-error Child rendering has no inline mode.
context.inline([])
// @ts-expect-error Child rendering has no block mode.
context.blocks([])
