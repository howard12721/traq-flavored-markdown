import { file } from 'bun'

import { createRuntime, presets } from '../../../../support/traq-markdown.ts'

export const wasmBytes = await file(
  new URL(
    import.meta.resolve('@traq-flavored-markdown/runtime-traq/parser.wasm')
  )
).bytes()

const runtime = await createRuntime(wasmBytes)
export const parser = runtime.createParser(presets.traq.v1)
export const commonParser = () => runtime.createParser(presets.commonmark)
