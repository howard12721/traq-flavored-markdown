import { v1 } from '@traq-flavored-markdown/profile-traq'
import { schema } from '@traq-flavored-markdown/profile-traq/nodes'
import { createRuntime } from '@traq-flavored-markdown/sdk'

const source =
  '## 日😀\n\n> **bold** and [link](https://example.com) :stamp:\n\n- a\n- b\n\n'.repeat(
    40
  )

const wasm = await Bun.file(
  new URL('../go/parser.wasm', import.meta.url)
).bytes()
const runtime = await createRuntime(wasm, schema)
const parser = runtime.createParser(v1)

function measure(name: string, run: () => unknown) {
  for (let i = 0; i < 15; i++) run()

  const times = Array.from({ length: 5 }, () => {
    const start = performance.now()
    for (let i = 0; i < 50; i++) run()

    return (performance.now() - start) / 50
  })

  console.log(name, times.sort((a, b) => a - b)[2], 'ms per call')
}

try {
  console.log('Wasm bytes', wasm.length)
  measure('SDK AST', () => parser.parse(source).ast())
  measure('SDK with syntax', () => parser.parseWithSyntax(source))
} finally {
  parser.dispose()
  runtime.dispose()
}
