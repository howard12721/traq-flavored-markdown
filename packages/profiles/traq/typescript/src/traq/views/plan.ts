import type { ReadonlyNode } from '@traq-flavored-markdown/core'

import { names } from '../../nodes.js'
import type { MessageAnalysis } from '../messages/analysis.js'
import { resourceLabels } from '../messages/labels.js'

/** Build view choices from a reusable semantic result. */
export function messageRenderPlan(
  analysis: MessageAnalysis,
  labels: Readonly<{ file: string; message: string }> = resourceLabels
) {
  const children = analysis.context.document.children
  const omittedNodes = new Set<ReadonlyNode>()
  const childText = new Map<ReadonlyNode, string>()

  for (const [node, { target, form }] of analysis.links) {
    if (target.type === 'file') {
      childText.set(node, labels.file)
    } else if (target.type === 'message' && form === 'linkify') {
      childText.set(node, labels.message)
    }
  }

  let last = children.length - 1

  while (children[last]?.kind === names.BlankLine) last--

  const paragraph = children[last]

  if (paragraph?.kind === names.Paragraph && paragraph.children) {
    let end = paragraph.children.length - 1
    let removed = false

    while (end >= 0) {
      const node = paragraph.children[end]
      if (!node) break

      const previous = paragraph.children[end - 1]

      if (node.kind === names.Softbreak) {
        end--
        continue
      }

      const link = analysis.links.get(node)
      if (!link || link.target.type === 'url' || link.form !== 'linkify') break

      removed = true
      end -= previous?.kind === names.Softbreak ? 2 : 1
    }

    if (removed) {
      for (const node of paragraph.children.slice(end + 1)) {
        omittedNodes.add(node)
      }

      for (const node of children.slice(last + 1)) {
        omittedNodes.add(node)
      }
    }
  }

  return {
    roots: children.filter(node => !omittedNodes.has(node)),
    omittedNodes,
    childText
  }
}
