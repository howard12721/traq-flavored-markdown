package jp.traq.markdown.sdk

import kotlin.test.*

class ParserTest {
    @Test
    fun checksRuntimeInputBytesBeforeCallingTheBackend() {
        val exact = "😀".repeat(256)
        val over = exact + "a"
        val call: TestCall = { bytes, _ ->
            assertEquals(1024, bytes.size)
            emptyFrame()
        }

        testBinding.withParser(open = { TestBackend(call) }) {
            assertEquals(exact, parse(exact).source)

            for (error in listOf(
                assertFailsWith<MarkdownException> { parse(over) },
                assertFailsWith<MarkdownException> { parseInline(over) },
                assertFailsWith<MarkdownException> { parseWithSyntax(over) },
                assertFailsWith<MarkdownException> { parseInlineWithSyntax(over) },
                assertFailsWith<MarkdownException> { testBinding.encodeGrammar(GrammarRecipe.Empty.copy(plugins = listOf(exact))) },
            )) {
                assertEquals(ErrorCode.RESOURCE_LIMIT, error.error.code)
                assertEquals("input_bytes", error.error.resource)
            }
        }
    }

    @Test
    fun preservesOpaqueRuntimeBytesAlongsideTheDocument() {
        val data = byteArrayOf(-1, 0, 42)
        val reply = emptyFrame(extension = data)
        val frame = testBinding.codec.decodeExtended(reply, "text")
        reply.fill(0)
        assertEquals("text", frame.document.source)
        assertContentEquals(data, frame.extension)
    }

    @Test
    fun checksTheOriginalReplyBeforeReadingDocumentFields() {
        val reply = """{"ok":{"source":"a","source":"b","children":[]}}"""
        val call: TestCall = { _, _ -> reply.encodeToByteArray() }
        testBinding.withParser(open = { TestBackend(call) }) {
            assertFailsWith<ProtocolException> { parse("b") }
        }
    }
}
