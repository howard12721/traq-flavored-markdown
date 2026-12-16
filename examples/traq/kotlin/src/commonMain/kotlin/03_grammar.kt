import jp.traq.markdown.plugins.commonmark.Syntax.CORE
import jp.traq.markdown.plugins.extensions.Syntax.MATH
import jp.traq.markdown.profile.traq.v1
import jp.traq.markdown.runtime.traq.capabilities
import jp.traq.markdown.runtime.traq.withParser

fun compareGrammars() {
    val plugins = capabilities.catalog.pluginExports
    println("Available plugins: " + plugins.joinToString { "${it.group}/${it.member}" })

    val source = "\$x^2\$"
    val standard = withParser(v1) { parseInline(source) }
    val withoutMath = withParser(v1, configure = { removePlugin(MATH) }) { parseInline(source) }
    val commonMark =
        withParser(
            configure = {
                addPlugin(CORE)
                addPlugin(MATH)
                moveRuleBefore(inlineRule(MATH, "math"), inlineRule(CORE, "code"))
            },
        ) { parseInline(source) }

    println("traQ v1: ${standard.children.first().kind}")
    println("traQ v1 without math: ${withoutMath.children.first().kind}")
    println("CommonMark with math: ${commonMark.children.first().kind}")
}
