import { v1 } from '@traq-flavored-markdown/profile-traq'
import { createRuntime } from '@traq-flavored-markdown/runtime-traq/node'

const runtime = await createRuntime()

try {
  const parser = runtime.grammar(v1).build()
  const parsed = parser.parseInlineWithSyntax('**こんにちは**')
  const [strong] = parsed.document.document.children
  if (!strong) throw new Error('Expected a strong emphasis node')

  const facts = parsed.syntaxFor(strong).source
  if (!facts) throw new Error('Expected source facts for strong emphasis')

  const source = parsed.document.source
  console.log(
    'Content:',
    facts.content.map(span => source.slice(span))
  )

  for (const marker of facts.markers) {
    console.log(
      marker.kind,
      marker.spans.map(span => source.slice(span))
    )
  }
} finally {
  runtime.dispose()
}
