import { v1 } from '@traq-flavored-markdown/profile-traq'
import { createMessageRenderer } from '@traq-flavored-markdown/profile-traq/renderer'
import { createRuntime } from '@traq-flavored-markdown/runtime-traq/node'

const origin = 'https://q.example.test'
const runtime = await createRuntime()

try {
  const parser = runtime.grammar(v1).build()
  const view = createMessageRenderer({ origin })

  const source = `**Release notes**\n${origin}/files/00000000-0000-0000-0000-000000000001`
  const document = parser.parse(source)

  const standard = view.renderStandard(document)
  const condensed = view.renderCondensed(document)
  const resourceLinks = view.extractResourceLinks(document)

  const result = document.collect()

  console.log('Standard:', result.get(standard))
  console.log('Condensed:', result.get(condensed))
  console.log('Resource links:', result.get(resourceLinks))
} finally {
  runtime.dispose()
}
