import {
  type NodeVariant,
  schema
} from '@traq-flavored-markdown/profile-traq/nodes'
import { createRuntime } from '@traq-flavored-markdown/sdk'

import {
  type TraqRuntime,
  attachProcessing,
  processingExtension
} from './processing.js'

export type BundledRuntime = TraqRuntime<NodeVariant>

export async function createBundledRuntime(
  wasm: Uint8Array | WebAssembly.Module
): Promise<BundledRuntime> {
  const runtime = await createRuntime(wasm, schema, {
    extensions: [processingExtension]
  })

  return Object.freeze({ ...runtime, ...attachProcessing(runtime) })
}
