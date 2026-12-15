// Code generated from the binary document contract. DO NOT EDIT.

package contract

import "encoding/binary"

const (
	DocumentMagic  = 1112360532
	RootID         = 65535
	ExternalSource = 4294967295
	SourceText     = 1
)

var markerKinds = [...]string{"open", "close", "prefix", "info", "separator", "definition"}

func MarkerKind(tag byte) string {
	if int(tag) >= len(markerKinds) {
		return ""
	}
	return markerKinds[tag]
}

const HeaderSize = 24

type Header []byte

func (b Header) Magic() uint32       { return binary.LittleEndian.Uint32(b[0:]) }
func (b Header) SetMagic(v uint32)   { binary.LittleEndian.PutUint32(b[0:], v) }
func (b Header) Count() uint32       { return binary.LittleEndian.Uint32(b[4:]) }
func (b Header) SetCount(v uint32)   { binary.LittleEndian.PutUint32(b[4:], v) }
func (b Header) Payload() uint32     { return binary.LittleEndian.Uint32(b[8:]) }
func (b Header) SetPayload(v uint32) { binary.LittleEndian.PutUint32(b[8:], v) }
func (b Header) Syntax() uint32      { return binary.LittleEndian.Uint32(b[12:]) }
func (b Header) SetSyntax(v uint32)  { binary.LittleEndian.PutUint32(b[12:], v) }
func (b Header) Source() uint32      { return binary.LittleEndian.Uint32(b[16:]) }
func (b Header) SetSource(v uint32)  { binary.LittleEndian.PutUint32(b[16:], v) }
func (b Header) Results() uint32     { return binary.LittleEndian.Uint32(b[20:]) }
func (b Header) SetResults(v uint32) { binary.LittleEndian.PutUint32(b[20:], v) }

const RecordSize = 20

type Record []byte

func (b Record) Kind() uint16          { return binary.LittleEndian.Uint16(b[0:]) }
func (b Record) SetKind(v uint16)      { binary.LittleEndian.PutUint16(b[0:], v) }
func (b Record) Parent() uint16        { return binary.LittleEndian.Uint16(b[2:]) }
func (b Record) SetParent(v uint16)    { binary.LittleEndian.PutUint16(b[2:], v) }
func (b Record) End() uint16           { return binary.LittleEndian.Uint16(b[4:]) }
func (b Record) SetEnd(v uint16)       { binary.LittleEndian.PutUint16(b[4:], v) }
func (b Record) Flags() uint16         { return binary.LittleEndian.Uint16(b[6:]) }
func (b Record) SetFlags(v uint16)     { binary.LittleEndian.PutUint16(b[6:], v) }
func (b Record) StartByte() uint32     { return binary.LittleEndian.Uint32(b[8:]) }
func (b Record) SetStartByte(v uint32) { binary.LittleEndian.PutUint32(b[8:], v) }
func (b Record) EndByte() uint32       { return binary.LittleEndian.Uint32(b[12:]) }
func (b Record) SetEndByte(v uint32)   { binary.LittleEndian.PutUint32(b[12:], v) }
func (b Record) Offset() uint32        { return binary.LittleEndian.Uint32(b[16:]) }
func (b Record) SetOffset(v uint32)    { binary.LittleEndian.PutUint32(b[16:], v) }
