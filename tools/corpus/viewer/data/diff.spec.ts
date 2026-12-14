import { expect, test } from 'bun:test'
import { DIFF_DELETE, DIFF_INSERT } from 'jest-diff'

import { outputDiff } from './diff.ts'

function readOutput(
  diff: ReturnType<typeof outputDiff>,
  excludedOp: number,
  expandGaps = true
) {
  return diff.sections
    .map(section => {
      if (section.kind === 'gap') return expandGaps ? section.text : ''

      return section.parts
        .filter(part => part[0] !== excludedOp)
        .map(part => part[1])
        .join('')
    })
    .join('')
}

test('detailed and coarse diffs preserve both full outputs', () => {
  for (const prefix of ['', 'prefix'.repeat(3000)]) {
    const before = prefix + 'before 😀\r\nend'
    const after = prefix + 'after 😃\r\nend'
    const diff = outputDiff(before, after)
    expect(diff.coarse).toBe(prefix.length > 0)
    expect(readOutput(diff, DIFF_INSERT)).toBe(before)
    expect(readOutput(diff, DIFF_DELETE)).toBe(after)
  }
})

test('keeps three context lines and folds shared output at the start, middle and end', () => {
  const before = Array.from({ length: 23 }, (_, index) => `line ${index + 1}`)
  const after = before.slice()
  after[5] = 'replacement'
  after.splice(17, 0, 'insertion')
  const beforeText = before.join('\r\n')
  const afterText = after.join('\r\n')
  const diff = outputDiff(beforeText, afterText)

  expect(diff.sections.filter(section => section.kind === 'gap')).toEqual([
    { kind: 'gap', lineCount: 2, text: 'line 1\r\nline 2\r\n' },
    {
      kind: 'gap',
      lineCount: 5,
      text: before.slice(9, 14).join('\r\n') + '\r\n'
    },
    { kind: 'gap', lineCount: 3, text: 'line 21\r\nline 22\r\nline 23' }
  ])
  expect(readOutput(diff, DIFF_INSERT, false)).toBe(
    before.slice(2, 9).concat(before.slice(14, 20)).join('\r\n') + '\r\n'
  )
  expect(readOutput(diff, DIFF_INSERT)).toBe(beforeText)
  expect(readOutput(diff, DIFF_DELETE)).toBe(afterText)
})

test('keeps nearby changes together and preserves a changed final newline', () => {
  const before = 'first\nold\na\n\nb\nc\nd\ne\nlast'
  const after = 'first\nnew\na\n\nb\nc\nd\ne\nlast\n'
  const diff = outputDiff(before, after)

  expect(diff.sections.map(section => section.kind)).toEqual(['content'])
  expect(readOutput(diff, DIFF_INSERT)).toBe(before)
  expect(readOutput(diff, DIFF_DELETE)).toBe(after)
})

test('folds long shared regions around small changes even in large outputs', () => {
  const shared = 'common line\n'.repeat(3000)
  const before = `old\n${shared}old\n`
  const after = `new\n${shared}new\n`
  const diff = outputDiff(before, after)

  expect(diff.coarse).toBe(false)
  expect(diff.sections[1]).toMatchObject({ kind: 'gap', lineCount: 2994 })
  expect(readOutput(diff, DIFF_INSERT)).toBe(before)
  expect(readOutput(diff, DIFF_DELETE)).toBe(after)
})

test('keeps common edges when the line diff exceeds its edit limit', () => {
  const prefix = 'prefix\n'.repeat(5)
  const suffix = 'suffix\n'.repeat(5)
  const before = prefix + 'old row\n'.repeat(2000) + suffix
  const after = prefix + 'new row\n'.repeat(2000) + suffix
  const diff = outputDiff(before, after)

  expect(diff.coarse).toBe(true)
  expect(diff.sections.filter(section => section.kind === 'gap')).toEqual([
    { kind: 'gap', lineCount: 2, text: 'prefix\nprefix\n' },
    { kind: 'gap', lineCount: 2, text: 'suffix\nsuffix\n' }
  ])
  expect(readOutput(diff, DIFF_INSERT)).toBe(before)
  expect(readOutput(diff, DIFF_DELETE)).toBe(after)
})
