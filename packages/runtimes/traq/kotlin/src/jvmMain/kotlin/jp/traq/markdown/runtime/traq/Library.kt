package jp.traq.markdown.runtime.traq

import jp.traq.markdown.runtime.traq.internal.NativeContract
import java.io.IOException
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.security.MessageDigest
import java.util.HexFormat

internal fun loadJniLibrary() {
    val name = System.mapLibraryName("traq_markdown_jni")
    val resource =
        NativeContract::class.java.getResourceAsStream("/META-INF/native/$name")
            ?: throw UnsatisfiedLinkError("Missing $name in the traQ Markdown runtime JAR")

    if (name.endsWith(".dll")) {
        val home = System.getenv("LOCALAPPDATA") ?: System.getProperty("user.home")
        return loadWindowsLibrary(Path.of(home, "traq-markdown", "native"), resource.use { it.readBytes() })
    }

    val library =
        resource.use { input ->
            val file = Files.createTempFile("traq-markdown-", "-$name")
            file.toFile().deleteOnExit()
            Files.newOutputStream(file).use { input.copyTo(it) }
            file
        }

    loadLibrary(library)
}

private fun loadLibrary(library: Path) {
    @Suppress("UnsafeDynamicallyLoadedCode")
    System.load(library.toAbsolutePath().toString())
}

private fun loadWindowsLibrary(
    directory: Path,
    bytes: ByteArray,
) {
    // Each live class loader needs a distinct path. Reuse those copies across JVM runs.
    var copy = 0

    while (true) {
        val library = cacheDll(directory, bytes, copy)

        try {
            return loadLibrary(library)
        } catch (error: UnsatisfiedLinkError) {
            if (error.message?.endsWith("in another classloader") != true) throw error
            copy++
        }
    }
}

internal fun cacheDll(
    directory: Path,
    bytes: ByteArray,
    copy: Int = 0,
): Path {
    val digest = MessageDigest.getInstance("SHA-256").digest(bytes)
    val suffix = if (copy == 0) "" else "-$copy"
    val target = directory.resolve("${HexFormat.of().formatHex(digest)}$suffix.dll")

    fun matches(): Boolean {
        if (!Files.isRegularFile(target) || Files.size(target) != bytes.size.toLong()) return false
        return Files.readAllBytes(target).contentEquals(bytes)
    }

    if (matches()) return target

    Files.createDirectories(directory)
    val staging = Files.createTempFile(directory, "jni-", ".tmp")

    try {
        Files.write(staging, bytes)

        try {
            Files.move(staging, target, ATOMIC_MOVE)
        } catch (error: IOException) {
            // Another JVM may already have published and loaded this DLL.
            if (!matches()) throw error
        }
    } finally {
        Files.deleteIfExists(staging)
    }

    return target
}
