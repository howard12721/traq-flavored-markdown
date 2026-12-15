import { isRecord } from '../../workspace/infrastructure/json.ts'

function target(value: unknown) {
  if (!isRecord(value)) return value

  if (value.type === 'url') {
    const url = isRecord(value.destination) ? value.destination.url : value.url
    if (typeof url === 'string') return { type: 'url', url }
  }

  if (
    (value.type === 'message' || value.type === 'file') &&
    typeof value.id === 'string'
  ) {
    return { type: value.type, id: value.id }
  }

  return value
}

// Link syntax and discovery metadata are specific to the renderer.
export function embeddingKey(value: unknown) {
  return JSON.stringify(Array.isArray(value) ? value.map(target) : value)
}
