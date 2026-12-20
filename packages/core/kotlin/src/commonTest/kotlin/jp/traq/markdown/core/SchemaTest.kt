package jp.traq.markdown.core

import jp.traq.markdown.core.schema.*
import kotlin.test.*

class SchemaTest {
    data class Example(
        val label: String,
    ) : Payload

    private val schema =
        DocumentSchema(
            mapOf("example" to nodeDefinition<Example>("inline", Children.Leaf, record(Example::label, StringShape, ::Example))),
        )

    private fun node(
        start: Int,
        end: Int,
    ) = MutableNode("example", Span(start, end), Example("x"))

    private fun document(vararg children: MutableNode) = schema.createDocument(MutableDocument("😀a", children.toMutableList()))

    @Test
    fun composedSchemasOwnTheirChildPoliciesAndResolveAliases() {
        val roles = mutableListOf("inline")
        val container = nodeDefinition<Example>("block", Children.Roles(roles, true), record(Example::label, StringShape, ::Example))
        val combined = schema + DocumentSchema(mapOf("box" to container), mapOf("old.box" to "box"))
        roles.clear()
        assertTrue("old.box" in combined)
        assertFalse("box" in schema)
        assertEquals("box", combined.canonicalKind("old.box"))
        val child = MutableNode("example", Span(0, 0), Example("item"))
        val root = MutableNode("old.box", child.span, Example("box"), mutableListOf(child))
        val document = combined.createDocument(MutableDocument("", mutableListOf(root)))
        assertEquals("box", document.children.single().kind)
    }

    @Test
    fun handlesNestedListsAndOptionalStrings() {
        data class Grid(
            val rows: List<List<String?>?>,
        ) : Payload
        val rows = ListShape(NullableShape(ListShape(NullableShape(StringShape))))
        val grid =
            nodeDefinition<Grid>(
                "block",
                Children.Leaf,
                payload = record(Grid::rows, rows, ::Grid),
            )
        val grids = DocumentSchema(mapOf("grid" to grid))
        val cells = mutableListOf<String?>(null, "日")
        val input = Grid(listOf(null, cells))

        fun snapshot() = grids.buildDocument(SourceText("")) { node("grid", Span(0, 0), input) }
        val stored = snapshot().children.single()
        cells[1] = "\uD800"
        val first = stored.requirePayload<Grid>()
        val second = stored.requirePayload<Grid>()
        assertEquals(listOf(null, listOf(null, "日")), first.rows)
        assertNotSame(first.rows[1], second.rows[1])
        assertEquals(ValidationError.Code.INVALID_UTF8, assertFailsWith<ValidationError> { snapshot() }.code)
    }

    @Test
    fun countsEachListElementAndStringOncePerSnapshot() {
        data class Words(
            val items: List<String>,
        ) : Payload
        val words =
            nodeDefinition<Words>(
                "inline",
                Children.Leaf,
                payload = record(Words::items, ListShape(StringShape), ::Words),
            )
        val documentSchema = DocumentSchema(mapOf("words" to words))
        // Reuse one string so that the test exercises the logical byte limit with little heap usage.
        val chunk = "😀".repeat(1024)
        val chunkCost = 4096 + 1 // UTF-8 content and one list element.
        val items = List((documentLimits.payloadBytes - 1) / chunkCost) { chunk }
        val last = "x".repeat(documentLimits.payloadBytes - items.size * chunkCost - 1)

        fun build(suffix: String) =
            documentSchema.buildDocument(SourceText("")) {
                node("words", Span(0, 0), Words(items + suffix))
            }
        val stored = build(last).children.single().requirePayload<Words>()
        assertEquals(items.size + 1, stored.items.size)
        val error = assertFailsWith<ValidationError> { build(last + "x") }
        assertEquals("payload_bytes", error.resource)
        assertEquals("$.children[0].data", error.path)
    }

    @Test
    fun ownsTypedNodesAndUsesByteBoundaries() {
        val parsed = document(node(0, 4), node(4, 5))
        assertEquals(Example("x"), parsed.children.first().payload)
        assertEquals("😀", parsed.slice(parsed.children.first().span))
        assertEquals("a", parsed.slice(parsed.children.last().span))
    }

    @Test
    fun rejectsInvalidSpansAndUnknownOrDuplicateDefinitions() {
        assertFailsWith<ValidationError> { document(node(1, 4)) }
        assertFailsWith<ValidationError> { document(node(0, 6)) }
        assertFailsWith<ValidationError> { document(node(0, 5), node(4, 5)) }
        assertFailsWith<IllegalArgumentException> { schema + schema }
        assertFailsWith<ValidationError> { document(node(0, 4).apply { kind = "other" }) }
    }

    @Test
    fun snapshotsDetachMutablePropertiesAndNestedRecords() {
        data class Badge(
            var label: String,
        ) : Payload

        data class Box(
            val badge: Badge,
        ) : Payload
        val badge = record(Badge::label, StringShape, ::Badge)
        val schema =
            DocumentSchema(
                mapOf(
                    "badge" to nodeDefinition("inline", Children.Leaf, badge),
                    "box" to nodeDefinition("inline", Children.Leaf, record(Box::badge, badge, ::Box)),
                ),
            )
        val input = Badge("one")
        val document =
            schema.buildDocument(SourceText("")) {
                node("badge", Span(0, 0), input)
                node("box", Span(0, 0), Box(input))
            }
        input.label = "\uD800"
        val (leaf, box) = document.children
        assertEquals(Badge("one"), leaf.payload)
        assertEquals(Box(Badge("one")), box.payload)
        leaf.requirePayload<Badge>().label = "two"
        box.requirePayload<Box>().badge.label = "three"
        assertEquals(Badge("one"), leaf.payload)
        assertEquals(Box(Badge("one")), box.payload)
    }

    @Test
    fun arityCannotRetainTheStoredPayload() {
        data class Grid(
            var width: Int,
        ) : Payload

        lateinit var captured: Grid

        val grid =
            nodeDefinition<Grid>(
                role = "block",
                children = Children.Sequence(emptyList(), "row"),
                payload = record(Grid::width, IntShape, ::Grid),
                arity = {
                    captured = it
                    it.width
                },
            )

        val document =
            DocumentSchema(mapOf("grid" to grid)).buildDocument(SourceText("")) {
                node("grid", Span(0, 0), Grid(1))
            }

        captured.width = -1
        assertEquals(Grid(1), document.children.single().payload)
    }

    private enum class Color { RED, BLUE }

    private data class Swatch(
        val colors: List<Color?>,
        val index: Int = 0,
        val rgb: Long = 0,
        val alpha: Double = 1.0,
    ) : Payload

    @Test
    fun rejectsUnregisteredEnumValuesAndInvalidNumbersAtConstruction() {
        val shape =
            record<Swatch>(immutable = true) {
                val colors = field(Swatch::colors, ListShape(NullableShape(Enumeration("red" to Color.RED))))
                val index = field(Swatch::index, IntShape)
                val rgb = field(Swatch::rgb, LongShape)
                val alpha = field(Swatch::alpha, DoubleShape)
                construct { Swatch(it[colors], it[index], it[rgb], it[alpha]) }
            }
        val schema = DocumentSchema(mapOf("swatch" to nodeDefinition("inline", Children.Leaf, shape)))
        val valid = Swatch(listOf(null, Color.RED), Int.MAX_VALUE, 0xffffffffL)

        fun build(data: Swatch) = schema.buildDocument(SourceText("")) { node("swatch", Span(0, 0), data) }
        val draft = build(valid).toMutable()
        for (invalid in listOf(
            valid.copy(colors = listOf(Color.BLUE)),
            valid.copy(index = -1),
            valid.copy(rgb = -1),
            valid.copy(rgb = 0x100000000L),
            valid.copy(alpha = Double.NaN),
            valid.copy(alpha = Double.POSITIVE_INFINITY),
        )) {
            draft.children.single().payload = invalid
            assertEquals("$.children[0].data", assertFailsWith<ValidationError> { build(invalid) }.path)
            assertEquals("$.children[0].data", assertFailsWith<ValidationError> { schema.createDocument(draft) }.path)
        }
    }
}
