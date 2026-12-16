// Generated from the traQ v1 recipe. Do not edit.
package jp.traq.markdown.profile.traq

import jp.traq.markdown.sdk.GrammarRecipe
import jp.traq.markdown.sdk.ParsePhase
import jp.traq.markdown.sdk.RulePrecedence

val v1 = GrammarRecipe(
    plugins = buildList {
        add("commonmark/core")
        add("extensions/table")
        add("extensions/math")
        add("extensions/strikethrough")
        add("extensions/mark")
        add("traq/spoiler")
        add("traq/references")
        add("traq/stamp")
        add("extensions/linkify")
        add("traq/spacing")
    },
    before = buildList {
        add(RulePrecedence(phase = ParsePhase.INLINE, rule = "extensions/math/math", anchor = "commonmark/core/code"))
        add(RulePrecedence(phase = ParsePhase.INLINE, rule = "traq/spoiler/spoiler", anchor = "commonmark/core/emphasis"))
        add(RulePrecedence(phase = ParsePhase.INLINE, rule = "extensions/strikethrough/strikethrough", anchor = "commonmark/core/emphasis"))
        add(RulePrecedence(phase = ParsePhase.INLINE, rule = "extensions/mark/mark", anchor = "commonmark/core/emphasis"))
        add(RulePrecedence(phase = ParsePhase.INLINE, rule = "traq/references/json_reference", anchor = "commonmark/core/link"))
        add(RulePrecedence(phase = ParsePhase.INLINE, rule = "traq/stamp/stamp", anchor = "commonmark/core/entity"))
        add(RulePrecedence(phase = ParsePhase.INLINE, rule = "extensions/linkify/linkify", anchor = "commonmark/core/entity"))
        add(RulePrecedence(phase = ParsePhase.BLOCK, rule = "traq/spacing/blank", anchor = "commonmark/core/blank"))
        add(RulePrecedence(phase = ParsePhase.BLOCK, rule = "extensions/table/table", anchor = "commonmark/core/fence"))
        add(RulePrecedence(phase = ParsePhase.BLOCK, rule = "extensions/math/math", anchor = "commonmark/core/fence"))
    },
)
