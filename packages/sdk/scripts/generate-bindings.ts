import path from 'node:path'

import { tsFrame } from '../../../tools/contracts/emitters/frame.ts'
import { readManifest } from '../../../tools/contracts/io/io.ts'
import {
  OutputManifest,
  applyOutputManifest
} from '../../../tools/contracts/io/output-manifest.ts'
import {
  type ParserManifest,
  parseParserManifest
} from '../../../tools/contracts/model/manifest.ts'
import {
  packageOutputRoot,
  repositoryRoot
} from '../../../tools/workspace/paths.ts'
import { abiFiles } from './codegen/abi.ts'
import { grammarFiles } from './codegen/grammar.ts'
import { processingFiles } from './codegen/processing.ts'
import { exportParserContract } from './parser-contract.ts'

function sdkOutputManifest(manifest: ParserManifest) {
  const files = processingFiles(manifest.schemas, manifest.directions, {
    name: 'protocol',
    catalogSchema: manifest.grammarCatalog
  })

  for (const [name, source] of abiFiles(manifest)) files.set(name, source)
  for (const [name, source] of grammarFiles(manifest)) files.set(name, source)

  files.set('typescript/src/generated/frame.ts', tsFrame())
  const plan = new OutputManifest()

  for (const [name, source] of files) {
    plan.add(
      'sdk',
      path.relative(repositoryRoot, path.join(packageOutputRoot('sdk'), name)),
      source
    )
  }

  return plan
}

export async function planSdkBindings(input?: string) {
  const contracts = input ?? (await exportParserContract())
  const manifest = await readManifest(contracts, parseParserManifest)
  const plan = sdkOutputManifest(manifest)

  console.log(
    `Generated ${plan.outputs.size} SDK bindings from the Rust parser contract`
  )

  return plan
}

if (Bun.main === Bun.fileURLToPath(import.meta.url)) {
  const [input, ...rest] = Bun.argv.slice(2)

  if (rest.length) {
    throw new Error(
      'usage: bun packages/sdk/scripts/generate-bindings.ts [contracts-dir]'
    )
  }

  await applyOutputManifest(
    repositoryRoot,
    await planSdkBindings(input ? path.resolve(input) : undefined)
  )
}
