import path from 'node:path'

import {
  type WorkspaceOwner,
  allowsOwner,
  nativePackageNames,
  owners,
  workspaceOwners
} from './descriptor.ts'
import {
  jsonArray,
  jsonObject,
  jsonString,
  parseJson
} from './infrastructure/json.ts'
import { readPackageManifest } from './infrastructure/npm-manifest.ts'
import { captureProcess } from './infrastructure/process.ts'
import {
  type PackageName,
  packageNames,
  packageRoot,
  repositoryRoot
} from './paths.ts'

type DependencyGraph<Name extends string> = {
  order: Name[]
  dependencies: ReadonlyMap<Name, ReadonlySet<Name>>
  allows(source: Name, destination: Name): boolean
}

export function dependencyGraph<Name extends string>(
  entries: Iterable<readonly [Name, Iterable<Name>]>
): DependencyGraph<Name> {
  const dependencies = new Map<Name, ReadonlySet<Name>>()

  for (const [name, required] of entries) {
    if (dependencies.has(name)) throw new Error(`Duplicate package: ${name}`)

    dependencies.set(name, new Set(required))
  }

  const order: Name[] = []
  const active = new Set<Name>()
  const visited = new Set<Name>()

  function visit(name: Name) {
    if (active.has(name)) {
      throw new Error(`Circular package dependency: ${name}`)
    }

    if (visited.has(name)) return

    const required = dependencies.get(name)
    if (!required) throw new Error(`Unknown package dependency: ${name}`)

    active.add(name)
    for (const dependency of required) visit(dependency)
    active.delete(name)
    visited.add(name)
    order.push(name)
  }

  for (const name of dependencies.keys()) visit(name)

  const closure = new Map<Name, Set<Name>>()

  for (const name of order) {
    const allowed = new Set<Name>([name])

    for (const dependency of dependencies.get(name) ?? []) {
      allowed.add(dependency)

      for (const transitive of closure.get(dependency) ?? []) {
        allowed.add(transitive)
      }
    }

    closure.set(name, allowed)
  }

  return {
    order,
    dependencies,

    allows: (source, destination) =>
      closure.get(source)?.has(destination) ?? false
  }
}

export type NpmManifest = {
  name: string
  scripts?: Record<string, string>
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
}

export function npmPackageGraph(
  manifests: Record<PackageName, NpmManifest>
): DependencyGraph<PackageName> {
  const names = new Map<string, PackageName>()

  for (const owner of packageNames) {
    const name = manifests[owner]?.name
    if (!name) throw new Error(`Missing package manifest: ${owner}`)

    if (names.has(name)) throw new Error(`Duplicate npm package name: ${name}`)

    names.set(name, owner)
  }

  const graph = dependencyGraph(
    packageNames.map(
      owner =>
        [
          owner,
          Object.keys(manifests[owner].peerDependencies ?? {}).flatMap(name => {
            const dependency = names.get(name)
            if (dependency) return [dependency]

            if (name.startsWith('@traq-flavored-markdown/')) {
              throw new Error(`Unknown workspace peer: ${name}`)
            }

            return []
          })
        ] as const
    )
  )

  for (const owner of packageNames) {
    const declared = graph.dependencies.get(owner) ?? []

    for (const dependency of declared) {
      if (dependency === owner || !allowsOwner(owner, dependency)) {
        throw new Error(`${owner}: upward npm dependency ${dependency}`)
      }
    }

    for (const name of Object.keys(manifests[owner].dependencies ?? {})) {
      if (names.has(name) || name.startsWith('@traq-flavored-markdown/')) {
        throw new Error(`${owner}: internal packages must be peer dependencies`)
      }
    }
  }

  return graph
}

export async function readPackageManifests(root = repositoryRoot) {
  return Object.fromEntries(
    await Promise.all(
      packageNames.map(
        async name =>
          [
            name,
            await readPackageManifest(
              path.join(
                root,
                path.relative(repositoryRoot, packageRoot(name)),
                'package.json'
              )
            )
          ] as const
      )
    )
  ) as Record<PackageName, Awaited<ReturnType<typeof readPackageManifest>>>
}

export async function readNpmPackageGraph(root = repositoryRoot) {
  const manifests = await readPackageManifests(root)
  return { manifests, graph: npmPackageGraph(manifests) }
}

export function packageOwner(directory: string): WorkspaceOwner | undefined {
  for (const name of workspaceOwners) {
    const relative = path.relative(
      path.join(repositoryRoot, owners[name].directory),
      directory
    )
    if (
      relative === '' ||
      (relative !== '..' &&
        !relative.startsWith('..' + path.sep) &&
        !path.isAbsolute(relative))
    ) {
      return name
    }
  }
}

type GoMod = {
  Module: { Path: string }
  Require: { Path: string; Version: string }[] | null
  Replace: unknown[] | null
}

export type GoModule = {
  directory: string
  path: string
  manifest: GoMod
} & ({ published: true; owner: PackageName } | { published: false })

export type GoPackageGraph = {
  modules: ReadonlyMap<string, GoModule>
  graph: DependencyGraph<string>
  published: Extract<GoModule, { published: true }>[]
}

const goDirectory = (name: PackageName) =>
  path
    .relative(repositoryRoot, path.join(packageRoot(name), 'go'))
    .replaceAll('\\', '/')

async function readGoMod(root: string, directory: string): Promise<GoMod> {
  const stdout = await captureProcess(
    'go',
    ['mod', 'edit', '-json'],
    path.join(root, directory),
    {
      env: { ...process.env, GOWORK: 'off' }
    }
  )

  const location = directory + ': go mod edit -json'
  const value = jsonObject(parseJson(stdout, location), location)
  const module = jsonObject(value.Module, location + '.Module')
  const require =
    value.Require === null || value.Require === undefined
      ? null
      : jsonArray(value.Require, location + '.Require')

  return {
    Module: { Path: jsonString(module.Path, location + '.Module.Path') },
    Require:
      require?.map((item, index) => {
        const at = location + '.Require[' + index + ']'
        const requirement = jsonObject(item, at)
        return {
          Path: jsonString(requirement.Path, at + '.Path'),
          Version: jsonString(requirement.Version, at + '.Version')
        }
      }) ?? null,
    Replace:
      value.Replace === null || value.Replace === undefined
        ? null
        : jsonArray(value.Replace, location + '.Replace')
  }
}

export const privateGoModules = [
  {
    directory: 'examples/traq/go',
    path: 'traq-markdown-example'
  },
  {
    directory: 'tests/integration/go',
    path: 'traq-markdown-integration'
  }
] as const

export async function readGoPackageGraph(
  root = repositoryRoot
): Promise<GoPackageGraph> {
  const directories = [
    ...nativePackageNames.map(owner => ({
      owner,
      directory: goDirectory(owner),
      published: true as const
    })),
    ...privateGoModules.map(module => ({
      ...module,
      published: false as const
    }))
  ]

  const modules = new Map<string, GoModule>()

  for (const entry of directories) {
    const manifest = await readGoMod(root, entry.directory)

    modules.set(entry.directory, {
      ...entry,
      path: manifest.Module.Path,
      manifest
    })
  }

  const core = requireGoModule(modules, goDirectory('core'))
  const suffix = '/' + core.directory
  if (!core.path.endsWith(suffix)) {
    throw new Error(`${core.directory}: unexpected Go module path`)
  }

  const repository = core.path.slice(0, -suffix.length)

  const byPath = new Map(
    [...modules.values()].map(module => [module.path, module])
  )
  if (byPath.size !== modules.size) throw new Error('Duplicate Go module path')

  for (const entry of directories) {
    const module = requireGoModule(modules, entry.directory)
    const expected = entry.published
      ? `${repository}/${entry.directory}`
      : entry.path

    if (module.path !== expected) {
      throw new Error(`${entry.directory}: unexpected Go module path`)
    }
  }

  const graph = dependencyGraph(
    [...modules.values()].map(
      module =>
        [
          module.directory,
          (module.manifest.Require ?? []).flatMap(requirement => {
            const dependency = byPath.get(requirement.Path)

            if (dependency) {
              if (module.published && !dependency.published) {
                throw new Error(
                  `${module.directory}: published module depends on a private module`
                )
              }

              if (
                module.published &&
                dependency.published &&
                !allowsOwner(module.owner, dependency.owner)
              ) {
                throw new Error(
                  `${module.directory}: upward Go dependency ${dependency.directory}`
                )
              }

              return [dependency.directory]
            }

            if (requirement.Path.startsWith(`${repository}/packages/`)) {
              throw new Error(
                `Unknown Go package dependency: ${requirement.Path}`
              )
            }

            return []
          })
        ] as const
    )
  )

  const published = graph.order
    .map(directory => requireGoModule(modules, directory))
    .filter(module => module.published)

  return {
    modules,
    graph,
    published
  }
}

export function requireGoModule(
  modules: ReadonlyMap<string, GoModule>,
  directory: string
): GoModule {
  const module = modules.get(directory)
  if (!module) throw new Error('Unknown Go module: ' + directory)
  return module
}

export function validateGoOwnership(go: GoPackageGraph) {
  for (const module of go.published) {
    for (const directory of go.graph.dependencies.get(module.directory) ?? []) {
      const dependency = requireGoModule(go.modules, directory)
      if (!dependency.published) {
        throw new Error(
          `${module.directory}: published module depends on a private module`
        )
      }

      if (!allowsOwner(module.owner, dependency.owner)) {
        throw new Error(
          `${module.directory}: upward Go dependency ${dependency.directory}`
        )
      }

      if (
        module.owner === 'sdk' &&
        /^(?:plugin-|profile-)/.test(dependency.owner)
      ) {
        throw new Error(
          `${module.directory}: applications supply the Markdown plugins`
        )
      }
    }
  }
}
