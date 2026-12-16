// Generated from Rust contracts. Do not edit.
package jp.traq.markdown.plugins.extensions

import jp.traq.markdown.core.*
import jp.traq.markdown.core.schema.*

data class BlockMath(
    val tex: String,
) : Payload

data object Cell : Payload

data object HeaderRow : Payload

data class InlineMath(
    val tex: String,
) : Payload

data object Mark : Payload

data object Row : Payload

data object Strikethrough : Payload

data class Table(
    val alignments: kotlin.collections.List<Alignment?>,
) : Payload {
    init {
        require(alignments.size >= 1)
    }
}

enum class Alignment {
    LEFT,
    CENTER,
    RIGHT,
}

fun DocumentBuilder.node(span: Span, payload: BlockMath) =
    node("extensions.block_math", span, payload)

fun DocumentBuilder.node(span: Span, payload: Cell, children: (DocumentBuilder.() -> Unit)? = null) =
    node("extensions.cell", span, payload, children)

fun DocumentBuilder.node(span: Span, payload: HeaderRow, children: (DocumentBuilder.() -> Unit)? = null) =
    node("extensions.header_row", span, payload, children)

fun DocumentBuilder.node(span: Span, payload: InlineMath) =
    node("extensions.inline_math", span, payload)

fun DocumentBuilder.node(span: Span, payload: Mark, children: (DocumentBuilder.() -> Unit)? = null) =
    node("extensions.mark", span, payload, children)

fun DocumentBuilder.node(span: Span, payload: Row, children: (DocumentBuilder.() -> Unit)? = null) =
    node("extensions.row", span, payload, children)

fun DocumentBuilder.node(span: Span, payload: Strikethrough, children: (DocumentBuilder.() -> Unit)? = null) =
    node("extensions.strikethrough", span, payload, children)

fun DocumentBuilder.node(span: Span, payload: Table, children: (DocumentBuilder.() -> Unit)? = null) =
    node("extensions.table", span, payload, children)

val schema = DocumentSchema(mapOf(
    "extensions.block_math" to nodeDefinition<BlockMath>("block", Children.Leaf,
        payload = immutableRecord("tex", BlockMath::tex, StringShape, ::BlockMath),
    ),
    "extensions.cell" to nodeDefinition<Cell>("structural", Children.Roles(listOf("inline"), false),
        payload = singleton(Cell),
    ),
    "extensions.header_row" to nodeDefinition<HeaderRow>("structural", Children.Types(listOf("extensions.cell"), true),
        payload = singleton(HeaderRow),
    ),
    "extensions.inline_math" to nodeDefinition<InlineMath>("inline", Children.Leaf,
        payload = immutableRecord("tex", InlineMath::tex, StringShape, ::InlineMath),
    ),
    "extensions.mark" to nodeDefinition<Mark>("inline", Children.Roles(listOf("inline"), false),
        payload = singleton(Mark),
    ),
    "extensions.row" to nodeDefinition<Row>("structural", Children.Types(listOf("extensions.cell"), true),
        payload = singleton(Row),
    ),
    "extensions.strikethrough" to nodeDefinition<Strikethrough>("inline", Children.Roles(listOf("inline"), false),
        payload = singleton(Strikethrough),
    ),
    "extensions.table" to nodeDefinition<Table>("block", Children.Sequence(listOf("extensions.header_row"), "extensions.row"),
        payload = immutableRecord("alignments", Table::alignments, ListShape(NullableShape(Enumeration(
            "left" to Alignment.LEFT,
            "center" to Alignment.CENTER,
            "right" to Alignment.RIGHT,
        ))), ::Table),
        arity = { it.alignments.size },
    ),
))
