import path from 'node:path'

import { isRecord } from '../../workspace/infrastructure/json.ts'
import { embeddingKey } from '../comparison/embeddings.ts'
import {
  authorIndexFile,
  messageIdIndexFile,
  readMessageIds
} from '../comparison/message-indexes.ts'
import {
  differenceFilesFor,
  readCompletedRun,
  readResults,
  validateAuthors
} from '../comparison/run-files.ts'
import { parseDifferenceLine, readLines } from '../infrastructure/jsonl.ts'
import { type AuthorKind, parseAuthorIndex } from '../protocol/authors.ts'
import { classificationVersion } from '../protocol/classification.ts'
import { type ReportMetadata, pageSize } from '../protocol/report.ts'
import { aggregateDifferences, reportDocument } from './aggregate.ts'
import { baselineStyles } from './baseline-styles.ts'

/** Assemble a report only from a complete run whose exact file bytes were verified. */
export async function buildReport(directory: string, template: string) {
  const { plan, manifest } = await readCompletedRun(directory)
  const results = await readResults(plan)

  const equivalent = { render: 0, inline: 0 }

  // Older runs recorded differences in the representation of identical targets.
  for await (const line of readLines(
    path.join(directory, 'embedding-differences.jsonl')
  )) {
    const row: unknown = JSON.parse(line)
    if (
      !isRecord(row) ||
      row.runId !== plan.runId ||
      (row.profile !== 'render' && row.profile !== 'inline')
    ) {
      throw new Error('Invalid embedding difference')
    }

    if (embeddingKey(row.before) === embeddingKey(row.after)) {
      equivalent[row.profile]++
    }
  }

  for (const profile of ['render', 'inline'] as const) {
    const result = results[profile]
    results[profile] = {
      ...result,
      embeddingDifferences: result.embeddingDifferences - equivalent[profile]
    }
  }

  let kinds: string | undefined

  if (manifest.files.some(file => file.path === authorIndexFile)) {
    const authors = parseAuthorIndex(
      await Bun.file(path.join(directory, authorIndexFile)).json()
    )

    validateAuthors(plan, authors, results.render.messages)
    kinds = authors.kinds
  }

  const messageIds = manifest.files.some(
    file => file.path === messageIdIndexFile
  )
    ? await readMessageIds(plan, results.render.messages)
    : undefined

  const aggregated = await aggregateDifferences(
    (async function* () {
      for (const file of differenceFilesFor(plan)) {
        for await (const line of readLines(path.join(directory, file))) {
          const row = parseDifferenceLine(line)
          if (row.runId !== plan.runId) {
            throw new Error('Difference belongs to a different comparison run')
          }

          const result = results[row.profile]
          if (!result) {
            throw new Error('Difference belongs to an uncompared profile')
          }

          if (row.index >= result.messages) {
            throw new Error('Difference index exceeds message count')
          }

          const messageId = messageIds?.[row.index]
          yield messageId ? { ...row, messageId } : row
        }
      }
    })(),
    pageSize,
    index => (kinds?.[index] ?? 'u') as AuthorKind,
    plan.origin
  )

  const metadata: ReportMetadata = {
    filters: aggregated.filters,
    classificationVersion,
    classifications: aggregated.classifications,
    authors: aggregated.authors,
    counts: aggregated.counts,
    messages: results.render.messages,
    results,
    run: {
      runId: plan.runId,
      corpusSha256: plan.corpusSha256,
      warmups: plan.warmups,
      provenance: plan.provenance,
      environment: plan.environment
    },
    generated: new Date().toISOString(),
    pageSize: aggregated.pageSize
  }

  return {
    html: reportDocument(
      template,
      metadata,
      aggregated.payload,
      await baselineStyles(plan)
    ),
    metadata,
    excluded: aggregated.excluded
  }
}
