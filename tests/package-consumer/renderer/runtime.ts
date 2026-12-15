import { readFile } from 'node:fs/promises'

import {
  PresetBuilder,
  createRenderer
} from '@traq-flavored-markdown/core/renderer'
import { createHtmlPlugin } from '@traq-flavored-markdown/plugin-commonmark/renderer'

import * as rendering from '../../support/traq-markdown.ts'
import {
  createRuntime,
  presets,
  withDefaultAdapters
} from '../../support/traq-markdown.ts'

const check = (condition: unknown, message: string) => {
  if (!condition) throw new Error(message)
}

let missingPackageError: unknown

try {
  import.meta.resolve('markdown-it')
} catch (error) {
  missingPackageError = error
}

check(
  (missingPackageError as { code?: unknown })?.code === 'ERR_MODULE_NOT_FOUND',
  'markdown-it unexpectedly escaped into the packed package'
)

const css = await readFile(
  new URL(
    import.meta.resolve('@traq-flavored-markdown/profile-traq/index.css')
  ),
  'utf8'
)

check(
  ['.markdown-body', '.spoiler', '.katex-block', '.emoji-effect'].every(
    selector => css.includes(selector)
  ),
  'Packed CSS is missing expected selectors'
)

const runtime = await createRuntime(
  await readFile(
    new URL(
      import.meta.resolve('@traq-flavored-markdown/runtime-traq/parser.wasm')
    )
  )
)

try {
  const parser = runtime.createParser(presets.traq.v1)
  const document = parser.parse('**package** $x$ !!hidden!! :0xff0000:').ast()

  const output = createRenderer(
    rendering.createHtmlPreset(withDefaultAdapters())
  ).render(document)

  for (const text of [
    '<strong>package</strong>',
    'katex',
    'spoiler',
    'background-color: #ff0000'
  ]) {
    check(output.includes(text), text)
  }

  const messages = rendering.createMessageRenderer({
    origin: 'https://q.example.test'
  })

  const message = parser.parse(
    'hello\nhttps://q.example.test/files/00000000-0000-0000-0000-000000000001'
  )
  const html = messages.renderCondensed(message)
  const cards = messages.extractResourceLinks(message)
  const result = message.collect()

  check(
    result.get(html) === 'hello',
    'Packed condensed renderer changed the message text'
  )

  check(
    result.get(cards)[0]?.type === 'file',
    'Packed card extractor did not find the file card'
  )

  const custom = createRenderer(
    new PresetBuilder().add(createHtmlPlugin()).build()
  )

  check(
    custom.render(parser.parseInline('**shared declaration**').ast()) ===
      '<strong>shared declaration</strong>',
    'Packed shared renderer did not preserve CommonMark strong text'
  )
} finally {
  runtime.dispose()
}

console.log(
  'Packed renderer consumer: declarations, HTML, CSS, and Wasm integration passed'
)
