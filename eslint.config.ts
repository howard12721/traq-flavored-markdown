import js from '@eslint/js'
import stylistic from '@stylistic/eslint-plugin'
import tseslint from '@typescript-eslint/eslint-plugin'
import tsParser from '@typescript-eslint/parser'
import prettier from 'eslint-config-prettier'
import reactPlugin from 'eslint-plugin-react'
import reactHooksPlugin from 'eslint-plugin-react-hooks'
import unusedImports from 'eslint-plugin-unused-imports'
import vuePlugin from 'eslint-plugin-vue'
import globals from 'globals'

const recommendedTypescriptRules: unknown = tseslint.configs['flat/recommended']
if (
  !Array.isArray(recommendedTypescriptRules) ||
  !recommendedTypescriptRules.every(
    config => typeof config === 'object' && config !== null
  )
) {
  throw new TypeError(
    'TypeScript ESLint flat/recommended must contain config objects'
  )
}

export default [
  {
    ignores: [
      '**/.private',
      '**/coverage',
      '**/dist',
      '**/kotlin/build',
      '**/node_modules',
      '**/target',
      '**/vendor',
      '**/testdata',
      '**/fixtures/**',
      '**/typescript/src/generated/**',
      '**/generated_*.go',
      'bun.lock'
    ]
  },
  js.configs.recommended,
  ...recommendedTypescriptRules,
  prettier,
  ...vuePlugin.configs['flat/essential'],
  {
    files: ['packages/vue-editor/**/*.vue'],
    languageOptions: {
      parserOptions: { parser: tsParser },
      globals: globals.browser
    },
    rules: { 'vue/multi-word-component-names': 'off' }
  },
  {
    plugins: {
      'unused-imports': unusedImports,
      '@stylistic/ts': stylistic
    },
    linterOptions: {
      reportUnusedDisableDirectives: true
    },
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module'
    },
    rules: {
      'no-console': 'warn',
      'no-debugger': 'warn',
      'no-throw-literal': 'error',
      'no-empty': ['error', { allowEmptyCatch: true }],
      eqeqeq: 'error',
      curly: ['error', 'multi-line'],
      '@typescript-eslint/explicit-module-boundary-types': 'off',
      '@stylistic/ts/member-delimiter-style': [
        'error',
        {
          multiline: { delimiter: 'none' },
          singleline: { delimiter: 'semi' }
        }
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          varsIgnorePattern: '^_',
          argsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_'
        }
      ],
      'unused-imports/no-unused-imports': 'error',
      '@typescript-eslint/no-empty-function': 'error',
      '@typescript-eslint/no-empty-object-type': 'error'
    }
  },
  {
    files: [
      'scripts/**/*.{mjs,ts}',
      'tools/workspace/**/*.{mjs,ts}',
      'tools/contracts/**/*.{mjs,ts}',
      'tools/corpus/{cli,collection,comparison,infrastructure,protocol,report,testing}/**/*.{mjs,ts}',
      'tests/**/*.{mjs,ts}',
      'packages/**/scripts/**/*.{js,mjs,ts,mts}'
    ],
    languageOptions: {
      globals: { ...globals.node, ...globals.browser, Bun: 'readonly' }
    },
    rules: {
      'no-console': 'off',
      '@typescript-eslint/no-empty-function': 'off',
      'no-unsafe-finally': 'off'
    }
  },
  {
    files: [
      'packages/**/typescript/tests/**/*.{mjs,ts}',
      'packages/**/examples/**/*.{mjs,mts,ts}',
      'examples/**/*.{mjs,mts,ts}'
    ],
    languageOptions: {
      globals: { ...globals.node, ...globals.browser }
    },
    rules: {
      'no-console': 'off',
      'no-unsafe-finally': 'off'
    }
  },
  {
    files: ['tools/corpus/viewer/**/*.ts', 'tools/corpus/viewer/**/*.tsx'],
    languageOptions: {
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser, CorpusDiff: 'readonly' }
    },
    plugins: {
      react: reactPlugin,
      'react-hooks': reactHooksPlugin
    },
    settings: {
      react: { version: '19.3.1' }
    },
    rules: {
      ...reactPlugin.configs.recommended.rules,
      ...reactHooksPlugin.configs.recommended.rules,
      'react/react-in-jsx-scope': 'off',
      'react/prop-types': 'off',
      'react/jsx-no-target-blank': 'error',
      'react/jsx-key': 'error',
      'react/no-unknown-property': 'error',
      'react/jsx-no-useless-fragment': 'warn',
      'react/jsx-boolean-value': 'error',
      'react/jsx-curly-brace-presence': [
        'error',
        { props: 'never', children: 'never' }
      ]
    }
  }
]
