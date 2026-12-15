import { expect, test } from 'bun:test'

test('the traQ theme scopes plugin rules to Markdown containers', async () => {
  const css = await Bun.file(
    new URL('../dist/index.css', import.meta.url)
  ).text()

  expect(css).toContain('@scope (.markdown-body, .markdown-inline-body)')
  expect(css).toContain('.spoiler')
  expect(css).toContain('.katex-block')

  expect(css).toContain(
    '--tfm-stamp-large-size: var(--tfm-stamp-normal-size, 24px)'
  )

  expect(css).toContain(
    '--tfm-stamp-ex-large-size: var(--tfm-stamp-normal-size, 24px)'
  )

  expect(css).toContain('var(--tfm-table-row-alt-bg, #f6f8fa)')
  expect(css).not.toContain('rotate(0.03deg)')
})
