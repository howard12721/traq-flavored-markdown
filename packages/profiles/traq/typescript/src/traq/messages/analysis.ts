import type {
  DocumentContext,
  DocumentInput,
  DocumentSchema,
  ReadonlyNode
} from '@traq-flavored-markdown/core'
import { validateLink as defaultLinkPolicy } from '@traq-flavored-markdown/core/html'

import { definitions, names, schema } from '../../nodes.js'
import { type ResourceLink, parseResourceLink } from './resource-links.js'

const defaultSchema = schema.withUnknownNodes()

export interface MessageLink {
  readonly target: ResourceLink
  readonly form: 'explicit' | 'autolink' | 'linkify'
}

/** Semantic targets; presentation overlays are built independently by each view. */
export interface MessageAnalysis {
  readonly context: DocumentContext
  readonly links: ReadonlyMap<ReadonlyNode, MessageLink>
  readonly resourceLinks: readonly ResourceLink[]
  readonly endsWithResourceLink: boolean
}

function isStandaloneLink(
  node: ReadonlyNode,
  previous: ReadonlyNode | undefined,
  links: ReadonlyMap<ReadonlyNode, MessageLink>
): boolean {
  return (
    links.get(node)?.form === 'linkify' &&
    (!previous || previous.kind === names.Softbreak)
  )
}

/** Analyze each visible link once without making rendering choices. */
export function analyzeMessage(
  input: DocumentInput,
  origin: string,
  validateLink: (value: string) => boolean = defaultLinkPolicy,
  documentSchema: DocumentSchema = defaultSchema
): MessageAnalysis {
  const context = documentSchema.createDocument(input)
  const links = new Map<ReadonlyNode, MessageLink>()
  const resourceLinks: ResourceLink[] = []
  const identities = new Set<string>()

  for (const node of context.walk(
    undefined,
    node => node.kind !== names.Spoiler && node.kind !== names.Image
  )) {
    if (
      context.matches(node, definitions.Link) &&
      validateLink(node.data.destination)
    ) {
      const value = parseResourceLink(node.data.destination, origin)
      if (!value) continue

      const target = Object.freeze(value)
      links.set(node, Object.freeze({ target, form: node.data.form }))

      const identity =
        target.type === 'url' ? undefined : `${target.type}:${target.id}`

      if (identity === undefined || !identities.has(identity)) {
        resourceLinks.push(target)
        if (identity !== undefined) identities.add(identity)
      }
    }
  }

  const blocks = context.document.children.filter(
    node => node.kind !== names.BlankLine
  )

  const paragraph = blocks.at(-1)

  const children =
    paragraph?.kind === names.Paragraph ? (paragraph.children ?? []) : []

  const last = children.at(-1)

  return Object.freeze({
    context,
    links,
    resourceLinks: Object.freeze(resourceLinks),
    endsWithResourceLink:
      !!last && isStandaloneLink(last, children.at(-2), links)
  })
}

/** Uses the same semantic analysis as prepared message views. */
export function endsWithResourceLink(
  input: DocumentInput,
  origin: string,
  validateLink: (value: string) => boolean = defaultLinkPolicy
): boolean {
  return analyzeMessage(input, origin, validateLink).endsWithResourceLink
}
