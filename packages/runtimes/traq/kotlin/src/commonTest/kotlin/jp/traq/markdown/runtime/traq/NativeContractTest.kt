package jp.traq.markdown.runtime.traq

import jp.traq.markdown.core.*
import jp.traq.markdown.core.schema.*
import jp.traq.markdown.profile.traq.v1
import jp.traq.markdown.runtime.traq.internal.*
import jp.traq.markdown.sdk.*
import jp.traq.markdown.sdk.spi.*
import kotlinx.serialization.json.*
import kotlin.test.*

class NativeContractTest {
    @Test
    fun reportsCapabilitiesAndRecoversFromLimits() {
        val metadata = capabilities
        assertEquals(CONTRACT_ID, Native.contract.contractId)
        assertTrue(metadata.catalog.plugins.isNotEmpty())
        val limit = metadata.limits.document.sourceBytes

        withParser(v1) {
            for (source in listOf("a".repeat(limit + 1), "日".repeat(limit / 3 + 1), "\u0000".repeat(200_000))) {
                val failures =
                    listOf(
                        assertFailsWith<MarkdownException> { parse(source) },
                        assertFailsWith<MarkdownException> { parseInlineWithSyntax(source) },
                        assertFailsWith<MarkdownException> { parse(source) { plainText() } },
                    )

                for (failure in failures) {
                    assertEquals(ErrorCode.RESOURCE_LIMIT, failure.error.code)
                    assertEquals("source_bytes", failure.error.resource)
                }
            }

            assertTrue(parse("").children.isEmpty())
            assertEquals("", parseInline("").source)
        }
    }

    @Test
    fun rejectsIncompatibleContracts() {
        fun reply(contract: NativeContract) = """{"ok":${Json.encodeToString(contract)}}""".encodeToByteArray()
        val limits =
            Native.contract.limits.copy(
                document =
                    Native.contract.limits.document
                        .copy(depth = documentLimits.depth + 1),
            )
        assertFailsWith<ProtocolException> { checkAbi(false) }
        assertFailsWith<ProtocolException> { decodeContract(reply(Native.contract.copy(contractId = "wrong"))) }
        assertFailsWith<ProtocolException> { decodeContract(reply(Native.contract.copy(limits = limits))) }
    }

    @Test
    fun invalidUnicodeHasTheSameErrorAcrossParseModes() =
        withParser(v1) {
            val bad = "\uD800"
            for (failure in listOf(
                assertFailsWith<ValidationError> { parse(bad) },
                assertFailsWith<ValidationError> { parseInlineWithSyntax(bad) },
                assertFailsWith<ValidationError> { parse(bad) { plainText() } },
            )) {
                assertEquals(ValidationError.Code.INVALID_UTF8, failure.code)
                assertEquals("$.source", failure.path)
            }
            assertEquals("$.origin", assertFailsWith<ValidationError> { parse("ok") { plainText(Origin(bad)) } }.path)
            assertEquals("ok", parse("ok").source)
        }
}
