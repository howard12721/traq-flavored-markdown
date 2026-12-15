import type {
  DocumentContext,
  DocumentInput,
  DocumentSchema
} from '@traq-flavored-markdown/core'
import { fields, object, string } from '@traq-flavored-markdown/core/validation'

import { isWireError } from '../generated/abi.js'
import { writeDocument } from './binary/document.js'
import type { Layout } from './binary/fields.js'
import {
  MarkdownError,
  type WireFailure,
  hasValidErrorDetail
} from './errors.js'
import { encodeRequest } from './json.js'
import type { WasmInput } from './types.js'

export function createRequestEncoder(
  schema: DocumentSchema,
  inputBytes: number,
  layout: Layout
) {
  const inputSchema = schema.withUnknownNodes()
  const documentRequests = new WeakMap<DocumentContext, Uint8Array>()

  return (kind: WasmInput, input: unknown): string | Uint8Array => {
    if (kind === 'text') {
      if (typeof input !== 'string') {
        throw new TypeError('Expected a text request')
      }

      return input
    }

    if (kind === 'json') return encodeRequest(input, inputBytes)

    const context = inputSchema.createDocument(input as DocumentInput)
    const cached = documentRequests.get(context)
    if (cached !== undefined) return cached

    let encoded: Uint8Array
    try {
      encoded = writeDocument(context, layout, inputBytes)
    } catch (cause) {
      if (cause instanceof RangeError) {
        throw new MarkdownError({
          code: 'resource_limit',
          resource: 'input_bytes',
          message: 'input_bytes limit exceeded'
        })
      }
      throw new MarkdownError(
        { code: 'invalid_document', message: 'Invalid binary document' },
        undefined,
        cause
      )
    }
    documentRequests.set(context, encoded)
    return encoded
  }
}

export function checkConfiguration(value: unknown, contractId: string) {
  if (!fields(value, { contractId: string })) {
    throw new TypeError('Malformed Wasm configuration reply')
  }

  if (value.contractId !== contractId) {
    throw new MarkdownError({
      code: 'contract_mismatch',
      message: 'Wasm instance has a different artifact contract'
    })
  }
}

export function decodeReply<Result>(
  reply: unknown,
  decode: (value: unknown) => Result
): { ok: Result } | { error: WireFailure } {
  if (!object(reply) || Object.keys(reply).length !== 1) {
    throw new Error('Malformed Wasm reply envelope')
  }

  if (Object.hasOwn(reply, 'error')) {
    if (!isWireError(reply.error) || !hasValidErrorDetail(reply.error)) {
      throw new Error('Malformed Wasm error')
    }

    return { error: reply.error }
  }

  if (!Object.hasOwn(reply, 'ok')) {
    throw new Error('Malformed Wasm reply envelope')
  }

  return { ok: decode(reply.ok) }
}
