package jp.traq.markdown.sdk.internal

import jp.traq.markdown.core.*
import jp.traq.markdown.sdk.*
import jp.traq.markdown.sdk.spi.checkedSpan
import jp.traq.markdown.sdk.spi.decodeProtocol
import jp.traq.markdown.sdk.spi.decodeReply

internal enum class FrameType { DOCUMENT, SYNTAX, EXTENDED }

internal class FrameReply(
    val document: Document,
    val syntax: SyntaxRecords? = null,
    val extension: ByteArray? = null,
)

internal fun BinaryLayout.readFrame(
    bytes: ByteArray,
    original: String,
    type: FrameType,
): FrameReply = decodeProtocol("TFMB $type frame") { readCheckedFrame(bytes, original, type) }

private fun BinaryLayout.readCheckedFrame(
    bytes: ByteArray,
    original: String,
    type: FrameType,
): FrameReply {
    check(bytes.size <= outputLimit)
    if (bytes.size < 4 || Header.magic.read(bytes) != MAGIC) {
        decodeReply(bytes) // Protocol errors still use the JSON envelope.
        error("Expected a TFMB document")
    }
    check(bytes.size >= Header.SIZE)
    val count = Header.count.read(bytes)
    check(count in 0..documentLimits.nodes)
    val base = Header.SIZE + Record.SIZE * count
    val payload = Header.payload.read(bytes)
    val syntax = Header.syntax.read(bytes)
    val source = Header.source.read(bytes)
    val extensionSize = Header.results.read(bytes)
    check(payload >= 0 && (count > 0 || payload == 0))
    check(syntax >= 0 && (syntax > 0) == (type == FrameType.SYNTAX))
    check(extensionSize >= 0 && (extensionSize > 0) == (type == FrameType.EXTENDED))
    check(source == EXTERNAL_SOURCE || source in 0..documentLimits.sourceBytes)
    val length = if (source == EXTERNAL_SOURCE) 0 else source
    check(base.toLong() + payload + syntax + length + extensionSize == bytes.size.toLong())
    if (count > 0) check(Record.offset.read(bytes, Header.SIZE) == 0)

    val syntaxAt = base + payload
    val sourceAt = syntaxAt + syntax
    val extensionAt = sourceAt + length
    val text = if (source == EXTERNAL_SOURCE) original else bytes.decodeToString(sourceAt, extensionAt, throwOnInvalidSequence = true)
    check(text == original) { "TFMB source does not match request" }
    val input = SourceText(text)
    val elements = ElementBudget()
    var offset = 0
    var position = 0

    fun DocumentBuilder.readChildren(
        expectedParent: Int,
        until: Int,
    ) {
        while (position < until) {
            val id = position++
            val at = Header.SIZE + Record.SIZE * id
            val parent = Record.parent.read(bytes, at)
            val end = Record.end.read(bytes, at)
            check(parent == expectedParent && end in position..until) { "Invalid preorder subtree" }
            val span = Span(Record.startByte.read(bytes, at), Record.endByte.read(bytes, at))
            check(span in input)
            val index = Record.kind.read(bytes, at)
            val (kind, field) = checkNotNull(kinds.getOrNull(index))
            val next = if (id + 1 == count) payload else Record.offset.read(bytes, at + Record.SIZE)
            check(next in offset..payload)
            val flags = Record.flags.read(bytes, at)
            check(flags == 0 || (flags == SOURCE_TEXT && index == sourceTextId && next == offset))
            val reader = FrameReader(bytes, base + offset, base + next, if (flags == SOURCE_TEXT) input.slice(span) else null, elements)
            val data = field.read(reader)
            reader.finish()
            offset = next
            if (position == end) {
                node(kind, span, data)
            } else {
                node(kind, span, data) { readChildren(id, end) }
            }
        }
    }
    val document = schema.buildDocument(input) { readChildren(ROOT, count) }
    return when (type) {
        FrameType.DOCUMENT -> FrameReply(document)
        FrameType.SYNTAX -> FrameReply(document, syntax = FrameReader(bytes, syntaxAt, sourceAt).syntax(document))
        FrameType.EXTENDED -> FrameReply(document, extension = bytes.copyOfRange(extensionAt, bytes.size))
    }
}

private fun FrameReader.syntax(document: Document): SyntaxRecords {
    val source = document.sourceText
    val maxBytes = source.byteLength * 4

    fun spans() =
        list {
            val span = checkedSpan(uint(), uint())
            check(span in source) { "Invalid syntax span" }
            span
        }

    fun readMarkers() =
        list {
            val kind = checkNotNull(markers.getOrNull(byte()))
            val ranges = spans()
            if (kind == SyntaxMarkerKind.PREFIX) {
                val columns = uint()
                check(columns <= maxBytes + 4) { "Invalid marker width" }
                SyntaxMarker(kind = kind, spans = ranges, columns = columns, text = string(maxBytes))
            } else {
                SyntaxMarker(kind = kind, spans = ranges)
            }
        }

    val nodes = List(document.nodeCount) { if (boolean()) SourceSyntax(spans(), readMarkers()) else null }
    return SyntaxRecords(detached = readMarkers(), nodes = nodes).also { finish() }
}

/** Standalone frames include the original source, without syntax or runtime data. */
internal fun BinaryLayout.writeFrame(document: Document): ByteArray {
    val base = Header.SIZE + Record.SIZE * document.nodeCount
    val writer = FrameWriter(base, inputLimit)
    var position = 0

    fun write(
        node: Node,
        parent: Int,
    ) {
        val id = position++
        val path = "$.records[$id]"
        val at = Header.SIZE + Record.SIZE * id
        val index =
            ids[node.kind] ?: throw MarkdownException(
                MarkdownError(ErrorCode.INVALID_DOCUMENT, "Unknown node kind: ${node.kind}", path = "$path.kind"),
            )
        Record.kind.write(writer.bytes, index, at)
        Record.parent.write(writer.bytes, parent, at)
        Record.startByte.write(writer.bytes, node.span.start, at)
        Record.endByte.write(writer.bytes, node.span.end, at)
        Record.offset.write(writer.bytes, writer.size - base, at)
        val start = writer.size
        if (index == sourceTextId) writer.sourceText = document.slice(node.span)
        try {
            kinds[index].second.write(writer, node.payload)
        } catch (error: IllegalArgumentException) {
            throw MarkdownException(MarkdownError(ErrorCode.INVALID_DOCUMENT, "Invalid payload for ${node.kind}", path = "$path.data"))
        }
        if (index == sourceTextId && writer.size == start) Record.flags.write(writer.bytes, SOURCE_TEXT, at)
        for (child in node.children) write(child, id)
        Record.end.write(writer.bytes, position, at)
    }
    for (root in document.children) write(root, ROOT)
    Header.magic.write(writer.bytes, MAGIC)
    Header.count.write(writer.bytes, document.nodeCount)
    Header.payload.write(writer.bytes, writer.size - base)
    Header.source.write(writer.bytes, document.sourceText.byteLength)
    writer.append(document.sourceText.bytes())
    return writer.bytes.copyOf(writer.size)
}
