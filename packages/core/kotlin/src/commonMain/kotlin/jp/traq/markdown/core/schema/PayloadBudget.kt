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
        var i = 0
        while (i < value.length) {
            val char = value[i++]
            when {
                char.code < 0x80 -> {
                    charge(1)
                }

                char.code < 0x800 -> {
                    charge(2)
                }

                !char.isSurrogate() -> {
                    charge(3)
                }

                char.isHighSurrogate() && value.getOrNull(i)?.isLowSurrogate() == true -> {
                    i++
                    charge(4)
                }

                else -> {
                    throw ValidationError(path, "Invalid Unicode", ValidationError.Code.INVALID_UTF8)
                }
            }
        }
    }

    fun list(size: Int) {
        require(size >= 0)
        charge(size)
    }
}
