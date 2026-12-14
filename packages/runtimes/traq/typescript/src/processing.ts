import {
  type DeferredDocument,
  type DocumentConsumer,
  type DocumentSchema,
  type NodeVariant,
  type ResultRef,
  isDeferredDocument
} from '@traq-flavored-markdown/core'
import {
  type DocumentBuilder,
  type DocumentInput,
  type Runtime,
  type RuntimeOptions,
  type WasmOperation,
  type WasmSession,
  createRuntime,
  projectWasm
} from '@traq-flavored-markdown/sdk'

import { operations, processingExtension } from './generated/abi.js'
import {
  type Extraction,
  type ExtractorOptions,
  type PlainTextOptions,
  type ReferenceEmbeddingPlan,
  isExtraction,
  isReferenceEmbeddingPlan
} from './generated/processing.js'

export { processingExtension }
export { embedReferences, mentionsUser } from './reference-embedding.js'
export type {
  EmbeddedInfo,
  EmbeddedKind,
  Extraction,
  ExtractorOptions,
  PlainTextOptions,
  ReferenceEmbeddingCandidate,
  ReferenceEmbeddingPlan,
  ReferenceKind,
  References,
  WhitespacePolicy
} from './generated/processing.js'

const documentProjection = {
  extension: processingExtension,
  operation: operations.projectDocument
}

/** Requests the ordered name lookups for reference embedding. */
export function planReferenceEmbedding(document: DocumentBuilder) {
  return projectWasm(document, {
    ...documentProjection,
    request: { kind: 'planReferenceEmbedding' },
    decode: decodeReferenceEmbeddingPlan
  })
}

/** Requests the source Markdown with embedded references restored to labels. */
export function unembedReferences(document: DocumentBuilder) {
  return projectWasm(document, {
    ...documentProjection,
    request: { kind: 'unembedReferences' },
    decode: decodeText
  })
}

export interface Extractor {
  extract: DocumentConsumer<Extraction>
  dispose(): void
}

export interface PlainTextRenderer {
  render: DocumentConsumer<string>
  dispose(): void
}

export interface TraqProcessing {
  readonly supportsProcessing: boolean
  createExtractor(options?: ExtractorOptions): Extractor
  createPlainTextRenderer(options?: PlainTextOptions): PlainTextRenderer
}

export type TraqRuntime<V extends NodeVariant = NodeVariant> = Runtime<V> &
  TraqProcessing

export async function createTraqRuntime<V extends NodeVariant>(
  bytes: Uint8Array | WebAssembly.Module,
  schema: DocumentSchema<V>,
  options: RuntimeOptions = {}
): Promise<TraqRuntime<V>> {
  const runtime = await createRuntime(bytes, schema, {
    extensions: [processingExtension, ...(options.extensions ?? [])]
  })

  return Object.freeze({ ...runtime, ...attachProcessing(runtime) })
}

/** Binds the traQ operations to an SDK runtime registered with processingExtension. */
export function attachProcessing<V extends NodeVariant>(
  runtime: Runtime<V>
): TraqProcessing {
  const processing: TraqProcessing = {
    supportsProcessing: runtime.supportsExtension(processingExtension),

    createExtractor(options = {}) {
      const session = runtime.openExtension(
        processingExtension,
        operations.configureExtractor,
        options
      )

      const { run, dispose } = bindConsumer(
        session,
        operations.extract,
        { kind: 'extract', options: structuredClone(options) },
        decodeExtraction
      )

      return Object.freeze({ extract: run, dispose })
    },

    createPlainTextRenderer(options = {}) {
      const session = runtime.openExtension(
        processingExtension,
        operations.configureRenderer,
        options
      )

      const { run, dispose } = bindConsumer(
        session,
        operations.render,
        { kind: 'plainText', options: structuredClone(options) },
        decodeText
      )

      return Object.freeze({ render: run, dispose })
    }
  }

  return Object.freeze(processing)
}

function bindConsumer<T>(
  session: WasmSession,
  operation: WasmOperation<'document'> & { readonly params: readonly [] },
  request: unknown,
  decode: (value: unknown) => T
) {
  const consume = (document: DocumentInput) =>
    session.call(operation, document, decode)
  const projection = {
    ...documentProjection,
    request,
    decode,
    check: () => session.checkOpen(operation.name)
  }

  function run(document: DeferredDocument): ResultRef<T>
  function run(document: DocumentInput): T

  function run(document: DeferredDocument | DocumentInput) {
    if (isDeferredDocument(document)) {
      return projectWasm(document, projection, consume)
    }

    return consume(document)
  }

  return { run, dispose: session.dispose }
}

function decodeExtraction(value: unknown): Extraction {
  if (!isExtraction(value)) throw new TypeError('Malformed Wasm extraction')
  return value
}

function decodeReferenceEmbeddingPlan(value: unknown): ReferenceEmbeddingPlan {
  if (!isReferenceEmbeddingPlan(value)) {
    throw new TypeError('Malformed Wasm reference embedding plan')
  }
  return value
}

function decodeText(value: unknown): string {
  if (typeof value !== 'string') {
    throw new TypeError('Malformed Wasm text result')
  }

  return value
}
