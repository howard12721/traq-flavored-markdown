// Generated from Rust contracts. Do not edit.
package jp.traq.markdown.plugins.commonmark

import jp.traq.markdown.core.*
import jp.traq.markdown.core.schema.*

data object Blockquote : Payload

data class CodeBlock(
    val fenced: Boolean,
    val info: String,
    val literal: String,
) : Payload

data object Emphasis : Payload

data object Hardbreak : Payload

data class Heading(
    val level: Int,
) : Payload {
    init {
        require(level >= 1 && level <= 6)
    }
}

data class HtmlBlock(
    val literal: String,
) : Payload

data class HtmlInline(
    val literal: String,
) : Payload

data class Image(
    val destination: String,
    val labelSource: String,
    val title: String?,
) : Payload

data class InlineCode(
    val literal: String,
) : Payload

data class Link(
    val destination: LinkDestination,
    val form: LinkForm,
    val title: String?,
) : Payload

data class LinkDestination(
    val kind: LinkDestinationKind,
    val url: String,
)

enum class LinkDestinationKind {
    ABSOLUTE,
    RELATIVE,
    SCHEME_RELATIVE,
    BARE_DOMAIN,
    EMAIL,
}

enum class LinkForm {
    EXPLICIT,
    AUTOLINK,
    LINKIFY,
}

data class MarkdownList(
    val kind: ListKind,
    val tight: Boolean,
) : Payload

enum class BulletMarker {
    DASH,
    PLUS,
    ASTERISK,
}

sealed interface ListKind {
    data class Ordered(
        val delimiter: OrderedDelimiter,
        val start: Int,
    ) : ListKind {
        init {
            require(start >= 0 && start <= 999999999)
        }
    }

    data class Bullet(
        val marker: BulletMarker,
    ) : ListKind
}

enum class OrderedDelimiter {
    PERIOD,
    PARENTHESIS,
}

data object ListItem : Payload

data object Paragraph : Payload

data object Softbreak : Payload

data object Strong : Payload

data class Text(
    val value: String,
) : Payload

data class ThematicBreak(
    val marker: String,
) : Payload

fun DocumentBuilder.node(span: Span, payload: Blockquote, children: (DocumentBuilder.() -> Unit)? = null) =
    node("commonmark.blockquote", span, payload, children)

fun DocumentBuilder.node(span: Span, payload: CodeBlock) =
    node("commonmark.code_block", span, payload)

fun DocumentBuilder.node(span: Span, payload: Emphasis, children: (DocumentBuilder.() -> Unit)? = null) =
    node("commonmark.emphasis", span, payload, children)

fun DocumentBuilder.node(span: Span, payload: Hardbreak) =
    node("commonmark.hardbreak", span, payload)

fun DocumentBuilder.node(span: Span, payload: Heading, children: (DocumentBuilder.() -> Unit)? = null) =
    node("commonmark.heading", span, payload, children)

fun DocumentBuilder.node(span: Span, payload: HtmlBlock) =
    node("commonmark.html_block", span, payload)

fun DocumentBuilder.node(span: Span, payload: HtmlInline) =
    node("commonmark.html_inline", span, payload)

fun DocumentBuilder.node(span: Span, payload: Image, children: (DocumentBuilder.() -> Unit)? = null) =
    node("commonmark.image", span, payload, children)

fun DocumentBuilder.node(span: Span, payload: InlineCode) =
    node("commonmark.inline_code", span, payload)

fun DocumentBuilder.node(span: Span, payload: Link, children: (DocumentBuilder.() -> Unit)? = null) =
    node("commonmark.link", span, payload, children)

fun DocumentBuilder.node(span: Span, payload: MarkdownList, children: (DocumentBuilder.() -> Unit)? = null) =
    node("commonmark.list", span, payload, children)

fun DocumentBuilder.node(span: Span, payload: ListItem, children: (DocumentBuilder.() -> Unit)? = null) =
    node("commonmark.list_item", span, payload, children)

fun DocumentBuilder.node(span: Span, payload: Paragraph, children: (DocumentBuilder.() -> Unit)? = null) =
    node("commonmark.paragraph", span, payload, children)

fun DocumentBuilder.node(span: Span, payload: Softbreak) =
    node("commonmark.softbreak", span, payload)

fun DocumentBuilder.node(span: Span, payload: Strong, children: (DocumentBuilder.() -> Unit)? = null) =
    node("commonmark.strong", span, payload, children)

fun DocumentBuilder.node(span: Span, payload: Text) =
    node("commonmark.text", span, payload)

fun DocumentBuilder.node(span: Span, payload: ThematicBreak) =
    node("commonmark.thematic_break", span, payload)

val schema = DocumentSchema(mapOf(
    "commonmark.blockquote" to nodeDefinition<Blockquote>("block", Children.Roles(listOf("block"), false),
        payload = singleton(Blockquote),
    ),
    "commonmark.code_block" to nodeDefinition<CodeBlock>("block", Children.Leaf,
        payload = record<CodeBlock>(immutable = true) {
            val fencedField = field("fenced", CodeBlock::fenced, BooleanShape)
            val infoField = field("info", CodeBlock::info, StringShape)
            val literalField = field("literal", CodeBlock::literal, StringShape)
            construct { CodeBlock(fenced = it[fencedField], info = it[infoField], literal = it[literalField]) }
        },
    ),
    "commonmark.emphasis" to nodeDefinition<Emphasis>("inline", Children.Roles(listOf("inline"), false),
        payload = singleton(Emphasis),
    ),
    "commonmark.hardbreak" to nodeDefinition<Hardbreak>("inline", Children.Leaf,
        payload = singleton(Hardbreak),
    ),
    "commonmark.heading" to nodeDefinition<Heading>("block", Children.Roles(listOf("inline"), false),
        payload = immutableRecord("level", Heading::level, IntShape, ::Heading),
    ),
    "commonmark.html_block" to nodeDefinition<HtmlBlock>("block", Children.Leaf,
        payload = immutableRecord("literal", HtmlBlock::literal, StringShape, ::HtmlBlock),
    ),
    "commonmark.html_inline" to nodeDefinition<HtmlInline>("inline", Children.Leaf,
        payload = immutableRecord("literal", HtmlInline::literal, StringShape, ::HtmlInline),
    ),
    "commonmark.image" to nodeDefinition<Image>("inline", Children.Roles(listOf("inline"), false),
        payload = record<Image>(immutable = true) {
            val destinationField = field("destination", Image::destination, StringShape)
            val labelSourceField = field("labelSource", Image::labelSource, StringShape)
            val titleField = field("title", Image::title, NullableShape(StringShape))
            construct { Image(destination = it[destinationField], labelSource = it[labelSourceField], title = it[titleField]) }
        },
    ),
    "commonmark.inline_code" to nodeDefinition<InlineCode>("inline", Children.Leaf,
        payload = immutableRecord("literal", InlineCode::literal, StringShape, ::InlineCode),
    ),
    "commonmark.link" to nodeDefinition<Link>("inline", Children.Roles(listOf("inline"), false),
        payload = record<Link>(immutable = true) {
            val destinationField = field("destination", Link::destination, record<LinkDestination>(immutable = true) {
                val kindField = field("kind", LinkDestination::kind, Enumeration(
                    "absolute" to LinkDestinationKind.ABSOLUTE,
                    "relative" to LinkDestinationKind.RELATIVE,
                    "schemeRelative" to LinkDestinationKind.SCHEME_RELATIVE,
                    "bareDomain" to LinkDestinationKind.BARE_DOMAIN,
                    "email" to LinkDestinationKind.EMAIL,
                ))
                val urlField = field("url", LinkDestination::url, StringShape)
                construct { LinkDestination(kind = it[kindField], url = it[urlField]) }
            })
            val formField = field("form", Link::form, Enumeration(
                "explicit" to LinkForm.EXPLICIT,
                "autolink" to LinkForm.AUTOLINK,
                "linkify" to LinkForm.LINKIFY,
            ))
            val titleField = field("title", Link::title, NullableShape(StringShape))
            construct { Link(destination = it[destinationField], form = it[formField], title = it[titleField]) }
        },
    ),
    "commonmark.list" to nodeDefinition<MarkdownList>("block", Children.Types(listOf("commonmark.list_item"), true),
        payload = record<MarkdownList>(immutable = true) {
            val kindField = field("kind", MarkdownList::kind, Choice<ListKind>(
                "ordered" to record<ListKind.Ordered>(immutable = true) {
                    val delimiterField = field("delimiter", ListKind.Ordered::delimiter, Enumeration(
                        "period" to OrderedDelimiter.PERIOD,
                        "parenthesis" to OrderedDelimiter.PARENTHESIS,
                    ))
                    val startField = field("start", ListKind.Ordered::start, IntShape)
                    construct { ListKind.Ordered(delimiter = it[delimiterField], start = it[startField]) }
                },
                "bullet" to record<ListKind.Bullet>(immutable = true) {
                    val markerField = field("marker", ListKind.Bullet::marker, Enumeration(
                        "-" to BulletMarker.DASH,
                        "+" to BulletMarker.PLUS,
                        "*" to BulletMarker.ASTERISK,
                    ))
                    construct { ListKind.Bullet(marker = it[markerField]) }
                },
            ))
            val tightField = field("tight", MarkdownList::tight, BooleanShape)
            construct { MarkdownList(kind = it[kindField], tight = it[tightField]) }
        },
    ),
    "commonmark.list_item" to nodeDefinition<ListItem>("structural", Children.Roles(listOf("block"), false),
        payload = singleton(ListItem),
    ),
    "commonmark.paragraph" to nodeDefinition<Paragraph>("block", Children.Roles(listOf("inline"), false),
        payload = singleton(Paragraph),
    ),
    "commonmark.softbreak" to nodeDefinition<Softbreak>("inline", Children.Leaf,
        payload = singleton(Softbreak),
    ),
    "commonmark.strong" to nodeDefinition<Strong>("inline", Children.Roles(listOf("inline"), false),
        payload = singleton(Strong),
    ),
    "commonmark.text" to nodeDefinition<Text>("inline", Children.Leaf,
        payload = immutableRecord("value", Text::value, StringShape, ::Text),
    ),
    "commonmark.thematic_break" to nodeDefinition<ThematicBreak>("block", Children.Leaf,
        payload = immutableRecord("marker", ThematicBreak::marker, StringShape, ::ThematicBreak),
    ),
))
