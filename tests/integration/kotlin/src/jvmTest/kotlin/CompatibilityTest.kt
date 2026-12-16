import jp.traq.markdown.core.Node
import jp.traq.markdown.core.SourceEdit
import jp.traq.markdown.core.SourceText
import jp.traq.markdown.core.Span
import jp.traq.markdown.core.ValidationError
import jp.traq.markdown.plugins.traq.Reference
import jp.traq.markdown.profile.traq.schema
import jp.traq.markdown.profile.traq.v1
import jp.traq.markdown.runtime.traq.Origin
import jp.traq.markdown.runtime.traq.Traq
import jp.traq.markdown.runtime.traq.capabilities
import jp.traq.markdown.runtime.traq.parse
import jp.traq.markdown.runtime.traq.parseInline
import jp.traq.markdown.runtime.traq.withParser
import jp.traq.markdown.runtime.traq.withPlainTextRenderer
import jp.traq.markdown.sdk.Parser
import jp.traq.markdown.sdk.SyntaxMarkerKind
import kotlinx.serialization.json.*
import kotlin.test.*

class CompatibilityTest {
    private fun cases(name: String): List<JsonObject> {
        val file = requireNotNull(javaClass.getResource("/$name.json"))
        return Json.parseToJsonElement(file.readText()).jsonArray.map { it.jsonObject }
    }

    private fun JsonObject.string(key: String) = getValue(key).jsonPrimitive.content

    @Test
    fun selectsOutputsWithoutRuntimeOptIn() {
        fun source(parser: Parser<*>) = parser.parseInline("**hello**").source

        fun preview(parser: Parser<Traq>) =
            parser.parseInline(source(parser)) {
                ast()
                plainText()
            }

        val result = withParser(v1) { preview(this) }
        assertEquals("**hello**", result.requireDocument().source)
        assertEquals("hello", result.requirePlainText())
        assertFailsWith<IllegalStateException> { result.requireExtraction() }
        val origin = Origin("https://q.example.test")
        val preview: Pair<String, List<String>> =
            withParser(v1) {
                val outputs =
                    parse("**hello**") {
                        plainText(origin)
                        extract(origin)
                    }
                outputs.requirePlainText() to outputs.requireExtraction().attachments
            }
        assertEquals("hello" to emptyList<String>(), preview)
        withParser(v1) {
            assertEquals("hello", parse("**hello**") { plainText() }.requirePlainText())
            val text = SourceText("😀 @alice")
            val candidate = parseInline(text.text) { planReferenceEmbedding() }.requireReferenceEmbeddingPlan().candidates.first()
            assertEquals("@alice", text.slice(candidate.span))
            val reference = Reference("00000000-0000-0000-0000-000000000001", candidate.name, candidate.kind)
            assertEquals(candidate.kind, reference.type)
        }
    }

    @Test
    fun navigatesSyntaxThroughThePublicApi() {
        val source = "**hello** ![alt][asset]\n\n[asset]: https://example.com/image.png"
        assertTrue(capabilities.catalog.plugins.isNotEmpty())
        assertTrue(capabilities.limits.document.sourceBytes >= source.length)
        val parsed = withParser(v1) { parseWithSyntax(source) }
        val document = parsed.document
        val paragraph = document.children.first()
        val strong = paragraph.children.first()
        assertSame(paragraph, document.parentOf(strong))
        assertSame(paragraph.children[1], document.nextSiblingOf(strong))
        val syntax = assertNotNull(parsed.syntaxFor(strong))
        assertEquals(SyntaxMarkerKind.OPEN, syntax.markers.first().kind)
        assertEquals(SyntaxMarkerKind.DEFINITION, parsed.detachedMarkers.first().kind)
    }

    @Test
    fun sourceSpans() {
        fun JsonObject.span() = Span(getValue("start").jsonPrimitive.int, getValue("end").jsonPrimitive.int)
        for (case in cases("source-spans")) {
            val source = SourceText(case.string("source"))
            for (slice in case.getValue("slices").jsonArray) {
                assertEquals(slice.jsonObject.string("text"), source.slice(slice.jsonObject.span()))
            }
            for (invalid in case.getValue("invalidSpans").jsonArray) {
                assertFailsWith<ValidationError> { source.slice(invalid.jsonObject.span()) }
            }
            val edits =
                case.getValue("edits").jsonArray.map {
                    SourceEdit(it.jsonObject.span(), it.jsonObject.string("text"))
                }
            assertEquals(case.string("expected"), source.replace(edits), case.string("name"))
        }
    }

    private fun checkTree(
        expected: JsonObject,
        children: List<Node>,
        source: String,
    ) {
        val nodes = expected["children"]?.jsonArray.orEmpty()
        assertEquals(nodes.size, children.size, source)
        for ((index, child) in children.withIndex()) {
            val row = nodes[index].jsonObject
            val span = row.getValue("span").jsonObject
            assertEquals(row.string("kind"), child.kind, source)
            assertEquals(Span(span.getValue("start").jsonPrimitive.int, span.getValue("end").jsonPrimitive.int), child.span, source)
            checkTree(row, child.children, source)
        }
    }

    @Test
    fun blockAndInlineTrees() =
        withParser(v1) {
            val fixtures = cases("traq/traq-v1-commonmark") + cases("traq/traq-v1-extensions")
            assertEquals(673, fixtures.size)
            for (case in fixtures) {
                val expected = case.getValue("expected").jsonObject
                for (mode in listOf("block", "inline")) {
                    val tree =
                        expected
                            .getValue(mode)
                            .jsonObject
                            .getValue("Ok")
                            .jsonObject
                    val source = tree.string("source")
                    val document = if (mode == "block") parse(source) else parseInline(source)
                    checkTree(tree, document.children, "$mode of $source")
                    val rebuilt = schema.createDocument(document.toMutable())
                    checkTree(tree, rebuilt.children, "Rebuilt $mode of $source")
                    assertEquals(document.walk().map { it.node.payload }.toList(), rebuilt.walk().map { it.node.payload }.toList(), source)
                }
            }
        }

    @Test
    fun plainTextFromOwnedDocuments() =
        withParser(v1) {
            val parser = this
            withPlainTextRenderer(origin = Origin("https://q.example.test")) {
                val fixtures = cases("traq/processing-plain-text")
                assertEquals(787, fixtures.size)
                for (case in fixtures) {
                    val document = parser.parse(case.string("source"))
                    assertEquals(case.string("plainText"), render(document), case.string("name"))
                }
            }
        }
}
