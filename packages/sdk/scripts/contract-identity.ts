import { binaryLayout } from '../../../tools/contracts/model/binary.ts'
import { documentFormat } from '../../../tools/contracts/model/frame.ts'
import {
  type Operation,
  type ParserManifest,
  validateOperationSchemas
} from '../../../tools/contracts/model/manifest.ts'
import {
  type RawSchema,
  type Shape,
  shape
} from '../../../tools/contracts/model/schema.ts'

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical)

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, entry]) => [key, canonical(entry)])
    )
  }

  return value
}

const ordered = (values: unknown[]) =>
  values.map(canonical).sort((a, b) => {
    const left = JSON.stringify(a),
      right = JSON.stringify(b)

    return left < right ? -1 : left > right ? 1 : 0
  })

/** Type names and documentation describe generated APIs, not their wire values. */
function wireShape(value: Shape): unknown {
  const { name: _name, ...contract } = value

  switch (contract.kind) {
    case 'integer':
      return { kind: contract.kind, min: contract.min, max: contract.max }
    case 'nullable':
      return { kind: contract.kind, inner: wireShape(contract.inner) }
    case 'array':
      return { ...contract, items: wireShape(contract.items) }
    case 'object':
      return {
        kind: contract.kind,
        fields: ordered(
          contract.fields.map(field => ({
            name: field.name,
            required: field.required,
            ...(Object.hasOwn(field, 'default')
              ? { default: field.default }
              : {}),
            shape: wireShape(field.shape)
          }))
        )
      }
    case 'union':
      return {
        kind: contract.kind,
        variants: ordered(contract.variants.map(wireShape))
      }
    case 'enum':
      return { ...contract, values: [...contract.values].sort() }
    default:
      return contract
  }
}

const wireSchema = (schema: RawSchema) => wireShape(shape(schema))

interface IdentityContract {
  abi: {
    error?: RawSchema
    operations?: Record<string, Partial<Operation>>
    [key: string]: unknown
  }

  nodes: Record<string, { schema: RawSchema; structure?: unknown }>
  processing?: Record<string, RawSchema>
  grammarCatalog?: { value: Record<string, unknown> }
  limits?: unknown
  directions?: Readonly<Record<string, 'request' | 'response'>>
}

export function parserProtocolId(
  manifest: Omit<ParserManifest, 'grammarCatalog'>
) {
  return semanticContractId({
    abi: manifest.abi,
    nodes: {},
    processing: manifest.schemas,
    directions: manifest.directions
  })
}

export function extensionProtocolId(
  manifest: Pick<IdentityContract, 'abi' | 'directions' | 'processing'>,
  names: ReadonlySet<string>
) {
  const operations = Object.entries(manifest.abi.operations ?? {}).filter(
    ([name]) => names.has(name)
  )
  const requiredExports = new Set(
    operations.map(([name, operation]) => operation.export ?? name)
  )
  const schemas = new Set(
    operations.flatMap(([, operation]) =>
      [
        operation.requestSchema,
        operation.responseSchema,
        ...Object.values(operation.projectionResponses ?? {})
      ].filter(name => name !== undefined)
    )
  )
  const exports = (manifest.abi.exports ?? {}) as Record<string, unknown>

  return semanticContractId({
    abi: {
      operations: Object.fromEntries(operations),
      exports: Object.fromEntries(
        Object.entries(exports).filter(([name]) => requiredExports.has(name))
      )
    },
    nodes: {},
    processing: Object.fromEntries(
      Object.entries(manifest.processing ?? {}).filter(([name]) =>
        schemas.has(name)
      )
    ),
    directions: Object.fromEntries(
      Object.entries(manifest.directions ?? {}).filter(([name]) =>
        schemas.has(name)
      )
    )
  })
}

/** Hash only validated wire semantics; provenance and bytes have separate identities. */
export function semanticContractId(manifest: IdentityContract) {
  const processing = manifest.processing ?? {}

  validateOperationSchemas(
    manifest.abi.operations ?? {},
    processing,
    manifest.directions ?? {}
  )

  const operationSchema = (name: string) => {
    const schema = processing[name]
    if (!schema) throw new Error('Missing operation schema: ' + name)

    return wireSchema(schema)
  }

  const contract = {
    documentFormat,
    payloadLayout: binaryLayout(manifest.nodes),
    abi: {
      ...manifest.abi,
      ...(manifest.abi.error ? { error: wireSchema(manifest.abi.error) } : {}),
      ...(manifest.abi.operations
        ? {
            operations: Object.fromEntries(
              Object.entries(manifest.abi.operations).map(
                ([name, operation]) => {
                  const {
                    requestSchema,
                    responseSchema,
                    projectionResponses,
                    ...descriptor
                  } = operation

                  return [
                    name,
                    {
                      ...descriptor,
                      ...(requestSchema === undefined
                        ? {}
                        : {
                            requestSchema: operationSchema(requestSchema)
                          }),
                      ...(responseSchema === undefined
                        ? {}
                        : {
                            responseSchema: operationSchema(responseSchema)
                          }),
                      ...(projectionResponses === undefined
                        ? {}
                        : {
                            projectionResponses: Object.fromEntries(
                              Object.entries(projectionResponses).map(
                                ([kind, schema]) => [
                                  kind,
                                  operationSchema(schema)
                                ]
                              )
                            )
                          })
                    }
                  ]
                }
              )
            )
          }
        : {})
    },
    nodes: Object.fromEntries(
      Object.entries(manifest.nodes).map(([kind, node]) => [
        kind,
        { schema: wireSchema(node.schema), structure: node.structure }
      ])
    ),
    grammarCatalog: manifest.grammarCatalog?.value,
    limits: manifest.limits
  }

  return new Bun.CryptoHasher('sha256')
    .update(JSON.stringify(canonical(contract)))
    .digest('hex')
}
