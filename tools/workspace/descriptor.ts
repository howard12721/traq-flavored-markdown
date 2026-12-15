/** Ownership is architectural policy; manifest order and publication peers are not. */
export const owners = {
  core: { directory: 'packages/core', allows: [] },
  protocol: { directory: 'packages/protocol', allows: ['core'] },
  'syntax-support': { directory: 'packages/syntax-support', allows: ['core'] },
  'plugin-commonmark': {
    directory: 'packages/plugins/commonmark',
    allows: ['core', 'syntax-support']
  },
  'plugin-extensions': {
    directory: 'packages/plugins/extensions',
    allows: ['core', 'syntax-support']
  },
  'plugin-traq': {
    directory: 'packages/plugins/traq',
    allows: ['core', 'syntax-support']
  },
  'profile-traq': {
    directory: 'packages/profiles/traq',
    allows: [
      'core',
      'protocol',
      'syntax-support',
      'plugin-commonmark',
      'plugin-extensions',
      'plugin-traq',
      'sdk'
    ]
  },
  sdk: {
    directory: 'packages/sdk',
    allows: ['core', 'protocol']
  },
  'runtime-traq': {
    directory: 'packages/runtimes/traq',
    allows: [
      'core',
      'protocol',
      'syntax-support',
      'sdk',
      'profile-traq',
      'plugin-commonmark',
      'plugin-extensions',
      'plugin-traq'
    ]
  },
  'vue-editor': {
    directory: 'packages/vue-editor',
    allows: ['core', 'sdk']
  }
} as const

export type WorkspaceOwner = keyof typeof owners
export const workspaceOwners = Object.keys(owners) as WorkspaceOwner[]

export type PackageName = Exclude<WorkspaceOwner, 'protocol' | 'syntax-support'>
export const isPackageName = (name: string): name is PackageName =>
  name !== 'protocol' &&
  name !== 'syntax-support' &&
  Object.hasOwn(owners, name)

export const packageNames = workspaceOwners.filter(isPackageName)

export const nativePackageNames = packageNames.filter(
  name => name !== 'vue-editor'
)

export function allowsOwner(
  source: WorkspaceOwner,
  destination: WorkspaceOwner
) {
  return (
    source === destination ||
    owners[source].allows.some(owner => owner === destination)
  )
}

export const crateDependencyExceptions: Readonly<
  Record<string, readonly string[]>
> = {
  'markdown-extensions-syntax': ['markdown-commonmark-contracts']
}

/** Capability boundaries apply to every production crate, including plugin layers. */
const engines = [
  'markdown-parser',
  'markdown-codec',
  'markdown-renderer',
  'markdown-extractor'
] as const

const transports = ['traq-markdown-wasm', 'traq-markdown-c-api'] as const
const abis = ['markdown-runtime-abi-wasm', 'markdown-runtime-abi-c'] as const
const assemblies = [
  'traq-markdown-grammar',
  'traq-markdown-processing',
  'traq-markdown-wire',
  ...transports
] as const

const without = (names: readonly string[], ...allowed: string[]) =>
  names.filter(name => !allowed.includes(name))

const restrictions: Record<string, readonly string[]> = {}
restrictions['markdown-syntax'] = [
  ...without(engines, 'markdown-parser'),
  ...assemblies
]

for (const name of [
  'markdown-ast',
  'markdown-definitions',
  'markdown-definitions-derive'
]) {
  restrictions[name] = [...engines, ...assemblies]
}

for (const name of engines) {
  restrictions[name] = [...without(engines, name), ...assemblies]
}

for (const plugin of ['commonmark', 'extensions', 'traq']) {
  restrictions['markdown-' + plugin + '-contracts'] = [
    ...engines,
    ...assemblies
  ]

  restrictions['markdown-' + plugin + '-text'] = [
    ...without(engines, 'markdown-renderer'),
    ...assemblies
  ]

  restrictions[
    plugin === 'commonmark'
      ? 'markdown-commonmark-syntax'
      : 'markdown-' + plugin + '-syntax'
  ] = [...without(engines, 'markdown-parser'), ...assemblies]
}

restrictions['markdown-traq-extraction'] = [
  ...without(engines, 'markdown-extractor'),
  ...assemblies
]

restrictions['traq-markdown-features'] = [...engines, ...assemblies]

restrictions['traq-markdown-grammar'] = [
  'markdown-codec',
  'markdown-renderer',
  'markdown-extractor',
  ...without(assemblies, 'traq-markdown-grammar')
]

restrictions['traq-markdown-processing'] = [
  'markdown-parser',
  'markdown-codec',
  ...without(assemblies, 'traq-markdown-processing')
]

restrictions['traq-markdown-wire'] = [...abis, ...transports]
restrictions['traq-markdown-wasm'] = [
  'traq-markdown-c-api',
  'markdown-runtime-abi-c'
]
restrictions['traq-markdown-c-api'] = [
  'traq-markdown-wasm',
  'markdown-runtime-abi-wasm'
]
restrictions['markdown-runtime-grammar'] = [
  ...without(engines, 'markdown-parser'),
  ...abis,
  ...assemblies
]
restrictions['markdown-runtime-wire'] = [
  ...without(engines, 'markdown-parser', 'markdown-codec'),
  'markdown-runtime-grammar',
  ...abis,
  ...assemblies
]
for (const name of abis) {
  restrictions[name] = [
    ...without(engines, 'markdown-parser', 'markdown-codec'),
    ...without(abis, name),
    ...assemblies
  ]
}

export const crateRestrictions: Readonly<Record<string, readonly string[]>> =
  Object.freeze(restrictions)
