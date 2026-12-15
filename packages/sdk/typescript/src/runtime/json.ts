import {
  JsonBoundaryError,
  type JsonFailure,
  encodeJson
} from '@traq-flavored-markdown/core/validation'

import { MarkdownError } from './errors.js'

const maxRequestDepth = 256

const resources: Partial<Record<JsonFailure, string>> = {
  bytes: 'input_bytes',
  depth: 'request_depth',
  values: 'request_values'
}

/** The host boundary selects wire semantics and maps shared diagnostics to SDK errors. */
export function encodeRequest(value: unknown, byteLimit: number): string {
  try {
    return encodeJson(value, {
      bytes: byteLimit,
      depth: maxRequestDepth
    })
  } catch (cause) {
    if (!(cause instanceof JsonBoundaryError)) throw cause

    const resource = resources[cause.reason]

    throw new MarkdownError(
      resource
        ? {
            code: 'resource_limit',
            resource,
            message: cause.message,
            path: cause.path
          }
        : {
            code:
              cause.reason === 'unicode' ? 'invalid_utf8' : 'invalid_request',
            message: cause.message,
            path: cause.path
          },
      undefined,
      cause
    )
  }
}
