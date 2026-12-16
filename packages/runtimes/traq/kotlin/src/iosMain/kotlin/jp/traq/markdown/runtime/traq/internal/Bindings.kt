@file:OptIn(kotlinx.cinterop.ExperimentalForeignApi::class)

package jp.traq.markdown.runtime.traq.internal

import cnames.structs.TfmExtractor
import cnames.structs.TfmParser
import cnames.structs.TfmRenderer
import jp.traq.markdown.ffi.*
import jp.traq.markdown.sdk.spi.*
import kotlinx.cinterop.*

private fun checkNativeAbi() {
    checkAbi(tfm_abi_id()?.toKString() == TFM_ABI_ID)
}

private fun CValue<TfmBuffer>.takeBytes(): ByteArray =
    try {
        useContents {
            check(len in 1uL..Int.MAX_VALUE.toULong()) { "Invalid native buffer length: $len" }
            checkNotNull(data).readBytes(len.toInt())
        }
    } finally {
        tfm_buffer_free(this)
    }

private inline fun ByteArray?.borrow(call: (CPointer<UByteVar>?, ULong) -> CValue<TfmBuffer>): CValue<TfmBuffer> {
    if (this == null || isEmpty()) return call(null, 0uL)
    return usePinned { call(it.addressOf(0).reinterpret(), size.toULong()) }
}

internal actual fun nativeContract(): ByteArray {
    checkNativeAbi()
    return tfm_contract().takeBytes()
}

private fun <P : CPointed, T : AutoCloseable> create(
    input: ByteArray?,
    constructor: (CPointer<UByteVar>?, ULong, CPointer<CPointerVar<P>>) -> CValue<TfmBuffer>,
    free: (CPointer<P>) -> Unit,
    bind: (CPointer<P>, () -> Unit) -> T,
): T =
    memScoped {
        checkNativeAbi()
        val out = alloc<CPointerVar<P>>()
        val reply = input.borrow { data, len -> constructor(data, len, out.ptr) }
        created(out.value, free, reply::takeBytes, bind)
    }

private fun CPointer<TfmParser>.parserCall(
    call: (CPointer<TfmParser>, CPointer<UByteVar>?, ULong, UInt) -> CValue<TfmBuffer>,
): ParserCall =
    { bytes, mode ->
        val flag =
            when (mode) {
                ParseMode.DOCUMENT -> TFM_MODE_DOCUMENT
                ParseMode.INLINE -> TFM_MODE_INLINE
            }
        bytes.borrow { data, len -> call(this, data, len, flag) }.takeBytes()
    }

internal actual fun nativeParser(configuration: ByteArray?): NativeParser =
    create<TfmParser, NativeParser>(configuration, ::tfm_parser_create, ::tfm_parser_free) { ptr, release ->
        NativeParser(
            ptr.parserCall(::tfm_parse),
            ptr.parserCall(::tfm_parse_with_syntax),
            ptr.parserCall(::tfm_project_document),
            release,
        )
    }

internal actual fun nativeExtractor(options: ByteArray): DocumentBackend =
    create<TfmExtractor, NativeConsumer>(options, ::tfm_extractor_create, ::tfm_extractor_free) { ptr, release ->
        NativeConsumer(release) { bytes -> bytes.borrow { data, len -> tfm_extract(ptr, data, len) }.takeBytes() }
    }

internal actual fun nativeRenderer(options: ByteArray): DocumentBackend =
    create<TfmRenderer, NativeConsumer>(options, ::tfm_renderer_create, ::tfm_renderer_free) { ptr, release ->
        NativeConsumer(release) { bytes -> bytes.borrow { data, len -> tfm_render(ptr, data, len) }.takeBytes() }
    }
