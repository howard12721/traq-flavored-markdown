import { isRecord } from '../../workspace/infrastructure/json.ts'
import type { Direction } from './ir.ts'
import { type RawSchema, type Shape, shape } from './schema.ts'
import type { NodeRole, NodeStructure } from './structure.ts'

type NodeContract = {
  group: string
  schema: RawSchema
  structure: NodeStructure
}

type NodeManifest = { nodes: Record<string, NodeContract> }

type DocumentLimits = {
  sourceBytes: number
  payloadBytes: number
  nodes: number
  depth: number
}

type ArtifactLimits = {
  inputBytes: number
  outputBytes: number
  memoryBytes: number
  document: DocumentLimits
}

type Provenance = { sourceFingerprint: string }
type WasmType = 'i32'

type OperationResult =
  'configuration' | 'document' | 'extraction' | 'text' | 'processing' | 'syntax'

type Signature = { params: WasmType[]; results: WasmType[] }

export type Operation = {
  export: string
  input: 'text' | 'json'
  params: WasmType[]
  requestSchema?: string
  responseSchema?: string
  projectionResponses?: Record<string, string>
} & (
  | { result: 'configuration'; configuration: true }
  | { result: Exclude<OperationResult, 'configuration'>; configuration: false }
)

type Abi = {
  version: number
  operations: Record<string, Operation>
  exports: Record<string, Signature>
  error: RawSchema
}

export type ParserManifest = {
  abi: Abi
  limits: ArtifactLimits
  schemas: Record<string, RawSchema>
  directions: Record<string, Direction>
  grammarCatalog: RawSchema
}

type ProtocolManifest = Pick<ParserManifest, 'abi' | 'schemas' | 'directions'>

export type ArtifactMetadata = {
  contractId: string
  protocolId?: string
  extensions?: Record<string, string>
  catalog?: Record<string, unknown>
  provenance: Provenance
  limits: ArtifactLimits
}

export type ArtifactManifest = ArtifactMetadata &
  NodeManifest & {
    abi: Abi
    processing: Record<string, RawSchema>
    directions: Record<string, Direction>
    grammarCatalog?: { schema: RawSchema; value: Record<string, unknown> }
  }

function invalid(path: string): never {
  throw new TypeError('Invalid contract manifest: ' + path)
}

function record(value: unknown, path: string): Record<string, unknown> {
  if (!isRecord(value)) invalid(path)
  return value
}

function string(value: unknown, path: string): string {
  if (typeof value !== 'string') invalid(path)
  return value
}

function integer(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    invalid(path)
  }

  return value
}

function positive(value: unknown, path: string): number {
  const result = integer(value, path)
  if (result === 0) invalid(path)
  return result
}

function wasmTypes(value: unknown, path: string): WasmType[] {
  return strings(value, path).map((type, index) => {
    if (type !== 'i32') invalid(`${path}[${index}]`)
    return type
  })
}

function operationResult(value: unknown, path: string): OperationResult {
  if (
    value !== 'configuration' &&
    value !== 'document' &&
    value !== 'extraction' &&
    value !== 'text' &&
    value !== 'processing' &&
    value !== 'syntax'
  ) {
    invalid(path)
  }

  return value
}

function boolean(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') invalid(path)
  return value
}

function strings(value: unknown, path: string): string[] {
  if (!Array.isArray(value)) invalid(path)
  return value.map((entry, index) => string(entry, `${path}[${index}]`))
}

function entries<T>(
  value: unknown,
  path: string,
  parse: (value: unknown, path: string) => T
): Record<string, T> {
  return Object.fromEntries(
    Object.entries(record(value, path)).map(([key, entry]) => [
      key,
      parse(entry, `${path}.${key}`)
    ])
  )
}

function schema(value: unknown, path: string): RawSchema {
  const result = record(value, path)

  try {
    shape(result)
  } catch (cause) {
    throw new TypeError('Invalid contract schema: ' + path, { cause })
  }

  return result
}

const nodeRoles = ['block', 'inline', 'structural', 'opaque'] as const

function role(value: unknown, path: string): NodeRole {
  return nodeRoles.find(role => role === value) ?? invalid(path)
}

function structure(value: unknown, path: string): NodeStructure {
  const input = record(value, path),
    children = record(input.children, path + '.children')

  const kind = children.kind
  let result: NodeStructure['children']

  switch (kind) {
    case 'leaf':
    case 'any':
      result = { kind }
      break

    case 'roles':
      result = {
        kind,
        roles: strings(children.roles, path).map(value => role(value, path)),
        nonempty: boolean(children.nonempty, path)
      }

      break

    case 'types':
      result = {
        kind,
        types: strings(children.types, path),
        nonempty: boolean(children.nonempty, path)
      }

      break

    case 'sequence':
      result = {
        kind,
        prefix: strings(children.prefix, path + '.prefix'),
        rest: string(children.rest, path + '.rest'),
        ...(children.arityField === undefined
          ? {}
          : { arityField: string(children.arityField, path + '.arityField') })
      }

      break

    default:
      invalid(path + '.children.kind')
  }

  return { role: role(input.role, path + '.role'), children: result }
}

export function parseNodeManifest(value: unknown): NodeManifest {
  const input = record(value, '$')

  return {
    nodes: entries(input.nodes, '$.nodes', (value, path) => {
      const node = record(value, path)

      return {
        group: string(node.group, path + '.group'),
        schema: schema(node.schema, path + '.schema'),
        structure: structure(node.structure, path + '.structure')
      }
    })
  }
}

function parseArtifactLimits(value: unknown): ArtifactLimits {
  const limits = record(value, '$.limits')

  return {
    inputBytes: positive(limits.inputBytes, '$.limits.inputBytes'),
    outputBytes: positive(limits.outputBytes, '$.limits.outputBytes'),
    memoryBytes: positive(limits.memoryBytes, '$.limits.memoryBytes'),
    document: parseDocumentLimits(limits.document, '$.limits.document')
  }
}

export function parseArtifactMetadata(value: unknown): ArtifactMetadata {
  const input = record(value, '$')
  const provenance = record(input.provenance, '$.provenance')

  return {
    contractId: string(input.contractId, '$.contractId'),
    ...(input.protocolId !== undefined
      ? { protocolId: string(input.protocolId, '$.protocolId') }
      : {}),
    ...(input.extensions !== undefined
      ? { extensions: entries(input.extensions, '$.extensions', string) }
      : {}),
    ...(input.catalog !== undefined
      ? { catalog: record(input.catalog, '$.catalog') }
      : {}),
    provenance: {
      sourceFingerprint: string(
        provenance.sourceFingerprint,
        '$.provenance.sourceFingerprint'
      )
    },
    limits: parseArtifactLimits(input.limits)
  }
}

function parseProtocol(
  input: Record<string, unknown>,
  schemaField: 'processing' | 'schemas'
): ProtocolManifest {
  const abi = record(input.abi, '$.abi')
  const result: ProtocolManifest = {
    abi: {
      version: positive(abi.version, '$.abi.version'),
      error: schema(abi.error, '$.abi.error'),
      operations: entries(abi.operations, '$.abi.operations', (value, path) => {
        const operation = record(value, path)

        if (operation.input !== 'text' && operation.input !== 'json') {
          invalid(path + '.input')
        }

        const result = operationResult(operation.result, path + '.result')
        const configuration = boolean(
          operation.configuration,
          path + '.configuration'
        )
        if (configuration !== (result === 'configuration')) {
          invalid(path + '.configuration')
        }

        return {
          export: string(operation.export, path + '.export'),
          input: operation.input,
          params: wasmTypes(operation.params, path + '.params'),
          ...(result === 'configuration'
            ? { result, configuration: true as const }
            : { result, configuration: false as const }),
          ...(operation.requestSchema === undefined
            ? {}
            : {
                requestSchema: string(
                  operation.requestSchema,
                  path + '.requestSchema'
                )
              }),
          ...(operation.responseSchema === undefined
            ? {}
            : {
                responseSchema: string(
                  operation.responseSchema,
                  path + '.responseSchema'
                )
              }),
          ...(operation.projectionResponses === undefined
            ? {}
            : {
                projectionResponses: entries(
                  operation.projectionResponses,
                  path + '.projectionResponses',
                  string
                )
              })
        }
      }),
      exports: entries(abi.exports, '$.abi.exports', (value, path) => {
        const signature = record(value, path)

        return {
          params: wasmTypes(signature.params, path + '.params'),
          results: wasmTypes(signature.results, path + '.results')
        }
      })
    },
    schemas: entries(input[schemaField], '$.' + schemaField, schema),
    directions: entries(input.directions, '$.directions', (value, path) => {
      if (value !== 'request' && value !== 'response') invalid(path)
      return value
    })
  }

  for (const [name, operation] of Object.entries(result.abi.operations)) {
    const signature = result.abi.exports[operation.export]

    if (
      !signature ||
      JSON.stringify(signature.params) !== JSON.stringify(operation.params) ||
      signature.results.length !== 1 ||
      signature.results[0] !== 'i32'
    ) {
      invalid(`$.abi.operations.${name}.export`)
    }
  }

  validateOperationSchemas(
    result.abi.operations,
    result.schemas,
    result.directions,
    schemaField
  )

  return result
}

function requireWholeMemoryPages(limits: ArtifactLimits) {
  if (limits.memoryBytes % 65536 !== 0) invalid('$.limits.memoryBytes')
}

export function parseParserManifest(value: unknown): ParserManifest {
  const input = record(value, '$')
  const limits = parseArtifactLimits(input.limits)
  requireWholeMemoryPages(limits)

  return {
    ...parseProtocol(input, 'schemas'),
    limits,
    grammarCatalog: schema(input.grammarCatalog, '$.grammarCatalog')
  }
}

export function parseArtifactManifest(value: unknown): ArtifactManifest {
  const input = record(value, '$')
  const metadata = parseArtifactMetadata(input)
  requireWholeMemoryPages(metadata.limits)
  const { abi, schemas, directions } = parseProtocol(input, 'processing')
  const catalog =
    input.grammarCatalog === undefined
      ? undefined
      : record(input.grammarCatalog, '$.grammarCatalog')

  return {
    ...metadata,
    ...parseNodeManifest(input),
    ...(catalog && {
      grammarCatalog: {
        schema: schema(catalog.schema, '$.grammarCatalog.schema'),
        value: record(catalog.value, '$.grammarCatalog.value')
      }
    }),
    abi,
    processing: schemas,
    directions
  }
}

/** Every exported processing type must describe an operation or a reachable helper. */
export function validateOperationSchemas(
  operations: Readonly<
    Record<
      string,
      Pick<
        Operation,
        'requestSchema' | 'responseSchema' | 'projectionResponses'
      >
    >
  >,
  processing: Readonly<Record<string, RawSchema>>,
  directions: Readonly<Record<string, Direction>>,
  schemaField = 'processing'
): void {
  for (const name of new Set([
    ...Object.keys(processing),
    ...Object.keys(directions)
  ])) {
    if (!Object.hasOwn(processing, name) || !Object.hasOwn(directions, name)) {
      invalid(`$.directions.${name}`)
    }
  }

  const reached = new Set<string>()

  function visit(value: Shape, direction: Direction): void {
    if (value.name && Object.hasOwn(processing, value.name)) {
      if (directions[value.name] !== direction) {
        invalid(`$.directions.${value.name}`)
      }

      reached.add(value.name)
    }

    switch (value.kind) {
      case 'nullable':
        visit(value.inner, direction)
        break

      case 'array':
        visit(value.items, direction)
        break

      case 'object':
        for (const field of value.fields) visit(field.shape, direction)
        break

      case 'union':
        for (const variant of value.variants) visit(variant, direction)
        break
    }
  }

  function visitSchema(reference: string, direction: Direction, path: string) {
    if (
      !Object.hasOwn(processing, reference) ||
      directions[reference] !== direction
    ) {
      invalid(path)
    }

    reached.add(reference)
    visit(shape(processing[reference]), direction)
  }

  for (const [name, operation] of Object.entries(operations)) {
    const path = `$.abi.operations.${name}`
    for (const direction of ['request', 'response'] as const) {
      const field = `${direction}Schema` as const
      const reference = operation[field]
      if (reference === undefined) continue

      visitSchema(reference, direction, `${path}.${field}`)
    }

    for (const [kind, reference] of Object.entries(
      operation.projectionResponses ?? {}
    )) {
      visitSchema(reference, 'response', `${path}.projectionResponses.${kind}`)
    }
  }

  for (const name of Object.keys(processing)) {
    if (!reached.has(name)) {
      invalid(`$.${schemaField}.${name}: unreachable operation schema`)
    }
  }
}

function parseDocumentLimits(
  value: unknown,
  path = '$.limits'
): DocumentLimits {
  const input = record(value, path)

  return {
    sourceBytes: positive(input.sourceBytes, path + '.sourceBytes'),
    payloadBytes: positive(input.payloadBytes, path + '.payloadBytes'),
    nodes: positive(input.nodes, path + '.nodes'),
    depth: positive(input.depth, path + '.depth')
  }
}

export function parseCoreManifest(value: unknown): { limits: DocumentLimits } {
  return { limits: parseDocumentLimits(record(value, '$').limits) }
}
