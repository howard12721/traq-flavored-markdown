package jp.traq.markdown.runtime.traq.internal

import jp.traq.markdown.sdk.spi.*

internal typealias ParserCall = (ByteArray, ParseMode) -> ByteArray

internal class NativeParser(
    private val parseCall: ParserCall,
    private val syntaxCall: ParserCall,
    private val projectCall: ParserCall,
    private val release: () -> Unit,
) : ParserBackend {
    override fun parse(
        source: ByteArray,
        mode: ParseMode,
    ) = parseCall(source, mode)

    override fun parseWithSyntax(
        source: ByteArray,
        mode: ParseMode,
    ) = syntaxCall(source, mode)

    fun project(
        request: ByteArray,
        mode: ParseMode,
    ) = projectCall(request, mode)

    override fun close() = release()
}

internal class NativeConsumer(
    private val release: () -> Unit,
    private val call: (ByteArray) -> ByteArray,
) : DocumentBackend {
    override fun consume(document: ByteArray) = call(document)

    override fun close() = release()
}
