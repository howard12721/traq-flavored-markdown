package jp.traq.markdown.sdk

import jp.traq.markdown.sdk.spi.*
import kotlin.test.*

class ParserLifetimeTest {
    private val unexpected: TestCall = { _, _ -> error("Unexpected backend call") }

    @Test
    fun configurationFailurePreventsOpeningTheBackend() {
        val failure = IllegalArgumentException("bad grammar")
        assertSame(
            failure,
            assertFailsWith<IllegalArgumentException> {
                testBinding.withParser(open = {
                    testBinding.encodeGrammar(GrammarRecipe.Empty) { throw failure }
                    fail("Unexpected open")
                }) {}
            },
        )
    }

    @Test
    fun reusesOneConfiguredSessionAcrossMessagesAndParseModes() {
        var opens = 0
        var closes = 0
        var configurations = 0
        val call: TestCall = { _, _ -> emptyFrame() }
        testBinding.withParser(
            open = {
                val configuration =
                    testBinding.encodeGrammar(GrammarRecipe.Empty) {
                        configurations++
                        addPlugin("test")
                    }
                assertContains(configuration.decodeToString(), "test")
                opens++
                TestBackend(call) { closes++ }
            },
        ) {
            assertEquals("one", parse("one").source)
            assertEquals("two", parse("two").source)
            assertEquals("three", parseInline("three").source)
            assertEquals(1, configurations)
            assertEquals(1, opens)
            assertEquals(0, closes)
        }
        assertEquals(1, closes)
    }

    @Test
    fun explicitBackendSessionReleasesOnceAndInvalidatesItsParser() {
        var closes = 0
        val session = testBinding.openParser { TestBackend({ _, _ -> emptyFrame() }) { closes++ } }
        val borrowed = session.value
        session.use { assertEquals("text", borrowed.parse("text").source) }
        session.close()
        assertEquals(1, closes)
        assertFailsWith<IllegalStateException> { borrowed.parse("late") }
    }

    @Test
    fun releasesOnNonLocalReturnAndFailure() {
        var releases = 0
        val open: () -> ParserBackend = {
            TestBackend(unexpected) { releases++ }
        }

        fun escape(): Parser<TestRuntime> {
            testBinding.withParser(open = open) { return this }
        }

        val escaped = escape()
        assertEquals(1, releases)
        assertFailsWith<IllegalStateException> { escaped.parse("") }
        assertFailsWith<IllegalStateException> { testBinding.call(escaped, byteArrayOf()) { _, _ -> fail("Unexpected call after close") } }
        val failure = IllegalArgumentException("aborted")
        assertSame(
            failure,
            assertFailsWith<IllegalArgumentException> { testBinding.withParser(open = open) { throw failure } },
        )
        assertEquals(2, releases)
    }
}
