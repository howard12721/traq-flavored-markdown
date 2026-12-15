import {
  jsonObject,
  jsonString,
  optionalField,
  readJson,
  stringRecord
} from './json.ts'

export async function readPackageManifest(file: string) {
  const value = jsonObject(await readJson(file), file)

  if (value.private !== undefined && typeof value.private !== 'boolean') {
    throw new Error(`Expected a boolean in ${file}.private`)
  }

  const config = optionalField(
    value.publishConfig,
    file + '.publishConfig',
    jsonObject
  )
  const publishConfig = config && {
    access: optionalField(
      config.access,
      file + '.publishConfig.access',
      jsonString
    ),
    registry: optionalField(
      config.registry,
      file + '.publishConfig.registry',
      jsonString
    )
  }

  return {
    name: jsonString(value.name, file + '.name'),
    version: jsonString(value.version, file + '.version'),
    private: value.private,
    exports: value.exports,
    packageManager: optionalField(
      value.packageManager,
      file + '.packageManager',
      jsonString
    ),
    publishConfig,
    scripts: optionalField(value.scripts, file + '.scripts', stringRecord),
    dependencies: optionalField(
      value.dependencies,
      file + '.dependencies',
      stringRecord
    ),
    devDependencies: optionalField(
      value.devDependencies,
      file + '.devDependencies',
      stringRecord
    ),
    peerDependencies: optionalField(
      value.peerDependencies,
      file + '.peerDependencies',
      stringRecord
    )
  }
}
