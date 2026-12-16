package jp.traq.markdown.core

import jp.traq.markdown.core.schema.NodeDefinition
import jp.traq.markdown.core.schema.RecordShape
import jp.traq.markdown.core.schema.SchemaIntrospectionApi

data class DocumentLimits(
    val sourceBytes: Int,
    val payloadBytes: Int,
    val nodes: Int,
    val depth: Int,
)

class DocumentSchema(
    definitions: Map<String, NodeDefinition>,
    aliases: Map<String, String> = emptyMap(),
) {
    private val definitions = definitions.toMap()
    private val aliases = aliases.toMap()

    init {
        require(aliases.all { [alias, kind] -> alias !in definitions && kind in definitions }) {
            "Invalid node alias"
        }
    }

    fun canonicalKind(kind: String): String = aliases[kind] ?: kind

    operator fun contains(kind: String): Boolean = canonicalKind(kind) in definitions

    @SchemaIntrospectionApi
    fun payloadShape(kind: String): RecordShape<out Payload>? = definitions[canonicalKind(kind)]?.payload

    operator fun plus(other: DocumentSchema): DocumentSchema {
        require(definitions.keys.intersect(other.definitions.keys).isEmpty()) { "Duplicate node kind" }
        require(aliases.keys.intersect(other.aliases.keys).isEmpty()) { "Duplicate node alias" }
        return DocumentSchema(definitions + other.definitions, aliases + other.aliases)
    }

    /** Validate and copy an independent draft. */
    fun createDocument(draft: MutableDocument): Document = snapshotDraft(draft)

    internal fun requireDefinition(
        kind: String,
        path: String,
    ): NodeDefinition = definitions[kind] ?: throw ValidationError("$path.kind", "Unknown node kind: $kind")
}
