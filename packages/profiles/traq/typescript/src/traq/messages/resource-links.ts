export type TraqLink = { type: 'file' | 'message'; id: string }
export type ResourceLink = TraqLink | { type: 'url'; url: string }

export function normalizeTraqOrigin(origin: string) {
  return origin.replace(/\/+$/, '')
}

function pathAtOrigin(value: string, origin: string) {
  const base = normalizeTraqOrigin(origin)
  if (!base || !value.startsWith(base)) return

  const rest = value.slice(base.length)
  const first = rest[0]
  if (first !== undefined && !['/', '?', '#'].includes(first)) return

  return rest
}

function resourceAtPath(rest: string): TraqLink | undefined {
  const [path = ''] = rest.split(/[?#]/, 1)

  const match =
    /^\/(files|messages)\/([\da-fA-F]{8}-[\da-fA-F]{4}-[\da-fA-F]{4}-[\da-fA-F]{4}-[\da-fA-F]{12})$/.exec(
      path
    )
  const [full, type, id] = match ?? []
  if (full !== path || !type || !id) return

  return {
    type: type === 'files' ? 'file' : 'message',
    id: id.toLowerCase()
  }
}

/** Shared lexical policy with Rust processing/links.rs; no URL normalization.
 * Only the configured origin and an exact UUID path identify a traQ resource.
 */
export function classifyTraqLink(
  value: string,
  origin: string
): TraqLink | undefined {
  const rest = pathAtOrigin(value, origin)
  return rest === undefined ? undefined : resourceAtPath(rest)
}

/** Identify a traQ resource or an external HTTP(S) URL. */
export function parseResourceLink(
  value: string,
  origin: string
): ResourceLink | undefined {
  let url: URL

  try {
    url = new URL(value)
  } catch {
    return
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return

  const rest = pathAtOrigin(value, origin)
  return rest === undefined ? { type: 'url', url: value } : resourceAtPath(rest)
}
