import {
  type DocumentContext,
  FlatInput,
  type FlatRecord,
  SourceText,
  documentLimits
} from '@traq-flavored-markdown/core'

import {
  external,
  header,
  magic,
  markers as markerKinds,
  record,
  root,
  sourceText
} from '../../generated/frame.js'
import { type Layout, Reader, Writer, decoder, invalid } from './fields.js'

export { magic }

function readSyntax(bytes: Uint8Array, count: number) {
  const r = new Reader(bytes)
  const spans = () => r.array(() => ({ start: r.uint(), end: r.uint() }))
  const markers = () =>
    r.array(() => {
      const kind = markerKinds[r.byte()] ?? invalid()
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

  if (bytes.length < header.size || header.magic(view) !== magic) {
    return invalid()
  }

  const count = header.count(view)
  if (count > documentLimits.nodes) return invalid()

  const base = header.size + count * record.size
  const payloadEnd = base + header.payload(view)
  const syntaxEnd = payloadEnd + header.syntax(view)
  const sourceLength = header.source(view)
  const sourceEnd = syntaxEnd + (sourceLength === external ? 0 : sourceLength)

  if (
    sourceEnd + header.results(view) !== bytes.length ||
    (count === 0 && header.payload(view) !== 0) ||
    (header.syntax(view) && header.results(view))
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
    const at = header.size + i * record.size
    const { kind, codec } = layout.kinds[record.kind(view, at)] ?? invalid()
    const parent = record.parent(view, at)
    const end = record.end(view, at)
    const flags = record.flags(view, at)
    const span = {
      start: record.startByte(view, at),
      end: record.endByte(view, at)
    }

    const next =
      i + 1 === count
        ? payloadEnd
        : base + record.offset(view, at + record.size)

    if (
      base + record.offset(view, at) !== offset ||
      next < offset ||
      next > payloadEnd
    ) {
      return invalid()
    }

    let data: unknown

    if (flags === sourceText && kind === 'commonmark.text') {
      if (next !== offset) return invalid()
      textBytes += span.end - span.start
      if (textBytes > documentLimits.payloadBytes) return invalid()
      data = { value: source.slice(span) }
    } else if (flags === 0) {
      const input = new Reader(bytes.subarray(offset, next))
      data = codec.read(input)
      input.finish()
    } else return invalid()

    records.push({
      node: { kind, span, data },
      parent: parent === root ? -1 : parent,
      end
    })
    offset = next
  }

  const document = new FlatInput(source.text, records)

  if (header.syntax(view)) {
    return {
      ok: {
        document,
        syntax: readSyntax(bytes.subarray(payloadEnd, syntaxEnd), count)
      }
    }
  }

  if (header.results(view)) {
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

  const base = header.size + record.size * count
  const w = new Writer(base, limit)

  for (let id = 0; id < count; id++) {
    const node = document.nodeAt(id)
    const kind = layout.ids.get(node.kind) ?? invalid()
    const parent = document.parent(node)
    const at = header.size + id * record.size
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
      flags = sourceText
    } else {
      layout.kinds[kind]!.codec.write(w, data)
    }

    const view = new DataView(w.bytes.buffer, at, record.size)
    record.setKind(view, kind)
    record.setParent(view, parent ? document.id(parent) : root)
    record.setEnd(view, document.subtreeEnd(node))
    record.setFlags(view, flags)
    record.setStartByte(view, span.start)
    record.setEndByte(view, span.end)
    record.setOffset(view, offset)
  }

  const length = w.offset - base
  w.append(document.source.bytes())

  const view = new DataView(w.bytes.buffer)
  header.setMagic(view, magic)
  header.setCount(view, count)
  header.setPayload(view, length)
  header.setSource(view, document.source.byteLength)

  return w.bytes.slice(0, w.offset)
}
