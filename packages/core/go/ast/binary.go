package ast

import (
	"encoding/json"
	"fmt"

	"github.com/traPtitech/traq-flavored-markdown/packages/core/go/contract"
)

const headerSize = contract.HeaderSize
const recordSize = contract.RecordSize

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
	if len(raw) < headerSize || contract.Header(raw).Magic() != contract.DocumentMagic || factory == nil || l == nil {
		return BinaryReply{}, malformed
	}

	header := contract.Header(raw)
	count := header.Count()
	if count > maxDocumentNodes || header.Payload() > maxJSONBytes {
		return BinaryReply{}, malformed
	}

	r := contract.BinaryReader{Data: raw[headerSize:]}
	table := r.Take(int(count) * recordSize)
	payload := r.Take(int(header.Payload()))
	syntax := r.Take(int(header.Syntax()))
	sourceLen := header.Source()
	source := original
	if sourceLen != contract.ExternalSource {
		if sourceLen > maxSourceBytes {
			return BinaryReply{}, malformed
		}

		source = string(r.Take(int(sourceLen)))
	}

	results := r.Take(int(header.Results()))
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
	size := headerSize + len(table) + len(payload)
	frame := make([]byte, size, size+len(source))
	copy(frame, raw[:size])
	contract.Header(frame).SetSyntax(0)
	contract.Header(frame).SetSource(uint32(len(source)))
	contract.Header(frame).SetResults(0)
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
		entry := contract.Record(d.table[id*recordSize:])
		index := int(entry.Kind())
		parentID := int(entry.Parent())
		if parentID == contract.RootID {
			parentID = -1
		}

		stop := int(entry.End())
		flags := entry.Flags()
		span := Span{Start: entry.StartByte(), End: entry.EndByte()}
		if index >= len(d.layout.kinds) || parentID != parent || stop <= id || stop > end || entry.Offset() != uint32(d.offset) {
			return nil, malformed
		}

		path := fmt.Sprintf("$.nodes[%d]", id)
		if err := d.span(span, bounds, previous, path); err != nil {
			return nil, err
		}

		previous = span.End
		next := len(d.payload)
		if len(entry) > recordSize {
			next = int(entry[recordSize:].Offset())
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

func (d *frameDecoder) data(kind field, flags uint16, span Span, raw []byte) (payloadData, error) {
	if flags == contract.SourceText {
		if kind.name != "commonmark.text" || len(raw) != 0 {
			return payloadData{}, malformed
		}
		return d.scalar("value", d.source[span.Start:span.End])
	}
	if flags != 0 {
		return payloadData{}, malformed
	}

	r := contract.BinaryReader{Data: raw}
	if kind.kind == "object" {
		switch len(kind.members) {
		case 0:
			return payloadData{simple: &scalar{}}, r.Finish()
		case 1:
			member := kind.members[0]
			if member.kind == "string" && member.name != "" {
				text := r.String()
				if err := r.Finish(); err != nil {
					return payloadData{}, err
				}
				return d.scalar(member.name, text)
			}
		}
	}

	value := kind.read(&r, &d.budget)
	if err := r.Finish(); err != nil {
		return payloadData{}, err
	}
	if d.budget < 0 {
		return payloadData{}, limit("$", "payload_bytes")
	}

	encoded, err := json.Marshal(value)
	return payloadData{raw: encoded}, err
}

func (d *frameDecoder) scalar(key, value string) (payloadData, error) {
	d.budget -= len(value)
	if d.budget < 0 {
		return payloadData{}, limit("$", "payload_bytes")
	}
	return payloadData{simple: &scalar{key, value}}, nil
}

// Encode returns an immutable binary frame suitable for passing to Wasm.
func (l *Layout) Encode(d *Document) (string, error) {
	if !d.IsValid() || l == nil {
		return "", malformed
	}

	if d.layout == l {
		return d.frame, nil
	}

	base := headerSize + recordSize*len(d.records)
	out := make([]byte, base)
	contract.Header(out).SetMagic(contract.DocumentMagic)
	contract.Header(out).SetCount(uint32(len(d.records)))
	contract.Header(out).SetSource(uint32(len(d.source)))

	for id, node := range d.records {
		index, ok := l.ids[node.kind]
		if !ok {
			return "", invalid("$.kind", "unsupported node: "+node.kind)
		}

		entry := contract.Record(out[headerSize+id*recordSize:])
		entry.SetKind(index)
		entry.SetParent(uint16(node.parent))
		entry.SetEnd(uint16(node.end))
		entry.SetStartByte(node.span.Start)
		entry.SetEndByte(node.span.End)
		entry.SetOffset(uint32(len(out) - base))
		var data map[string]any
		if err := json.Unmarshal(node.data.json(), &data); err != nil {
			return "", err
		}

		if node.kind == "commonmark.text" && len(data) == 1 && data["value"] == d.source[node.span.Start:node.span.End] {
			entry.SetFlags(contract.SourceText)
			continue
		}

		var err error
		out, err = l.kinds[index].write(out, data)
		if err != nil {
			return "", err
		}
	}

	contract.Header(out).SetPayload(uint32(len(out) - base))
	return string(append(out, d.source...)), nil
}
