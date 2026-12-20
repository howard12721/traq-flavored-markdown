package jp.traq.markdown.runtime.traq.internal

import jp.traq.markdown.core.SourceText
import jp.traq.markdown.plugins.traq.ReferenceKind
import jp.traq.markdown.runtime.traq.*
import jp.traq.markdown.sdk.Parser
import jp.traq.markdown.sdk.spi.ParseMode
import jp.traq.markdown.sdk.spi.checkedSpan
import kotlinx.serialization.json.*

/** The wire kind is also the key for deduplicating requests. */
internal sealed class Projection(
    val kind: String,
) {
    protected open fun options(): JsonElement? = null

    fun encode() =
        buildJsonObject {
            put("kind", kind)
            options()?.let { put("options", it) }
        }

    data class Extract(
        val options: ExtractorOptions,
    ) : Projection("extract") {
        override fun options() = Json.encodeToJsonElement(options)

        fun decode(value: JsonElement) = Json.decodeFromJsonElement<Extraction>(value)
    }

    data class PlainText(
        val options: PlainTextOptions,
    ) : Projection("plainText") {
        override fun options() = Json.encodeToJsonElement(options)

        fun decode(value: JsonElement) = Json.decodeFromJsonElement<String>(value)
    }

    data object PlanReferenceEmbedding : Projection("planReferenceEmbedding") {
        fun decode(
            value: JsonElement,
            source: SourceText,
        ): ReferenceEmbeddingPlan {
            val wire = Json.decodeFromJsonElement<WireReferenceEmbeddingPlan>(value)
            return ReferenceEmbeddingPlan(
                wire.candidates.map {
                    val span = checkedSpan(it.start, it.end)
                    check(span in source) { "Invalid reference candidate span" }
                    ReferenceEmbeddingCandidate(span, it.kind.toReferenceKind(), it.name, it.raw)
                },
            )
        }
    }

    data object UnembedReferences : Projection("unembedReferences") {
        fun decode(value: JsonElement) = Json.decodeFromJsonElement<String>(value)
    }
}

internal fun project(
    parser: Parser<Traq>,
    source: String,
    mode: ParseMode,
    includeDocument: Boolean,
    jobs: List<Projection>,
): ParseResult {
    if (jobs.isEmpty()) {
        require(includeDocument) { "Select at least one output" }
        val document =
            when (mode) {
                ParseMode.DOCUMENT -> parser.parse(source)
                ParseMode.INLINE -> parser.parseInline(source)
            }
        return ParseResult(document)
    }

    val request = encodeProjections(source, includeDocument, jobs)
    val binding = Native.binding
    val bytes = binding.call(parser, request) { backend, bytes -> backend.project(bytes, mode) }
    val frame = if (includeDocument) binding.codec.decodeExtended(bytes, source) else null
    return decodeProjections(frame?.extension ?: bytes, frame?.document, jobs, source)
}

private fun WireReferenceKind.toReferenceKind(): ReferenceKind =
    when (this) {
        WireReferenceKind.USER -> ReferenceKind.USER
        WireReferenceKind.GROUP -> ReferenceKind.GROUP
        WireReferenceKind.CHANNEL -> ReferenceKind.CHANNEL
    }
