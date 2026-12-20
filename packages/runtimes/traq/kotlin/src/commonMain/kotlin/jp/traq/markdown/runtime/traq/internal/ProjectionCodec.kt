package jp.traq.markdown.runtime.traq.internal

import jp.traq.markdown.core.Document
import jp.traq.markdown.core.SourceText
import jp.traq.markdown.runtime.traq.*
import jp.traq.markdown.sdk.spi.*
import kotlinx.serialization.json.*

internal fun encodeProjections(
    source: String,
    includeDocument: Boolean,
    jobs: List<Projection>,
): ByteArray {
    validateSource(source)

    val request =
        buildJsonObject {
            put("source", source)
            put("ast", includeDocument)
            put("jobs", JsonArray(jobs.map { it.encode() }))
        }

    return encodeUtf8(request.toString(), "$.origin")
}

/** Ordered results arrive in a JSON envelope or as an array in the TFMB extension. */
internal fun decodeProjections(
    bytes: ByteArray,
    document: Document?,
    jobs: List<Projection>,
    source: String,
): ParseResult =
    decodeProtocol("traQ projections") {
        val results =
            if (document == null) {
                val reply = decodeReply(bytes).jsonObject
                check(reply.keys == setOf("results")) { "Malformed document projections" }
                checkNotNull(reply["results"] as? JsonArray)
            } else {
                decodeJson(bytes).jsonArray
            }
        check(results.size == jobs.size) { "Malformed document projections" }
        var extraction: Extraction? = null
        var text: String? = null
        var plan: ReferenceEmbeddingPlan? = null
        var unembedded: String? = null
        jobs.forEachIndexed { index, job ->
            val value = results[index]
            when (job) {
                is Projection.Extract -> extraction = job.decode(value)
                is Projection.PlainText -> text = job.decode(value)
                is Projection.PlanReferenceEmbedding -> plan = job.decode(value, document?.sourceText ?: SourceText(source))
                is Projection.UnembedReferences -> unembedded = job.decode(value)
            }
        }
        ParseResult(document, extraction, text, plan, unembedded)
    }
