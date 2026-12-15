package markdown

import (
	"iter"

	"github.com/traPtitech/traq-flavored-markdown/packages/core/go/ast"
	"github.com/traPtitech/traq-flavored-markdown/packages/core/go/binding"
)

type MutableDocument = ast.MutableDocument
type MutableNode = ast.MutableNode
type Span = ast.Span
type Payload = ast.Payload
type ValidationError = ast.ValidationError
type SourceEdit = ast.SourceEdit

// PayloadFactory constructs the caller's typed payload for a wire node kind.
type PayloadFactory func(kind string) Payload

// CombinePayloadFactories finds a node kind in the caller's selected plugins.
func CombinePayloadFactories(factories ...PayloadFactory) PayloadFactory {
	selected := append([]PayloadFactory(nil), factories...)
	return func(kind string) Payload {
		for _, factory := range selected {
			if factory != nil {
				if payload := factory(kind); payload != nil {
					return payload
				}
			}
		}

		return nil
	}
}

// DecodeDocument validates and owns a JSON document using the selected payloads.
func DecodeDocument(raw []byte, payloads PayloadFactory) (*Document, error) {
	document, err := ast.DecodeDocument(raw, payloads)
	return (*Document)(document), binding.DocumentError(err)
}

// NewDocument validates and snapshots a draft using the selected payloads.
func NewDocument(document *MutableDocument, payloads PayloadFactory) (*Document, error) {
	result, err := ast.NewDocument(document, payloads)
	return (*Document)(result), binding.DocumentError(err)
}

// Document owns a validated AST. Use ToMutable to create a draft for editing.
type Document ast.Document

// Node is a read-only node in a validated document.
type Node ast.Node

// Kind returns the canonical wire kind.
func (n Node) Kind() string { return ast.Node(n).Kind() }

// Span returns the node's source byte range.
func (n Node) Span() Span { return ast.Node(n).Span() }

// Children returns the child nodes.
func (n Node) Children() []Node { return sdkNodes(ast.Node(n).Children()) }

// PayloadJSON returns an independent copy of the wire payload.
func (n Node) PayloadJSON() []byte { return ast.Node(n).PayloadJSON() }

// DecodePayload decodes a detached value of the node's registered payload type.
func (n Node) DecodePayload(output Payload) error {
	return binding.DocumentError(ast.Node(n).DecodePayload(output))
}

func sdkNodes(nodes []ast.Node) []Node {
	if nodes == nil {
		return nil
	}

	result := make([]Node, len(nodes))

	for i, node := range nodes {
		result[i] = Node(node)
	}

	return result
}

// Source returns the original Markdown.
func (d *Document) Source() string { return (*ast.Document)(d).Source() }

// Children returns the top-level nodes.
func (d *Document) Children() []Node { return sdkNodes((*ast.Document)(d).Children()) }

// JSON exports a detached JSON representation of the document.
func (d *Document) JSON() []byte { return (*ast.Document)(d).JSON() }

func (d *Document) NodeCount() int { return (*ast.Document)(d).NodeCount() }
func (d *Document) NodeAt(id int) (Node, bool) {
	n, ok := (*ast.Document)(d).NodeAt(id)
	return Node(n), ok
}

func (d *Document) Nodes() iter.Seq[Node] {
	return func(yield func(Node) bool) {
		for n := range (*ast.Document)(d).Nodes() {
			if !yield(Node(n)) {
				return
			}
		}
	}
}

func (n Node) ID() int                   { return ast.Node(n).ID() }
func (n Node) SubtreeEnd() int           { return ast.Node(n).SubtreeEnd() }
func (n Node) Parent() (Node, bool)      { p, ok := ast.Node(n).Parent(); return Node(p), ok }
func (n Node) NextSibling() (Node, bool) { p, ok := ast.Node(n).NextSibling(); return Node(p), ok }

// IsValid reports whether the document owns a checked tree.
func (d *Document) IsValid() bool { return (*ast.Document)(d).IsValid() }

// MarshalJSON encodes the validated document.
func (d *Document) MarshalJSON() ([]byte, error) {
	raw, err := (*ast.Document)(d).MarshalJSON()
	return raw, binding.DocumentError(err)
}

// ToMutable returns a detached editable copy.
func (d *Document) ToMutable() (*MutableDocument, error) {
	draft, err := (*ast.Document)(d).ToMutable()
	return draft, binding.DocumentError(err)
}

// SourceText indexes UTF-8 offsets in the authored Markdown.
type SourceText ast.SourceText

// NewSourceText validates the authored UTF-8 source and prepares byte edits.
func NewSourceText(source string) (SourceText, error) {
	text, err := ast.NewSourceText(source)
	return SourceText(text), binding.DocumentError(err)
}

// String returns the original Markdown.
func (s SourceText) String() string { return ast.SourceText(s).String() }

// Slice returns the text within a UTF-8 byte range.
func (s SourceText) Slice(span Span) (string, error) {
	text, err := ast.SourceText(s).Slice(span)
	return text, binding.DocumentError(err)
}

// Replace applies ordered, disjoint edits to the original source.
func (s SourceText) Replace(edits []SourceEdit) (string, error) {
	text, err := ast.SourceText(s).Replace(edits)
	return text, binding.DocumentError(err)
}
