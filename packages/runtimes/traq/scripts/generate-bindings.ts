import path from 'node:path'

import { rustFrame } from '../../../../tools/contracts/emitters/frame.ts'
import { kotlinContracts } from '../../../../tools/contracts/emitters/kotlin.ts'
import {
  block,
  lines,
  sourceFile
} from '../../../../tools/contracts/emitters/source.ts'
import { readManifest } from '../../../../tools/contracts/io/io.ts'
import { OutputManifest } from '../../../../tools/contracts/io/output-manifest.ts'
import { binaryLayout } from '../../../../tools/contracts/model/binary.ts'
import { parseArtifactManifest } from '../../../../tools/contracts/model/manifest.ts'
import {
  repositoryRoot,
  runtimeTraqRoot
} from '../../../../tools/workspace/paths.ts'
import { processingFiles } from '../../../sdk/scripts/codegen/processing.ts'
import { extensionProtocolId } from '../../../sdk/scripts/contract-identity.ts'
import { exportNativeAbi } from './native-abi.ts'
import { nativeContractId } from './native-contract.ts'
import { exportNodeContracts } from './node-contracts.ts'
import {
  processingExtensionName,
  processingOperations
} from './processing-contract.ts'

export async function planTraqBindings(input?: string) {
  const manifest = await readManifest(
    input ?? (await exportNodeContracts()),
    parseArtifactManifest
  )
  const layout = binaryLayout(manifest.nodes)
  const processingId = extensionProtocolId(manifest, processingOperations)
  const operations = Object.fromEntries(
    Object.entries(manifest.abi.operations)
      .filter(([name]) => processingOperations.has(name))
      .map(([name, op]) => [name, { name, ...op }])
  )
  const exports = Object.fromEntries(
    Object.values(operations).map(op => [
      op.export,
      manifest.abi.exports[op.export]
    ])
  )

  const roots = [
    'Extraction',
    'ExtractorOptions',
    'PlainTextOptions',
    'ReferenceEmbeddingPlan'
  ]
  const names = new Set(roots)
  const schemas = Object.fromEntries(
    Object.entries(manifest.processing).filter(([name]) => names.has(name))
  )
  const files = processingFiles(schemas, manifest.directions, {
    goPackage: 'traqruntime',
    goRoots: roots
  })
  files.set(
    'kotlin/src/commonMain/kotlin/jp/traq/markdown/runtime/traq/GeneratedProcessing.kt',
    kotlinContracts('runtime.traq', Object.values(schemas), {
      wireTypes: [
        'ReferenceEmbeddingPlan',
        'ReferenceEmbeddingCandidate',
        'ReferenceKind'
      ],
      internal: ['ExtractorOptions', 'PlainTextOptions']
    })
  )

  files.set(
    'kotlin/src/commonMain/kotlin/jp/traq/markdown/runtime/traq/GeneratedContract.kt',
    sourceFile(
      lines(
        '// Generated from the Rust wire contract. Do not edit.',
        'package jp.traq.markdown.runtime.traq'
      ),
      `internal const val CONTRACT_ID = ${JSON.stringify(nativeContractId(manifest))}`
    )
  )
  files.set('crates/wire/src/generated_frame.rs', rustFrame())
  files.set(
    'crates/wire/src/generated_layout.rs',
    sourceFile(
      '// Generated from the Rust node contracts. Do not edit.',
      'pub(crate) const LAYOUT: &str = r#"' + JSON.stringify(layout) + '"#;'
    )
  )

  files.set(
    'crates/c-api/src/generated_contract.rs',
    sourceFile(
      '// Generated from the Rust wire contract. Do not edit.',
      lines(
        'pub(crate) const CONTRACT_ID: &str =',
        `    ${JSON.stringify(nativeContractId(manifest))};`
      )
    )
  )

  const nativeAbi = await exportNativeAbi()
  files.set('include/traq_markdown.h', nativeAbi.header)
  files.set(
    'crates/c-api/src/generated_abi.rs',
    sourceFile(
      '// Generated from the Rust C ABI. Do not edit.',
      lines(
        'pub(crate) const ABI_ID: &std::ffi::CStr =',
        `    c${JSON.stringify(nativeAbi.id)};`
      )
    )
  )

  files.set(
    'typescript/src/generated/abi.ts',
    sourceFile(
      '// Generated from the Rust processing ABI. Do not edit.',
      `export const operations = Object.freeze(${JSON.stringify(operations)} as const)`,
      `export const processingExtension = Object.freeze(${JSON.stringify({ name: processingExtensionName, id: processingId, exports })} as const)`
    )
  )

  const strings = (values: string[]) =>
    `[]string{${values.map(value => JSON.stringify(value)).join(',')}}`
  files.set(
    'go/generated_abi.go',
    sourceFile(
      '// Code generated from the Rust processing ABI. DO NOT EDIT.',
      'package traqruntime',
      lines(
        'import (',
        '"github.com/traPtitech/traq-flavored-markdown/packages/core/go/binding"',
        '"github.com/traPtitech/traq-flavored-markdown/packages/sdk/go"',
        ')'
      ),
      `const inputBytes = ${manifest.limits.inputBytes}`,
      Object.values(operations).map(
        op =>
          `var operation${op.name[0]!.toUpperCase() + op.name.slice(1)} = binding.Operation{Name:${JSON.stringify(op.name)}, Export:${JSON.stringify(op.export)}, Input:${JSON.stringify(op.input)}, Params:${strings(op.params)}, Result:${JSON.stringify(op.result)}, Configuration:${op.configuration}}`
      ),
      'const processingExtensionName = ' +
        JSON.stringify(processingExtensionName),
      'const processingExtensionID = ' + JSON.stringify(processingId),
      '// ProcessingExtension describes the Wasm contract for traQ processing.',
      block(
        'func ProcessingExtension() markdown.WasmExtension {',
        block(
          'return markdown.WasmExtension{',
          lines(
            'Name: processingExtensionName,',
            'ID: processingExtensionID,',
            block(
              'Exports: map[string]binding.Signature{',
              Object.entries(exports).map(
                ([name, signature]) =>
                  `${JSON.stringify(name)}: {Params:${strings(signature!.params)}, Results:${strings(signature!.results)}},`
              ),
              '},'
            )
          )
        )
      )
    )
  )

  const plan = new OutputManifest()
  for (const [name, source] of files) {
    plan.add(
      'runtime-traq',
      path.relative(repositoryRoot, path.join(runtimeTraqRoot, name)),
      source
    )
  }

  return plan
}
