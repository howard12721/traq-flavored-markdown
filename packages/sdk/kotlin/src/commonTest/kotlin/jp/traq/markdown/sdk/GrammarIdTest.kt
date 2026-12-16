package jp.traq.markdown.sdk

import jp.traq.markdown.core.DocumentSchema
import jp.traq.markdown.sdk.internal.encodeConfiguration
import jp.traq.markdown.sdk.spi.*
import kotlinx.serialization.json.*
import kotlin.test.*

class GrammarIdTest {
    @Test
    fun idsKeepTheirUnsignedWireRepresentation() {
        assertEquals("0", Json.encodeToString(GroupId(0)))
        assertEquals(PluginId(42), Json.decodeFromString<PluginId>("42"))
        assertEquals("4294967295", Json.encodeToString(RuleId(0xffffffffL)))
        assertFailsWith<IllegalArgumentException> { RuleId(-1) }
        assertFailsWith<IllegalArgumentException> { PluginId(0x100000000L) }
        assertFailsWith<IllegalArgumentException> { GroupId(-1) }
    }

    @Test
    fun grammarEditsUseNumericRuleIds() {
        val configuration =
            encodeConfiguration(GrammarRecipe.Empty) {
                moveRuleBefore(rule(RuleId(2)), rule(RuleId(1)))
                setRuleOrder(listOf(rule(RuleId(2)), rule(RuleId(1))))
            }
        val json = Json.parseToJsonElement(configuration.decodeToString())
        val edits = json.jsonObject.getValue("edits").jsonArray
        assertEquals(JsonPrimitive(2), edits[0].jsonObject["rule"])
        assertEquals(JsonPrimitive(1), edits[0].jsonObject["anchor"])
        assertEquals(Json.parseToJsonElement("[2,1]"), edits[1].jsonObject["order"])
    }

    @Test
    fun resolvesTheExportedPluginAndPhaseFromAnOwnedCatalog() {
        val ids = mutableListOf(RuleId(1), RuleId(0))
        val rules = mutableListOf(RuleSpec("same", ParsePhase.BLOCK), RuleSpec("same", ParsePhase.INLINE))
        val catalog =
            GrammarCatalog(
                groups = emptyList(),
                pluginExports = listOf(PluginExport("app", PluginId(0), "export")),
                plugins = listOf(PluginSpec(name = "internal", rules = ids)),
                rules = rules,
            )
        val binding =
            RuntimeBinding<TestRuntime, TestBackend>(
                DocumentSchema(emptyMap()),
                JsonArray(emptyList()),
                1024,
                1024,
                catalog = catalog,
            )
        ids.clear()
        rules.clear()
        val snapshot = assertNotNull(binding.catalog)
        val inline = snapshot.rule("app/export", "same", ParsePhase.INLINE)
        val block = snapshot.rule("app/export", "same", ParsePhase.BLOCK)
        assertEquals(RuleId(1), inline.id)
        assertEquals(RuleId(0), block.id)
        val foreign = snapshot.copy().rule("app/export", "same", ParsePhase.INLINE)
        binding.encodeGrammar(GrammarRecipe.Empty) {
            assertEquals(inline, rule(inline.id))
            assertFailsWith<IllegalArgumentException> { rule(RuleId(2)) }
            assertFailsWith<IllegalArgumentException> { moveRuleBefore(inline, block) }
            assertFailsWith<IllegalArgumentException> { moveRuleBefore(inline, foreign) }
            assertFailsWith<IllegalArgumentException> { setRuleOrder(listOf(block, foreign)) }
            setRuleOrder(listOf(block, inline))
        }
        assertFailsWith<IllegalArgumentException> { snapshot.rule("app/export", "same", ParsePhase.TEXT) }
        assertFailsWith<IllegalArgumentException> { snapshot.rule("app/missing", "same", ParsePhase.INLINE) }
        val duplicate = snapshot.copy(plugins = listOf(PluginSpec(name = "x", rules = listOf(RuleId(0), RuleId(0)))))
        assertFailsWith<IllegalArgumentException> { duplicate.rule("app/export", "same", ParsePhase.BLOCK) }
    }
}
