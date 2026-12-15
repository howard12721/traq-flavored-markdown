import { decodeHTML } from 'entities'
import { type Token, Tokenizer } from 'parse5'

import { isRecord } from '../../workspace/infrastructure/json.ts'
import type { DifferenceRow } from '../protocol/comparison.ts'
import { type HtmlEdit, applyHtmlEdits } from './edits.ts'

type TagLocation = { startOffset: number; endOffset: number }

type AnchorOpening = {
  href: string
  classes: readonly string[]
  location: TagLocation
}

type Anchor = {
  opening: AnchorOpening
  closing: TagLocation
  outer?: AnchorOpening
}

const voidElements = new Set(
  'area base br col embed hr img input link meta param source track wbr'.split(
    ' '
  )
)

const literalElements = new Set([
  'code',
  'pre',
  'textarea',
  'title',
  'template'
])

const unsupportedElements = new Set(
  'script style listing xmp iframe noembed noframes plaintext svg math'.split(
    ' '
  )
)

const attribute = (tag: Token.TagToken, name: string) =>
  tag.attrs.find(value => value.name === name)?.value

const outerAnchors = (value: Anchor[]) =>
  value
    .filter(anchor => !anchor.outer)
    .sort(
      (left, right) =>
        left.opening.location.startOffset - right.opening.location.startOffset
    )

// Read the authored tag nesting, before the HTML parser repairs nested anchors
// into siblings. Tokenization respects quoted attributes and HTML comments.
// Reject unbalanced tags and raw/foreign HTML rather than guessing at repairs.
function anchors(html: string): Anchor[] | undefined {
  const stack: {
    tag: Token.TagToken
    literal: boolean
    anchor?: AnchorOpening
    outer?: AnchorOpening
  }[] = []

  const result: Anchor[] = []
  let invalid = false

  new Tokenizer(
    { sourceCodeLocationInfo: true },
    {
      onStartTag(tag) {
        if (unsupportedElements.has(tag.tagName)) invalid = true
        if (voidElements.has(tag.tagName)) return
        if (tag.selfClosing) invalid = true

        const literal =
          Boolean(stack.at(-1)?.literal) || literalElements.has(tag.tagName)

        const outer = literal
          ? undefined
          : stack.find(entry => entry.anchor !== undefined)?.anchor

        let anchor: AnchorOpening | undefined

        if (tag.tagName === 'a' && !literal) {
          const href = attribute(tag, 'href')
          const location = tag.location

          if (href === undefined || !location) {
            invalid = true
          } else {
            anchor = {
              href,
              location,
              classes: attribute(tag, 'class')?.split(/\s+/) ?? []
            }
          }
        }

        stack.push({ tag, literal, anchor, outer })
      },

      onEndTag(tag) {
        const entry = stack.pop()

        if (!entry || entry.tag.tagName !== tag.tagName) {
          invalid = true
          return
        }

        if (entry.anchor) {
          if (!tag.location) {
            invalid = true
            return
          }

          result.push({
            opening: entry.anchor,
            closing: tag.location,
            outer: entry.outer
          })
        }
      },

      onComment() {},

      onDoctype() {
        invalid = true
      },

      onEof() {},
      onCharacter() {},
      onWhitespaceCharacter() {},

      onNullCharacter() {
        invalid = true
      },

      onParseError() {
        invalid = true
      }
    }
  ).write(html, true)

  return invalid || stack.length ? undefined : result
}

const referencePrefixes = { channel: 'c', user: 'u', group: 'g' }

export function linkedReference(literal: string) {
  try {
    const value: unknown = JSON.parse(literal.slice(1))
    if (!isRecord(value)) return undefined

    const { type, id, raw } = value
    if (
      (type !== 'channel' && type !== 'user' && type !== 'group') ||
      typeof id !== 'string' ||
      typeof raw !== 'string'
    ) {
      return undefined
    }

    return {
      href: '#' + referencePrefixes[type] + '-' + encodeURIComponent(id),
      className: 'message-' + type + '-link',
      label: raw,
      literal
    }
  } catch {
    return undefined
  }
}

/** Keep the outer destination and the exact rich label; remove inner anchors. */
export function normalizeNestedLinks(
  row: Pick<DifferenceRow, 'before' | 'after'> &
    Partial<Pick<DifferenceRow, 'source'>>
) {
  if (row.before.kind !== 'html' || row.after.kind !== 'html') return undefined

  const before = row.before.value
  const after = row.after.value
  // Avoid tokenizing the overwhelmingly common messages with no nested links.
  if (![before, after].some(html => (html.match(/<a\s/gi)?.length ?? 0) > 1)) {
    return undefined
  }

  const beforeAnchors = anchors(before)
  const afterAnchors = anchors(after)
  if (!beforeAnchors || !afterAnchors) return undefined

  const beforeNested = beforeAnchors.some(anchor => anchor.outer)
  const afterNested = afterAnchors.some(anchor => anchor.outer)
  if (beforeNested === afterNested) return undefined

  const nestedHtml = beforeNested ? before : after
  const nested = beforeNested ? beforeAnchors : afterAnchors
  const edits: HtmlEdit[] = []
  const topLevel = outerAnchors(nested)
  const occurrences = new Map<string, number>()
  const byOpening = new Map<AnchorOpening, number>()

  for (const { opening } of topLevel) {
    const occurrence = occurrences.get(opening.href) ?? 0
    occurrences.set(opening.href, occurrence + 1)
    byOpening.set(opening, occurrence)
  }

  const references = Array.from(
    row.source?.matchAll(/!\{[^\n]*?\}/g) ?? [],
    match => linkedReference(match[0])
  ).filter(reference => reference !== undefined)

  const projections: {
    href: string
    occurrence: number
    literal: string
    label: string
  }[] = []

  for (const { opening, closing, outer } of nested) {
    if (!outer) continue

    const start = opening.location
    edits.push(
      { start: start.startOffset, end: start.endOffset, value: '' },
      { start: closing.startOffset, end: closing.endOffset, value: '' }
    )

    // Earlier candidates used the reference JSON as an image label.
    const label = nestedHtml.slice(start.endOffset, closing.startOffset)
    const occurrence = byOpening.get(outer)
    if (label.includes('<') || occurrence === undefined) continue

    for (const reference of references) {
      if (
        reference.href === opening.href &&
        opening.classes.includes(reference.className) &&
        decodeHTML(label) === reference.label
      ) {
        projections.push({
          href: outer.href,
          occurrence,
          literal: reference.literal,
          label
        })
      }
    }
  }

  const normalized = applyHtmlEdits(nestedHtml, edits)
  if (normalized === undefined) return undefined

  const project = (html: string): string | undefined => {
    const edits: HtmlEdit[] = []
    const occurrences = new Map<string, number>()

    for (const { opening, closing } of outerAnchors(anchors(html) ?? [])) {
      const { href, location } = opening
      const occurrence = occurrences.get(href) ?? 0
      occurrences.set(href, occurrence + 1)
      const body = html.slice(location.endOffset, closing.startOffset)
      if (body.includes('<')) continue

      const projection = projections.find(
        value =>
          value.href === href &&
          value.occurrence === occurrence &&
          value.literal === decodeHTML(body)
      )

      if (projection) {
        edits.push({
          start: location.endOffset,
          end: closing.startOffset,
          value: projection.label
        })
      }
    }

    return applyHtmlEdits(html, edits)
  }

  const projectedBefore = project(beforeNested ? normalized : before)
  const projectedAfter = project(afterNested ? normalized : after)

  return projectedBefore === undefined || projectedAfter === undefined
    ? undefined
    : { before: projectedBefore, after: projectedAfter }
}
