package jp.traq.markdown.runtime.traq

import jp.traq.markdown.core.*
import jp.traq.markdown.core.schema.*
import jp.traq.markdown.plugins.commonmark.Syntax.CORE
import jp.traq.markdown.plugins.commonmark.Text
import jp.traq.markdown.plugins.extensions.Syntax.MATH
import jp.traq.markdown.plugins.traq.Stamp
import jp.traq.markdown.plugins.traq.Syntax
import jp.traq.markdown.profile.traq.v1
import jp.traq.markdown.runtime.traq.internal.*
import jp.traq.markdown.sdk.*
import jp.traq.markdown.sdk.spi.*
import kotlinx.serialization.json.*
import kotlin.test.*

class GrammarTest {
    @Test
    fun explicitRecipeSupportsOptionalEdits() {
        val source = ":wave:"
        val standard = withParser(v1) { parseInline(source) }
        assertIs<Stamp>(standard.children.single().payload)
        assertContentEquals(
            Native.binding.codec.encode(standard),
            Native.binding.codec.encode(withParser(v1, configure = {}) { parseInline(source) }),
        )
        val literal = withParser(v1, configure = { removePlugin(Syntax.STAMP) }) { parseInline(source) }
        assertIs<Text>(literal.children.single().payload)
    }

    @Test
    fun configureAloneStartsWithoutPlugins() {
        val source = ":wave:"
        val core = withParser(configure = { addPlugin(CORE) }) { parseInline(source) }
        assertIs<Text>(core.children.single().payload)
        val explicit = withParser(GrammarRecipe.Empty, configure = { addPlugin(CORE) }) { parseInline(source) }
        assertContentEquals(Native.binding.codec.encode(explicit), Native.binding.codec.encode(core))
        val inline =
            withParser(
                configure = {
                    addPlugin(CORE)
                    addPlugin(Syntax.STAMP)
                },
            ) { parseInline(source) }
        assertIs<Stamp>(inline.children.single().payload)
    }

    @Test
    fun supportsIndependentGrammarsAndInlineSyntax() =
        withParser(v1) {
            val outer = this
            val custom =
                withParser(v1, configure = { removePlugin(Syntax.STAMP) }) {
                    assertIs<Text>(parseInline(":stamp:").children.single().payload)
                    assertEquals(
                        "commonmark.paragraph",
                        outer
                            .parse(":stamp:")
                            .children
                            .single()
                            .kind,
                    )
                    this
                }
            assertFailsWith<IllegalStateException> { custom.parse("") }
            val inline = parseInlineWithSyntax(":stamp:")
            assertIs<Stamp>(
                inline.document.children
                    .single()
                    .payload,
            )
            assertEquals(1, inline.document.nodeCount)
            assertTrue(inline.detachedMarkers.isEmpty())
        }

    @Test
    fun resolvesNamedRulesAndProtectsTheSharedCatalog() {
        val catalog = capabilities.catalog
        val inline = catalog.rule(MATH, "math", ParsePhase.INLINE)
        val block = catalog.rule(MATH, "math", ParsePhase.BLOCK)
        assertNotEquals(block, inline)

        for (list in listOf(catalog.rules, catalog.plugins, catalog.groups, catalog.pluginExports, catalog.plugins.first().rules)) {
            val before = list.toList()
            assertTrue(before.isNotEmpty())
            if (list is MutableList<*>) assertFails { list.clear() }
            assertEquals(before, list)
        }

        withParser(configure = {
            addPlugin(CORE)
            addPlugin(MATH)
            assertEquals(block, blockRule(MATH, "math"))
            moveRuleBefore(inlineRule(MATH, "math"), inlineRule(CORE, "code"))
        }) {
            assertEquals("extensions.inline_math", parseInline("\$x\$").children.single().kind)
        }
    }
}
