import { isBuiltin } from 'node:module'
import path from 'node:path'

import { allowsOwner } from '../descriptor.ts'
import type { NpmManifest } from '../package-graph.ts'
import type { PackageName } from '../paths.ts'

export function validateTypescriptDependency(options: {
  owner: PackageName
  root: string
  file: string
  specifier: string
  manifest: NpmManifest
  owners: ReadonlyMap<string, PackageName>
}): void {
  const { owner, root, file, specifier, manifest, owners } = options

  const fail = (message: string): never => {
    throw new Error(file + ': ' + message)
  }

  if (specifier.startsWith('/@/') || specifier.startsWith('@/')) {
    fail('application alias ' + specifier)
  }

  if (specifier.startsWith('.')) {
    if (!isWithin(root, path.resolve(path.dirname(file), specifier))) {
      fail('import escapes package ownership')
    }

    return
  }

  if (
    specifier.startsWith('node:') ||
    specifier === 'bun' ||
    specifier.startsWith('bun:')
  ) {
    if (
      owner === 'runtime-traq' &&
      file === path.join(root, 'typescript', 'src', 'node.ts') &&
      specifier === 'node:fs/promises'
    ) {
      return
    }

    fail('host runtime dependency in a public package: ' + specifier)
  }

  if (
    owner !== 'vue-editor' &&
    /^(?:vue$|@vueuse\/|@tiptap\/)/.test(specifier)
  ) {
    fail('UI dependency in a portable package')
  }

  const name = dependencyName(specifier)

  const dependency = owners.get(name)

  if (
    name.startsWith('@traq-flavored-markdown/') &&
    (!dependency || !allowsOwner(owner, dependency))
  ) {
    fail('upward dependency ' + name)
  }

  if (
    name !== manifest.name &&
    !Object.hasOwn(manifest.dependencies ?? {}, name) &&
    !Object.hasOwn(manifest.peerDependencies ?? {}, name)
  ) {
    fail('undeclared public dependency ' + name)
  }
}

const dependencyName = (specifier: string) =>
  specifier
    .split('/')
    .slice(0, specifier.startsWith('@') ? 2 : 1)
    .join('/')

function isWithin(root: string, file: string) {
  const relative = path.relative(root, file)

  return (
    relative !== '..' &&
    !relative.startsWith('..' + path.sep) &&
    !path.isAbsolute(relative)
  )
}

export function validateDevelopmentDependency({
  root,
  file,
  specifier,
  manifest,
  workspaceExports,
  fixturesRoot
}: {
  root: string
  file: string
  specifier: string
  manifest: NpmManifest
  workspaceExports: ReadonlyMap<string, readonly string[]>
  fixturesRoot: string
}): void {
  const clean = specifier.split('?')[0]!

  if (clean.startsWith('.')) {
    const resolved = path.resolve(path.dirname(file), clean)
    const sharedFixture =
      path.extname(resolved) === '.json' && isWithin(fixturesRoot, resolved)

    if (!isWithin(root, resolved) && !sharedFixture) {
      throw new Error(file + ': import escapes package ownership: ' + specifier)
    }

    return
  }

  if (isBuiltin(clean) || clean === 'bun' || clean.startsWith('bun:')) return

  const name = dependencyName(clean)
  if (
    name !== manifest.name &&
    !Object.hasOwn(manifest.dependencies ?? {}, name) &&
    !Object.hasOwn(manifest.peerDependencies ?? {}, name) &&
    !Object.hasOwn(manifest.devDependencies ?? {}, name)
  ) {
    throw new Error(file + ': undeclared development dependency ' + name)
  }

  const entries = workspaceExports.get(name)
  const subpath = '.' + clean.slice(name.length)
  if (
    entries &&
    !entries.some(entry =>
      entry.includes('*')
        ? new Bun.Glob(entry).match(subpath)
        : entry === subpath
    )
  ) {
    throw new Error(file + ': private package entry ' + clean)
  }
}
