package jp.traq.markdown.runtime.traq.internal

import jp.traq.markdown.runtime.traq.Jni
import jp.traq.markdown.sdk.spi.*

internal actual fun nativeContract() = Jni.checkedContract()

private fun <T : AutoCloseable> create(
    constructor: (LongArray) -> ByteArray,
    free: (Long) -> Unit,
    bind: (Long, () -> Unit) -> T,
): T {
    val out = LongArray(1)
    val reply = constructor(out)
    return created(out[0].takeUnless { it == 0L }, free, { reply }, bind)
}

private fun Long.parserCall(call: (Long, ByteArray, Boolean) -> ByteArray): ParserCall =
    { bytes, mode -> call(this, bytes, mode == ParseMode.INLINE) }

internal actual fun nativeParser(configuration: ByteArray?): NativeParser =
    create({ Jni.createParser(configuration, it) }, Jni::freeParser) { handle, release ->
        NativeParser(
            handle.parserCall(Jni::parse),
            handle.parserCall(Jni::parseWithSyntax),
            handle.parserCall(Jni::project),
            release,
        )
    }

internal actual fun nativeExtractor(options: ByteArray): DocumentBackend =
    create({ Jni.createExtractor(options, it) }, Jni::freeExtractor) { handle, release ->
        NativeConsumer(release) { bytes -> Jni.extract(handle, bytes) }
    }

internal actual fun nativeRenderer(options: ByteArray): DocumentBackend =
    create({ Jni.createRenderer(options, it) }, Jni::freeRenderer) { handle, release ->
        NativeConsumer(release) { bytes -> Jni.render(handle, bytes) }
    }
