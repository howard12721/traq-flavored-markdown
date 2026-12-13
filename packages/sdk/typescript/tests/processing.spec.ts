import { file } from 'bun'
import { expect, test } from 'bun:test'

import structureFixtures from '../../../../tests/fixtures/document-structure.json' with { type: 'json' }
import {
  createHtmlRenderer,
  createProcessingRuntime,
  presets
} from '../../../../tests/support/traq-markdown.ts'
import type { ReadonlyDocument } from '../../dist/index.js'

const bytes = await file(
  new URL(
    import.meta.resolve('@traq-flavored-markdown/runtime-traq/parser.wasm')
  )
).bytes()

test('requested AST, host rendering and native consumers share one parse', async () => {
  const runtime = await createProcessingRuntime(bytes)

  try {
    const origin = 'https://q.example.test'

    const source =
      '**hello**\n\n' + origin + '/files/00000000-0000-0000-0000-000000000001'

    const parser = runtime.createParser(presets.traq.v1)
    const extractor = runtime.createExtractor({ origin })
    const renderer = runtime.createPlainTextRenderer({ origin })
    const htmlRenderer = createHtmlRenderer()

    for (const inline of [false, true]) {
      const document = inline
        ? parser.parseInline(source)
        : parser.parse(source)
      const ast = document.materialize()
      const extraction = extractor.extract(document)
      const text = renderer.render(document)
      const html = htmlRenderer.render(document)
      const result = document.collect()
      const context = document.ast()

      expect(result.get(ast).document).toEqual(context.document)
      expect(result.get(extraction)).toEqual(extractor.extract(context))
      expect(result.get(text)).toBe(renderer.render(context))
      expect(result.get(html)).toBe(htmlRenderer.render(context))
    }

    const preserved = runtime.createPlainTextRenderer({
      origin,
      whitespace: 'preserve'
    })

    const document = parser.parse('a\n\nb')
    const withBreaks = preserved.render(document)
    const collapsed = renderer.render(document)
    const result = document.collect()
    expect(result.get(withBreaks)).toContain('\n')
    expect(result.get(collapsed)).toBe('a b')
    renderer.dispose()
    expect(() => document.collect()).toThrow(/disposed/)
    expect(parser.parse(source).ast().source.text).toBe(source)
  } finally {
    runtime.dispose()
  }
})

test('plain-text processing preserves authored RGB and RGBA stamp notation', async () => {
  const runtime = await createProcessingRuntime(bytes)

  try {
    const source =
      ':0xF00: :0xF008.rotate.small: :0xff000080: :0x00000001: :0xFFFFFFFF:'

    const document = runtime.createParser(presets.traq.v1).parseInline(source)
    const text = runtime.createPlainTextRenderer().render(document)
    expect(document.collect().get(text)).toBe(source)
  } finally {
    runtime.dispose()
  }
})

test('combined native results are bounded and the parser stays reusable', async () => {
  const runtime = await createProcessingRuntime(bytes)

  try {
    const parser = runtime.createParser(presets.traq.v1)
    const renderer = runtime.createPlainTextRenderer()

    for (const ast of [false, true]) {
      const document = parser.parse('x'.repeat(60_000))
      const count = ast ? 17 : 18

      for (let index = 0; index < count; index++) {
        renderer.render(document)
      }

      if (ast) document.materialize()

      expect(() => document.collect()).toThrow(/output_bytes/)
    }

    const small = parser.parse('**after**')
    const text = renderer.render(small)
    expect(small.collect().get(text)).toBe('after')
  } finally {
    runtime.dispose()
  }
})

test('native Wasm operations follow the shared cross-language structure contract', async () => {
  const runtime = await createProcessingRuntime(bytes)

  try {
    const extractor = runtime.createExtractor()
    const renderer = runtime.createPlainTextRenderer()

    for (const fixture of structureFixtures) {
      const document = fixture.document as ReadonlyDocument

      for (const operation of [
        () => extractor.extract(document),
        () => renderer.render(document)
      ]) {
        if (fixture.valid) {
          expect(operation, fixture.name).not.toThrow()
        } else {
          let failure: unknown

          try {
            operation()
          } catch (error) {
            failure = error
          }

          expect(failure, fixture.name).toMatchObject({
            code: 'invalid_document'
          })
        }
      }
    }
  } finally {
    runtime.dispose()
  }
})

test('native text rendering and extraction resolve omitted options and expose typed failures', async () => {
  const runtime = await createProcessingRuntime(bytes)

  try {
    const parser = runtime.createParser(presets.traq.v1)
    const extractor = runtime.createExtractor()
    const renderer = runtime.createPlainTextRenderer()
    const document = parser.parse('**hello** world').ast()
    expect(extractor.extract(document).messageText).toBe('**hello** world')
    expect(renderer.render(document)).toBe('hello world')
    renderer.dispose()

    try {
      renderer.render(document)
      throw new Error('Expected disposed error')
    } catch (error) {
      expect(error).toMatchObject({ code: 'disposed', operation: 'render' })
    }

    expect(extractor.extract(document).messageText).toBe(document.source.text)
  } finally {
    runtime.dispose()
  }
})

test('processing rejects malformed sibling spans without poisoning the extractor', async () => {
  const runtime = await createProcessingRuntime(bytes)

  try {
    const parser = runtime.createParser(presets.traq.v1)
    const extractor = runtime.createExtractor({ origin: '' })

    const reference = (name: string) =>
      '!' +
      JSON.stringify({
        type: 'user',
        id: '00000000-0000-0000-0000-000000000001',
        raw: '@' + name
      })

    const document = parser
      .parseInline(reference('alice') + ' ' + reference('bob'))
      .ast()

    const reordered = document.toMutable()
    reordered.children.reverse()
    const duplicated = document.toMutable()
    duplicated.children.push(...duplicated.children)
    const crossing = document.toMutable()
    const last = crossing.children.at(-1)!
    last.span.start = crossing.children[0]!.span.end - 1

    for (const candidate of [reordered, duplicated, crossing]) {
      expect(() => extractor.extract(candidate)).toThrow(/span/)
    }

    expect(extractor.extract(document).messageText).toBe('@alice @bob')
  } finally {
    runtime.dispose()
  }
})

test('processing consumes the supplied AST and returns metadata without rendering', async () => {
  const runtime = await createProcessingRuntime(bytes)
  const parser = runtime.createParser(presets.traq.v1)

  const extractor = runtime.createExtractor({
    origin: 'https://q.example.test'
  })

  const source =
    '**!{"type":"user","id":"00000000-0000-0000-0000-000000000001","raw":"@alice"}**'

  const document = parser.parse(source).ast()
  const original = document.toMutable()
  const output = extractor.extract(document)

  expect(Object.keys(output).sort()).toEqual([
    'attachments',
    'citations',
    'messageText',
    'referenceEmbedding',
    'references'
  ])

  expect(output.messageText).toBe('**@alice**')
  expect(output.references.mentions.length).toBe(1)
  expect(extractor.extract(document)).toEqual(output)
  expect(document.document).toEqual(original)
  // @ts-expect-error This verifies that extract rejects source text at runtime.
  expect(() => extractor.extract(source)).toThrow()
  const invalid = document.toMutable()
  invalid.children[0]!.span.end = source.length + 1
  expect(() => extractor.extract(invalid)).toThrow()
  expect(extractor.extract(document)).toEqual(output)
})

test('one extractor accepts ASTs from different grammar versions', async () => {
  const runtime = await createProcessingRuntime(bytes)

  const parsers = new Map(
    [presets.commonmark, presets.traq.v1].map(version => [
      version,
      runtime.createParser(version)
    ])
  )

  const extractor = runtime.createExtractor({ origin: '' })

  const source =
    '!{"type":"user","id":"00000000-0000-0000-0000-000000000001","raw":"@alice"}'

  for (const version of [
    presets.commonmark,
    presets.traq.v1,
    presets.commonmark
  ]) {
    const parser = parsers.get(version)
    if (!parser) throw new Error(`Missing parser: ${version}`)

    const output = extractor.extract(parser.parse(source).ast())

    expect(output.references.mentions.length).toBe(
      version === presets.commonmark ? 0 : 1
    )
  }

  // @ts-expect-error Exercise the runtime boundary for a legacy string.
  expect(() => runtime.createParser('traq.unknown')).toThrow(
    /invalid|expected/i
  )
})

test('AST processing configuration and instances have independent lifetimes', async () => {
  const runtime = await createProcessingRuntime(bytes)

  try {
    const parser = runtime.createParser(presets.traq.v1)

    const source =
      'https://q.example.test/files/00000000-0000-0000-0000-000000000001'

    const document = parser.parse(`<${source}>`).ast()
    const options = { origin: 'https://q.example.test' }
    const configured = runtime.createExtractor(options)
    options.origin = 'changed'
    const plain = runtime.createExtractor({ origin: '' })
    expect(configured.extract(document).attachments.length).toBe(1)
    expect(plain.extract(document).attachments.length).toBe(0)

    for (const options of [{ origin: 'x'.repeat(2049) }, { extra: true }]) {
      expect(() =>
        runtime.createExtractor(options as { origin: string })
      ).toThrow()
    }

    const large = parser.parse('x'.repeat(60000)).ast()
    expect(plain.extract(large).messageText).toBe(large.source.text)
    configured.dispose()
    configured.dispose()
    expect(() => configured.extract(document)).toThrow(/disposed/)
    expect(plain.extract(document).messageText).toBe(`<${source}>`)
    runtime.dispose()
    expect(() => plain.extract(document)).toThrow(/disposed/)
    expect(() => runtime.createExtractor({ origin: '' })).toThrow(/disposed/)
  } finally {
    runtime.dispose()
  }
})

test('collect checks the lifetime of cross-runtime consumers', async () => {
  const owner = await createProcessingRuntime(bytes)
  const parserRuntime = await createProcessingRuntime(bytes)

  try {
    const parser = parserRuntime.createParser(presets.traq.v1)
    const renderer = owner.createPlainTextRenderer()
    const extractor = owner.createExtractor()
    const source = '**hello**'
    const rendering = parser.parse(source)
    const text = renderer.render(rendering)
    const extraction = parser.parse(source)
    const references = extractor.extract(extraction)

    expect(rendering.collect().get(text)).toBe('hello')
    expect(extraction.collect().get(references).messageText).toBe(source)
    owner.dispose()

    expect(() => rendering.collect()).toThrow(/disposed/)
    expect(() => extraction.collect()).toThrow(/disposed/)
    expect(parser.parse(source).ast().source.text).toBe(source)
  } finally {
    owner.dispose()
    parserRuntime.dispose()
  }
})
