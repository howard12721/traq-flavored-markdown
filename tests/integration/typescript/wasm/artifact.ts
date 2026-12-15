import type { DocumentLimits } from '@traq-flavored-markdown/core'
import { file } from 'bun'

export const wasmMetadata = (await file(
  new URL(
    import.meta.resolve('@traq-flavored-markdown/runtime-traq/contract.json')
  )
).json()) as {
  contractId: string
  protocolId: string
  limits: {
    document: DocumentLimits
    inputBytes: number
    memoryBytes: number
    outputBytes: number
  }
}

export const wasmBytes = await file(
  new URL(
    import.meta.resolve('@traq-flavored-markdown/runtime-traq/parser.wasm')
  )
).bytes()
