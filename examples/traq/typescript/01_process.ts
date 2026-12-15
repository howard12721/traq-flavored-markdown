import { v1 } from '@traq-flavored-markdown/profile-traq'
import { createRuntime } from '@traq-flavored-markdown/runtime-traq/node'

const origin = 'https://q.example.test'
const source = `**Release notes**\n\n${origin}/files/00000000-0000-0000-0000-000000000001`
const runtime = await createRuntime()

try {
  const parser = runtime.createParser(v1)

  const extractor = runtime.createExtractor({ origin })
  const renderer = runtime.createPlainTextRenderer({ origin })

  const document = parser.parse(source)

  const extraction = extractor.extract(document)
  const plainText = renderer.render(document)

  const result = document.collect()

  console.log('Attachments:', result.get(extraction).attachments)
  console.log('Plain text:', result.get(plainText))
} finally {
  runtime.dispose()
}
