// Generated from Rust contracts. Do not edit.
@file:kotlinx.serialization.UseSerializers(SpanSerializer::class)
package jp.traq.markdown.sdk

import jp.traq.markdown.core.Span
import kotlin.jvm.JvmInline
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class GrammarCatalog(
    val groups: List<GroupSpec>,
    val pluginExports: List<PluginExport>,
    val plugins: List<PluginSpec>,
    val rules: List<RuleSpec>,
)

@Serializable
@JvmInline
value class GroupId(val value: Long) {
    init {
        require(value in 0..0xffffffffL)
    }
}

@Serializable
data class GroupSpec(
    val name: String,
    val parent: GroupId? = null,
)

@Serializable
enum class ParsePhase {
    @SerialName("block") BLOCK,
    @SerialName("inline") INLINE,
    @SerialName("text") TEXT,
}

@Serializable
data class PluginExport(
    val group: String,
    val id: PluginId,
    val member: String,
)

@Serializable
@JvmInline
value class PluginId(val value: Long) {
    init {
        require(value in 0..0xffffffffL)
    }
}

@Serializable
data class PluginSpec(
    val blockPolicy: PluginId? = null,
    val group: GroupId? = null,
    val name: String,
    val rules: List<RuleId>,
    val textProvider: PluginId? = null,
)

@Serializable
@JvmInline
value class RuleId(val value: Long) {
    init {
        require(value in 0..0xffffffffL)
    }
}

@Serializable
data class RuleSpec(
    val name: String?,
    val phase: ParsePhase,
)

@Serializable
internal data class GrammarConfiguration(
    val edits: List<GrammarEdit>,
    val recipe: GrammarRecipe,
)

@Serializable
internal sealed interface GrammarEdit {
    @Serializable
    @SerialName("addPlugin")
    data class AddPlugin(
        val plugin: String,
    ) : GrammarEdit

    @Serializable
    @SerialName("removePlugin")
    data class RemovePlugin(
        val plugin: String,
    ) : GrammarEdit

    @Serializable
    @SerialName("moveRuleBefore")
    data class MoveRuleBefore(
        val anchor: RuleId,
        val rule: RuleId,
    ) : GrammarEdit

    @Serializable
    @SerialName("setRuleOrder")
    data class SetRuleOrder(
        val order: List<RuleId>,
    ) : GrammarEdit
}

@Serializable
data class GrammarRecipe(
    val before: List<RulePrecedence>,
    val plugins: List<String>,
) {
    companion object {
        val Empty = GrammarRecipe(before = emptyList(), plugins = emptyList())
    }
}

@Serializable
data class RulePrecedence(
    val anchor: String,
    val phase: ParsePhase,
    val rule: String,
)

@Serializable
internal data class SyntaxRecords(
    val detached: List<SyntaxMarker>,
    val nodes: List<SourceSyntax?>,
)

@Serializable
data class SourceSyntax(
    val content: List<Span>,
    val markers: List<SyntaxMarker>,
)

@Serializable
data class SyntaxMarker(
    val columns: Long? = null,
    val kind: SyntaxMarkerKind,
    val spans: List<Span>,
    val text: String? = null,
)

@Serializable
enum class SyntaxMarkerKind {
    @SerialName("open") OPEN,
    @SerialName("close") CLOSE,
    @SerialName("prefix") PREFIX,
    @SerialName("info") INFO,
    @SerialName("separator") SEPARATOR,
    @SerialName("definition") DEFINITION,
}

@Serializable
data class MarkdownError(
    val code: ErrorCode,
    val message: String,
    val offset: Long? = null,
    val path: String? = null,
    val payloadType: String? = null,
    val phase: ParsePhase? = null,
    val resource: String? = null,
    val rule: String? = null,
    val span: Span? = null,
)

@Serializable
enum class ErrorCode {
    @SerialName("invalid_utf8") INVALID_UTF8,
    @SerialName("invalid_request") INVALID_REQUEST,
    @SerialName("invalid_document") INVALID_DOCUMENT,
    @SerialName("invalid_mode") INVALID_MODE,
    @SerialName("not_configured") NOT_CONFIGURED,
    @SerialName("resource_limit") RESOURCE_LIMIT,
    @SerialName("internal_error") INTERNAL_ERROR,
}

@Serializable
internal data class WireErrorSpan(
    val end: Long,
    val start: Long,
) {
    init {
        require(end >= 0 && end <= 4294967295)
        require(start >= 0 && start <= 4294967295)
    }
}
