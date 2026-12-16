package jp.traq.markdown.runtime.traq

import jp.traq.markdown.core.Document
import jp.traq.markdown.runtime.traq.internal.Projection
import jp.traq.markdown.runtime.traq.internal.project
import jp.traq.markdown.sdk.MarkdownDsl
import jp.traq.markdown.sdk.Parser
import jp.traq.markdown.sdk.spi.ParseMode
import jp.traq.markdown.sdk.spi.checkOpen

/** Select one or more outputs to compute in a single parse. */
@MarkdownDsl
class ParseScope internal constructor() {
    private val jobs = mutableListOf<Projection>()
    private var includeDocument = false

    fun ast() {
        includeDocument = true
    }

    fun extract(origin: Origin = Origin("")) {
        add(Projection.Extract(ExtractorOptions(origin.value)))
    }

    fun plainText(
        origin: Origin = Origin(""),
        whitespace: WhitespacePolicy = WhitespacePolicy.COLLAPSE,
    ) {
        add(Projection.PlainText(PlainTextOptions(origin.value, whitespace)))
    }

    fun planReferenceEmbedding() {
        add(Projection.PlanReferenceEmbedding)
    }

    fun unembedReferences() {
        add(Projection.UnembedReferences)
    }

    private fun add(job: Projection) {
        val previous = jobs.firstOrNull { it.kind == job.kind }
        require(previous == null || previous == job) { "Conflicting options for ${job.kind}" }
        if (previous == null) jobs.add(job)
    }

    internal fun run(
        parser: Parser<Traq>,
        source: String,
        mode: ParseMode,
    ): ParseResult = project(parser, source, mode, includeDocument, jobs.toList())
}

/**
 * Selected values survive the parser scope, including empty strings.
 * The require methods throw [IllegalStateException] if the output was not selected.
 */
class ParseResult internal constructor(
    private val document: Document?,
    private val extraction: Extraction? = null,
    private val plainText: String? = null,
    private val referenceEmbeddingPlan: ReferenceEmbeddingPlan? = null,
    private val unembeddedReferences: String? = null,
) {
    fun requireDocument(): Document = checkNotNull(document) { "Select ast() to read the document" }

    fun requireExtraction(): Extraction = checkNotNull(extraction) { "Select extract() to read the extraction" }

    fun requirePlainText(): String = checkNotNull(plainText) { "Select plainText() to read the plain text" }

    fun requireReferenceEmbeddingPlan(): ReferenceEmbeddingPlan =
        checkNotNull(referenceEmbeddingPlan) { "Select planReferenceEmbedding() to read the embedding plan" }

    fun requireUnembeddedReferences(): String =
        checkNotNull(unembeddedReferences) { "Select unembedReferences() to read the unembedded references" }
}

fun Parser<Traq>.parse(
    source: String,
    select: ParseScope.() -> Unit,
): ParseResult = selectOutputs(source, ParseMode.DOCUMENT, select)

fun Parser<Traq>.parseInline(
    source: String,
    select: ParseScope.() -> Unit,
): ParseResult = selectOutputs(source, ParseMode.INLINE, select)

private fun Parser<Traq>.selectOutputs(
    source: String,
    mode: ParseMode,
    select: ParseScope.() -> Unit,
): ParseResult {
    checkOpen()
    return ParseScope().apply(select).run(this, source, mode)
}
