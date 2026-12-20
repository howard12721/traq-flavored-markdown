package jp.traq.markdown.sdk.spi

import jp.traq.markdown.core.*
import jp.traq.markdown.core.schema.*
import jp.traq.markdown.sdk.*
import kotlinx.serialization.json.*
import kotlin.test.*

/** A host with its own schema and no platform library or traQ plugins. */
class RuntimeBindingTest {
    private data class Word(
        val value: String,
    ) : Payload

    private val schema =
        DocumentSchema(mapOf("word" to nodeDefinition<Word>("inline", Children.Leaf, record(Word::value, StringShape, ::Word))))
    private val shape = """{"object":[["value","string"]]}"""
    private val binding =
        RuntimeBinding<TestRuntime, ParserBackend>(
            schema,
            Json.parseToJsonElement("""[["word",$shape]]""").jsonArray,
            1024,
            1024,
        )

    private fun document(text: String) =
        schema.buildDocument(SourceText(text)) {
            node("word", Span(0, text.encodeToByteArray().size), Word(text))
        }

    @Test
    fun parserOnlyBackendOwnsOneScopeAndSupportsCustomPayloads() {
        var closes = 0
        val backend =
            object : ParserBackend {
                override fun parse(
                    source: ByteArray,
                    mode: ParseMode,
                ): ByteArray {
                    assertEquals(ParseMode.INLINE, mode)
                    return binding.codec.encode(document(source.decodeToString()))
                }

                override fun parseWithSyntax(
                    source: ByteArray,
                    mode: ParseMode,
                ): ByteArray = fail("Unexpected syntax call")

                override fun close() {
                    closes++
                }
            }
        val parsed =
            binding.withParser(open = { backend }) {
                parseInline("日本語")
            }
        assertEquals(1, closes)
        assertEquals(Word("日本語"), parsed.children.single().payload)
    }

    @Test
    fun runsCustomOperationsOnTheOpenBackend() {
        val binding = RuntimeBinding<TestRuntime, TestBackend>(schema, JsonArray(emptyList()), 1024, 1024)
        val backend = TestBackend({ _, _ -> fail("Unexpected parse") })
        val bytes = byteArrayOf(0, -1, 42)
        binding.withParser(open = { backend }) {
            val reply =
                binding.call(this, bytes) { actual, request ->
                    assertSame<TestBackend>(backend, actual)
                    request
                }
            assertContentEquals(bytes, reply)
        }
    }

    @Test
    fun customCallsCheckBothLimitsAtTheBackendBoundary() {
        val small = RuntimeBinding<TestRuntime, ParserBackend>(schema, JsonArray(emptyList()), 2, 3)
        val backend = TestBackend({ _, _ -> fail("Unexpected parse") })

        small.withParser({ backend }) {
            val failure =
                assertFailsWith<MarkdownException> {
                    small.call(this, ByteArray(3)) { _, _ -> fail("Oversized request reached backend") }
                }

            assertEquals(ErrorCode.RESOURCE_LIMIT, failure.error.code)
            assertEquals("input_bytes", failure.error.resource)
            assertEquals(3, small.call(this, ByteArray(2)) { _, _ -> ByteArray(3) }.size)

            assertFailsWith<ProtocolException> {
                small.call(this, ByteArray(2)) { _, _ -> ByteArray(4) }
            }
        }
    }

    @Test
    fun consumerChecksReplySizeBeforeDecoding() {
        val original = document("a")
        var reply = ByteArray(1024)
        val backend =
            object : DocumentBackend {
                override fun consume(document: ByteArray) = reply

                override fun close() = Unit
            }

        binding.withConsumer({ backend }) { consumer ->
            assertSame(reply, consumer.consume(original))

            reply = ByteArray(1025)
            assertFailsWith<ProtocolException> { consumer.consume(original) }
        }
    }

    @Test
    fun rejectsCallsFromAnotherBindingOfTheSameRuntime() {
        testBinding.withParser(open = { TestBackend({ _, _ -> fail("Unexpected backend call") }) }) {
            assertFailsWith<IllegalArgumentException> {
                binding.call(this, byteArrayOf()) { _, _ -> fail("Unexpected operation on another binding") }
            }
        }
    }

    @Test
    fun consumerClosesAfterErrorsAndRejectsCallsOutsideScope() {
        val original = document("a")
        var closes = 0
        val backend =
            object : DocumentBackend {
                override fun consume(document: ByteArray): ByteArray {
                    assertContentEquals(binding.codec.encode(original), document)
                    return """{"error":{"code":"invalid_request","message":"failed"}}""".encodeToByteArray()
                }

                override fun close() {
                    closes++
                }
            }
        lateinit var escaped: DocumentConsumer
        assertFailsWith<MarkdownException> {
            binding.withConsumer({ backend }) {
                escaped = it
                decodeReply(it.consume(original))
            }
        }
        assertEquals(1, closes)
        assertFailsWith<IllegalStateException> { escaped.consume(original) }
    }
}
