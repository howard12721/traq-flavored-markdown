import { v1 } from '@traq-flavored-markdown/profile-traq'
import { schema } from '@traq-flavored-markdown/profile-traq/nodes'
import {
  attachProcessing,
  processingExtension
} from '@traq-flavored-markdown/runtime-traq/processing'
import {
  type GrammarRecipe,
  createRuntime as runtime
} from '@traq-flavored-markdown/sdk'

export {
  analyzeMessage,
  endsWithResourceLink
} from '@traq-flavored-markdown/profile-traq/messages'
export { definitions, schema } from '@traq-flavored-markdown/profile-traq/nodes'
export { loadRuntime } from '@traq-flavored-markdown/runtime-traq/browser'
export {
  createHtmlPreset,
  createHtmlRenderer,
  createMessageRenderer
} from '@traq-flavored-markdown/profile-traq/renderer'

export type {
  HtmlPlugins,
  HtmlRendererOptions,
  MessageRenderer,
  MessageRendererOptions
} from '@traq-flavored-markdown/profile-traq/renderer'

const commonmarkRecipe: GrammarRecipe = {
  plugins: ['commonmark/core', 'commonmark/html'],
  before: [
    {
      phase: 'inline',
      rule: 'commonmark/html/html',
      anchor: 'commonmark/core/entity'
    },
    {
      phase: 'block',
      rule: 'commonmark/html/html',
      anchor: 'commonmark/core/heading'
    }
  ]
}

export const presets = {
  commonmark: commonmarkRecipe,
  traq: { v1 }
}
export const createRuntime = (bytes: Uint8Array) => runtime(bytes, schema)
export const createProcessingRuntime = async (bytes: Uint8Array) => {
  const base = await runtime(bytes, schema, {
    extensions: [processingExtension]
  })

  return Object.freeze({ ...base, ...attachProcessing(base) })
}

export const isKnownNode = schema.isKnownNode.bind(schema)
