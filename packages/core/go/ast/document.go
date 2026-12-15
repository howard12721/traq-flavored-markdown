package ast

import (
	"bytes"
	"encoding/json"
	"fmt"
	"iter"
	"reflect"
)

// Empty objects and single-string payloads can stay in their decoded form.
type scalar struct{ key, value string }

type payloadData struct {
	raw    json.RawMessage
	simple *scalar
}

func (d payloadData) json() json.RawMessage {
	if d.simple == nil {
		return bytes.Clone(d.raw)
	}
	if d.simple.key == "" {
		return json.RawMessage("{}")
	}

	raw, _ := json.Marshal(map[string]string{d.simple.key: d.simple.value})
	return raw
}

func (d payloadData) decode(output Payload) error {
	if d.simple != nil {
		if dst, ok := output.(interface{ DecodeScalar(key, value string) bool }); ok {
			if !dst.DecodeScalar(d.simple.key, d.simple.value) {
				return malformed
			}
			return nil
		}
	}
	return json.Unmarshal(d.json(), output)
}

// Document owns a validated preorder table. Use ToMutable to edit it.
// The zero value is not a validated document.
type Document struct {
	source  string
	records []record
	layout  *Layout
	frame   string
	factory func(string) Payload
}

// Node is a read-only view into an owned document. Payload decoding produces a
// detached value so callers cannot mutate the document through nested payloads.
type Node struct {
	doc *Document
	id  int
}

type record struct {
	parent, end int
	kind        string
	span        Span
	data        payloadData
	payloadType reflect.Type
}

func (n Node) record() record {
	if n.doc == nil {
		return record{}
	}

	return n.doc.records[n.id]
}

// ID is the preorder index shared with syntax records.
func (n Node) ID() int { return n.id }

// SubtreeEnd is the exclusive preorder bound of this subtree.
func (n Node) SubtreeEnd() int { return n.record().end }

func (n Node) Parent() (Node, bool) { return n.doc.NodeAt(n.record().parent) }

func (n Node) NextSibling() (Node, bool) {
	next, ok := n.doc.NodeAt(n.SubtreeEnd())
	if !ok || next.record().parent != n.record().parent {
		return Node{}, false
	}

	return next, true
}

func (d *Document) NodeCount() int {
	if d == nil {
		return 0
	}

	return len(d.records)
}

func (d *Document) NodeAt(id int) (Node, bool) {
	if id < 0 || id >= d.NodeCount() {
		return Node{}, false
	}

	return Node{d, id}, true
}

func (d *Document) Nodes() iter.Seq[Node] {
	return func(yield func(Node) bool) {
		for i := 0; i < d.NodeCount(); i++ {
			if !yield(Node{d, i}) {
				return
			}
		}
	}
}

func (d *Document) rangeNodes(start, end int) []Node {
	var nodes []Node

	for id := start; id < end; id = d.records[id].end {
		nodes = append(nodes, Node{d, id})
	}

	return nodes
}

// Kind returns the canonical wire kind.
func (n Node) Kind() string { return n.record().kind }

// Span returns the node's source byte range.
func (n Node) Span() Span { return n.record().span }

// Children returns a copy of the child list.
func (n Node) Children() []Node { return n.doc.rangeNodes(n.id+1, n.SubtreeEnd()) }

// PayloadJSON returns a copy of the wire payload.
func (n Node) PayloadJSON() []byte { return n.record().data.json() }

// DecodePayload decodes a detached value of the node's registered payload type.
func (n Node) DecodePayload(output Payload) error {
	if n.record().payloadType == nil || reflect.TypeOf(output) != n.record().payloadType {
		return invalid("$.data", "payload type does not match "+n.record().kind)
	}

	if nilValue(reflect.ValueOf(output)) {
		return invalid("$.data", "payload output is nil")
	}

	return n.record().data.decode(output)
}

func (d *Document) Source() string {
	if d == nil {
		return ""
	}

	return d.source
}

func (d *Document) Children() []Node {
	if d == nil {
		return nil
	}

	return d.rangeNodes(0, len(d.records))
}

func (d *Document) JSON() []byte {
	if d == nil {
		return nil
	}

	raw, _ := json.Marshal(struct {
		Source   string `json:"source"`
		Children []Node `json:"children"`
	}{d.source, append([]Node{}, d.Children()...)})
	return raw
}

func (d *Document) IsValid() bool { return d != nil && d.records != nil }

func (d *Document) MarshalJSON() ([]byte, error) {
	if !d.IsValid() {
		return nil, invalid("$", "document is required")
	}

	return d.JSON(), nil
}

// ToMutable explicitly creates an independent editing draft using its schema.
func (d *Document) ToMutable() (*MutableDocument, error) {
	if !d.IsValid() {
		return nil, invalid("$", "document is required")
	}

	children, err := mutableNodes(d.Children(), d.factory, "$.children")
	if err != nil {
		return nil, err
	}

	return &MutableDocument{Source: d.source, Children: children}, nil
}

// DecodeDocument imports a JSON document into preorder storage.
func DecodeDocument(raw []byte, factory func(string) Payload) (*Document, error) {
	return decodeOwnedDocument(raw, factory)
}

func (n Node) MarshalJSON() ([]byte, error) {
	return json.Marshal(struct {
		Kind     string          `json:"kind"`
		Span     Span            `json:"span"`
		Data     json.RawMessage `json:"data"`
		Children []Node          `json:"children,omitempty"`
	}{n.Kind(), n.Span(), n.PayloadJSON(), n.Children()})
}

func mutableNodes(nodes []Node, factory func(string) Payload, path string) ([]MutableNode, error) {
	result := make([]MutableNode, len(nodes))

	for i, node := range nodes {
		at := fmt.Sprintf("%s[%d]", path, i)
		payload := factory(node.Kind())
		if payload == nil {
			return nil, invalid(at+".kind", "unsupported node: "+node.Kind())
		}

		if err := node.DecodePayload(payload); err != nil {
			return nil, invalid(at+".data", err.Error())
		}

		children, err := mutableNodes(node.Children(), factory, at+".children")
		if err != nil {
			return nil, err
		}

		result[i] = MutableNode{Kind: node.Kind(), Span: node.Span(), Data: payload, Children: children}
		if err := validateStructure(&result[i], at); err != nil {
			return nil, err
		}
	}

	return result, nil
}
