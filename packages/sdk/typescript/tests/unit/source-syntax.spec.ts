import {
  DocumentSchema,
  type MutableNode,
  defineNode
} from '@traq-flavored-markdown/core'
import { expect, test } from 'bun:test'

import { createEditingAnalyzer, planLineBreak } from '../../src/editor/index.js'
import { bindSyntax } from '../../src/runtime/syntax.js'

const schema = new DocumentSchema([]).withUnknownNodes()

test('source editing uses the application’s node roles and list syntax', () => {
  const source = '@a item'
  const kind = 'app.lettered_item'
  const customSchema = new DocumentSchema([defineNode(kind, () => true)])
  const snapshot = customSchema.createDocument({
    source,
    children: [{ kind, span: { start: 0, end: source.length }, data: {} }]
  })
  const parsed = bindSyntax(snapshot, {
    nodes: [
      {
        content: [{ start: 3, end: 7 }],
        markers: [
          { kind: 'open', spans: [{ start: 0, end: 2 }] },
          {
            kind: 'prefix',
            spans: [{ start: 0, end: 3 }],
            columns: 3,
            text: '@a '
          }
        ]
      }
    ],
    detached: []
  })
  const analyze = createEditingAnalyzer({
    role: node => (node.kind === kind ? 'list' : undefined),
    quotePrefix: '| ',
    listMarkers: () => ({ next: '@b', child: '@a' })
  })

  const cursor = source.length
  const plan = planLineBreak(
    source,
    { from: cursor, to: cursor },
    {
      analyze: () => analyze(parsed)
    }
  )

  expect(plan.changes).toEqual([{ from: cursor, to: cursor, text: '\n@b ' }])
  expect(plan.completion?.child).toBe('   @a ')
})

function document() {
  return schema.createDocument({
    source: '😀 **x**',
    children: [
      {
        kind: 'fixture.paragraph',
        span: { start: 0, end: 10 },
        data: {},
        children: [
          {
            kind: 'fixture.text',
            span: { start: 0, end: 10 },
            data: { value: '😀 **x**' }
          }
        ]
      }
    ]
  })
}

function records() {
  return {
    nodes: [
      null,
      {
        content: [{ start: 7, end: 8 }],
        markers: [{ kind: 'open', spans: [{ start: 5, end: 7 }] }]
      }
    ],
    detached: []
  }
}

test('source facts are immutable and belong to exactly one document snapshot', () => {
  const context = document()
  const input = records()
  const parsed = bindSyntax(context, input)
  const node = context.document.children[0]!.children![0]!
  expect(parsed.syntaxFor(node).source!.content).toEqual([{ start: 7, end: 8 }])
  input.nodes[1]!.content[0]!.end = 9
  expect(parsed.syntaxFor(node).source!.content[0]?.end).toBe(8)
  expect(Object.isFrozen(parsed.syntaxFor(node).source!.content)).toBe(true)

  expect(() => parsed.syntaxFor(document().document.children[0]!)).toThrow(
    /does not belong/
  )
})

test('malformed records and source boundaries are rejected before binding', () => {
  for (const input of [
    { nodes: [], detached: [] },
    { nodes: [null, null, null], detached: [] },
    { nodes: [null, null], detached: [{ kind: 'prefix', spans: [] }] },
    {
      nodes: [null, { content: [{ start: 1, end: 4 }], markers: [] }],
      detached: []
    },
    {
      nodes: [null, { content: [], markers: [{ kind: 'bogus', spans: [] }] }],
      detached: []
    },
    {
      nodes: [
        null,
        {
          content: [],
          markers: [{ kind: 'prefix', spans: [], columns: 1000, text: '' }]
        }
      ],
      detached: []
    },
    {
      nodes: [
        null,
        {
          content: [],
          markers: [{ kind: 'prefix', spans: [], columns: 1, text: '\ud800' }]
        }
      ],
      detached: []
    }
  ]) {
    expect(() => bindSyntax(document(), input)).toThrow()
  }
})

test('flat records bind deeply nested ASTs without a recursive wire schema', () => {
  let root = {
    kind: 'fixture.paragraph',
    span: { start: 0, end: 1 },
    data: {},
    children: [
      {
        kind: 'fixture.text',
        span: { start: 0, end: 1 },
        data: { value: 'x' }
      }
    ]
  } as MutableNode

  for (let index = 0; index < 60; index++) {
    root = {
      kind: 'fixture.blockquote',
      span: { start: 0, end: 1 },
      data: {},
      children: [root]
    }
  }

  const context = schema.createDocument({ source: 'x', children: [root] })

  const parsed = bindSyntax(context, {
    nodes: Array(62).fill(null),
    detached: []
  })

  for (const node of context.walk()) {
    expect(parsed.syntaxFor(node).source).toBeNull()
  }
})
