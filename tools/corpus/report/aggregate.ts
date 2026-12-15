import type { AuthorKind } from '../protocol/authors.ts'
import { encodeClassification } from '../protocol/classification.ts'
import {
  type ProfileId,
  type ReportMetadata,
  type ReportPayload,
  type ReportRow,
  byProfile,
  differenceFilters,
  encodeFilterMasks,
  pageSize,
  parseReport,
  profileIds
} from '../protocol/report.ts'
import { classifyDifference } from './classify.ts'
import { differenceFilterMask } from './filter.ts'

export async function aggregateDifferences(
  rows: AsyncIterable<ReportRow>,
  size = pageSize,
  authorAt: (index: number) => AuthorKind = () => 'u',
  origin?: string
) {
  if (!Number.isSafeInteger(size) || size <= 0) {
    throw new Error('Invalid report page size')
  }

  const filterMasks = byProfile<bigint[]>(() => []),
    authorKinds = byProfile<AuthorKind[]>(() => []),
    payload: ReportPayload = byProfile<string[]>(() => []),
    pending = byProfile<ReportRow[]>(() => []),
    counts = byProfile(() => 0)

  const classifications = byProfile<string[]>(() => [])

  const flush = (mode: ProfileId) => {
    if (!pending[mode].length) return

    payload[mode].push(
      Bun.gzipSync(JSON.stringify(pending[mode]), { level: 9 }).toBase64()
    )

    pending[mode] = []
  }

  for await (const row of rows) {
    if (
      row.before.value === row.after.value &&
      row.before.kind === row.after.kind
    ) {
      throw new Error('Equal result in difference list')
    }

    const mask = differenceFilterMask(row, origin)
    filterMasks[row.profile].push(mask)

    classifications[row.profile].push(
      encodeClassification(classifyDifference(row, origin, mask))
    )

    authorKinds[row.profile].push(authorAt(row.index))
    pending[row.profile].push(row)
    counts[row.profile]++
    if (pending[row.profile].length === size) flush(row.profile)
  }

  for (const mode of profileIds) flush(mode)

  const filters = byProfile(() => ''),
    excluded = byProfile(
      () =>
        Object.fromEntries(
          Object.keys(differenceFilters).map(filter => [filter, 0])
        ) as Record<keyof typeof differenceFilters, number>
    )

  for (const mode of profileIds) {
    filters[mode] = encodeFilterMasks(filterMasks[mode])

    for (const filter of Object.keys(
      differenceFilters
    ) as (keyof typeof differenceFilters)[]) {
      excluded[mode][filter] = filterMasks[mode].filter(
        value => value & differenceFilters[filter]
      ).length
    }
  }

  return {
    payload,
    counts,
    filters,
    classifications: byProfile(profile => classifications[profile].join('')),
    authors: byProfile(profile => authorKinds[profile].join('')),
    excluded,
    pageSize: size
  }
}

export function reportDocument(
  template: string,
  metadata: ReportMetadata,
  payload: ReportPayload,
  baselineCss?: string
) {
  parseReport(metadata, payload)
  let html = template

  for (const [id, value] of [
    ['baseline-css', baselineCss],
    ['metadata', metadata],
    ['payload', payload]
  ] as const) {
    if (value === undefined) continue

    const placeholder = `<script type="application/json" id="${id}"></script>`
    if (!html.includes(placeholder)) {
      throw new Error(`Missing ${id} placeholder in built viewer`)
    }

    html = html.replace(
      placeholder,
      () =>
        `<script type="application/json" id="${id}">${JSON.stringify(value).replaceAll('<', '\\u003c')}</script>`
    )
  }

  return html
}
