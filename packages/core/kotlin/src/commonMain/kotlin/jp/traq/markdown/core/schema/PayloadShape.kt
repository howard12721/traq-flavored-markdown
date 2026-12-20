@file:OptIn(SchemaIntrospectionApi::class)

package jp.traq.markdown.core.schema

import kotlin.reflect.KClass
import kotlin.reflect.KProperty1

/** Low-level access for codecs that inspect field layouts and construct records dynamically. */
@RequiresOptIn(
    message = "This API is intended for implementations that interpret payload schemas.",
    level = RequiresOptIn.Level.ERROR,
)
@Retention(AnnotationRetention.BINARY)
@Target(AnnotationTarget.PROPERTY, AnnotationTarget.FUNCTION)
annotation class SchemaIntrospectionApi

/** A value's structure, shared by document snapshots and consumers of the schema. */
sealed class PayloadShape<T>(
    internal val needsCopy: Boolean = false,
) {
    internal open fun snapshot(
        value: T,
        budget: PayloadBudget,
    ): T = value

    /** Return a detached value from an already validated snapshot. */
    internal open fun copy(value: T): T = value
}

data object StringShape : PayloadShape<String>() {
    internal override fun snapshot(
        value: String,
        budget: PayloadBudget,
    ): String {
        budget.string(value)
        return value
    }
}

data object BooleanShape : PayloadShape<Boolean>()

/** Nonnegative integers up to Int.MAX_VALUE. */
data object IntShape : PayloadShape<Int>() {
    internal override fun snapshot(
        value: Int,
        budget: PayloadBudget,
    ): Int {
        require(value >= 0) { "Invalid IntShape value: $value" }
        return value
    }
}

/** Unsigned 32-bit integers stored in a Kotlin Long. */
data object LongShape : PayloadShape<Long>() {
    internal override fun snapshot(
        value: Long,
        budget: PayloadBudget,
    ): Long {
        require(value in 0..0xffffffffL) { "Invalid LongShape value: $value" }
        return value
    }
}

/** Finite floating-point values. */
data object DoubleShape : PayloadShape<Double>() {
    internal override fun snapshot(
        value: Double,
        budget: PayloadBudget,
    ): Double {
        require(value.isFinite()) { "Invalid DoubleShape value: $value" }
        return value
    }
}

class Enumeration<T : Enum<T>>(
    vararg entries: Pair<String, T>,
) : PayloadShape<T>() {
    private val values = entries.toMap()

    init {
        require(values.isNotEmpty() && values.size == entries.size && values.values.toSet().size == entries.size)
    }

    @SchemaIntrospectionApi
    fun entries(): Map<String, T> = values.toMap()

    internal override fun snapshot(
        value: T,
        budget: PayloadBudget,
    ): T {
        require(value in values.values) { "Unregistered enum value: $value" }
        return value
    }
}

class NullableShape<T : Any>(
    val inner: PayloadShape<T>,
) : PayloadShape<T?>(inner.needsCopy) {
    internal override fun snapshot(
        value: T?,
        budget: PayloadBudget,
    ): T? = value?.let { inner.snapshot(it, budget) }

    internal override fun copy(value: T?): T? = value?.let(inner::copy)
}

class ListShape<T>(
    val element: PayloadShape<T>,
) : PayloadShape<List<T>>(true) {
    internal override fun snapshot(
        value: List<T>,
        budget: PayloadBudget,
    ): List<T> {
        budget.list(value.size)
        return value.map { element.snapshot(it, budget) }
    }

    internal override fun copy(value: List<T>): List<T> = value.map(element::copy)
}

class Choice<T : Any>(
    vararg variants: Pair<String, RecordShape<out T>>,
) : PayloadShape<T>(variants.any { it.second.needsCopy }) {
    private val branches = variants.toMap()
    private val tags = branches.entries.associate { (tag, shape) -> shape.type to tag }

    init {
        require(branches.isNotEmpty() && branches.size == variants.size)
        require(tags.size == variants.size) { "Duplicate variant type" }
    }

    @SchemaIntrospectionApi
    fun variants(): Map<String, RecordShape<out T>> = branches.toMap()

    @SchemaIntrospectionApi
    fun variantTag(value: T): String = requireNotNull(tags[value::class]) { "Unknown variant" }

    internal override fun snapshot(
        value: T,
        budget: PayloadBudget,
    ): T = branch(value).snapshotChecked(value, budget)

    internal override fun copy(value: T): T = if (needsCopy) branch(value).copyChecked(value) else value

    private fun branch(value: T) = branches.getValue(variantTag(value))
}

/** Each field is a typed key into the values supplied to a record constructor. */
class Field<T : Any, V> internal constructor(
    @SchemaIntrospectionApi
    val index: Int,
    @SchemaIntrospectionApi
    val name: String,
    @SchemaIntrospectionApi
    val property: KProperty1<T, V>,
    @SchemaIntrospectionApi
    val shape: PayloadShape<V>,
) {
    internal fun snapshot(
        value: T,
        budget: PayloadBudget,
    ): V = shape.snapshot(property.get(value), budget)

    internal fun copy(value: T): V = shape.copy(property.get(value))
}

class FieldValues<T : Any> internal constructor(
    private val fields: List<Field<T, *>>,
    private val values: Array<Any?>,
) {
    @Suppress("UNCHECKED_CAST")
    operator fun <V> get(field: Field<T, V>): V {
        require(fields.getOrNull(field.index) === field) { "Field belongs to another record" }
        return values[field.index] as V
    }
}

class RecordBuilder<T : Any>
    @PublishedApi
    internal constructor(
        private val type: KClass<T>,
        private val immutable: Boolean,
    ) {
        private val fields = mutableListOf<Field<T, *>>()

        fun <V> field(
            property: KProperty1<T, V>,
            shape: PayloadShape<V>,
        ): Field<T, V> = field(property.name, property, shape)

        /** Keep the schema field name stable when a Kotlin property is renamed. */
        fun <V> field(
            name: String,
            property: KProperty1<T, V>,
            shape: PayloadShape<V>,
        ): Field<T, V> {
            require(fields.none { it.name == name || it.property.name == property.name }) { "Duplicate field: $name" }
            return Field(fields.size, name, property, shape).also { fields.add(it) }
        }

        fun construct(create: (FieldValues<T>) -> T): RecordShape<T> = RecordShape(type, fields.toList(), immutable, create)
    }

/** Only opt into sharing records whose properties cannot be reassigned. Nested values still follow their own shapes. */
inline fun <reified T : Any> record(
    immutable: Boolean = false,
    build: RecordBuilder<T>.() -> RecordShape<T>,
): RecordShape<T> = RecordBuilder(T::class, immutable).build()

inline fun <reified T : Any, V> record(
    property: KProperty1<T, V>,
    shape: PayloadShape<V>,
    crossinline create: (V) -> T,
): RecordShape<T> =
    record<T> {
        val key = field(property, shape)
        construct { create(it[key]) }
    }

/** A single immutable property, as emitted for generated plugin records. */
inline fun <reified T : Any, V> immutableRecord(
    name: String,
    property: KProperty1<T, V>,
    shape: PayloadShape<V>,
    crossinline create: (V) -> T,
): RecordShape<T> =
    record<T>(immutable = true) {
        val key = field(name, property, shape)
        construct { create(it[key]) }
    }

/** For fieldless immutable objects only. */
inline fun <reified T : Any> singleton(value: T): RecordShape<T> = record<T>(immutable = true) { construct { value } }

class RecordShape<T : Any> internal constructor(
    internal val type: KClass<T>,
    private val fields: List<Field<T, *>>,
    immutable: Boolean,
    private val create: (FieldValues<T>) -> T,
) : PayloadShape<T>(!immutable || fields.any { it.shape.needsCopy }) {
    @SchemaIntrospectionApi
    fun fields(): List<Field<T, *>> = fields.toList()

    @SchemaIntrospectionApi
    fun accepts(value: Any): Boolean = type.isInstance(value)

    @SchemaIntrospectionApi
    fun construct(values: Array<Any?>): T {
        require(values.size == fields.size)
        return create(FieldValues(fields, values))
    }

    @Suppress("UNCHECKED_CAST")
    private fun checked(value: Any): T {
        require(accepts(value)) { "Payload does not match the registered node kind" }
        return value as T
    }

    internal fun snapshotChecked(
        value: Any,
        budget: PayloadBudget,
    ): T = snapshot(checked(value), budget)

    internal fun copyChecked(value: Any): T = copy(checked(value))

    internal override fun copy(value: T): T = if (needsCopy) construct(Array(fields.size) { fields[it].copy(value) }) else value

    internal override fun snapshot(
        value: T,
        budget: PayloadBudget,
    ): T {
        if (needsCopy) return construct(Array(fields.size) { fields[it].snapshot(value, budget) })
        for (field in fields) field.snapshot(value, budget)
        return value
    }
}
