import { copyFile, mkdir } from 'node:fs/promises'
import path from 'node:path'

import { expect, test } from 'bun:test'

import { withTempDirectory } from './infrastructure/temp-directory.ts'
import { privateGoModules, readGoPackageGraph } from './package-graph.ts'
import { repositoryRoot } from './paths.ts'
import {
  goReleaseTags,
  runGoRelease,
  validateGoMod,
  validateGoWork
} from './release-go.ts'

const repository = 'github.com/traPtitech/traq-flavored-markdown'
const core = `${repository}/packages/core/go`
const sdk = `${repository}/packages/sdk/go`
const publishedDirectories = [
  'packages/core/go',
  'packages/plugins/commonmark/go',
  'packages/plugins/extensions/go',
  'packages/plugins/traq/go',
  'packages/sdk/go',
  'packages/profiles/traq/go',
  'packages/runtimes/traq/go'
]
const workspaceDirectories = [
  ...publishedDirectories,
  ...privateGoModules.map(module => module.directory)
]

test('Go tags use each module directory as their prefix', async () => {
  expect(await goReleaseTags('v0.1.4')).toEqual(
    publishedDirectories.map(directory => `${directory}/v0.1.4`)
  )
})

test('Go module validation rejects unpublished versions and replacements', async () => {
  const graph = await readGoPackageGraph()
  const original = graph.modules.get('packages/sdk/go')!

  const manifest = {
    Module: { Path: sdk },
    Require: [{ Path: core, Version: 'v0.1.4' }],
    Replace: null
  }

  expect(() =>
    validateGoMod({ ...original, manifest }, graph, 'v0.1.4')
  ).not.toThrow()

  manifest.Require[0].Version = 'v0.0.0-00010101000000-000000000000'

  expect(() =>
    validateGoMod({ ...original, manifest }, graph, 'v0.1.4')
  ).toThrow('Go dependencies')

  manifest.Require[0].Version = 'v0.1.4'

  expect(() =>
    validateGoMod(
      { ...original, manifest: { ...manifest, Replace: [{}] } },
      graph,
      'v0.1.4'
    )
  ).toThrow('module-local replacements')
})

test('workspace replacements must point at the tagged local modules', async () => {
  const graph = await readGoPackageGraph()

  const workspace = {
    Use: workspaceDirectories.map(directory => ({
      DiskPath: `./${directory}`
    })),
    Replace: publishedDirectories.map(directory => ({
      Old: { Path: `${repository}/${directory}`, Version: 'v0.1.4' },
      New: { Path: `./${directory}` }
    }))
  }

  expect(() => validateGoWork(workspace, graph, 'v0.1.4')).not.toThrow()
  workspace.Replace[0].Old.Version = 'v0.1.3'

  expect(() => validateGoWork(workspace, graph, 'v0.1.4')).toThrow(
    'go.work replacements'
  )
})

test('Go release refuses v2 until module paths have a major suffix', async () => {
  await expect(runGoRelease(['v2.0.0', '--check'])).rejects.toThrow(
    'versioned module path'
  )
})

test('Go release preparation synchronizes all module and workspace versions', async () => {
  const publishedModules = (await readGoPackageGraph()).published.map(
    module => module.path
  )

  await withTempDirectory('markdown-go-release-', async root => {
    await copyFile(
      path.join(repositoryRoot, 'go.work'),
      path.join(root, 'go.work')
    )

    for (const directory of workspaceDirectories) {
      await mkdir(path.join(root, directory), { recursive: true })

      for (const filename of ['go.mod', 'go.sum']) {
        const source = path.join(repositoryRoot, directory, filename)

        if (filename === 'go.mod' || (await Bun.file(source).exists())) {
          await copyFile(source, path.join(root, directory, filename))
        }
      }
    }

    await runGoRelease(['v0.1.4', '--prepare'], root)
    await runGoRelease(['v0.1.4', '--check'], root)

    expect(await Bun.file(path.join(root, 'go.work')).text()).toContain(
      'packages/sdk/go v0.1.4 => ./packages/sdk/go'
    )

    expect(
      await Bun.file(path.join(root, 'packages/sdk/go/go.mod')).text()
    ).toContain(`${core} v0.1.4`)

    expect(
      await Bun.file(path.join(root, 'packages/sdk/go/go.sum')).text()
    ).not.toContain('v0.0.0-20260909')

    const list = Bun.spawn(['go', 'list', '-m', ...publishedModules], {
      cwd: path.join(root, 'packages/sdk/go'),
      env: { ...Bun.env, GOWORK: path.join(root, 'go.work'), GOPROXY: 'off' },
      stdout: 'pipe',
      stderr: 'pipe'
    })

    const [modules, diagnostics, exitCode] = await Promise.all([
      new Response(list.stdout).text(),
      new Response(list.stderr).text(),
      list.exited
    ])

    expect(diagnostics).toBe('')
    expect(exitCode).toBe(0)
    expect(modules.trim().split(/\r?\n/)).toEqual(publishedModules)
  })
}, 30_000)
