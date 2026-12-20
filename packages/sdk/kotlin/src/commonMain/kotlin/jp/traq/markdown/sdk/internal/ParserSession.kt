package jp.traq.markdown.sdk.internal

import jp.traq.markdown.core.Document
import jp.traq.markdown.sdk.ParsedSyntax
import jp.traq.markdown.sdk.spi.*

/** The byte protocol ends here. Encode before borrowing the handle and decode after returning it. */
internal class ParserSession<B : ParserBackend>(
    val owner: RuntimeBinding<*, B>,
    private val handle: Handle<B>,
) {
    fun checkOpen() = handle.checkOpen()

    fun parse(
        source: String,
        mode: ParseMode,
    ): Document {
        checkOpen()
        val reply = call(encodeSource(source)) { backend, bytes -> backend.parse(bytes, mode) }
        return owner.codec.decode(reply, source)
    }

    fun parseWithSyntax(
        source: String,
        mode: ParseMode,
    ): ParsedSyntax {
        checkOpen()
        val reply = call(encodeSource(source)) { backend, bytes -> backend.parseWithSyntax(bytes, mode) }
        return owner.codec.decodeSyntax(reply, source)
    }

    fun call(
        request: ByteArray,
        operation: (B, ByteArray) -> ByteArray,
    ): ByteArray = handle.call(request, operation)
}
