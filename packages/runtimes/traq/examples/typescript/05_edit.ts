import { v1 } from '@traq-flavored-markdown/profile-traq'
import { analyzeForEditing } from '@traq-flavored-markdown/profile-traq/editor'
import { createRuntime } from '@traq-flavored-markdown/runtime-traq/node'
import { planLineBreak } from '@traq-flavored-markdown/sdk/editor'

const runtime = await createRuntime()

try {
  const parser = runtime.grammar(v1).build()
  const source = '> 12. item'
  const selection = { from: source.length, to: source.length }
  const plan = planLineBreak(source, selection, {
    analyze: text => analyzeForEditing(parser.parseWithSyntax(text))
  })

  let next = source

  for (const { from, to, text } of [...plan.changes].reverse()) {
    next = next.slice(0, from) + text + next.slice(to)
  }

  console.log(next)
  console.log('Cursor:', plan.selection)
} finally {
  runtime.dispose()
}
