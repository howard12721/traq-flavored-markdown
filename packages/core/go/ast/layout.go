package ast

import (
	"encoding/binary"
	"encoding/json"
	"math"
	"slices"

	"github.com/traPtitech/traq-flavored-markdown/packages/core/go/contract"
)

var malformed = contract.ErrBinary
var order = binary.LittleEndian

// Layout describes the ordered payload fields negotiated with one runtime.
type Layout struct {
	kinds []field
	ids   map[string]uint16
}

type field struct {
	name, kind, tag string
	members         []field
	variants        []string
}

func CompileLayout(raw []byte) (*Layout, error) {
	var schema any
	if json.Unmarshal(raw, &schema) != nil {
		return nil, malformed
	}

	kinds, err := namedFields(schema, 0)
	if err != nil || len(kinds) > 65536 {
		return nil, malformed
	}

	l := &Layout{kinds: kinds, ids: make(map[string]uint16, len(kinds))}

	for i, k := range kinds {
		l.ids[k.name] = uint16(i)
	}

	return l, nil
}

func namedFields(schema any, depth int) ([]field, error) {
	list, ok := schema.([]any)
	if !ok {
		return nil, malformed
	}

	seen := map[string]bool{}
	fields := make([]field, len(list))

	for i, pair := range list {
		p, ok := pair.([]any)
		if !ok || len(p) != 2 {
			return nil, malformed
		}

		name, ok := p[0].(string)
		if !ok || seen[name] {
			return nil, malformed
		}

		seen[name] = true
		f, err := compileField(p[1], depth+1)
		if err != nil {
			return nil, err
		}

		f.name = name
		fields[i] = f
	}

	return fields, nil
}

func compileField(schema any, depth int) (field, error) {
	if depth > 32 {
		return field{}, malformed
	}

	if s, ok := schema.(string); ok {
		switch s {
		case "uint", "string", "boolean", "float":
			return field{kind: s}, nil
		}
	}

	object, ok := schema.(map[string]any)
	if !ok || len(object) != 1 {
		return field{}, malformed
	}

	for kind, v := range object {
		f := field{kind: kind}

		switch kind {
		case "literal":
			tag, ok := v.(string)
			if !ok {
				return field{}, malformed
			}

			f.tag = tag
		case "object":
			fields, err := namedFields(v, depth)
			if err != nil {
				return field{}, err
			}

			f.members = fields

			for _, m := range fields {
				if m.name == "type" {
					f.tag = m.tag
				}
			}
		case "array", "nullable":
			member, err := compileField(v, depth+1)
			if err != nil {
				return field{}, err
			}

			f.members = []field{member}
		case "choice", "variants":
			list, ok := v.([]any)
			if !ok || len(list) == 0 {
				return field{}, malformed
			}

			for _, item := range list {
				tag, ok := item.(string)
				if kind == "choice" {
					m, err := compileField(item, depth+1)
					if err != nil || m.tag == "" {
						return field{}, malformed
					}

					tag, ok = m.tag, true
					f.members = append(f.members, m)
				}

				if !ok {
					return field{}, malformed
				}

				f.variants = append(f.variants, tag)
			}
		default:
			return field{}, malformed
		}

		return f, nil
	}

	return field{}, malformed
}

func (f field) read(r *contract.BinaryReader, budget *int) any {
	*budget -= 1 + len(f.name)
	if *budget < 0 || r.Err != nil {
		r.Err = malformed
		return nil
	}

	switch f.kind {
	case "uint":
		return r.Uint()
	case "boolean":
		return r.Bool()
	case "string":
		s := r.String()
		*budget -= len(s)
		return s
	case "float":
		if b := r.Take(8); b != nil {
			return math.Float64frombits(order.Uint64(b))
		}
	case "literal":
		*budget -= len(f.tag)
		return f.tag
	case "object":
		data := make(map[string]any, len(f.members))

		for _, m := range f.members {
			data[m.name] = m.read(r, budget)
		}

		return data
	case "nullable":
		if r.Bool() {
			return f.members[0].read(r, budget)
		}

		return nil
	case "array":
		n := r.Count()
		if n > *budget {
			break
		}

		items := make([]any, n)

		for i := range items {
			items[i] = f.members[0].read(r, budget)
			if r.Err != nil {
				return nil
			}
		}

		return items
	case "variants", "choice":
		id := r.Uint()
		if uint64(id) >= uint64(len(f.variants)) {
			break
		}

		if f.kind == "choice" {
			return f.members[id].read(r, budget)
		}

		*budget -= len(f.variants[id])
		return f.variants[id]
	}

	r.Err = malformed
	return nil
}

func (f field) write(out []byte, v any) ([]byte, error) {
	switch f.kind {
	case "uint":
		if n, ok := v.(float64); ok && n >= 0 && n <= math.MaxUint32 && math.Trunc(n) == n {
			return binary.AppendUvarint(out, uint64(n)), nil
		}
	case "float":
		if n, ok := v.(float64); ok {
			return order.AppendUint64(out, math.Float64bits(n)), nil
		}
	case "string":
		if s, ok := v.(string); ok {
			return append(binary.AppendUvarint(out, uint64(len(s))), s...), nil
		}
	case "boolean":
		if b, ok := v.(bool); ok {
			if b {
				return append(out, 1), nil
			}

			return append(out, 0), nil
		}
	case "literal":
		if v == f.tag {
			return out, nil
		}
	case "nullable":
		if v == nil {
			return append(out, 0), nil
		}

		return f.members[0].write(append(out, 1), v)
	case "array":
		items, ok := v.([]any)
		if !ok {
			break
		}

		out = binary.AppendUvarint(out, uint64(len(items)))

		for _, item := range items {
			var err error
			out, err = f.members[0].write(out, item)
			if err != nil {
				return nil, err
			}
		}

		return out, nil
	case "object":
		obj, ok := v.(map[string]any)
		if !ok || len(obj) != len(f.members) {
			break
		}

		for _, m := range f.members {
			value, ok := obj[m.name]
			if !ok {
				return nil, malformed
			}

			var err error
			out, err = m.write(out, value)
			if err != nil {
				return nil, err
			}
		}

		return out, nil
	case "variants", "choice":
		tag, ok := v.(string)
		if f.kind == "choice" {
			obj, _ := v.(map[string]any)
			tag, ok = obj["type"].(string)
		}

		index := slices.Index(f.variants, tag)
		if !ok || index < 0 {
			break
		}

		out = binary.AppendUvarint(out, uint64(index))
		if f.kind == "choice" {
			return f.members[index].write(out, v)
		}

		return out, nil
	}
	return nil, malformed
}
