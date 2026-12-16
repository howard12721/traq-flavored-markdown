import jp.traq.markdown.plugins.extensions.InlineMath
import jp.traq.markdown.profile.traq.v1
import jp.traq.markdown.runtime.traq.withParser

fun parse() =
    withParser(v1) {
        val document = parse("# Hello\n\n:wave:")

        for (block in document.children) {
            println("${block.kind}: ${document.slice(block.span)}")
        }

        val inline = parseInline("\$x^2\$")
        for (node in inline.children) {
            val math = node.payloadAs<InlineMath>() ?: continue
            println("Inline math TeX: ${math.tex}")
        }
    }
