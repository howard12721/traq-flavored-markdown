import jp.traq.markdown.core.SourceEdit
import jp.traq.markdown.core.SourceText
import jp.traq.markdown.core.Span
import jp.traq.markdown.plugins.commonmark.Text
import jp.traq.markdown.profile.traq.schema
import jp.traq.markdown.profile.traq.v1
import jp.traq.markdown.runtime.traq.withParser
import jp.traq.markdown.runtime.traq.withPlainTextRenderer

fun editAst() {
    val original = withParser(v1) { parseInline("Hello") }
    val draft = original.toMutable()
    val node = draft.children.single()

    // This text node covers the whole source. Spans count UTF-8 bytes.
    val replacement = "こんにちは"
    draft.source = original.sourceText.replace(listOf(SourceEdit(node.span, replacement)))
    node.span = Span(0, SourceText(replacement).byteLength)
    node.payload = Text(replacement)

    val edited = schema.createDocument(draft)
    withPlainTextRenderer {
        println("Original: ${render(original)}")
        println("Edited: ${render(edited)}")
    }
}
