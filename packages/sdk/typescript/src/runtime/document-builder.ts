import {
  type DeferredDocument,
  type DocumentContext,
  type NodeVariant,
  type ResultRef,
  registerDocumentConsumer
} from '@traq-flavored-markdown/core'
import { object } from '@traq-flavored-markdown/core/validation'

import { MarkdownError } from './errors.js'
import { checkInputBytes } from './transport.js'
import type {
  DocumentBuilder,
  DocumentResults,
  WasmExtension,
  WasmOperation
} from './types.js'

type BatchOperation = WasmOperation<'json'> & {
  readonly params: readonly ['i32']
}

interface WasmProjection<T> {
  extension: Pick<WasmExtension, 'name' | 'id'>
  operation: BatchOperation
  request: unknown
  decode(value: unknown): T
  check?(): void
}

export interface ParserSession<V extends NodeVariant> {
  readonly sourceBytes: number
  parse(source: string, mode: number): DocumentContext<V>
  project<T>(
    projection: Pick<WasmProjection<unknown>, 'extension' | 'operation'>,
    request: unknown,
    decode: (value: unknown) => T,
    mode: number
  ): T
  decodeDocument(value: unknown): DocumentContext<V>
}

type Projection<V extends NodeVariant> =
  | { ref: ResultRef<unknown>; kind: 'ast' }
  | {
      ref: ResultRef<unknown>
      kind: 'host'
      consume: (value: DocumentContext<V>) => unknown
    }
  | {
      ref: ResultRef<unknown>
      kind: 'wasm'
      projection: WasmProjection<unknown>
    }

export class ParsedDocumentBuilder<
  V extends NodeVariant
> implements DocumentBuilder<V> {
  readonly #projections: Projection<V>[] = []

  constructor(
    private readonly session: ParserSession<V>,
    private readonly source: string,
    private readonly mode: number
  ) {}

  ast(): DocumentContext<V> {
    return this.session.parse(this.source, this.mode)
  }

  materialize(): ResultRef<DocumentContext<V>> {
    const ref = resultRef<DocumentContext<V>>()
    this.#projections.push({ ref, kind: 'ast' })

    return ref
  }

  project<T>(consume: (value: DocumentContext<V>) => T): ResultRef<T> {
    return this[registerDocumentConsumer](consume)
  }

  [registerDocumentConsumer]<T>(
    consume: (value: DocumentContext<V>) => T
  ): ResultRef<T> {
    const ref = resultRef<T>()
    this.#projections.push({ ref, kind: 'host', consume })

    return ref
  }

  projectWasm<T>(projection: WasmProjection<T>): ResultRef<T> {
    const ref = resultRef<T>()
    this.#projections.push({ ref, kind: 'wasm', projection })

    return ref
  }

  collect(): DocumentResults {
    const projections = this.#projections.slice()
    const native = projections.filter(task => task.kind === 'wasm')
    const needsAst = projections.length !== native.length
    const outputs = new Map<ResultRef<unknown>, unknown>()
    const first = native[0]?.projection
    let context: DocumentContext<V> | undefined

    if (first) {
      for (const { projection } of native) {
        projection.check?.()

        if (
          projection.extension.name !== first.extension.name ||
          projection.extension.id !== first.extension.id ||
          projection.operation.export !== first.operation.export
        ) {
          throw new MarkdownError(
            {
              code: 'invalid_request',
              message: 'Incompatible document projections'
            },
            first.operation.name
          )
        }
      }

      checkSource(this.source, first.operation.name, this.session.sourceBytes)
      context = this.session.project(
        first,
        {
          source: this.source,
          ast: needsAst,
          jobs: native.map(({ projection }) => projection.request)
        },
        value => {
          if (
            !object(value) ||
            !Array.isArray(value.results) ||
            value.results.length !== native.length ||
            Object.hasOwn(value, 'document') !== needsAst ||
            Object.keys(value).length !== (needsAst ? 2 : 1)
          ) {
            throw new TypeError('Malformed Wasm document projections')
          }

          for (const [index, { ref, projection }] of native.entries()) {
            outputs.set(ref, projection.decode(value.results[index]))
          }

          return needsAst
            ? this.session.decodeDocument(value.document)
            : undefined
        },
        this.mode
      )
    } else if (needsAst) {
      context = this.ast()
    }

    if (context) {
      for (const task of projections) {
        if (task.kind === 'ast') outputs.set(task.ref, context)
        if (task.kind === 'host') outputs.set(task.ref, task.consume(context))
      }
    }

    return Object.freeze({
      get<T>(ref: ResultRef<T>): T {
        if (!outputs.has(ref)) {
          throw new TypeError('No result for this reference')
        }

        return outputs.get(ref) as T
      }
    })
  }
}

export function projectWasm<T>(
  document: DocumentBuilder,
  projection: WasmProjection<T>
): ResultRef<T>
export function projectWasm<T>(
  document: DeferredDocument,
  projection: WasmProjection<T>,
  consume: (document: DocumentContext) => T
): ResultRef<T>
export function projectWasm<T>(
  document: DeferredDocument,
  projection: WasmProjection<T>,
  consume?: (document: DocumentContext) => T
): ResultRef<T> {
  if (document instanceof ParsedDocumentBuilder) {
    return document.projectWasm(projection)
  }
  if (!consume) {
    throw new TypeError('Wasm projection requires an SDK document builder')
  }

  return document[registerDocumentConsumer](consume)
}

function resultRef<T>(): ResultRef<T> {
  return Object.freeze({}) as ResultRef<T>
}

function checkSource(source: string, operation: string, sourceBytes: number) {
  if (typeof source !== 'string') {
    throw new MarkdownError(
      { code: 'invalid_request', message: 'Expected a text request' },
      operation
    )
  }

  checkInputBytes(source, operation, sourceBytes, 'source_bytes')
}
