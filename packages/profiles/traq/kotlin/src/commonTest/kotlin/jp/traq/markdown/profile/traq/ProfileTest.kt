package jp.traq.markdown.profile.traq

import jp.traq.markdown.core.*
import jp.traq.markdown.plugins.commonmark.*
import jp.traq.markdown.plugins.commonmark.Syntax.CORE
import jp.traq.markdown.plugins.extensions.*
import jp.traq.markdown.plugins.traq.*
import jp.traq.markdown.plugins.traq.Syntax.STAMP
import kotlin.test.*
import jp.traq.markdown.plugins.commonmark.List as MarkdownList

class ProfileTest {
    private fun node(
        kind: String,
        data: Payload,
        vararg children: MutableNode,
    ) = MutableNode(kind, Span(0, 0), data, children.toMutableList())

    private fun document(vararg roots: MutableNode) = schema.createDocument(MutableDocument("", roots.toMutableList()))

    @Test
    fun v1IncludesTraqStampsBeforeCommonMarkEntities() {
        val recipe = v1
        assertSame(recipe, v1)
        assertContains(recipe.plugins, CORE)
        assertContains(recipe.plugins, STAMP)
        assertTrue(recipe.before.any { it.rule == "$STAMP/stamp" && it.anchor == "$CORE/entity" })
    }

    @Test
    fun combinesCommonMarkAndTraqDefinitions() {
        val stamp = Stamp(StampEffects(emptyList(), StampSize.NONE), StampKind.Normal("x"), ":x:")
        val inline = node("traq.stamp", stamp)
        val paragraph = node("commonmark.paragraph", Paragraph, inline)
        val original = document(paragraph)
        assertEquals(
            stamp,
            original.children
                .single()
                .children
                .single()
                .requirePayload<Stamp>(),
        )
        assertEquals(
            stamp,
            schema
                .createDocument(original.toMutable())
                .children
                .single()
                .children
                .single()
                .payload,
        )
        assertFailsWith<ValidationError> { document(node("commonmark.blockquote", Blockquote, inline)) }
        assertFailsWith<ValidationError> { document(node("commonmark.paragraph", Paragraph, paragraph)) }
        assertFailsWith<ValidationError> { document(node("commonmark.paragraph", Paragraph, node("extensions.cell", Cell))) }
        assertFailsWith<ValidationError> { document(node("commonmark.text", Text(""), inline)) }
        assertFailsWith<IllegalArgumentException> { Heading(7) }
    }

    @Test
    fun validatesStringsInGeneratedStampVariants() {
        val effects = StampEffects(emptyList(), StampSize.NONE)
        for (kind in listOf(StampKind.Normal("\uD800"), StampKind.User("\uD800"))) {
            val stamp = Stamp(effects, kind, ":x:")
            val error = assertFailsWith<ValidationError> { document(node("traq.stamp", stamp)) }
            assertEquals(ValidationError.Code.INVALID_UTF8, error.code)
            assertEquals("$.children[0].data", error.path)
        }
    }

    @Test
    fun checksListItemsAndBlockContent() {
        val list = MarkdownList(ListKind.Bullet(BulletMarker.DASH), true)
        val paragraph = node("commonmark.paragraph", Paragraph)
        val item = node("commonmark.list_item", ListItem, paragraph)
        assertEquals(3, document(node("commonmark.list", list, item)).nodeCount)
        assertFailsWith<ValidationError> { document(node("commonmark.list", list)) }
        assertFailsWith<ValidationError> { document(node("commonmark.list", list, paragraph)) }
    }

    @Test
    fun checksTableSequenceAndColumnCount() {
        fun cell() = node("extensions.cell", Cell)

        fun header() = node("extensions.header_row", HeaderRow, cell())

        fun row() = node("extensions.row", Row, cell())

        fun table(vararg children: MutableNode) = node("extensions.table", Table(listOf(null)), *children)
        val original = document(table(header(), row()))
        assertEquals(5, original.nodeCount)
        val draft = original.toMutable()
        val tableNode = draft.children.single()
        tableNode.payload = Table(listOf(null, null))
        val error = assertFailsWith<ValidationError> { schema.createDocument(draft) }
        assertEquals("$.children[0].children", error.path)
        assertEquals(tableNode.span, error.span)
        assertFailsWith<ValidationError> { document(table()) }
        assertFailsWith<ValidationError> { document(table(row())) }
        assertFailsWith<ValidationError> { document(table(header(), header())) }
        assertFailsWith<ValidationError> { document(table(header(), node("extensions.row", Row, cell(), cell()))) }
        assertFailsWith<ValidationError> { document(table(header(), node("extensions.row", Row, header()))) }
        assertFailsWith<ValidationError> { document(table(node("extensions.table_header_row", HeaderRow, cell()))) }
    }
}
