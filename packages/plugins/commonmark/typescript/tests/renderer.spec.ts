import type {
  ReadonlyDocument,
  ReadonlyNode
} from '@traq-flavored-markdown/core'
import { expect, test } from 'bun:test'

import { names } from '../src/generated/nodes.js'
import { createHtmlRenderer } from '../src/renderer/index.js'

test('empty highlighted HTML is explicit while undefined selects escaped source', () => {
  const document = {
    source: 'source',
    children: [
      {
        kind: names.CodeBlock,
        data: { fenced: true, info: 'text', literal: 'source' },
        span: { start: 0, end: 6 }
      }
    ]
  }

  expect(
    createHtmlRenderer({
      highlight: () => ({ kind: 'content', html: '' })
    }).render(document)
  ).toBe('<pre><code class="language-text"></code></pre>\n')

  expect(
    createHtmlRenderer({
      highlight: () => ({ kind: 'block', html: '' })
    }).render(document)
  ).toBe('\n')

  expect(
    createHtmlRenderer({ highlight: () => undefined }).render(document)
  ).toContain('source')
})

test('display defaults resolve undefined before HTML and link handlers run', () => {
  const source = '<script>evil()</script>'

  const raw = {
    source,
    children: [
      {
        kind: names.HtmlInline,
        data: { literal: source },
        span: { start: 0, end: source.length }
      }
    ]
  }

  expect(createHtmlRenderer({ rawHtml: undefined }).render(raw)).toBe(
    '&lt;script&gt;evil()&lt;/script&gt;'
  )

  const unsafe = {
    source: '[x](javascript:x)',
    children: [
      {
        kind: names.Link,
        data: {
          destination: { kind: 'absolute', url: 'javascript:x' },
          title: null,
          form: 'explicit'
        },
        span: { start: 0, end: 17 },
        children: [
          { kind: names.Text, data: { value: 'x' }, span: { start: 1, end: 2 } }
        ]
      }
    ]
  }

  expect(createHtmlRenderer({ validateLink: undefined }).render(unsafe)).toBe(
    'x'
  )
})

test('rejected images use the link policy and escape their labels and attributes', () => {
  const destination = 'https://example.test/a.png?a=1&b=2'
  const source = `![<image>&](${destination})`

  const document = {
    source,
    children: [
      {
        kind: names.Image,
        data: { destination, title: 'a"b', labelSource: '<image>&' },
        span: { start: 0, end: source.length },
        children: [
          {
            kind: names.Text,
            data: { value: '<image>&' },
            span: { start: 2, end: 10 }
          }
        ]
      }
    ]
  }

  expect(
    createHtmlRenderer({
      validateImage: () => false,
      linkAttributes: { target: '_blank', rel: 'noopener' }
    }).render(document)
  ).toBe(
    '<a href="https://example.test/a.png?a=1&amp;b=2" target="_blank" rel="noopener" title="a&quot;b">&lt;image&gt;&amp;</a>'
  )

  expect(
    createHtmlRenderer({
      validateImage: () => false,
      validateLink: () => false
    }).render(document)
  ).toBe('&lt;image&gt;&amp;')
})

test('a rejected image inside a link keeps the enclosing destination even when its own URL is rejected', () => {
  const destination = 'https://example.test/page'
  const imageUrl = 'https://blocked.test/badge.svg'
  const source = `[![badge](${imageUrl})](${destination})`

  const document = {
    source,
    children: [
      {
        kind: names.Link,
        data: {
          destination: { kind: 'absolute', url: destination },
          title: null,
          form: 'explicit'
        },
        span: { start: 0, end: source.length },
        children: [
          {
            kind: names.Image,
            data: {
              destination: imageUrl,
              title: null,
              labelSource: 'badge'
            },
            span: { start: 1, end: source.indexOf(')]') + 1 },
            children: [
              {
                kind: names.Text,
                data: { value: 'badge' },
                span: { start: 3, end: 8 }
              }
            ]
          }
        ]
      }
    ]
  }

  expect(
    createHtmlRenderer({
      validateImage: () => false,
      validateLink: url => url === destination
    }).render(document)
  ).toBe(`<a href="${destination}">badge</a>`)
})

test('list layout uses visible children and applies item replacement through renderChildren', () => {
  const text = (start: number): ReadonlyNode => ({
    kind: names.Text,
    data: { value: start ? 'b' : 'a' },
    span: { start, end: start + 1 }
  })

  const paragraph = (start: number): ReadonlyNode => ({
    kind: names.Paragraph,
    data: {},
    span: { start, end: start + 1 },
    children: [text(start)]
  })

  const first: ReadonlyNode = {
    kind: names.ListItem,
    data: {},
    span: { start: 0, end: 1 },
    children: [paragraph(0)]
  }

  const second: ReadonlyNode = {
    kind: names.ListItem,
    data: {},
    span: { start: 1, end: 2 },
    children: [paragraph(1)]
  }

  const document: ReadonlyDocument = {
    source: 'ab',
    children: [
      {
        kind: names.List,
        data: {
          kind: { type: 'ordered', start: 3, delimiter: 'parenthesis' },
          tight: true
        },
        span: { start: 0, end: 2 },
        children: [first, second]
      }
    ]
  }

  const view = createHtmlRenderer()

  expect(view.render(document)).toBe(
    '<ol start="3">\n<li>a</li>\n<li>b</li>\n</ol>\n'
  )

  expect(
    view.render(document, {
      omittedNodes: new Set([first]),
      childText: new Map([[second, '<replacement>']])
    })
  ).toBe('<ol start="3">\n<li>&lt;replacement&gt;</li>\n</ol>\n')
})
