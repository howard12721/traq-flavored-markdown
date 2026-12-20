package jp.traq.markdown.core

import jp.traq.markdown.core.schema.*

@DslMarker
annotation class DocumentDsl

/** Append siblings in source order. Each child block builds one subtree. */
@DocumentDsl
sealed interface DocumentBuilder {
    fun node(
        kind: String,
        span: Span,
        payload: Payload,
        children: (DocumentBuilder.() -> Unit)? = null,
    )
}

/** Construct a validated document directly, without an intermediate mutable tree. */
fun DocumentSchema.buildDocument(
    source: SourceText,
    build: DocumentBuilder.() -> Unit,
): Document = Snapshot(this, source).build(build)

/** Validate drafts and incoming records while building immutable subtrees in source order. */
internal class Snapshot(
    private val schema: DocumentSchema,
    private val source: SourceText,
) {
    private val budget = PayloadBudget()
    private var size = 0

    fun build(roots: Siblings.() -> Unit): Document = Document(source, siblings(-1, Span(0, source.byteLength), 1, "$.children", roots))

    private fun siblings(
        parent: Int,
        bounds: Span,
        depth: Int,
        path: String,
        append: Siblings.() -> Unit,
    ): List<Node> {
        val nodes =
            buildList {
                val siblings = Siblings(parent, bounds, depth, path, this)
                try {
                    siblings.append()
                    siblings.finish()
                } finally {
                    siblings.close()
                }
            }
        // A single root or inline child need not retain the builder's spare capacity.
        return if (nodes.size == 1) listOf(nodes[0]) else nodes
    }

    inner class Siblings(
        private val parent: Int,
        private val bounds: Span,
        private val depth: Int,
        private val path: String,
        private val nodes: MutableList<Node>,
    ) : DocumentBuilder {
        private var active = true
        private var previous = bounds.start
        val nextPath get() = "$path[${nodes.size}]"

        fun finish() = check(active) { "Incomplete subtree" }

        fun close() {
            active = false
        }

        override fun node(
            kind: String,
            span: Span,
            payload: Payload,
            children: (DocumentBuilder.() -> Unit)?,
        ) = add(kind, span, payload, children)

        fun add(
            kind: String,
            span: Span,
            payload: Payload,
            children: (Siblings.() -> Unit)? = null,
        ) {
            check(active) { "Document builder is closed or building a child" }
            active = false
            if (depth > documentLimits.depth) limit(path, "depth")
            if (size >= documentLimits.nodes) limit(path, "nodes")
            val at = nextPath
            val canonical = schema.canonicalKind(kind)
            val definition = schema.requireDefinition(canonical, at)
            if (span.start < previous || span.end > bounds.end || span !in source) {
                throw ValidationError("$at.span", "Invalid, overlapping or out-of-bounds UTF-8 span", span = span)
            }
            previous = span.end
            val stored = budget.snapshot(definition.payload, payload, "$at.data")
            val id = size++
            val nested =
                if (children == null) {
                    emptyList()
                } else {
                    siblings(id, span, depth + 1, "$at.children", children)
                }
            if (!definition.accepts(stored, nested)) {
                throw ValidationError("$at.children", "Invalid children of $kind", span = span)
            }
            nodes.add(Node(canonical, span, definition, stored, nested, id, size, parent, nodes.size, depth))
            active = true
        }
    }
}

private fun NodeDefinition.accepts(
    payload: Payload,
    nodes: List<Node>,
): Boolean =
    when (val rule = children) {
        Children.Any -> {
            true
        }

        Children.Leaf -> {
            nodes.isEmpty()
        }

        is Children.Roles -> {
            (!rule.nonempty || nodes.isNotEmpty()) && nodes.all { it.definition.role in rule.roles }
        }

        is Children.Types -> {
            (!rule.nonempty || nodes.isNotEmpty()) && nodes.all { it.kind in rule.types }
        }

        is Children.Sequence -> {
            val width = arity?.invoke(detachedPayload(payload))
            nodes.size >= rule.prefix.size && width != 0 &&
                nodes.indices.all { index ->
                    val node = nodes[index]
                    node.kind == rule.prefix.getOrElse(index) { rule.rest } && (width == null || node.children.size == width)
                }
        }
    }

internal fun DocumentSchema.snapshotDraft(draft: MutableDocument): Document {
    val seen = mutableSetOf<MutableNode>()

    fun Snapshot.Siblings.append(nodes: List<MutableNode>) {
        for (child in nodes) {
            if (!seen.add(child)) throw ValidationError(nextPath, "Document must be a tree")
            if (child.children.isEmpty()) {
                add(child.kind, child.span, child.payload)
            } else {
                add(child.kind, child.span, child.payload) { append(child.children) }
            }
        }
    }
    return Snapshot(this, SourceText(draft.source)).build { append(draft.children) }
}
