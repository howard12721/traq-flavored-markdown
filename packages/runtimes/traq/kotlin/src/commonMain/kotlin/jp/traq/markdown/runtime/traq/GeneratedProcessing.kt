// Generated from Rust contracts. Do not edit.
package jp.traq.markdown.runtime.traq

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class Extraction(
    val attachments: kotlin.collections.List<String>,
    val citations: kotlin.collections.List<String>,
    val messageText: String,
    val references: References,
)

@Serializable
data class EmbeddedInfo(
    val id: String,
    val raw: String,
    val type: EmbeddedKind,
)

@Serializable
enum class EmbeddedKind {
    @SerialName("user") USER,
    @SerialName("group") GROUP,
    @SerialName("channel") CHANNEL,
    @SerialName("file") FILE,
    @SerialName("message") MESSAGE,
}

@Serializable
data class References(
    val channelLinks: kotlin.collections.List<String>,
    val embeddings: kotlin.collections.List<EmbeddedInfo>,
    val groupMentions: kotlin.collections.List<String>,
    val mentions: kotlin.collections.List<String>,
)

@Serializable
internal data class ExtractorOptions(
    val origin: String = "",
)

@Serializable
internal data class PlainTextOptions(
    val origin: String = "",
    val whitespace: WhitespacePolicy = WhitespacePolicy.COLLAPSE,
)

@Serializable
enum class WhitespacePolicy {
    @SerialName("preserve") PRESERVE,
    @SerialName("collapse") COLLAPSE,
}

@Serializable
internal data class WireReferenceEmbeddingPlan(
    val candidates: kotlin.collections.List<WireReferenceEmbeddingCandidate>,
)

@Serializable
internal data class WireReferenceEmbeddingCandidate(
    val end: Long,
    val kind: WireReferenceKind,
    val name: String,
    val raw: String,
    val start: Long,
) {
    init {
        require(end >= 0 && end <= 4294967295)
        require(start >= 0 && start <= 4294967295)
    }
}

@Serializable
internal enum class WireReferenceKind {
    @SerialName("user") USER,
    @SerialName("group") GROUP,
    @SerialName("channel") CHANNEL,
}
