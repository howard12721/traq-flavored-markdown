package jp.traq.markdown.sdk.spi

import jp.traq.markdown.core.Document
import jp.traq.markdown.core.DocumentSchema
import jp.traq.markdown.sdk.GrammarCatalog
import jp.traq.markdown.sdk.GrammarRecipe
import jp.traq.markdown.sdk.GrammarScope
import jp.traq.markdown.sdk.Parser
import jp.traq.markdown.sdk.internal.*
import jp.traq.markdown.sdk.snapshot
import kotlinx.serialization.json.JsonArray

/** [R] identifies the runtime for parser extensions. [B] is the backend available inside [call]. */
@RuntimeImplementationApi
class RuntimeBinding<R : Any, B : ParserBackend>(
    schema: DocumentSchema,
    layout: JsonArray,
    inputLimit: Int,
    outputLimit: Int,
    sourceTextKind: String? = null,
    catalog: GrammarCatalog? = null,
) {
    private val limits = TransferLimits(inputLimit, outputLimit)
    val codec = DocumentCodec(schema, layout, limits, sourceTextKind)
    val catalog = catalog?.snapshot()

    /** Validate encoded options before opening a runtime-specific backend. */
    fun checkedInput(bytes: ByteArray): ByteArray = limits.checkedInput(bytes)

    /** Encode an explicit recipe and its edits against this binding's catalog. */
    fun encodeGrammar(
        recipe: GrammarRecipe,
        configure: (GrammarScope.() -> Unit)? = null,
    ): ByteArray = checkedInput(encodeConfiguration(recipe, catalog, configure))

    inline fun <T> withParser(
        noinline open: () -> B,
        block: Parser<R>.() -> T,
    ): T = openParser(open).use { it.value.block() }

    /** For runtimes exposing their own inline scope. The caller must close the session with use. */
    fun openParser(open: () -> B): BackendSession<Parser<R>> =
        session(open(), limits) { handle ->
            Parser(ParserSession(this, handle))
        }

    /**
     * Run one runtime operation under the parser's lock. Do not retain or close the
     * backend. Return owned bytes and decode them after the lock is released.
     */
    fun call(
        parser: Parser<R>,
        request: ByteArray,
        operation: (B, ByteArray) -> ByteArray,
    ): ByteArray {
        val session = parser.session
        require(session.owner === this) { "Parser belongs to another runtime binding" }
        // ParserSession binds the owner and its handle to the same B at construction.
        @Suppress("UNCHECKED_CAST")
        return (session as ParserSession<B>).call(request, operation)
    }

    inline fun <T> withConsumer(
        noinline open: () -> DocumentBackend,
        block: (DocumentConsumer) -> T,
    ): T = openConsumer(open).use { block(it.value) }

    /** For runtimes exposing their own inline scope. The caller must close the session with use. */
    fun openConsumer(open: () -> DocumentBackend): BackendSession<DocumentConsumer> =
        session(open(), limits) { handle -> DocumentConsumer(codec, handle) }
}

/** Check the parser lifetime before running a runtime-specific request builder. */
@RuntimeImplementationApi
fun Parser<*>.checkOpen() = session.checkOpen()

/** Owns one backend. Closing it invalidates the borrowed [value] even if it escaped its scope. */
@RuntimeImplementationApi
class BackendSession<T> internal constructor(
    val value: T,
    private val handle: AutoCloseable,
) : AutoCloseable {
    override fun close() = handle.close()
}

private fun <B : AutoCloseable, T> session(
    backend: B,
    limits: TransferLimits,
    bind: (Handle<B>) -> T,
): BackendSession<T> =
    try {
        val handle = Handle(backend, limits)
        BackendSession(bind(handle), handle)
    } catch (error: Throwable) {
        backend.close()
        throw error
    }

/** Borrowed until its backend session closes. */
@RuntimeImplementationApi
class DocumentConsumer internal constructor(
    private val codec: DocumentCodec,
    private val handle: Handle<DocumentBackend>,
) {
    fun consume(document: Document): ByteArray {
        handle.checkOpen()
        val frame = codec.encode(document)
        return handle.call(frame, DocumentBackend::consume)
    }
}
