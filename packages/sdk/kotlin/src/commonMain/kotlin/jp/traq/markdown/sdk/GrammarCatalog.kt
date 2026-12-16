package jp.traq.markdown.sdk

/** A rule resolved against one catalog. The numeric ID alone is only meaningful on the wire. */
class RuleRef internal constructor(
    internal val owner: GrammarCatalog?,
    val id: RuleId,
) {
    val phase: ParsePhase? =
        owner?.let {
            requireNotNull(it.rules.getOrNull(id.value.toInt())) { "Unknown rule ID: ${id.value}" }.phase
        }

    override fun equals(other: Any?): Boolean = other is RuleRef && owner === other.owner && id == other.id

    override fun hashCode(): Int = id.hashCode()
}

/** Resolve a rule within an exported plugin and phase of this catalog. */
fun GrammarCatalog.rule(
    plugin: String,
    name: String,
    phase: ParsePhase,
): RuleRef {
    val export =
        requireNotNull(pluginExports.singleOrNull { "${it.group}/${it.member}" == plugin }) {
            "Unknown or ambiguous plugin: $plugin"
        }
    val spec = requireNotNull(plugins.getOrNull(export.id.value.toInt())) { "Invalid plugin ID for $plugin" }
    val resolved =
        requireNotNull(
            spec.rules.singleOrNull { id ->
                val rule = requireNotNull(rules.getOrNull(id.value.toInt())) { "Invalid rule ID for $plugin" }
                rule.phase == phase && rule.name == name
            },
        ) { "Unknown or ambiguous $phase rule: $plugin/$name" }
    return RuleRef(this, resolved)
}

/** Own the entire catalog, including the rule IDs inside each plugin. */
internal fun GrammarCatalog.snapshot(): GrammarCatalog =
    GrammarCatalog(
        groups = buildList { addAll(groups) },
        pluginExports = buildList { addAll(pluginExports) },
        plugins =
            buildList {
                for (plugin in plugins) add(plugin.copy(rules = buildList { addAll(plugin.rules) }))
            },
        rules = buildList { addAll(rules) },
    )
