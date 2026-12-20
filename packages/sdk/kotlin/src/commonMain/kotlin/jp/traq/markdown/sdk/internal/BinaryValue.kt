@file:OptIn(SchemaIntrospectionApi::class)

package jp.traq.markdown.sdk.internal

import jp.traq.markdown.core.schema.*
import kotlinx.serialization.json.*

/** Bound once per layout. The frame path uses typed fields without inspecting JSON. */
internal class BinaryValue<T>(
    val layout: JsonElement,
    val read: (FrameReader) -> T,
    val write: (FrameWriter, T) -> Unit,
    val minimumBytes: Int = 1,
)

private fun tagged(
    name: String,
    value: JsonElement,
) = JsonObject(mapOf(name to value))

// Each sealed shape fixes its value type, including the element type of a container.
@Suppress("UNCHECKED_CAST")
private fun <T> bind(shape: PayloadShape<T>): BinaryValue<T> =
    when (shape) {
        StringShape -> {
            BinaryValue(JsonPrimitive("string"), FrameReader::string, FrameWriter::string)
        }

        BooleanShape -> {
            BinaryValue(JsonPrimitive("boolean"), FrameReader::boolean, FrameWriter::boolean)
        }

        IntShape -> {
            BinaryValue(
                JsonPrimitive("uint"),
                { reader -> reader.uint().also { check(it <= Int.MAX_VALUE) }.toInt() },
                { writer, value -> writer.uint(value.toLong()) },
            )
        }

        LongShape -> {
            BinaryValue(JsonPrimitive("uint"), FrameReader::uint, FrameWriter::uint)
        }

        DoubleShape -> {
            BinaryValue(JsonPrimitive("float"), FrameReader::double, FrameWriter::double, 8)
        }

        is NullableShape<*> -> {
            nullable(bind(shape.inner))
        }

        is ListShape<*> -> {
            list(bind(shape.element))
        }

        is Enumeration<*> -> {
            enumeration(shape)
        }

        is Choice<*> -> {
            choice(shape)
        }

        is RecordShape<*> -> {
            bindRecord(shape)
        }
    } as BinaryValue<T>

private fun <T : Any> nullable(inner: BinaryValue<T>) =
    BinaryValue<T?>(
        tagged("nullable", inner.layout),
        { if (it.boolean()) inner.read(it) else null },
        { writer, value ->
            writer.boolean(value != null)
            if (value != null) inner.write(writer, value)
        },
    )

private fun <T> list(element: BinaryValue<T>) =
    BinaryValue<List<T>>(
        tagged("array", element.layout),
        { reader -> reader.list(element.minimumBytes) { element.read(reader) } },
        { writer, values -> writer.list(values) { element.write(writer, it) } },
    )

private fun <T : Enum<T>> enumeration(shape: Enumeration<T>): BinaryValue<T> {
    val entries = shape.entries().toList().sortedBy { it.first }
    val indices = entries.mapIndexed { index, entry -> entry.second to index.toLong() }.toMap()
    return BinaryValue(
        tagged("variants", JsonArray(entries.map { JsonPrimitive(it.first) })),
        { checkNotNull(entries.getOrNull(it.uint().toInt())).second },
        { writer, value -> writer.uint(requireNotNull(indices[value])) },
    )
}

private fun <T : Any> choice(shape: Choice<T>): BinaryValue<T> {
    val variants = shape.variants().toList().sortedBy { it.first }
    val indices = variants.mapIndexed { index, (tag, _) -> tag to index }.toMap()
    val branches = variants.map { (tag, record) -> bindRecord<T>(record, tag) }
    return BinaryValue(
        tagged("choice", JsonArray(branches.map { it.layout })),
        { reader -> checkNotNull(branches.getOrNull(reader.uint().toInt())).read(reader) },
        { writer, value ->
            val index = indices.getValue(shape.variantTag(value))
            writer.uint(index.toLong())
            branches[index].write(writer, value)
        },
    )
}

private class BinaryField<T : Any>(
    val name: String,
    val index: Int,
    val value: BinaryValue<*>,
    val write: (FrameWriter, T) -> Unit,
)

private fun <T : Any, V> bindField(field: Field<T, V>): BinaryField<T> {
    val value = bind(field.shape)
    return BinaryField(field.name, field.index, value) { writer, record ->
        value.write(writer, field.property.get(record))
    }
}

internal fun <T : Any> bindRecord(
    shape: RecordShape<out T>,
    tag: String? = null,
): BinaryValue<T> {
    // The type check before writing protects access to the concrete record's properties.
    @Suppress("UNCHECKED_CAST")
    val fields = (shape as RecordShape<T>).fields().map { bindField(it) }.sortedBy { it.name }

    fun member(
        name: String,
        layout: JsonElement,
    ) = JsonArray(listOf(JsonPrimitive(name), layout))

    val members = fields.mapTo(mutableListOf()) { member(it.name, it.value.layout) }
    if (tag != null) {
        val index = fields.binarySearchBy("type") { it.name }
        require(index < 0) { "Variant field conflicts with the type tag" }
        members.add(-index - 1, member("type", tagged("literal", JsonPrimitive(tag))))
    }
    val layoutObject = tagged("object", JsonArray(members))
    if (fields.isEmpty()) {
        val singleton = shape.construct(emptyArray())
        return BinaryValue(layoutObject, { singleton }, { _, value -> require(shape.accepts(value)) }, minimumBytes = 0)
    }
    return BinaryValue(
        layoutObject,
        { reader ->
            val values = arrayOfNulls<Any?>(fields.size)
            for (field in fields) values[field.index] = field.value.read(reader)
            shape.construct(values)
        },
        { writer, value ->
            require(shape.accepts(value))
            for (field in fields) field.write(writer, value)
        },
        minimumBytes = fields.sumOf { it.value.minimumBytes },
    )
}
