import path from 'node:path'

import { defineNode } from '@traq-flavored-markdown/core'
import {
  definitions,
  schema as sdkSchema
} from '@traq-flavored-markdown/profile-traq/nodes'
import { file } from 'bun'
import { expect, test } from 'bun:test'

import { nativeJsonContractId } from '../../../packages/runtimes/traq/scripts/native-contract.js'
import { nodeContractsDirectory } from '../../../packages/runtimes/traq/scripts/node-contracts.js'
import { goPayload } from '../../contracts/emitters/go.js'
import { emitTypeScriptValidators } from '../../contracts/emitters/typescript-validators.js'
import { parseArtifactManifest } from '../../contracts/model/manifest.js'
import { type Shape, shape } from '../../contracts/model/schema.js'

const manifest = parseArtifactManifest(
  await file(path.join(nodeContractsDirectory(), 'contracts.json')).json()
)

test('the native JSON contract identifies node schemas across Wasm builds', () => {
  const baseline = nativeJsonContractId(manifest)
  const changed = structuredClone(manifest)

  changed.provenance.sourceFingerprint += '-new-build'
  changed.abi.operations.parse!.export = 'other_wasm_export'
  changed.abi.operations.parse!.params = []
  changed.limits.memoryBytes *= 2
  expect(nativeJsonContractId(changed)).toBe(baseline)

  changed.nodes['commonmark.link']!.schema.properties!.destination = {
    type: 'string'
  }

  expect(nativeJsonContractId(changed)).not.toBe(baseline)
})

function example(s: Shape): unknown {
  if (s.kind === 'string') return 'value'
  if (s.kind === 'integer' || s.kind === 'number') return s.min
  if (s.kind === 'boolean') return false
  if (s.kind === 'enum') return s.values[0]
  if (s.kind === 'literal') return s.value
  if (s.kind === 'nullable') return null
  if (s.kind === 'array') return [example(s.items)]
  if (s.kind === 'union') {
    const [variant] = s.variants
    if (!variant) throw new Error('Empty example union')

    return example(variant)
  }
  if (s.kind !== 'object') throw new Error('Unsupported example shape')

  return Object.fromEntries(s.fields.map(f => [f.name, example(f.shape)]))
}

test('generated optional TypeScript guards enforce every exported payload shape', () => {
  for (const [name, schema] of Object.entries(manifest.nodes).map(
    ([key, value]): [string, { required?: string[] }] => [key, value.schema]
  )) {
    const valid = example(shape(schema)) as Record<string, unknown>,
      check = Object.values(definitions).find(
        definition => definition.kind === name
      )?.validateData
    if (!check) throw new Error(`Missing generated validator: ${name}`)

    expect(check(valid)).toBeTruthy()
    expect(check({ ...valid, unexpected: true })).toBeFalsy()
    expect(check(null)).toBeFalsy()

    for (const field of schema.required ?? []) {
      const missing: Record<string, unknown> = { ...valid }
      delete missing[field]
      expect(check(missing)).toBeFalsy()
      expect(check({ ...valid, [field]: [] })).toBeFalsy()
    }
  }

  const reference = definitions.Reference.validateData
  const cell = definitions.Cell.validateData

  expect(
    !reference({
      type: 'other',
      id: 'u',
      label: '@u'
    })
  ).toBeTruthy()

  expect(!cell({ alignment: 'other' })).toBeTruthy()
})

test('schema extensions cannot change the SDK type guard or public definitions', () => {
  const candidate = { kind: 'forged', data: {}, span: { start: 0, end: 0 } }
  expect(sdkSchema.isKnownNode(candidate)).toBe(false)
  const extended = sdkSchema.extend([defineNode('forged', () => true)])
  expect(extended.isKnownNode(candidate)).toBe(true)
  expect(sdkSchema.isKnownNode(candidate)).toBe(false)
  expect(Object.isFrozen(definitions)).toBe(true)
  expect(Object.values(definitions).every(Object.isFrozen)).toBe(true)
})

test('unsupported schema constraints fail generation instead of weakening validation', () => {
  const schema = {
    title: 'Example',
    type: 'object',
    additionalProperties: false,
    properties: { value: { type: 'string', pattern: 'secret' } },
    required: ['value']
  }

  expect(() => emitTypeScriptValidators([['test/example@1', schema]])).toThrow(
    /Unsupported schema keyword/
  )

  expect(() => goPayload('test/example@1', schema)).toThrow(
    /Unsupported schema keyword/
  )

  for (const unsupported of [
    { type: ['string', 'null'], enum: ['restricted', null] },
    { type: 'string', anyOf: [{ type: 'string' }, { type: 'null' }] },
    { $ref: '#/$defs/Value', type: 'boolean' },
    { anyOf: [{ type: 'string' }, { type: 'null', enum: [null] }] }
  ]) {
    expect(() => shape(unsupported)).toThrow()
  }

  const recursive = { $ref: '#/$defs/Value' }

  expect(() => shape(recursive, { $defs: { Value: recursive } })).toThrow(
    /Recursive payload schemas/
  )

  const plain = { ...schema, properties: { value: { type: 'string' } } }

  expect(() =>
    emitTypeScriptValidators([
      ['test/example@1', plain],
      ['other/example@1', { ...plain, title: 'ExampleData' }]
    ])
  ).not.toThrow()

  expect(() =>
    emitTypeScriptValidators([
      ['test/example@1', plain],
      ['other/example@1', plain]
    ])
  ).toThrow(/Duplicate generated payload type/)
})
