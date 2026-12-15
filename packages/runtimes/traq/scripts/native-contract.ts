import type { ArtifactManifest } from '../../../../tools/contracts/model/manifest.ts'
import { semanticContractId } from '../../../sdk/scripts/contract-identity.ts'

export function nativeJsonContractId(manifest: ArtifactManifest): string {
  const { inputBytes, outputBytes, document } = manifest.limits
  const operations = Object.fromEntries(
    Object.entries(manifest.abi.operations).map(
      ([
        name,
        { input, result, requestSchema, responseSchema, projectionResponses }
      ]) => [
        name,
        { input, result, requestSchema, responseSchema, projectionResponses }
      ]
    )
  )

  return semanticContractId({
    abi: {
      error: manifest.abi.error,
      operations,
      configurationReply: null
    },
    nodes: manifest.nodes,
    processing: manifest.processing,
    directions: manifest.directions,
    grammarCatalog: manifest.grammarCatalog,
    limits: { inputBytes, outputBytes, document }
  })
}
