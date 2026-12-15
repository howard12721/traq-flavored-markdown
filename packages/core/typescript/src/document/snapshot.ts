import type {
  ReadonlyDocument as Document,
  MutableNode,
  ReadonlyNode as Node,
  NodeVariant
} from '../ast.js'
import { dataField, utf8ByteLength } from '../boundary.js'
import { JsonBoundaryError, JsonSnapshot } from '../bounded-json.js'
import type { DocumentLimits } from '../document.js'
import { DocumentValidationError } from '../errors.js'
import { SourceText } from '../source.js'

export type Location<Variant extends NodeVariant = NodeVariant> = {
  readonly ancestors: readonly Node<Variant>[]
  readonly index: number
  readonly path: string
}

function plainRecord(
  value: unknown,
  path: string,
  fields: readonly string[]
): asserts value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new DocumentValidationError('Expected a JSON document object', {
      path
    })
  }

  const prototype = Object.getPrototypeOf(value)
  if (prototype !== Object.prototype && prototype !== null) {
    throw new DocumentValidationError('Expected a JSON document object', {
      path
    })
  }

  for (const key in value) {
    if (!Object.hasOwn(value, key)) continue

    if (!fields.includes(key)) {
      throw new DocumentValidationError(
        'Unexpected document property: ' + key.slice(0, 80),
        { path }
      )
    }

    documentField(value, key, path)
  }
}

function documentField(value: object, key: string, path = '$'): unknown {
  try {
    return dataField(value, key)
  } catch (cause) {
    throw new DocumentValidationError('JSON accessors are not supported', {
      path: path + '.' + key,
      cause
    })
  }
}

function payloadFailure(cause: unknown): never {
  if (!(cause instanceof JsonBoundaryError)) throw cause

  const resource =
    cause.reason === 'bytes'
      ? 'payload_bytes'
      : cause.reason === 'depth'
        ? 'payload_depth'
        : cause.reason === 'values'
          ? 'payload_values'
          : undefined

  const message =
    cause.reason === 'bytes'
      ? 'Document payload byte limit exceeded'
      : cause.message

  throw new DocumentValidationError(message, {
    path: cause.path,
    resource,
    cause
  })
}

export interface FlatRecord {
  readonly node: Node
  readonly parent: number
  readonly end: number
}

/** Preorder input supplied by a document codec. IDs belong to this snapshot. */
export class FlatInput {
  constructor(
    readonly source: string,
    readonly records: readonly FlatRecord[]
  ) {}
}

export function snapshotDocument(
  document: Document | FlatInput,
  limits: Readonly<DocumentLimits>
) {
  const ids = new WeakMap<object, number>()
  const records: { node: Node; parent: number; end: number; index: number }[] =
    []

  plainRecord(limits, '$.limits', [
    'sourceBytes',
    'payloadBytes',
    'nodes',
    'depth'
  ])

  const limit = (name: keyof DocumentLimits) => {
    const value = documentField(limits, name, '$.limits')
    if (
      typeof value !== 'number' ||
      !Number.isSafeInteger(value) ||
      value < 0
    ) {
      throw new DocumentValidationError(
        'Document limits must be finite nonnegative integers',
        { path: '$.limits.' + name }
      )
    }

    return value
  }

  const bound: DocumentLimits = {
    sourceBytes: limit('sourceBytes'),
    payloadBytes: limit('payloadBytes'),
    nodes: limit('nodes'),
    depth: limit('depth')
  }

  const flat =
    document instanceof FlatInput
      ? documentField(document, 'records')
      : undefined

  if (document instanceof FlatInput && !Array.isArray(flat)) {
    throw new DocumentValidationError('Invalid flat records')
  }

  const table = Array.isArray(flat) ? flat : undefined

  if (!table) plainRecord(document, '$', ['source', 'children'])
  const source = documentField(document, 'source')
  const children = table ? [] : documentField(document, 'children')

  if (typeof source !== 'string') {
    throw new DocumentValidationError('Invalid document source', {
      path: '$.source'
    })
  }

  try {
    if (
      source.length > bound.sourceBytes ||
      utf8ByteLength(source) > bound.sourceBytes
    ) {
      throw new DocumentValidationError('Document source byte limit', {
        path: '$.source',
        resource: 'source_bytes'
      })
    }
  } catch (cause) {
    if (cause instanceof DocumentValidationError) throw cause

    throw new DocumentValidationError('Text contains an unpaired surrogate', {
      path: '$.source',
      cause
    })
  }

  const sourceText = new SourceText(source)

  if (!Array.isArray(children)) {
    throw new DocumentValidationError('Invalid document children', {
      path: '$.children'
    })
  }

  const payloads = new JsonSnapshot({
    bytes: bound.payloadBytes,
    depth: bound.depth
  })

  let count = 0

  const copy = (
    nodes: readonly unknown[],
    start: number,
    end: number,
    parent: number,
    depth: number,
    parentPath: string,
    until = table?.length ?? 0
  ): Node[] => {
    const length = nodes.length
    if (depth >= bound.depth && (length || (table && records.length < until))) {
      throw new DocumentValidationError('Document depth limit', {
        path: parentPath,
        resource: 'depth'
      })
    }

    if ((table?.length ?? length) > bound.nodes - count) {
      throw new DocumentValidationError('Document node limit', {
        path: parentPath,
        resource: 'nodes'
      })
    }

    if (!table) count += length
    let previousEnd = start
    const result: Node[] = []

    for (
      let index = 0;
      table ? records.length < until : index < length;
      index++
    ) {
      const path = `${parentPath}.children[${index}]`

      const id = records.length
      let node: unknown
      let stop = id + 1

      if (table) {
        const row = documentField(table, String(id), '$.records')
        plainRecord(row, path, ['parent', 'end', 'node'])
        const bound = documentField(row, 'end', path)

        if (
          documentField(row, 'parent', path) !== parent ||
          typeof bound !== 'number' ||
          !Number.isSafeInteger(bound) ||
          bound <= id ||
          bound > until
        ) {
          throw new DocumentValidationError('Invalid flat subtree', { path })
        }

        stop = bound
        node = documentField(row, 'node', path)
        plainRecord(node, path, ['kind', 'span', 'data'])
      } else {
        node = documentField(nodes, String(index), parentPath + '.children')
        plainRecord(node, path, ['kind', 'span', 'data', 'children'])
      }

      const wireKind = documentField(node, 'kind', path)
      const originalSpan = documentField(node, 'span', path)
      if (
        typeof wireKind !== 'string' ||
        !Object.hasOwn(node, 'data') ||
        !originalSpan
      ) {
        throw new DocumentValidationError('Invalid document node', { path })
      }

      plainRecord(originalSpan, path + '.span', ['start', 'end'])

      const spanStart = documentField(originalSpan, 'start', path + '.span')
      const spanEnd = documentField(originalSpan, 'end', path + '.span')

      if (
        typeof spanStart !== 'number' ||
        typeof spanEnd !== 'number' ||
        spanStart < previousEnd ||
        spanEnd < spanStart ||
        spanEnd > end ||
        !sourceText.isBoundary(spanStart) ||
        !sourceText.isBoundary(spanEnd)
      ) {
        throw new DocumentValidationError('Invalid document span', {
          path: path + '.span'
        })
      }

      const span = { start: spanStart, end: spanEnd }

      if (ids.has(node)) {
        throw new DocumentValidationError('Document nodes must form a tree', {
          path
        })
      }

      ids.set(node, id)
      previousEnd = span.end
      const children = table
        ? stop > id + 1
          ? []
          : undefined
        : documentField(node, 'children', path)
      if (children !== undefined && !Array.isArray(children)) {
        throw new DocumentValidationError('Invalid document children', {
          path: path + '.children'
        })
      }

      let data: unknown

      try {
        payloads.string(wireKind, path + '.kind')

        data = payloads.snapshot(
          documentField(node, 'data', path),
          path + '.data'
        )
      } catch (cause) {
        payloadFailure(cause)
      }

      const snapshot: MutableNode = {
        kind: wireKind,
        span: Object.freeze(span),
        data
      }
      ids.set(snapshot, id)
      const record = { node: snapshot, parent, end: id + 1, index }
      records.push(record)

      if (children !== undefined) {
        const nested = copy(
          children,
          span.start,
          span.end,
          id,
          depth + 1,
          path,
          stop
        )

        record.end = records.length
        Object.defineProperty(snapshot, 'children', {
          value: nested,
          enumerable: true
        })
      }

      result.push(Object.freeze(snapshot))
    }

    Object.freeze(result)
    return result
  }

  const ownedDocument = Object.freeze({
    source: sourceText.text,
    children: copy(children, 0, sourceText.byteLength, -1, 0, '$')
  })

  return {
    document: ownedDocument,
    source: sourceText,
    ids,
    records
  }
}
