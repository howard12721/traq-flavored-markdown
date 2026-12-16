// Generated from the binary document contract. Do not edit.
package jp.traq.markdown.sdk.internal

import jp.traq.markdown.sdk.SyntaxMarkerKind

internal const val MAGIC = 1112360532
internal const val ROOT = 65535
internal const val EXTERNAL_SOURCE = -1
internal const val SOURCE_TEXT = 1
internal val markers = listOf(
    SyntaxMarkerKind.OPEN,
    SyntaxMarkerKind.CLOSE,
    SyntaxMarkerKind.PREFIX,
    SyntaxMarkerKind.INFO,
    SyntaxMarkerKind.SEPARATOR,
    SyntaxMarkerKind.DEFINITION,
)

internal object Header {
    const val SIZE = 24
    val magic = FrameField(0, 4)
    val count = FrameField(4, 4)
    val payload = FrameField(8, 4)
    val syntax = FrameField(12, 4)
    val source = FrameField(16, 4)
    val results = FrameField(20, 4)
}

internal object Record {
    const val SIZE = 20
    val kind = FrameField(0, 2)
    val parent = FrameField(2, 2)
    val end = FrameField(4, 2)
    val flags = FrameField(6, 2)
    val startByte = FrameField(8, 4)
    val endByte = FrameField(12, 4)
    val offset = FrameField(16, 4)
}
