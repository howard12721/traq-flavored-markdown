import { DocumentValidationError } from '@traq-flavored-markdown/core'
import { utf8ByteLength } from '@traq-flavored-markdown/core/validation'

import { MarkdownError } from './errors.js'
import { type createRequestEncoder, decodeReply } from './operation-codecs.js'
import type {
  WasmArguments,
  WasmExports,
  WasmOperation,
  WasmRequest,
  WasmSession
} from './types.js'
import { type RuntimeMetadata, WasmInstance } from './wasm-instance.js'

/** Request failures preserve the instance; invalid replies and traps close it. */
export function createTransport(
  module: WebAssembly.Module,
  encode: ReturnType<typeof createRequestEncoder>,
  metadata: RuntimeMetadata,
  exports: WasmExports,
  onDispose: (transport: WasmSession) => void
): WasmSession {
  let wasm: WasmInstance | undefined

  try {
    wasm = new WasmInstance(module, metadata, exports)
  } catch (cause) {
    if (cause instanceof MarkdownError) throw cause
    throw new MarkdownError(
      {
        code: 'transport_error',
        message: 'Unable to instantiate Wasm transport'
      },
      undefined,
      cause
    )
  }

  const transport: WasmSession = Object.freeze({ checkOpen, call, dispose })
  return transport

  function dispose() {
    if (!wasm) return
    wasm = undefined
    onDispose(transport)
  }

  function requireInstance(operation: string): WasmInstance {
    if (!wasm) {
      throw new MarkdownError(
        { code: 'disposed', message: 'Instance is disposed' },
        operation
      )
    }

    return wasm
  }

  function checkOpen(operation: string): void {
    requireInstance(operation)
  }

  function call<Op extends WasmOperation, Result>(
    descriptor: Op,
    input: WasmRequest<Op['input']>,
    decode: (value: unknown) => Result,
    ...params: WasmArguments<Op['params']>
  ): Result {
    const operation = descriptor.name
    checkOpen(operation)

    const signature = Object.hasOwn(exports, descriptor.export)
      ? exports[descriptor.export]
      : undefined
    if (!signature || signature.params.length !== descriptor.params.length) {
      throw new MarkdownError(
        {
          code: 'invalid_request',
          message: 'Operation export is outside the session contract'
        },
        operation
      )
    }

    let source: string | Uint8Array

    try {
      source = encode(descriptor.input, input)
    } catch (cause) {
      if (cause instanceof MarkdownError) throw cause.withOperation(operation)

      if (cause instanceof DocumentValidationError) {
        throw new MarkdownError(
          cause.resource
            ? {
                code: 'resource_limit',
                message: cause.message,
                path: cause.path,
                resource: cause.resource
              }
            : {
                code: 'invalid_document',
                message: cause.message,
                path: cause.path
              },
          operation,
          cause
        )
      }

      throw new MarkdownError(
        { code: 'invalid_request', message: 'Invalid request input' },
        operation,
        cause
      )
    }

    const { inputBytes, sourceBytes } = metadata.limits
    const sourceInput = descriptor.input === 'text' && sourceBytes <= inputBytes
    const byteLength =
      typeof source === 'string'
        ? checkInputBytes(
            source,
            operation,
            sourceInput ? sourceBytes : inputBytes,
            sourceInput ? 'source_bytes' : 'input_bytes'
          )
        : source.length

    if (
      params.length !== descriptor.params.length ||
      params.some(
        value =>
          !Number.isInteger(value) || value < -0x80000000 || value > 0x7fffffff
      )
    ) {
      throw new MarkdownError(
        { code: 'invalid_request', message: 'Invalid operation arguments' },
        operation
      )
    }

    // Input validation can run application code that disposes the session.
    const instance = requireInstance(operation)
    let reply: ReturnType<typeof decodeReply<Result>>

    try {
      reply = decodeReply(
        instance.call(descriptor.export, source, byteLength, params),
        decode
      )
    } catch (cause) {
      dispose()

      if (
        cause instanceof MarkdownError &&
        cause.code === 'contract_mismatch'
      ) {
        throw cause.withOperation(operation)
      }

      throw new MarkdownError(
        { code: 'transport_error', message: 'Wasm transport failed' },
        operation,
        cause
      )
    }

    if ('error' in reply) throw new MarkdownError(reply.error, operation)
    return reply.ok
  }
}

export function checkInputBytes(
  source: string,
  operation: string,
  byteLimit: number,
  resource: 'source_bytes' | 'input_bytes'
): number {
  if (source.length > byteLimit) {
    throw new MarkdownError(
      {
        code: 'resource_limit',
        resource,
        message: resource + ' limit exceeded'
      },
      operation
    )
  }

  let byteLength: number

  try {
    byteLength = utf8ByteLength(source)
  } catch (cause) {
    throw new MarkdownError(
      {
        code: 'invalid_utf8',
        message: 'Source contains an unpaired surrogate'
      },
      operation,
      cause
    )
  }

  if (byteLength > byteLimit) {
    throw new MarkdownError(
      {
        code: 'resource_limit',
        resource,
        message: resource + ' limit exceeded'
      },
      operation
    )
  }

  return byteLength
}
