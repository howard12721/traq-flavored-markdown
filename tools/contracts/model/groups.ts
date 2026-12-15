/** Ownership of each Rust node contract group in the host packages. */
export const nodeGroups = {
  commonmark: {
    wirePrefixes: ['commonmark'],
    owner: 'plugin-commonmark',
    typescriptGeneratedPath: 'typescript/src/generated/nodes.ts',
    goPackage: 'plugins/commonmark/go',
    goGeneratedPath: 'go/generated_nodes.go'
  },
  extensions: {
    wirePrefixes: ['extensions'],
    owner: 'plugin-extensions',
    typescriptGeneratedPath: 'typescript/src/generated/nodes.ts',
    goPackage: 'plugins/extensions/go',
    goGeneratedPath: 'go/generated_nodes.go'
  },
  traq: {
    wirePrefixes: ['traq'],
    owner: 'plugin-traq',
    typescriptGeneratedPath: 'typescript/src/generated/nodes.ts',
    goPackage: 'plugins/traq/go',
    goGeneratedPath: 'go/generated_nodes.go'
  }
} as const

export const nodeAliases: Readonly<Record<string, string>> = {
  'extensions.table_header_row': 'extensions.header_row'
}

type NodeGroup = keyof typeof nodeGroups
export type ContractPackage = (typeof nodeGroups)[NodeGroup]['owner']

const isNodeGroup = (name: string): name is NodeGroup =>
  Object.hasOwn(nodeGroups, name)

export function nodeGroup(name: string) {
  if (!isNodeGroup(name)) {
    throw new Error('Unknown node contract group: ' + name)
  }

  return nodeGroups[name]
}

export function assertNodeGroup(
  group: string,
  nodes: Readonly<Record<string, { group: string }>>
) {
  const metadata = nodeGroup(group)

  for (const [kind, node] of Object.entries(nodes)) {
    if (node.group !== group) {
      throw new Error(
        `${kind}: expected ${group} contract group, got ${node.group}`
      )
    }

    if (!metadata.wirePrefixes.some(prefix => kind.startsWith(prefix + '.'))) {
      throw new Error(
        `${kind}: expected ${metadata.wirePrefixes.join(' or ')} wire namespace for ${group}`
      )
    }
  }
}
