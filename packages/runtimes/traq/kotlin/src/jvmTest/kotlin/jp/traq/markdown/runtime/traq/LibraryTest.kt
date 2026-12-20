package jp.traq.markdown.runtime.traq

import java.net.URLClassLoader
import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.Executors
import kotlin.test.*

class LibraryTest {
    @Test
    fun loadsJniInIndependentClassLoaders() {
        val classes = arrayOf(Jni::class.java, Unit::class.java).map { it.protectionDomain.codeSource.location }

        // Gradle puts native resources and compiled classes in separate directories.
        fun isolatedLoader() =
            object : URLClassLoader(classes.toTypedArray(), ClassLoader.getPlatformClassLoader()) {
                override fun findResource(name: String) = this@LibraryTest.javaClass.classLoader.getResource(name)
            }

        isolatedLoader().use { first ->
            isolatedLoader().use { second ->
                val name = Jni::class.java.name
                assertSame(first, Class.forName(name, true, first).classLoader)
                assertSame(second, Class.forName(name, true, second).classLoader)
            }
        }
    }

    private fun withCache(test: (Path) -> Unit) {
        val directory = Files.createTempDirectory("traq-jni-test")

        try {
            test(directory)
        } finally {
            Files.list(directory).use { files -> files.forEach { Files.delete(it) } }
            Files.delete(directory)
        }
    }

    @Test
    fun reusesIdenticalLibrariesAndSeparatesBuilds() =
        withCache { directory ->
            val bytes = byteArrayOf(1, 2, 3)
            val first = cacheDll(directory, bytes)
            val second = cacheDll(directory, byteArrayOf(4))

            assertEquals(first, cacheDll(directory, bytes))
            assertNotEquals(first, second)
            assertContentEquals(bytes, Files.readAllBytes(first))

            Files.write(first, byteArrayOf(3, 2, 1))
            assertContentEquals(bytes, Files.readAllBytes(cacheDll(directory, bytes)))
        }

    @Test
    fun concurrentLoadsPublishOneCompleteLibrary() =
        withCache { directory ->
            val bytes = ByteArray(65536) { it.toByte() }
            val pool = Executors.newFixedThreadPool(4)

            try {
                val loads =
                    List(8) {
                        pool.submit<Path> {
                            cacheDll(directory, bytes).also { assertContentEquals(bytes, Files.readAllBytes(it)) }
                        }
                    }

                val library = loads.map { it.get() }.distinct().single()
                assertEquals(listOf(library), Files.list(directory).use { it.toList() })
            } finally {
                pool.shutdownNow()
            }
        }
}
