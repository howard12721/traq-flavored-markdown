package jp.traq.markdown.sdk.spi

import jp.traq.markdown.core.Document
import jp.traq.markdown.core.DocumentSchema
import jp.traq.markdown.sdk.ParsedSyntax
import jp.traq.markdown.sdk.internal.*
import kotlinx.serialization.json.JsonArray

/** TFMB operations bound to one schema and wire layout, independent of any open handle. */
@RuntimeImplementationApi
class DocumentCodec internal constructor(
    schema: DocumentSchema,
    layout: JsonArray,
    inputLimit: Int,
    outputLimit: Int,
    sourceTextKind: String?,
) {
    private val binary = BinaryLayout(layout, inputLimit, outputLimit, schema, sourceTextKind)

    fun encode(document: Document): ByteArray = binary.writeFrame(document)

    internal fun decode(
        bytes: ByteArray,
        source: String,
    ): Document = binary.readFrame(bytes, source, FrameType.DOCUMENT).document

    internal fun decodeSyntax(
        bytes: ByteArray,
        source: String,
    ): ParsedSyntax {
        val frame = binary.readFrame(bytes, source, FrameType.SYNTAX)
        return ParsedSyntax(frame.document, checkNotNull(frame.syntax))
    }

    /** Decode a document followed by an opaque, nonempty runtime section. */
    fun decodeExtended(
        bytes: ByteArray,
        source: String,
    ): ExtendedDocument {
        val frame = binary.readFrame(bytes, source, FrameType.EXTENDED)
        return ExtendedDocument(frame.document, checkNotNull(frame.extension))
    }
}

@RuntimeImplementationApi
class ExtendedDocument internal constructor(
    val document: Document,
    val extension: ByteArray,
)
