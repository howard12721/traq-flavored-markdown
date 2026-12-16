package jp.traq.markdown.sdk

import jp.traq.markdown.core.Span
import jp.traq.markdown.sdk.spi.checkedSpan
import kotlinx.serialization.KSerializer
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder

/** Keep Core independent of serialization and preserve the original JSON representation. */
internal object SpanSerializer : KSerializer<Span> {
    private val wire = WireErrorSpan.serializer()
    override val descriptor = wire.descriptor

    override fun deserialize(decoder: Decoder): Span {
        val range = wire.deserialize(decoder)
        return checkedSpan(range.start, range.end)
    }

    override fun serialize(
        encoder: Encoder,
        value: Span,
    ) = wire.serialize(encoder, WireErrorSpan(start = value.start.toLong(), end = value.end.toLong()))
}
