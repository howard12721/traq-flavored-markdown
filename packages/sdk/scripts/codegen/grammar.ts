import {
  GoNames,
  enumName,
  fieldName,
  goIdentifier
} from '../../../../tools/contracts/emitters/go-names.ts'
import {
  block,
  lines,
  sections,
  sourceFile
} from '../../../../tools/contracts/emitters/source.ts'
import {
  type ContractShape,
  normalizeContracts
} from '../../../../tools/contracts/model/ir.ts'
import type { ParserManifest } from '../../../../tools/contracts/model/manifest.ts'

function argumentType(shape: ContractShape): string {
  switch (shape.kind) {
    case 'reference':
      return fieldName(shape.name)
    case 'integer':
      return shape.format
    case 'string':
      return 'string'
    case 'array':
      return '[]' + argumentType(shape.items)
    default:
      throw new Error('Unsupported grammar edit argument: ' + shape.kind)
  }
}

export function grammarFiles(manifest: ParserManifest): Map<string, string> {
  const schema = manifest.schemas.GrammarConfiguration
  if (!schema) throw new Error('Incomplete grammar builder contract')

  const contracts = normalizeContracts([schema], manifest.directions)
  const edit = contracts.definitions.get('GrammarEdit')?.shape
  if (edit?.kind !== 'union' || edit.discriminator !== 'type') {
    throw new Error('GrammarEdit must be a tagged union')
  }

  const methods = new GoNames('grammar builder methods')
  methods.add('Build')
  methods.add('Configuration')

  const operations = edit.variants.map(variant => {
    if (variant.kind !== 'object') {
      throw new Error('Expected a grammar edit object')
    }

    const tag = variant.fields.find(field => field.name === 'type')?.shape
    if (tag?.kind !== 'literal' || !/^[a-z][a-zA-Z\d]*$/.test(tag.value)) {
      throw new Error('Invalid grammar edit name')
    }

    const name = tag.value
    const goName = methods.add(enumName(name))
    const fields = variant.fields.filter(field => field.name !== 'type')
    for (const field of fields) {
      if (!field.required || !/^[a-z][a-zA-Z\d]*$/.test(field.name)) {
        throw new Error('Invalid grammar edit field: ' + field.name)
      }
      goIdentifier(field.name)
    }

    return { name, goName, fields }
  })

  return new Map([
    [
      'typescript/src/generated/grammar.ts',
      sourceFile(
        '// Generated from Rust grammar contracts. Do not edit.',
        "import type { NodeVariant } from '@traq-flavored-markdown/core'",
        "import type { Parser } from '../runtime/types.js'",
        "import type { GrammarConfiguration, GrammarEdit, GrammarRecipe } from './protocol.js'",
        block(
          'export class GrammarBuilder<Variant extends NodeVariant = NodeVariant> {',
          sections(
            'readonly #edits: GrammarEdit[] = []',
            `constructor(
          private readonly recipe: GrammarRecipe,
          private readonly compile: (configuration: GrammarConfiguration) => Parser<Variant>
        ) {}`,
            operations.map(({ name, fields }) =>
              sectionTypeScriptEdit(name, fields)
            ),
            block(
              'build(): Parser<Variant> {',
              'return this.compile({ recipe: this.recipe, edits: this.#edits })'
            ),
            block(
              'configuration(): GrammarConfiguration {',
              'return { recipe: this.recipe, edits: this.#edits.map(edit => edit.type === "setRuleOrder" ? { ...edit, order: [...edit.order] } : { ...edit }) }'
            )
          )
        )
      )
    ],
    [
      'go/generated_grammar.go',
      sourceFile(
        '// Code generated from Rust grammar contracts. DO NOT EDIT.',
        'package markdown',
        'import "context"',
        '// GrammarBuilder records grammar edits for the next build.',
        block(
          'type GrammarBuilder struct {',
          lines(
            'runtime *Runtime',
            'recipe GrammarRecipe',
            'edits []GrammarEdit'
          )
        ),
        operations.map(({ goName, fields }) => sectionGoEdit(goName, fields)),
        '// Build compiles the draft and opens a parser session.',
        block(
          'func (b *GrammarBuilder) Build(ctx context.Context) (*Parser, error) {',
          'return b.runtime.NewParser(ctx, b)'
        )
      )
    ]
  ])
}

type EditField = { name: string; shape: ContractShape }

function sectionTypeScriptEdit(name: string, fields: readonly EditField[]) {
  const tag = JSON.stringify(name)
  const type = `Extract<GrammarEdit, { type: ${tag} }>`
  const parameters =
    fields.length > 1
      ? `edit: Omit<${type}, 'type'>`
      : fields
          .map(field => `${field.name}: ${type}[${JSON.stringify(field.name)}]`)
          .join(', ')
  const values = fields.map(field => {
    const argument = fields.length > 1 ? `edit.${field.name}` : field.name
    const value = field.shape.kind === 'array' ? `[...${argument}]` : argument
    return `${field.name}: ${value}`
  })

  return block(
    `${name}(${parameters}): this {`,
    lines(
      `this.#edits.push({ ${[`type: ${tag}`, ...values].join(', ')} })`,
      'return this'
    )
  )
}

function sectionGoEdit(name: string, fields: readonly EditField[]) {
  const parameters =
    fields.length > 1
      ? `edit GrammarEdit${name}`
      : fields
          .map(field => `${field.name} ${argumentType(field.shape)}`)
          .join(', ')
  const values = fields.map(field => {
    const argument =
      fields.length > 1 ? `edit.${fieldName(field.name)}` : field.name
    const value =
      field.shape.kind === 'array'
        ? `append(${argumentType(field.shape)}{}, ${argument}...)`
        : argument
    return `${fieldName(field.name)}: ${value}`
  })

  return lines(
    `// ${name} queues a grammar edit.`,
    block(
      `func (b *GrammarBuilder) ${name}(${parameters}) *GrammarBuilder {`,
      lines(
        `b.edits = append(b.edits, GrammarEdit{${name}: &GrammarEdit${name}{${values.join(', ')}}})`,
        'return b'
      )
    )
  )
}
