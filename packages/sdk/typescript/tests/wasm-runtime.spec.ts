import { schema as commonmark } from '@traq-flavored-markdown/plugin-commonmark/nodes'
import { syntax } from '@traq-flavored-markdown/plugin-commonmark/syntax'
import { names } from '@traq-flavored-markdown/profile-traq/nodes'
import { createRuntime as createRuntimeWithSchema } from '@traq-flavored-markdown/sdk'
import { file } from 'bun'
import { expect, test } from 'bun:test'

import {
  createRuntime,
  isKnownNode,
  presets
} from '../../../../tests/support/traq-markdown.ts'
import { protocolId } from '../../dist/generated/artifact.js'
import type { Parser } from '../../dist/index.js'

const artifact = await file(
  new URL(
    import.meta.resolve('@traq-flavored-markdown/runtime-traq/contract.json')
  )
).json()

const bytes = await file(
  new URL(
    import.meta.resolve('@traq-flavored-markdown/runtime-traq/parser.wasm')
  )
).bytes()

const captureError = (run: () => unknown) => {
  try {
    run()
  } catch (error) {
    return error
  }
}

test('the SDK validates the packaged Wasm output with the application schema', async () => {
  const runtime = await createRuntimeWithSchema(bytes, commonmark)

  try {
    const common = runtime.grammar().addPlugin(syntax.core).build()
    const traq = runtime.createParser(presets.traq.v1)

    expect(common.parseInline(':stamp:').ast().document.children[0]?.kind).toBe(
      names.Text
    )
    expect(captureError(() => traq.parseInline(':stamp:').ast())).toMatchObject(
      {
        code: 'transport_error',
        cause: { message: expect.stringMatching(/unknown/i) }
      }
    )
  } finally {
    runtime.dispose()
  }
})

test('failed requests do not poison later calls; resources remain bounded', async () => {
  const runtime = await createRuntime(bytes)
  const core = runtime.createParser(presets.traq.v1)

  for (const [source, code] of [
    ['\ud800', 'invalid_utf8'],
    ['x'.repeat(65537), 'resource_limit']
  ] as const) {
    const error = captureError(() => core.parse(source).ast())

    if (code === 'invalid_utf8') {
      expect(error).toMatchObject({ code })
    } else {
      expect(error).toMatchObject({
        code: 'resource_limit',
        resource: 'source_bytes',
        operation: 'parse'
      })
    }
  }

  // @ts-expect-error This verifies the runtime boundary for non-string input.
  expect(captureError(() => core.parse(2).ast())).toMatchObject({
    code: 'invalid_request'
  })

  expect(core.parseInline('**x**').ast().document.children[0]?.kind).toBe(
    names.Strong
  )
  expect(core.parse('\ufefftext🦀').ast().document.source).toBe('\ufefftext🦀')

  const hostile = [
    '['.repeat(5000),
    '> '.repeat(300),
    '!{'.repeat(15000),
    '*'.repeat(50000),
    ':'.repeat(50000),
    ('[a]: "' + 'x'.repeat(200) + '\n').repeat(200),
    '\t'.repeat(65536),
    '\0'.repeat(65536),
    ('> '.repeat(30) + '\0'.repeat(400) + '\r\n').repeat(128),
    '> '.repeat(60) + '\t'.repeat(60000),
    '- > '.repeat(30) + '\t'.repeat(60000)
  ]

  const nestingError = captureError(() =>
    core.parse('!!'.repeat(100) + 'deep' + '!!'.repeat(100)).ast()
  )

  expect(nestingError).toMatchObject({
    code: 'resource_limit',
    resource: 'nesting',
    operation: 'parse'
  })

  for (const source of hostile) {
    try {
      expect(core.parse(source).ast().document.source).toBe(source)
    } catch (e) {
      expect(e).toBeInstanceOf(Error)

      expect((e as { cause: { code: string } }).cause.code).toBe(
        'resource_limit'
      )
    }

    const document = core.parse('after').ast().document as unknown as {
      children: [{ children: [{ data: { value: string } }] }]
    }

    expect(document.children[0].children[0].data.value).toBe('after')
  }

  const columns = 7500

  const outputError = captureError(() =>
    core
      .parse(
        '|'.repeat(columns + 1) +
          '\n' +
          '|-'.repeat(columns) +
          '|\n' +
          '|'.repeat(columns + 1)
      )
      .ast()
  )

  expect(outputError).toMatchObject({ cause: { resource: 'output_bytes' } })
  expect(core.parse('after').ast().document.source).toBe('after')
})

test('artifact pairing, preset selection, disposal and isolated results', async () => {
  for (const bad of [
    new Uint8Array([1, 2, 3]),
    new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])
  ]) {
    await expect(
      (async () => {
        const r = await createRuntime(bad)

        try {
          r.createParser(presets.traq.v1)
        } finally {
          r.dispose()
        }
      })()
    ).rejects.toThrow()
  }

  const runtime = await createRuntime(bytes)
  // @ts-expect-error Exercise the runtime boundary for an unknown JavaScript preset.
  expect(() => runtime.createParser('traq.invalid')).toThrow(
    /invalid|expected/i
  )
  const traq = runtime.createParser(presets.traq.v1)
  const common = runtime.createParser(presets.commonmark)
  let replacement: Parser

  try {
    const first = traq.parseInline(':stamp:').ast()
    const stamp = first.document.children[0]
    if (!stamp) throw new Error('Expected a stamp node')

    expect(stamp.kind).toBe(names.Stamp)
    expect(isKnownNode(stamp)).toBeTruthy()

    expect(
      isKnownNode({
        ...stamp,
        kind: 'future::ReadonlyNode'
      })
    ).toBeFalsy()

    expect(common.parseInline(':stamp:').ast().document.children[0]?.kind).toBe(
      names.Text
    )

    traq.parse('another').ast()
    expect(first.document.source).toBe(':stamp:')
    traq.dispose()
    traq.dispose()
    expect(() => traq.parse('closed').ast()).toThrow(/disposed/)
    expect(common.parse('still open').ast().document.source).toBe('still open')
    replacement = runtime.createParser(presets.traq.v1)

    expect(
      replacement.parseInline(':stamp:').ast().document.children[0]?.kind
    ).toBe(names.Stamp)
  } finally {
    traq.dispose()
    runtime.dispose()
    expect(() => common.parse('closed').ast()).toThrow(/disposed/)
    expect(() => replacement.parse('closed').ast()).toThrow(/disposed/)
    expect(() => runtime.createParser(presets.commonmark)).toThrow(/disposed/)
    runtime.dispose()
  }
})

test('raw ABI validates UTF-8, grammar recipes and mode; linear memory is bounded', async () => {
  const { instance } = await WebAssembly.instantiate(bytes, {})

  const wasm = instance.exports as unknown as {
      configure_grammar: () => number
      input_ptr: (length: number) => number
      memory: WebAssembly.Memory
      output_ptr: () => number
      parse: (mode: number) => number
    },
    encoder = new TextEncoder(),
    decoder = new TextDecoder()

  const call = (operation: string, input: string | Uint8Array, mode = 0) => {
    const encoded = typeof input === 'string' ? encoder.encode(input) : input
    const pointer = wasm.input_ptr(encoded.length)
    new Uint8Array(wasm.memory.buffer, pointer, encoded.length).set(encoded)

    const length =
      operation === 'configure' ? wasm.configure_grammar() : wasm.parse(mode)

    return JSON.parse(
      decoder.decode(
        new Uint8Array(wasm.memory.buffer, wasm.output_ptr(), length)
      )
    )
  }

  expect(call('configure', 'traq.bad').error).toBeTruthy()
  expect(
    call(
      'configure',
      JSON.stringify({
        recipe: presets.traq.v1,
        edits: []
      })
    ).ok.contractId
  ).toBe(artifact.contractId)

  expect(call('parse', new Uint8Array([255])).error).toMatchObject({
    code: 'invalid_utf8'
  })

  expect(call('parse', 'x', 99).error).toBeTruthy()
  expect(call('parse', 'ok').ok.source).toBe('ok')
  const pages = wasm.memory.buffer.byteLength / 65536
  expect(wasm.memory.grow(512 - pages)).toBe(pages)
  expect(() => wasm.memory.grow(1)).toThrow(RangeError)
})

test('Go and TypeScript fixtures retain the Rust AST for blocks and inlines', async () => {
  const runtime = await createRuntime(bytes)
  const parser = runtime.createParser(presets.traq.v1)

  const commonmark = JSON.parse(
    await file(
      new URL(
        '../../../../tests/fixtures/commonmark-0.31.2.json',
        import.meta.url
      )
    ).text()
  ) as Array<{ example: number; markdown: string }>

  try {
    for (const fixtureName of ['traq-v1-commonmark', 'traq-v1-extensions']) {
      const cases = JSON.parse(
        await file(
          new URL(
            '../../tests/fixtures/' + fixtureName + '.json',
            import.meta.url
          )
        ).text()
      )

      for (const fixture of cases as Array<{
        example: number
        expected: { block: unknown; inline: unknown }
        source?: string
      }>) {
        for (const [mode, method] of [
          ['block', 'parse'],
          ['inline', 'parseInline']
        ] as const) {
          const expected = fixture.expected[mode as 'block' | 'inline']

          const source =
            fixture.source ??
            commonmark.find(c => c.example === fixture.example)!.markdown

          if ('Ok' in (expected as object)) {
            const parsed =
              method === 'parse'
                ? parser.parse(source).ast()
                : parser.parseInline(source).ast()

            expect(parsed.document as unknown).toEqual(
              (expected as { Ok: unknown }).Ok
            )
          } else {
            const error = captureError(() =>
              method === 'parse'
                ? parser.parse(source).ast()
                : parser.parseInline(source).ast()
            )

            expect((error as { cause?: unknown })?.cause).toMatchObject(
              (expected as { Err: object }).Err
            )
          }
        }
      }
    }
  } finally {
    runtime.dispose()
  }
})

test('Wasm input views respect their byte range and are copied before async work', async () => {
  const padded = new Uint8Array(bytes.length + 2)
  padded[0] = 99
  padded.set(bytes, 1)
  padded[padded.length - 1] = 99
  const view = padded.subarray(1, padded.length - 1)
  const pending = createRuntime(view)
  view.fill(0)
  const runtime = await pending
  const parser = runtime.createParser(presets.traq.v1)

  try {
    expect(parser.parse('copied').ast().document.source).toBe('copied')
  } finally {
    runtime.dispose()
  }
})

test('a valid parser Wasm with a different protocol is rejected', async () => {
  const other = bytes.slice()
  const id = new TextEncoder().encode(protocolId)

  const indexOfBytes = (source: Uint8Array, target: Uint8Array, start = 0) => {
    for (
      let position = start;
      position <= source.length - target.length;
      position++
    ) {
      let matches = true

      for (let offset = 0; offset < target.length; offset++) {
        if (source[position + offset] !== target[offset]) {
          matches = false
          break
        }
      }

      if (matches) return position
    }

    return -1
  }

  let count = 0

  for (
    let position = indexOfBytes(other, id);
    position !== -1;
    position = indexOfBytes(other, id, position + id.length)
  ) {
    other.fill(48, position, position + id.length)
    count++
  }

  expect(count).toBeGreaterThan(0)
  await expect(createRuntime(other)).rejects.toMatchObject({
    code: 'contract_mismatch'
  })
})
