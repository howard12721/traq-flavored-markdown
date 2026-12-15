import { decodeHTML, escapeAttribute, escapeText } from 'entities'
import { type DefaultTreeAdapterTypes, parseFragment } from 'parse5'

import { type HtmlEdit, applyHtmlEdits } from './edits.ts'

const htmlNamespace = 'http://www.w3.org/1999/xhtml'

const voidElements = new Set(
  'area base br col embed hr img input link meta param source track wbr'.split(
    ' '
  )
)

export const literalElements = new Set([
  'code',
  'pre',
  'script',
  'style',
  'textarea',
  'title',
  'template',
  'svg',
  'math'
])

/** Only inspect authored, explicitly closed elements; never execute outputs. */
export function rewriteElements(
  source: string,
  rewrite: (
    node: DefaultTreeAdapterTypes.Element,
    opening: string,
    body: string
  ) => string | HtmlEdit | undefined,
  { visitInlineCode = false } = {}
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
    if ('tagName' in node) {
      if (
        literalElements.has(node.tagName) &&
        !(visitInlineCode && node.tagName === 'code')
      ) {
        continue
      }

      const location = node.sourceCodeLocation

      if (
        location?.startTag &&
        (location.endTag || voidElements.has(node.tagName))
      ) {
        const opening = source.slice(
          location.startTag.startOffset,
          location.startTag.endOffset
        )

        const body = location.endTag
          ? source.slice(
              location.startTag.endOffset,
              location.endTag.startOffset
            )
          : ''

        const replacement = rewrite(node, opening, body)

        if (replacement !== undefined) {
          edits.push(
            typeof replacement === 'string'
              ? {
                  start: location.startOffset,
                  end: location.endOffset,
                  value: replacement
                }
              : replacement
          )

          continue
        }
      }
    }

    if ('childNodes' in node) pending.push(...node.childNodes)
  }

  return applyHtmlEdits(source, edits)
}

function normalizeAttribute(name: string, value: string) {
  if (name === 'class') {
    return value
      .split(/[ \t\n\r\f]+/)
      .filter(Boolean)
      .join(' ')
  }

  if (name !== 'href' || !/^\/\/[^/\\\s?#]/.test(value)) return value

  const completed = 'https:' + value

  try {
    return new URL(completed).hostname ? completed : value
  } catch {
    return value
  }
}

/** Normalize spelling, not structure: only rewrite parsed start tags and text. */
export function normalizeHtmlSerialization(source: string): string | undefined {
  if (!/[<&]/.test(source)) return source

  let invalid = false

  const fragment = parseFragment(source, {
    sourceCodeLocationInfo: true,

    onParseError: () => {
      invalid = true
    }
  })

  if (invalid) return undefined

  const edits: HtmlEdit[] = []
  const pending: DefaultTreeAdapterTypes.Node[] = [...fragment.childNodes]

  for (let node = pending.pop(); node; node = pending.pop()) {
    const location = node.sourceCodeLocation

    if ('tagName' in node) {
      // Do not hide tree repairs such as an implicitly inserted tbody.
      const start =
        location && 'startTag' in location ? location.startTag : undefined
      if (!start) return undefined

      const selfClosing =
        node.namespaceURI !== htmlNamespace &&
        /\/\s*>$/.test(source.slice(start.startOffset, start.endOffset))
      if (
        !(location && 'endTag' in location && location.endTag) &&
        !(
          node.namespaceURI === htmlNamespace && voidElements.has(node.tagName)
        ) &&
        !selfClosing
      ) {
        return undefined
      }

      const attributes = node.attrs
        .map(
          attribute =>
            [
              attribute.prefix
                ? `${attribute.prefix}:${attribute.name}`
                : attribute.name,
              attribute.prefix
                ? attribute.value
                : normalizeAttribute(attribute.name, attribute.value)
            ] as const
        )
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))

      edits.push({
        start: start.startOffset,
        end: start.endOffset,
        value:
          '<' +
          node.tagName +
          attributes
            .map(([name, value]) => ` ${name}="${escapeAttribute(value)}"`)
            .join('') +
          (selfClosing ? '/>' : '>')
      })

      if ('content' in node) pending.push(node.content)
    } else if ('value' in node) {
      if (!location) return undefined

      const parent = node.parentNode

      // The HTML parser strips a first LF in these elements. Restore the
      // decoded source so this spelling filter never removes text whitespace.
      const preserveInitialNewline =
        parent &&
        'tagName' in parent &&
        parent.namespaceURI === htmlNamespace &&
        ['pre', 'listing', 'textarea'].includes(parent.tagName)

      edits.push({
        start: location.startOffset,
        end: location.endOffset,
        value: escapeText(
          preserveInitialNewline
            ? decodeHTML(source.slice(location.startOffset, location.endOffset))
            : node.value
        )
      })
    }

    if ('childNodes' in node) {
      for (const child of node.childNodes) pending.push(child)
    }
  }

  return applyHtmlEdits(source, edits)
}
