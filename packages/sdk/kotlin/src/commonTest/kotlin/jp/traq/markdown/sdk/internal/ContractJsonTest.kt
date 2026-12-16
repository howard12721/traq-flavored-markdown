package jp.traq.markdown.sdk.internal

import jp.traq.markdown.sdk.ProtocolException
import jp.traq.markdown.sdk.spi.decodeReply
import kotlin.test.*

class ContractJsonTest {
    @Test
    fun rejectsMalformedReplyEnvelopesBeforeDecoding() {
        for (invalid in listOf(
            """{"ok":1,"ok":2}""",
            """{"ok":1,"\u006fk":2}""",
            """{"ok":"\ud800"}""",
            """{"ok":"\udfff"}""",
            """{"ok":01}""",
            """{"ok":TRUE}""",
            """{"ok":null}{}""",
            "[".repeat(10000) + "]".repeat(10000),
        )) {
            assertFailsWith<ProtocolException>(invalid) { decodeReply(invalid.encodeToByteArray()) }
        }
        val error = assertFailsWith<ProtocolException> { decodeReply(byteArrayOf(0xC0.toByte(), 0x80.toByte())) }
        assertIs<CharacterCodingException>(error.cause)
    }
}
