import { fields, documentFormat as format } from '../model/frame.ts'
import { lines, sourceFile } from './source.ts'

const names = ['header', 'record'] as const
const title = (s: string) => s[0]!.toUpperCase() + s.slice(1)
const upper = (s: string) => s.replace(/[A-Z]/g, c => '_' + c).toUpperCase()
const notice = '// Generated from the binary document contract. Do not edit.'
const magic = new DataView(
  new TextEncoder().encode(format.magic).buffer
).getUint32(0, true)

export function rustFrame() {
  return sourceFile(
    notice,
    lines(
      `pub const MAGIC: &[u8; 4] = b"${format.magic}";`,
      `pub(crate) const ROOT: u16 = ${format.root};`,
      `pub(crate) const EXTERNAL_SOURCE: usize = ${format.externalSource};`,
      `pub(crate) const SOURCE_TEXT: u16 = ${format.sourceText};`,
      format.markers.map(
        (tag, i) => `pub(crate) const ${upper(tag)}: u8 = ${i};`
      )
    ),
    names.map(name => {
      const { size, members } = fields(name)

      return lines(
        `pub(crate) mod ${name} {`,
        '    use crate::binary::Field;',
        '',
        `    pub(crate) const SIZE: usize = ${size};`,
        members.map(
          ({ key, bits, offset }) =>
            `    pub(crate) const ${upper(key)}: Field<${bits / 8}> = Field(${offset});`
        ),
        '}'
      )
    })
  )
}

export function goFrame() {
  return sourceFile(
    '// Code generated from the binary document contract. DO NOT EDIT.',
    'package contract',
    'import "encoding/binary"',
    lines(
      'const (',
      `DocumentMagic = ${magic}`,
      `RootID = ${format.root}`,
      `ExternalSource = ${format.externalSource}`,
      `SourceText = ${format.sourceText}`,
      ')'
    ),
    `var markerKinds = [...]string{${format.markers.map(v => JSON.stringify(v)).join(',')}}`,
    'func MarkerKind(tag byte) string { if int(tag)>=len(markerKinds){return ""};return markerKinds[tag] }',
    names.map(name => {
      const { size, members } = fields(name)
      const type = title(name)

      return lines(
        `const ${type}Size = ${size}`,
        `type ${type} []byte`,
        members.map(({ key, bits, offset }) =>
          lines(
            `func (b ${type}) ${title(key)}() uint${bits} {return binary.LittleEndian.Uint${bits}(b[${offset}:])}`,
            `func (b ${type}) Set${title(key)}(v uint${bits}) {binary.LittleEndian.PutUint${bits}(b[${offset}:],v)}`
          )
        )
      )
    })
  )
}

export function tsFrame() {
  return sourceFile(
    notice,
    lines(
      `export const magic = ${magic}`,
      `export const root = ${format.root}`,
      `export const external = ${format.externalSource}`,
      `export const sourceText = ${format.sourceText}`,
      `export const markers = ${JSON.stringify(format.markers)} as const`
    ),
    names.map(name => {
      const { size, members } = fields(name)

      return lines(
        `export const ${name} = {`,
        `size: ${size},`,
        members.map(({ key, bits, offset }) =>
          lines(
            `${key}: (v:DataView,at=0)=>v.getUint${bits}(at+${offset},true),`,
            `set${title(key)}: (v:DataView,n:number)=>v.setUint${bits}(${offset},n,true),`
          )
        ),
        '}'
      )
    })
  )
}

export function kotlinFrame() {
  return sourceFile(
    lines(notice, 'package jp.traq.markdown.sdk.internal'),
    'import jp.traq.markdown.sdk.SyntaxMarkerKind',
    lines(
      `internal const val MAGIC = ${magic}`,
      `internal const val ROOT = ${format.root}`,
      `internal const val EXTERNAL_SOURCE = ${format.externalSource | 0}`,
      `internal const val SOURCE_TEXT = ${format.sourceText}`,
      'internal val markers = listOf(',
      format.markers.map(m => `    SyntaxMarkerKind.${upper(m)},`),
      ')'
    ),
    names.map(name => {
      const { size, members } = fields(name)
      return lines(
        `internal object ${title(name)} {`,
        `    const val SIZE = ${size}`,
        members.map(
          ({ key, bits, offset }) =>
            `    val ${key} = FrameField(${offset}, ${bits / 8})`
        ),
        '}'
      )
    })
  )
}
