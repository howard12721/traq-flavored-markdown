import { mkdir } from 'node:fs/promises'
import path from 'node:path'

import { expect, test } from 'bun:test'

import { withTempDirectory } from './infrastructure/temp-directory.ts'
import {
  dependencyGraph,
  npmPackageGraph,
  privateGoModules,
  readGoPackageGraph,
  readNpmPackageGraph,
  validateGoOwnership
} from './package-graph.ts'

const repository = 'github.com/traPtitech/traq-flavored-markdown'
const modulePath = (directory: string) => `${repository}/${directory}`

test('dependency order and ownership follow the manifest graph', async () => {
  const { graph } = await readNpmPackageGraph()

  expect(graph.order).toEqual([
    'core',
    'plugin-commonmark',
    'plugin-extensions',
    'plugin-traq',
    'sdk',
    'profile-traq',
    'runtime-traq',
    'vue-editor'
  ])

  expect(graph.allows('sdk', 'core')).toBe(true)
  expect(graph.allows('core', 'sdk')).toBe(false)
  expect(graph.dependencies.get('vue-editor')).toEqual(new Set(['sdk']))
  expect(graph.allows('vue-editor', 'core')).toBe(true)
  const go = await readGoPackageGraph()

  expect(go.published.map(module => module.owner)).toEqual(
    graph.order.filter(name => name !== 'vue-editor')
  )

  expect(() => validateGoOwnership(go)).not.toThrow()
})

test('peer graph catches cycles and runtime coupling', async () => {
  const { manifests } = await readNpmPackageGraph()
  const copy = () => structuredClone(manifests)
  const runtime = copy()

  runtime['plugin-commonmark'].dependencies = {
    '@traq-flavored-markdown/core': '0.1.7'
  }

  expect(() => npmPackageGraph(runtime)).toThrow('must be peer dependencies')

  runtime['plugin-commonmark'].dependencies = {
    '@traq-flavored-markdown/missing': '0.1.7'
  }

  expect(() => npmPackageGraph(runtime)).toThrow('must be peer dependencies')
  const cycle = copy()
  cycle.core.peerDependencies = { '@traq-flavored-markdown/sdk': '0.1.7' }
  expect(() => npmPackageGraph(cycle)).toThrow('Circular package dependency')
  const upward = copy()
  delete upward['plugin-commonmark'].peerDependencies

  upward.core.peerDependencies = {
    '@traq-flavored-markdown/plugin-commonmark': '0.1.7'
  }

  expect(() => npmPackageGraph(upward)).toThrow('upward npm dependency')

  expect(() =>
    dependencyGraph<string>([
      ['a', ['missing']],
      ['b', []]
    ])
  ).toThrow('Unknown package dependency')

  expect(() =>
    dependencyGraph<string>([
      ['a', ['b']],
      ['b', ['a']]
    ])
  ).toThrow('Circular package dependency')
})

test('Go manifest graph rejects cycles and upward dependencies', async () => {
  await withTempDirectory('go-package-graph-', async root => {
    const directories = [
      'packages/core/go',
      'packages/plugins/commonmark/go',
      'packages/plugins/extensions/go',
      'packages/plugins/traq/go',
      'packages/sdk/go',
      'packages/runtimes/traq/go',
      'packages/profiles/traq/go',
      ...privateGoModules.map(module => module.directory)
    ]

    const dependencies: Record<string, string[]> = {
      'packages/core/go': [],
      'packages/plugins/commonmark/go': ['packages/core/go'],
      'packages/plugins/extensions/go': ['packages/core/go'],
      'packages/plugins/traq/go': ['packages/core/go'],
      'packages/sdk/go': ['packages/core/go'],
      'packages/runtimes/traq/go': ['packages/sdk/go'],
      'packages/profiles/traq/go': ['packages/sdk/go'],
      'examples/traq/go': ['packages/sdk/go', 'packages/plugins/commonmark/go'],
      'tests/integration/go': ['packages/runtimes/traq/go']
    }

    const write = async () => {
      for (const directory of directories) {
        await mkdir(path.join(root, directory), { recursive: true })

        const name =
          privateGoModules.find(module => module.directory === directory)
            ?.path ?? modulePath(directory)

        await Bun.write(
          path.join(root, directory, 'go.mod'),
          `module ${name}\n\ngo 1.26.0\n\n${dependencies[directory]
            .map(dependency => `require ${modulePath(dependency)} v0.1.7`)
            .join('\n')}\n`
        )
      }
    }

    await write()
    const normal = await readGoPackageGraph(root)
    expect(() => validateGoOwnership(normal)).not.toThrow()

    dependencies['packages/sdk/go'].push('packages/plugins/commonmark/go')
    await write()

    await expect(readGoPackageGraph(root)).rejects.toThrow(
      'upward Go dependency'
    )

    dependencies['packages/sdk/go'].pop()
    dependencies['packages/plugins/commonmark/go'].push(
      'packages/plugins/traq/go'
    )

    await write()

    await expect(readGoPackageGraph(root)).rejects.toThrow(
      'upward Go dependency'
    )

    dependencies['packages/plugins/commonmark/go'].pop()
    dependencies['packages/core/go'].push('packages/sdk/go')
    await write()

    await expect(readGoPackageGraph(root)).rejects.toThrow(
      'upward Go dependency'
    )
  })
}, 20_000)
