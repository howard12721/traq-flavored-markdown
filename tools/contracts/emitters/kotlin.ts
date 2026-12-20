import { layout } from '../model/binary.ts'
import {
  type ContractField,
  type ContractShape,
  normalizeContracts
} from '../model/ir.ts'
import {
  type RawSchema,
  type Shape,
  shape as payloadShape,
  typeName as schemaName
} from '../model/schema.ts'
import type { NodeStructure } from '../model/structure.ts'
import { lines, sections, sourceFile } from './source.ts'

const quote = (value: string) => JSON.stringify(value).replaceAll('$', '\\$')
const indent = (value: string) => value.replace(/^(?=.)/gm, '    ')
const typeName = (name: string) => (name === 'List' ? 'MarkdownList' : name)

function enumName(value: string) {
  const markers: Record<string, string> = {
    '+': 'PLUS',
    '-': 'DASH',
    '*': 'ASTERISK'
  }
  const name =
    markers[value] ??
    value
      .replace(/([a-z])([A-Z])/g, '$1_$2')
      .replaceAll('-', '_')
      .toUpperCase()
  if (!/^[A-Z][A-Z0-9_]*$/.test(name)) {
    throw new Error('Invalid Kotlin enum value: ' + value)
  }
  return name
}

function type(shape: ContractShape): string {
  switch (shape.kind) {
    case 'string':
      return 'String'
    case 'boolean':
      return 'Boolean'
    case 'integer':
      return shape.max > 2147483647 || shape.min < -2147483648 ? 'Long' : 'Int'
    case 'number':
      return 'Double'
    case 'reference':
      return shape.name
    case 'array':
      return `kotlin.collections.List<${type(shape.items)}>`
    case 'nullable':
      return type(shape.inner) + '?'
    default:
      throw new Error('Unsupported inline Kotlin shape: ' + shape.kind)
  }
}

function parameter(field: ContractField) {
  const { name, shape } = field
  if (!/^[a-z][a-zA-Z0-9_]*$/.test(name)) {
    throw new Error('Invalid Kotlin field: ' + name)
  }
  const declaration = `val ${name}: ${type(shape)}`
  if (field.required) return declaration
  if (
    shape.kind === 'nullable' &&
    (field.default === null || field.default === undefined)
  ) {
    return declaration + ' = null'
  }
  if (typeof field.default === 'string') {
    if (shape.kind === 'reference') {
      return declaration + ' = ' + shape.name + '.' + enumName(field.default)
    }
    if (shape.kind === 'string') {
      return declaration + ' = ' + quote(field.default)
    }
  }
  if (typeof field.default === 'number') {
    const literal = Object.is(field.default, -0) ? '-0' : String(field.default)
    const value = shape.kind === 'nullable' ? shape.inner : shape

    if (value.kind === 'number' && !/[.e]/i.test(literal)) {
      return declaration + ' = ' + literal + '.0'
    }

    return declaration + ' = ' + literal
  }

  if (typeof field.default === 'boolean') {
    return declaration + ' = ' + String(field.default)
  }
  throw new Error('Unsupported Kotlin default: ' + name)
}

function constraints(name: string, shape: ContractShape): string[] {
  function nested(inner: ContractShape, operation: string) {
    const checks = constraints('it', inner)
    return checks.length
      ? [lines(`${name}${operation} {`, indent(lines(checks)), '}')]
      : []
  }

  switch (shape.kind) {
    case 'string': {
      const { minLength, maxLength } = shape
      if (minLength === undefined && maxLength === undefined) return []

      const count = `${name}.unicodeScalarCount()`
      if (minLength === undefined) return [`require(${count} <= ${maxLength})`]
      if (maxLength === undefined) return [`require(${count} >= ${minLength})`]
      return [`require(${count} in ${minLength}L..${maxLength}L)`]
    }
    case 'integer':
    case 'number':
      return [`require(${name} >= ${shape.min} && ${name} <= ${shape.max})`]
    case 'nullable':
      return nested(shape.inner, '?.let')
    case 'array':
      return [
        ...(shape.minItems === undefined
          ? []
          : [`require(${name}.size >= ${shape.minItems})`]),
        ...(shape.maxItems === undefined
          ? []
          : [`require(${name}.size <= ${shape.maxItems})`]),
        ...nested(shape.items, '.forEach')
      ]
    default:
      return []
  }
}

function dataClass(
  name: string,
  fields: ContractField[],
  parent = '',
  companion?: string
) {
  const suffix = parent ? ' : ' + parent : ''
  if (!fields.length) return 'data object ' + name + suffix
  const declaration = lines(
    'data class ' + name + '(',
    indent(fields.map(field => parameter(field) + ',').join('\n')),
    ')' + suffix
  )
  const checks = fields.flatMap(field => constraints(field.name, field.shape))
  if (!checks.length && !companion) return declaration
  return lines(
    declaration + ' {',
    indent(
      sections(
        checks.length > 0 && lines('init {', indent(lines(checks)), '}'),
        companion && lines('companion object {', indent(companion), '}')
      )
    ),
    '}'
  )
}

function variantClass(tag: string) {
  return tag.replace(/(^|_)([a-z])/g, (_, prefix: string, letter: string) =>
    letter.toUpperCase()
  )
}

function definition(
  name: string,
  shape: ContractShape,
  payload: boolean,
  internal: boolean,
  serializable: boolean,
  companion?: string
): string {
  const visibility = internal ? 'internal ' : ''
  switch (shape.kind) {
    case 'string':
      if (shape.minLength !== undefined || shape.maxLength !== undefined) {
        throw new Error('Unsupported bounded Kotlin string alias: ' + name)
      }
      return `${visibility}typealias ${name} = String`
    case 'object':
      return lines(
        serializable && '@Serializable',
        visibility +
          dataClass(name, shape.fields, payload ? 'Payload' : '', companion)
      )
    case 'enum': {
      const names = shape.values.map(enumName)
      if (new Set(names).size !== names.length) {
        throw new Error('Conflicting Kotlin enum names in ' + name)
      }
      return lines(
        serializable && '@Serializable',
        `${visibility}enum class ${name} {`,
        shape.values.map((v, i) =>
          serializable
            ? `    @SerialName(${quote(v)}) ${names[i]},`
            : `    ${names[i]},`
        ),
        '}'
      )
    }
    case 'union': {
      if (shape.discriminator !== 'type') {
        throw new Error('Expected a tagged Kotlin union: ' + name)
      }
      const variants = shape.variants.map(variant => {
        if (variant.kind !== 'object') {
          throw new Error('Expected a Kotlin union object')
        }
        const tag = variant.fields.find(f => f.name === 'type')?.shape
        if (
          tag?.kind !== 'literal' ||
          !/^[a-z][a-zA-Z0-9_]*$/.test(tag.value)
        ) {
          throw new Error('Invalid Kotlin union tag')
        }
        const variantName = variantClass(tag.value)
        return lines(
          serializable && '@Serializable',
          serializable && `@SerialName(${quote(tag.value)})`,
          dataClass(
            variantName,
            variant.fields.filter(f => f.name !== 'type'),
            name
          )
        )
      })
      return lines(
        serializable && '@Serializable',
        `${visibility}sealed interface ${name} {`,
        indent(sections(variants)),
        '}'
      )
    }
    default:
      return `${visibility}typealias ${name} = ${type(shape)}`
  }
}

function children(rule: NodeStructure['children']): string {
  const list = (values: string[]) => `listOf(${values.map(quote).join(', ')})`
  switch (rule.kind) {
    case 'any':
      return 'Children.Any'
    case 'leaf':
      return 'Children.Leaf'
    case 'roles':
      return `Children.Roles(${list(rule.roles)}, ${rule.nonempty})`
    case 'types':
      return `Children.Types(${list(rule.types)}, ${rule.nonempty})`
    case 'sequence':
      return `Children.Sequence(${list(rule.prefix)}, ${quote(rule.rest)})`
  }
}

// A single description supplies typed accessors and constructors for snapshots
// and runtime consumers. The SDK determines the order of fields in TFMB.
function payloadFields(
  shape: Shape,
  name = shape.name && typeName(shape.name)
): string {
  const call = (fn: string, entries: string[]) =>
    lines(fn + '(', indent(lines(entries.map(entry => entry + ','))), ')')
  switch (shape.kind) {
    case 'string':
      return 'StringShape'
    case 'boolean':
      return 'BooleanShape'
    case 'integer':
      return shape.max > 2147483647 ? 'LongShape' : 'IntShape'
    case 'number':
      return 'DoubleShape'
    case 'nullable':
      return `NullableShape(${payloadFields(shape.inner)})`
    case 'array':
      return `ListShape(${payloadFields(shape.items)})`
    case 'enum':
      if (!name) throw new Error('Expected named Kotlin enum')
      return call(
        'Enumeration',
        shape.values.map(v => `${quote(v)} to ${name}.${enumName(v)}`)
      )
    case 'object': {
      if (!name) throw new Error('Expected named Kotlin payload')
      const fields = shape.fields.filter(f => f.shape.kind !== 'literal')
      if (!fields.length) return `singleton(${name})`
      if (fields.length === 1 && !name.includes('.')) {
        const field = fields[0]!
        return `immutableRecord(${quote(field.name)}, ${name}::${field.name}, ${payloadFields(field.shape)}, ::${name})`
      }
      const args = fields.map(f => `${f.name} = it[${f.name}Field]`).join(', ')
      return lines(
        `record<${name}>(immutable = true) {`,
        indent(
          lines(
            fields.map(
              f =>
                `val ${f.name}Field = field(${quote(f.name)}, ${name}::${f.name}, ${payloadFields(f.shape)})`
            ),
            `construct { ${name}(${args}) }`
          )
        ),
        '}'
      )
    }
    case 'union':
      if (!name) throw new Error('Expected named Kotlin union')
      return call(
        `Choice<${name}>`,
        shape.variants.map(variant => {
          const tag =
            variant.kind === 'object' &&
            variant.fields.find(f => f.name === 'type')?.shape
          if (!tag || tag.kind !== 'literal') {
            throw new Error('Expected union tag')
          }
          const branch = payloadFields(
            variant,
            name + '.' + variantClass(tag.value)
          )
          return `${quote(tag.value)} to ${branch}`
        })
      )
    case 'literal':
      throw new Error('Unexpected literal in Kotlin payload')
  }
}

type NodeEntry = { schema: RawSchema; structure: NodeStructure }

export function kotlinContracts(
  pkg: string,
  schemas: RawSchema[],
  options: {
    nodes?: Record<string, NodeEntry>
    ids?: readonly string[]
    internal?: readonly string[]
    wireTypes?: readonly string[]
    spans?: readonly string[]
    companions?: Record<string, string>
  } = {}
) {
  const { nodes, internal = [], wireTypes = [], spans = [] } = options
  const module = normalizeContracts(schemas)
  const ids = new Set(options.ids)
  for (const name of ids) {
    const shape = module.definitions.get(name)?.shape
    if (
      shape?.kind !== 'integer' ||
      shape.min !== 0 ||
      shape.max !== 0xffffffff
    ) {
      throw new Error('Incompatible Kotlin catalog ID: ' + name)
    }
  }
  // The SDK uses one Span serializer for all source ranges. Reject contract drift
  // before dropping the generated declarations for interchangeable ranges.
  for (const name of spans) {
    const shape = module.definitions.get(name)?.shape
    if (
      shape?.kind !== 'object' ||
      shape.fields.length !== 2 ||
      !['start', 'end'].every(key =>
        shape.fields.some(
          field =>
            field.name === key &&
            field.required &&
            field.shape.kind === 'integer' &&
            field.shape.min === 0 &&
            field.shape.max === 0xffffffff
        )
      )
    ) {
      throw new Error('Incompatible Kotlin source span: ' + name)
    }
  }
  const wireName = (name: string) =>
    wireTypes.includes(name) ? 'Wire' + name : typeName(name)

  let needsScalarCount = false

  function mapped(shape: ContractShape): ContractShape {
    switch (shape.kind) {
      case 'string':
        if (shape.minLength !== undefined || shape.maxLength !== undefined) {
          needsScalarCount = true
        }
        return shape
      case 'reference':
        return {
          ...shape,
          name: spans.includes(shape.name) ? 'Span' : wireName(shape.name)
        }
      case 'array':
        return { ...shape, items: mapped(shape.items) }
      case 'nullable':
        return { ...shape, inner: mapped(shape.inner) }
      case 'object':
        return {
          ...shape,
          fields: shape.fields.map(f => ({ ...f, shape: mapped(f.shape) }))
        }
      case 'union':
        return { ...shape, variants: shape.variants.map(mapped) }
      default:
        return shape
    }
  }
  const definitions = Array.from(module.definitions, ([name, def]) => {
    if (ids.has(name)) {
      return lines(
        '@Serializable',
        '@JvmInline',
        `value class ${name}(val value: Long) {`,
        '    init {',
        '        require(value in 0..0xffffffffL)',
        '    }',
        '}'
      )
    }
    if (spans.includes(name) && !wireTypes.includes(name)) return ''
    return definition(
      wireName(name),
      mapped(def.shape),
      !!nodes && module.roots.includes(name),
      internal.includes(name) || wireTypes.includes(name),
      !nodes,
      options.companions?.[name]
    )
  })
  return sourceFile(
    lines(
      '// Generated from Rust contracts. Do not edit.',
      spans.length > 0 &&
        '@file:kotlinx.serialization.UseSerializers(SpanSerializer::class)',
      'package jp.traq.markdown.' + pkg
    ),
    lines(
      spans.length > 0 && 'import jp.traq.markdown.core.Span',
      !nodes &&
        needsScalarCount &&
        'import jp.traq.markdown.core.unicodeScalarCount',
      nodes && 'import jp.traq.markdown.core.*',
      nodes && 'import jp.traq.markdown.core.schema.*',
      ids.size > 0 && 'import kotlin.jvm.JvmInline',
      !nodes && 'import kotlinx.serialization.SerialName',
      !nodes && 'import kotlinx.serialization.Serializable'
    ),
    definitions,
    nodes &&
      Object.entries(nodes).map(([kind, { schema, structure }]) => {
        const leaf = structure.children.kind === 'leaf'
        const children = leaf
          ? ''
          : ', children: (DocumentBuilder.() -> Unit)? = null'
        return lines(
          `fun DocumentBuilder.node(span: Span, payload: ${typeName(schemaName(schema))}${children}) =`,
          `    node(${quote(kind)}, span, payload${leaf ? '' : ', children'})`
        )
      }),
    nodes &&
      lines(
        'val schema = DocumentSchema(mapOf(',
        Object.entries(nodes).map(([kind, { schema, structure }]) => {
          const arity =
            structure.children.kind === 'sequence'
              ? structure.children.arityField
              : undefined
          const shape = payloadShape(schema)
          layout(shape) // Reject fields that cannot be represented by TFMB.
          const name = typeName(schemaName(schema))
          const fields = payloadFields(shape, name)
          return lines(
            `    ${quote(kind)} to nodeDefinition<${name}>(${quote(structure.role)}, ${children(structure.children)},`,
            indent(indent(`payload = ${fields},`)),
            arity && `        arity = { it.${arity}.size },`,
            '    ),'
          )
        }),
        '))'
      )
  )
}
