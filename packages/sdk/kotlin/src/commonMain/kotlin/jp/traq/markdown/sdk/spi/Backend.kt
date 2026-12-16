package jp.traq.markdown.sdk.spi

@RuntimeImplementationApi
enum class ParseMode { DOCUMENT, INLINE }

/**
 * One compiled grammar. The SDK serializes calls and closes the backend on scope exit.
 * Inputs are UTF-8. Return owned TFMB bytes or an encoded error reply.
 */
@RuntimeImplementationApi
interface ParserBackend : AutoCloseable {
    fun parse(
        source: ByteArray,
        mode: ParseMode,
    ): ByteArray

    fun parseWithSyntax(
        source: ByteArray,
        mode: ParseMode,
    ): ByteArray
}

/** One processor that accepts standalone TFMB documents and returns encoded replies. */
@RuntimeImplementationApi
interface DocumentBackend : AutoCloseable {
    fun consume(document: ByteArray): ByteArray
}
