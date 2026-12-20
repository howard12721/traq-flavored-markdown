package jp.traq.markdown.sdk

import jp.traq.markdown.sdk.internal.Handle
import jp.traq.markdown.sdk.internal.TransferLimits
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class ConcurrencyTest {
    @Test
    fun closeWaitsForTheActiveCallAndOnlyReleasesOnce() {
        val entered = CountDownLatch(1)
        val closing = CountDownLatch(1)
        val pool = Executors.newFixedThreadPool(2)
        val events = mutableListOf<String>()
        val handle = Handle(AutoCloseable { events.add("free") }, TransferLimits(1, 1))
        try {
            val call =
                pool.submit {
                    handle.call(byteArrayOf()) { _, _ ->
                        entered.countDown()
                        assertTrue(closing.await(5, TimeUnit.SECONDS))
                        events.add("copied")
                        byteArrayOf()
                    }
                }
            val close =
                pool.submit {
                    assertTrue(entered.await(5, TimeUnit.SECONDS))
                    closing.countDown()
                    handle.close()
                }
            call.get(10, TimeUnit.SECONDS)
            close.get(10, TimeUnit.SECONDS)
            handle.close()
            assertEquals(listOf("copied", "free"), events)
        } finally {
            pool.shutdownNow()
        }
    }
}
