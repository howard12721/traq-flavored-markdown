import jp.traq.markdown.profile.traq.v1
import jp.traq.markdown.runtime.traq.Origin
import jp.traq.markdown.runtime.traq.parse
import jp.traq.markdown.runtime.traq.withParser

fun process() =
    withParser(v1) {
        val origin = Origin("https://q.example.test")
        val messages = listOf("**Hello**", "**Release notes**\n\n${origin.value}/files/00000000-0000-0000-0000-000000000001")

        for (source in messages) {
            val result =
                parse(source) {
                    plainText(origin)
                    extract(origin)
                }
            println("Attachments: ${result.requireExtraction().attachments}")
            println("Plain text: ${result.requirePlainText()}")
        }
    }
