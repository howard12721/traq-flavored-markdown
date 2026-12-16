@file:OptIn(SchemaIntrospectionApi::class)

package jp.traq.markdown.sdk.internal

import jp.traq.markdown.core.DocumentSchema
import jp.traq.markdown.core.Payload
import jp.traq.markdown.core.schema.SchemaIntrospectionApi
import jp.traq.markdown.core.schema.StringShape
import kotlinx.serialization.json.*

/** Bind runtime kind IDs to the schema's typed fields once, before opening a session. */
internal class BinaryLayout(
    layout: JsonArray,
    internal val inputLimit: Int,
    internal val outputLimit: Int,
    val schema: DocumentSchema,
    sourceTextKind: String? = null,
) {
    init {
        require(layout.size <= 65536 && inputLimit > 0 && outputLimit > 0)
    }

    internal val kinds =
        layout.map { entry ->
            val pair = entry.jsonArray
            require(pair.size == 2 && pair[0].jsonPrimitive.isString)
            val name = pair[0].jsonPrimitive.content
            require(schema.canonicalKind(name) == name) { "TFMB layout requires a canonical node kind: $name" }
            val shape = requireNotNull(schema.payloadShape(name)) { "Unknown TFMB kind: $name" }
            val format = bindRecord<Payload>(shape)
            require(format.layout == pair[1]) { "Incompatible TFMB layout for $name" }
            if (name == sourceTextKind) {
                require(shape.fields().singleOrNull()?.shape == StringShape) { "TFMB source text requires one string field" }
            }
            name to format
        }
    internal val ids = kinds.mapIndexed { i, (name, _) -> name to i }.toMap()
    val sourceTextId = sourceTextKind?.let { requireNotNull(ids[it]) { "Unknown TFMB source text kind: $it" } }

    init {
        require(ids.size == kinds.size) { "Duplicate TFMB kind" }
    }
}
