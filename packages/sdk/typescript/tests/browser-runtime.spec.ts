import { schema as commonmark } from '@traq-flavored-markdown/plugin-commonmark/nodes'
import { syntax } from '@traq-flavored-markdown/plugin-commonmark/syntax'
import { names } from '@traq-flavored-markdown/profile-traq/nodes'
import { loadRuntime } from '@traq-flavored-markdown/runtime-traq/browser'
import { expect, test } from 'bun:test'

import { presets, schema } from '../../../../tests/support/traq-markdown.ts'

test('browser runtime loads the packaged Wasm once', async () => {
  const originalFetch = globalThis.fetch

  globalThis.fetch = Object.assign(
    () => Promise.resolve(new Response(null, { status: 503 })),
    { preconnect: originalFetch.preconnect }
  )

  try {
    await expect(loadRuntime(schema)).rejects.toMatchObject({
      code: 'transport_error',
      operation: 'load'
    })
  } finally {
    globalThis.fetch = originalFetch
  }

  const [first, second, third] = await Promise.all([
    loadRuntime(schema),
    loadRuntime(schema),
    loadRuntime(commonmark)
  ])
  expect(first).toBe(second)
  expect(first).not.toBe(third)
  expect('dispose' in first).toBe(false)

  const parser = first.createParser(presets.traq.v1)
  const common = third.grammar().addPlugin(syntax.core).build()

  try {
    expect(parser.parseInline(':stamp:').ast().document.children[0]?.kind).toBe(
      names.Stamp
    )
    expect(common.parseInline(':stamp:').ast().document.children[0]?.kind).toBe(
      names.Text
    )

    const missingContracts = third.createParser(presets.traq.v1)
    try {
      missingContracts.parseInline(':stamp:').ast()
      throw new Error('Expected the application schema to reject the stamp')
    } catch (error) {
      expect(error).toMatchObject({
        code: 'transport_error',
        cause: { message: expect.stringMatching(/unknown/i) }
      })
    }
    missingContracts.dispose()
  } finally {
    parser.dispose()
    common.dispose()
  }
})
