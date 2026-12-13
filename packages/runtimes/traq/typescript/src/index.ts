import type { DocumentSchema, NodeVariant } from '@traq-flavored-markdown/core'
import { MarkdownError } from '@traq-flavored-markdown/sdk'

import { type TraqRuntime, createTraqRuntime } from './processing.js'

export * from './processing.js'

export type BrowserRuntime<V extends NodeVariant = NodeVariant> = Pick<
  TraqRuntime<V>,
  | 'getGrammarCatalog'
  | 'supportsProcessing'
  | 'createParser'
  | 'grammar'
  | 'createExtractor'
  | 'createPlainTextRenderer'
>

let module: Promise<WebAssembly.Module> | undefined
const runtimes = new WeakMap<DocumentSchema, Promise<BrowserRuntime>>()

/** Loads the packaged Wasm once and keeps its Runtime alive for this page. */
export function loadRuntime<V extends NodeVariant>(
  schema: DocumentSchema<V>
): Promise<BrowserRuntime<V>> {
  const existing = runtimes.get(schema)
  if (existing) return existing as Promise<BrowserRuntime<V>>

  const loading = (module ??= (async () => {
    const response = await fetch(new URL('./parser.wasm', import.meta.url))
    if (!response.ok) {
      throw new MarkdownError(
        {
          code: 'transport_error',
          message: 'Unable to load Wasm: HTTP ' + response.status
        },
        'load'
      )
    }

    return WebAssembly.compile(await response.arrayBuffer())
  })().catch(error => {
    module = undefined
    throw error
  }))
    .then(async compiled => {
      const runtime = await createTraqRuntime(compiled, schema)

      const shared: BrowserRuntime<V> = {
        getGrammarCatalog: runtime.getGrammarCatalog,
        supportsProcessing: runtime.supportsProcessing,
        createParser: runtime.createParser,
        grammar: runtime.grammar,
        createExtractor: runtime.createExtractor,
        createPlainTextRenderer: runtime.createPlainTextRenderer
      }

      return Object.freeze(shared)
    })
    .catch(error => {
      runtimes.delete(schema)
      if (error instanceof MarkdownError) throw error

      throw new MarkdownError(
        { code: 'transport_error', message: 'Unable to load Wasm' },
        'load',
        error
      )
    })

  runtimes.set(schema, loading)
  return loading
}
