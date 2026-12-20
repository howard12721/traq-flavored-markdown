package jp.traq.markdown.runtime.traq.internal

import jp.traq.markdown.core.documentLimits
import jp.traq.markdown.profile.traq.schema
import jp.traq.markdown.runtime.traq.*
import jp.traq.markdown.sdk.ProtocolException
import jp.traq.markdown.sdk.spi.*
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull

internal fun checkAbi(matches: Boolean) {
    if (!matches) throw ProtocolException("Incompatible traQ Markdown C ABI ID")
}

internal fun <P : Any, T : AutoCloseable> created(
    pointer: P?,
    release: (P) -> Unit,
    takeReply: () -> ByteArray,
    bind: (P, () -> Unit) -> T,
): T {
    try {
        if (decodeReply(takeReply()) != JsonNull) throw ProtocolException("Unexpected create reply")
        val live = pointer ?: throw ProtocolException("Missing native handle")
        return bind(live) { release(live) }
    } catch (e: Throwable) {
        // A successful creation may already own a handle if copying or decoding fails.
        pointer?.let(release)
        throw e
    }
}

internal expect fun nativeContract(): ByteArray

/** Only the C ABI uses absent configuration bytes for the precompiled v1 grammar. */
internal expect fun nativeParser(configuration: ByteArray? = null): NativeParser

internal expect fun nativeExtractor(options: ByteArray): DocumentBackend

internal expect fun nativeRenderer(options: ByteArray): DocumentBackend

// Initialize and validate the contract before opening any kind of handle.
internal object Native {
    val contract by lazy { decodeContract(nativeContract()) }
    val binding by lazy {
        decodeProtocol("traQ document layout") {
            RuntimeBinding<Traq, NativeParser>(
                schema,
                contract.layout,
                contract.limits.inputBytes,
                contract.limits.outputBytes,
                sourceTextKind = "commonmark.text",
                catalog = contract.catalog,
            )
        }
    }
    val capabilities by lazy {
        Capabilities(
            checkNotNull(binding.catalog),
            Capabilities.Limits(contract.limits.inputBytes, contract.limits.outputBytes, documentLimits),
        )
    }

    private inline fun <reified T> encodeOptions(options: T) = binding.checkedInput(encodeUtf8(Json.encodeToString(options), "$.origin"))

    fun extractor(origin: String) = nativeExtractor(encodeOptions(ExtractorOptions(origin)))

    fun renderer(
        origin: String,
        whitespace: WhitespacePolicy,
    ) = nativeRenderer(encodeOptions(PlainTextOptions(origin, whitespace)))
}
