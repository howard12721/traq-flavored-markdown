import { existsSync } from 'node:fs'
import path from 'node:path'

import { jsonObject } from '../infrastructure/json.ts'
import { readPackageManifest } from '../infrastructure/npm-manifest.ts'
import { type NpmManifest, readNpmPackageGraph } from '../package-graph.ts'
import {
  corpusRoot,
  packageRoot,
  repositoryRoot,
  traqExamplesRoot
} from '../paths.ts'
import { importSpecifiers } from './import-specifiers.ts'
import {
  validateDevelopmentDependency,
  validateTypescriptDependency
} from './typescript-dependencies.ts'

const { manifests, graph } = await readNpmPackageGraph()

const byName = new Map(
  graph.order.map(name => [manifests[name].name, name] as const)
)

for (const owner of graph.order) {
  const manifest = manifests[owner]

  if (owner === 'sdk' || owner === 'vue-editor') {
    const dependencies = Object.keys({
      ...manifest.dependencies,
      ...manifest.peerDependencies
    })

    if (
      dependencies.some(dependency =>
        /^(?:plugin-|profile-)/.test(byName.get(dependency) ?? '')
      )
    ) {
      throw new Error(owner + ': applications supply the Markdown plugins')
    }
  }

  const directory = path.join(packageRoot(owner), 'typescript', 'src')
  let count = 0

  for await (const relative of new Bun.Glob('**/*.{ts,vue}').scan({
    cwd: directory,
    onlyFiles: true
  })) {
    count++
    const file = path.join(directory, relative)
    const source = await Bun.file(file).text()
    if (source.includes('@traptitech/traq-markdown-it')) {
      throw new Error(file + ': retired package dependency')
    }

    for (const specifier of importSpecifiers(file, source)) {
      validateTypescriptDependency({
        owner,
        root: packageRoot(owner),
        file,
        specifier,
        manifest,
        owners: byName
      })
    }

    if (owner !== 'core' && /interface (?:Node|Document)\s*[<{]/.test(source)) {
      throw new Error(file + ': redeclared AST')
    }
  }

  console.log(
    owner + ': ' + count + ' TypeScript modules follow owner dependencies'
  )
}

const testRoot = path.join(repositoryRoot, 'tests')
const fixturesRoot = path.join(testRoot, 'fixtures')
const workspaceExports = new Map(
  Object.values(manifests).map(manifest => [
    manifest.name,
    Object.keys(jsonObject(manifest.exports, manifest.name + '.exports'))
  ])
)

async function checkDevelopmentTree(
  root: string,
  manifest: NpmManifest,
  directories: readonly string[]
) {
  for (const directory of directories) {
    const cwd = path.join(root, directory)
    if (!existsSync(cwd)) continue

    for await (const relative of new Bun.Glob('**/*.{ts,tsx,vue}').scan({
      cwd,
      onlyFiles: true
    })) {
      if (
        relative
          .split(/[\\/]/)
          .some(part => part === 'node_modules' || part === 'dist')
      ) {
        continue
      }

      const file = path.join(cwd, relative)
      for (const specifier of importSpecifiers(
        file,
        await Bun.file(file).text()
      )) {
        validateDevelopmentDependency({
          root,
          file,
          specifier,
          manifest,
          workspaceExports,
          fixturesRoot
        })
      }
    }
  }
}

for (const owner of graph.order) {
  await checkDevelopmentTree(packageRoot(owner), manifests[owner], [
    'typescript/tests',
    'examples',
    'browser-tests'
  ])
}

await checkDevelopmentTree(
  testRoot,
  await readPackageManifest(path.join(repositoryRoot, 'package.json')),
  ['browser', 'integration/typescript', 'package-consumer', 'support']
)
await checkDevelopmentTree(
  traqExamplesRoot,
  await readPackageManifest(path.join(traqExamplesRoot, 'package.json')),
  ['typescript']
)
await checkDevelopmentTree(
  path.dirname(corpusRoot),
  await readPackageManifest(path.join(corpusRoot, 'package.json')),
  [path.basename(corpusRoot)]
)

console.log(
  'TypeScript tests and examples follow direct dependencies and package exports'
)
