import { parseResourceCardUrl } from '@traq-flavored-markdown/profile-traq/messages'
import { expect, test } from 'bun:test'

import {
  createMessageRenderer,
  endsWithResourceCard,
  withDefaultAdapters
} from '../../../../../tests/support/traq-markdown.ts'
import { classifyTraqLink } from '../../../../profiles/traq/typescript/src/traq/messages/cards.js'
import linkFixtures from '../../../tests/fixtures/traq-links.json' with { type: 'json' }
import { commonParser, parser } from './setup.js'

const origin = 'https://q.example.test',
  fileId = '00000000-0000-0000-0000-000000000001',
  messageId = '00000000-0000-0000-0000-000000000002'

const file = origin + '/files/' + fileId,
  quote = origin + '/messages/' + messageId

const view = createMessageRenderer(withDefaultAdapters({ origin }))

test('message renderers keep telephone links and preserve rejected link labels', () => {
  for (const renderer of [view.standard, view.condensed]) {
    expect(
      renderer.render(parser.parse('[090-1234-5678](tel:+819012345678)').ast())
        .html
    ).toContain('href="tel:+819012345678"')

    expect(renderer.render(parser.parse('<hoge:hoge>').ast()).html).toContain(
      'hoge:hoge'
    )

    expect(renderer.render(parser.parse('a <em>b</em>').ast()).html).toContain(
      'a &lt;em&gt;b&lt;/em&gt;'
    )
  }
})

test('URL meaning follows the shared Rust contract', () => {
  for (const fixture of linkFixtures) {
    expect(fixture.target, fixture.name).toEqual(
      classifyTraqLink(fixture.url, fixture.origin) ?? null
    )
  }

  const uppercase = origin + '/files/ABCDEF00-0000-0000-0000-000000000001'

  expect(parseResourceCardUrl(uppercase, origin)).toEqual({
    type: 'file',
    id: 'abcdef00-0000-0000-0000-000000000001'
  })

  expect(parseResourceCardUrl(file + '/extra', origin)).toBeUndefined()
  expect(parseResourceCardUrl(file + '/', origin)).toBeUndefined()

  expect(
    view.standard.render(parser.parse(file + '/extra').ast()).html
  ).toContain(file + '/extra')
})

test('message rendering extracts cards, trims trailing bare links, and keeps the AST reusable', () => {
  const source = '本文\n' + file + '\n' + quote,
    document = parser.parse(source).ast(),
    snapshot = document.toMutable()

  expect(Object.keys(view).sort()).toEqual([
    'condensed',
    'prepare',
    'render',
    'standard'
  ])

  for (const renderer of [view.standard, view.condensed]) {
    expect(Object.keys(renderer)).toEqual(['render'])
  }

  const normal = view.standard.render(document),
    condensed = view.condensed.render(document)

  expect(normal.html).toBe('<p>本文</p>\n')
  expect(condensed.html).toBe('本文')
  expect(normal.rawText).toBe(source)

  expect(normal.cards).toEqual([
    { type: 'file', id: fileId },
    { type: 'message', id: messageId }
  ])

  expect(condensed.cards).toEqual(normal.cards)
  expect(document.document).toEqual(snapshot)
  expect(view.standard.render(document).html).toBe(normal.html)

  expect(
    view.standard
      .render(parser.parse(file + '\n\n' + quote).ast())
      .html.includes(file)
  ).toBe(true)
})

test('scheme-relative URLs share HTTPS card and resource-label behavior', () => {
  const relativeFile = file.replace('https:', '')
  const document = parser.parse('本文\n' + relativeFile).ast()

  for (const renderer of [view.standard, view.condensed]) {
    const rendered = renderer.render(document)

    expect(rendered.html).toBe(
      renderer === view.standard ? '<p>本文</p>\n' : '本文'
    )

    expect(rendered.cards).toEqual([{ type: 'file', id: fileId }])

    expect(
      renderer.render(parser.parse('本文 ' + relativeFile + ' 続き').ast()).html
    ).toContain(`href="${file}"`)
  }

  expect(
    view.standard.render(parser.parse('//example.com/path').ast()).cards
  ).toEqual([{ type: 'url', url: 'https://example.com/path' }])

  expect(
    view.standard.render(parser.parse('[資料](' + relativeFile + ')').ast())
      .html
  ).toContain(`href="${relativeFile}"`)
})

test('card extraction respects Markdown context and preserves external URL candidates', () => {
  const source =
    file +
    ' mid ' +
    file +
    '\n[quoted](' +
    quote +
    ')\n!!' +
    quote +
    '!!\n`' +
    quote +
    '`\nhttps://example.com\nhttps://example.com'

  expect(view.standard.render(parser.parse(source).ast()).cards).toEqual([
    { type: 'file', id: fileId },
    { type: 'message', id: messageId },
    { type: 'url', url: 'https://example.com' },
    { type: 'url', url: 'https://example.com' }
  ])

  for (const source of [
    '!!' + file + '!!',
    '`' + file + '`',
    '```\n' + file + '\n```'
  ]) {
    expect(view.standard.render(parser.parse(source).ast()).cards).toEqual([])
  }

  expect(
    parseResourceCardUrl(origin + '/channels/test', origin)
  ).toBeUndefined()

  expect(
    parseResourceCardUrl(origin + '/channels/test', origin + '/')
  ).toBeUndefined()

  expect(
    parseResourceCardUrl(origin + '/files/invalid', origin)
  ).toBeUndefined()
  expect(parseResourceCardUrl('javascript:alert(1)', origin)).toBeUndefined()
  expect(parseResourceCardUrl('/files/' + fileId, origin)).toBeUndefined()

  expect(parseResourceCardUrl(file + '?download=1', origin)).toEqual({
    type: 'file',
    id: fileId
  })

  expect(
    parseResourceCardUrl('https://other.test/files/' + fileId, origin)
  ).toEqual({ type: 'url', url: 'https://other.test/files/' + fileId })

  for (const value of [
    'https://Q.EXAMPLE.TEST/files/' + fileId,
    'https://q.example.test:443/files/' + fileId
  ]) {
    expect(parseResourceCardUrl(value, origin)).toEqual({
      type: 'url',
      url: value
    })
  }

  expect(
    createMessageRenderer({ origin: origin + '///' }).standard.render(
      parser.parse(file).ast()
    ).cards
  ).toEqual([{ type: 'file', id: fileId }])
})

test('condensed labels retained card links without removing explicit labels from message content', () => {
  const document = parser.parse('[資料](' + file + ') ' + quote + ' 続き').ast()
  expect(view.standard.render(document).html).toMatch(/>資料<\/a>/)
  const text = view.condensed.render(document).html
  expect(text).toMatch(/>\[\[添付ファイル\]\]<\/a>/)
  expect(text).toMatch(/>\[\[引用メッセージ\]\]<\/a> 続き/)
  expect(view.condensed.render(parser.parse(file).ast()).html).toBe('')

  expect(
    view.standard.render(parser.parse('<' + file + '>').ast()).html
  ).toMatch(/<a /)
})

test('condensed preserves explicit quote links and their labels', () => {
  for (const source of [
    '[AAA](' + quote + ')',
    '[**AAA**](' + quote + ')',
    '[AAA][quote]\n\n[quote]: ' + quote,
    '<' + quote + '>'
  ]) {
    const document = parser.parse(source).ast(),
      result = view.condensed.render(document)

    expect(result.html).toMatch(/<a /)
    expect(result.html).not.toMatch(/\[\[引用メッセージ\]\]/)

    expect(result.html).toBe(
      view.standard.render(document).html.trim().slice(3, -4)
    )

    expect(result.cards).toEqual([{ type: 'message', id: messageId }])
  }
})

test('traQ condensed flattens full-document block structure and break nodes', () => {
  expect(
    view.condensed.render({
      source: '<unknown>',
      children: [{ kind: 'custom', span: { start: 0, end: 9 }, data: {} }]
    }).html
  ).toBe('&lt;unknown&gt;')

  for (const [source, expected] of [
    ['a\nb', 'a b'],
    ['a  \nb', 'a b'],
    ['a\n\nb', 'a b'],
    ['# heading\n\ntext', '# heading text'],
    ['- one\n- two', '- one - two'],
    ['> quote\n> next', '> quote next'],
    ['| a | b |\n| - | - |\n| c | d |', '| a | b | | c | d |'],
    ['```\na\nb\n```', '<code>a\nb\n</code>']
  ] as const) {
    expect(view.condensed.render(parser.parse(source).ast()).html).toBe(
      expected
    )
  }

  expect(view.standard.render(parser.parse('a\nb').ast()).html).toMatch(/<br>/)

  expect(
    view.condensed.render(parser.parse('a\n\n\n\nb').ast()).html
  ).not.toMatch(/<br>/)
})

test('condensed numbers ordered list items from the list start', () => {
  for (const [source, expected] of [
    ['1. one\n1. two\n1. three', '1. one 2. two 3. three'],
    ['4) four\n4) five', '4) four 5) five'],
    [
      '1. outer\n   1. inner\n   1. next\n1. last',
      '1. outer 1. inner 2. next 2. last'
    ]
  ] as const) {
    expect(view.condensed.render(parser.parse(source).ast()).html).toBe(
      expected
    )
  }
})

test('condensed renders images as links and restricts math size commands', () => {
  const images = commonParser()

  expect(
    view.condensed.render(
      images.parse('![alt](https://example.test/a.png)').ast()
    ).html
  ).toBe('<a href="https://example.test/a.png" data-is-image>alt</a>')

  expect(
    view.condensed.render(parser.parse('$\\Huge x$').ast()).html
  ).not.toMatch(/size11|katex-display/)

  expect(view.condensed.render(parser.parse('$$x$$').ast()).html).not.toMatch(
    /katex-block|katex-display/
  )

  expect(view.standard.render(parser.parse('$$x$$').ast()).html).toMatch(
    /katex-block/
  )
})

test('attachment spacing checks the complete AST instead of its final source line', () => {
  expect(
    endsWithResourceCard(parser.parse('本文\n' + file).ast(), origin)
  ).toBe(true)

  expect(
    endsWithResourceCard(parser.parse('本文\n<' + file + '>').ast(), origin)
  ).toBe(false)

  expect(endsWithResourceCard(parser.parse('本文 ' + file).ast(), origin)).toBe(
    false
  )
  expect(endsWithResourceCard(parser.parse('~~~\n' + file).ast(), origin)).toBe(
    false
  )

  expect(
    endsWithResourceCard(parser.parse('!!' + file + '!!').ast(), origin)
  ).toBe(false)

  expect(
    endsWithResourceCard(
      parser.parse('[' + file + '](' + file + ')').ast(),
      origin
    )
  ).toBe(false)
})

test('trailing bare card links are omitted independently of attachment spacing', () => {
  const document = parser.parse('本文 ' + file).ast()
  expect(endsWithResourceCard(document, origin)).toBe(false)
  expect(view.standard.render(document).html).toBe('<p>本文 </p>\n')
  expect(view.condensed.render(document).html).toBe('本文 ')
})

test('trailing resource URLs are omitted after inline text and both Markdown breaks', () => {
  for (const [url, card] of [
    [file, { type: 'file', id: fileId }],
    [quote, { type: 'message', id: messageId }]
  ] as const) {
    for (const [separator, standard, condensed] of [
      [' ', '<p>本文 </p>\n', '本文 '],
      ['\n', '<p>本文</p>\n', '本文'],
      ['  \n', '<p>本文<br>\n</p>\n', '本文 '],
      ['\\\n', '<p>本文<br>\n</p>\n', '本文 ']
    ] as const) {
      const document = parser.parse('本文' + separator + url).ast()
      const original = document.toMutable()
      const result = view.render(document)
      expect(result.standard.html).toBe(standard)
      expect(result.condensed.html).toBe(condensed)
      expect(result.standard.cards).toEqual([card])
      expect(result.condensed.cards).toEqual([card])
      expect(document.document).toEqual(original)
    }
  }

  expect(
    view.standard.render(parser.parse('本文 ' + file + '\n' + quote).ast()).html
  ).toBe('<p>本文 </p>\n')
})
