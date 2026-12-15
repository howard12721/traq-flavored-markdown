import {
  DocumentSchema,
  documentLimits as coreDocumentLimits,
  defineNode
} from '@traq-flavored-markdown/core'
import { schema } from '@traq-flavored-markdown/plugin-commonmark/nodes'
import {
  attachProcessing,
  processingExtension
} from '@traq-flavored-markdown/runtime-traq/processing'
import {
  type GrammarRecipe,
  MarkdownError,
  createRuntime as createRuntimeWithSchema,
  projectWasm
} from '@traq-flavored-markdown/sdk'
import { expect, test } from 'bun:test'

import { wasmBytes, wasmMetadata } from './artifact.ts'

const { protocolId, limits } = wasmMetadata
const { document: documentLimits } = limits
const { instance } = await WebAssembly.instantiate(wasmBytes)
const parserFunctions = Object.entries(instance.exports).flatMap(
  ([name, value]) =>
    typeof value === 'function' &&
    !Object.hasOwn(processingExtension.exports, name)
      ? [[name, value.length] as const]
      : []
)
const processingFunctions = Object.entries(processingExtension.exports).map(
  ([name, signature]) => [name, signature.params.length] as const
)

const recipe: GrammarRecipe = { plugins: [], before: [] }
const createRuntime = async (bytes: Uint8Array) => {
  const base = await createRuntimeWithSchema(bytes, schema, {
    extensions: [processingExtension]
  })

  return Object.freeze({ ...base, ...attachProcessing(base) })
}

// A tiny module reproduces the packaged ABI with deterministic replies and traps.
function moduleBytes(
  reply: string | Uint8Array,
  protocol = protocolId,
  processing = true,
  extensions: Record<string, string> = processing
    ? { [processingExtension.name]: processingExtension.id }
    : {},
  artifactLimits = limits
): Uint8Array {
  const encoder = new TextEncoder()

  const leb = (value: number, signed = false): number[] => {
    const output: number[] = []

    for (;;) {
      const byte = value & 127
      value >>= 7

      const done = signed
        ? (value === 0 && !(byte & 64)) || (value === -1 && !!(byte & 64))
        : value === 0

      output.push(byte | (done ? 0 : 128))
      if (done) return output
    }
  }

  const raw = (v: string | Uint8Array) =>
    typeof v === 'string' ? encoder.encode(v) : v
  const text = (value: string | Uint8Array) => {
    const bytes = [...raw(value)]
    return [...leb(bytes.length), ...bytes]
  }

  const binary = [0, 97, 115, 109, 1, 0, 0, 0]

  const section = (id: number, bytes: number[]) =>
    binary.push(id, ...leb(bytes.length), ...bytes)

  section(1, [2, 0x60, 0, 1, 0x7f, 0x60, 1, 0x7f, 1, 0x7f])
  const functions = processing
    ? [...parserFunctions, ...processingFunctions]
    : parserFunctions

  section(3, [functions.length, ...functions.map(([, arity]) => arity)])

  section(5, [1, 0, 1])
  section(6, [1, 0x7f, 1, 0x41, 0, 0x0b])

  section(7, [
    functions.length + 1,
    ...functions.flatMap(([name], index) => [...text(name), 0, index]),
    ...text('memory'),
    2,
    0
  ])

  const contract = JSON.stringify({
    layout: [['example.token', { object: [['value', 'uint']] }]],
    contractId: 'fixture-runtime',
    protocolId: protocol,
    extensions,
    catalog: { groups: [], plugins: [], rules: [], pluginExports: [] },
    limits: artifactLimits
  })

  const configured = JSON.stringify({ ok: { contractId: 'fixture-runtime' } })
  const constant = (value: number) => [0x41, ...leb(value, true)]

  const result = (pointer: number, content: string | Uint8Array) => [
    ...constant(pointer),
    0x24,
    0,
    ...constant(raw(content).length)
  ]

  const bodies = functions.map(([name]) => {
    let code: number[]

    if (name === 'input_ptr') {
      code = constant(1024)
    } else if (name === 'output_ptr') {
      code = [0x23, 0]
    } else if (name === 'contract_ptr') {
      code = constant(4096)
    } else if (name === 'contract_len') {
      code = constant(encoder.encode(contract).length)
    } else if (name.startsWith('configure')) {
      code = result(8192, configured)
    } else {
      code = reply === 'trap' ? [0x00] : result(16384, reply)
    }

    const body = [0, ...code, 0x0b]
    return [...leb(body.length), ...body]
  })

  section(10, [bodies.length, ...bodies.flat()])

  const data = (pointer: number, value: string | Uint8Array) => [
    0,
    ...constant(pointer),
    0x0b,
    ...text(value)
  ]

  section(11, [
    3,
    ...data(4096, contract),
    ...data(8192, configured),
    ...data(16384, reply)
  ])

  return new Uint8Array(binary)
}

type Token = { kind: 'example.token'; data: { value: number } }
const customSchema = new DocumentSchema<Token>([
  defineNode<Token>(
    'example.token',
    value =>
      typeof value === 'object' &&
      value !== null &&
      'value' in value &&
      typeof value.value === 'number'
  )
])

function frame(token = false, results?: unknown) {
  const extra =
    results === undefined
      ? new Uint8Array()
      : new TextEncoder().encode(JSON.stringify(results))
  const bytes = new Uint8Array(24 + (token ? 21 : 0) + 1 + extra.length)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, 0x314d4654, true)
  view.setUint32(4, Number(token), true)
  view.setUint32(8, Number(token), true)
  view.setUint32(16, 1, true)
  view.setUint32(20, extra.length, true)
  if (token) {
    view.setUint16(26, 65535, true)
    view.setUint16(28, 1, true)
    view.setUint32(36, 1, true)
    bytes[44] = 12
  }
  bytes[bytes.length - 1 - extra.length] = 120
  bytes.set(extra, bytes.length - extra.length)
  return bytes
}

const thrown = (run: () => unknown): MarkdownError => {
  try {
    run()
  } catch (error) {
    expect(error).toBeInstanceOf(MarkdownError)
    return error as MarkdownError
  }

  throw new Error('Expected MarkdownError')
}

test('transport faults close one instance and preserve structured operation context', async () => {
  for (const reply of [
    'trap',
    '{',
    '{}',
    '{"ok":{},"error":{}}',
    '{"ok":{}}',
    '{"error":{"code":"resource_limit","message":"bad"}}',
    '{"error":{"code":"made_up","message":"bad"}}'
  ]) {
    const runtime = await createRuntime(moduleBytes(reply))
    const parser = runtime.createParser(recipe)

    expect(thrown(() => parser.parse('x').ast())).toMatchObject({
      code: 'transport_error',
      operation: 'parse'
    })

    expect(thrown(() => parser.parse('again').ast()).code).toBe('disposed')
    runtime.dispose()
  }
})

test('malformed syntax records reject the complete reply and close the instance', async () => {
  for (const syntax of [[0], [1, 1, 0, 2, 0, 0], [0, 0, 0]]) {
    const doc = frame(true)
    const reply = new Uint8Array(doc.length + syntax.length)
    reply.set(doc.subarray(0, -1))
    reply.set(syntax, doc.length - 1)
    reply[reply.length - 1] = 120
    new DataView(reply.buffer).setUint32(12, syntax.length, true)
    const runtime = await createRuntimeWithSchema(
      moduleBytes(reply),
      customSchema
    )

    const parser = runtime.createParser(recipe)

    expect(thrown(() => parser.parseWithSyntax('x'))).toMatchObject({
      code: 'transport_error',
      operation: 'parseWithSyntax'
    })

    expect(thrown(() => parser.parseWithSyntax('again')).code).toBe('disposed')
    runtime.dispose()
  }
})

test('valid domain errors and host request errors leave the parser reusable', async () => {
  const detail = {
    code: 'invalid_document',
    message: 'Invalid node',
    path: '$.children[0]',
    span: { start: 1, end: 2 },
    phase: 'inline',
    rule: 'custom',
    payloadType: 'example.Text'
  }

  const runtime = await createRuntime(
    moduleBytes(JSON.stringify({ error: detail }))
  )

  const parser = runtime.createParser(recipe)
  expect(thrown(() => parser.parse('\ud800').ast()).code).toBe('invalid_utf8')
  // @ts-expect-error Exercise a JavaScript caller with an invalid input type.
  expect(thrown(() => parser.parse(1).ast()).code).toBe('invalid_request')

  for (let attempt = 0; attempt < 2; attempt++) {
    const error = thrown(() => parser.parse('x').ast())

    expect(error).toMatchObject({
      code: detail.code,
      path: detail.path,
      span: detail.span,
      phase: detail.phase,
      rule: detail.rule,
      payloadType: detail.payloadType
    })

    expect(error.withOperation('another')).toMatchObject({
      phase: detail.phase,
      rule: detail.rule,
      payloadType: detail.payloadType,
      operation: 'another'
    })

    expect(error.cause).toEqual(detail)
  }

  runtime.dispose()
  expect(thrown(() => parser.parse('x').ast()).code).toBe('disposed')
})

test('internal errors with resource diagnostics preserve the Wasm instance', async () => {
  const detail = {
    code: 'internal_error',
    message: 'nodes limit exceeded',
    resource: 'nodes',
    path: '$.children[0]'
  }

  const runtime = await createRuntime(
    moduleBytes(JSON.stringify({ error: detail }))
  )
  const parser = runtime.createParser(recipe)

  for (let attempt = 0; attempt < 2; attempt++) {
    const error = thrown(() => parser.parse('x').ast())
    expect(error).toMatchObject({
      code: detail.code,
      resource: detail.resource,
      path: detail.path,
      operation: 'parse',
      cause: detail
    })
  }

  runtime.dispose()
})

test('successful values and contract mismatches are checked before reaching callers', async () => {
  const runtime = await createRuntime(moduleBytes(frame()))

  expect(runtime.createParser(recipe).parse('x').ast().document).toEqual({
    source: 'x',
    children: []
  })

  runtime.dispose()
  await expect(createRuntime(moduleBytes('{}', 'stale'))).rejects.toMatchObject(
    {
      code: 'contract_mismatch'
    }
  )
})

test('an artifact can declare its own memory and source limits under the same protocol', async () => {
  const runtime = await createRuntime(
    moduleBytes(
      frame(),
      protocolId,
      false,
      {},
      {
        ...limits,
        memoryBytes: 65_536,
        document: { ...documentLimits, sourceBytes: 1 }
      }
    )
  )

  try {
    const parser = runtime.createParser(recipe)
    expect(parser.parse('x').ast().document.source).toBe('x')
    expect(thrown(() => parser.parse('xx').ast())).toMatchObject({
      code: 'resource_limit',
      resource: 'source_bytes'
    })
  } finally {
    runtime.dispose()
  }
})

test('a parser-only runtime can use the application’s node contracts', async () => {
  const bytes = moduleBytes(frame(true), protocolId, false)
  const runtime = await createRuntimeWithSchema(bytes, customSchema, {
    extensions: [processingExtension]
  })
  const processing = attachProcessing(runtime)

  try {
    expect(processing.supportsProcessing).toBe(false)
    expect(runtime.getGrammarCatalog().plugins).toEqual([])

    const parser = runtime.createParser(recipe)
    const value: number | undefined = parser.parse('x').ast().document
      .children[0]?.data.value
    expect(value).toBe(12)
    expect(thrown(() => processing.createExtractor()).code).toBe(
      'contract_mismatch'
    )
  } finally {
    runtime.dispose()
  }
})

test('the SDK runs a host-registered extension with its own response format', async () => {
  const extension = {
    name: 'example.statistics',
    id: 'statistics-v1',
    exports: {
      configure_renderer: { params: [], results: ['i32'] },
      render: { params: [], results: ['i32'] }
    }
  } as const
  const configure = {
    name: 'configureStatistics',
    export: 'configure_renderer',
    input: 'json',
    params: []
  } as const
  const statistics = {
    name: 'statistics',
    export: 'render',
    input: 'text',
    params: []
  } as const

  const bytes = moduleBytes(
    JSON.stringify({ ok: { headings: 3 } }),
    protocolId,
    true,
    {
      [extension.name]: extension.id
    }
  )
  const runtime = await createRuntimeWithSchema(bytes, schema, {
    extensions: [extension]
  })

  try {
    expect(runtime.supportsExtension(extension)).toBe(true)
    expect(runtime.supportsExtension(processingExtension)).toBe(false)
    expect(runtime).not.toHaveProperty('createExtractor')
    const session = runtime.openExtension(extension, configure, {})
    const result = session.call(statistics, '# Heading', value => {
      if (
        typeof value !== 'object' ||
        value === null ||
        !('headings' in value) ||
        typeof value.headings !== 'number'
      ) {
        throw new TypeError('Expected heading count')
      }

      return value.headings
    })

    expect(result).toBe(3)
    expect(
      thrown(() =>
        session.call({ ...statistics, export: 'parse' }, '', value => value)
      ).code
    ).toBe('invalid_request')

    const parser = runtime.createParser(recipe)
    const wrongId = { ...extension, id: 'statistics-v2' }
    const baseConfigure = { ...configure, export: 'configure_grammar' }
    const baseParse = {
      name: 'projectStatistics',
      export: 'parse',
      input: 'json',
      params: ['i32']
    } as const

    for (const [candidate, code] of [
      [wrongId, 'contract_mismatch'],
      [extension, 'invalid_request']
    ] as const) {
      expect(
        thrown(() => runtime.openExtension(candidate, baseConfigure, {}))
      ).toMatchObject({ code, operation: baseConfigure.name })

      const document = parser.parse('')
      projectWasm(
        document,
        {
          extension: candidate,
          operation: baseParse,
          request: {},
          decode: value => value,
          check: () => undefined
        },
        () => undefined
      )

      expect(thrown(() => document.collect())).toMatchObject({
        code,
        operation: baseParse.name
      })
    }

    runtime.dispose()
    expect(
      thrown(() => session.call(statistics, '', value => value)).code
    ).toBe('disposed')
  } finally {
    runtime.dispose()
  }
})

test('malformed successful documents are rejected before ownership and dispose the transport', async () => {
  for (const offset of [4, 8, 12, 16, 20, 24, 26, 28, 30, 32, 36, 40, 44]) {
    const reply = frame(true)
    reply[offset] = reply[offset]! ^ 255
    const runtime = await createRuntimeWithSchema(
      moduleBytes(reply),
      customSchema
    )

    const parser = runtime.createParser(recipe)
    expect(thrown(() => parser.parse('x').ast()).code).toBe('transport_error')
    expect(thrown(() => parser.parse('x').ast()).code).toBe('disposed')
    runtime.dispose()
  }
})

test('collect validates native results and shares the requested AST with host consumers', async () => {
  const extraction = {
    attachments: [],
    citations: [],
    messageText: 'x',
    references: {
      channelLinks: [],
      embeddings: [],
      groupMentions: [],
      mentions: []
    }
  }

  const result = {
    document: { source: 'x', children: [] },
    results: [extraction, 'x']
  }

  const runtime = await createRuntime(moduleBytes(frame(false, result.results)))

  const document = runtime.createParser(recipe).parse('x')
  const references = runtime.createExtractor().extract(document)
  const text = runtime.createPlainTextRenderer().render(document)
  const ast = document.materialize()
  const host = document.project(context => context)
  const outputs = document.collect()
  expect(outputs.get(ast)).toBe(outputs.get(host))
  expect(outputs.get(ast).document).toEqual(result.document)
  expect(outputs.get(references)).toEqual(extraction)
  expect(outputs.get(text)).toBe('x')

  runtime.dispose()

  for (const invalid of [
    { ...result, document: null },
    { ...result, results: [{}, 'x'] },
    { ...result, results: [extraction, null] }
  ]) {
    const runtime = await createRuntime(
      moduleBytes(JSON.stringify({ ok: invalid }))
    )

    const parser = runtime.createParser(recipe)
    const document = parser.parse('x')
    runtime.createExtractor().extract(document)
    runtime.createPlainTextRenderer().render(document)
    document.materialize()
    expect(thrown(() => document.collect()).code).toBe('transport_error')
    expect(thrown(() => document.collect()).code).toBe('disposed')
    runtime.dispose()
  }
})

test('a native consumer transport fault also closes its deferred path', async () => {
  const runtime = await createRuntime(moduleBytes('trap'))

  try {
    const renderer = runtime.createPlainTextRenderer()
    const parser = runtime.createParser(recipe)
    const pending = parser.parse('text')
    renderer.render(pending)

    expect(
      thrown(() => renderer.render({ source: '', children: [] })).code
    ).toBe('transport_error')
    expect(thrown(() => pending.collect()).code).toBe('disposed')
  } finally {
    runtime.dispose()
  }
})

test('host bounds requests before transport and preserves operation details on reusable instances', async () => {
  expect(documentLimits).toEqual(coreDocumentLimits)
  const runtime = await createRuntime(moduleBytes('{"ok":"rendered"}'))
  const renderer = runtime.createPlainTextRenderer()
  let reads = 0

  const document = Object.defineProperty({ children: [] }, 'source', {
    enumerable: true,

    get() {
      reads++
      return ''
    }
  })

  expect(thrown(() => renderer.render(document as never))).toMatchObject({
    code: 'invalid_document',
    operation: 'render'
  })

  expect(reads).toBe(0)

  expect(
    thrown(() => renderer.render({ source: '\ud800', children: [] }))
  ).toMatchObject({ code: 'invalid_document', operation: 'render' })

  expect(renderer.render({ source: '', children: [] })).toBe('rendered')
  runtime.dispose()

  const parsing = await createRuntime(moduleBytes(frame()))

  const parser = parsing.createParser(recipe)

  for (const source of [
    'x'.repeat(documentLimits.sourceBytes + 1),
    '猫'.repeat(Math.floor(documentLimits.sourceBytes / 3) + 1)
  ]) {
    expect(thrown(() => parser.parse(source).ast())).toMatchObject({
      code: 'resource_limit',
      resource: 'source_bytes',
      operation: 'parse'
    })
  }

  expect(parser.parse('x').ast().document).toEqual({
    source: 'x',
    children: []
  })
  parsing.dispose()
})
