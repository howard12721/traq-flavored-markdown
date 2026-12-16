package jp.traq.markdown.sdk

import jp.traq.markdown.core.DocumentSchema
import jp.traq.markdown.sdk.spi.*
import kotlinx.serialization.json.JsonArray

internal object TestRuntime

internal val testBinding = RuntimeBinding<TestRuntime, ParserBackend>(DocumentSchema(emptyMap()), JsonArray(emptyList()), 1024, 1024)

internal typealias TestCall = (ByteArray, ParseMode) -> ByteArray

internal class TestBackend(
    private val reply: TestCall,
    private val release: () -> Unit = {},
) : ParserBackend {
    override fun parse(
        source: ByteArray,
        mode: ParseMode,
    ) = reply(source, mode)

    override fun parseWithSyntax(
        source: ByteArray,
        mode: ParseMode,
    ) = reply(source, mode)

    override fun close() = release()
}
