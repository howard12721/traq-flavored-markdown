import path from 'node:path'

import { goFrame } from '../../contracts/emitters/frame.ts'
import { goNodes as contractGoNodes } from '../../contracts/emitters/go.ts'
import { kotlinContracts } from '../../contracts/emitters/kotlin.ts'
import { nodeFiles } from '../../contracts/emitters/nodes.ts'
import { block, lines, sourceFile } from '../../contracts/emitters/source.ts'
import { readManifest, runCommand } from '../../contracts/io/io.ts'
import { OutputManifest } from '../../contracts/io/output-manifest.ts'
import {
  type ContractPackage,
  assertNodeGroup,
  nodeGroup,
  nodeGroups
} from '../../contracts/model/groups.ts'
import {
  parseCoreManifest,
  parseNodeManifest
} from '../../contracts/model/manifest.ts'
import type { RawSchema } from '../../contracts/model/schema.ts'
import {
  cargoTargetDirectory,
  kotlinSource,
  packageOutputRoot,
  repositoryRoot
} from '../paths.ts'

const runCargo = (command: string[]) =>
  runCommand(command, repositoryRoot).env({
    ...Bun.env,
    CARGO_TARGET_DIR: cargoTargetDirectory()
  })

export async function planCoreContracts() {
  const input = path.join(cargoTargetDirectory(), 'core-contracts')

  await runCargo([
    'cargo',
    'run',
    '--locked',
    '-p',
    'markdown-contract-export',
    '--bin',
    'export-core-contracts',
    '--',
    input
  ])

  const { limits } = await readManifest(input, parseCoreManifest)
  const plan = new OutputManifest()

  plan.add(
    'core',
    kotlinSource('core', 'core/GeneratedLimits.kt'),
    sourceFile(
      lines(
        '// Generated from Rust AST validation defaults. Do not edit.',
        'package jp.traq.markdown.core'
      ),
      `val documentLimits = DocumentLimits(sourceBytes = ${limits.sourceBytes}, payloadBytes = ${limits.payloadBytes}, nodes = ${limits.nodes}, depth = ${limits.depth})`
    )
  )

  plan.add(
    'core',
    'packages/core/typescript/src/generated/limits.ts',
    sourceFile(
      lines(
        '// Generated from Rust AST validation defaults. Do not edit.',
        `export const documentLimits = Object.freeze(${JSON.stringify(limits)} as const)`
      )
    )
  )

  plan.add(
    'core',
    'packages/core/go/ast/generated_limits.go',
    sourceFile(
      lines(
        '// Code generated from Rust AST validation defaults. DO NOT EDIT.',
        'package ast'
      ),
      block(
        'const (',
        lines(
          `maxSourceBytes = ${limits.sourceBytes}`,
          `maxJSONBytes = ${limits.payloadBytes}`,
          `maxDocumentNodes = ${limits.nodes}`,
          `maxDocumentDepth = ${limits.depth}`
        ),
        ')'
      )
    )
  )

  plan.add('core', 'packages/core/go/contract/generated_frame.go', goFrame())
  return plan
}

async function generateContractGroup(
  packageName: ContractPackage,
  group: string
) {
  const destination = packageOutputRoot(packageName)
  const metadata = nodeGroup(group)
  if (metadata.owner !== packageName) {
    throw new Error(
      `Node contract group ${group} does not belong to ${packageName}`
    )
  }

  const input = path.join(cargoTargetDirectory(), 'typescript-contracts', group)

  await runCargo([
    'cargo',
    'run',
    '--locked',
    '-p',
    'markdown-contract-export',
    '--features',
    'plugin-contracts',
    '--bin',
    'export-plugin-contracts',
    '--',
    group,
    input
  ])

  const manifest = await readManifest(input, parseNodeManifest)
  assertNodeGroup(group, manifest.nodes)
  const goPath = path.join(destination, metadata.goGeneratedPath)

  const entries: [string, RawSchema][] = Object.entries(manifest.nodes).map(
    ([key, node]) => [key, node.schema]
  )

  const plan = new OutputManifest()

  plan.add(
    packageName,
    kotlinSource(packageName, `plugins/${group}/GeneratedNodes.kt`),
    kotlinContracts(
      'plugins.' + group,
      entries.map(([, schema]) => schema),
      { nodes: manifest.nodes }
    )
  )

  plan.add(
    packageName,
    path.relative(repositoryRoot, goPath),
    contractGoNodes(
      entries,
      group,
      Object.fromEntries(
        Object.entries(manifest.nodes).map(([key, node]) => [
          key,
          node.structure
        ])
      )
    )
  )

  const typescript = nodeFiles(manifest).get(`${group}.ts`)
  if (typescript === undefined) {
    throw new Error('Missing TypeScript node group: ' + group)
  }

  plan.add(
    packageName,
    path.relative(
      repositoryRoot,
      path.join(destination, metadata.typescriptGeneratedPath)
    ),
    typescript
  )

  return plan
}

export async function planPluginContracts(packageName: ContractPackage) {
  const plan = new OutputManifest()

  for (const [group, metadata] of Object.entries(nodeGroups)) {
    if (metadata.owner === packageName) {
      plan.merge(await generateContractGroup(packageName, group))
    }
  }

  return plan
}
