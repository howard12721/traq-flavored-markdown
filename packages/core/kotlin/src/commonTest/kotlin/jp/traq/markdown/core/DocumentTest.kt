package jp.traq.markdown.core

import jp.traq.markdown.core.schema.*
import kotlin.test.*

class DocumentTest {
    data class Labels(
        val items: List<String>,
    ) : Payload

    data object Group : Payload

    private val schema =
        DocumentSchema(
            mapOf(
                "labels" to
                    nodeDefinition<Labels>(
                        "inline",
                        Children.Leaf,
                        payload = record(Labels::items, ListShape(StringShape), ::Labels),
                    ),
                "group" to nodeDefinition<Group>("block", Children.Any, singleton(Group)),
            ),
            aliases = mapOf("old" to "labels"),
        )

    private fun group() = MutableNode("group", Span(0, 0), Group)

    @Test
    fun buildsAndValidatesNestedNodesInSourceOrder() {
        val items = mutableListOf("a")
        val labels = Labels(items)
        val span = Span(0, 1)
        val document =
            schema.buildDocument(SourceText("ab")) {
                node("group", span, Group) { node("old", span, labels) }
                node("group", Span(1, 2), Group)
            }
        items.clear()
        val leaf =
            document.children
                .first()
                .children
                .single()
        assertEquals(Labels(mutableListOf("a")), leaf.payload)
        assertEquals("labels", leaf.kind)
        assertSame(document.children.last(), document.nextSiblingOf(document.children.first()))
        val error =
            assertFailsWith<ValidationError> {
                schema.buildDocument(SourceText("ab")) {
                    node("group", span, Group) { node("group", Span(1, 2), Group) }
                }
            }
        assertEquals("$.children[0].children[0].span", error.path)
    }

    @Test
    fun builderRejectsReentryAndUseAfterCompletion() {
        val span = Span(0, 0)
        lateinit var outer: DocumentBuilder
        val document =
            schema.buildDocument(SourceText("")) {
                outer = this
                node("group", span, Group) {
                    assertFailsWith<IllegalStateException> { outer.node("group", span, Group) }
                }
            }
        assertFailsWith<IllegalStateException> { outer.node("group", span, Group) }
        assertEquals(1, document.nodeCount)
    }

    @Test
    fun walksInSyntaxOrderWithOriginalParentsAndSiblingIndices() {
        val nested = group().also { it.children.add(group()) }
        val root = group().also { it.children.addAll(listOf(nested, group())) }
        val document = schema.createDocument(MutableDocument("", mutableListOf(root, group())))
        val visits = document.walk().toList()
        assertEquals(document.nodeCount, visits.size)
        assertEquals(listOf(1, 2, 3, 2, 1), visits.map { it.depth })
        assertEquals(listOf(0, 0, 0, 1, 1), visits.map { it.index })
        assertNull(visits.first().parent)
        assertSame(document.children.first(), visits[3].parent)
        assertSame(visits[1].node, visits[2].parent)
        assertNull(visits.last().parent)
        visits.forEachIndexed { index, visit ->
            assertEquals(index, document.indexOf(visit.node))
            assertSame(visit.parent, document.parentOf(visit.node))
            val siblings = visit.parent?.children ?: document.children
            assertSame(visit.node, siblings[visit.index])
            assertSame(siblings.getOrNull(visit.index + 1), document.nextSiblingOf(visit.node))
        }
        val rebuilt = schema.createDocument(document.toMutable())
        assertEquals(visits.map { it.node.kind }, rebuilt.walk().map { it.node.kind }.toList())
        val first = document.children.first()
        assertFailsWith<IllegalArgumentException> { rebuilt.indexOf(first) }
        assertFailsWith<IllegalArgumentException> { rebuilt.parentOf(first) }
        assertFailsWith<IllegalArgumentException> { rebuilt.nextSiblingOf(first) }
        assertSame(document.children, document.children)
        assertSame(first.children, document.children.first().children)
    }

    @Test
    fun snapshotsAndDraftsOwnTheirNestedLists() {
        val items = mutableListOf("one")
        val labels = Labels(items)
        val leaf = MutableNode("old", Span(0, 1), labels)
        val draft = MutableDocument("a", mutableListOf(MutableNode("group", leaf.span, Group, mutableListOf(leaf))))
        val first = schema.createDocument(draft)
        items.clear()
        leaf.span = Span(0, 0)
        draft.children.clear()
        draft.source = ""
        val node =
            first.children
                .single()
                .children
                .single()
        assertEquals("labels", node.kind)
        assertEquals(listOf("one"), node.requirePayload<Labels>().items)
        assertEquals("a", first.slice(node.span))
        assertEquals(2, first.nodeCount)
        assertNull(node.payloadAs<Group>())
        assertEquals("$.data", assertFailsWith<ValidationError> { node.requirePayload<Group>() }.path)

        val edited = first.toMutable()
        val editedLeaf =
            edited.children
                .single()
                .children
                .single()
        val data = editedLeaf.payload as Labels
        assertNotSame(data.items, node.requirePayload<Labels>().items)
        val changed = data.items.toMutableList().apply { add("two") }
        editedLeaf.payload = Labels(changed)
        val second = schema.createDocument(edited)
        changed.clear()
        assertEquals(listOf("one"), node.requirePayload<Labels>().items)
        val copy = second.children.single()
        assertEquals(
            listOf("one", "two"),
            copy.children
                .single()
                .requirePayload<Labels>()
                .items,
        )
    }

    @Test
    fun rejectsMismatchedPayloadsAndSurfacesValidationPaths() {
        val root = group()
        val draft = MutableDocument("日", mutableListOf(root))

        fun failure() = assertFailsWith<ValidationError> { schema.createDocument(draft) }
        root.payload = Labels(mutableListOf())
        assertEquals("$.children[0].data", failure().path)
        root.kind = "unknown"
        assertEquals("$.children[0].kind", failure().path)
        root.kind = "labels"
        root.span = Span(0, 1)
        val invalid = failure()
        assertEquals(ValidationError.Code.INVALID_DOCUMENT, invalid.code)
        assertEquals("$.children[0].span", invalid.path)
        assertEquals(root.span, invalid.span)
        root.span = Span(0, 3)
        root.children.add(group())
        assertEquals("$.children[0].children", failure().path)
        root.children.clear()
        root.payload = Labels(mutableListOf("\uD800"))
        assertEquals(ValidationError.Code.INVALID_UTF8, failure().code)
        assertEquals("$.children[0].data", failure().path)
    }

    @Test
    fun rejectsSharedNodesCyclesAndExcessiveDepthBeforeEncoding() {
        val root = group()
        val draft = MutableDocument("", mutableListOf(root, root))

        fun failure() = assertFailsWith<ValidationError> { schema.createDocument(draft) }
        assertEquals("$.children[1]", failure().path)
        draft.children.removeAt(1)
        root.children.add(root)
        assertEquals("$.children[0].children[0]", failure().path)
        root.children.clear()
        var last = root
        repeat(documentLimits.depth - 1) {
            last = group().also { last.children.add(it) }
        }
        val atLimit = schema.createDocument(draft)
        assertEquals(documentLimits.depth, atLimit.nodeCount)
        last.children.add(group())
        assertEquals("depth", failure().resource)
        draft.children.clear()
        repeat(documentLimits.nodes + 1) { draft.children.add(group()) }
        assertEquals("nodes", failure().resource)
    }
}
