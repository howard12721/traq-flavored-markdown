import { syntax as commonmark } from '@traq-flavored-markdown/plugin-commonmark/syntax'
import { syntax as extensions } from '@traq-flavored-markdown/plugin-extensions/syntax'
import { file } from 'bun'
import { expect, test } from 'bun:test'

import {
  createProcessingRuntime,
  presets
} from '../../../../tests/support/traq-markdown.ts'

const bytes = await file(
  new URL(
    import.meta.resolve('@traq-flavored-markdown/runtime-traq/parser.wasm')
  )
).bytes()
const { source, children, markers } = await file(
  new URL('../../tests/fixtures/grammar-builder.json', import.meta.url)
).json()

test('builds and processes a profile recipe with batched grammar edits', async () => {
  const runtime = await createProcessingRuntime(bytes)

  try {
    const draft = runtime.grammar(presets.traq.v1).removePlugin(extensions.math)
    const parser = draft.build()
    const parsed = parser.parseInlineWithSyntax(source)

    expect(parsed.document.document).toEqual({ source, children })
    expect(parsed.syntax.children[1]?.source?.markers).toEqual(markers)
    const document = parser.parseInline(source)
    const ast = document.materialize()
    runtime.createPlainTextRenderer().render(document)
    expect(document.collect().get(ast).document).toEqual(
      parsed.document.document
    )

    draft.addPlugin(extensions.math)
    const restored = draft.build()
    expect(restored.parseInline(source).ast().document).toEqual(
      runtime.createParser(presets.traq.v1).parseInline(source).ast().document
    )
    expect(parser.parseInline(source).ast().document).toEqual({
      source,
      children
    })
  } finally {
    runtime.dispose()
  }
})

test('reports the failing edit and builds from catalog rules and compositions', async () => {
  const runtime = await createProcessingRuntime(bytes)

  try {
    const catalog = runtime.getGrammarCatalog()
    const copy = runtime.getGrammarCatalog()
    copy.plugins.pop()
    expect(runtime.getGrammarCatalog().plugins).toHaveLength(
      catalog.plugins.length
    )
    const common =
      catalog.plugins[
        catalog.pluginExports.find(
          plugin => plugin.group + '/' + plugin.member === commonmark.core
        )!.id
      ]!
    const math =
      catalog.plugins[
        catalog.pluginExports.find(
          plugin => plugin.group + '/' + plugin.member === extensions.math
        )!.id
      ]!
    const rule = math.rules[0]!
    const anchor = common.rules.find(
      id => catalog.rules[id]?.phase === catalog.rules[rule]?.phase
    )!
    const draft = runtime
      .grammar()
      .addPlugin(commonmark.core)
      .addPlugin(extensions.math)
    draft
      .moveRuleBefore({ rule, anchor })
      .removePlugin(extensions.math)
      .moveRuleBefore({ rule, anchor })

    let failure: unknown
    try {
      draft.build()
    } catch (error) {
      failure = error
    }

    expect(failure).toMatchObject({
      code: 'invalid_request',
      path: '$.edits[4]'
    })

    const parser = runtime
      .grammar({
        groups: catalog.groups,
        plugins: [common],
        order: common.rules
      })
      .build()
    expect(parser.parseInline(source).ast().document).toEqual({
      source,
      children
    })

    const ordered = runtime
      .grammar()
      .addPlugin(commonmark.core)
      .setRuleOrder(common.rules)
      .build()
    expect(ordered.parseInline(source).ast().document).toEqual({
      source,
      children
    })
  } finally {
    runtime.dispose()
  }
})

test('reports rules missing from the selected profile', async () => {
  const runtime = await createProcessingRuntime(bytes)

  try {
    const recipe = {
      ...presets.traq.v1,
      plugins: presets.traq.v1.plugins.filter(name => name !== extensions.math)
    }

    let failure: unknown
    try {
      runtime.grammar(recipe).build()
    } catch (error) {
      failure = error
    }

    expect(failure).toMatchObject({
      code: 'invalid_request',
      path: '$.base.recipe'
    })
  } finally {
    runtime.dispose()
  }
})
