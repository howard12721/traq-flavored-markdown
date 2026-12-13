import type { DocumentInput, NodeVariant } from './ast.js'
import type { DocumentContext } from './document.js'

declare const resultType: unique symbol

export const registerDocumentConsumer = Symbol('registerDocumentConsumer')

export interface ResultRef<T> {
  readonly [resultType]: T
}

/** Accepts work that needs the validated document once it becomes available. */
export interface DeferredDocument<V extends NodeVariant = NodeVariant> {
  [registerDocumentConsumer]<T>(
    consume: (document: DocumentContext<V>) => T
  ): ResultRef<T>
}

export function isDeferredDocument(value: unknown): value is DeferredDocument {
  return (
    typeof value === 'object' &&
    value !== null &&
    registerDocumentConsumer in value
  )
}

export interface DocumentConsumer<T, Args extends unknown[] = []> {
  (document: DeferredDocument, ...args: Args): ResultRef<T>
  (document: DocumentInput, ...args: Args): T
}

export function documentConsumer<T, Args extends unknown[]>(
  consume: (document: DocumentInput, ...args: Args) => T
): DocumentConsumer<T, Args> {
  function run(document: DeferredDocument, ...args: Args): ResultRef<T>
  function run(document: DocumentInput, ...args: Args): T

  function run(document: DeferredDocument | DocumentInput, ...args: Args) {
    if (isDeferredDocument(document)) {
      return document[registerDocumentConsumer](context =>
        consume(context, ...args)
      )
    }

    return consume(document, ...args)
  }

  return run
}
