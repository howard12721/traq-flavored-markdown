package jp.traq.markdown.core

/** Half-open UTF-8 byte range in the original Markdown. */
data class Span(
    val start: Int,
    val end: Int,
)

data class SourceEdit(
    val span: Span,
    val text: String,
)

/** Exact source bytes. Offsets always refer to the original text, including BOM and CRLF. */
class SourceText(
    val text: String,
) {
    private val bytes: ByteArray
    val byteLength: Int get() = bytes.size

    init {
        if (text.length > documentLimits.sourceBytes) limit("$.source", "source_bytes")
        bytes = text.utf8("$.source")
        if (byteLength > documentLimits.sourceBytes) limit("$.source", "source_bytes")
    }

    override fun toString(): String = text

    fun bytes(): ByteArray = bytes.copyOf()

    fun isBoundary(offset: Int): Boolean = offset == byteLength || (offset in bytes.indices && bytes[offset].toInt() and 0xc0 != 0x80)

    operator fun contains(span: Span): Boolean = span.start <= span.end && isBoundary(span.start) && isBoundary(span.end)

    private fun checkSpan(span: Span) {
        if (span !in this) throw ValidationError("$.span", "Span is outside source or splits UTF-8", span = span)
    }

    fun slice(span: Span): String {
        checkSpan(span)
        return bytes.decodeToString(span.start, span.end, throwOnInvalidSequence = true)
    }

    /** Only editors that translate offsets need this index. A surrogate pair has no middle boundary. */
    private val offsets by lazy {
        val units = IntArray(byteLength + 1) { -1 }
        val positions = IntArray(text.length + 1) { -1 }
        var unit = 0
        for (byte in 0..byteLength) {
            if (!isBoundary(byte)) continue
            units[byte] = unit
            positions[unit] = byte
            unit += if (text.getOrNull(unit)?.isHighSurrogate() == true) 2 else 1
        }
        units to positions
    }

    fun utf16Offset(byteOffset: Int): Int =
        offsets.first.getOrNull(byteOffset)?.takeIf { it >= 0 }
            ?: throw ValidationError("$.offset", "Invalid UTF-8 boundary")

    fun byteOffset(utf16Offset: Int): Int =
        offsets.second.getOrNull(utf16Offset)?.takeIf { it >= 0 }
            ?: throw ValidationError("$.offset", "Invalid UTF-16 boundary")

    /** Apply ordered, disjoint edits without rebasing later offsets or modifying the document. */
    fun replace(edits: Iterable<SourceEdit>): String =
        buildString {
            var position = 0
            for ([span, replacement] in edits) {
                if (span.start < position) {
                    throw ValidationError("$.edits", "Source edits must be ordered and disjoint", span = span)
                }
                checkSpan(span)
                replacement.utf8("$.edits")
                append(slice(Span(position, span.start)))
                append(replacement)
                position = span.end
            }
            append(slice(Span(position, byteLength)))
        }
}
