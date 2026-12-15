import { v1 } from '@traq-flavored-markdown/profile-traq'
import { names } from '@traq-flavored-markdown/profile-traq/nodes'
import { loadRuntime as loadRuntimeFromRoot } from '@traq-flavored-markdown/runtime-traq'
import { loadRuntime } from '@traq-flavored-markdown/runtime-traq/browser'
import { expect, test } from 'bun:test'

test('browser runtime loads the packaged Wasm once', async () => {
  const originalFetch = globalThis.fetch

  globalThis.fetch = Object.assign(
    () => Promise.resolve(new Response(null, { status: 503 })),
    { preconnect: originalFetch.preconnect }
  )

  try {
    await expect(loadRuntime()).rejects.toMatchObject({
      code: 'transport_error',
      operation: 'load'
    })
  } finally {
    globalThis.fetch = originalFetch
  }

  const [first, second] = await Promise.all([
    loadRuntime(),
    loadRuntimeFromRoot()
  ])

  expect(first).toBe(second)
  expect('dispose' in first).toBe(false)

  const parser = first.createParser(v1)

  try {
    expect(parser.parseInline(':stamp:').ast().document.children[0]?.kind).toBe(
      names.Stamp
    )
  } finally {
    parser.dispose()
  }
})
