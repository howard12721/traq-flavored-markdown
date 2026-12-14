import {
  createHtmlRenderer,
  createMessageRenderer,
  createRuntime,
  presets,
  schema,
  withDefaultAdapters
} from '../../support/traq-markdown.ts'

import '../../../packages/profiles/traq/dist/index.css'
import '../../../packages/plugins/extensions/node_modules/katex/dist/katex.min.css'
import '../../../packages/plugins/commonmark/node_modules/highlight.js/styles/default.css'
import './gallery.scss'

const response = await fetch('/packages/runtimes/traq/dist/parser.wasm')
if (!response.ok) throw new Error('Wasm fixture unavailable')

const runtime = await createRuntime(
  new Uint8Array(await response.arrayBuffer())
)

const parser = runtime.createParser(presets.traq.v1)

const renderer = createHtmlRenderer(
  withDefaultAdapters({
    images: { validate: value => value.startsWith('/tests/browser/') }
  })
)

const gallery = document.querySelector('#gallery')!

const append = (id: string, html: string, className = 'markdown-body') => {
  const section = document.createElement('section')
  section.id = id
  section.className = className
  section.innerHTML = html
  gallery.append(section)
  return section
}

const samples = {
  blocks:
    '# Heading\n\n- first\n- second\n\n> quoted\n\n##### Small heading\n\n###### Smallest heading',
  table: '| left | right |\n| :--- | ---: |\n| a | b |\n| c | d |',
  inline: '**bold** *italic* ~~gone~~ ==marked== !!**secret**!! :0xff0000:',
  colors: ':0xf00: :0xf008: :0xff0000: :0xff000080: :0xf000: :0xff0000ff:',
  math: '$x^2$\n\n```js\nconst answer = 42\n```',
  safe: '<img src=x onerror="document.body.dataset.injected=1"> [unsafe](javascript:alert(1)) [safe](https://example.test)',
  image: '![alternative](/tests/browser/fixtures/pixel.svg)',
  fallback:
    '![**important** `code` !{"type":"channel","raw":"#general","id":"00000000-0000-0000-0000-000000000001"}](https://example.test/no.png)',
  links:
    'hogehoge(https://example.test/a)fugafuga\nhttps://example.test/tail_\nhttps://example.test/tail-\nhttps://example.test/~user/page\n~~https://example.test/a~~\n<https://example.test/a(b)~_->\n_<https://example.test/a_>_\nhogehoge(https://en.wikipedia.org/wiki/Function_(mathematics))fugafuga\nhttps://example.test/a(b(c))\nhttps://example.test/a(b'
}

for (const [id, source] of Object.entries(samples)) {
  const document = parser.parse(source)
  const html = renderer.render(document)
  append(id, document.collect().get(html))
}

const messages = createMessageRenderer({
  origin: 'https://q.example.test',
  ...withDefaultAdapters()
})

const message = parser.parse(
  'hello\nhttps://q.example.test/files/00000000-0000-0000-0000-000000000001'
)

const standard = messages.renderStandard(message)
const condensed = messages.renderCondensed(message)
const cards = messages.extractResourceLinks(message)

const rendered = message.collect()

append('standard', rendered.get(standard))
append('condensed', rendered.get(condensed), 'markdown-inline-body')

append(
  'cards',
  rendered
    .get(cards)
    .map(card => card.type)
    .join(', '),
  ''
)

const original = parser.parseInline('original').ast()
const originalView = append('original', renderer.render(original))
const editedView = append('edited', '')

document.querySelector('#edit')!.addEventListener('click', () => {
  const draft = original.toMutable()
  draft.source = 'modified'
  const text = draft.children[0]
  if (text.kind !== 'commonmark.text') throw new Error('Expected text fixture')

  text.data.value = 'modified'
  editedView.innerHTML = renderer.render(schema.createDocument(draft))
  originalView.innerHTML = renderer.render(original)
})

document.querySelector('#status')!.textContent = 'Ready'
