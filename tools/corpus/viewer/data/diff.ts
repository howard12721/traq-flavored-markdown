import { diffArrays } from 'diff'
import {
  DIFF_DELETE,
  DIFF_EQUAL,
  DIFF_INSERT,
  Diff,
  diffStringsRaw
} from 'jest-diff'

type DiffSection =
  | { kind: 'content'; parts: Diff[] }
  | { kind: 'gap'; text: string; lineCount: number }

type SharedLines = { beforeStart: number; afterStart: number; length: number }

const contextLines = 3
const lineEditLimit = 1000
const detailedCharacterLimit = 12000

export function outputDiff(before: string, after: string) {
  const sections: DiffSection[] = []
  if (before === after) {
    sections.push({ kind: 'content', parts: [new Diff(DIFF_EQUAL, before)] })

    return { sections, coarse: false }
  }

  const beforeLines = splitLines(before)
  const afterLines = splitLines(after)
  const shared = findSharedLines(beforeLines, afterLines)
  let coarse = shared.coarse
  let content: Diff[] = []
  let beforeEnd = 0
  let afterEnd = 0

  function appendChange(beforeStart: number, afterStart: number) {
    if (beforeEnd === beforeStart && afterEnd === afterStart) return

    const change = diffCharacters(
      beforeLines.slice(beforeEnd, beforeStart).join(''),
      afterLines.slice(afterEnd, afterStart).join('')
    )

    content.push(...change.parts)
    coarse ||= change.coarse
  }

  function appendContext(start: number, end: number) {
    if (start < end) {
      content.push(new Diff(DIFF_EQUAL, beforeLines.slice(start, end).join('')))
    }
  }

  for (const { beforeStart, afterStart, length } of shared.ranges) {
    appendChange(beforeStart, afterStart)
    beforeEnd = beforeStart + length
    afterEnd = afterStart + length

    const atStart = beforeStart === 0 && afterStart === 0
    const atEnd =
      beforeEnd === beforeLines.length && afterEnd === afterLines.length
    const gapStart = atStart ? beforeStart : beforeStart + contextLines
    const gapEnd = atEnd ? beforeEnd : beforeEnd - contextLines

    if (gapEnd <= gapStart) {
      appendContext(beforeStart, beforeEnd)

      continue
    }

    appendContext(beforeStart, gapStart)

    if (content.length > 0) {
      sections.push({ kind: 'content', parts: content })
    }

    sections.push({
      kind: 'gap',
      text: beforeLines.slice(gapStart, gapEnd).join(''),
      lineCount: gapEnd - gapStart
    })

    content = []
    appendContext(gapEnd, beforeEnd)
  }

  appendChange(beforeLines.length, afterLines.length)

  if (content.length > 0) {
    sections.push({ kind: 'content', parts: content })
  }

  return { sections, coarse }
}

function splitLines(value: string) {
  return value.match(/[^\n]*\n|[^\n]+/g) ?? []
}

function findSharedLines(before: string[], after: string[]) {
  const changes = diffArrays(before, after, { maxEditLength: lineEditLimit })
  const ranges: SharedLines[] = []

  if (changes) {
    let beforeStart = 0
    let afterStart = 0

    for (const { added, removed, count } of changes) {
      if (added) {
        afterStart += count
      } else if (removed) {
        beforeStart += count
      } else {
        ranges.push({ beforeStart, afterStart, length: count })
        beforeStart += count
        afterStart += count
      }
    }

    return { ranges, coarse: false }
  }

  const { prefix, suffix } = commonEdges(before, after)

  if (prefix > 0) {
    ranges.push({ beforeStart: 0, afterStart: 0, length: prefix })
  }

  if (suffix > 0) {
    ranges.push({
      beforeStart: before.length - suffix,
      afterStart: after.length - suffix,
      length: suffix
    })
  }

  return { ranges, coarse: true }
}

function diffCharacters(before: string, after: string) {
  if (before.length + after.length <= detailedCharacterLimit) {
    return { parts: diffStringsRaw(before, after, true), coarse: false }
  }

  const { prefix, suffix } = commonEdges(before, after)

  return {
    parts: [
      new Diff(DIFF_EQUAL, before.slice(0, prefix)),
      new Diff(DIFF_DELETE, before.slice(prefix, before.length - suffix)),
      new Diff(DIFF_INSERT, after.slice(prefix, after.length - suffix)),
      new Diff(DIFF_EQUAL, before.slice(before.length - suffix))
    ],
    coarse: true
  }
}

function commonEdges(before: string | string[], after: string | string[]) {
  const sharedLength = Math.min(before.length, after.length)
  let prefix = 0
  let suffix = 0

  while (prefix < sharedLength && before[prefix] === after[prefix]) {
    prefix++
  }

  while (
    suffix < sharedLength - prefix &&
    before[before.length - suffix - 1] === after[after.length - suffix - 1]
  ) {
    suffix++
  }

  return { prefix, suffix }
}
