import { escapeAttribute, escapeText } from 'entities'
import { diffStringsRaw } from 'jest-diff'
import { type DefaultTreeAdapterTypes, parseFragment } from 'parse5'

import type {
  Classification,
  ClassificationId
} from '../protocol/classification.ts'
import type { DifferenceRow } from '../protocol/comparison.ts'
import {
  filterCombinations,
  filterResultBit,
  filterSelectionBit,
  selectedFilters
} from '../protocol/filters.ts'
import { type HtmlEdit, applyHtmlEdits } from './edits.ts'
import { differenceFilterMask, normalizeLinkedImages } from './filter.ts'
import {
  literalElements,
  normalizeHtmlSerialization,
  rewriteElements
} from './html.ts'
import { normalizeKatexErrors } from './katex.ts'
import { normalizeLinkPolicy } from './link-policy.ts'
import { resourceLabel } from './link-policy/destinations.ts'
import { normalizeNestedLinks } from './nested-links.ts'
import { classifyPlainTextMarkdown } from './plain-text-markdown.ts'
import {
  normalizeColorStampNotation,
  normalizeUrlLabelEscapeCase,
  projectEmptyImages,
  projectHexStampRecognition,
  projectImageFallback,
  projectInvalidUrlLabels,
  projectZeroWidthUrlBoundaries,
  stripUnsupportedAnchors
} from './rendered-markdown.ts'

const withoutWhitespace = (value: string) => value.replace(/[ \t\r\n\f]/g, '')

function colorSpelling(source: string, hsl: boolean) {
  return rewriteElements(source, (node, opening, body) => {
    const classes =
      node.attrs.find(a => a.name === 'class')?.value.split(/\s+/) ?? []

    const title = node.attrs.find(a => a.name === 'title')?.value ?? ''
    if (
      node.tagName !== 'i' ||
      !classes.includes('message-emoji') ||
      !/^:(?:0x[\da-f]+|hsl\([^)]*\)):$/i.test(title)
    ) {
      return undefined
    }

    const value = opening + body + '</i>'

    return hsl
      ? value.replace(/hsl\([^)]*\)/gi, match => match.replace(/\s+/g, ''))
      : value.replace(/(?:0x|#)[\da-f]+/gi, match => match.toLowerCase())
  })
}

function withoutElements(source: string, names: readonly string[]) {
  let result = source

  for (let i = 0; i < 8; i++) {
    const next = rewriteElements(result, (node, _opening, body) =>
      names.includes(node.tagName) && !node.attrs.length ? body : undefined
    )
    if (next === undefined) return undefined
    if (next === result) return result

    result = next
  }

  return result
}

function distance(before: string, after: string) {
  if (before === after) return 0

  let start = 0,
    end = 0

  const length = Math.min(before.length, after.length)
  while (start < length && before[start] === after[start]) start++

  while (
    end < length - start &&
    before[before.length - end - 1] === after[after.length - end - 1]
  ) {
    end++
  }

  before = before.slice(start, before.length - end)
  after = after.slice(start, after.length - end)
  // Avoid quadratic diffs on long messages. A separate pass can still prove equality.
  if (before.length + after.length > 12000) return Infinity

  return diffStringsRaw(before, after, false).reduce(
    (sum, part) => sum + (part[0] ? part[1].length : 0),
    0
  )
}

function inlineImages(source: string) {
  return rewriteElements(source, (node, _opening, body) => {
    if (
      node.tagName !== 'a' ||
      !node.attrs.some(a => a.name === 'data-is-image' && a.value === '') ||
      node.attrs.some(a => !['href', 'title', 'data-is-image'].includes(a.name))
    ) {
      return undefined
    }

    const href = node.attrs.find(a => a.name === 'href')?.value
    if (href === undefined) return undefined

    const title = node.attrs.find(a => a.name === 'title')?.value

    return (
      '!<a href="' +
      escapeAttribute(href) +
      '" target="_blank" rel="nofollow noopener noreferrer"' +
      (title === undefined ? '' : ' title="' + escapeAttribute(title) + '"') +
      '>' +
      body +
      '</a>'
    )
  })
}

const explicitLinks =
  /(?<![\\!])\[((?:\\[^\r\n]|[^[\]`*~=!<>\r\n\\])+)\]\(((?:[^\s()<>]|\([^()\r\n]*\))+)\)/g

function inlineResourceLabels(
  source: string,
  before: string,
  after: string,
  origin?: string
) {
  if (!origin || !before.includes('[[') || !source.includes(origin)) {
    return undefined
  }

  const labels = new Map<string, Set<string>>()

  for (const [, label, href] of source.matchAll(explicitLinks)) {
    if (!resourceLabel(href, origin)) continue

    const candidates = labels.get(href) ?? new Set<string>()
    candidates.add(label)
    labels.set(href, candidates)
  }

  if (!labels.size) return undefined

  return rewriteElements(before, (node, opening, body) => {
    if (node.tagName !== 'a') return undefined

    const href = node.attrs.find(attribute => attribute.name === 'href')?.value
    if (!href) return undefined

    const fallback = resourceLabel(href, origin)
    if (!fallback || body !== '[[' + fallback + ']]') return undefined

    const candidates = labels.get(href)
    if (candidates?.size !== 1) return undefined

    const [label] = candidates
    const replacement = opening + escapeText(label) + '</a>'
    return after.includes(replacement) ? replacement : undefined
  })
}

function inlineResourceTails(
  source: string,
  before: string,
  after: string,
  origin?: string,
  multiline = false
) {
  if (
    !origin ||
    (!before.includes('[[引用メッセージ]]') &&
      !before.includes('[[添付ファイル]]'))
  ) {
    return
  }

  const tails = new Map<string, string | null>()
  for (const match of source.matchAll(explicitLinks)) {
    const [, label, href] = match
    if (!resourceLabel(href, origin)) continue

    const key = href + '\n' + escapeText(label)
    const rest = source.slice(match.index + match[0].length)
    const tail = /^[^`*~!<>[\]\\:]+/.exec(
      multiline ? rest : rest.split(/\r?\n/, 1)[0]
    )?.[0]

    if (!multiline && !tail?.trim()) continue

    tails.set(
      key,
      (multiline && tails.has(key)) || !tail ? null : escapeText(tail)
    )
  }

  if (!tails.size) return

  return rewriteElements(before, (node, opening, body) => {
    if (node.tagName !== 'a') return
    const href = node.attrs.find(attribute => attribute.name === 'href')?.value
    const start = node.sourceCodeLocation?.endOffset
    if (!href || start === undefined) return

    const tail = tails.get(href + '\n' + body)
    const anchor = opening + body + '</a>'
    const fallback = '[[' + resourceLabel(href, origin) + ']]'
    if (!multiline) {
      if (
        tail?.trim() &&
        before.startsWith(fallback, start) &&
        after.includes(anchor + tail)
      ) {
        return { start, end: start + fallback.length, value: tail }
      }
      return
    }

    const offset = after.indexOf(anchor)
    if (!tail || offset < 0 || after.indexOf(anchor, offset + 1) >= 0) return

    const oldText = /^[^<]*/.exec(before.slice(start))?.[0] ?? ''
    const newText =
      /^[^<]*/.exec(after.slice(offset + anchor.length))?.[0] ?? ''
    if (
      !oldText.includes(fallback) ||
      withoutWhitespace(newText) !== withoutWhitespace(tail)
    ) {
      return
    }

    const parts = oldText.split(fallback).map(withoutWhitespace)
    const target = withoutWhitespace(newText)
    if (
      !target.startsWith(parts[0]) ||
      !target.endsWith(parts[parts.length - 1])
    ) {
      return
    }

    let cursor = 0
    for (const part of parts) {
      const index = target.indexOf(part, cursor)
      if (index < 0) return
      cursor = index + part.length
    }

    return { start, end: start + oldText.length, value: newText }
  })
}

function rewritePlainText(
  source: string,
  transform: (value: string) => string
) {
  let invalid = false

  const fragment = parseFragment(source, {
    sourceCodeLocationInfo: true,

    onParseError: () => {
      invalid = true
    }
  })

  if (invalid) return undefined

  const pending: DefaultTreeAdapterTypes.Node[] = [...fragment.childNodes]
  const edits: HtmlEdit[] = []

  for (let node = pending.pop(); node; node = pending.pop()) {
    if (
      'tagName' in node &&
      (literalElements.has(node.tagName) || ['a', 'i'].includes(node.tagName))
    ) {
      continue
    }

    if ('value' in node && node.sourceCodeLocation) {
      const { startOffset: start, endOffset: end } = node.sourceCodeLocation
      const value = transform(source.slice(start, end))
      if (value !== source.slice(start, end)) edits.push({ start, end, value })
    }

    if ('childNodes' in node) pending.push(...node.childNodes)
  }

  return applyHtmlEdits(source, edits)
}

function stripDisallowedLinkDestinations(
  source: string,
  before: string,
  allowCodeLabels: boolean
) {
  if (!/\]\((?:javascript|file):/i.test(source)) return undefined

  const replacements = new Map<string, string>()

  for (const [, label, destination] of source.matchAll(explicitLinks)) {
    if (!/^(?:javascript|file):/i.test(destination)) continue

    const text = escapeText(
      label.replace(/\\([\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e])/g, '$1')
    )

    const notation = '[' + text + '](' + escapeText(destination) + ')'
    replacements.set(notation, text)
  }

  const codeLabels = new Map<string, string>()
  if (allowCodeLabels) {
    const links =
      /(?<![!\\])\[`([^`\r\n]+)`\]\(((?:javascript|file):[^\s()<>]*)\)/gi

    for (const [, label, destination] of source.matchAll(links)) {
      const code = '<code>' + escapeText(label) + '</code>'
      codeLabels.set('[' + code + '](' + escapeText(destination) + ')', code)
    }
  }

  if (!replacements.size && !codeLabels.size) return undefined

  const text = replacements.size
    ? rewritePlainText(before, value => {
        for (const [notation, text] of replacements) {
          value = value.replaceAll(notation, text)
        }

        return value
      })
    : before

  if (text === undefined || !codeLabels.size) return text

  return rewriteElements(
    text,
    node => {
      if (node.tagName !== 'code' || node.attrs.length) return undefined

      const location = node.sourceCodeLocation
      if (!location) return undefined

      const start = location.startOffset - 1
      if (start < 0 || text[start] !== '[') return undefined

      for (const [notation, code] of codeLabels) {
        if (text.startsWith(notation, start)) {
          return { start, end: start + notation.length, value: code }
        }
      }

      return undefined
    },
    { visitInlineCode: true }
  )
}

const combinations = [...filterCombinations].sort(
  (a, b) => selectedFilters(a).length - selectedFilters(b).length || b - a
)

/** Classify saved before/after bytes. No current renderer or message IDs are used. */
export function classifyDifference(
  row: DifferenceRow,
  origin?: string,
  knownMask?: bigint
): Classification {
  return classifyOutput(row, origin, knownMask, false)
}

function classifyOutput(
  row: DifferenceRow,
  origin: string | undefined,
  knownMask: bigint | undefined,
  retry: boolean
): Classification {
  const tags = new Set<ClassificationId>()
  let skipped = false

  if (row.before.kind === 'error' || row.after.kind === 'error') {
    tags.add(
      row.before.kind === 'error'
        ? row.after.kind === 'error'
          ? 'error.changed'
          : 'error.before'
        : 'error.after'
    )

    return { tags: [...tags], complete: true }
  }

  if (row.before.kind !== row.after.kind) {
    return { tags: ['error.kind'], complete: true }
  }

  let before = row.before.value,
    after = row.after.value

  const apply = (
    tag: ClassificationId,
    left: string | undefined,
    right: string | undefined
  ) => {
    if (
      left === undefined ||
      right === undefined ||
      (left === before && right === after)
    ) {
      return
    }

    const next = distance(left, right)
    const current = distance(before, after)
    const unmeasured = next === Infinity && current === Infinity
    if (unmeasured) skipped = true

    if (next < current || (retry && unmeasured)) {
      tags.add(tag)
      before = left
      after = right
    }
  }

  const currentRow = (): DifferenceRow => ({
    ...row,
    before: { kind: row.before.kind, value: before },
    after: { kind: row.after.kind, value: after }
  })

  if (row.before.kind === 'html') {
    // A complete spelling match takes precedence over partial link and math edits.
    const spellingBit = filterResultBit(filterSelectionBit('htmlSerialization'))
    const whitespaceOnly =
      withoutWhitespace(before) === withoutWhitespace(after)
    if (knownMask !== undefined && knownMask & spellingBit) {
      return { tags: ['html.serialization'], complete: true }
    }

    if (knownMask === undefined || whitespaceOnly) {
      const left = normalizeHtmlSerialization(before)
      const right = normalizeHtmlSerialization(after)
      if (before !== after && left !== undefined && left === right) {
        return { tags: ['html.serialization'], complete: true }
      }

      if (whitespaceOnly) apply('html.serialization', left, right)
    }

    if (/message-emoji/.test(before + after)) {
      apply(
        'stamp.color_notation',
        normalizeColorStampNotation(before),
        normalizeColorStampNotation(after)
      )

      if (before !== after) {
        apply(
          'stamp.hex_case',
          colorSpelling(before, false),
          colorSpelling(after, false)
        )

        apply(
          'stamp.hsl_spaces',
          colorSpelling(before, true),
          colorSpelling(after, true)
        )
      }
    }

    if (!whitespaceOnly) {
      const inline = row.profile === 'inline'

      if (
        !inline &&
        before.includes(
          '<pre class="traq-code traq-lang"><code class="lang-undefined">'
        )
      ) {
        apply(
          'html.code_language',
          before.replaceAll(
            '<pre class="traq-code traq-lang"><code class="lang-undefined">',
            '<pre class="traq-code traq-lang"><code>'
          ),
          after
        )
      }

      const originalImages = before
      apply(
        inline ? 'image.inline_linked' : 'image.linked',
        normalizeLinkedImages(before, inline),
        normalizeLinkedImages(after, inline)
      )

      if (!inline && originalImages.includes('[!<a ')) {
        apply(
          'image.linked',
          normalizeLinkedImages(originalImages, true),
          after
        )
      }

      if (!inline && before.includes('!<a ')) {
        apply(
          'image.fallback_label',
          projectImageFallback(row.source, before),
          after
        )
      }

      if (inline) {
        apply('image.inline', inlineImages(before), inlineImages(after))

        if (before.includes('!<a ') && after.includes('[[画像]]')) {
          apply(
            'image.fallback_label',
            projectImageFallback(row.source, before, true),
            after
          )
        }

        apply(
          'reference.inline_label',
          inlineResourceLabels(row.source, before, after, origin),
          after
        )

        apply(
          'reference.inline_tail',
          inlineResourceTails(row.source, before, after, origin),
          after
        )

        if (before !== after) {
          apply(
            'reference.inline_tail',
            inlineResourceTails(row.source, before, after, origin, true),
            after
          )
        }

        if ((row.source.match(/^\s*\d+[.)]\s+/gm)?.length ?? 0) >= 2) {
          apply(
            'block.numbering',
            rewritePlainText(before, value =>
              value.replace(/\b\d+[.)](?=[ \t])/g, '#.')
            ),
            rewritePlainText(after, value =>
              value.replace(/\b\d+[.)](?=[ \t])/g, '#.')
            )
          )
        }
      }

      const nested = normalizeNestedLinks(currentRow())
      if (nested) apply('reference.nested', nested.before, nested.after)

      if (!inline && tags.has('reference.nested') && before.includes('!<a ')) {
        apply(
          'image.fallback_label',
          projectImageFallback(row.source, before),
          after
        )
      }

      const links = normalizeLinkPolicy(currentRow(), origin)

      if (links) {
        apply('link.policy', links.before, links.after)

        if (tags.has('link.policy') && links.changes.length) {
          tags.delete('link.policy')
          for (const tag of links.changes) tags.add(tag)
        }
      }

      const leftTitle = normalizeKatexErrors(before, 'title')
      const rightTitle = normalizeKatexErrors(after, 'title')

      if (
        leftTitle &&
        rightTitle &&
        leftTitle.errors > 0 &&
        leftTitle.errors === rightTitle.errors
      ) {
        apply('math.diagnostic_title', leftTitle.value, rightTitle.value)
      }

      apply(
        'html.serialization',
        normalizeHtmlSerialization(before),
        normalizeHtmlSerialization(after)
      )

      if (leftTitle && rightTitle) {
        if (leftTitle.errors !== rightTitle.errors) {
          tags.add(
            leftTitle.errors < rightTitle.errors
              ? 'math.regression'
              : 'math.recovery'
          )
        } else if (leftTitle.errors > 0 && before !== after) {
          apply(
            'math.diagnostic',
            normalizeKatexErrors(before)?.value,
            normalizeKatexErrors(after)?.value
          )
        }
      }

      apply(
        'link.percent_label_case',
        normalizeUrlLabelEscapeCase(row.source, before),
        normalizeUrlLabelEscapeCase(row.source, after)
      )

      if (!inline && before !== after) {
        const original = before

        for (const prefix of ['!', ''] as const) {
          apply(
            'image.empty_destination',
            projectEmptyImages(row.source, original, prefix),
            after
          )
        }

        apply(
          'stamp.hex_recognition',
          projectHexStampRecognition(row.source, before, after),
          after
        )

        apply(
          'link.invalid_utf8_label',
          projectInvalidUrlLabels(row.source, before, after),
          after
        )

        apply(
          'link.zero_width_boundary',
          projectZeroWidthUrlBoundaries(row.source, before, after),
          after
        )

        apply(
          'link.unsupported_anchor',
          stripUnsupportedAnchors(row.source, before),
          after
        )
      }

      if (before !== after) {
        const stripped = stripDisallowedLinkDestinations(
          row.source,
          before,
          !inline
        )

        if (
          stripped === after ||
          (!inline &&
            stripped !== undefined &&
            withoutWhitespace(stripped) === withoutWhitespace(after))
        ) {
          apply('link.explicit_scheme', stripped, after)
        }
      }

      if (before !== after) {
        for (const [tag, names] of [
          ['block.breaks', ['br']],
          ['block.paragraph', ['p']],
          ['block.quote', ['blockquote']],
          ['block.list', ['ul', 'ol', 'li']],
          ['block.heading', ['h1', 'h2', 'h3', 'h4', 'h5', 'h6']]
        ] as const) {
          if (
            names.some(
              name => before.includes('<' + name) || after.includes('<' + name)
            )
          ) {
            apply(
              tag,
              withoutElements(before, names),
              withoutElements(after, names)
            )
          }
        }
      }
    }
  } else {
    const markdown = classifyPlainTextMarkdown(
      row.source,
      before,
      after,
      origin
    )
    if (markdown) return markdown

    const links = normalizeLinkPolicy(currentRow(), origin)
    if (links) apply('link.policy', links.before, links.after)
  }

  if (row.profile === 'inline' && row.before.kind === 'html') {
    apply(
      'text.inline_spacing',
      rewritePlainText(before, withoutWhitespace),
      rewritePlainText(after, withoutWhitespace)
    )
  }

  apply('text.whitespace', withoutWhitespace(before), withoutWhitespace(after))
  apply('text.case', before.toLowerCase(), after.toLowerCase())
  if (before === after && tags.size) return { tags: [...tags], complete: true }

  const mask = knownMask ?? differenceFilterMask(row, origin)

  const combination = combinations.find(value =>
    Boolean(mask & filterResultBit(value))
  )
  if (combination) {
    return {
      tags: selectedFilters(combination).map(filter =>
        filter.id === 'linkedImages' && row.profile === 'inline'
          ? 'image.inline_linked'
          : filter.classification
      ),
      complete: true
    }
  }

  // Unmeasured edits are evidence only when the whole chain matches exactly.
  if (skipped && !retry && row.before.kind === 'html') {
    const projected = classifyOutput(row, origin, mask, true)
    if (projected.complete) return projected
  }

  return { tags: [...tags], complete: false }
}
