package jp.traq.markdown.runtime.traq

import jp.traq.markdown.runtime.traq.internal.checkAbi

// Byte arrays retain UTF-8 and embedded NULs. Only this bridge sees raw handles.
internal object Jni {
    init {
        loadJniLibrary()
    }

    fun checkedContract(): ByteArray {
        checkAbi(abiMatches())
        return contract()
    }

    private external fun abiMatches(): Boolean

    private external fun contract(): ByteArray

    external fun createParser(
        configuration: ByteArray?,
        out: LongArray,
    ): ByteArray

    external fun freeParser(handle: Long)

    external fun parse(
        handle: Long,
        source: ByteArray,
        inline: Boolean,
    ): ByteArray

    external fun parseWithSyntax(
        handle: Long,
        source: ByteArray,
        inline: Boolean,
    ): ByteArray

    external fun project(
        handle: Long,
        request: ByteArray,
        inline: Boolean,
    ): ByteArray

    external fun createExtractor(
        options: ByteArray,
        out: LongArray,
    ): ByteArray

    external fun freeExtractor(handle: Long)

    external fun extract(
        handle: Long,
        document: ByteArray,
    ): ByteArray

    external fun createRenderer(
        options: ByteArray,
        out: LongArray,
    ): ByteArray

    external fun freeRenderer(handle: Long)

    external fun render(
        handle: Long,
        document: ByteArray,
    ): ByteArray
}
