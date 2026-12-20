package jp.traq.markdown.sdk.internal

import jp.traq.markdown.core.documentLimits
import jp.traq.markdown.sdk.ErrorCode
import jp.traq.markdown.sdk.MarkdownError
import jp.traq.markdown.sdk.MarkdownException

/** Fixed-width fields use little endian. Lengths in payloads use unsigned LEB128. */
internal class FrameField(
    private val offset: Int,
    private val width: Int,
) {
    fun read(
        bytes: ByteArray,
        base: Int = 0,
    ): Int {
        var value = 0
        repeat(width) { i ->
            value = value or ((bytes[base + offset + i].toInt() and 255) shl (8 * i))
        }
        return value
    }

    fun write(
        bytes: ByteArray,
        value: Int,
        base: Int = 0,
    ) {
        check(width == 4 || value in 0..65535)
        repeat(width) { i -> bytes[base + offset + i] = (value ushr (8 * i)).toByte() }
    }
}

/** A frame can contain many lists of records whose encoding consumes no bytes. */
internal class ElementBudget {
    private var remaining = documentLimits.payloadBytes

    fun claim(count: Long) {
        check(count <= remaining) { "TFMB array element limit exceeded" }
        remaining -= count.toInt()
    }
}

internal class FrameReader(
    private val bytes: ByteArray,
    private var at: Int,
    private val end: Int,
    private var sourceText: String? = null,
    private val elements: ElementBudget = ElementBudget(),
) {
    fun byte(): Int {
        check(at < end) { "Truncated TFMB section" }
        return bytes[at++].toInt() and 255
    }

    fun boolean(): Boolean =
        when (byte()) {
            0 -> false
            1 -> true
            else -> error("Invalid TFMB boolean")
        }

    fun uint(): Long {
        var value = 0L
        for (shift in 0..28 step 7) {
            val b = byte()
            check((shift < 28 || b <= 15) && (shift == 0 || b != 0)) { "Invalid TFMB integer" }
            value = value or ((b and 127).toLong() shl shift)
            if (b < 128) return value
        }
        error("Invalid TFMB integer")
    }

    fun double(): Double {
        var bits = 0L
        repeat(8) { bits = bits or (byte().toLong() shl (it * 8)) }
        return Double.fromBits(bits).also { check(it.isFinite()) }
    }

    fun <T> list(
        minimumBytes: Int = 1,
        item: () -> T,
    ): List<T> {
        val count = uint()
        elements.claim(count)
        check(count * minimumBytes <= end - at) { "Invalid TFMB array length" }

        val size = count.toInt()
        return buildList(size) {
            repeat(size) { add(item()) }
        }
    }

    fun string(maxBytes: Int = Int.MAX_VALUE): String {
        sourceText?.let {
            sourceText = null
            return it
        }
        val size = uint()
        check(size <= maxBytes && size <= end - at) { "Invalid TFMB length" }
        val start = at
        at += size.toInt()
        return bytes.decodeToString(start, at, throwOnInvalidSequence = true)
    }

    fun finish() = check(at == end && sourceText == null) { "Trailing TFMB data" }
}

internal fun checkInputSize(
    size: Long,
    limit: Int,
) {
    if (size > limit) {
        throw MarkdownException(MarkdownError(ErrorCode.RESOURCE_LIMIT, "Request exceeds input limit", resource = "input_bytes"))
    }
}

internal class FrameWriter(
    start: Int,
    private val limit: Int,
) {
    var bytes = ByteArray(start.also { checkInputSize(it.toLong(), limit) })
        private set
    var size = start
        private set

    private fun reserve(n: Int): Int {
        checkInputSize(size.toLong() + n, limit)
        val at = size
        size += n
        if (size > bytes.size) bytes = bytes.copyOf(maxOf(size, bytes.size * 2).coerceAtMost(limit))
        return at
    }

    fun byte(value: Int) {
        val at = reserve(1)
        bytes[at] = value.toByte()
    }

    fun <T> list(
        values: List<T>,
        item: (T) -> Unit,
    ) {
        uint(values.size.toLong())
        values.forEach(item)
    }

    fun boolean(value: Boolean) = byte(if (value) 1 else 0)

    fun double(value: Double) {
        require(value.isFinite())
        val bits = value.toBits()
        repeat(8) { byte((bits ushr (it * 8)).toInt()) }
    }

    fun uint(value: Long) {
        require(value in 0..0xffffffffL)
        var n = value
        while (n >= 128) {
            byte(n.toInt() or 128)
            n = n ushr 7
        }
        byte(n.toInt())
    }

    fun append(data: ByteArray) {
        val at = reserve(data.size)
        data.copyInto(bytes, at)
    }

    var sourceText: String? = null

    fun string(value: String) {
        if (sourceText == value) {
            sourceText = null
            return
        }
        sourceText = null
        val data = value.encodeToByteArray(throwOnInvalidSequence = true)
        uint(data.size.toLong())
        append(data)
    }
}
