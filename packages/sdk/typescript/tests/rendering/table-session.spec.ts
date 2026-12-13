import { DocumentContext, DocumentSchema } from '@traq-flavored-markdown/core'
import type { MutableNode } from '@traq-flavored-markdown/core'
import {
  definitions as commonDefinitions,
  names as commonNames
} from '@traq-flavored-markdown/plugin-commonmark/nodes'
import {
  definitions,
  names
} from '@traq-flavored-markdown/plugin-extensions/nodes'
import { type NodeVariant } from '@traq-flavored-markdown/profile-traq/nodes'
import { expect, test } from 'bun:test'

import {
  createHtmlRenderer,
  createMessageRenderer,
  definitions as sdkDefinitions
} from '../../../../../tests/support/traq-markdown.ts'
import { parser } from './setup.js'

test('table rows and cells participate in ancestry, handler replacement and render plans', () => {
  const document = parser.parse('| head |\n| - |\n| body |').ast()
  const table = document.document.children[0]
  const [header, body] = table?.children ?? []
  const cell = header?.children?.[0]
  if (!header || !body || !cell) throw new Error('Incomplete table fixture')
  const ancestry: string[][] = []

  const view = createHtmlRenderer({
    configurePlugins: plugins => ({
      ...plugins,
      common: plugins.common.withReplacedHandler(
        commonDefinitions.Text,
        (node, ctx) => {
          ancestry.push(ctx.ancestors.map(parent => parent.kind))
          return ctx.escape(node.data.value)
        }
      ),
      extensions: plugins.extensions.withReplacedHandler(
        definitions.Row,
        (_node, ctx) => '<tr class="custom">' + ctx.renderChildren() + '</tr>\n'
      )
    })
  })

  expect(view.render(document)).toContain('<tr class="custom">')
  expect(ancestry[0]).toEqual([names.Table, header.kind, names.Cell])

  expect(
    view.render(document, { omittedNodes: new Set([body]) })
  ).not.toContain('>body<')

  expect(
    view.render(document, { childText: new Map([[cell, '<replacement>']]) })
  ).toContain('<th>&lt;replacement&gt;</th>')

  expect(cell.children?.[0]?.kind).toBe(commonNames.Text)
})

test('both message views use the canonical table when a custom schema omits aliases', () => {
  const document = parser.parse('| head |\n| - |\n| body |').ast().toMutable()
  const legacy = document.children[0]!.children![0] as MutableNode
  legacy.kind = 'extensions.table_header_row'
  const input = new DocumentContext(document)
  const oldHeader = input.document.children[0]!.children![0]!

  const view = createMessageRenderer({
    origin: 'https://q.example.test',
    schema: new DocumentSchema<NodeVariant>(Object.values(sdkDefinitions))
  })
  const prepared = view.prepare(input)
  expect(prepared.context.node(oldHeader).kind).toBe(names.HeaderRow)
  expect(prepared.renderStandard().html).toContain('<th>head</th>')
  expect(prepared.renderCondensed().html).toContain('head')
})
