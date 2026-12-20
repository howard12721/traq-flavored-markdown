import { expect, test } from 'bun:test'

import {
  arrayLimits,
  contractValues
} from '../../../packages/plugins/traq/typescript/src/generated/nodes.js'
import { goNodes } from '../emitters/go.ts'
import { kotlinContracts } from '../emitters/kotlin.ts'
import { nodeFiles } from '../emitters/nodes.ts'

test('Kotlin numeric defaults preserve the declared type', () => {
  const kotlin = kotlinContracts('sdk', [
    {
      title: 'Options',
      type: 'object',
      additionalProperties: false,
      properties: {
        weight: { type: 'number', default: 0 },
        ratio: { type: 'number', default: 0.5 },
        scale: { type: 'number', default: 1e21 },
        offset: { type: 'number', default: -0 },
        count: { type: 'integer', format: 'uint32', default: 1 }
      }
    }
  ])

  expect(kotlin).toContain('val weight: Double = 0.0,')
  expect(kotlin).toContain('val ratio: Double = 0.5,')
  expect(kotlin).toContain('val scale: Double = 1e+21,')
  expect(kotlin).toContain('val offset: Double = -0.0,')
  expect(kotlin).toContain('val count: Long = 1,')
})

test('Rust-exported schemas generate shared host contracts', () => {
  const schema = {
    title: 'BadgeData',
    type: 'object',
    additionalProperties: false,
    properties: { label: { type: 'string' }, active: { type: 'boolean' } },
    required: ['label', 'active']
  }

  const key = 'custom::BadgeData'
  const manifest = { nodes: { [key]: { schema, group: 'custom' } } }

  expect(nodeFiles(manifest).get('custom.ts')).toMatch(
    /kind: "custom::BadgeData"; data: BadgeData/
  )

  expect(nodeFiles(manifest).get('custom.ts')).toContain(
    'export type BadgeData ='
  )

  const go = goNodes([[key, schema]])

  for (const expected of [
    /Label string/,
    /Active bool/,
    /case BadgeDataName: return &BadgeData\{\}/
  ]) {
    expect(go).toMatch(expected)
  }

  expect(() =>
    goNodes([
      [key, schema],
      ['another::BadgeData', schema]
    ])
  ).toThrow('Conflicting Go identifier BadgeDataName')

  const nodes = {
    [key]: {
      schema,
      structure: { role: 'inline', children: { kind: 'leaf' } }
    }
  } as const
  const kotlin = kotlinContracts('plugins.custom', [schema], { nodes })
  expect(kotlin).toContain('\ndata class BadgeData(')
  expect(
    kotlinContracts('sdk', [schema], { internal: ['BadgeData'] })
  ).toContain('internal data class BadgeData(')
  expect(
    kotlinContracts('sdk', [schema], {
      companions: {
        BadgeData: 'val Empty = BadgeData(active = false, label = "")'
      }
    })
  ).toContain(
    'companion object {\n        val Empty = BadgeData(active = false, label = "")'
  )
  expect(kotlin).toContain(
    'fun DocumentBuilder.node(span: Span, payload: BadgeData)'
  )
  expect(kotlin).toContain('node("custom::BadgeData", span, payload)')
  expect(kotlin).toContain('val label: String,')
  expect(kotlin).toContain('val active: Boolean,')
  expect(kotlin).toContain(') : Payload')
  expect(kotlin).toContain(
    '"custom::BadgeData" to nodeDefinition<BadgeData>("inline", Children.Leaf,'
  )
  expect(kotlin).not.toContain('kotlinx.serialization')
  expect(kotlin).not.toContain('.serializer()')
  expect(kotlin).toContain('payload = record<BadgeData>(immutable = true) {')
  expect(kotlin).toContain('field("label", BadgeData::label, StringShape)')
  expect(kotlin).toContain('field("active", BadgeData::active, BooleanShape)')
  expect(kotlin).toContain('construct { BadgeData(')
  expect(kotlin).toContain('label = it[labelField]')
  expect(kotlin).not.toMatch(/budget|charge =|copy =|codec|markdown\.sdk/i)
})

test('Kotlin node schemas describe nullable lists without exposing the budget', () => {
  const schema = {
    title: 'Labels',
    type: 'object',
    additionalProperties: false,
    properties: {
      values: { type: ['array', 'null'], items: { type: 'string' } }
    },
    required: ['values']
  }
  const nodes = {
    labels: {
      schema,
      structure: { role: 'inline', children: { kind: 'leaf' } }
    }
  } as const
  const kotlin = kotlinContracts('plugins.custom', [schema], { nodes })
  expect(kotlin).toContain(
    'immutableRecord("values", Labels::values, NullableShape(ListShape(StringShape)), ::Labels)'
  )
  expect(kotlin).not.toMatch(/PayloadBudget|charge =|copy =|payloadCodec/)
})

test('Kotlin distinguishes Markdown lists from collections', () => {
  const schema = {
    title: 'List',
    type: 'object',
    additionalProperties: false,
    properties: { labels: { type: 'array', items: { type: 'string' } } },
    required: ['labels']
  }
  const nodes = {
    'commonmark.list': {
      schema,
      structure: { role: 'block', children: { kind: 'leaf' } }
    }
  } as const
  const kotlin = kotlinContracts('plugins.commonmark', [schema], { nodes })

  expect(kotlin).toContain('data class MarkdownList(')
  expect(kotlin).toContain('val labels: kotlin.collections.List<String>')
  expect(kotlin).toContain('"commonmark.list" to nodeDefinition<MarkdownList>')
  expect(kotlin).toContain('MarkdownList::labels')
})

test('Kotlin validates nullable arrays and nested element bounds', () => {
  const kotlin = kotlinContracts('plugins.custom', [
    {
      title: 'Scores',
      type: 'object',
      additionalProperties: false,
      properties: {
        values: {
          type: ['array', 'null'],
          maxItems: 5,
          items: {
            type: 'array',
            minItems: 1,
            items: { type: ['integer', 'null'], format: 'uint8', maximum: 100 }
          }
        }
      },
      required: ['values']
    }
  ])

  expect(kotlin).toContain(`values?.let {
            require(it.size <= 5)
            it.forEach {
                require(it.size >= 1)
                it.forEach {
                    it?.let {
                        require(it >= 0 && it <= 100)
                    }
                }
            }
        }`)
})

test('Kotlin string constraints count Unicode scalars, including nested values', () => {
  const kotlin = kotlinContracts('sdk', [
    {
      title: 'Label',
      type: 'object',
      additionalProperties: false,
      properties: {
        text: { type: 'string', minLength: 2, maxLength: 2 },
        lower: { type: ['string', 'null'], minLength: 1 },
        items: { type: 'array', items: { type: 'string', maxLength: 0 } }
      },
      required: ['text', 'lower', 'items']
    }
  ])

  expect(kotlin).toContain('import jp.traq.markdown.core.unicodeScalarCount')
  expect(kotlin).toContain('require(text.unicodeScalarCount() in 2L..2L)')
  expect(kotlin).toContain('require(it.unicodeScalarCount() >= 1)')
  expect(kotlin).toContain('require(it.unicodeScalarCount() <= 0)')
  expect(() =>
    kotlinContracts('sdk', [{ title: 'Name', type: 'string', minLength: 1 }])
  ).toThrow('Unsupported bounded Kotlin string alias: Name')
})

test('Kotlin catalog IDs are distinct uint32 values on the wire', () => {
  const schema = {
    title: 'RuleId',
    type: 'integer',
    format: 'uint32',
    minimum: 0,
    maximum: 0xffffffff
  }
  const options = { ids: ['RuleId'] }
  const kotlin = kotlinContracts('sdk', [schema], options)
  expect(kotlin).toContain(
    '@Serializable\n@JvmInline\nvalue class RuleId(val value: Long)'
  )
  expect(() =>
    kotlinContracts('sdk', [{ title: 'RuleId', type: 'string' }], options)
  ).toThrow('Incompatible Kotlin catalog ID: RuleId')
})

test('Kotlin maps compatible source ranges to Core and keeps wire types internal', () => {
  const offset = {
    type: 'integer',
    format: 'uint32',
    minimum: 0,
    maximum: 0xffffffff
  }
  const range = {
    type: 'object',
    additionalProperties: false,
    properties: { start: offset, end: offset },
    required: ['start', 'end']
  }
  const schema = {
    title: 'Markers',
    type: 'object',
    additionalProperties: false,
    properties: { spans: { type: 'array', items: { $ref: '#/$defs/Range' } } },
    required: ['spans'],
    $defs: { Range: range }
  }
  const options = { spans: ['Range'], wireTypes: ['Range'] }
  const kotlin = kotlinContracts('sdk', [schema], options)
  expect(kotlin).toContain('internal data class WireRange(')
  expect(kotlin).toContain('val spans: kotlin.collections.List<Span>')
  const changed = {
    ...schema,
    $defs: {
      Range: {
        ...range,
        properties: { start: offset, end: { type: 'string' } }
      }
    }
  }
  expect(() => kotlinContracts('sdk', [changed], options)).toThrow(
    'Incompatible Kotlin source span: Range'
  )
})

test('Kotlin preserves enum wire names and rejects ambiguous constants', () => {
  const marker = {
    title: 'Marker',
    type: 'string',
    enum: ['+', 'orderedList']
  }
  const kotlin = kotlinContracts('sdk', [marker])
  expect(kotlin).toContain('@SerialName("+") PLUS')
  expect(kotlin).toContain('@SerialName("orderedList") ORDERED_LIST')
  expect(() =>
    kotlinContracts('sdk', [{ ...marker, enum: ['+', 'plus'] }])
  ).toThrow('Conflicting Kotlin enum names in Marker')
})

test('enum values and collection limits are generated from contracts for host editors', () => {
  const generated = nodeFiles({
    nodes: {
      'custom::Effects': {
        group: 'custom',
        schema: {
          title: 'Effects',
          type: 'object',
          additionalProperties: false,
          properties: {
            animations: {
              type: 'array',
              minItems: 1,
              maxItems: 3,
              items: { $ref: '#/$defs/Animation' }
            }
          },
          required: ['animations'],
          $defs: { Animation: { type: 'string', enum: ['first', 'second'] } }
        }
      }
    }
  }).get('custom.ts')!

  expect(generated).toContain(
    '"Animation": Object.freeze(["first", "second"] as const)'
  )

  expect(generated).toContain(
    '"animations": Object.freeze({"minItems":1,"maxItems":3})'
  )

  expect(contractValues.StampAnimation).toContain('rotate')

  expect(contractValues.StampSize).toEqual([
    'none',
    'ex-large',
    'large',
    'small'
  ])

  expect(arrayLimits.StampEffects.animations).toEqual({ maxItems: 5 })
  expect(Object.isFrozen(contractValues.StampAnimation)).toBe(true)
  expect(Object.isFrozen(arrayLimits.StampEffects.animations)).toBe(true)
})
