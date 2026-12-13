import { object } from '@traq-flavored-markdown/core/validation'

import { abiExports } from '../generated/abi.js'
import {
  abiVersion,
  documentLimits,
  inputBytes,
  outputBytes,
  protocolId
} from '../generated/artifact.js'
import { type GrammarCatalog, isGrammarCatalog } from '../generated/protocol.js'
import { MarkdownError } from './errors.js'
import type { WasmExports } from './types.js'

const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
const encoder = new TextEncoder()

export interface RuntimeMetadata {
  readonly contractId: string
  readonly catalog: GrammarCatalog
  readonly extensions: ReadonlyMap<string, string>
}

/** Checked ABI calls and bounded memory access for one independently owned instance. */
export class WasmInstance {
  readonly #memory: WebAssembly.Memory
  readonly #exports: WebAssembly.Exports
  readonly #functions = new Map<string, (...args: number[]) => unknown>()
  readonly metadata: RuntimeMetadata

  constructor(
    module: WebAssembly.Module,
    metadata?: RuntimeMetadata,
    sessionExports: WasmExports = {}
  ) {
    const exports = new WebAssembly.Instance(module, {}).exports
    if (!(exports.memory instanceof WebAssembly.Memory)) {
      throw new Error('Missing Wasm memory')
    }

    this.#memory = exports.memory
    this.#exports = exports
    this.addExports(abiExports)

    for (const [name, signature] of Object.entries(sessionExports)) {
      if (!Object.hasOwn(abiExports, name)) {
        this.#addExport(name, signature)
      }
    }

    this.metadata =
      metadata ??
      readMetadata(
        this.#readJSON(
          this.#invoke('contract_ptr'),
          this.#invoke('contract_len')
        )
      )
  }

  addExports(exports: WasmExports) {
    for (const [name, signature] of Object.entries(exports)) {
      this.#addExport(name, signature)
    }
  }

  #addExport(name: string, signature: WasmExports[string]) {
    const fn = this.#exports[name]
    if (
      this.#functions.has(name) ||
      typeof fn !== 'function' ||
      fn.length !== signature.params.length ||
      !signature.params.every(param => param === 'i32') ||
      signature.results.length !== 1 ||
      signature.results[0] !== 'i32'
    ) {
      throw new MarkdownError({
        code: 'contract_mismatch',
        message: 'Invalid Wasm export: ' + name
      })
    }

    this.#functions.set(name, (...args) => fn(...args))
  }

  call(
    name: string,
    source: string,
    byteLength: number,
    params: number[]
  ): unknown {
    const pointer = this.#invoke('input_ptr', byteLength)
    if (pointer === 0) throw new Error('Wasm rejected bounded input allocation')

    this.#memorySlice(pointer, byteLength).set(encoder.encode(source))
    const length = this.#invoke(name, ...params)
    return this.#readJSON(this.#invoke('output_ptr'), length)
  }

  #invoke(name: string, ...params: number[]): number {
    const fn = this.#functions.get(name)
    if (!fn) throw new Error('Missing Wasm export: ' + name)

    const result = fn(...params)
    if (typeof result !== 'number') {
      throw new Error('Invalid Wasm result: ' + name)
    }

    return result
  }

  #memorySlice(pointer: number, length: number): Uint8Array {
    if (
      !Number.isInteger(pointer) ||
      pointer < 0 ||
      !Number.isInteger(length) ||
      length < 0 ||
      pointer + length > this.#memory.buffer.byteLength
    ) {
      throw new Error('Wasm memory range is invalid')
    }

    return new Uint8Array(this.#memory.buffer, pointer, length)
  }

  #readJSON(pointer: number, length: number): unknown {
    if (length <= 0 || length > outputBytes) {
      throw new Error('Wasm output length is invalid')
    }

    return JSON.parse(decoder.decode(this.#memorySlice(pointer, length)))
  }
}

function readMetadata(value: unknown): RuntimeMetadata {
  const mismatch = (): never => {
    throw new MarkdownError({
      code: 'contract_mismatch',
      message: 'Wasm parser protocol does not match this SDK'
    })
  }

  if (
    !object(value) ||
    typeof value.contractId !== 'string' ||
    value.contractId.length === 0 ||
    value.protocolId !== protocolId ||
    value.abiVersion !== abiVersion ||
    !object(value.limits) ||
    !isGrammarCatalog(value.catalog)
  ) {
    return mismatch()
  }

  const limits = value.limits
  if (
    limits.inputBytes !== inputBytes ||
    limits.outputBytes !== outputBytes ||
    !object(limits.document)
  ) {
    return mismatch()
  }

  const document = limits.document

  if (
    !Object.entries(documentLimits).every(
      ([name, expected]) => document[name] === expected
    )
  ) {
    return mismatch()
  }

  const extensions = new Map<string, string>()
  if (value.extensions !== undefined) {
    if (!object(value.extensions)) return mismatch()

    for (const [name, id] of Object.entries(value.extensions)) {
      if (!name || typeof id !== 'string' || !id) return mismatch()
      extensions.set(name, id)
    }
  }

  return {
    contractId: value.contractId,
    catalog: value.catalog,
    extensions
  }
}
