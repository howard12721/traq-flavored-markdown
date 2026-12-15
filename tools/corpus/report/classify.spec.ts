import { expect, test } from 'bun:test'

import {
  type Classification,
  classificationAt,
  classificationVersion,
  encodeClassification,
  needsReview,
  validClassifications
} from '../protocol/classification.ts'
import type { DifferenceRow } from '../protocol/comparison.ts'
import { parseReport } from '../protocol/report.ts'
import {
  fixtureKatexError,
  fixtureLinkedImage,
  fixtureMetadata,
  fixtureRows
} from '../testing/fixtures.ts'
import { ReportRepository } from '../viewer/data/repository.ts'
import { initialViewerState } from '../viewer/state.ts'
import { aggregateDifferences } from './aggregate.ts'
import { classifyDifference } from './classify.ts'

const row = (before: string, after: string, source = ''): DifferenceRow => ({
  ...fixtureRows[0],
  source,
  before: { kind: 'html', value: before },
  after: { kind: 'html', value: after }
})

test('domain completion, recognition and removal have distinct evidence', () => {
  const label = 'Trap.JP/path'
  const link = (scheme: string) =>
    `<a href="${scheme}://trap.jp/path">${label}</a>`
  const https = link('https')
  const http = link('http')

  for (const profile of ['render', 'inline'] as const) {
    const completed = classifyDifference({
      ...row(http, https, label),
      profile
    })
    expect(completed).toEqual({ tags: ['link.domain_https'], complete: true })
    expect(needsReview(completed)).toBe(false)
    expect(
      classifyDifference(
        row(http + ':org/repo', https + ':org/repo', label + ':org/repo')
      ).tags
    ).toEqual(['link.domain_https'])
    expect(
      classifyDifference(row(http + ':8080', https + ':8080', label + ':8080'))
        .complete
    ).toBe(false)
    expect(
      classifyDifference({ ...row(label, https, label), profile })
    ).toEqual({
      tags: ['link.domain_added'],
      complete: true
    })
  }

  for (const source of [
    'https://' + label,
    'x.' + label,
    label + '/more',
    '[' + label + '](http://trap.jp/path)'
  ]) {
    expect(classifyDifference(row(http, https, source)).complete).toBe(false)
  }

  expect(
    classifyDifference(row(http, https.replace('trap.jp', 'wrong.jp'), label))
      .complete
  ).toBe(false)
  expect(
    classifyDifference(
      row('node.js', '<a href="https://node.js">node.js</a>', 'node.js')
    ).complete
  ).toBe(false)
  expect(
    classifyDifference(row(http + ' old', https + ' new', label)).complete
  ).toBe(false)
})

test('class whitespace, placeholder languages and image labels have specific classifications', () => {
  const stamp = '<i class="emoji message-emoji ">:stamp:</i>'
  expect(
    classifyDifference(row(stamp, stamp.replace('emoji "', 'emoji"')))
  ).toEqual({
    tags: ['html.serialization'],
    complete: true
  })

  const code =
    '<pre class="traq-code traq-lang"><code class="lang-undefined">body</code></pre>'
  expect(
    classifyDifference(row(code, code.replace(' class="lang-undefined"', '')))
      .tags
  ).toEqual(['html.code_language'])

  const anchor =
    '<a href="image.jpg" target="_blank" rel="nofollow noopener noreferrer"></a>'
  const label = anchor.replace('></a>', '>[[画像]]</a>')
  expect(
    classifyDifference(row('!' + anchor, label, '![](image.jpg)'))
  ).toEqual({
    tags: ['image.fallback_label'],
    complete: true
  })
  expect(
    classifyDifference(row('!' + anchor, label, '![](other.jpg)')).complete
  ).toBe(false)
})

test('spelling takes precedence and stays separate from inline content spacing', () => {
  const before = '<a href="//example.jp" title="docs">docs</a>'
  const after = '<a title="docs" href="https://example.jp">docs</a>'
  expect(
    classifyDifference(row(before, after, '[docs](//example.jp)'))
  ).toEqual({
    tags: ['html.serialization'],
    complete: true
  })

  const mixed = {
    ...row(
      '<i class="emoji message-emoji ">a</i> b',
      '<i class="emoji message-emoji">a</i>b'
    ),
    profile: 'inline' as const
  }
  expect(classifyDifference(mixed, undefined, 0n)).toEqual({
    tags: ['html.serialization', 'text.inline_spacing'],
    complete: true
  })
  expect(
    classifyDifference({
      ...mixed,
      after: { kind: 'html', value: mixed.after.value + 'c' }
    }).complete
  ).toBe(false)
})

test('image fallback preserves bracketed and emphasized labels', () => {
  for (const [label, body] of [
    ['[[notes]]', '[[notes]]'],
    ['*notes*', '<em>notes</em>']
  ]) {
    const link =
      '<a href="image.jpg" target="_blank" rel="nofollow noopener noreferrer">' +
      body +
      '</a>'
    const source = '![' + label + '](image.jpg)'
    expect(classifyDifference(row('!' + link, link, source)).tags).toEqual([
      'image.fallback_label'
    ])
    expect(
      classifyDifference(
        row('!' + link, link.replace('notes', 'other'), source)
      ).complete
    ).toBe(false)
  }
})

test('classification proves full coverage while keeping mixed and unknown residuals visible', () => {
  const accepted = classifyDifference(fixtureLinkedImage)
  expect(accepted).toEqual({ tags: ['image.linked'], complete: true })
  expect(needsReview(accepted)).toBe(false)

  const mixed = {
    ...fixtureLinkedImage,
    before: {
      kind: 'html' as const,
      value: fixtureLinkedImage.before.value + ' old'
    },
    after: {
      kind: 'html' as const,
      value: fixtureLinkedImage.after.value + ' new'
    }
  }

  const partial = classifyDifference(mixed)
  expect(partial.tags).toContain('image.linked')
  expect(partial.complete).toBe(false)
  expect(needsReview(partial)).toBe(true)

  expect(classifyDifference(row('old', 'new'))).toEqual({
    tags: [],
    complete: false
  })

  // An unchanged image in a message is not evidence of an image difference.
  expect(
    classifyDifference(
      row(
        fixtureLinkedImage.after.value + ' old',
        fixtureLinkedImage.after.value + ' new',
        fixtureLinkedImage.source
      )
    ).tags
  ).not.toContain('image.linked')
})

test('structural, color and diagnostic rules inspect changed outputs and protect literal contexts', () => {
  expect(classifyDifference(row('<p>a<br>b</p>', 'ab')).tags).toEqual([
    'block.breaks',
    'block.paragraph'
  ])

  expect(classifyDifference(row('<p>a<br>b</p>', 'ab')).complete).toBe(true)

  expect(
    classifyDifference(row('<code>&lt;br&gt;</code>', '<code></code>')).tags
  ).not.toContain('block.breaks')

  expect(
    classifyDifference(row('<p title="old">a</p>', '<p title="new">a</p>'))
      .complete
  ).toBe(false)

  const color = (value: string) =>
    `<i class="emoji message-emoji" title=":0x${value}:" style="background-color: #${value};">:0x${value}:</i>`

  const notation = classifyDifference(row(color('FF0000'), color('ff0000')))
  expect(notation).toEqual({
    tags: ['stamp.color_notation'],
    complete: true
  })
  expect(needsReview(notation)).toBe(false)

  expect(
    classifyDifference(row(color('FF0000') + ' old', color('FF0000') + ' new'))
      .tags
  ).not.toContain('stamp.color_notation')

  expect(classifyDifference(fixtureKatexError).tags).toContain(
    'math.diagnostic'
  )

  expect(classifyDifference(fixtureRows[1])).toEqual({
    tags: ['error.after'],
    complete: true
  })
})

test('classification indexes validate version, bit ranges, lengths and coverage independently of exclusion combinations', () => {
  const value: Classification = {
    tags: ['image.linked', 'block.breaks'],
    complete: true
  }

  const encoded = encodeClassification({ ...value, tags: [...value.tags] })
  expect(classificationAt(encoded, 0)).toEqual(value)
  expect(validClassifications(encoded, 1)).toBe(true)

  for (const invalid of [
    '8000000000000000',
    '4000000000000000',
    'not hexadecimal',
    encoded.slice(1)
  ]) {
    expect(validClassifications(invalid, 1)).toBe(false)
  }

  const metadata = fixtureMetadata()

  expect(() =>
    parseReport(
      { ...metadata, classificationVersion: classificationVersion + '-old' },
      { render: [], inline: [], plainText: [] }
    )
  ).toThrow('classification version')
})

test('inline image and list-number changes have separate mechanical rules', () => {
  expect(
    classifyDifference({ ...row('text  here', 'text here'), profile: 'inline' })
  ).toEqual({ tags: ['text.inline_spacing'], complete: true })

  expect(
    classifyDifference({
      ...row('<code>a b</code>', '<code>ab</code>'),
      profile: 'inline'
    })
  ).toEqual({ tags: ['text.whitespace'], complete: true })

  const single = {
    ...row(
      '!<a href="https://example.test/img" target="_blank" rel="nofollow noopener noreferrer">alt</a>',
      '<a href="https://example.test/img" data-is-image>alt</a>'
    ),
    profile: 'inline' as const
  }

  expect(classifyDifference(single)).toEqual({
    tags: ['image.inline'],
    complete: true
  })

  expect(
    classifyDifference({
      ...single,
      after: {
        kind: 'html',
        value: '<a href="https://wrong.test/img" data-is-image>alt</a>'
      }
    }).complete
  ).toBe(false)

  expect(
    classifyDifference({
      ...fixtureLinkedImage,
      profile: 'inline',
      after: {
        kind: 'html',
        value: fixtureLinkedImage.after.value.replace('!badge', 'badge')
      }
    })
  ).toEqual({ tags: ['image.inline_linked'], complete: true })

  const numbered = {
    ...row('1. a 1. b', '1. a 2. b', '1. a\n1. b'),
    profile: 'inline' as const
  }

  expect(classifyDifference(numbered)).toEqual({
    tags: ['block.numbering'],
    complete: true
  })

  expect(
    classifyDifference({
      ...numbered,
      before: { kind: 'html', value: '<code>1. a 1. b</code>' },
      after: { kind: 'html', value: '<code>1. a 2. b</code>' }
    }).complete
  ).toBe(false)

  const domain = classifyDifference(
    row(
      '<p><a href="http://example.test">example.test</a></p>',
      '<p>example.test</p>',
      'example.test'
    )
  )

  expect(domain).toEqual({ tags: ['link.domain'], complete: true })
})

test('plain-text Markdown classification requires matching source projections', () => {
  const origin = 'https://chat.example'
  const url = origin + '/messages/f31ccb08-ee3b-46e2-a2fb-13cb33d85f21'

  const classify = (source: string, before: string, after: string) =>
    classifyDifference(
      {
        ...row(before, after, source),
        profile: 'plainText',
        before: { kind: 'text', value: before },
        after: { kind: 'text', value: after }
      },
      origin
    )

  const source = [
    url,
    '- **label** and `~literal~`',
    '> escaped \\# &amp; ~~removed~~'
  ].join('\n')
  const before = source.replace(url, '[引用メッセージ]').replaceAll('\n', ' ')

  const result = classify(
    source,
    before,
    '[引用メッセージ] • label and ~literal~ escaped # & removed'
  )
  expect(result.complete).toBe(true)
  expect(needsReview(result)).toBe(true)
  expect(result.tags).toEqual([
    'text.markdown_blocks',
    'text.markdown_emphasis',
    'text.markdown_code',
    'text.markdown_escapes'
  ])

  expect(classify('`**x**`', '`**x**`', '**x**')).toEqual({
    tags: ['text.markdown_code'],
    complete: true
  })
  expect(classify('`**x**`', '`**x**`', 'x').complete).toBe(false)
  expect(classify('`foo`', '`bar`', 'bar').complete).toBe(false)
  expect(classify('**old**', '**old**', 'new').complete).toBe(false)
  expect(classify('&notit;', '&notit;', '¬it;').complete).toBe(false)
})

test('long messages require an exact result across independent projections', () => {
  const gap = 'x'.repeat(7000)
  const code = '<pre class="traq-code traq-lang"><code'
  const before =
    fixtureLinkedImage.before.value +
    code +
    ' class="lang-undefined">a</code></pre>' +
    gap +
    fixtureLinkedImage.before.value +
    code +
    ' class="lang-undefined">b</code></pre>'
  const after =
    fixtureLinkedImage.after.value +
    code +
    '>a</code></pre>' +
    gap +
    fixtureLinkedImage.after.value +
    code +
    '>b</code></pre>'
  expect(classifyDifference(row(before, after), undefined, 0n)).toEqual({
    tags: ['html.code_language', 'image.linked'],
    complete: true
  })
  expect(
    classifyDifference(row(before, after + 'more'), undefined, 0n).complete
  ).toBe(false)
})

test('plain-text tables, separators and images require matching content', () => {
  const source =
    '## Stats\n---\n| A | B |\n|---|---:|\n| **1** | 2 |\n\n![chart](https://example.org/chart)'
  const classify = (after: string) =>
    classifyDifference({
      ...row('', '', source),
      profile: 'plainText',
      before: { kind: 'text', value: source.replaceAll('\n', ' ') },
      after: { kind: 'text', value: after }
    })
  const result = classify('Stats A | B 1 | 2 chart')
  expect(result.complete).toBe(true)
  expect(result.tags).toContain('text.markdown_table')
  expect(result.tags).toContain('text.markdown_separator')
  expect(result.tags).toContain('text.markdown_image')
  expect(classify('Stats A | B 1 | 3 chart').complete).toBe(false)
  expect(classify('Stats A | B 1 | 2 other').complete).toBe(false)
})

test('plain-text classification composes headings, literal code, references and URL labels', () => {
  const origin = 'https://chat.example'
  const id = 'f31ccb08-ee3b-46e2-a2fb-13cb33d85f21'
  const reference = '!{"type":"user","raw":"@test","id":"' + id + '"}'
  const resource = origin + '/messages/' + id
  const encoded = 'https://example.test/%E6%97%A5/%2F/%25'
  const urlLabel = 'https://example.test/日/%2F/%25'

  const classify = (source: string, before: string, after: string) =>
    classifyDifference(
      {
        ...row(before, after, source),
        profile: 'plainText',
        before: { kind: 'text', value: before },
        after: { kind: 'text', value: after }
      },
      origin
    )

  const source = [
    reference,
    '## Heading　text',
    '[details](' + resource + ')',
    '<' + encoded + '>',
    '```text',
    '**literal** ' + encoded,
    '```'
  ].join('\n')

  const masked = '!!abc!! &quot;notes&quot;'
  expect(classify(masked, '███ &quot;notes&quot;', '███ "notes"')).toEqual({
    tags: ['text.markdown_escapes'],
    complete: true
  })
  expect(classify(masked, '███ &quot;notes&quot;', '██ "notes"').complete).toBe(
    false
  )

  const mixed = '&lt;literal&gt;   &quot;notes&quot;'
  expect(classify(mixed, mixed, '&lt;literal&gt; "notes"')).toEqual({
    tags: ['text.markdown_escapes', 'text.whitespace'],
    complete: true
  })
  expect(classify(mixed, mixed, '&lt;literal&gt; "other"').complete).toBe(false)

  const before = source
    .replace(reference, '@test')
    .replace(resource, '[引用メッセージ]')
    .replaceAll('\n', ' ')
  const after =
    '@test Heading text [details](' +
    resource +
    ') ' +
    urlLabel +
    ' **literal** ' +
    encoded

  expect(classify(source, before, after)).toEqual({
    tags: [
      'text.markdown_heading',
      'reference.plain_text_destination',
      'link.text_angle',
      'link.text_encoding',
      'text.markdown_fence',
      'text.unicode_whitespace'
    ],
    complete: true
  })
  expect(
    classify(source, before, after.replace('**literal**', 'literal')).complete
  ).toBe(false)
  expect(
    classify(source, before, after.replace(resource, origin + '/different'))
      .complete
  ).toBe(false)
  expect(classify('a　b', 'a　b', 'a b')).toEqual({
    tags: ['text.unicode_whitespace'],
    complete: true
  })
  expect(classify('a　b', 'a　b', 'ab').complete).toBe(false)

  const literalLink = '[**name**](' + encoded + ')'
  expect(classify(literalLink, literalLink, '[name](' + encoded + ')')).toEqual(
    {
      tags: ['text.markdown_emphasis'],
      complete: true
    }
  )
})

test('inline resource label classification preserves destinations and residual text', () => {
  const origin = 'https://chat.example'
  const url = origin + '/messages/f31ccb08-ee3b-46e2-a2fb-13cb33d85f21'
  const anchor = (label: string, href = url) =>
    '<a href="' + href + '" target="_blank">' + label + '</a>'

  const classify = (
    before: string,
    after: string,
    source = '[notes](' + url + ')'
  ) =>
    classifyDifference(
      { ...row(before, after, source), profile: 'inline' },
      origin
    )

  const before = anchor('[[引用メッセージ]]')
  const after = anchor('notes')

  const tail = '[notes](' + url + ')more'
  expect(
    classify(
      before + '[[引用メッセージ]]' + before,
      after + 'more' + after,
      tail + '[notes](' + url + ')'
    ).complete
  ).toBe(true)
  expect(
    classify(
      before + ' [[引用メッセージ]]',
      after + ' more',
      '[notes](' + url + ')\nmore'
    ).complete
  ).toBe(true)
  expect(
    classify(
      before + ' [[引用メッセージ]]',
      after + ' other',
      '[notes](' + url + ')\nmore'
    ).complete
  ).toBe(false)
  expect(classify(before + '[[引用メッセージ]]', after + 'more', tail)).toEqual(
    {
      tags: ['reference.inline_label', 'reference.inline_tail'],
      complete: true
    }
  )
  expect(
    classify(before + '[[引用メッセージ]]', after + 'changed', tail).complete
  ).toBe(false)

  expect(classify(before, after)).toEqual({
    tags: ['reference.inline_label'],
    complete: true
  })
  expect(classify(before + '[[引用メッセージ]]', after + 'more')).toEqual({
    tags: ['reference.inline_label'],
    complete: false
  })
  expect(
    classify(before, anchor('notes', url + '?changed')).tags
  ).not.toContain('reference.inline_label')
  expect(classify(before, after, '`' + url + '`').tags).not.toContain(
    'reference.inline_label'
  )
})

test('disallowed explicit destinations are classified when the source label is preserved', () => {
  const source = '[a\\_b](javascript:example(%22arg%22))'
  const before = '[a_b](javascript:example(%22arg%22))'

  expect(
    classifyDifference(row('<p>' + before + '</p>', '<p>a_b</p>', source))
  ).toEqual({
    tags: ['link.explicit_scheme'],
    complete: true
  })
  expect(
    classifyDifference(row(before, 'another label', source)).complete
  ).toBe(false)
  expect(
    classifyDifference(
      row('<code>' + before + '</code>', '<code>a_b</code>', source)
    ).complete
  ).toBe(false)
  expect(
    classifyDifference(
      row('[a_b](https://example.test)', 'a_b', '[a_b](https://example.test)')
    ).complete
  ).toBe(false)

  const code = '<code>schema.yml</code>'
  const path = 'file:///tmp/schema.yml'
  const notation = '[' + code + '](' + path + ')'
  const authored = '[`schema.yml`](' + path + ')'

  expect(
    classifyDifference(
      row('<p>' + notation + '</p>', '<p>' + code + '</p>', authored)
    )
  ).toEqual({
    tags: ['link.explicit_scheme'],
    complete: true
  })
  expect(
    classifyDifference(
      row('<pre>' + notation + '</pre>', '<pre>' + code + '</pre>', authored)
    ).complete
  ).toBe(false)
})

const externalAnchor = (href: string, body: string) =>
  '<a href="' +
  href +
  '" target="_blank" rel="nofollow noopener noreferrer">' +
  body +
  '</a>'

test('spelling-only URL escape changes skip review while preserving actual link and content changes', () => {
  const href = 'https://example.test/a%2fb'
  const before = externalAnchor(href, 'https://example.test/a%2Fb')
  const after = externalAnchor(href, href)

  const notation = classifyDifference(row(before, after, href))
  expect(notation).toEqual({
    tags: ['link.percent_label_case'],
    complete: true
  })
  expect(needsReview(notation)).toBe(false)

  const mixed = classifyDifference(
    row(before + '<code>Old</code>', after + '<code>old</code>', href)
  )
  expect(mixed.tags).toContain('link.percent_label_case')
  expect(mixed.tags).toContain('text.case')
  expect(needsReview(mixed)).toBe(true)

  const changedDestination = externalAnchor(
    'https://example.test/other%2fb',
    href
  )
  expect(
    needsReview(classifyDifference(row(before, changedDestination, href)))
  ).toBe(true)
  expect(
    classifyDifference(row('<code>%2F</code>', '<code>%2f</code>', '`%2f`'))
      .tags
  ).not.toContain('link.percent_label_case')
})

test('color stamp spelling is cosmetic only when the label and CSS describe the same color', () => {
  const stamp = (label: string, css = label) =>
    '<i class="emoji message-emoji " title=":' +
    label +
    ':" style="background-color: ' +
    css +
    ';">:' +
    label +
    ':</i>'

  const compact = stamp('hsl(12,50%,40%)')
  const spaced = stamp('hsl(12, 50%, 40%)')
  const notation = classifyDifference(row(compact, spaced))
  expect(notation).toEqual({
    tags: ['stamp.color_notation'],
    complete: true
  })
  expect(needsReview(notation)).toBe(false)

  const changedColor = stamp('hsl(12, 50%, 40%)', 'hsl(12, 70%, 40%)')
  expect(needsReview(classifyDifference(row(compact, changedColor)))).toBe(true)

  const inconsistent = classifyDifference(
    row(stamp('0xABCDEF', '#123456'), stamp('0xabcdef', '#123456'))
  )
  expect(inconsistent.tags).toContain('stamp.hex_case')
  expect(needsReview(inconsistent)).toBe(true)
})

test('KaTeX diagnostic tooltip changes skip review when the displayed error is unchanged', () => {
  const before =
    '<span title="old diagnostic" class="katex-error">&lt;failed&gt; &amp; x</span>'
  const after =
    '<span class="katex-error" title="new diagnostic">&#60;failed&#62; &amp; x</span>'

  const tooltip = classifyDifference(row(before, after))
  expect(tooltip).toEqual({
    tags: ['math.diagnostic_title', 'html.serialization'],
    complete: true
  })
  expect(needsReview(tooltip)).toBe(false)

  const changedBody = classifyDifference(
    row(before, after.replace('failed', 'changed'))
  )
  expect(changedBody.tags).toContain('math.diagnostic_title')
  expect(changedBody.tags).toContain('math.diagnostic')
  expect(needsReview(changedBody)).toBe(true)

  const changedStyle = classifyDifference(
    row(before, after.replace('<span ', '<span style="display:none" '))
  )
  expect(changedStyle.complete).toBe(false)
  expect(needsReview(changedStyle)).toBe(true)

  const newError = classifyDifference(row(before, after + after))
  expect(newError.tags).toContain('math.regression')
  expect(needsReview(newError)).toBe(true)
})

test('normal HTML attributes lossy URL labels to the same authored destination', () => {
  const source = 'https://example.test/%E3%81%'
  const href = source + '25'
  const before = externalAnchor(href, 'https://example.test/��%')
  const after = externalAnchor(href, 'https://example.test/�%')

  expect(classifyDifference(row(before, after, source))).toEqual({
    tags: ['link.invalid_utf8_label'],
    complete: true
  })
  expect(
    classifyDifference(row(before, after, '[unclosed\n（' + source + ' text'))
      .complete
  ).toBe(true)
  expect(
    classifyDifference(
      row(
        before,
        externalAnchor(href + '00', 'https://example.test/�%'),
        source
      )
    ).tags
  ).not.toContain('link.invalid_utf8_label')
  expect(
    classifyDifference(row(before, after.replace('/�%', '/changed'), source))
      .complete
  ).toBe(false)
})

test('normal HTML checks the authored URL when a zero-width space moves the boundary', () => {
  const zeroWidthPrefix = 'https://www.google'
  const zeroWidthSuffix = '\u200b.com'
  const authored = zeroWidthPrefix + zeroWidthSuffix
  const old = externalAnchor('https://www.xn--google-gf0c.com', authored)
  const next =
    externalAnchor(zeroWidthPrefix, zeroWidthPrefix) + zeroWidthSuffix

  expect(classifyDifference(row(old, next, authored))).toEqual({
    tags: ['link.zero_width_boundary'],
    complete: true
  })
  expect(
    classifyDifference(
      row(
        old,
        next.replace('href="' + zeroWidthPrefix, 'href="https://other.test'),
        authored
      )
    ).complete
  ).toBe(false)
})

test('normal HTML independently classifies empty images and unavailable destinations', () => {
  const origin = 'blob:https://example.test/image'
  const before =
    '<img src="" alt=""> ' + externalAnchor(origin, '<em>label</em>')
  const source = '![placeholder]() [*label*](' + origin + ')'

  for (const after of [
    '!placeholder <em>label</em>',
    'placeholder <em>label</em>'
  ]) {
    expect(classifyDifference(row(before, after, source))).toEqual({
      tags: ['image.empty_destination', 'link.unsupported_anchor'],
      complete: true
    })

    expect(
      classifyDifference(row(before, after.replace('label', 'changed'), source))
        .complete
    ).toBe(false)
  }

  expect(
    classifyDifference(row('<p><img src="" alt=""></p>', '<p></p>', '![]()'))
  ).toEqual({ tags: ['image.empty_destination'], complete: true })

  expect(
    classifyDifference(
      row(
        '<pre><img src="" alt=""></pre>',
        '<pre>!placeholder</pre>',
        '![placeholder]()'
      )
    ).complete
  ).toBe(false)
})

test('normal HTML verifies hex stamp recognition against the authored color', () => {
  const stamp = (label: string, style: string) =>
    '<i class="emoji message-emoji " title="' +
    label +
    '" style="' +
    style +
    ';">' +
    label +
    '</i>'

  const image = 'background-image: url(/api/v3/files/stamp)'
  const short = stamp(':0xabc:', image)
  const expanded = stamp(':0xaabbcc:', 'background-color: #aabbcc')
  const truncated = stamp(':0xaabbcc:', 'background-color: #aabbcc')
  const rejected = stamp(':0xaabbccd:', image)

  expect(classifyDifference(row(short, expanded, ':0xabc:'))).toEqual({
    tags: ['stamp.hex_recognition'],
    complete: true
  })
  expect(classifyDifference(row(truncated, rejected, ':0xaabbccd:'))).toEqual({
    tags: ['stamp.hex_recognition'],
    complete: true
  })
  expect(
    classifyDifference(
      row(short, stamp(':0xbbccdd:', 'background-color: #bbccdd'), ':0xabc:')
    ).tags
  ).not.toContain('stamp.hex_recognition')
})

test('category counts and review filtering compose with search, authors, pagination and cached queries without decoding excluded rows', async () => {
  const rows: DifferenceRow[] = [
    { ...fixtureLinkedImage, index: 0, source: 'image accepted' },
    {
      ...fixtureLinkedImage,
      index: 1,
      source: 'image mixed',
      before: { kind: 'html', value: fixtureLinkedImage.before.value + ' old' },
      after: { kind: 'html', value: fixtureLinkedImage.after.value + ' new' }
    },
    { ...fixtureRows[1], index: 2, source: 'error' },
    { ...fixtureRows[0], index: 3, source: 'whitespace' }
  ]

  const aggregate = await aggregateDifferences(
    (async function* () {
      yield* rows
    })(),
    1,
    index => (index === 1 ? 'b' : 'h')
  )

  const metadata = {
    ...fixtureMetadata(aggregate.counts, 1, 4),
    filters: aggregate.filters,
    classifications: aggregate.classifications,
    authors: aggregate.authors
  }

  let decodes = 0

  const repository = new ReportRepository(
    parseReport(metadata, aggregate.payload),
    async value => {
      decodes++

      return JSON.parse(
        new TextDecoder().decode(Bun.gunzipSync(Buffer.from(value, 'base64')))
      )
    }
  )

  const base = initialViewerState.query
  const images = await repository.query({ ...base, category: 'image' })
  expect(images.totalHits).toBe(2)
  expect(images.classificationCounts.image).toEqual({ total: 2, review: 1 })
  expect(images.classificationCounts.residual.total).toBe(1)
  expect(images.classifications[0].complete).toBe(true)
  expect(decodes).toBe(1)

  const review = await repository.query({
    ...base,
    category: 'image',
    onlyReview: true
  })

  expect(review.rows[0].index).toBe(1)
  expect(review.totalHits).toBe(1)

  expect(
    (await repository.query({ ...base, category: 'image', page: 2 })).rows[0]
      .index
  ).toBe(1)

  expect(
    (await repository.query({ ...base, category: 'residual' })).totalHits
  ).toBe(1)

  expect(
    (
      await repository.query({
        ...base,
        category: 'image',
        onlyReview: true,
        excludeBots: true
      })
    ).totalHits
  ).toBe(0)

  const searched = await repository.query({
    ...base,
    category: 'image',
    search: 'accepted'
  })

  expect(searched.totalHits).toBe(1)
  expect(searched.classificationCounts.all.total).toBe(1)
})
