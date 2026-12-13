// Generated from Rust grammar contracts. Do not edit.
import type { NodeVariant } from '@traq-flavored-markdown/core'

import type { Parser } from '../runtime/types.js'
import type {
  GrammarConfiguration,
  GrammarEdit,
  GrammarRecipe
} from './protocol.js'

export class GrammarBuilder<Variant extends NodeVariant = NodeVariant> {
  readonly #edits: GrammarEdit[] = []

  constructor(
    private readonly recipe: GrammarRecipe,
    private readonly compile: (
      configuration: GrammarConfiguration
    ) => Parser<Variant>
  ) {}

  addPlugin(
    plugin: Extract<GrammarEdit, { type: 'addPlugin' }>['plugin']
  ): this {
    this.#edits.push({ type: 'addPlugin', plugin: plugin })
    return this
  }

  removePlugin(
    plugin: Extract<GrammarEdit, { type: 'removePlugin' }>['plugin']
  ): this {
    this.#edits.push({ type: 'removePlugin', plugin: plugin })
    return this
  }

  moveRuleBefore(
    edit: Omit<Extract<GrammarEdit, { type: 'moveRuleBefore' }>, 'type'>
  ): this {
    this.#edits.push({
      type: 'moveRuleBefore',
      anchor: edit.anchor,
      rule: edit.rule
    })
    return this
  }

  setRuleOrder(
    order: Extract<GrammarEdit, { type: 'setRuleOrder' }>['order']
  ): this {
    this.#edits.push({ type: 'setRuleOrder', order: [...order] })
    return this
  }

  build(): Parser<Variant> {
    return this.compile({ recipe: this.recipe, edits: this.#edits })
  }

  configuration(): GrammarConfiguration {
    return {
      recipe: this.recipe,
      edits: this.#edits.map(edit =>
        edit.type === 'setRuleOrder'
          ? { ...edit, order: [...edit.order] }
          : { ...edit }
      )
    }
  }
}
