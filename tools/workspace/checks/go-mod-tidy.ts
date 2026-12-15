import { copyFile } from 'node:fs/promises'
import path from 'node:path'

import { readPackageManifest } from '../infrastructure/npm-manifest.ts'
import { captureProcess } from '../infrastructure/process.ts'
import { withTempDirectory } from '../infrastructure/temp-directory.ts'
import { readGoPackageGraph } from '../package-graph.ts'
import { repositoryRoot } from '../paths.ts'
import { validateGoMod } from '../release-go.ts'
import { goVersion } from '../release/version.ts'

export async function checkGoModTidy(root = repositoryRoot) {
  const graph = await readGoPackageGraph(root)
  const { published } = graph
  const manifest = await readPackageManifest(path.join(root, 'package.json'))
  const { tag } = goVersion(`v${manifest.version}`)
  const env = { ...Bun.env, GOWORK: 'off' }
  const changes: string[] = []

  for (const module of graph.modules.values()) {
    validateGoMod(module, graph, tag)

    const directory = path.join(root, module.directory)
    const original = await Bun.file(path.join(directory, 'go.mod')).text()
    const replacements = published
      .filter(dependency => dependency !== module)
      .map(dependency => {
        const location = path.resolve(root, dependency.directory)
        const portablePath = JSON.stringify(location.replaceAll('\\', '/'))

        return {
          add: `replace ${dependency.path} ${tag} => ${portablePath}`,
          drop: `-dropreplace=${dependency.path}@${tag}`
        }
      })

    const tidied = await withTempDirectory('markdown-go-tidy-', async temp => {
      const modfile = path.join(temp, 'go.mod')
      const sumfile = path.join(directory, 'go.sum')

      // Local sources let tidy resolve the release version before it is tagged.
      await Bun.write(
        modfile,
        [
          original.trimEnd(),
          '',
          ...replacements.map(item => item.add),
          ''
        ].join('\n')
      )

      if (await Bun.file(sumfile).exists()) {
        await copyFile(sumfile, path.join(temp, 'go.sum'))
      }

      await captureProcess(
        'go',
        ['mod', 'tidy', `-modfile=${modfile}`],
        directory,
        { env }
      )

      return captureProcess(
        'go',
        [
          'mod',
          'edit',
          ...replacements.map(item => item.drop),
          '-print',
          modfile
        ],
        directory,
        { env }
      )
    })

    if (tidied !== original.replaceAll('\r\n', '\n')) {
      changes.push(
        `${module.directory}/go.mod needs go mod tidy. Expected:\n${tidied}`
      )
    }
  }

  if (changes.length) {
    throw new Error(changes.join('\n'))
  }

  console.log(
    `Go module manifests are tidy for ${graph.modules.size} workspace modules`
  )
}
