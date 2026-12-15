import path from 'node:path'

import { expect, test } from 'bun:test'

import { checkGoModTidy } from './checks/go-mod-tidy.ts'
import { nativePackageNames, owners } from './descriptor.ts'
import { withTempDirectory } from './infrastructure/temp-directory.ts'
import { privateGoModules } from './package-graph.ts'

test('Go module check reports missing indirect requirements in an unpublished release', async () => {
  await withTempDirectory('markdown tidy fixture-', async root => {
    const version = '0.99.0'
    const core = 'example.com/markdown/packages/core/go'
    const sdk = 'example.com/markdown/packages/sdk/go'
    const dependencies = new Map([
      ['sdk', core],
      ['profile-traq', sdk]
    ])
    const directories = nativePackageNames.map(
      owner => `${owners[owner].directory}/go`
    )

    await Bun.write(
      path.join(root, 'package.json'),
      JSON.stringify({ name: 'markdown', version })
    )
    await Bun.write(
      path.join(root, 'go.work'),
      `go 1.26.0\n\nuse (\n${[...directories, ...privateGoModules.map(module => module.directory)].map(directory => `\t./${directory}\n`).join('')})\n`
    )
    for (const module of privateGoModules) {
      await Bun.write(
        path.join(root, module.directory, 'go.mod'),
        `module ${module.path}\n\ngo 1.26.0\n`
      )
    }

    for (const owner of nativePackageNames) {
      const directory = `${owners[owner].directory}/go`
      const dependency = dependencies.get(owner)
      const require = dependency ? `\nrequire ${dependency} v${version}\n` : ''
      const imports = dependency ? `\nimport _ "${dependency}"\n` : ''

      await Bun.write(
        path.join(root, directory, 'go.mod'),
        `module example.com/markdown/${directory}\n\ngo 1.26.0\n${require}`
      )
      await Bun.write(
        path.join(root, directory, 'fixture.go'),
        `package fixture\n${imports}`
      )
    }

    const profile = Bun.file(
      path.join(root, owners['profile-traq'].directory, 'go/go.mod')
    )
    const original = await profile.text()
    const indirect = `require ${core} v${version} // indirect`
    const expected = `${original}\n${indirect}\n`

    await expect(checkGoModTidy(root)).rejects.toThrow(
      `packages/profiles/traq/go/go.mod needs go mod tidy. Expected:\n${expected}`
    )
    expect(await profile.text()).toBe(original)

    await Bun.write(profile, expected)
    await checkGoModTidy(root)
  })
})
