import {
  type DocumentInput,
  documentConsumer
} from '@traq-flavored-markdown/core'
import {
  PresetBuilder,
  createRenderer
} from '@traq-flavored-markdown/core/renderer'
import { createHtmlPlugin as createCommonmark } from '@traq-flavored-markdown/plugin-commonmark/renderer'
import { createHtmlPlugin as createExtensions } from '@traq-flavored-markdown/plugin-extensions/renderer'
import { createHtmlPlugin as createTraq } from '@traq-flavored-markdown/plugin-traq/renderer'

import { definitions, schema as profileSchema } from '../nodes.js'
import { analyzeMessage } from '../traq/messages/analysis.js'
import { normalizeTraqOrigin } from '../traq/messages/cards.js'
import {
  type HtmlRendererOptions,
  type ResolvedOptions,
  resolveOptions
} from '../traq/profile/options.js'
import { configureCondensed } from '../traq/views/condensed.js'
import { messageRenderPlan } from '../traq/views/plan.js'
import { configureSpacing } from '../traq/views/spacing.js'
import type {
  MessageRenderer,
  MessageRendererOptions,
  PreparedMessage,
  RenderedMessage
} from './types.js'

export type { MessageAnalysis, MessageLink } from '../traq/messages/analysis.js'
export type { ResourceCard } from '../traq/messages/cards.js'
export type {
  HtmlPlugins,
  HtmlRendererOptions
} from '../traq/profile/options.js'
export type {
  MessageRenderer,
  MessageRendererOptions,
  MessageViewRenderer,
  PreparedMessage,
  RenderedMessage,
  RenderedMessageViews
} from './types.js'

function buildPreset(
  { plugins = [], configurePlugins, ...options }: ResolvedOptions,
  condensed = false
) {
  const commonPlugin = configureSpacing(
    createCommonmark({
      ...options,
      ...options.links.standard,
      imageLinkLabel: options.labels.image
    }),
    definitions.Blockquote,
    options.xhtmlOut
  )

  const math = condensed ? options.condensedMath : options.math
  const extensionsPlugin = createExtensions(math ? { math } : {})

  const traqPlugin = createTraq({
    ...options,
    ...options.links.reference
  })

  const defaults = condensed
    ? configureCondensed(commonPlugin, extensionsPlugin, traqPlugin, options)
    : {
        common: commonPlugin,
        extensions: extensionsPlugin,
        traq: traqPlugin
      }

  const selected = configurePlugins?.(defaults) ?? defaults

  const builder = new PresetBuilder()
    .add(selected.common)
    .add(selected.extensions)
    .add(selected.traq)

  for (const plugin of plugins) builder.add(plugin)

  return builder.build()
}

/** Compose the standard HTML handlers with optional third-party plugins. */
export function createHtmlPreset(options?: HtmlRendererOptions) {
  return buildPreset(resolveOptions(options))
}

/** Create a renderer with the standard HTML handlers. */
export function createHtmlRenderer(options?: HtmlRendererOptions) {
  const resolved = resolveOptions(options)
  const schema = (resolved.schema ?? profileSchema)
    .withAliasesFrom(profileSchema)
    .withUnknownNodes()

  return createRenderer(buildPreset(resolved), { schema })
}

/** Create a message renderer with standard and condensed views from the same options. */
export function createMessageRenderer({
  origin,
  ...options
}: MessageRendererOptions): MessageRenderer {
  const parsedOrigin = new URL(origin)
  if (parsedOrigin.protocol !== 'http:' && parsedOrigin.protocol !== 'https:') {
    throw new TypeError('Expected an HTTP(S) origin')
  }

  const cardOrigin = normalizeTraqOrigin(origin)
  const resolvedOptions = resolveOptions(options)
  const schema = (resolvedOptions.schema ?? profileSchema)
    .withAliasesFrom(profileSchema)
    .withUnknownNodes()

  const standardView = createRenderer(buildPreset(resolvedOptions), {
    schema
  })

  const condensedView = createRenderer(buildPreset(resolvedOptions, true), {
    schema
  })

  function prepare(document: DocumentInput): PreparedMessage {
    const context = schema.createDocument(document)
    const standard = standardView.createSession(context)
    const condensed = condensedView.createSession(context)

    const analysis = analyzeMessage(
      context,
      cardOrigin,
      resolvedOptions.links.standard.validateLink,
      schema
    )

    const plan = messageRenderPlan(analysis, resolvedOptions.labels)

    const render = (compact: boolean): RenderedMessage => ({
      rawText: context.source.text,
      html: (compact ? condensed : standard).render({
        roots: plan.roots,
        omittedNodes: plan.omittedNodes,
        childText: compact ? plan.childText : undefined,
        rootSeparator: compact ? ' ' : ''
      }),
      cards: analysis.cards.map(card => ({ ...card }))
    })

    return Object.freeze({
      context,
      analysis,
      renderStandard: () => render(false),
      renderCondensed: () => render(true)
    })
  }

  return Object.freeze({
    prepare,

    render: documentConsumer(document => {
      const message = prepare(document)
      return {
        standard: message.renderStandard(),
        condensed: message.renderCondensed()
      }
    }),

    standard: Object.freeze({
      render: documentConsumer(document => prepare(document).renderStandard())
    }),
    condensed: Object.freeze({
      render: documentConsumer(document => prepare(document).renderCondensed())
    })
  })
}
