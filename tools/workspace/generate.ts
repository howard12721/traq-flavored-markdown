import path from 'node:path'

import { planSdkBindings } from '../../packages/sdk/scripts/generate-bindings.ts'
import {
  OutputManifest,
  applyOutputManifest
} from '../contracts/io/output-manifest.ts'
import { type ContractPackage, nodeGroups } from '../contracts/model/groups.ts'
import { isPackageName, nativePackageNames } from './descriptor.ts'
import {
  planCoreContracts,
  planPluginContracts
} from './generation/contracts.ts'
import { readNpmPackageGraph } from './package-graph.ts'
import { type PackageName, repositoryRoot } from './paths.ts'

const contractPackages: ReadonlySet<string> = new Set(
  Object.values(nodeGroups).map(group => group.owner)
)

const isContractPackage = (name: string): name is ContractPackage =>
  contractPackages.has(name)

/** Each target owns a complete output set; orchestration never belongs to the compiler. */
async function planBindings(packageName?: PackageName, input?: string) {
  if (packageName === 'core') return planCoreContracts()

  if (packageName === 'profile-traq') {
    const { planProfileBindings } =
      await import('../../packages/profiles/traq/scripts/generate-bindings.ts')
    return planProfileBindings()
  }

  if (packageName === 'vue-editor') {
    return new OutputManifest()
  }

  if (packageName === 'sdk') {
    return planSdkBindings(input ? path.resolve(input) : undefined)
  }

  if (packageName === 'runtime-traq') {
    const { planTraqBindings } =
      await import('../../packages/runtimes/traq/scripts/generate-bindings.ts')
    return planTraqBindings(input ? path.resolve(input) : undefined)
  }

  if (packageName && isContractPackage(packageName)) {
    return planPluginContracts(packageName)
  }

  if (packageName) throw new Error('Unknown generation target: ' + packageName)

  const plan = new OutputManifest()
  const { graph } = await readNpmPackageGraph()
  for (const owner of graph.order) {
    plan.merge(await planBindings(owner))
  }

  return plan
}

export async function generateBindings(
  packageName?: PackageName,
  input?: string,
  outputRoot = repositoryRoot
) {
  const plan = await planBindings(packageName, input)
  await applyOutputManifest(outputRoot, plan)
  return plan
}

export async function main() {
  const [owner, input, ...rest] = Bun.argv.slice(2)
  if (
    rest.length ||
    (owner !== undefined && !isPackageName(owner)) ||
    (input !== undefined && owner !== 'sdk' && owner !== 'runtime-traq')
  ) {
    throw new Error(
      `usage: bun scripts/generate-bindings.ts [${nativePackageNames.join('|')}] [contracts-dir]`
    )
  }

  await generateBindings(owner, input)
}

if (import.meta.main) await main()
