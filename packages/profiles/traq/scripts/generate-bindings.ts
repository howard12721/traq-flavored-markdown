import {
  lines,
  sourceFile
} from '../../../../tools/contracts/emitters/source.ts'
import { OutputManifest } from '../../../../tools/contracts/io/output-manifest.ts'
import { kotlinSource } from '../../../../tools/workspace/paths.ts'
import recipe from '../go/v1.json' with { type: 'json' }

// Kotlin/Native has no classpath. Embed the same recipe used by the other hosts.
export function planProfileBindings() {
  const quote = (value: string) => JSON.stringify(value).replaceAll('$', '\\$')
  return new OutputManifest().add(
    'profile-traq',
    kotlinSource('profile-traq', 'profile/traq/GeneratedRecipe.kt'),
    sourceFile(
      lines(
        '// Generated from the traQ v1 recipe. Do not edit.',
        'package jp.traq.markdown.profile.traq'
      ),
      lines(
        'import jp.traq.markdown.sdk.GrammarRecipe',
        'import jp.traq.markdown.sdk.ParsePhase',
        'import jp.traq.markdown.sdk.RulePrecedence'
      ),
      lines(
        'val v1 = GrammarRecipe(',
        '    plugins = buildList {',
        recipe.plugins.map(plugin => `        add(${quote(plugin)})`),
        '    },',
        '    before = buildList {',
        recipe.before.map(
          ({ phase, rule, anchor }) =>
            `        add(RulePrecedence(phase = ParsePhase.${phase.toUpperCase()}, rule = ${quote(rule)}, anchor = ${quote(anchor)}))`
        ),
        '    },',
        ')'
      )
    )
  )
}
