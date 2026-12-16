package jp.traq.markdown.runtime.traq

import jp.traq.markdown.runtime.traq.internal.NativeContract
import java.nio.file.Files

internal fun loadJniLibrary() {
    val name = System.mapLibraryName("traq_markdown_jni")
    val resource =
        NativeContract::class.java.getResourceAsStream("/META-INF/native/$name")
            ?: throw UnsatisfiedLinkError("Missing $name in the traQ Markdown runtime JAR")
    val library =
        resource.use { input ->
            val file = Files.createTempFile("traq-markdown-", "-$name")
            file.toFile().deleteOnExit()
            Files.newOutputStream(file).use { input.copyTo(it) }
            file
        }
    @Suppress("UnsafeDynamicallyLoadedCode")
    System.load(library.toAbsolutePath().toString())
}
