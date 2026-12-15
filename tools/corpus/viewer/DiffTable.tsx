import { DIFF_DELETE, DIFF_EQUAL, DIFF_INSERT, type Diff } from 'jest-diff'
import React, {
  type ReactNode,
  useContext,
  useLayoutEffect,
  useRef
} from 'react'

import type { Outcome } from '../protocol/comparison.ts'
import type { ReportRow } from '../protocol/report.ts'
import { outputDiff } from './data/diff.ts'
import { PreviewStyles } from './preview/context.ts'
import { createInertPreviewFragment } from './preview/html.ts'
import type { OutputView } from './state.ts'

type DiffTableProps = {
  rows: ReportRow[]
  outputView: OutputView
}

const messageOrigins = {
  before: 'https://q.trap.jp',
  after: 'https://5350-prod.traq-preview.trapti.tech'
}

const outputSides = ['before', 'after'] as const

export default function DiffTable({ rows, outputView }: DiffTableProps) {
  return (
    <table className="comparison">
      <colgroup>
        <col className="source-col" />
        <col />
        <col />
      </colgroup>
      <thead>
        <tr>
          <th>原文</th>
          <th>before</th>
          <th>after</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(row => (
          <tr key={`${row.profile}:${row.index}`}>
            <SourceCell row={row} />
            {outputView === 'raw' ? (
              <RawDiffCells row={row} />
            ) : (
              outputSides.map(side => (
                <OutputCell key={side} side={side} messageId={row.messageId}>
                  <RenderedOutput
                    outcome={row[side]}
                    side={side}
                    inline={row.profile === 'inline'}
                  />
                </OutputCell>
              ))
            )}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function SourceCell({ row }: { row: ReportRow }) {
  const [expanded, setExpanded] = React.useState(false)

  return (
    <td className={expanded ? 'expanded' : ''}>
      <div className="case-label">
        #{Number(row.index + 1).toLocaleString('ja-JP')}
        <button className="expand" onClick={() => setExpanded(!expanded)}>
          {expanded ? '折りたたむ' : '展開'}
        </button>
      </div>
      <pre className="cell-content source">{row.source}</pre>
    </td>
  )
}

function OutputCell({
  side,
  messageId,
  children
}: {
  side: (typeof outputSides)[number]
  messageId: string | undefined
  children: ReactNode
}) {
  return (
    <td>
      {messageId && (
        <a
          className="message-link"
          href={`${messageOrigins[side]}/messages/${messageId}`}
          target="_blank"
          rel="noreferrer"
          aria-label={`${side} のメッセージを開く`}
        >
          メッセージを開く ↗
        </a>
      )}
      {children}
    </td>
  )
}

type PreviewProps = { side: (typeof outputSides)[number]; inline: boolean }

function RenderedOutput({
  outcome,
  ...props
}: { outcome: Outcome } & PreviewProps) {
  if (outcome.kind === 'html') {
    return <HtmlPreview html={outcome.value} {...props} />
  }

  return (
    <pre
      className={`cell-content plain-text${outcome.kind === 'error' ? ' output-error' : ''}`}
    >
      {outcome.kind === 'error' && <strong>実行エラー: </strong>}
      {outcome.value}
    </pre>
  )
}

function HtmlPreview({ html, side, inline }: { html: string } & PreviewProps) {
  const styles = useContext(PreviewStyles)
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const host = ref.current
    if (!host || !styles) return

    const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' })
    root.adoptedStyleSheets = styles[side]
    const body = document.createElement('div')
    body.className = inline ? 'markdown-inline-body' : 'markdown-body'
    body.append(createInertPreviewFragment(html))

    body.onclick = event => {
      if (event.target instanceof Element) {
        event.target.closest('.spoiler')?.toggleAttribute('shown')
      }
    }

    root.replaceChildren(body)
  }, [html, side, inline, styles])

  return <div className="cell-content" ref={ref} />
}

function RawDiffCells({ row }: { row: ReportRow }) {
  const before = row.before.value
  const after = row.after.value
  const { sections, coarse } = React.useMemo(
    () => outputDiff(before, after),
    [before, after]
  )
  const [expandedGaps, setExpandedGaps] = React.useState<number[]>([])

  const title = coarse
    ? '長い出力のため、一部の変更範囲をまとめて強調しています。'
    : undefined

  function toggleGap(index: number) {
    setExpandedGaps(current =>
      current.includes(index)
        ? current.filter(gap => gap !== index)
        : [...current, index]
    )
  }

  return outputSides.map(side => {
    const outcome = row[side]
    const otherSideOp = side === 'after' ? DIFF_DELETE : DIFF_INSERT

    return (
      <OutputCell key={side} side={side} messageId={row.messageId}>
        {(outcome.kind === 'error' || row.before.kind !== row.after.kind) && (
          <strong
            className={outcome.kind === 'error' ? 'output-error' : undefined}
          >
            {outcome.kind === 'error' ? '実行エラー' : outcome.kind}
          </strong>
        )}
        <div className="cell-content raw-diff" title={title}>
          {sections.map((section, index) => {
            if (section.kind === 'content') {
              return (
                <RawDiffText
                  key={index}
                  parts={section.parts}
                  otherSideOp={otherSideOp}
                />
              )
            }

            const expanded = expandedGaps.includes(index)
            const lineCount = section.lineCount.toLocaleString('ja-JP')

            return (
              <React.Fragment key={index}>
                <button
                  type="button"
                  className="diff-gap"
                  aria-expanded={expanded}
                  onClick={() => toggleGap(index)}
                >
                  未変更の {lineCount} 行を{expanded ? '折りたたむ' : '表示'}
                </button>
                {expanded && (
                  <pre className="raw-html">
                    <span>{section.text}</span>
                  </pre>
                )}
              </React.Fragment>
            )
          })}
        </div>
      </OutputCell>
    )
  })
}

function RawDiffText({
  parts,
  otherSideOp
}: {
  parts: Diff[]
  otherSideOp: number
}) {
  return (
    <pre className="raw-html">
      {parts.map((part, index) => {
        const op = part[0]
        const value = part[1]
        if (!value || op === otherSideOp) return null
        if (op === DIFF_EQUAL) return <span key={index}>{value}</span>

        return (
          <mark
            key={index}
            className={op === DIFF_DELETE ? 'diff-removed' : 'diff-added'}
          >
            {value}
          </mark>
        )
      })}
    </pre>
  )
}
