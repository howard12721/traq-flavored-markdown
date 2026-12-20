package jp.traq.markdown.sdk

import jp.traq.markdown.core.*
import jp.traq.markdown.core.schema.*
import jp.traq.markdown.sdk.internal.*
import jp.traq.markdown.sdk.spi.*
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlin.test.*

class PayloadTransportTest {
    private data class Text(
        val literal: String,
    ) : Payload

    private val schema =
        DocumentSchema(mapOf("custom.literal" to nodeDefinition<Text>("inline", Children.Leaf, record(Text::literal, StringShape, ::Text))))
    private val shape = """{"object":[["literal","string"]]}"""
    private val entries = Json.parseToJsonElement("""[["custom.literal",$shape]]""").jsonArray
    private val layout = BinaryLayout(entries, TransferLimits(1024, 1024), schema, sourceTextKind = "custom.literal")

    @Test
    fun roundTripsTypedPayloadsAndDetachesTheFrame() {
        val draft = MutableDocument("日", mutableListOf(MutableNode("custom.literal", Span(0, 3), Text("日"))))
        val original = schema.createDocument(draft)
        val frame = layout.writeFrame(original)
        assertEquals(SOURCE_TEXT, Record.flags.read(frame, Header.SIZE))
        val parsed = layout.readFrame(frame, "日", FrameType.DOCUMENT).document
        frame.fill(0)
        assertEquals(Text("日"), parsed.children.single().payload)
        val edit = parsed.toMutable()
        edit.children.single().payload = Text("new")
        val edited = schema.createDocument(edit)
        val encoded = layout.writeFrame(edited)
        assertEquals(0, Record.flags.read(encoded, Header.SIZE))
        val result = layout.readFrame(encoded, "日", FrameType.DOCUMENT).document
        assertEquals(Text("new"), result.children.single().payload)
        assertEquals(Text("日"), parsed.children.single().payload)
    }

    @Test
    fun schemaFieldNamesSurviveKotlinPropertyRenames() {
        data class Renamed(
            val content: String,
        ) : Payload
        val shape =
            record<Renamed> {
                val value = field("literal", Renamed::content, StringShape)
                construct { Renamed(it[value]) }
            }
        val schema = DocumentSchema(mapOf("custom.literal" to nodeDefinition("inline", Children.Leaf, shape)))
        val renamed = BinaryLayout(entries, TransferLimits(1024, 1024), schema)
        val original = this.schema.buildDocument(SourceText("x")) { node("custom.literal", Span(0, 1), Text("other")) }
        val bytes = layout.writeFrame(original)
        val decoded = renamed.readFrame(bytes, "x", FrameType.DOCUMENT).document
        assertEquals(Renamed("other"), decoded.children.single().requirePayload<Renamed>())
        assertContentEquals(bytes, renamed.writeFrame(decoded))
    }

    @Test
    fun sourceTextFlagRequiresExplicitOptInAndOneStringField() {
        val ordinary = BinaryLayout(entries, TransferLimits(1024, 1024), schema)
        val document = schema.buildDocument(SourceText("x")) { node("custom.literal", Span(0, 1), Text("x")) }
        assertEquals(0, Record.flags.read(ordinary.writeFrame(document), Header.SIZE))
        assertFailsWith<ProtocolException> { ordinary.readFrame(layout.writeFrame(document), "x", FrameType.DOCUMENT) }
        assertFailsWith<IllegalArgumentException> {
            RuntimeBinding<TestRuntime, ParserBackend>(schema, entries, 1024, 1024, sourceTextKind = "missing")
        }
        assertFailsWith<IllegalArgumentException> {
            RuntimeBinding<TestRuntime, ParserBackend>(
                labels,
                Json.parseToJsonElement(labelLayout).jsonArray,
                1024,
                1024,
                sourceTextKind = "label",
            )
        }
    }

    @Test
    fun layoutUsesCanonicalKindsEvenWhenDraftsAcceptAliases() {
        val kind = "custom.literal"
        val alias = "old.literal"
        val aliased =
            DocumentSchema(
                mapOf(kind to nodeDefinition<Text>("inline", Children.Leaf, record(Text::literal, StringShape, ::Text))),
                aliases = mapOf(alias to kind),
            )
        val legacy = Json.parseToJsonElement("""[["$alias",$shape]]""").jsonArray
        assertFailsWith<IllegalArgumentException> { BinaryLayout(legacy, TransferLimits(1024, 1024), aliased) }
        val binary = BinaryLayout(entries, TransferLimits(1024, 1024), aliased)
        val document = aliased.buildDocument(SourceText("x")) { node(alias, Span(0, 1), Text("x")) }
        val bytes = binary.writeFrame(document)
        val decoded = binary.readFrame(bytes, "x", FrameType.DOCUMENT).document
        assertEquals(kind, decoded.children.single().kind)
        assertContentEquals(bytes, binary.writeFrame(decoded))
    }

    @Test
    fun rejectsUnknownDuplicateAndIncompatibleKinds() {
        val mismatch = Json.parseToJsonElement("""[["custom.literal",{"object":[]}]]""").jsonArray
        val duplicate = kotlinx.serialization.json.JsonArray(entries + entries)
        assertFailsWith<IllegalArgumentException> { RuntimeBinding<TestRuntime, ParserBackend>(schema, mismatch, 1024, 1024) }
        assertFailsWith<IllegalArgumentException> { RuntimeBinding<TestRuntime, ParserBackend>(schema, duplicate, 1024, 1024) }
        assertFailsWith<IllegalArgumentException> {
            RuntimeBinding<TestRuntime, ParserBackend>(DocumentSchema(emptyMap()), entries, 1024, 1024)
        }
    }

    private enum class Color { ZINC, AMBER }

    private open class Basic(
        val color: String,
    )

    private class Detailed(
        color: String,
        val underline: Boolean,
    ) : Basic(color)

    private data class Styled(
        val style: Basic,
    ) : Payload

    @Test
    fun choicePreservesDerivedFieldsRegardlessOfRegistrationOrder() {
        val basic = "basic" to record(Basic::color, StringShape, ::Basic)
        val detailed =
            "detailed" to
                record<Detailed> {
                    val color = field(Detailed::color, StringShape)
                    val underline = field(Detailed::underline, BooleanShape)
                    construct { Detailed(it[color], it[underline]) }
                }

        val entries =
            Json
                .parseToJsonElement(
                    """
                    [["styled",{"object":[["style",{"choice":[
                      {"object":[["color","string"],["type",{"literal":"basic"}]]},
                      {"object":[["color","string"],["type",{"literal":"detailed"}],["underline","boolean"]]}
                    ]}]]}]]
                    """.trimIndent(),
                ).jsonArray

        for (choice in listOf(Choice<Basic>(basic, detailed), Choice<Basic>(detailed, basic))) {
            val shape = record(Styled::style, choice, ::Styled)
            val schema = DocumentSchema(mapOf("styled" to nodeDefinition("inline", Children.Leaf, shape)))
            val binary = BinaryLayout(entries, TransferLimits(1024, 1024), schema)
            val document =
                schema.buildDocument(SourceText("")) {
                    node("styled", Span(0, 0), Styled(Detailed("red", true)))
                }

            val decoded = binary.readFrame(binary.writeFrame(document), "", FrameType.DOCUMENT).document
            val style =
                assertIs<Detailed>(
                    decoded.children
                        .single()
                        .requirePayload<Styled>()
                        .style,
                )
            assertEquals("red", style.color)
            assertTrue(style.underline)

            assertFailsWith<ValidationError> {
                schema.buildDocument(SourceText("")) {
                    node("styled", Span(0, 0), Styled(object : Basic("red") {}))
                }
            }
        }
    }

    private sealed interface Style {
        data class Weight(
            val value: Int,
        ) : Style

        data object Plain : Style
    }

    private data class Label(
        val style: Style,
        val colors: List<Color?>,
    ) : Payload

    private val labelDefinition =
        nodeDefinition<Label>(
            "inline",
            Children.Leaf,
            record<Label> {
                val style =
                    field(
                        Label::style,
                        Choice<Style>(
                            "weight" to record(Style.Weight::value, IntShape, Style::Weight),
                            "plain" to singleton(Style.Plain),
                        ),
                    )
                val color = Enumeration("zinc" to Color.ZINC, "amber" to Color.AMBER)
                val colors = field(Label::colors, ListShape(NullableShape(color)))
                construct { Label(it[style], it[colors]) }
            },
        )
    private val labels = DocumentSchema(mapOf("label" to labelDefinition))

    private val labelLayout =
        """
        [["label",{"object":[
          ["colors",{"array":{"nullable":{"variants":["amber","zinc"]}}}],
          ["style",{"choice":[
            {"object":[["type",{"literal":"plain"}]]},
            {"object":[["type",{"literal":"weight"}],["value","uint"]]}
          ]}]
        ]}]]
        """.trimIndent()

    @Test
    fun canonicalOrderIsIndependentOfKotlinDeclarationOrder() {
        val binary = BinaryLayout(Json.parseToJsonElement(labelLayout).jsonArray, TransferLimits(1024, 1024), labels)
        val label = Label(Style.Weight(127), listOf(Color.ZINC, null, Color.AMBER))
        val document = labels.buildDocument(SourceText("")) { node("label", Span(0, 0), label) }
        val frame = binary.writeFrame(document)
        val start = Header.SIZE + Record.SIZE
        // Three colors (present zinc, absent, present amber), then weight with its value.
        assertContentEquals(byteArrayOf(3, 1, 1, 0, 1, 0, 1, 127), frame.copyOfRange(start, frame.size))
        assertEquals(
            label,
            binary
                .readFrame(frame, "", FrameType.DOCUMENT)
                .document.children
                .single()
                .payload,
        )
        for (index in listOf(2, 6)) {
            val invalid = frame.copyOf().also { it[start + index] = 2 }
            assertFailsWith<ProtocolException> { binary.readFrame(invalid, "", FrameType.DOCUMENT) }
        }
    }

    @Test
    fun validatesNestedNamesTagsAndEnumOrderBeforeOpeningABackend() {
        for (mismatch in listOf(
            labelLayout.replace("colors", "color"),
            labelLayout.replace("weight", "width"),
            labelLayout.replace("\"amber\",\"zinc\"", "\"zinc\",\"amber\""),
            labelLayout.replace("uint", "float"),
        )) {
            assertFailsWith<IllegalArgumentException> {
                RuntimeBinding<TestRuntime, ParserBackend>(labels, Json.parseToJsonElement(mismatch).jsonArray, 1024, 1024)
            }
        }
    }

    @Test
    fun rejectsForeignPayloadEvenWhenTheKindMatches() {
        val other = DocumentSchema(mapOf("custom.literal" to labelDefinition))
        val document = other.buildDocument(SourceText("")) { node("custom.literal", Span(0, 0), Label(Style.Plain, emptyList())) }
        val error = assertFailsWith<MarkdownException> { layout.writeFrame(document) }.error
        assertEquals(ErrorCode.INVALID_DOCUMENT, error.code)
        assertEquals("$.records[0].data", error.path)
    }

    private data object Flag

    private data class Flags(
        val flags: List<Flag>,
    ) : Payload

    @Test
    fun roundTripsZeroByteElementsAndBoundsTheirCount() {
        val shape = record(Flags::flags, ListShape(singleton(Flag)), ::Flags)
        val schema = DocumentSchema(mapOf("flags" to nodeDefinition("inline", Children.Leaf, shape)))
        val layout = Json.parseToJsonElement("""[["flags",{"object":[["flags",{"array":{"object":[]}}]]}]]""").jsonArray
        val binary = BinaryLayout(layout, TransferLimits(1024, 1024), schema)
        val data = Flags(listOf(Flag, Flag))
        val document = schema.buildDocument(SourceText("")) { node("flags", Span(0, 0), data) }
        val frame = binary.writeFrame(document)
        assertEquals(
            data,
            binary
                .readFrame(frame, "", FrameType.DOCUMENT)
                .document.children
                .single()
                .payload,
        )
        val invalid = frame.dropLast(1).toByteArray() + byteArrayOf(-1, -1, -1, -1, 15)
        Header.payload.write(invalid, 5)
        assertFailsWith<ProtocolException> { binary.readFrame(invalid, "", FrameType.DOCUMENT) }
    }
}
