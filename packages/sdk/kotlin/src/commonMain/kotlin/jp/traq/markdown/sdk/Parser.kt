package jp.traq.markdown.sdk

import jp.traq.markdown.core.Document
import jp.traq.markdown.core.Node
import jp.traq.markdown.sdk.internal.ParserSession
import jp.traq.markdown.sdk.spi.ParseMode

class ParsedSyntax internal constructor(
    val document: Document,
    syntax: SyntaxRecords,
) {
    val detachedMarkers: List<SyntaxMarker> = syntax.detached
    private val records = syntax.nodes

    fun syntaxFor(node: Node): SourceSyntax? = records[document.indexOf(node)]
}

/**
 * A parser borrowed from runtime [R]. Use Parser<*> for helpers that only need
 * the shared parsing operations. The host releases the handle on block exit.
 */
@MarkdownDsl
class Parser<R : Any>
    internal constructor(
        internal val session: ParserSession<*>,
    ) {
        fun parse(source: String): Document = session.parse(source, ParseMode.DOCUMENT)

        fun parseInline(source: String): Document = session.parse(source, ParseMode.INLINE)

        fun parseWithSyntax(source: String) = session.parseWithSyntax(source, ParseMode.DOCUMENT)

        fun parseInlineWithSyntax(source: String) = session.parseWithSyntax(source, ParseMode.INLINE)
    }
