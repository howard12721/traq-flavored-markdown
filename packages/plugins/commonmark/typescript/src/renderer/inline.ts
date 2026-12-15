import { escapeHtml, renderAttributes } from '@traq-flavored-markdown/core/html'
import type { RenderPlugin } from '@traq-flavored-markdown/core/renderer'
import { definitions } from '@traq-flavored-markdown/plugin-commonmark/nodes'

import { imageLabelText } from '../semantics.js'
import type { ResolvedOptions } from './options.js'

function titleAttribute(title: string | null) {
  return title === null ? '' : renderAttributes([['title', title]])
}

type InlineOptions = ResolvedOptions<
  | 'validateLink'
  | 'validateImage'
  | 'imageLinkLabel'
  | 'breaks'
  | 'rawHtml'
  | 'xhtmlOut'
  | 'linkAttributes'
>

export function registerInlineHandlers(
  result: RenderPlugin,
  {
    validateLink,
    validateImage,
    imageLinkLabel,
    breaks,
    rawHtml,
    xhtmlOut,
    linkAttributes
  }: InlineOptions
) {
  const linkAttrs = renderAttributes(Object.entries(linkAttributes))
  const defaultImageLabel = escapeHtml(imageLinkLabel)

  const link = (destination: string, title: string | null, content: string) =>
    '<a' +
    renderAttributes([['href', destination]]) +
    linkAttrs +
    titleAttribute(title) +
    '>' +
    content +
    '</a>'

  result = result.withHandler(definitions.Text, n => escapeHtml(n.data.value))

  result = result.withHandler(
    definitions.InlineCode,
    n => '<code>' + escapeHtml(n.data.literal) + '</code>'
  )

  result = result.withHandler(definitions.Softbreak, () =>
    breaks ? (xhtmlOut ? '<br />\n' : '<br>\n') : '\n'
  )

  result = result.withHandler(definitions.Hardbreak, () =>
    xhtmlOut ? '<br />\n' : '<br>\n'
  )

  result = result.withHandler(
    definitions.Emphasis,
    (n, ctx) => '<em>' + ctx.renderChildren() + '</em>'
  )

  result = result.withHandler(
    definitions.Strong,
    (n, ctx) => '<strong>' + ctx.renderChildren() + '</strong>'
  )

  result = result.withHandler(definitions.Link, (n, ctx) => {
    if (ctx.insideLink || !validateLink(n.data.destination.url)) {
      return ctx.renderChildren()
    }

    return link(
      n.data.destination.url,
      n.data.title,
      ctx.renderChildren('', { insideLink: true })
    )
  })

  result = result.withHandler(definitions.Image, (n, ctx) => {
    if (!validateImage(n.data.destination)) {
      if (
        !n.data.destination ||
        (!ctx.insideLink && !validateLink(n.data.destination))
      ) {
        return ctx.renderChildren()
      }

      const label = ctx.renderChildren('', { insideLink: true })
      const content = label.trim() ? label : defaultImageLabel

      return ctx.insideLink
        ? content
        : link(n.data.destination, n.data.title, content)
    }

    const label = imageLabelText(n.children, ctx.sourceSlice, ctx.matches)

    return (
      '<img' +
      renderAttributes([
        ['src', n.data.destination],
        ['alt', label]
      ]) +
      titleAttribute(n.data.title) +
      (xhtmlOut ? ' />' : '>')
    )
  })

  result = result.withHandler(definitions.HtmlInline, n =>
    rawHtml === 'escape' ? escapeHtml(n.data.literal) : n.data.literal
  )

  return result
}
