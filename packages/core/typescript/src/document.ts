import type {
  ReadonlyDocument as Document,
  MutableDocument,
  ReadonlyNode as Node,
  NodeVariant
} from './ast.js'
import {
  type FlatInput,
  type FlatRecord,
  type Location,
  snapshotDocument
} from './document/snapshot.js'
import { DocumentValidationError } from './errors.js'
import { documentLimits } from './generated/limits.js'
import type { NodeDefinition } from './nodes.js'
import { type DocumentSchema, opaqueDocumentSchema } from './schema.js'
import type { SourceText } from './source.js'

export { documentLimits } from './generated/limits.js'

export interface DocumentLimits {
  sourceBytes: number
  payloadBytes: number
  nodes: number
  depth: number
}

export interface DocumentOptions<Variant extends NodeVariant = NodeVariant> {
  schema?: DocumentSchema<Variant> | undefined
  limits?: Readonly<DocumentLimits> | undefined
}

/** A validated, owned snapshot for one or more document operations.
 * The caller's mutable AST is never frozen or used as an unbounded validation cache.
 */
export class DocumentContext<Variant extends NodeVariant = NodeVariant> {
  readonly document: Document<Variant>
  readonly source: SourceText
  #snapshots: WeakMap<Node, Node>
  #origins: WeakMap<object, Node>
  #ids: Map<Node, number>
  #records: readonly (FlatRecord & { index: number })[]
  #validated = new Set<DocumentSchema>()
  #validating = false
  readonly #limits: Readonly<DocumentLimits>

  constructor(
    document: Document | FlatInput,
    options: DocumentOptions<Variant> & { schema: DocumentSchema<Variant> }
  )

  constructor(
    document: Document | FlatInput,
    ...options: NodeVariant extends Variant
      ? [options?: Omit<DocumentOptions<Variant>, 'schema'>]
      : never
  )

  constructor(
    document: Document | FlatInput,
    {
      schema = opaqueDocumentSchema as DocumentSchema<Variant>,
      limits = documentLimits
    }: DocumentOptions<Variant> = {}
  ) {
    const owned = snapshotDocument(document, limits, kind =>
      schema.canonicalKind(kind)
    )
    this.document = owned.document as unknown as Document<Variant>
    this.source = owned.source
    this.#limits = Object.freeze({ ...limits })
    this.#snapshots = owned.snapshots
    this.#origins = owned.origins
    this.#ids = owned.ids
    this.#records = owned.records

    this.withSchema(schema)
    Object.freeze(this)
  }

  /** Resolve either a caller node or a snapshot node; external nodes are rejected. */
  node(value: Node): Node<Variant> {
    const origin = this.#origins.get(value)
    const node = origin && this.#snapshots.get(origin)
    if (!node) throw new TypeError('Node does not belong to this document')

    return node as Node<Variant>
  }

  get nodeCount() {
    return this.#records.length
  }

  id(value: Node): number {
    const id = this.#ids.get(this.node(value))
    if (id === undefined) throw new DocumentValidationError('Missing node ID')
    return id
  }

  nodeAt(id: number): Node<Variant> {
    const record = this.#records[id]
    if (!Number.isSafeInteger(id) || !record) {
      throw new RangeError('Node ID out of range')
    }
    return record.node as Node<Variant>
  }

  *children(parent?: Node): Generator<Node<Variant>> {
    const first = parent ? this.id(parent) + 1 : 0
    const end = parent ? this.subtreeEnd(parent) : this.nodeCount
    for (let id = first; id < end; id = this.#records[id]!.end) {
      yield this.nodeAt(id)
    }
  }

  parent(node: Node) {
    const parent = this.#records[this.id(node)]!.parent
    return parent < 0 ? undefined : this.nodeAt(parent)
  }

  subtreeEnd(node: Node) {
    return this.#records[this.id(node)]!.end
  }

  nextSibling(node: Node) {
    const row = this.#records[this.id(node)]!
    return this.#records[row.end]?.parent === row.parent
      ? this.nodeAt(row.end)
      : undefined
  }

  location(value: Node): Location<Variant> {
    const row = this.#records[this.id(value)]!
    const ancestors: Node<Variant>[] = []
    let path = '.children[' + row.index + ']'

    for (let id = row.parent; id >= 0; id = this.#records[id]!.parent) {
      ancestors.push(this.nodeAt(id))
      path = '.children[' + this.#records[id]!.index + ']' + path
    }

    return Object.freeze({
      ancestors: Object.freeze(ancestors.reverse()),
      index: row.index,
      path: '$' + path
    })
  }

  hasDefinition(definition: NodeDefinition): boolean {
    return [...this.#validated].some(schema => schema.hasDefinition(definition))
  }

  /** Narrow owned, validated data without running its payload validator again. */
  matches<Selected extends NodeVariant>(
    node: Node,
    definition: NodeDefinition<Selected>
  ): node is Node & Node<Selected> {
    if (this.node(node) !== node) {
      throw new DocumentValidationError(
        'Only owned snapshot nodes can be narrowed'
      )
    }

    if (
      ![...this.#validated].some(schema => schema.hasDefinition(definition))
    ) {
      throw new DocumentValidationError(
        'Node contract has not been validated: ' + definition.kind
      )
    }

    return node.kind === definition.kind
  }

  /** Reuse ownership while checking an independently selected node schema. */
  withSchema<Selected extends NodeVariant>(
    schema: DocumentSchema<Selected>
  ): DocumentContext<Selected> {
    if ([...this.#validated].some(previous => previous.satisfies(schema))) {
      return this as unknown as DocumentContext<Selected>
    }

    if (this.#validating) {
      throw new DocumentValidationError('Document validation is not reentrant')
    }

    for (const previous of this.#validated) schema.assertCompatible(previous)

    this.#validating = true

    try {
      if (schema.hasAliases) {
        for (const node of this.#ids.keys()) {
          if (schema.canonicalKind(node.kind) !== node.kind) {
            return this.#withCanonicalKinds(schema)
          }
        }
      }

      schema.validate(this)
      this.#validated.add(schema)
    } finally {
      this.#validating = false
    }

    return this as unknown as DocumentContext<Selected>
  }

  #withCanonicalKinds<Selected extends NodeVariant>(
    schema: DocumentSchema<Selected>
  ): DocumentContext<Selected> {
    const context = new DocumentContext(this.document, {
      schema,
      limits: this.#limits
    })

    for (const previous of this.#validated) {
      previous.validate(context)
      context.#validated.add(previous)
    }

    // A render plan can refer to any snapshot from this document's lineage.
    for (const node of this.#ids.keys()) {
      const origin = this.#origins.get(node)
      if (!origin) throw new DocumentValidationError('Missing node origin')

      const replacement = context.node(node)
      this.#origins.set(replacement, origin)
      context.#snapshots.set(origin, replacement)
    }

    context.#origins = this.#origins
    return context
  }

  /** Explicit editing boundary: the returned draft shares no mutable data. */
  toMutable(): MutableDocument<Variant> {
    return structuredClone(this.document) as unknown as MutableDocument<Variant>
  }

  *walk(
    nodes: readonly Node<Variant>[] = this.document.children,
    descend: (node: Node<Variant>) => boolean = () => true
  ): Generator<Node<Variant>> {
    for (const root of nodes) {
      const first = this.id(root)
      const end = this.#records[first]!.end
      for (let id = first; id < end;) {
        const node = this.nodeAt(id)
        yield node
        id = node.children && !descend(node) ? this.#records[id]!.end : id + 1
      }
    }
  }
}
