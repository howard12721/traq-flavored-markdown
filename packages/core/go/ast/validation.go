package ast

import (
	"encoding/json"
	"errors"
	"fmt"
	"reflect"

	"github.com/traPtitech/traq-flavored-markdown/packages/core/go/contract"
)

// NewDocument snapshots a mutable tree before any consumer can observe it.
func NewDocument(document *MutableDocument, factory func(string) Payload) (*Document, error) {
	if document == nil {
		return nil, invalid("$", "document is required")
	}

	if err := ValidateSource(document.Source); err != nil {
		return nil, err
	}

	state := decoder{records: []record{}, source: document.Source, factory: factory}
	seen := make(map[*MutableNode]bool)
	payloadPointers := make(map[uintptr]bool)
	remaining := maxJSONBytes
	var walk func([]MutableNode, int, Span, int, string) ([]nodeShape, error)

	walk = func(nodes []MutableNode, parentID int, parent Span, depth int, path string) ([]nodeShape, error) {
		if err := state.count(len(nodes), depth, path); err != nil {
			return nil, err
		}

		shapes := make([]nodeShape, len(nodes))
		end := parent.Start

		for i := range nodes {
			node := nodes[i]
			at := fmt.Sprintf("%s[%d]", path, i)

			if seen[&nodes[i]] {
				return nil, invalid(at, "document must be a tree")
			}

			seen[&nodes[i]] = true

			if err := state.span(node.Span, parent, end, at); err != nil {
				return nil, err
			}

			end = node.Span.End

			if node.Data == nil || nilValue(reflect.ValueOf(node.Data)) {
				return nil, invalid(at+".data", "data is required")
			}

			if err := validStrings(reflect.ValueOf(node.Data), payloadPointers, 0, &state.payloadBytes); err != nil {
				var typed *ValidationError
				if errors.As(err, &typed) {
					withPath := *typed
					withPath.Path = at + ".data"
					return nil, &withPath
				}

				return nil, invalid(at+".data", err.Error())
			}

			raw, err := json.Marshal(node.Data)
			if err != nil {
				return nil, invalid(at+".data", err.Error())
			}

			remaining -= len(raw)
			if remaining < 0 {
				return nil, limit(at+".data", "payload_bytes")
			}

			if string(raw) == "null" || contract.ValidateJSON(raw) != nil {
				return nil, invalid(at+".data", "invalid payload")
			}

			id := len(state.records)
			payload, err := state.push(parentID, node.Kind, node.Span, payloadData{raw: raw}, at)
			if err != nil {
				return nil, err
			}

			children, err := walk(node.Children, id, node.Span, depth+1, at+".children")
			if err != nil {
				return nil, err
			}

			shapes[i], err = state.close(id, payload, children, at)
			if err != nil {
				return nil, err
			}
		}

		return shapes, nil
	}

	if _, err := walk(document.Children, -1, Span{End: uint32(len(state.source))}, 1, "$.children"); err != nil {
		return nil, err
	}

	return &Document{source: state.source, records: state.records, factory: factory}, nil
}
