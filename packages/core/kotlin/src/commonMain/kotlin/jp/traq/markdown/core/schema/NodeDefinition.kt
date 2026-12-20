package jp.traq.markdown.core.schema

import jp.traq.markdown.core.*

/** A typed payload and child policy registered under one node kind. */
class NodeDefinition
    @PublishedApi
    internal constructor(
        internal val role: String,
        children: Children,
        internal val payload: RecordShape<out Payload>,
        internal val arity: ((Payload) -> Int)?,
    ) {
        internal val children =
            when (children) {
                Children.Any, Children.Leaf -> children
                is Children.Roles -> children.copy(roles = children.roles.toList())
                is Children.Types -> children.copy(types = children.types.toList())
                is Children.Sequence -> children.copy(prefix = children.prefix.toList())
            }

        internal fun detachedPayload(stored: Payload): Payload = if (payload.needsCopy) payload.copyChecked(stored) else stored
    }

/** Register the payload shape together with the structural rules for a node kind. */
inline fun <reified T : Payload> nodeDefinition(
    role: String,
    children: Children,
    payload: RecordShape<T>,
    noinline arity: ((T) -> Int)? = null,
): NodeDefinition =
    NodeDefinition(
        role,
        children,
        payload,
        arity?.let { count -> { count(it as T) } },
    )

sealed interface Children {
    data object Any : Children

    data object Leaf : Children

    data class Roles(
        val roles: List<String>,
        val nonempty: Boolean,
    ) : Children

    data class Types(
        val types: List<String>,
        val nonempty: Boolean,
    ) : Children

    data class Sequence(
        val prefix: List<String>,
        val rest: String,
    ) : Children
}
