import { createRequire } from 'node:module'
import path from 'node:path'

import { jsonObject, jsonString, readJson } from '../infrastructure/json.ts'
import { captureProcess } from '../infrastructure/process.ts'
import { withTempDirectory } from '../infrastructure/temp-directory.ts'
import { readNpmPackageGraph } from '../package-graph.ts'
import { packageRoot, repositoryRoot, runtimeTraqRoot } from '../paths.ts'
import { checkIsolatedPackages } from './isolated-packages.ts'
import { readNpmPack } from './npm-pack.ts'

const capture = (command: string, args: string[], cwd: string) =>
  captureProcess(command, args, cwd, {
    log: message => console.log(`[check:package] ${message}`)
  })

const bun = Bun.argv[0]
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'

const archiveName = (archive: string) =>
  archive.slice(
    Math.max(archive.lastIndexOf('/'), archive.lastIndexOf('\\')) + 1
  )

const { graph, manifests } = await readNpmPackageGraph()
const packageNames = graph.order

await withTempDirectory('markdown-packages-', async temporaryDirectory => {
  const archives: string[] = []

  for (const repo of packageNames) {
    const cwd = packageRoot(repo)

    const packed = readNpmPack(
      await capture(
        npm,
        [
          'pack',
          '--json',
          '--ignore-scripts',
          '--pack-destination',
          temporaryDirectory
        ],
        cwd
      ),
      manifests[repo].name
    )

    const archive = path.join(temporaryDirectory, packed.filename)
    archives.push(archive)
    const files = new Set(packed.files.map(file => file.path))
    const manifest = manifests[repo]

    const exported = (value: unknown): string[] =>
      typeof value === 'string'
        ? value.includes('*')
          ? []
          : [value.replace(/^\.\//, '')]
        : value && typeof value === 'object'
          ? Object.values(value).flatMap(exported)
          : []

    for (const name of ['LICENSE', ...exported(manifest.exports)]) {
      if (!files.has(name)) throw Error(repo + ': missing ' + name)
    }

    if (repo === 'sdk') {
      for (const name of ['dist/runtime/index.js', 'dist/runtime/index.d.ts']) {
        if (!files.has(name)) throw Error(repo + ': missing ' + name)
      }
    }

    for (const name of files) {
      if (/^(?:typescript|crates|go|tests|node_modules)\//.test(name)) {
        throw Error(repo + ': shipped source ' + name)
      }
    }

    if (repo !== 'runtime-traq' && [...files].some(n => n.endsWith('.wasm'))) {
      throw Error('Unexpected Wasm in ' + repo)
    }
  }

  await checkIsolatedPackages(
    packageNames.map((owner, index) => ({
      name: manifests[owner].name,
      archive: archives[index],
      root: packageRoot(owner)
    }))
  )

  const packageDependencies = Object.fromEntries(
    packageNames.map((name, index) => [
      manifests[name].name,
      `file:./${archiveName(archives[index])}`
    ])
  )

  await Bun.write(
    `${temporaryDirectory}/package.json`,
    JSON.stringify({
      private: true,
      type: 'module',
      dependencies: packageDependencies,
      overrides: packageDependencies
    })
  )

  await capture(
    npm,
    [
      'install',
      '--ignore-scripts',
      '--no-save',
      '--no-audit',
      '--no-fund',
      '--registry=https://registry.npmjs.org'
    ],
    temporaryDirectory
  )

  // Resolve the public SCSS using only the installed package tree.
  const sass = path.join(
    path.dirname(
      createRequire(
        path.join(packageRoot('profile-traq'), 'package.json')
      ).resolve('sass/package.json')
    ),
    'sass.js'
  )

  await Bun.write(
    `${temporaryDirectory}/theme.scss`,
    [
      '@use "pkg:@traq-flavored-markdown/profile-traq/styles/index";',
      '@use "pkg:@traq-flavored-markdown/plugin-extensions/styles/mixins" as extensions;',
      '@use "pkg:@traq-flavored-markdown/plugin-traq/styles/mixins" as traq;',
      ':where(.markdown-body, .markdown-inline-body) {',
      '  @include traq.styles;',
      '  @include extensions.styles;',
      '}'
    ].join('\n')
  )

  await capture(
    bun,
    [sass, '--pkg-importer=node', '--no-source-map', 'theme.scss', 'theme.css'],
    temporaryDirectory
  )

  const theme = await Bun.file(`${temporaryDirectory}/theme.css`).text()

  for (const selector of ['.markdown-body', '.spoiler', '.katex-block']) {
    if (!theme.includes(selector)) {
      throw Error('Packed SCSS missing ' + selector)
    }
  }

  const tsc = path.join(
    path.dirname(
      Bun.fileURLToPath(import.meta.resolve('@typescript/native/package.json'))
    ),
    'bin/tsc'
  )

  for (const file of [
    'tests/support/markdown-host.ts',
    'tests/support/traq-markdown.ts'
  ]) {
    await Bun.write(
      path.join(temporaryDirectory, file),
      Bun.file(path.join(repositoryRoot, file))
    )
  }

  for (const name of ['sdk', 'renderer']) {
    const source = path.join('tests/package-consumer', name)
    const consumer = path.join(source, name + '.ts')

    if (name === 'renderer') {
      // The runtime consumer above proves that optional adapters are absent.
      // HTML consumers opt in explicitly before importing the adapter entrypoint.
      await capture(
        npm,
        [
          'install',
          '--ignore-scripts',
          '--no-save',
          '--no-audit',
          '--no-fund',
          '--registry=https://registry.npmjs.org',
          `highlight.js@${jsonString(manifests['plugin-commonmark'].peerDependencies?.['highlight.js'], 'plugin-commonmark peer highlight.js')}`,
          `katex@${jsonString(manifests['plugin-extensions'].peerDependencies?.['katex'], 'plugin-extensions peer katex')}`
        ],
        temporaryDirectory
      )
    }

    await Bun.write(
      path.join(temporaryDirectory, consumer),
      Bun.file(path.join(repositoryRoot, source, 'types.ts'))
    )

    await capture(
      bun,
      [
        tsc,
        '--noEmit',
        '--strict',
        ...(name === 'renderer' ? ['--exactOptionalPropertyTypes'] : []),
        '--target',
        'ES2022',
        '--module',
        'NodeNext',
        '--moduleResolution',
        'NodeNext',
        '--allowImportingTsExtensions',
        consumer
      ],
      temporaryDirectory
    )

    await Bun.write(
      path.join(temporaryDirectory, consumer),
      Bun.file(path.join(repositoryRoot, source, 'runtime.ts'))
    )

    const file = path.join(runtimeTraqRoot, 'dist', 'contract.json')
    const contract = jsonObject(await readJson(file), file)
    const digest = jsonString(contract.sha256, file + '.sha256')

    await Bun.stdout.write(
      await capture(bun, [consumer, digest], temporaryDirectory)
    )

    await Bun.stdout.write(
      await capture('node', [consumer, digest], temporaryDirectory)
    )
  }

  await Bun.write(
    `${temporaryDirectory}/vue-editor.ts`,
    Bun.file(path.join(packageRoot('vue-editor'), 'scripts', 'consumer.ts'))
  )

  await capture(
    bun,
    [
      tsc,
      '--noEmit',
      '--strict',
      '--target',
      'ES2022',
      '--module',
      'NodeNext',
      '--moduleResolution',
      'NodeNext',
      'vue-editor.ts'
    ],
    temporaryDirectory
  )

  await capture(bun, ['vue-editor.ts'], temporaryDirectory)
  await capture('node', ['vue-editor.ts'], temporaryDirectory)

  console.log(
    `${packageNames.length} packed packages: SDK, renderer, declarations, CSS and Wasm integration passed`
  )
})
