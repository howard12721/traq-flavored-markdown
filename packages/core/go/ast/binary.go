package ast

import (
	"encoding/json"
	"fmt"
	"math"

	"github.com/traPtitech/traq-flavored-markdown/packages/core/go/contract"
)

const (
	headerSize     = 24
	recordSize     = 20
	noParent       = math.MaxUint16
	externalSource = math.MaxUint32
)

// BinaryReply owns its document. The optional sections borrow the input until decoded.
type BinaryReply struct {
	Document        *Document
	Syntax, Results []byte
}

type frameDecoder struct {
	decoder
	layout         *Layout
	table, payload []byte
	offset, budget int
}

// Decode validates the preorder table and reconstructs the source omitted by parse replies.
func (l *Layout) Decode(raw []byte, original string, factory func(string) Payload) (BinaryReply, error) {
	if len(raw) < headerSize || string(raw[:4]) != "TFM1" || factory == nil || l == nil {
		return BinaryReply{}, malformed
	}

	count := order.Uint32(raw[4:])
	if count > maxDocumentNodes || order.Uint32(raw[8:]) > maxJSONBytes {
		return BinaryReply{}, malformed
	}

	r := contract.BinaryReader{Data: raw[headerSize:]}
	table := r.Take(int(count) * recordSize)
	payload := r.Take(int(order.Uint32(raw[8:])))
	syntax := r.Take(int(order.Uint32(raw[12:])))
	sourceLen := order.Uint32(raw[16:])
	source := original
	if sourceLen != externalSource {
		if sourceLen > maxSourceBytes {
			return BinaryReply{}, malformed
		}

		source = string(r.Take(int(sourceLen)))
	}

	results := r.Take(int(order.Uint32(raw[20:])))
	if r.Finish() != nil || len(results) > 0 && len(syntax) > 0 {
		return BinaryReply{}, malformed
	}

	if err := ValidateSource(source); err != nil {
		return BinaryReply{}, err
	}

	d := frameDecoder{
		decoder: decoder{factory: factory, source: source, records: make([]record, 0, count)},
		layout:  l, table: table, payload: payload, budget: maxJSONBytes,
	}

	if _, err := d.children(-1, int(count), Span{End: uint32(len(source))}, 1); err != nil {
		return BinaryReply{}, err
	}

	if d.offset != len(payload) {
		return BinaryReply{}, malformed
	}

	// Sessions with the same layout can forward the validated records verbatim.
	frame := append([]byte(nil), raw[:headerSize+len(table)+len(payload)]...)
	order.PutUint32(frame[12:], 0)
	order.PutUint32(frame[16:], uint32(len(source)))
	order.PutUint32(frame[20:], 0)
	doc := &Document{records: d.records, source: source, factory: factory, layout: l, frame: string(append(frame, source...))}
	return BinaryReply{doc, syntax, results}, nil
}

func (d *frameDecoder) children(parent, end int, bounds Span, depth int) ([]nodeShape, error) {
	if depth > maxDocumentDepth && len(d.records) < end {
		return nil, limit("$", "depth")
	}

	var shapes []nodeShape
	previous := bounds.Start

	for len(d.records) < end {
		id := len(d.records)
		entry := d.table[id*recordSize:]
		index := int(order.Uint16(entry))
		parentID := int(order.Uint16(entry[2:]))
		if parentID == noParent {
			parentID = -1
		}

		stop := int(order.Uint16(entry[4:]))
		flags := order.Uint16(entry[6:])
		span := Span{Start: order.Uint32(entry[8:]), End: order.Uint32(entry[12:])}
		if index >= len(d.layout.kinds) || parentID != parent || stop <= id || stop > end || order.Uint32(entry[16:]) != uint32(d.offset) {
			return nil, malformed
		}

		path := fmt.Sprintf("$.nodes[%d]", id)
		if err := d.span(span, bounds, previous, path); err != nil {
			return nil, err
		}

		previous = span.End
		next := len(d.payload)
		if len(entry) > recordSize {
			next = int(order.Uint32(entry[recordSize+16:]))
		}

		if next < d.offset || next > len(d.payload) {
			return nil, malformed
		}

		kind := d.layout.kinds[index]
		raw, err := d.data(kind, flags, span, d.payload[d.offset:next])
		if err != nil {
			return nil, err
		}

		d.offset = next
		payload, err := d.push(parent, kind.name, span, raw, path)
		if err != nil {
			return nil, err
		}

		if d.records[id].kind != kind.name {
			return nil, malformed
		}

		children, err := d.children(id, stop, span, depth+1)
		if err != nil {
			return nil, err
		}

		shape, err := d.close(id, payload, children, path)
		if err != nil {
			return nil, err
		}

		shapes = append(shapes, shape)
	}

	return shapes, nil
}

func (d *frameDecoder) data(kind field, flags uint16, span Span, raw []byte) ([]byte, error) {
	var value any

	switch {
	case flags == 1 && kind.name == "commonmark.text" && len(raw) == 0:
		text := d.source[span.Start:span.End]
		d.budget -= len(text)
		value = struct {
			Value string `json:"value"`
		}{text}
	case flags == 0:
		r := contract.BinaryReader{Data: raw}
		value = kind.read(&r, &d.budget)
		if err := r.Finish(); err != nil {
			return nil, err
		}
	default:
		return nil, malformed
	}

	if d.budget < 0 {
		return nil, limit("$", "payload_bytes")
	}

	return json.Marshal(value)
}

// Encode returns an immutable TFM1 frame suitable for passing to Wasm.
func (l *Layout) Encode(d *Document) (string, error) {
	if !d.IsValid() || l == nil {
		return "", malformed
	}

	if d.layout == l {
		return d.frame, nil
	}

	base := headerSize + recordSize*len(d.records)
	out := make([]byte, base)
	copy(out, "TFM1")
	order.PutUint32(out[4:], uint32(len(d.records)))
	order.PutUint32(out[16:], uint32(len(d.source)))

	for id, node := range d.records {
		index, ok := l.ids[node.kind]
		if !ok {
			return "", invalid("$.kind", "unsupported node: "+node.kind)
		}

		entry := out[headerSize+id*recordSize:]
		order.PutUint16(entry, index)
		order.PutUint16(entry[2:], uint16(node.parent))
		order.PutUint16(entry[4:], uint16(node.end))
		order.PutUint32(entry[8:], node.span.Start)
		order.PutUint32(entry[12:], node.span.End)
		order.PutUint32(entry[16:], uint32(len(out)-base))
		var data map[string]any
		if err := json.Unmarshal(node.data, &data); err != nil {
			return "", err
		}

		if node.kind == "commonmark.text" && len(data) == 1 && data["value"] == d.source[node.span.Start:node.span.End] {
			order.PutUint16(entry[6:], 1)
			continue
		}

		var err error
		out, err = l.kinds[index].write(out, data)
		if err != nil {
			return "", err
		}
	}

	order.PutUint32(out[8:], uint32(len(out)-base))
	return string(append(out, d.source...)), nil
}
