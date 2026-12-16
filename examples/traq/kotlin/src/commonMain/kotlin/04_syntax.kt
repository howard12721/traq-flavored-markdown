import jp.traq.markdown.profile.traq.v1
import jp.traq.markdown.runtime.traq.withParser

fun inspectSyntax() =
    withParser(v1) {
        val parsed = parseInlineWithSyntax("**こんにちは**")
        val document = parsed.document
        val strong = checkNotNull(parsed.syntaxFor(document.children.single()))
        for (span in strong.content) {
            println("Content: \"${document.slice(span)}\"")
        }
        for (marker in strong.markers) {
            for (span in marker.spans) {
                println("${marker.kind.name.lowercase()}: \"${document.slice(span)}\"")
            }
        }
    }
