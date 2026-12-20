package jp.traq.markdown.runtime.traq

import jp.traq.markdown.core.*
import jp.traq.markdown.core.schema.*
import jp.traq.markdown.runtime.traq.internal.*
import jp.traq.markdown.sdk.*
import jp.traq.markdown.sdk.spi.*
import kotlinx.serialization.json.*
import kotlin.test.*

class ProjectionCodecTest {
    @Test
    fun batchesSelectedOutputsOnceWithoutRequestingAnAst() {
        var calls = 0
        val unexpected: ParserCall = { _, _ -> error("Unexpected standalone parse") }
        val session =
            NativeParser(unexpected, unexpected, { bytes, mode ->
                calls++
                assertEquals(ParseMode.DOCUMENT, mode)
                val request = Json.parseToJsonElement(bytes.decodeToString()).jsonObject
                assertFalse(request.getValue("ast").jsonPrimitive.boolean)
                val jobs = request.getValue("jobs").jsonArray
                assertEquals(
                    listOf("extract", "plainText"),
                    jobs.map {
                        it.jsonObject
                            .getValue("kind")
                            .jsonPrimitive.content
                    },
                )
                val info = Extraction(emptyList(), emptyList(), "hello", References(emptyList(), emptyList(), emptyList(), emptyList()))
                """{"ok":{"results":[${Json.encodeToString(info)},"hello"]}}""".encodeToByteArray()
            }) {}
        val result =
            Native.binding.withParser(open = { session }) {
                parse("hello") {
                    extract()
                    plainText()
                    extract()
                    assertEquals(0, calls)
                }
            }
        assertEquals("hello", result.requireExtraction().messageText)
        assertEquals("hello", result.requirePlainText())
        assertSame(result.requireExtraction(), result.requireExtraction())
        assertEquals(1, calls)
    }

    @Test
    fun rejectsUnexpectedDocumentOrResultCount() {
        val unexpected: ParserCall = { _, _ -> error("Unexpected standalone parse") }
        for (reply in listOf(
            """{"results":[]}""",
            """{"results":["hello"],"document":{"source":"","children":[]}}""",
            """{"results":["hello"],"extra":true}""",
            """{"results":null}""",
            """{"results":[{}]}""",
            """{}""",
        )) {
            val call: ParserCall = { _, _ -> """{"ok":$reply}""".encodeToByteArray() }
            Native.binding.withParser(open = { NativeParser(unexpected, unexpected, call) {} }) {
                assertFailsWith<ProtocolException> { parse("hello") { plainText() } }
            }
        }
    }

    @Test
    fun measuresProjectionSourceBeforeJsonEscaping() {
        val limit = documentLimits.sourceBytes
        val source = "😀".repeat(limit / 4 - 1) + "é\nx"
        val jobs = listOf(Projection.UnembedReferences)

        val request = encodeProjections(source, false, jobs)
        val fields = Json.parseToJsonElement(request.decodeToString()).jsonObject
        assertEquals(source, fields.getValue("source").jsonPrimitive.content)

        val failure = assertFailsWith<MarkdownException> { encodeProjections(source + "x", false, jobs) }
        assertEquals("source_bytes", failure.error.resource)
    }

    @Test
    fun rejectsCandidateOffsetsInsideAMultibyteCharacter() {
        val reply = """{"ok":{"results":[{"candidates":[{"start":1,"end":3,"kind":"user","name":"a","raw":"@a"}]}]}}"""
        assertFailsWith<ProtocolException> {
            decodeProjections(reply.encodeToByteArray(), null, listOf(Projection.PlanReferenceEmbedding), "日")
        }
    }

    @Test
    fun failedSelectionSkipsTheBackendAndKeepsTheParserUsable() {
        var calls = 0
        val unexpected: ParserCall = { _, _ -> error("Unexpected standalone parse") }
        val backend =
            NativeParser(unexpected, unexpected, { _, mode ->
                assertEquals(ParseMode.INLINE, mode)
                calls++
                """{"ok":{"results":["one","two"]}}""".encodeToByteArray()
            }) {}
        Native.binding.withParser(open = { backend }) {
            val failure = IllegalArgumentException("aborted")
            assertSame(
                failure,
                assertFailsWith<IllegalArgumentException> {
                    parseInline("source") {
                        plainText()
                        throw failure
                    }
                },
            )
            assertEquals(0, calls)
            val result =
                parseInline("source") {
                    plainText()
                    unembedReferences()
                    plainText()
                }
            assertEquals("one", result.requirePlainText())
            assertEquals("two", result.requireUnembeddedReferences())
            assertEquals(1, calls)
        }
    }
}
