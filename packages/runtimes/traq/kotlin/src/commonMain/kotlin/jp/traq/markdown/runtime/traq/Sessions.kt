package jp.traq.markdown.runtime.traq

import jp.traq.markdown.profile.traq.v1
import jp.traq.markdown.runtime.traq.internal.Native
import jp.traq.markdown.runtime.traq.internal.nativeParser
import jp.traq.markdown.sdk.GrammarRecipe
import jp.traq.markdown.sdk.GrammarScope
import jp.traq.markdown.sdk.Parser
import jp.traq.markdown.sdk.spi.BackendSession
import jp.traq.markdown.sdk.spi.DocumentConsumer
import kotlin.jvm.JvmSynthetic

/** Reuse one parser built from [recipe] and any edits made by [configure]. */
inline fun <T> withParser(
    recipe: GrammarRecipe,
    noinline configure: (GrammarScope.() -> Unit)? = null,
    block: Parser<Traq>.() -> T,
): T = openParser(recipe, configure).use { it.value.block() }

/** Build a grammar from scratch. Add CORE to supply the text provider. */
inline fun <T> withParser(
    noinline configure: GrammarScope.() -> Unit,
    block: Parser<Traq>.() -> T,
): T = withParser(GrammarRecipe.Empty, configure = configure, block = block)

/** Borrow an extractor for existing documents until [block] exits. */
inline fun <T> withExtractor(
    origin: Origin = Origin(""),
    block: Extractor.() -> T,
): T = openExtractor(origin.value).use { Extractor(it.value).block() }

/** Borrow a plain-text renderer for existing documents until [block] exits. */
inline fun <T> withPlainTextRenderer(
    origin: Origin = Origin(""),
    whitespace: WhitespacePolicy = WhitespacePolicy.COLLAPSE,
    block: PlainTextRenderer.() -> T,
): T = openRenderer(origin.value, whitespace).use { PlainTextRenderer(it.value).block() }

// Keep grammar selection and native implementation types out of inlined client code.
@PublishedApi
@JvmSynthetic
internal fun openParser(
    recipe: GrammarRecipe,
    configure: (GrammarScope.() -> Unit)?,
): BackendSession<Parser<Traq>> {
    val binding = Native.binding
    return binding.openParser {
        if (recipe == v1 && configure == null) {
            nativeParser()
        } else {
            nativeParser(binding.encodeGrammar(recipe, configure))
        }
    }
}

@PublishedApi
@JvmSynthetic
internal fun openExtractor(origin: String): BackendSession<DocumentConsumer> = Native.binding.openConsumer { Native.extractor(origin) }

@PublishedApi
@JvmSynthetic
internal fun openRenderer(
    origin: String,
    whitespace: WhitespacePolicy,
): BackendSession<DocumentConsumer> = Native.binding.openConsumer { Native.renderer(origin, whitespace) }
