package jp.traq.markdown.runtime.traq

import jp.traq.markdown.core.DocumentLimits
import jp.traq.markdown.runtime.traq.internal.Native
import jp.traq.markdown.sdk.GrammarCatalog

/** Grammar catalog and resource limits, available without opening a session. */
val capabilities: Capabilities get() = Native.capabilities

class Capabilities internal constructor(
    val catalog: GrammarCatalog,
    val limits: Limits,
) {
    data class Limits(
        val inputBytes: Int,
        val outputBytes: Int,
        val document: DocumentLimits,
    )
}
