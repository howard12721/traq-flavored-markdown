package jp.traq.markdown.runtime.traq

import jp.traq.markdown.core.*
import jp.traq.markdown.core.schema.*
import jp.traq.markdown.plugins.commonmark.Text
import jp.traq.markdown.plugins.traq.Stamp
import jp.traq.markdown.plugins.traq.StampAnimation
import jp.traq.markdown.plugins.traq.StampEffects
import jp.traq.markdown.plugins.traq.StampKind
import jp.traq.markdown.plugins.traq.StampSize
import jp.traq.markdown.profile.traq.schema
import jp.traq.markdown.profile.traq.v1
import jp.traq.markdown.runtime.traq.internal.*
import jp.traq.markdown.sdk.*
import jp.traq.markdown.sdk.spi.*
import kotlinx.serialization.json.*
import kotlin.test.*

class DocumentTest {
    @Test
    fun consumesAnEditedCoreSnapshotAfterTheOriginalParserCloses() {
        val original = withParser(v1) { parse("one") }
        val draft = original.toMutable()
        val text =
            draft.children
                .single()
                .children
                .single()
        draft.source = original.sourceText.replace(listOf(SourceEdit(text.span, "日")))
        text.payload = Text("日")
        val edited = schema.createDocument(draft)
        withPlainTextRenderer {
            assertEquals("one", render(original))
            assertEquals("日", render(edited))
        }
        assertEquals("日", withExtractor { extract(edited).messageText })
    }

    @Test
    fun typedCodecsPreserveNestedValues() {
        val animations = mutableListOf(StampAnimation.ROTATE, StampAnimation.WIGGLE)
        val stamp = Stamp(StampEffects(animations, StampSize.NONE), StampKind.HslColor(10, 33.5, 50.0), ":x:")
        val draft = MutableDocument(":x:", mutableListOf(MutableNode("traq.stamp", Span(0, 3), stamp)))
        val document = schema.createDocument(draft)
        animations.clear()
        val stored = document.children.single().requirePayload<Stamp>()
        assertEquals(2, stored.effects.animations.size)
        assertNotSame(
            stored.effects.animations,
            document
                .children
                .single()
                .requirePayload<Stamp>()
                .effects.animations,
        )
        assertEquals(StampKind.HslColor(10, 33.5, 50.0), stored.kind)
        assertTrue(
            Native.binding.codec
                .encode(document)
                .isNotEmpty(),
        )
    }

    @Test
    fun preservesUtf8SpansSourceAndSyntaxAfterClose() {
        val source = "\uFEFF日😀\r\n\u0000**強調** :stamp:"
        val parsed =
            withParser(v1) {
                val before = parse(source)
                val result = parseWithSyntax(source)
                assertContentEquals(Native.binding.codec.encode(before), Native.binding.codec.encode(result.document))
                parse("a different message")
                result
            }
        val document = parsed.document
        assertEquals(source, document.source)
        val nodes = document.children.single().children
        val strong = nodes.single { it.kind == "commonmark.strong" }
        assertEquals("**強調**", document.slice(strong.span))
        val syntax = assertNotNull(parsed.syntaxFor(strong))
        assertSame(syntax, parsed.syntaxFor(strong))
        val other = schema.createDocument(document.toMutable())
        val foreign = other.walk().first { it.node.kind == strong.kind }.node
        assertFailsWith<IllegalArgumentException> { parsed.syntaxFor(foreign) }
        val stamp = nodes.last()
        assertEquals(source.encodeToByteArray().size, stamp.span.end)
        assertEquals(":stamp:", assertIs<Stamp>(stamp.payload).literal)
        val open = syntax.markers.first { it.kind == SyntaxMarkerKind.OPEN }
        assertEquals("**", document.slice(open.spans.single()))
    }

    @Test
    fun rejectsForeignAstAndReusesConsumers() =
        withParser(v1) {
            val document = parse("one\n\ntwo")
            val other = parse("three")
            val custom =
                DocumentSchema(mapOf("app.text" to nodeDefinition<Text>("inline", Children.Leaf, record(Text::value, StringShape, ::Text))))
            val foreign = custom.buildDocument(SourceText("a")) { node("app.text", Span(0, 1), Text("a")) }
            withExtractor {
                val error = assertFailsWith<MarkdownException> { extract(foreign) }.error
                assertEquals(ErrorCode.INVALID_DOCUMENT, error.code)
                assertEquals("$.records[0].kind", error.path)
                assertEquals(document.source, extract(document).messageText)
                assertEquals("three", extract(other).messageText)
            }
            withPlainTextRenderer {
                assertFailsWith<MarkdownException> { render(foreign) }
                assertEquals("one two", render(document))
                assertEquals("three", render(other))
            }
            withPlainTextRenderer(whitespace = WhitespacePolicy.PRESERVE) {
                assertContains(render(document), '\n')
            }
        }
}
