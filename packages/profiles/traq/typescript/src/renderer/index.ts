import {
  type DeferredDocument,
  type DocumentConsumer,
  type DocumentContext,
  type DocumentInput,
  type ResultRef,
  isDeferredDocument,
  registerDocumentConsumer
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
import { normalizeTraqOrigin } from '../traq/messages/resource-links.js'
import {
  type HtmlRendererOptions,
  type ResolvedOptions,
  resolveOptions
} from '../traq/profile/options.js'
import { configureCondensed } from '../traq/views/condensed.js'
import { messageRenderPlan } from '../traq/views/plan.js'
import { configureSpacing } from '../traq/views/spacing.js'
import type { MessageRenderer, MessageRendererOptions } from './types.js'

export type {
  HtmlPlugins,
  HtmlRendererOptions
} from '../traq/profile/options.js'
export type { MessageRenderer, MessageRendererOptions } from './types.js'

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

  const resourceOrigin = normalizeTraqOrigin(origin)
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

  function prepare(document: DocumentInput) {
    const analysis = analyzeMessage(
      document,
      resourceOrigin,
      resolvedOptions.links.standard.validateLink,
      schema
    )

    let plan: ReturnType<typeof messageRenderPlan> | undefined
    return {
      analysis,
      renderPlan: () =>
        (plan ??= messageRenderPlan(analysis, resolvedOptions.labels))
    }
  }

  type Preparation = ReturnType<typeof prepare>
  const preparations = new WeakMap<DocumentContext, Preparation>()

  function consume<T>(
    project: (prepared: Preparation) => T
  ): DocumentConsumer<T> {
    function run(document: DeferredDocument): ResultRef<T>
    function run(document: DocumentInput): T
    function run(document: DeferredDocument | DocumentInput) {
      if (isDeferredDocument(document)) {
        return document[registerDocumentConsumer](context => {
          // The SDK shares this context across the callbacks in one collection.
          let prepared = preparations.get(context)
          if (!prepared) {
            prepared = prepare(context)
            preparations.set(context, prepared)
          }

          return project(prepared)
        })
      }

      return project(prepare(document))
    }

    return run
  }

  return Object.freeze({
    renderStandard: consume(({ analysis, renderPlan }) => {
      const { roots, omittedNodes } = renderPlan()
      return standardView.createSession(analysis.context).render({
        roots,
        omittedNodes
      })
    }),
    renderCondensed: consume(({ analysis, renderPlan }) =>
      condensedView.createSession(analysis.context).render({
        ...renderPlan(),
        rootSeparator: ' '
      })
    ),
    extractResourceLinks: consume(({ analysis }) => analysis.resourceLinks)
  })
}
