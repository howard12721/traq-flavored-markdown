package jp.traq.markdown.sdk.internal

import kotlinx.atomicfu.locks.SynchronizedObject
import kotlinx.atomicfu.locks.synchronized
import kotlin.concurrent.Volatile

/** Serialize operations and release, including calls from an escaped parser. */
internal class Handle<T : AutoCloseable>(
    backend: T,
    private val limits: TransferLimits,
) : AutoCloseable {
    private val lock = SynchronizedObject()

    @Volatile
    private var active: T? = backend

    // Reject escaped sessions before encoding input. A concurrent close can still
    // happen during encoding, so call() checks again under the lock.
    fun checkOpen() {
        check(active != null) { "Markdown handle is closed" }
    }

    fun call(
        request: ByteArray,
        operation: (T, ByteArray) -> ByteArray,
    ): ByteArray {
        limits.checkedInput(request)

        val reply =
            synchronized(lock) {
                operation(checkNotNull(active) { "Markdown handle is closed" }, request)
            }

        return limits.checkedOutput(reply)
    }

    override fun close() {
        synchronized(lock) {
            val backend = active
            active = null
            backend?.close()
        }
    }
}
