import { syntax as commonmark } from '@traq-flavored-markdown/plugin-commonmark/syntax'
import { syntax as extensions } from '@traq-flavored-markdown/plugin-extensions/syntax'
import { v1 } from '@traq-flavored-markdown/profile-traq'
import { createRuntime } from '@traq-flavored-markdown/runtime-traq/node'

const runtime = await createRuntime()

try {
  const { pluginExports } = runtime.getGrammarCatalog()
  const plugins = pluginExports.map(({ group, member }) => `${group}/${member}`)
  console.log('Plugins provided by this Wasm:', plugins.join(', '))

  const standard = runtime.grammar(v1).build()
  const withoutMath = runtime.grammar(v1).removePlugin(extensions.math).build()
  const commonmarkWithMath = runtime
    .grammar()
    .addPlugin(commonmark.core)
    .addPlugin(extensions.math)
    .build()

  const source = '$x^2$'

  for (const [label, parser] of [
    ['traQ v1', standard],
    ['traQ v1 without math', withoutMath],
    ['CommonMark with math', commonmarkWithMath]
  ] as const) {
    console.log(
      `${label}:`,
      parser.parseInline(source).ast().document.children[0]?.kind
    )
  }
} finally {
  runtime.dispose()
}
