import type {
  DeepReadonly,
  NodeVariant,
  ReadonlyNode,
  Span
} from '@traq-flavored-markdown/core'
import { utf8ByteLength } from '@traq-flavored-markdown/core/validation'

import {
  type SourceSyntax,
  type SyntaxMarker,
  type SyntaxSpan,
  isSyntaxRecords
} from '../generated/protocol.js'
import type { ParsedDocument } from './types.js'

export interface ParsedSyntax<V extends NodeVariant = NodeVariant> {
  readonly document: ParsedDocument<V>
  readonly syntax: DeepReadonly<SyntaxTable>
  syntaxFor(node: ReadonlyNode): DeepReadonly<NodeSyntax>
}

export interface NodeSyntax {
  readonly source: DeepReadonly<SourceSyntax> | null
}

export interface SyntaxTable {
  readonly nodes: readonly NodeSyntax[]
  readonly detached: readonly DeepReadonly<SyntaxMarker>[]
}

/** Bind source facts to the owned snapshot before returning a transport result. */
export function bindSyntax<V extends NodeVariant>(
  document: ParsedDocument<V>,
  input: unknown
): ParsedSyntax<V> {
  if (!isSyntaxRecords(input)) throw new TypeError('Invalid syntax response')

  const source = document.source

  const fail = (): never => {
    throw new TypeError('Invalid syntax response')
  }

  const span = (input: SyntaxSpan): Readonly<Span> => {
    source.assertSpan(input)
    return Object.freeze({ start: input.start, end: input.end })
  }

  const marker = (input: SyntaxMarker): DeepReadonly<SyntaxMarker> => {
    const columns = input.columns ?? undefined
    const text = input.text ?? undefined

    if (
      input.kind === 'prefix' &&
      (columns === undefined || text === undefined)
    ) {
      return fail()
    }

    if (columns !== undefined && columns > source.byteLength * 4 + 4) {
      return fail()
    }

    if (text !== undefined && utf8ByteLength(text) > source.byteLength * 4) {
      return fail()
    }

    return Object.freeze({
      kind: input.kind,
      spans: Object.freeze(input.spans.map(span)),
      ...(columns === undefined ? {} : { columns }),
      ...(text === undefined ? {} : { text })
    })
  }

  const facts = (
    input: SourceSyntax | null | undefined
  ): DeepReadonly<SourceSyntax> | null => {
    if (input === undefined) return fail()
    if (input === null) return null

    return Object.freeze({
      content: Object.freeze(input.content.map(span)),
      markers: Object.freeze(input.markers.map(marker))
    })
  }

  if (input.nodes.length !== document.nodeCount) return fail()

  const syntax = Object.freeze({
    nodes: Object.freeze(
      input.nodes.map(value => Object.freeze({ source: facts(value) }))
    ),
    detached: Object.freeze(input.detached.map(marker))
  })

  return Object.freeze({
    document,
    syntax,

    syntaxFor(node: ReadonlyNode) {
      return syntax.nodes[document.id(node)] ?? fail()
    }
  })
}
