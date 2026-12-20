package jp.traq.markdown.runtime.traq

import jp.traq.markdown.core.*
import jp.traq.markdown.core.schema.*
import jp.traq.markdown.plugins.commonmark.Text
import jp.traq.markdown.plugins.traq.ReferenceKind
import jp.traq.markdown.profile.traq.v1
import jp.traq.markdown.runtime.traq.internal.*
import jp.traq.markdown.sdk.*
import jp.traq.markdown.sdk.spi.*
import kotlinx.serialization.json.*
import kotlin.test.*

class ProjectionTest {
    @Test
    fun returnsCombinedValuesAfterClosingTheParser() {
        val origin = "https://q.example.test"
        val file = "00000000-0000-0000-0000-000000000001"
        val source = "**Notes**\n\n$origin/files/$file"
        val result =
            withParser(v1) {
                parse(source) {
                    plainText(Origin(origin))
                    extract(Origin(origin))
                    ast()
                }
            }
        assertEquals("Notes [添付ファイル]", result.requirePlainText())
        assertEquals(listOf(file), result.requireExtraction().attachments)
        assertEquals(source, result.requireDocument().source)
        assertSame(result.requireExtraction(), result.requireExtraction())
        assertSame(result.requireDocument(), result.requireDocument())
    }

    @Test
    fun requiredOutputsSurviveCloseAndReportMissingSelections() {
        val all =
            withParser(v1) {
                parseInline("") {
                    ast()
                    extract()
                    plainText()
                    planReferenceEmbedding()
                    unembedReferences()
                }
            }
        assertSame(all.requireDocument(), all.requireDocument())
        assertSame(all.requireExtraction(), all.requireExtraction())
        assertEquals("", all.requirePlainText())
        assertSame(all.requireReferenceEmbeddingPlan(), all.requireReferenceEmbeddingPlan())
        assertEquals("", all.requireUnembeddedReferences())

        val tree = withParser(v1) { parse("x") { ast() } }
        val text = withParser(v1) { parse("x") { plainText() } }

        fun missing(
            selection: String,
            read: () -> Any,
        ) {
            val error = assertFailsWith<IllegalStateException> { read() }
            assertContains(assertNotNull(error.message), selection)
        }

        missing("ast()", text::requireDocument)
        missing("extract()", tree::requireExtraction)
        missing("plainText()", tree::requirePlainText)
        missing("planReferenceEmbedding()", tree::requireReferenceEmbeddingPlan)
        missing("unembedReferences()", tree::requireUnembeddedReferences)
    }

    @Test
    fun selectsOnlyRequestedResultsAndRejectsAmbiguousOptions() =
        withParser(v1) {
            val text = parse("**one**") { plainText() }
            assertEquals("one", text.requirePlainText())
            assertFailsWith<IllegalStateException> { text.requireExtraction() }
            assertFailsWith<IllegalStateException> { text.requireDocument() }
            assertFailsWith<IllegalStateException> { text.requireReferenceEmbeddingPlan() }
            assertFailsWith<IllegalStateException> { text.requireUnembeddedReferences() }
            val tree = parse("two") { ast() }
            assertEquals("two", tree.requireDocument().source)
            val inline = parseInline("two") { ast() }.requireDocument()
            assertIs<Text>(inline.children.single().payload)
            assertFailsWith<IllegalStateException> { tree.requirePlainText() }
            assertFailsWith<IllegalArgumentException> { parse("empty") {} }
            assertFailsWith<IllegalArgumentException> {
                parse("conflict") {
                    plainText()
                    plainText(whitespace = WhitespacePolicy.PRESERVE)
                }
            }
            assertFailsWith<IllegalArgumentException> {
                parse("conflict") {
                    extract(Origin("https://one.test"))
                    extract(Origin("https://two.test"))
                }
            }
            val next = parse("three") { extract() }
            assertEquals("three", next.requireExtraction().messageText)
            assertEquals("one", text.requirePlainText())
        }

    @Test
    fun sharesConsumerOptionsAcrossDocumentsAndProjections() =
        withParser(v1) {
            val origin = "https://q.example.test"
            val file = "00000000-0000-0000-0000-000000000001"
            val source = "first\n\n$origin/files/$file"
            val document = parse(source)
            val text = withPlainTextRenderer(Origin(origin), WhitespacePolicy.PRESERVE) { render(document) }
            val info = withExtractor(Origin(origin)) { extract(document) }
            assertContains(text, '\n')
            assertEquals(listOf(file), info.attachments)

            val result =
                parse(source) {
                    extract(Origin(origin))
                    plainText(Origin(origin), WhitespacePolicy.PRESERVE)
                }
            assertEquals(text, result.requirePlainText())
            assertEquals(info, result.requireExtraction())
        }

    @Test
    fun projectionsMatchIndependentConsumersAndPreserveJobOrder() =
        withParser(v1) {
            val id = "00000000-0000-0000-0000-000000000001"
            val file = "00000000-0000-0000-0000-000000000002"
            val origin = "https://q.example.test"
            val source = """**!{"type":"user","id":"$id","raw":"@alice"}** $origin/files/$file"""
            val result =
                parse(source) {
                    plainText(Origin(origin))
                    ast()
                    extract(Origin(origin))
                    planReferenceEmbedding()
                    unembedReferences()
                    plainText(Origin(origin))
                }
            assertEquals("@alice [添付ファイル]", result.requirePlainText())
            assertEquals(listOf(id), result.requireExtraction().references.mentions)
            assertEquals(listOf(file), result.requireExtraction().attachments)
            assertTrue(result.requireReferenceEmbeddingPlan().candidates.isEmpty())
            assertEquals("**@alice** $origin/files/$file", result.requireUnembeddedReferences())
            assertEquals(result.requireExtraction(), withExtractor(Origin(origin)) { extract(result.requireDocument()) })
            assertEquals(result.requirePlainText(), withPlainTextRenderer(Origin(origin)) { render(result.requireDocument()) })
        }

    @Test
    fun projectsWithoutAstAndPlansAtByteOffsets() =
        withParser(v1) {
            val result = parseInline("😀 @alice") { planReferenceEmbedding() }
            val candidates = result.requireReferenceEmbeddingPlan().candidates
            assertEquals(listOf(ReferenceKind.USER, ReferenceKind.GROUP), candidates.map { it.kind })
            for (candidate in candidates) {
                assertEquals(Span(5, 11), candidate.span)
                assertEquals("@alice", candidate.raw)
            }
        }

    @Test
    fun singleOutputsMatchBatchResultsForBothModes() =
        withParser(v1) {
            val source = "**Hi** @alice"
            val origin = "https://q.example.test"
            val outputs: ParseScope.() -> Unit = {
                plainText(Origin(origin), WhitespacePolicy.PRESERVE)
                extract(Origin(origin))
                planReferenceEmbedding()
                unembedReferences()
            }

            for (mode in ParseMode.entries) {
                val run: (ParseScope.() -> Unit) -> ParseResult = { select ->
                    when (mode) {
                        ParseMode.DOCUMENT -> parse(source, select)
                        ParseMode.INLINE -> parseInline(source, select)
                    }
                }
                val batch = run(outputs)
                assertEquals(batch.requirePlainText(), run { plainText(Origin(origin), WhitespacePolicy.PRESERVE) }.requirePlainText())
                assertEquals(batch.requireExtraction(), run { extract(Origin(origin)) }.requireExtraction())
                assertEquals(batch.requireReferenceEmbeddingPlan(), run { planReferenceEmbedding() }.requireReferenceEmbeddingPlan())
                assertEquals(batch.requireUnembeddedReferences(), run { unembedReferences() }.requireUnembeddedReferences())
            }
            assertEquals("", parse("") { plainText() }.requirePlainText())
        }
}
