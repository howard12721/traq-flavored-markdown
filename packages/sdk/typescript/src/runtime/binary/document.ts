import {
  type DocumentContext,
  FlatInput,
  type FlatRecord,
  SourceText,
  documentLimits
} from '@traq-flavored-markdown/core'

import { type Layout, Reader, Writer, decoder, invalid } from './fields.js'

const header = 24
const record = 20
const root = 0xffff
const external = 0xffffffff
export const magic = 0x314d4654

function readSyntax(bytes: Uint8Array, count: number) {
  const r = new Reader(bytes)
  const kinds = ['open', 'close', 'prefix', 'info', 'separator', 'definition']
  const spans = () => r.array(() => ({ start: r.uint(), end: r.uint() }))
  const markers = () =>
    r.array(() => {
      const kind = kinds[r.byte()] ?? invalid()
      const ranges = spans()

      return kind === 'prefix'
        ? { kind, spans: ranges, columns: r.uint(), text: r.string() }
        : { kind, spans: ranges }
    })

  const nodes = Array.from({ length: count }, () =>
    r.boolean() ? { content: spans(), markers: markers() } : null
  )
  const detached = markers()
  r.finish()

  return { nodes, detached }
}

export function readReply(bytes: Uint8Array, layout: Layout, original: string) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const word = (at: number) => view.getUint32(at, true)
  const short = (at: number) => view.getUint16(at, true)

  if (bytes.length < header || word(0) !== magic) return invalid()
  const count = word(4)
  if (count > documentLimits.nodes) return invalid()

  const base = header + count * record
  const payloadEnd = base + word(8)
  const syntaxEnd = payloadEnd + word(12)
  const sourceLength = word(16)
  const sourceEnd = syntaxEnd + (sourceLength === external ? 0 : sourceLength)

  if (
    sourceEnd + word(20) !== bytes.length ||
    (count === 0 && word(8) !== 0) ||
    (word(12) && word(20))
  ) {
    return invalid()
  }

  const source = new SourceText(
    sourceLength === external
      ? original
      : decoder.decode(bytes.subarray(syntaxEnd, sourceEnd))
  )

  if (source.byteLength > documentLimits.sourceBytes) return invalid()

  const records: FlatRecord[] = []
  let offset = base
  let textBytes = 0

  for (let i = 0; i < count; i++) {
    const at = header + i * record
    const { kind, codec } = layout.kinds[short(at)] ?? invalid()
    const parent = short(at + 2)
    const end = short(at + 4)
    const flags = short(at + 6)
    const span = { start: word(at + 8), end: word(at + 12) }
    const next = i + 1 === count ? payloadEnd : base + word(at + record + 16)

    if (base + word(at + 16) !== offset || next < offset || next > payloadEnd) {
      return invalid()
    }

    source.assertSpan(span)
    const input = new Reader(bytes.subarray(offset, next))
    let data: unknown

    if (flags === 1 && kind === 'commonmark.text') {
      textBytes += span.end - span.start
      if (textBytes > documentLimits.payloadBytes) return invalid()
      data = { value: source.slice(span) }
    } else if (flags === 0) {
      data = codec.read(input)
    } else return invalid()

    input.finish()
    records.push({
      node: { kind, span, data },
      parent: parent === root ? -1 : parent,
      end
    })
    offset = next
  }

  const document = new FlatInput(source.text, records)
  if (word(12)) {
    return {
      ok: {
        document,
        syntax: readSyntax(bytes.subarray(payloadEnd, syntaxEnd), count)
      }
    }
  }

  if (word(20)) {
    const results: unknown = JSON.parse(
      decoder.decode(bytes.subarray(sourceEnd))
    )

    return { ok: { document, results } }
  }

  return { ok: document }
}

export function writeDocument(
  document: DocumentContext,
  layout: Layout,
  limit: number
) {
  const count = document.nodeCount
  if (count > documentLimits.nodes) return invalid()

  const base = header + record * count
  const w = new Writer(base, limit)

  for (let id = 0; id < count; id++) {
    const node = document.nodeAt(id)
    const kind = layout.ids.get(node.kind) ?? invalid()
    const parent = document.parent(node)
    const at = header + id * record
    const offset = w.offset - base
    const { span, data } = node
    let flags = 0

    if (
      node.kind === 'commonmark.text' &&
      data &&
      typeof data === 'object' &&
      'value' in data &&
      data.value === document.source.slice(span) &&
      Object.keys(data).length === 1
    ) {
      flags = 1
    } else {
      layout.kinds[kind]!.codec.write(w, data)
    }

    const view = new DataView(w.bytes.buffer, at, record)
    view.setUint16(0, kind, true)
    view.setUint16(2, parent ? document.id(parent) : root, true)
    view.setUint16(4, document.subtreeEnd(node), true)
    view.setUint16(6, flags, true)
    view.setUint32(8, span.start, true)
    view.setUint32(12, span.end, true)
    view.setUint32(16, offset, true)
  }

  const length = w.offset - base
  w.append(document.source.bytes())

  const view = new DataView(w.bytes.buffer)
  view.setUint32(0, magic, true)
  view.setUint32(4, count, true)
  view.setUint32(8, length, true)
  view.setUint32(16, document.source.byteLength, true)

  return w.bytes.slice(0, w.offset)
}
