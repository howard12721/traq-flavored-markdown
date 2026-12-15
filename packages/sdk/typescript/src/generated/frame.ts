// Generated from the binary document contract. Do not edit.

export const magic = 1112360532
export const root = 65535
export const external = 4294967295
export const sourceText = 1
export const markers = [
  'open',
  'close',
  'prefix',
  'info',
  'separator',
  'definition'
] as const

export const header = {
  size: 24,
  magic: (v: DataView, at = 0) => v.getUint32(at + 0, true),
  setMagic: (v: DataView, n: number) => v.setUint32(0, n, true),
  count: (v: DataView, at = 0) => v.getUint32(at + 4, true),
  setCount: (v: DataView, n: number) => v.setUint32(4, n, true),
  payload: (v: DataView, at = 0) => v.getUint32(at + 8, true),
  setPayload: (v: DataView, n: number) => v.setUint32(8, n, true),
  syntax: (v: DataView, at = 0) => v.getUint32(at + 12, true),
  setSyntax: (v: DataView, n: number) => v.setUint32(12, n, true),
  source: (v: DataView, at = 0) => v.getUint32(at + 16, true),
  setSource: (v: DataView, n: number) => v.setUint32(16, n, true),
  results: (v: DataView, at = 0) => v.getUint32(at + 20, true),
  setResults: (v: DataView, n: number) => v.setUint32(20, n, true)
}

export const record = {
  size: 20,
  kind: (v: DataView, at = 0) => v.getUint16(at + 0, true),
  setKind: (v: DataView, n: number) => v.setUint16(0, n, true),
  parent: (v: DataView, at = 0) => v.getUint16(at + 2, true),
  setParent: (v: DataView, n: number) => v.setUint16(2, n, true),
  end: (v: DataView, at = 0) => v.getUint16(at + 4, true),
  setEnd: (v: DataView, n: number) => v.setUint16(4, n, true),
  flags: (v: DataView, at = 0) => v.getUint16(at + 6, true),
  setFlags: (v: DataView, n: number) => v.setUint16(6, n, true),
  startByte: (v: DataView, at = 0) => v.getUint32(at + 8, true),
  setStartByte: (v: DataView, n: number) => v.setUint32(8, n, true),
  endByte: (v: DataView, at = 0) => v.getUint32(at + 12, true),
  setEndByte: (v: DataView, n: number) => v.setUint32(12, n, true),
  offset: (v: DataView, at = 0) => v.getUint32(at + 16, true),
  setOffset: (v: DataView, n: number) => v.setUint32(16, n, true)
}
