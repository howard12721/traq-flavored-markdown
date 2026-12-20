package jp.traq.markdown.runtime.traq

import jp.traq.markdown.core.*
import jp.traq.markdown.core.schema.*
import jp.traq.markdown.plugins.commonmark.Syntax.CORE
import jp.traq.markdown.plugins.commonmark.Text
import jp.traq.markdown.plugins.extensions.Syntax.MATH
import jp.traq.markdown.plugins.traq.ReferenceKind
import jp.traq.markdown.plugins.traq.Stamp
import jp.traq.markdown.plugins.traq.StampAnimation
import jp.traq.markdown.plugins.traq.StampEffects
import jp.traq.markdown.plugins.traq.StampKind
import jp.traq.markdown.plugins.traq.StampSize
import jp.traq.markdown.plugins.traq.Syntax
import jp.traq.markdown.profile.traq.schema
import jp.traq.markdown.profile.traq.v1
import jp.traq.markdown.runtime.traq.internal.*
import jp.traq.markdown.sdk.*
import jp.traq.markdown.sdk.spi.*
import kotlinx.serialization.json.*
import kotlin.test.*

class SessionsTest {
    @Test
    fun batchesSelectedOutputsOnceWithoutRequestingAnAst() {
        var calls = 0
        val unexpected: ParserCall = { _, _ -> error("Unexpected standalone parse") }
        val session =
            NativeParser(unexpected, unexpected, { bytes, mode ->
                calls++
                assertEquals(ParseMode.DOCUMENT, mode)
                val request = Json.parseToJsonElement(bytes.decodeToString()).jsonObject
                assertFalse(request.getValue("ast").jsonPrimitive.boolean)
                val jobs = request.getValue("jobs").jsonArray
                assertEquals(
                    listOf("extract", "plainText"),
                    jobs.map {
                        it.jsonObject
                            .getValue("kind")
                            .jsonPrimitive.content
                    },
                )
                val info = Extraction(emptyList(), emptyList(), "hello", References(emptyList(), emptyList(), emptyList(), emptyList()))
                """{"ok":{"results":[${Json.encodeToString(info)},"hello"]}}""".encodeToByteArray()
            }) {}
        val result =
            Native.binding.withParser(open = { session }) {
                parse("hello") {
                    extract()
                    plainText()
                    extract()
                    assertEquals(0, calls)
                }
            }
        assertEquals("hello", result.requireExtraction().messageText)
        assertEquals("hello", result.requirePlainText())
        assertSame(result.requireExtraction(), result.requireExtraction())
        assertEquals(1, calls)
    }

    @Test
    fun rejectsUnexpectedDocumentOrResultCount() {
        val unexpected: ParserCall = { _, _ -> error("Unexpected standalone parse") }
        for (reply in listOf(
            """{"results":[]}""",
            """{"results":["hello"],"document":{"source":"","children":[]}}""",
            """{"results":["hello"],"extra":true}""",
            """{"results":null}""",
            """{"results":[{}]}""",
            """{}""",
        )) {
            val call: ParserCall = { _, _ -> """{"ok":$reply}""".encodeToByteArray() }
            Native.binding.withParser(open = { NativeParser(unexpected, unexpected, call) {} }) {
                assertFailsWith<ProtocolException> { parse("hello") { plainText() } }
            }
        }
    }

    @Test
    fun explicitRecipeSupportsOptionalEdits() {
        val source = ":wave:"
        val standard = withParser(v1) { parseInline(source) }
        assertIs<Stamp>(standard.children.single().payload)
        assertContentEquals(
            Native.binding.codec.encode(standard),
            Native.binding.codec.encode(withParser(v1, configure = {}) { parseInline(source) }),
        )
        val literal = withParser(v1, configure = { removePlugin(Syntax.STAMP) }) { parseInline(source) }
        assertIs<Text>(literal.children.single().payload)
    }

    @Test
    fun configureAloneStartsWithoutPlugins() {
        val source = ":wave:"
        val core = withParser(configure = { addPlugin(CORE) }) { parseInline(source) }
        assertIs<Text>(core.children.single().payload)
        val explicit = withParser(GrammarRecipe.Empty, configure = { addPlugin(CORE) }) { parseInline(source) }
        assertContentEquals(Native.binding.codec.encode(explicit), Native.binding.codec.encode(core))
        val inline =
            withParser(
                configure = {
                    addPlugin(CORE)
                    addPlugin(Syntax.STAMP)
                },
            ) { parseInline(source) }
        assertIs<Stamp>(inline.children.single().payload)
    }

    @Test
    fun returnsCombinedValuesAfterClosingTheParser() {
        val origin = "https://q.example.test"
        val file = "00000000-0000-0000-0000-000000000001"
        val source = "**Notes**\n\n$origin/files/$file"
        val result =
            withParser(v1) {
                parse(source) {
                    plainText(Origin(origin))
                    extract(Origin(origin))
                    ast()
                }
            }
        assertEquals("Notes [添付ファイル]", result.requirePlainText())
        assertEquals(listOf(file), result.requireExtraction().attachments)
        assertEquals(source, result.requireDocument().source)
        assertSame(result.requireExtraction(), result.requireExtraction())
        assertSame(result.requireDocument(), result.requireDocument())
    }

    @Test
    fun requiredOutputsSurviveCloseAndReportMissingSelections() {
        val all =
            withParser(v1) {
                parseInline("") {
                    ast()
                    extract()
                    plainText()
                    planReferenceEmbedding()
                    unembedReferences()
                }
            }
        assertSame(all.requireDocument(), all.requireDocument())
        assertSame(all.requireExtraction(), all.requireExtraction())
        assertEquals("", all.requirePlainText())
        assertSame(all.requireReferenceEmbeddingPlan(), all.requireReferenceEmbeddingPlan())
        assertEquals("", all.requireUnembeddedReferences())

        val tree = withParser(v1) { parse("x") { ast() } }
        val text = withParser(v1) { parse("x") { plainText() } }

        fun missing(
            selection: String,
            read: () -> Any,
        ) {
            val error = assertFailsWith<IllegalStateException> { read() }
            assertContains(assertNotNull(error.message), selection)
        }
        missing("ast()", text::requireDocument)
        missing("extract()", tree::requireExtraction)
        missing("plainText()", tree::requirePlainText)
        missing("planReferenceEmbedding()", tree::requireReferenceEmbeddingPlan)
        missing("unembedReferences()", tree::requireUnembeddedReferences)
    }

    @Test
    fun selectsOnlyRequestedResultsAndRejectsAmbiguousOptions() =
        withParser(v1) {
            val text = parse("**one**") { plainText() }
            assertEquals("one", text.requirePlainText())
            assertFailsWith<IllegalStateException> { text.requireExtraction() }
            assertFailsWith<IllegalStateException> { text.requireDocument() }
            assertFailsWith<IllegalStateException> { text.requireReferenceEmbeddingPlan() }
            assertFailsWith<IllegalStateException> { text.requireUnembeddedReferences() }
            val tree = parse("two") { ast() }
            assertEquals("two", tree.requireDocument().source)
            val inline = parseInline("two") { ast() }.requireDocument()
            assertIs<Text>(inline.children.single().payload)
            assertFailsWith<IllegalStateException> { tree.requirePlainText() }
            assertFailsWith<IllegalArgumentException> { parse("empty") {} }
            assertFailsWith<IllegalArgumentException> {
                parse("conflict") {
                    plainText()
                    plainText(whitespace = WhitespacePolicy.PRESERVE)
                }
            }
            assertFailsWith<IllegalArgumentException> {
                parse("conflict") {
                    extract(Origin("https://one.test"))
                    extract(Origin("https://two.test"))
                }
            }
            val next = parse("three") { extract() }
            assertEquals("three", next.requireExtraction().messageText)
            assertEquals("one", text.requirePlainText())
        }

    @Test
    fun sharesConsumerOptionsAcrossDocumentsAndProjections() =
        withParser(v1) {
            val origin = "https://q.example.test"
            val file = "00000000-0000-0000-0000-000000000001"
            val source = "first\n\n$origin/files/$file"
            val document = parse(source)
            val text = withPlainTextRenderer(Origin(origin), WhitespacePolicy.PRESERVE) { render(document) }
            val info = withExtractor(Origin(origin)) { extract(document) }
            assertContains(text, '\n')
            assertEquals(listOf(file), info.attachments)

            val result =
                parse(source) {
                    extract(Origin(origin))
                    plainText(Origin(origin), WhitespacePolicy.PRESERVE)
                }
            assertEquals(text, result.requirePlainText())
            assertEquals(info, result.requireExtraction())
        }

    @Test
    fun supportsInlineReferenceOperationsAndClosesOnFailure() {
        lateinit var parser: Parser<Traq>
        val failure =
            assertFailsWith<IllegalStateException> {
                withParser(v1) {
                    parser = this
                    val result =
                        parseInline("😀 @alice") {
                            planReferenceEmbedding()
                            unembedReferences()
                        }
                    assertEquals(
                        Span(5, 11),
                        result
                            .requireReferenceEmbeddingPlan()
                            .candidates
                            .first()
                            .span,
                    )
                    assertEquals("😀 @alice", result.requireUnembeddedReferences())
                    error("aborted")
                }
            }
        assertEquals("aborted", failure.message)
        assertFailsWith<IllegalStateException> { parser.parse("") }
    }

    @Test
    fun consumesAnEditedCoreSnapshotAfterTheOriginalParserCloses() {
        val original = withParser(v1) { parse("one") }
        val draft = original.toMutable()
        val text =
            draft.children
                .single()
                .children
                .single()
        draft.source = original.sourceText.replace(listOf(SourceEdit(text.span, "日")))
        text.payload = Text("日")
        val edited = schema.createDocument(draft)
        withPlainTextRenderer {
            assertEquals("one", render(original))
            assertEquals("日", render(edited))
        }
        assertEquals("日", withExtractor { extract(edited).messageText })
    }

    @Test
    fun measuresProjectionSourceBeforeJsonEscaping() {
        val limit = documentLimits.sourceBytes
        val source = "😀".repeat(limit / 4 - 1) + "é\nx"
        val jobs = listOf(Projection.UnembedReferences)

        val request = encodeProjections(source, false, jobs)
        val fields = Json.parseToJsonElement(request.decodeToString()).jsonObject
        assertEquals(source, fields.getValue("source").jsonPrimitive.content)

        val failure = assertFailsWith<MarkdownException> { encodeProjections(source + "x", false, jobs) }
        assertEquals("source_bytes", failure.error.resource)
    }

    @Test
    fun reportsCapabilitiesAndRecoversFromLimits() {
        val metadata = capabilities
        assertEquals(CONTRACT_ID, Native.contract.contractId)
        assertTrue(metadata.catalog.plugins.isNotEmpty())
        val limit = metadata.limits.document.sourceBytes

        withParser(v1) {
            for (source in listOf("a".repeat(limit + 1), "日".repeat(limit / 3 + 1), "\u0000".repeat(200_000))) {
                val failures =
                    listOf(
                        assertFailsWith<MarkdownException> { parse(source) },
                        assertFailsWith<MarkdownException> { parseInlineWithSyntax(source) },
                        assertFailsWith<MarkdownException> { parse(source) { plainText() } },
                    )

                for (failure in failures) {
                    assertEquals(ErrorCode.RESOURCE_LIMIT, failure.error.code)
                    assertEquals("source_bytes", failure.error.resource)
                }
            }

            assertTrue(parse("").children.isEmpty())
            assertEquals("", parseInline("").source)
        }
    }

    @Test
    fun typedCodecsPreserveNestedValues() {
        val animations = mutableListOf(StampAnimation.ROTATE, StampAnimation.WIGGLE)
        val stamp = Stamp(StampEffects(animations, StampSize.NONE), StampKind.HslColor(10, 33.5, 50.0), ":x:")
        val draft = MutableDocument(":x:", mutableListOf(MutableNode("traq.stamp", Span(0, 3), stamp)))
        val document = schema.createDocument(draft)
        animations.clear()
        val stored = document.children.single().requirePayload<Stamp>()
        assertEquals(2, stored.effects.animations.size)
        assertNotSame(
            stored.effects.animations,
            document
                .children
                .single()
                .requirePayload<Stamp>()
                .effects.animations,
        )
        assertEquals(StampKind.HslColor(10, 33.5, 50.0), stored.kind)
        assertTrue(
            Native.binding.codec
                .encode(document)
                .isNotEmpty(),
        )
    }

    @Test
    fun rejectsIncompatibleContracts() {
        fun reply(contract: NativeContract) = """{"ok":${Json.encodeToString(contract)}}""".encodeToByteArray()
        val limits =
            Native.contract.limits.copy(
                document =
                    Native.contract.limits.document
                        .copy(depth = documentLimits.depth + 1),
            )
        assertFailsWith<ProtocolException> { checkAbi(false) }
        assertFailsWith<ProtocolException> { decodeContract(reply(Native.contract.copy(contractId = "wrong"))) }
        assertFailsWith<ProtocolException> { decodeContract(reply(Native.contract.copy(limits = limits))) }
    }

    @Test
    fun preservesUtf8SpansSourceAndSyntaxAfterClose() {
        val source = "\uFEFF日😀\r\n\u0000**強調** :stamp:"
        val parsed =
            withParser(v1) {
                val before = parse(source)
                val result = parseWithSyntax(source)
                assertContentEquals(Native.binding.codec.encode(before), Native.binding.codec.encode(result.document))
                parse("a different message")
                result
            }
        val document = parsed.document
        assertEquals(source, document.source)
        val nodes = document.children.single().children
        val strong = nodes.single { it.kind == "commonmark.strong" }
        assertEquals("**強調**", document.slice(strong.span))
        val syntax = assertNotNull(parsed.syntaxFor(strong))
        assertSame(syntax, parsed.syntaxFor(strong))
        val other = schema.createDocument(document.toMutable())
        val foreign = other.walk().first { it.node.kind == strong.kind }.node
        assertFailsWith<IllegalArgumentException> { parsed.syntaxFor(foreign) }
        val stamp = nodes.last()
        assertEquals(source.encodeToByteArray().size, stamp.span.end)
        assertEquals(":stamp:", assertIs<Stamp>(stamp.payload).literal)
        val open = syntax.markers.first { it.kind == SyntaxMarkerKind.OPEN }
        assertEquals("**", document.slice(open.spans.single()))
    }

    @Test
    fun supportsIndependentGrammarsAndInlineSyntax() =
        withParser(v1) {
            val outer = this
            val custom =
                withParser(v1, configure = { removePlugin(Syntax.STAMP) }) {
                    assertIs<Text>(parseInline(":stamp:").children.single().payload)
                    assertEquals(
                        "commonmark.paragraph",
                        outer
                            .parse(":stamp:")
                            .children
                            .single()
                            .kind,
                    )
                    this
                }
            assertFailsWith<IllegalStateException> { custom.parse("") }
            val inline = parseInlineWithSyntax(":stamp:")
            assertIs<Stamp>(
                inline.document.children
                    .single()
                    .payload,
            )
            assertEquals(1, inline.document.nodeCount)
            assertTrue(inline.detachedMarkers.isEmpty())
        }

    @Test
    fun creationErrorsKeepTheirDetails() {
        val failure =
            assertFailsWith<MarkdownException> {
                withParser(v1, configure = { addPlugin("missing") }) { fail("Unexpected parser") }
            }
        assertEquals(ErrorCode.INVALID_REQUEST, failure.error.code)
        assertEquals("$.edits[0]", failure.error.path)
        val origin = "x".repeat(2049)
        val error = assertFailsWith<MarkdownException> { withPlainTextRenderer(Origin(origin)) { fail("Unexpected renderer") } }
        assertEquals("origin_bytes", error.error.resource)
    }

    @Test
    fun releasesNativePointersIfReadingOrBindingFails() {
        val released = mutableListOf<Int>()
        assertFailsWith<IllegalStateException> {
            created(1, { released.add(it) }, { error("copy failed") }) { _, _ -> fail("Unexpected bind") }
        }
        assertFailsWith<IllegalStateException> {
            created(2, { released.add(it) }, { """{"ok":null}""".encodeToByteArray() }) { _, _ -> error("bind failed") }
        }
        assertEquals(listOf(1, 2), released)
    }

    @Test
    fun projectionsMatchIndependentConsumersAndPreserveJobOrder() =
        withParser(v1) {
            val id = "00000000-0000-0000-0000-000000000001"
            val file = "00000000-0000-0000-0000-000000000002"
            val origin = "https://q.example.test"
            val source = """**!{"type":"user","id":"$id","raw":"@alice"}** $origin/files/$file"""
            val result =
                parse(source) {
                    plainText(Origin(origin))
                    ast()
                    extract(Origin(origin))
                    planReferenceEmbedding()
                    unembedReferences()
                    plainText(Origin(origin))
                }
            assertEquals("@alice [添付ファイル]", result.requirePlainText())
            assertEquals(listOf(id), result.requireExtraction().references.mentions)
            assertEquals(listOf(file), result.requireExtraction().attachments)
            assertTrue(result.requireReferenceEmbeddingPlan().candidates.isEmpty())
            assertEquals("**@alice** $origin/files/$file", result.requireUnembeddedReferences())
            assertEquals(result.requireExtraction(), withExtractor(Origin(origin)) { extract(result.requireDocument()) })
            assertEquals(result.requirePlainText(), withPlainTextRenderer(Origin(origin)) { render(result.requireDocument()) })
        }

    @Test
    fun projectsWithoutAstAndPlansAtByteOffsets() =
        withParser(v1) {
            val result = parseInline("😀 @alice") { planReferenceEmbedding() }
            val candidates = result.requireReferenceEmbeddingPlan().candidates
            assertEquals(listOf(ReferenceKind.USER, ReferenceKind.GROUP), candidates.map { it.kind })
            for (candidate in candidates) {
                assertEquals(Span(5, 11), candidate.span)
                assertEquals("@alice", candidate.raw)
            }
        }

    @Test
    fun rejectsForeignAstAndReusesConsumers() =
        withParser(v1) {
            val document = parse("one\n\ntwo")
            val other = parse("three")
            val custom =
                DocumentSchema(mapOf("app.text" to nodeDefinition<Text>("inline", Children.Leaf, record(Text::value, StringShape, ::Text))))
            val foreign = custom.buildDocument(SourceText("a")) { node("app.text", Span(0, 1), Text("a")) }
            withExtractor {
                val error = assertFailsWith<MarkdownException> { extract(foreign) }.error
                assertEquals(ErrorCode.INVALID_DOCUMENT, error.code)
                assertEquals("$.records[0].kind", error.path)
                assertEquals(document.source, extract(document).messageText)
                assertEquals("three", extract(other).messageText)
            }
            withPlainTextRenderer {
                assertFailsWith<MarkdownException> { render(foreign) }
                assertEquals("one two", render(document))
                assertEquals("three", render(other))
            }
            withPlainTextRenderer(whitespace = WhitespacePolicy.PRESERVE) {
                assertContains(render(document), '\n')
            }
        }

    @Test
    fun leavingTheBlockInvalidatesEachSession() {
        val parser = withParser(v1) { this }
        val extractor = withExtractor { this }
        val renderer = withPlainTextRenderer { this }
        val document = withParser(v1) { parse("text") }
        assertFailsWith<IllegalStateException> { parser.parse("") }
        assertFailsWith<IllegalStateException> { parser.parse("") { plainText() } }
        assertFailsWith<IllegalStateException> { parser.parseWithSyntax("") }
        assertFailsWith<IllegalStateException> { parser.parse("\uD800") }
        assertFailsWith<IllegalStateException> { parser.parseInlineWithSyntax("\uD800") }
        assertFailsWith<IllegalStateException> { parser.parse("") { fail("Selection ran after close") } }
        assertFailsWith<IllegalStateException> { extractor.extract(document) }
        assertFailsWith<IllegalStateException> { renderer.render(document) }
    }

    @Test
    fun nestedConsumersCloseWhenTheBlockFails() {
        lateinit var extractor: Extractor
        lateinit var renderer: PlainTextRenderer
        val failure = IllegalArgumentException("aborted")
        val caught =
            assertFailsWith<IllegalArgumentException> {
                withExtractor {
                    extractor = this
                    withPlainTextRenderer {
                        renderer = this
                        throw failure
                    }
                }
            }
        assertSame(failure, caught)
        val document = withParser(v1) { parse("text") }
        assertFailsWith<IllegalStateException> { extractor.extract(document) }
        assertFailsWith<IllegalStateException> { renderer.render(document) }
    }

    @Test
    fun invalidUnicodeHasTheSameErrorAcrossParseModes() =
        withParser(v1) {
            val bad = "\uD800"
            for (failure in listOf(
                assertFailsWith<ValidationError> { parse(bad) },
                assertFailsWith<ValidationError> { parseInlineWithSyntax(bad) },
                assertFailsWith<ValidationError> { parse(bad) { plainText() } },
            )) {
                assertEquals(ValidationError.Code.INVALID_UTF8, failure.code)
                assertEquals("$.source", failure.path)
            }
            assertEquals("$.origin", assertFailsWith<ValidationError> { parse("ok") { plainText(Origin(bad)) } }.path)
            assertEquals("ok", parse("ok").source)
        }

    @Test
    fun singleOutputsMatchBatchResultsForBothModes() =
        withParser(v1) {
            val source = "**Hi** @alice"
            val origin = "https://q.example.test"
            val outputs: ParseScope.() -> Unit = {
                plainText(Origin(origin), WhitespacePolicy.PRESERVE)
                extract(Origin(origin))
                planReferenceEmbedding()
                unembedReferences()
            }
            for (mode in ParseMode.entries) {
                val run: (ParseScope.() -> Unit) -> ParseResult = { select ->
                    when (mode) {
                        ParseMode.DOCUMENT -> parse(source, select)
                        ParseMode.INLINE -> parseInline(source, select)
                    }
                }
                val batch = run(outputs)
                assertEquals(batch.requirePlainText(), run { plainText(Origin(origin), WhitespacePolicy.PRESERVE) }.requirePlainText())
                assertEquals(batch.requireExtraction(), run { extract(Origin(origin)) }.requireExtraction())
                assertEquals(batch.requireReferenceEmbeddingPlan(), run { planReferenceEmbedding() }.requireReferenceEmbeddingPlan())
                assertEquals(batch.requireUnembeddedReferences(), run { unembedReferences() }.requireUnembeddedReferences())
            }
            assertEquals("", parse("") { plainText() }.requirePlainText())
        }

    @Test
    fun rejectsCandidateOffsetsInsideAMultibyteCharacter() {
        val reply = """{"ok":{"results":[{"candidates":[{"start":1,"end":3,"kind":"user","name":"a","raw":"@a"}]}]}}"""
        assertFailsWith<ProtocolException> {
            decodeProjections(reply.encodeToByteArray(), null, listOf(Projection.PlanReferenceEmbedding), "日")
        }
    }

    @Test
    fun failedSelectionSkipsTheBackendAndKeepsTheParserUsable() {
        var calls = 0
        val unexpected: ParserCall = { _, _ -> error("Unexpected standalone parse") }
        val backend =
            NativeParser(unexpected, unexpected, { _, mode ->
                assertEquals(ParseMode.INLINE, mode)
                calls++
                """{"ok":{"results":["one","two"]}}""".encodeToByteArray()
            }) {}
        Native.binding.withParser(open = { backend }) {
            val failure = IllegalArgumentException("aborted")
            assertSame(
                failure,
                assertFailsWith<IllegalArgumentException> {
                    parseInline("source") {
                        plainText()
                        throw failure
                    }
                },
            )
            assertEquals(0, calls)
            val result =
                parseInline("source") {
                    plainText()
                    unembedReferences()
                    plainText()
                }
            assertEquals("one", result.requirePlainText())
            assertEquals("two", result.requireUnembeddedReferences())
            assertEquals(1, calls)
        }
    }

    @Test
    fun resolvesNamedRulesAndProtectsTheSharedCatalog() {
        val catalog = capabilities.catalog
        val inline = catalog.rule(MATH, "math", ParsePhase.INLINE)
        val block = catalog.rule(MATH, "math", ParsePhase.BLOCK)
        assertNotEquals(block, inline)
        for (list in listOf(catalog.rules, catalog.plugins, catalog.groups, catalog.pluginExports, catalog.plugins.first().rules)) {
            val before = list.toList()
            assertTrue(before.isNotEmpty())
            if (list is MutableList<*>) assertFails { list.clear() }
            assertEquals(before, list)
        }
        withParser(configure = {
            addPlugin(CORE)
            addPlugin(MATH)
            assertEquals(block, blockRule(MATH, "math"))
            moveRuleBefore(inlineRule(MATH, "math"), inlineRule(CORE, "code"))
        }) {
            assertEquals("extensions.inline_math", parseInline("\$x\$").children.single().kind)
        }
    }
}
