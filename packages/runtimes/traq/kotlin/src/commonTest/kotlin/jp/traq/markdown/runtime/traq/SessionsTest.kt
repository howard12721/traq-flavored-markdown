package jp.traq.markdown.runtime.traq

import jp.traq.markdown.core.*
import jp.traq.markdown.core.schema.*
import jp.traq.markdown.profile.traq.v1
import jp.traq.markdown.runtime.traq.internal.*
import jp.traq.markdown.sdk.*
import jp.traq.markdown.sdk.spi.*
import kotlinx.serialization.json.*
import kotlin.test.*

class SessionsTest {
    @Test
    fun supportsInlineReferenceOperationsAndClosesOnFailure() {
        lateinit var parser: Parser<Traq>
        val failure =
            assertFailsWith<IllegalStateException> {
                withParser(v1) {
                    parser = this
                    val result =
                        parseInline("😀 @alice") {
                            planReferenceEmbedding()
                            unembedReferences()
                        }
                    assertEquals(
                        Span(5, 11),
                        result
                            .requireReferenceEmbeddingPlan()
                            .candidates
                            .first()
                            .span,
                    )
                    assertEquals("😀 @alice", result.requireUnembeddedReferences())
                    error("aborted")
                }
            }
        assertEquals("aborted", failure.message)
        assertFailsWith<IllegalStateException> { parser.parse("") }
    }

    @Test
    fun oversizedOptionsAreRejectedForProjectionsAndConsumers() {
        val origin = Origin("a".repeat(capabilities.limits.inputBytes))

        fun rejectsRequest(block: () -> Unit) {
            val failure = assertFailsWith<MarkdownException> { block() }
            assertEquals(ErrorCode.RESOURCE_LIMIT, failure.error.code)
            assertEquals("input_bytes", failure.error.resource)
        }

        rejectsRequest { withExtractor(origin) { fail("Unexpected extractor") } }
        rejectsRequest { withPlainTextRenderer(origin) { fail("Unexpected renderer") } }

        withParser(v1) {
            rejectsRequest { parse("x") { extract(origin) } }
            rejectsRequest {
                parseInline("x") {
                    ast()
                    plainText(origin)
                }
            }
        }
    }

    @Test
    fun creationErrorsKeepTheirDetails() {
        val failure =
            assertFailsWith<MarkdownException> {
                withParser(v1, configure = { addPlugin("missing") }) { fail("Unexpected parser") }
            }
        assertEquals(ErrorCode.INVALID_REQUEST, failure.error.code)
        assertEquals("$.edits[0]", failure.error.path)
        val origin = "x".repeat(2049)
        val error = assertFailsWith<MarkdownException> { withPlainTextRenderer(Origin(origin)) { fail("Unexpected renderer") } }
        assertEquals("origin_bytes", error.error.resource)
    }

    @Test
    fun releasesNativePointersIfReadingOrBindingFails() {
        val released = mutableListOf<Int>()
        assertFailsWith<IllegalStateException> {
            created(1, { released.add(it) }, { error("copy failed") }) { _, _ -> fail("Unexpected bind") }
        }
        assertFailsWith<IllegalStateException> {
            created(2, { released.add(it) }, { """{"ok":null}""".encodeToByteArray() }) { _, _ -> error("bind failed") }
        }
        assertEquals(listOf(1, 2), released)
    }

    @Test
    fun leavingTheBlockInvalidatesEachSession() {
        val parser = withParser(v1) { this }
        val extractor = withExtractor { this }
        val renderer = withPlainTextRenderer { this }
        val document = withParser(v1) { parse("text") }
        assertFailsWith<IllegalStateException> { parser.parse("") }
        assertFailsWith<IllegalStateException> { parser.parse("") { plainText() } }
        assertFailsWith<IllegalStateException> { parser.parseWithSyntax("") }
        assertFailsWith<IllegalStateException> { parser.parse("\uD800") }
        assertFailsWith<IllegalStateException> { parser.parseInlineWithSyntax("\uD800") }
        assertFailsWith<IllegalStateException> { parser.parse("") { fail("Selection ran after close") } }
        assertFailsWith<IllegalStateException> { extractor.extract(document) }
        assertFailsWith<IllegalStateException> { renderer.render(document) }
    }

    @Test
    fun nestedConsumersCloseWhenTheBlockFails() {
        lateinit var extractor: Extractor
        lateinit var renderer: PlainTextRenderer
        val failure = IllegalArgumentException("aborted")
        val caught =
            assertFailsWith<IllegalArgumentException> {
                withExtractor {
                    extractor = this
                    withPlainTextRenderer {
                        renderer = this
                        throw failure
                    }
                }
            }
        assertSame(failure, caught)
        val document = withParser(v1) { parse("text") }
        assertFailsWith<IllegalStateException> { extractor.extract(document) }
        assertFailsWith<IllegalStateException> { renderer.render(document) }
    }
}
