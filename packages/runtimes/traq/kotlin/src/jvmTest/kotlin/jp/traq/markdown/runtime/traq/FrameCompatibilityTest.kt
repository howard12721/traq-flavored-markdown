package jp.traq.markdown.runtime.traq

import jp.traq.markdown.profile.traq.schema
import jp.traq.markdown.profile.traq.v1
import jp.traq.markdown.runtime.traq.internal.*
import jp.traq.markdown.sdk.spi.ParseMode
import kotlinx.serialization.json.*
import kotlin.test.*

class FrameCompatibilityTest {
    @Test
    fun parsedAndRebuiltTreesReproduceRustFrames() {
        withParser(v1) {
            nativeParser().use { handle ->
                for (name in listOf("commonmark", "extensions")) {
                    val file = requireNotNull(javaClass.getResource("/traq-v1-$name.json"))
                    for (case in Json.parseToJsonElement(file.readText()).jsonArray) {
                        val expected = case.jsonObject.getValue("expected").jsonObject
                        for ((key, mode) in listOf("block" to ParseMode.DOCUMENT, "inline" to ParseMode.INLINE)) {
                            val tree =
                                expected
                                    .getValue(key)
                                    .jsonObject
                                    .getValue("Ok")
                                    .jsonObject
                            val source = tree.getValue("source").jsonPrimitive.content
                            val bytes = handle.parse(source.encodeToByteArray(), mode)
                            val document = if (mode == ParseMode.DOCUMENT) parse(source) else parseInline(source)
                            assertContentEquals(bytes, Native.binding.codec.encode(document), "$key of $source")
                            val rebuilt = schema.createDocument(document.toMutable())
                            assertContentEquals(bytes, Native.binding.codec.encode(rebuilt), "Rebuilt $key of $source")
                        }
                    }
                }
            }
        }
    }
}
