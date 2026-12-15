import { parseResourceLink } from '@traq-flavored-markdown/profile-traq/messages'
import { expect, test } from 'bun:test'

import {
  createMessageRenderer,
  endsWithResourceLink,
  withDefaultAdapters
} from '../../../../support/traq-markdown.ts'
import { commonParser, parser } from './setup.js'

const origin = 'https://q.example.test',
  fileId = '00000000-0000-0000-0000-000000000001',
  messageId = '00000000-0000-0000-0000-000000000002'

const file = origin + '/files/' + fileId,
  quote = origin + '/messages/' + messageId

const view = createMessageRenderer(withDefaultAdapters({ origin }))

test('message renderers keep telephone links and preserve rejected link labels', () => {
  for (const renderer of [view.renderStandard, view.renderCondensed]) {
    expect(
      renderer(parser.parse('[090-1234-5678](tel:+819012345678)').ast())
    ).toContain('href="tel:+819012345678"')

    expect(renderer(parser.parse('<hoge:hoge>').ast())).toContain('hoge:hoge')

    expect(renderer(parser.parse('a <em>b</em>').ast())).toContain(
      'a &lt;em&gt;b&lt;/em&gt;'
    )
  }
})

test('resource links normalize identifiers and require exact paths', () => {
  const uppercase = origin + '/files/ABCDEF00-0000-0000-0000-000000000001'

  expect(parseResourceLink(uppercase, origin)).toEqual({
    type: 'file',
    id: 'abcdef00-0000-0000-0000-000000000001'
  })

  expect(parseResourceLink(file + '/extra', origin)).toBeUndefined()
  expect(parseResourceLink(file + '/', origin)).toBeUndefined()

  expect(view.renderStandard(parser.parse(file + '/extra').ast())).toContain(
    file + '/extra'
  )
})

test('message consumers share link analysis per collection and preserve the AST', () => {
  const source = '本文\n' + file + '\n' + quote
  const visited: string[] = []
  const renderer = createMessageRenderer({
    origin,
    links: {
      validate: destination => {
        visited.push(destination)
        return true
      }
    }
  })

  expect(Object.keys(renderer).sort()).toEqual([
    'extractResourceLinks',
    'renderCondensed',
    'renderStandard'
  ])

  const document = parser.parse(source)
  const snapshot = document.project(ast => ast.toMutable())
  const normal = renderer.renderStandard(document)
  const condensed = renderer.renderCondensed(document)
  const cards = renderer.extractResourceLinks(document)
  const ast = document.materialize()

  expect(visited).toEqual([])
  const results = document.collect()
  expect(results.get(normal)).toBe('<p>本文</p>\n')
  expect(results.get(condensed)).toBe('本文')
  expect(results.get(cards)).toEqual([
    { type: 'file', id: fileId },
    { type: 'message', id: messageId }
  ])
  expect(results.get(ast).document).toEqual(results.get(snapshot))
  expect(visited).toEqual([file, quote])

  expect(document.collect().get(cards)).toEqual(results.get(cards))
  expect(visited).toEqual([file, quote, file, quote])

  expect(
    view.renderStandard(parser.parse(file + '\n\n' + quote).ast())
  ).toContain(file)
})

test('scheme-relative URLs share HTTPS card and resource-label behavior', () => {
  const relativeFile = file.replace('https:', '')
  const document = parser.parse('本文\n' + relativeFile).ast()

  expect(view.renderStandard(document)).toBe('<p>本文</p>\n')
  expect(view.renderCondensed(document)).toBe('本文')
  expect(view.extractResourceLinks(document)).toEqual([
    { type: 'file', id: fileId }
  ])

  for (const render of [view.renderStandard, view.renderCondensed]) {
    expect(
      render(parser.parse('本文 ' + relativeFile + ' 続き').ast())
    ).toContain('href="' + file + '"')
  }

  expect(
    view.renderStandard(parser.parse('[資料](' + relativeFile + ')').ast())
  ).toContain('href="' + relativeFile + '"')
})

test('resource extraction preserves how each external URL was written', () => {
  const url = 'https://trap.jp'
  const cases = [
    ['trap.jp', 'linkify', 'bareDomain', url],
    ['//trap.jp', 'linkify', 'schemeRelative', url],
    ['<trap.jp>', 'autolink', 'bareDomain', url],
    ['<//trap.jp>', 'autolink', 'schemeRelative', url],
    ['HTTPS://trap.jp', 'linkify', 'absolute', 'HTTPS://trap.jp'],
    ['[traP](https://trap.jp)', 'explicit', 'absolute', url]
  ] as const

  const source = cases.map(([notation]) => notation).join(' ')
  const resourceLinks = view.extractResourceLinks(parser.parse(source).ast())

  expect(resourceLinks).toEqual(
    cases.map(([, form, kind, url]) => ({
      type: 'url',
      form,
      destination: { kind, url }
    }))
  )

  for (const source of ['trap.jp', '//trap.jp']) {
    const document = parser.parse(source).ast()

    expect(view.renderStandard(document), source).toContain(`href="${url}"`)
    expect(endsWithResourceLink(document, origin), source).toBe(
      source.startsWith('//')
    )
  }
})

test('bare traQ resource URLs remain inline links', () => {
  const resourceOrigin = 'https://q.trap.jp'
  const url = resourceOrigin + '/files/' + fileId
  const document = parser.parse(url.slice('https://'.length)).ast()
  const renderer = createMessageRenderer(
    withDefaultAdapters({ origin: resourceOrigin })
  )

  expect(renderer.renderStandard(document)).toContain(`href="${url}"`)
  expect(renderer.extractResourceLinks(document)).toEqual([])
  expect(endsWithResourceLink(document, resourceOrigin)).toBe(false)
})

test('resource extraction respects Markdown context and retains repeated external links', () => {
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

  expect(view.extractResourceLinks(parser.parse(source).ast())).toEqual([
    { type: 'file', id: fileId },
    { type: 'message', id: messageId },
    {
      type: 'url',
      form: 'linkify',
      destination: { kind: 'absolute', url: 'https://example.com' }
    },
    {
      type: 'url',
      form: 'linkify',
      destination: { kind: 'absolute', url: 'https://example.com' }
    }
  ])

  for (const source of [
    '!!' + file + '!!',
    '`' + file + '`',
    '```\n' + file + '\n```'
  ]) {
    expect(view.extractResourceLinks(parser.parse(source).ast())).toEqual([])
  }

  expect(parseResourceLink(origin + '/channels/test', origin)).toBeUndefined()

  expect(
    parseResourceLink(origin + '/channels/test', origin + '/')
  ).toBeUndefined()

  expect(parseResourceLink(origin + '/files/invalid', origin)).toBeUndefined()
  expect(parseResourceLink('javascript:alert(1)', origin)).toBeUndefined()
  expect(parseResourceLink('/files/' + fileId, origin)).toBeUndefined()

  expect(parseResourceLink(file + '?download=1', origin)).toEqual({
    type: 'file',
    id: fileId
  })

  expect(
    parseResourceLink('https://other.test/files/' + fileId, origin)
  ).toEqual({ type: 'url', url: 'https://other.test/files/' + fileId })

  for (const value of [
    'https://Q.EXAMPLE.TEST/files/' + fileId,
    'https://q.example.test:443/files/' + fileId
  ]) {
    expect(parseResourceLink(value, origin)).toEqual({
      type: 'url',
      url: value
    })
  }

  expect(
    createMessageRenderer({ origin: origin + '///' }).extractResourceLinks(
      parser.parse(file).ast()
    )
  ).toEqual([{ type: 'file', id: fileId }])
})

test('condensed labels retained card links without removing explicit labels from message content', () => {
  const document = parser.parse('[資料](' + file + ') ' + quote + ' 続き').ast()
  expect(view.renderStandard(document)).toMatch(/>資料<\/a>/)
  const text = view.renderCondensed(document)
  expect(text).toMatch(/>\[\[添付ファイル\]\]<\/a>/)
  expect(text).toMatch(/>\[\[引用メッセージ\]\]<\/a> 続き/)
  expect(view.renderCondensed(parser.parse(file).ast())).toBe('')

  expect(view.renderStandard(parser.parse('<' + file + '>').ast())).toMatch(
    /<a /
  )
})

test('condensed preserves explicit quote links and their labels', () => {
  for (const source of [
    '[AAA](' + quote + ')',
    '[**AAA**](' + quote + ')',
    '[AAA][quote]\n\n[quote]: ' + quote,
    '<' + quote + '>'
  ]) {
    const document = parser.parse(source).ast()
    const html = view.renderCondensed(document)

    expect(html).toMatch(/<a /)
    expect(html).not.toMatch(/\[\[引用メッセージ\]\]/)

    expect(html).toBe(view.renderStandard(document).trim().slice(3, -4))

    expect(view.extractResourceLinks(document)).toEqual([
      { type: 'message', id: messageId }
    ])
  }
})

test('traQ condensed flattens full-document block structure and break nodes', () => {
  expect(
    view.renderCondensed({
      source: '<unknown>',
      children: [{ kind: 'custom', span: { start: 0, end: 9 }, data: {} }]
    })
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
    expect(view.renderCondensed(parser.parse(source).ast())).toBe(expected)
  }

  expect(view.renderStandard(parser.parse('a\nb').ast())).toMatch(/<br>/)

  expect(view.renderCondensed(parser.parse('a\n\n\n\nb').ast())).not.toMatch(
    /<br>/
  )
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
    expect(view.renderCondensed(parser.parse(source).ast())).toBe(expected)
  }
})

test('condensed renders images as links and restricts math size commands', () => {
  const images = commonParser()

  expect(
    view.renderCondensed(
      images.parse('![alt](https://example.test/a.png)').ast()
    )
  ).toBe('<a href="https://example.test/a.png" data-is-image>alt</a>')

  expect(view.renderCondensed(parser.parse('$\\Huge x$').ast())).not.toMatch(
    /size11|katex-display/
  )

  expect(view.renderCondensed(parser.parse('$$x$$').ast())).not.toMatch(
    /katex-block|katex-display/
  )

  expect(view.renderStandard(parser.parse('$$x$$').ast())).toMatch(
    /katex-block/
  )
})

test('attachment spacing checks the complete AST instead of its final source line', () => {
  expect(
    endsWithResourceLink(parser.parse('本文\n' + file).ast(), origin)
  ).toBe(true)

  expect(
    endsWithResourceLink(parser.parse('本文\n<' + file + '>').ast(), origin)
  ).toBe(false)

  expect(endsWithResourceLink(parser.parse('本文 ' + file).ast(), origin)).toBe(
    false
  )
  expect(endsWithResourceLink(parser.parse('~~~\n' + file).ast(), origin)).toBe(
    false
  )

  expect(
    endsWithResourceLink(parser.parse('!!' + file + '!!').ast(), origin)
  ).toBe(false)

  expect(
    endsWithResourceLink(
      parser.parse('[' + file + '](' + file + ')').ast(),
      origin
    )
  ).toBe(false)
})

test('trailing bare card links are omitted independently of attachment spacing', () => {
  const document = parser.parse('本文 ' + file).ast()
  expect(endsWithResourceLink(document, origin)).toBe(false)
  expect(view.renderStandard(document)).toBe('<p>本文 </p>\n')
  expect(view.renderCondensed(document)).toBe('本文 ')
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
      const document = parser.parse('本文' + separator + url)
      const standardRef = view.renderStandard(document)
      const condensedRef = view.renderCondensed(document)
      const cardsRef = view.extractResourceLinks(document)
      const result = document.collect()
      expect(result.get(standardRef)).toBe(standard)
      expect(result.get(condensedRef)).toBe(condensed)
      expect(result.get(cardsRef)).toEqual([card])
    }
  }

  expect(
    view.renderStandard(parser.parse('本文 ' + file + '\n' + quote).ast())
  ).toBe('<p>本文 </p>\n')
})
