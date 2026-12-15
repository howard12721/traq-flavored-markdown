import { names } from '@traq-flavored-markdown/plugin-extensions/nodes'
import { v1 } from '@traq-flavored-markdown/profile-traq'
import { createRuntime } from '@traq-flavored-markdown/runtime-traq/node'

const runtime = await createRuntime()

try {
  const parser = runtime.grammar(v1).build()
  const parsed = parser.parse('# Hello\n\n:wave:').ast()

  for (const block of parsed.document.children) {
    console.log(`${block.kind}: ${parsed.source.slice(block.span)}`)
  }

  const inline = parser.parseInline('$x^2$').ast()

  for (const node of inline.document.children) {
    if (node.kind === names.InlineMath) {
      console.log(`Inline math TeX: ${node.data.tex}`)
    }
  }
} finally {
  runtime.dispose()
}
