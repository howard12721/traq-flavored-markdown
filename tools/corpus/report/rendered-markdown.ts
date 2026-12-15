import { validateLink } from '@traq-flavored-markdown/core/html'
import { decodeHTML, escapeAttribute, escapeText } from 'entities'
import type { DefaultTreeAdapterTypes } from 'parse5'
import punycode from 'punycode/punycode.js'

import { rewriteElements } from './html.ts'
import { automaticDestination } from './link-policy/destinations.ts'
import { sourceForm } from './link-policy/source.ts'
import { linkedReference } from './nested-links.ts'
import { expectedBareUrl } from './url-boundaries.ts'

type Element = DefaultTreeAdapterTypes.Element

const attribute = (node: Element, name: string) =>
  node.attrs.find(item => item.name === name)?.value

function externalLink(node: Element, allowTitle = false) {
  return node.tagName === 'a' &&
    node.attrs.length ===
      (allowTitle && attribute(node, 'title') !== undefined ? 4 : 3) &&
    attribute(node, 'target') === '_blank' &&
    attribute(node, 'rel') === 'nofollow noopener noreferrer'
    ? attribute(node, 'href')
    : undefined
}

export function projectImageFallback(
  source: string,
  html: string,
  inline = false
) {
  const images = new Map<string, Set<string>>()

  for (const [, label, href] of source.matchAll(
    /(?<!\\)!\[((?:[^[\]\\\r\n]|\[(?:[^[\]\r\n]|\[[^[\]\r\n]*\])*\])*)\]\(([^\s()]+)(?:[ \t]+"[^"\r\n]*")?\)/g
  )) {
    const labels = images.get(href) ?? new Set<string>()
    labels.add(decodeHTML(label))

    if (label.startsWith('!{')) {
      const reference = linkedReference(label)
      if (reference) labels.add(reference.label)
    }
    images.set(href, labels)
  }

  if (!images.size) return undefined

  return rewriteElements(html, (node, opening, body) => {
    const href = externalLink(node, true)
    const location = node.sourceCodeLocation
    if (!href || !location) return
    const labels = images.get(href)
    const emphasis = /^<em>([^<]+)<\/em>$/.exec(body)
    if (
      !labels?.has(decodeHTML(body)) &&
      !(emphasis && labels?.has('*' + decodeHTML(emphasis[1]) + '*'))
    ) {
      return
    }

    const start = location.startOffset - 1
    if (html[start] !== '!') return

    return {
      start,
      end: location.endOffset,
      value: (inline ? '!' : '') + opening + (body || '[[画像]]') + '</a>'
    }
  })
}

export function normalizeUrlLabelEscapeCase(source: string, html: string) {
  if (!/%[\da-f]{2}/i.test(html)) return html

  return rewriteElements(html, (node, opening, body) => {
    const href = externalLink(node)
    if (
      !href ||
      !/^https?:\/\//i.test(href) ||
      !node.childNodes.every(child => child.nodeName === '#text')
    ) {
      return undefined
    }

    const label = decodeHTML(body)
    const upper = label.replace(/%[\da-f]{2}/gi, escape => escape.toUpperCase())
    if (
      upper === label ||
      !/^https?:\/\//i.test(label) ||
      !sourceForm(source, href) ||
      !automaticDestination(href, label) ||
      body !== escapeText(label)
    ) {
      return undefined
    }

    return opening + escapeText(upper) + '</a>'
  })
}

export function stripUnsupportedAnchors(source: string, before: string) {
  if (
    !/(?:\]\(|<)[a-z][a-z0-9+.-]*:/i.test(source) ||
    !before.includes('<a ')
  ) {
    return undefined
  }

  return rewriteElements(before, (node, _opening, body) => {
    const href = externalLink(node)
    if (
      !href ||
      !/^[a-z][a-z0-9+.-]*:/i.test(href) ||
      validateLink(href) ||
      (!source.includes('](' + href + ')') &&
        !source.includes('<' + href + '>'))
    ) {
      return undefined
    }

    const location = node.sourceCodeLocation
    if (
      !body &&
      location &&
      before[location.startOffset - 1] === '!' &&
      source.includes('![](' + href + ')')
    ) {
      return {
        start: location.startOffset - 1,
        end: location.endOffset,
        value: ''
      }
    }

    return body
  })
}

export function projectEmptyImages(
  source: string,
  before: string,
  prefix: '' | '!'
) {
  if (!before.includes('<img') || !source.includes(']()')) return undefined

  const labels = new Set(
    [...source.matchAll(/(?<!\\)!\[([^[\]`*_~=<>\\\r\n]*)\]\(\)/g)].map(
      match => match[1]
    )
  )

  if (labels.size !== 1) return undefined

  const [label] = labels
  return rewriteElements(before, node =>
    node.tagName === 'img' &&
    node.attrs.length === 2 &&
    attribute(node, 'src') === '' &&
    attribute(node, 'alt') === ''
      ? prefix + escapeText(label)
      : undefined
  )
}

const decoder = new TextDecoder('utf-8', { ignoreBOM: true })

function decodeLabel(href: string) {
  return href.replace(/(?:%[\da-f]{2})+/gi, run => {
    const bytes: number[] = []
    let result = ''

    for (const [escape] of run.matchAll(/%[\da-f]{2}/gi)) {
      const byte = Number.parseInt(escape.slice(1), 16)
      if (';/?:@&=+$,#%'.includes(String.fromCharCode(byte))) {
        result += decoder.decode(Uint8Array.from(bytes)) + escape
        bytes.length = 0
      } else {
        bytes.push(byte)
      }
    }

    return result + decoder.decode(Uint8Array.from(bytes))
  })
}

function authoredUrl(source: string, href: string) {
  if (source.includes(href) && sourceForm(source, href)) return href

  // The destination escapes a literal percent even when the label keeps it.
  const literalPercent = href.replace(/%25(?![\da-f]{2})/gi, '%')
  if (literalPercent === href) return undefined

  return source
    .split('\n')
    .some(
      line =>
        line.includes(literalPercent) &&
        sourceForm(line, literalPercent) === 'bare'
    )
    ? literalPercent
    : undefined
}

export function projectInvalidUrlLabels(
  source: string,
  before: string,
  after: string
) {
  if (
    !before.includes('�') ||
    !after.includes('�') ||
    !/%[\da-f]{2}/i.test(source)
  ) {
    return undefined
  }

  return rewriteElements(before, (node, opening, body) => {
    const href = externalLink(node)
    if (!href || !/^https?:\/\//i.test(href) || !body.includes('�')) {
      return undefined
    }

    const authored = authoredUrl(source, href)
    if (!authored) return undefined

    const decoded = decodeLabel(authored)
    const label = escapeText(decoded)
    if (
      !decoded.includes('�') ||
      label === body ||
      label.replace(/�+/g, '�') !== body.replace(/�+/g, '�') ||
      label.length >= body.length
    ) {
      return undefined
    }

    const replacement = opening + label + '</a>'
    return after.includes(replacement) ? replacement : undefined
  })
}

export function projectZeroWidthUrlBoundaries(
  source: string,
  before: string,
  after: string
) {
  if (!source.includes('\u200b') || !before.includes('xn--')) return undefined

  return rewriteElements(before, (node, opening, body) => {
    const href = externalLink(node)
    const match = /^(https?:\/\/)([a-z\d.-]+)(\u200b\.[a-z\d.-]+)$/i.exec(body)
    if (!href || !match || sourceForm(source, body) !== 'bare') return undefined

    const [, scheme, host, suffix] = match
    const prefix = scheme + host
    if (
      expectedBareUrl(source, body) !== prefix ||
      href !== scheme + punycode.toASCII(host + suffix)
    ) {
      return undefined
    }

    const tag = opening.replace(
      'href="' + escapeAttribute(href) + '"',
      'href="' + escapeAttribute(prefix) + '"'
    )

    if (tag === opening) return undefined

    const replacement = tag + prefix + '</a>' + suffix
    return after.includes(replacement) ? replacement : undefined
  })
}

function hexStamp(digits: string, hex: string | undefined) {
  return { label: ':0x' + (hex ?? digits) + ':', color: hex && '#' + hex }
}

function currentHexColor(digits: string) {
  if (digits.length === 3 || digits.length === 4) {
    return [...digits.toLowerCase()].map(digit => digit.repeat(2)).join('')
  }

  return digits.length === 6 || digits.length === 8
    ? digits.toLowerCase()
    : undefined
}

function stampAttributes(node: Element, body: string) {
  const classes = attribute(node, 'class')
  const title = attribute(node, 'title')
  const style = attribute(node, 'style')
  if (
    node.tagName !== 'i' ||
    node.attrs.length !== 3 ||
    !classes?.split(/\s+/).includes('message-emoji') ||
    !title ||
    title !== body ||
    !style
  ) {
    return undefined
  }

  return { classes, title, style }
}

const hexNotation = /^:(0x(?:[\da-f]{6}|[\da-f]{8})):$/i
const hslNotation =
  /^hsl\([-+]?\d+(?:\.\d+)?[ \t]*,[ \t]*\d+(?:\.\d+)?%[ \t]*,[ \t]*\d+(?:\.\d+)?%\)$/

function normalizeColorValue(label: string, style: string) {
  const match = hexNotation.exec(label)
  if (match) {
    const color = '#' + match[1].slice(2).toLowerCase()
    if (style.toLowerCase() === 'background-color: ' + color + ';') {
      return { label: label.toLowerCase(), color }
    }

    return undefined
  }

  if (!label.startsWith(':') || !label.endsWith(':')) return undefined

  const value = label.slice(1, -1)
  const cssValue = /^background-color: (hsl\(.+\));$/.exec(style)?.[1]
  if (!cssValue || !hslNotation.test(value) || !hslNotation.test(cssValue)) {
    return undefined
  }

  const normalize = (input: string) => input.replace(/[ \t]*,[ \t]*/g, ', ')
  const color = normalize(value)
  return color === normalize(cssValue)
    ? { label: ':' + color + ':', color }
    : undefined
}

export function normalizeColorStampNotation(html: string) {
  if (!/background-color: (?:#[\da-f]{6,8}\b|hsl\()/i.test(html)) return html

  return rewriteElements(html, (node, opening, body) => {
    const stamp = stampAttributes(node, body)
    if (!stamp) return undefined

    const normalized = normalizeColorValue(stamp.title, stamp.style)
    if (!normalized) return undefined

    const title = 'title="' + stamp.title + '"'
    const style = 'style="' + stamp.style + '"'
    if (!opening.includes(title) || !opening.includes(style)) return undefined

    const tag = opening
      .replace(title, 'title="' + normalized.label + '"')
      .replace(style, 'style="background-color: ' + normalized.color + ';"')

    return tag + normalized.label + '</i>'
  })
}

function stampAppearance(node: Element, body: string) {
  const stamp = stampAttributes(node, body)
  if (!stamp) return undefined

  const { classes, title, style } = stamp
  if (/^background-image: url\([^();]+\);$/.test(style)) {
    return { classes, title }
  }

  const color = /^background-color: (#[\da-f]{6,8});$/i.exec(style)?.[1]
  return color ? { classes, title, color } : undefined
}

export function projectHexStampRecognition(
  source: string,
  before: string,
  after: string
) {
  if (!before.includes('message-emoji') || !after.includes('message-emoji')) {
    return undefined
  }

  const forms = [
    ...new Set(
      [...source.matchAll(/(?<!\\):0x([\da-f]{3,32}):/gi)].map(
        match => match[1]
      )
    )
  ]
    .map(digits => ({
      old: hexStamp(
        digits,
        digits.length >= 6 ? digits.slice(0, 6) : undefined
      ),
      next: hexStamp(digits, currentHexColor(digits))
    }))
    .filter(
      ({ old, next }) =>
        Boolean(old.color) !== Boolean(next.color) ||
        old.color?.length !== next.color?.length
    )

  if (!forms.length) return undefined

  const candidate = new Map<string, string>()
  const appearanceKey = (classes: string, label: string, color?: string) =>
    JSON.stringify([classes, label, color])

  rewriteElements(after, (node, opening, body) => {
    const match = stampAppearance(node, body)
    if (match) {
      candidate.set(
        appearanceKey(match.classes, match.title, match.color),
        opening + body + '</i>'
      )
    }

    return undefined
  })

  return rewriteElements(before, (node, _opening, body) => {
    const match = stampAppearance(node, body)
    if (!match) return undefined

    const possibilities = forms.filter(
      ({ old }) => old.label === match.title && old.color === match.color
    )

    if (possibilities.length !== 1) return undefined

    const { next } = possibilities[0]
    return candidate.get(appearanceKey(match.classes, next.label, next.color))
  })
}
