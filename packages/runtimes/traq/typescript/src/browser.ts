import { MarkdownError } from '@traq-flavored-markdown/sdk'

import { type BundledRuntime, createBundledRuntime } from './bundled.js'

export * from './processing.js'

export type BrowserRuntime = Pick<
  BundledRuntime,
  | 'getGrammarCatalog'
  | 'supportsProcessing'
  | 'createParser'
  | 'grammar'
  | 'createExtractor'
  | 'createPlainTextRenderer'
>

let sharedRuntime: Promise<BrowserRuntime> | undefined

/** Loads the packaged Wasm once and keeps its runtime alive for this page. */
export function loadRuntime(): Promise<BrowserRuntime> {
  return (sharedRuntime ??= (async () => {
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

    const wasm = await WebAssembly.compile(await response.arrayBuffer())
    const runtime = await createBundledRuntime(wasm)

    return Object.freeze({
      getGrammarCatalog: runtime.getGrammarCatalog,
      supportsProcessing: runtime.supportsProcessing,
      createParser: runtime.createParser,
      grammar: runtime.grammar,
      createExtractor: runtime.createExtractor,
      createPlainTextRenderer: runtime.createPlainTextRenderer
    })
  })().catch(error => {
    sharedRuntime = undefined
    if (error instanceof MarkdownError) throw error

    throw new MarkdownError(
      { code: 'transport_error', message: 'Unable to load Wasm' },
      'load',
      error
    )
  }))
}
