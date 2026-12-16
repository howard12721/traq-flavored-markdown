package jp.traq.markdown.sdk.spi

import jp.traq.markdown.core.ValidationError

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
