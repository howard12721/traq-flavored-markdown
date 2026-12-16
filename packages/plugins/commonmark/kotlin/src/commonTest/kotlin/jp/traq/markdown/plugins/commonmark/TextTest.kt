package jp.traq.markdown.plugins.commonmark

import jp.traq.markdown.core.*
import kotlin.test.*

class TextTest {
    @Test
    fun typedBuildersSelectKindsAndShareImmutablePayloads() {
        val data = Text("a")
        val span = Span(0, 1)
        val document =
            schema.buildDocument(SourceText("a")) {
                node(span, Paragraph) { node(span, data) }
            }
        val paragraph = document.children.single()
        assertEquals("commonmark.paragraph", paragraph.kind)
        val leaf = paragraph.children.single()
        assertEquals("commonmark.text", leaf.kind)
        assertSame(data, leaf.payload)
    }

    @Test
    fun chargesPayloadBytesAcrossSiblingsAndRejectsInvalidUnicode() {
        val chunk = "😀".repeat(16384)
        val nodes =
            MutableList(documentLimits.payloadBytes / 65536) {
                MutableNode("commonmark.text", Span(0, 0), Text(chunk))
            }
        nodes.add(MutableNode("commonmark.text", Span(0, 0), Text("a")))
        val error = assertFailsWith<ValidationError> { schema.createDocument(MutableDocument("", nodes)) }
        assertEquals("payload_bytes", error.resource)
        assertEquals("$.children[${nodes.lastIndex}].data", error.path)
        val invalid = MutableNode("commonmark.text", Span(0, 0), Text("\uD800"))
        val unicode = assertFailsWith<ValidationError> { schema.createDocument(MutableDocument("", mutableListOf(invalid))) }
        assertEquals(ValidationError.Code.INVALID_UTF8, unicode.code)
    }
}
