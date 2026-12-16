package jp.traq.markdown.sdk.internal

import jp.traq.markdown.sdk.*
import jp.traq.markdown.sdk.spi.encodeUtf8
import kotlinx.serialization.json.Json

internal fun encodeConfiguration(
    recipe: GrammarRecipe,
    catalog: GrammarCatalog? = null,
    configure: (GrammarScope.() -> Unit)?,
): ByteArray {
    val grammar = GrammarScope(catalog)
    configure?.invoke(grammar)
    val configuration = GrammarConfiguration(grammar.edits, recipe)
    return encodeUtf8(Json.encodeToString(configuration), "$.configuration")
}
