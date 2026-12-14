import { v1 } from '@traq-flavored-markdown/profile-traq'
import { schema } from '@traq-flavored-markdown/profile-traq/nodes'
import {
  loadRuntime as browserRuntime,
  createTraqRuntime
} from '@traq-flavored-markdown/runtime-traq'
import {
  type GrammarRecipe,
  createRuntime as runtime
} from '@traq-flavored-markdown/sdk'

export {
  analyzeMessage,
  endsWithResourceLink
} from '@traq-flavored-markdown/profile-traq/messages'
export { definitions, schema } from '@traq-flavored-markdown/profile-traq/nodes'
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
export const createProcessingRuntime = (bytes: Uint8Array) =>
  createTraqRuntime(bytes, schema)
export const loadRuntime = () => browserRuntime(schema)

export const isKnownNode = schema.isKnownNode.bind(schema)
