import path from 'node:path'

import { compileString } from 'sass'

import type { ComparisonPlan } from '../protocol/comparison.ts'

export async function baselineStyles(plan: ComparisonPlan) {
  const version = plan.provenance.dependencies.renderer?.before
  if (!version) return

  const root = path.join(
    plan.baselineDirectory,
    'node_modules/@traptitech/traq-markdown-it'
  )
  const manifest = Bun.file(path.join(root, 'package.json'))
  if (!(await manifest.exists())) return

  const metadata: unknown = await manifest.json()
  if (
    !metadata ||
    typeof metadata !== 'object' ||
    !('version' in metadata) ||
    metadata.version !== version
  ) {
    return
  }

  return compileString(
    `@use 'markdown' with ($code-background-color: #f6f8fa);
     @use 'stamp';
     @use 'stampEffect';`,
    { loadPaths: [path.join(root, 'src/css')], style: 'compressed' }
  ).css
}
