package contract

import (
	"encoding/binary"
	"errors"
	"math"
	"unicode/utf8"
)

var ErrBinary = errors.New("invalid TFMB data")

// BinaryReader remembers the first invalid field. Finish also rejects trailing bytes.
type BinaryReader struct {
	Data []byte
	Err  error
}

func (r *BinaryReader) Take(size int) []byte {
	if r.Err != nil || size < 0 || size > len(r.Data) {
		r.Err = ErrBinary
		return nil
	}

	value := r.Data[:size]
	r.Data = r.Data[size:]
	return value
}

func (r *BinaryReader) Byte() byte {
	b := r.Take(1)
	if b == nil {
		return 0
	}

	return b[0]
}

func (r *BinaryReader) Bool() bool {
	b := r.Byte()
	if b > 1 {
		r.Err = ErrBinary
	}

	return b == 1
}

func (r *BinaryReader) Uint() uint32 {
	value, n := binary.Uvarint(r.Data)
	if r.Err != nil || n <= 0 || value > math.MaxUint32 || n > 1 && r.Data[n-1] == 0 {
		r.Err = ErrBinary
		return 0
	}

	r.Data = r.Data[n:]
	return uint32(value)
}

func (r *BinaryReader) Count() int {
	n := r.Uint()
	if uint64(n) > uint64(len(r.Data)) {
		r.Err = ErrBinary
		return 0
	}

	return int(n)
}

func (r *BinaryReader) String() string {
	raw := r.Take(r.Count())
	if !utf8.Valid(raw) {
		r.Err = ErrBinary
	}

	return string(raw)
}

func (r *BinaryReader) Finish() error {
	if len(r.Data) != 0 {
		return ErrBinary
	}

	return r.Err
}
