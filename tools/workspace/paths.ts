import path from 'node:path'

import { type PackageName, owners, packageNames } from './descriptor.ts'

export { packageNames, type PackageName }

export const repositoryRoot = Bun.fileURLToPath(
  new URL('../../', import.meta.url)
)

export const packageRoot = (name: PackageName) =>
  path.join(repositoryRoot, owners[name].directory)

export const packageOutputRoot = (
  name: PackageName,
  outputRoot = repositoryRoot
) => path.join(outputRoot, path.relative(repositoryRoot, packageRoot(name)))

export const sdkRoot = packageRoot('sdk')
export const runtimeTraqRoot = packageRoot('runtime-traq')
export const traqExamplesRoot = path.join(repositoryRoot, 'examples', 'traq')
export const corpusRoot = path.join(repositoryRoot, 'tools', 'corpus')

export const cargoTargetDirectory = () =>
  path.resolve(repositoryRoot, Bun.env.CARGO_TARGET_DIR ?? 'target')

export const kotlinSource = (module: PackageName, file: string) =>
  path.join(
    owners[module].directory,
    'kotlin/src/commonMain/kotlin/jp/traq/markdown',
    file
  )
