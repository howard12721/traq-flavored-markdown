import { readFile } from 'node:fs/promises'

import { type BundledRuntime, createBundledRuntime } from './bundled.js'

/** Opens the packaged Wasm for a caller-managed Node.js or Bun runtime. */
export async function createRuntime(): Promise<BundledRuntime> {
  const wasm = await readFile(new URL('./parser.wasm', import.meta.url))
  return createBundledRuntime(wasm)
}
