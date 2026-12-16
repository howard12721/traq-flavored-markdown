package jp.traq.markdown.sdk

@DslMarker
annotation class MarkdownDsl

@MarkdownDsl
class GrammarScope internal constructor(
    private val catalog: GrammarCatalog?,
) {
    fun inlineRule(
        plugin: String,
        name: String,
    ): RuleRef = resolve(plugin, name, ParsePhase.INLINE)

    fun blockRule(
        plugin: String,
        name: String,
    ): RuleRef = resolve(plugin, name, ParsePhase.BLOCK)

    fun textRule(
        plugin: String,
        name: String,
    ): RuleRef = resolve(plugin, name, ParsePhase.TEXT)

    private fun resolve(
        plugin: String,
        name: String,
        phase: ParsePhase,
    ): RuleRef = checkNotNull(catalog) { "This runtime did not supply a grammar catalog" }.rule(plugin, name, phase)

    internal val edits = mutableListOf<GrammarEdit>()

    fun addPlugin(plugin: String) {
        edits += GrammarEdit.AddPlugin(plugin)
    }

    fun removePlugin(plugin: String) {
        edits += GrammarEdit.RemovePlugin(plugin)
    }

    /** Resolve a numeric ID in the current catalog. Catalog-free backends validate IDs themselves. */
    fun rule(id: RuleId): RuleRef = RuleRef(catalog, id)

    private fun localId(rule: RuleRef): RuleId {
        require(rule.owner === catalog) { "Rule belongs to another grammar catalog" }
        return rule.id
    }

    fun moveRuleBefore(
        rule: RuleRef,
        anchor: RuleRef,
    ) {
        val id = localId(rule)
        val before = localId(anchor)
        require(rule.phase == anchor.phase) { "Rules have different phases" }
        edits += GrammarEdit.MoveRuleBefore(rule = id, anchor = before)
    }

    /** The full order spans every phase. */
    fun setRuleOrder(order: List<RuleRef>) {
        edits += GrammarEdit.SetRuleOrder(order.map(::localId))
    }
}
