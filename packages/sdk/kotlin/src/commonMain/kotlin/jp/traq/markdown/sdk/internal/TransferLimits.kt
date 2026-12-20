package jp.traq.markdown.sdk.internal

import jp.traq.markdown.sdk.ErrorCode
import jp.traq.markdown.sdk.MarkdownError
import jp.traq.markdown.sdk.MarkdownException
import jp.traq.markdown.sdk.ProtocolException

internal class TransferLimits(
    val input: Int,
    private val output: Int,
) {
    init {
        require(input > 0 && output > 0)
    }

    fun checkedInput(bytes: ByteArray): ByteArray {
        checkInputSize(bytes.size.toLong(), input)
        return bytes
    }

    fun checkedOutput(bytes: ByteArray): ByteArray {
        if (bytes.size > output) throw ProtocolException("Reply exceeds output limit")
        return bytes
    }
}

internal fun checkInputSize(
    size: Long,
    limit: Int,
) {
    if (size > limit) {
        throw MarkdownException(MarkdownError(ErrorCode.RESOURCE_LIMIT, "Request exceeds input limit", resource = "input_bytes"))
    }
}
