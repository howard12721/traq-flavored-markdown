package jp.traq.markdown.sdk.spi

import jp.traq.markdown.core.Span
import jp.traq.markdown.sdk.MarkdownException
import jp.traq.markdown.sdk.ProtocolException
import jp.traq.markdown.sdk.internal.ContractJson
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.jsonObject

/** Use only around decoding, never around a backend call or an application callback. */
@RuntimeImplementationApi
fun <T> decodeProtocol(
    context: String,
    decode: () -> T,
): T =
    try {
        decode()
    } catch (error: Exception) {
        when (error) {
            is kotlin.coroutines.cancellation.CancellationException -> {
                throw error
            }

            is IllegalArgumentException, is IllegalStateException, is CharacterCodingException, is IndexOutOfBoundsException -> {
                throw ProtocolException("Invalid $context: ${error.message}", error)
            }

            else -> {
                throw error
            }
        }
    }

/** Strict JSON decoding for runtimes that use the shared wire format. */
@RuntimeImplementationApi
fun decodeJson(bytes: ByteArray): JsonElement = decodeProtocol("JSON reply") { ContractJson.parse(bytes) }

/** Decode one engine result, preserving the SDK's structured errors by default. */
@RuntimeImplementationApi
fun decodeReply(
    bytes: ByteArray,
    failure: (JsonElement) -> Throwable = { error ->
        decodeProtocol("engine error") { MarkdownException(Json.decodeFromJsonElement(error)) }
    },
): JsonElement {
    val reply =
        decodeProtocol("engine reply") {
            decodeJson(bytes).jsonObject.also { check(it.size == 1) { "Expected one outcome" } }
        }
    reply["error"]?.let { throw failure(it) }
    return reply["ok"] ?: throw ProtocolException("Missing engine outcome")
}

/** Narrow unsigned wire offsets only after checking order and representability. */
@RuntimeImplementationApi
fun checkedSpan(
    start: Long,
    end: Long,
): Span {
    if (start < 0 || start > end || end > Int.MAX_VALUE) throw ProtocolException("Invalid source span")
    return Span(start.toInt(), end.toInt())
}
