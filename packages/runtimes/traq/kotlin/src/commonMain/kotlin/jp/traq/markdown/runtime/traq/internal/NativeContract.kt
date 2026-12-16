package jp.traq.markdown.runtime.traq.internal

import jp.traq.markdown.core.DocumentLimits
import jp.traq.markdown.core.documentLimits
import jp.traq.markdown.runtime.traq.CONTRACT_ID
import jp.traq.markdown.sdk.GrammarCatalog
import jp.traq.markdown.sdk.spi.decodeProtocol
import jp.traq.markdown.sdk.spi.decodeReply
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.decodeFromJsonElement

/** Metadata returned by the traQ native C ABI. */
@Serializable
internal data class NativeContract(
    val contractId: String,
    val layout: JsonArray,
    val catalog: GrammarCatalog,
    val limits: Limits,
) {
    @Serializable
    data class Limits(
        val inputBytes: Int,
        val outputBytes: Int,
        val document: Bounds,
    )

    @Serializable
    data class Bounds(
        val sourceBytes: Int,
        val payloadBytes: Int,
        val nodes: Int,
        val depth: Int,
    ) {
        fun toDocumentLimits() = DocumentLimits(sourceBytes, payloadBytes, nodes, depth)
    }
}

internal fun decodeContract(bytes: ByteArray): NativeContract =
    decodeProtocol("native contract") {
        val contract = Json.decodeFromJsonElement<NativeContract>(decodeReply(bytes))
        check(contract.contractId == CONTRACT_ID) { "Incompatible native wire contract" }
        check(contract.limits.document.toDocumentLimits() == documentLimits) { "Incompatible document limits" }
        contract
    }
