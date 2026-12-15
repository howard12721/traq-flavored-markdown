import { cp } from 'node:fs/promises'
import path from 'node:path'

import { expect, test } from 'bun:test'

import { withTempDirectory } from '../infrastructure/temp-directory.ts'
import { dependencyGraph } from '../package-graph.ts'
import { repositoryRoot } from '../paths.ts'
import type { PackageName } from '../paths.ts'
import { runTasks } from './tasks.ts'
import { workspaceTasks } from './workspace.ts'

test('selective builds generate only artifacts reachable from the requested package', async () => {
  const graph = dependencyGraph<PackageName>([
    ['core', []],
    ['plugin-commonmark', ['core']],
    ['plugin-extensions', ['core']],
    ['plugin-traq', ['core']],
    ['sdk', ['core']],
    [
      'profile-traq',
      ['sdk', 'plugin-commonmark', 'plugin-extensions', 'plugin-traq']
    ],
    ['runtime-traq', ['sdk']]
  ])

  const calls: string[] = []

  const tasks = workspaceTasks(
    graph,
    {
      contracts: async name => {
        calls.push(`contracts:${name}`)
      },

      prepare: async name => {
        calls.push(`prepare:${name}`)
      },

      typescript: async name => {
        calls.push(`typescript:${name}`)
      },

      styles: async name => {
        calls.push(`styles:${name}`)
      },

      wasm: async () => {
        calls.push('wasm:runtime-traq')
      },

      metadata: async () => {
        calls.push('metadata:runtime-traq')
      }
    },
    new Set(['profile-traq', 'plugin-traq'])
  )

  await runTasks(tasks, ['build:core'])
  expect(calls).toEqual(['contracts:core', 'prepare:core', 'typescript:core'])
  calls.length = 0
  await runTasks(tasks, ['build:plugin-extensions'])
  expect(calls).not.toContain('contracts:plugin-traq')
  expect(calls).not.toContain('contracts:sdk')
  expect(calls.filter(call => call === 'contracts:core')).toHaveLength(1)

  expect(calls).not.toContain('typescript:plugin-commonmark')

  expect(calls.at(-1)).toBe('typescript:plugin-extensions')
  calls.length = 0
  await runTasks(tasks, ['build:sdk'])
  expect(calls.filter(call => call === 'prepare:sdk')).toHaveLength(1)

  expect(calls).not.toContain('contracts:runtime-traq')
  expect(calls).not.toContain('wasm:runtime-traq')
  expect(calls).not.toContain('styles:profile-traq')

  calls.length = 0
  await runTasks(tasks, ['build:profile-traq'])

  expect(calls).toContain('styles:plugin-traq')

  expect(calls.indexOf('styles:profile-traq')).toBeGreaterThan(
    calls.indexOf('styles:plugin-traq')
  )

  expect(calls).not.toContain('wasm:runtime-traq')

  calls.length = 0
  await runTasks(tasks, ['build:runtime-traq'])

  expect(calls.indexOf('wasm:runtime-traq')).toBeGreaterThan(
    calls.indexOf('typescript:core')
  )

  expect(calls.indexOf('metadata:runtime-traq')).toBeGreaterThan(
    calls.indexOf('wasm:runtime-traq')
  )

  expect(calls).not.toContain('styles:profile-traq')
})

test('SDK build modules load without runtime sources or built workspace packages', async () => {
  await withTempDirectory('build-bootstrap-', async root => {
    // Bootstrap the SDK without runtime scripts, workspace links or build outputs.
    for (const directory of [
      'tools/workspace',
      'tools/contracts',
      'packages/sdk/scripts',
      'packages/sdk/typescript/src/generated'
    ]) {
      await cp(
        path.join(repositoryRoot, directory),
        path.join(root, directory),
        { recursive: true }
      )
    }

    const child = Bun.spawn(
      [
        Bun.argv[0],
        '--no-install',
        '--eval',
        `
          import assert from 'node:assert/strict'
          const { buildWorkspace } = await import('./tools/workspace/build/workspace.ts')
          const { planSdkBindings } = await import('./packages/sdk/scripts/generate-bindings.ts')
          assert.equal(typeof buildWorkspace, 'function')
          assert.equal(typeof planSdkBindings, 'function')
        `
      ],
      { cwd: root, stdout: 'pipe', stderr: 'pipe' }
    )

    const [exitCode, stdout, stderr] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text()
    ])

    expect({ exitCode, stdout, stderr }).toEqual({
      exitCode: 0,
      stdout: '',
      stderr: ''
    })
  })
})
