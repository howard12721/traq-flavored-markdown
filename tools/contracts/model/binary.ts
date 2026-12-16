import { type RawSchema, type Shape, shape } from './schema.ts'

export type Layout =
  | 'string'
  | 'boolean'
  | 'uint'
  | 'float'
  | { nullable: Layout }
  | { array: Layout }
  | { object: [string, Layout][] }
  | { choice: Layout[] }
  | { literal: string }
  | { variants: string[] }

export function layout(value: Shape): Layout {
  switch (value.kind) {
    case 'string':
    case 'boolean':
      return value.kind

    case 'integer':
      if (value.min < 0 || value.max > 0xffffffff) {
        throw new Error('Binary AST integers must fit u32')
      }

      return 'uint'

    case 'number':
      return 'float'

    case 'literal':
      return { literal: value.value }

    case 'enum':
      return { variants: [...value.values].sort() }

    case 'nullable':
      return { nullable: layout(value.inner) }

    case 'array':
      return { array: layout(value.items) }

    case 'object': {
      const fields = [...value.fields].sort((a, b) =>
        a.name < b.name ? -1 : a.name > b.name ? 1 : 0
      )

      return {
        object: fields.map(field => {
          if (!field.required) {
            throw new Error('Optional binary field: ' + field.name)
          }

          return [field.name, layout(field.shape)]
        })
      }
    }

    case 'union': {
      const variants = value.variants.map(variant => {
        const tag =
          variant.kind === 'object' &&
          variant.fields.find(field => field.name === 'type')?.shape

        if (!tag || tag.kind !== 'literal') {
          throw new Error('Binary union needs a type discriminator')
        }

        return { tag: tag.value, layout: layout(variant) }
      })

      return {
        choice: variants
          .sort((a, b) => (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0))
          .map(v => v.layout)
      }
    }
  }
}

/** Array indices are kind IDs. Only schema semantics determine their order. */
export function binaryLayout(nodes: Record<string, { schema: RawSchema }>) {
  return Object.keys(nodes)
    .sort()
    .map(kind => [kind, layout(shape(nodes[kind]!.schema))] as const)
}
