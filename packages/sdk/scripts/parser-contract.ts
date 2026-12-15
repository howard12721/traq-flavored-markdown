import path from 'node:path'

import { runCommand } from '../../../tools/contracts/io/io.ts'
import { cargoTargetDirectory } from '../../../tools/workspace/paths.ts'

export const parserContractDirectory = () =>
  path.join(cargoTargetDirectory(), 'parser-contract')

export async function exportParserContract(): Promise<string> {
  const target = cargoTargetDirectory()
  const directory = parserContractDirectory()

  await runCommand([
    'cargo',
    'run',
    '--locked',
    '-p',
    'markdown-runtime-abi-wasm',
    '--features',
    'contracts',
    '--bin',
    'export-parser-contract',
    '--',
    directory
  ]).env({ ...Bun.env, CARGO_TARGET_DIR: target })

  return directory
}
