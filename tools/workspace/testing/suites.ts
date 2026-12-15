import { repositoryRoot } from '../paths.ts'

export function discoverTests(): string[] {
  return [
    'scripts',
    'packages',
    'tests/integration/typescript',
    'tools/workspace',
    'tools/contracts'
  ]
    .flatMap(root => [
      ...new Bun.Glob(root + '/**/*.spec.ts').scanSync({
        cwd: repositoryRoot,
        onlyFiles: true
      })
    ])
    .filter(
      file =>
        !file
          .split(/[\\/]/)
          .some(part => part === 'node_modules' || part === 'dist')
    )
    .sort()
}

export const suites = {
  unit: {
    timeout: 5000,
    resources:
      'JavaScript and local test fixtures; no parser Wasm or Go process',
    include: [
      'packages/core/typescript/tests/**/*.spec.ts',
      'packages/plugins/*/typescript/tests/**/*.spec.ts',
      'packages/sdk/typescript/tests/**/*.spec.ts',
      'packages/profiles/traq/typescript/tests/**/*.spec.ts',
      'packages/runtimes/traq/typescript/tests/**/*.spec.ts',
      'tests/integration/typescript/unit/**/*.spec.ts',
      'packages/sdk/scripts/{contract-identity,generation}.spec.ts',
      'tools/workspace/{build,checks,infrastructure,testing,release}/**/*.spec.ts',
      'tools/workspace/{release,policy,toolchains}.spec.ts',
      'tools/contracts/tests/{generation,groups,ir,manifest,output-manifest,source}.spec.ts'
    ],
    exclude: ['tools/workspace/testing/bindings.spec.ts']
  },
  assembly: {
    timeout: 30000,
    resources: 'Built TypeScript packages, exported contracts, Sass',
    include: [
      'packages/plugins/traq/scripts/styles.spec.ts',
      'packages/profiles/traq/scripts/styles.spec.ts',
      'tools/workspace/testing/bindings.spec.ts'
    ]
  },
  codegen: {
    timeout: 60000,
    resources: 'Go compiler and generated temporary modules; run serially',
    include: [
      'tools/contracts/tests/{go-contract,contract-integers,contract-strings,contract-unions}.spec.ts'
    ]
  },
  workspace: {
    timeout: 60000,
    resources: 'Go module commands and temporary workspaces; run serially',
    include: ['tools/workspace/{go-mod-tidy,package-graph,release-go}.spec.ts']
  },
  wasm: {
    timeout: 30000,
    resources: 'Fresh bundled/parser Wasm and built SDK; run serially',
    include: [
      'packages/sdk/scripts/wasm-contract.spec.ts',
      'tests/integration/typescript/wasm/**/*.spec.ts'
    ]
  }
} as const

export type SuiteName = keyof typeof suites

type SuitePatterns = {
  include: readonly string[]
  exclude?: readonly string[]
}

export function suiteFor<Name extends string = SuiteName>(
  file: string,
  definitions: Readonly<Record<Name, SuitePatterns>> = suites as Readonly<
    Record<Name, SuitePatterns>
  >
): Name {
  const name = file.replaceAll('\\', '/')
  const matches = (pattern: string) => new Bun.Glob(pattern).match(name)

  const selected = (Object.entries(definitions) as [Name, SuitePatterns][])
    .filter(
      ([, suite]) =>
        suite.include.some(matches) && !suite.exclude?.some(matches)
    )
    .map(([suite]) => suite)
  if (!selected.length) throw new Error(`Test has no resource suite: ${name}`)

  if (selected.length !== 1) {
    throw new Error(
      `Test belongs to multiple resource suites: ${name}: ${selected.join(', ')}`
    )
  }

  return selected[0]
}
