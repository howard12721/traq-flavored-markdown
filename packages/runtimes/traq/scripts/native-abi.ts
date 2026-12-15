import path from 'node:path'

import { $ } from 'bun'

import {
  cargoTargetDirectory,
  repositoryRoot,
  runtimeTraqRoot
} from '../../../../tools/workspace/paths.ts'

export async function exportNativeAbi() {
  const target = cargoTargetDirectory()
  const directory = path.join(target, 'traq-native-abi')
  const source = path.join(runtimeTraqRoot, 'crates/ffi/src/lib.rs')

  await $.cwd(repositoryRoot).env({
    ...Bun.env,
    CARGO_TARGET_DIR: target
  })`cargo run --locked -p markdown-runtime-protocol --features native-abi --bin export-native-abi -- ${source} ${directory}`

  const [declarations, header] = await Promise.all([
    Bun.file(path.join(directory, 'declarations.h')).text(),
    Bun.file(path.join(directory, 'header.h')).text()
  ])

  const marker = '@TFM_ABI_ID@'
  if (!header.includes(marker)) {
    throw new Error('Missing C ABI ID in the header')
  }

  const id = new Bun.CryptoHasher('sha256').update(declarations).digest('hex')
  return { id, header: header.replace(marker, id) }
}
