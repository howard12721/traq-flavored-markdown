package jp.traq.markdown.core.schema

import jp.traq.markdown.core.*

/** Charge dynamic storage without serializing the document or allocating UTF-8 copies. */
internal class PayloadBudget {
    private var remaining = documentLimits.payloadBytes
    private var path = "$"

    fun <T : Any> snapshot(
        shape: RecordShape<out T>,
        payload: T,
        at: String,
    ): T {
        path = at
        return validateAt(at) { shape.snapshotChecked(payload, this) }
    }

    private fun charge(bytes: Int) {
        if (bytes > remaining) limit(path, "payload_bytes")
        remaining -= bytes
    }

    fun string(value: String) {
        value.forEachUtf8Width(path, ::charge)
    }

    fun list(size: Int) {
        require(size >= 0)
        charge(size)
    }
}
