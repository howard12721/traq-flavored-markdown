package jp.traq.markdown.sdk

import kotlin.test.*

class ParserTest {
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
