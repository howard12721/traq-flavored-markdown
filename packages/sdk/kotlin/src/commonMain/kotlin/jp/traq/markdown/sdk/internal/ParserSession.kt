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
        val bytes = owner.encodeParserInput(source)
        val reply = call { it.parse(bytes, mode) }
        return owner.codec.decode(reply, source)
    }

    fun parseWithSyntax(
        source: String,
        mode: ParseMode,
    ): ParsedSyntax {
        checkOpen()
        val bytes = owner.encodeParserInput(source)
        val reply = call { it.parseWithSyntax(bytes, mode) }
        return owner.codec.decodeSyntax(reply, source)
    }

    fun call(operation: (B) -> ByteArray): ByteArray = handle.call(operation)
}
