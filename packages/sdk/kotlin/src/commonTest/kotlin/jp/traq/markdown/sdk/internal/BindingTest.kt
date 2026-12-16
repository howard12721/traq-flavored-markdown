package jp.traq.markdown.sdk.internal

import jp.traq.markdown.core.Span
import jp.traq.markdown.sdk.ErrorCode
import jp.traq.markdown.sdk.MarkdownException
import jp.traq.markdown.sdk.ProtocolException
import jp.traq.markdown.sdk.spi.decodeReply
import kotlinx.serialization.json.JsonNull
import kotlin.test.*

class BindingTest {
    @Test
    fun decodesStructuredEngineErrors() {
        val bytes =
            """{"error":{"code":"resource_limit","message":"too large","resource":"source_bytes","span":{"start":1,"end":3}}}"""
                .encodeToByteArray()
        val failure = assertFailsWith<MarkdownException> { decodeReply(bytes) }
        assertEquals(ErrorCode.RESOURCE_LIMIT, failure.error.code)
        assertEquals("source_bytes", failure.error.resource)
        assertEquals(Span(1, 3), failure.error.span)
        assertEquals("too large", failure.message)
    }

    @Test
    fun repliesHaveExactlyOneOutcomeAndKeepTheCallersError() {
        val failure = IllegalArgumentException("rejected")

        fun reply(json: String) = decodeReply(json.encodeToByteArray()) { failure }
        assertEquals(JsonNull, reply("""{"ok":null}"""))
        assertSame(failure, assertFailsWith<IllegalArgumentException> { reply("""{"error":{}}""") })
        assertFailsWith<ProtocolException> { decodeReply("""{"error":{}}""".encodeToByteArray()) }
        for (input in listOf("[]", "{}", """{"other":null}""", """{"ok":0,"error":{}}""")) {
            assertFailsWith<ProtocolException> { reply(input) }
        }
    }
}
