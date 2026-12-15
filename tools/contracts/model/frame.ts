/** Ordered fields and discriminants participate in every document protocol ID. */
export const documentFormat = {
  magic: 'TFMB',
  byteOrder: 'little',
  integer: 'uleb128-u32',
  float: 'ieee754-f64',
  root: 0xffff,
  externalSource: 0xffffffff,
  sourceText: 1,
  header: [
    ['magic', 32],
    ['count', 32],
    ['payload', 32],
    ['syntax', 32],
    ['source', 32],
    ['results', 32]
  ],
  record: [
    ['kind', 16],
    ['parent', 16],
    ['end', 16],
    ['flags', 16],
    ['startByte', 32],
    ['endByte', 32],
    ['offset', 32]
  ],
  markers: ['open', 'close', 'prefix', 'info', 'separator', 'definition'],
  sections: ['records', 'payload', 'syntax', 'source', 'results']
} as const

export function fields(name: 'header' | 'record') {
  let size = 0
  const members = documentFormat[name].map(([key, bits]) => {
    const offset = size
    size += bits / 8
    return { key, bits, offset }
  })

  return { size, members }
}
