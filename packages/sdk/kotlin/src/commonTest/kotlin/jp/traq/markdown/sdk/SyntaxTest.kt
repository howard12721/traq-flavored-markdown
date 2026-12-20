package jp.traq.markdown.sdk

import jp.traq.markdown.sdk.spi.*
import kotlin.test.*

class SyntaxTest {
    @Test
    fun protectsDecodedMarkersAndTheirSpans() {
        val marker = byteArrayOf(1, 0, 1, 0, 3)
        val call: TestCall = { _, _ -> emptyFrame(syntax = marker) }
        val parsed = testBinding.withParser(open = { TestBackend(call) }) { parseWithSyntax("日") }

        val markers = parsed.detachedMarkers
        val spans = markers.single().spans

        for (list in listOf(markers, spans)) {
            if (list is MutableList<*>) {
                assertFailsWith<UnsupportedOperationException> { list.clear() }
            }
        }

        val markerSpans = parsed.detachedMarkers.single().spans
        assertEquals("日", parsed.document.slice(markerSpans.single()))
    }

    @Test
    fun rejectsBrokenMarkerSpansAndPrefixMetadata() {
        for (marker in listOf(
            byteArrayOf(1, 0, 1, 1, 3), // Span splits the first UTF-8 character.
            byteArrayOf(1, 2, 0), // Missing prefix metadata.
            byteArrayOf(1, 2, 0, 17, 1, 32), // Too many columns.
            byteArrayOf(1, 2, 0, 1, 13) + "あいうえ!".encodeToByteArray(), // Prefix exceeds 12 UTF-8 bytes.
            byteArrayOf(1, 6, 0), // Unknown tag.
            byteArrayOf(0, 1), // Trailing data.
        )) {
            val call: TestCall = { _, _ -> emptyFrame(syntax = marker) }
            testBinding.withParser(open = { TestBackend(call) }) {
                assertFailsWith<ProtocolException> { parseWithSyntax("日") }
            }
        }
        assertFailsWith<ProtocolException> { checkedSpan(0, 4294967295) }
        assertFailsWith<ProtocolException> { checkedSpan(2, 1) }
    }
}
