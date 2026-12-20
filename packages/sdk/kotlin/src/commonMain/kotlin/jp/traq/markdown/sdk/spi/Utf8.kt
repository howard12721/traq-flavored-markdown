package jp.traq.markdown.sdk.spi

import jp.traq.markdown.core.ValidationError
import jp.traq.markdown.core.documentLimits
import jp.traq.markdown.core.utf8ByteLength
import jp.traq.markdown.sdk.ErrorCode
import jp.traq.markdown.sdk.MarkdownError
import jp.traq.markdown.sdk.MarkdownException

/** Check the original source before JSON escaping can change its size. */
@RuntimeImplementationApi
fun validateSource(source: String) {
    val limit = documentLimits.sourceBytes
    if (source.length > limit || source.utf8ByteLength("$.source") > limit) sourceTooLong()
}

@RuntimeImplementationApi
fun encodeSource(source: String): ByteArray {
    val limit = documentLimits.sourceBytes
    if (source.length > limit) sourceTooLong()

    val bytes = encodeUtf8(source, "$.source")
    if (bytes.size > limit) sourceTooLong()

    return bytes
}

private fun sourceTooLong(): Nothing =
    throw MarkdownException(MarkdownError(ErrorCode.RESOURCE_LIMIT, "source_bytes limit exceeded", resource = "source_bytes"))

/** Encode a request without silently replacing isolated UTF-16 surrogates. */
@RuntimeImplementationApi
fun encodeUtf8(
    value: String,
    path: String,
): ByteArray =
    try {
        value.encodeToByteArray(throwOnInvalidSequence = true)
    } catch (error: CharacterCodingException) {
        throw ValidationError(path, "Invalid Unicode", ValidationError.Code.INVALID_UTF8, cause = error)
    }
