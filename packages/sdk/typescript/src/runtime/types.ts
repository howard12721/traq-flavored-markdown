import type {
  DeferredDocument,
  DocumentContext,
  DocumentInput,
  DocumentSchema,
  NodeVariant,
  ResultRef
} from '@traq-flavored-markdown/core'

import type { GrammarBuilder } from '../generated/grammar.js'
import type {
  Composition,
  GrammarCatalog,
  GrammarRecipe
} from '../generated/protocol.js'
import type { ParsedSyntax } from './syntax.js'

export type { DocumentInput } from '@traq-flavored-markdown/core'
export type { ParsedSyntax } from './syntax.js'

/** An immutable, validated result that all document consumers can reuse. */
export type ParsedDocument<V extends NodeVariant = NodeVariant> =
  DocumentContext<V>

export interface DocumentResults {
  get<T>(ref: ResultRef<T>): T
}

/** Collects operations over the same document before executing them together. */
export interface DocumentBuilder<
  V extends NodeVariant = NodeVariant
> extends DeferredDocument<V> {
  ast(): DocumentContext<V>
  materialize(): ResultRef<DocumentContext<V>>
  project<T>(consume: (document: DocumentContext<V>) => T): ResultRef<T>

  /** Computes the results requested at the time of the call. */
  collect(): DocumentResults
}

export interface Parser<V extends NodeVariant = NodeVariant> {
  parse(source: string): DocumentBuilder<V>
  parseInline(source: string): DocumentBuilder<V>
  parseWithSyntax(source: string): ParsedSyntax<V>
  parseInlineWithSyntax(source: string): ParsedSyntax<V>
  dispose(): void
}

export type WasmExports = Readonly<
  Record<
    string,
    {
      readonly params: readonly 'i32'[]
      readonly results: readonly 'i32'[]
    }
  >
>

/** A host binding registers the exports for a named extension contract. */
export interface WasmExtension {
  readonly name: string
  readonly id: string
  readonly exports: WasmExports
}

export interface RuntimeOptions {
  readonly extensions?: readonly WasmExtension[]
}

export type WasmInput = 'text' | 'json' | 'document'

export interface WasmOperation<Input extends WasmInput = WasmInput> {
  readonly name: string
  readonly export: string
  readonly input: Input
  readonly params: readonly 'i32'[]
}

export type WasmRequest<Input extends WasmInput> = Input extends 'text'
  ? string
  : Input extends 'document'
    ? DocumentInput
    : unknown

export type WasmArguments<Params extends readonly 'i32'[]> = {
  -readonly [K in keyof Params]: number
}

export interface WasmSession {
  checkOpen(operation: string): void
  call<Op extends WasmOperation, Result>(
    operation: Op,
    input: WasmRequest<Op['input']>,
    decode: (value: unknown) => Result,
    ...params: WasmArguments<Op['params']>
  ): Result
  dispose(): void
}

export interface Runtime<V extends NodeVariant = NodeVariant> {
  readonly schema: DocumentSchema<V>
  getGrammarCatalog(): GrammarCatalog
  createParser(source: GrammarSource): Parser<V>
  grammar(source?: GrammarSource): GrammarBuilder<V>
  supportsExtension(extension: Pick<WasmExtension, 'name' | 'id'>): boolean
  openExtension(
    extension: Pick<WasmExtension, 'name' | 'id'>,
    configure: WasmOperation<'json'> & { readonly params: readonly [] },
    options: unknown
  ): WasmSession
  dispose(): void
}

export type GrammarSource = Composition | GrammarRecipe
