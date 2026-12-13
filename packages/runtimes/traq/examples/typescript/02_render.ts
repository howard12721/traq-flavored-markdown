import { v1 } from '@traq-flavored-markdown/profile-traq'
import { createMessageRenderer } from '@traq-flavored-markdown/profile-traq/renderer'

import { loadRuntime } from './runtime.js'

const origin = 'https://q.example.test'
const runtime = await loadRuntime()

try {
  const parser = runtime.grammar(v1).build()
  const view = createMessageRenderer({ origin })

  const source = `**Release notes**\n${origin}/files/00000000-0000-0000-0000-000000000001`
  const prepared = view.prepare(parser.parse(source).ast())
  const standard = prepared.renderStandard()

  console.log('Standard:', standard.html)
  console.log('Condensed:', prepared.renderCondensed().html)
  console.log('Cards:', standard.cards)
} finally {
  runtime.dispose()
}
