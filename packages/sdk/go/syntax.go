package markdown

import (
	"context"
	"fmt"

	"github.com/traPtitech/traq-flavored-markdown/packages/core/go/ast"
	"github.com/traPtitech/traq-flavored-markdown/packages/core/go/binding"
	"github.com/traPtitech/traq-flavored-markdown/packages/core/go/contract"
)

// ParsedSyntax contains the document and its source facts in AST preorder.
type ParsedSyntax struct {
	Document *Document
	Syntax   SyntaxRecords
}

// ParseWithSyntax parses Markdown and collects source facts.
func (p *Parser) ParseWithSyntax(ctx context.Context, source string) (*ParsedSyntax, error) {
	return p.parseWithSyntax(ctx, source, parseDocumentMode)
}

// ParseInlineWithSyntax parses inline Markdown and collects source facts.
func (p *Parser) ParseInlineWithSyntax(ctx context.Context, source string) (*ParsedSyntax, error) {
	return p.parseWithSyntax(ctx, source, parseInlineMode)
}

func (p *Parser) parseWithSyntax(ctx context.Context, source string, mode uint64) (*ParsedSyntax, error) {
	var instance *binding.Instance

	if p != nil {
		instance = p.instance

	}

	return binding.CallDecoded(ctx, instance, operationParseWithSyntax, source, func(raw []byte) (*ParsedSyntax, error) {
		reply, err := p.layout.Decode(raw, source, p.payloads)
		if err != nil {
			return nil, err
		}

		if len(reply.Results) != 0 || reply.Document.Source() != source {
			return nil, contract.ErrBinary
		}

		document := (*Document)(reply.Document)
		syntax, err := readSyntax(reply.Syntax, document.NodeCount())
		if err != nil {
			return nil, err
		}

		if err := validateSyntax(document, syntax); err != nil {
			return nil, err
		}

		return &ParsedSyntax{document, syntax}, nil
	}, mode)
}

func readSyntax(raw []byte, count int) (SyntaxRecords, error) {
	r := contract.BinaryReader{Data: raw}
	spans := func() []SyntaxSpan {
		out := make([]SyntaxSpan, r.Count())

		for i := range out {
			out[i] = SyntaxSpan{Start: r.Uint(), End: r.Uint()}
		}

		return out
	}

	kinds := []SyntaxMarkerKind{SyntaxMarkerKindOpen, SyntaxMarkerKindClose, SyntaxMarkerKindPrefix, SyntaxMarkerKindInfo, SyntaxMarkerKindSeparator, SyntaxMarkerKindDefinition}
	markers := func() []SyntaxMarker {
		out := make([]SyntaxMarker, r.Count())

		for i := range out {
			index := int(r.Byte())
			if index >= len(kinds) || r.Err != nil {
				r.Err = contract.ErrBinary
				return nil
			}

			marker := SyntaxMarker{Kind: kinds[index], Spans: spans()}
			if marker.Kind == SyntaxMarkerKindPrefix {
				marker.Columns = contract.NullableField[uint32]{Present: true, Value: new(r.Uint())}
				marker.Text = contract.NullableField[string]{Present: true, Value: new(r.String())}
			}

			out[i] = marker
		}

		return out
	}

	nodes := make([]*SourceSyntax, count)

	for i := range nodes {
		if r.Bool() {
			nodes[i] = &SourceSyntax{Content: spans(), Markers: markers()}
		}
	}

	syntax := SyntaxRecords{Nodes: nodes, Detached: markers()}
	return syntax, r.Finish()
}

func validateSyntax(document *Document, syntax SyntaxRecords) error {
	if len(syntax.Nodes) != document.NodeCount() {
		return fmt.Errorf("syntax record count differs from AST node count")
	}

	source, err := ast.NewSourceText(document.Source())
	if err != nil {
		return err
	}

	checkSpans := func(spans []SyntaxSpan) error {
		for _, span := range spans {
			if _, err := source.Slice(ast.Span{Start: span.Start, End: span.End}); err != nil {
				return err
			}
		}

		return nil
	}

	checkMarkers := func(markers []SyntaxMarker) error {
		for _, marker := range markers {
			columns := marker.Columns.Value
			text := marker.Text.Value
			if marker.Kind == SyntaxMarkerKindPrefix && (columns == nil || text == nil) {
				return fmt.Errorf("prefix marker is missing columns or text")
			}

			maxBytes := len(source.String()) * 4
			if (columns != nil && *columns > uint32(maxBytes+4)) || (text != nil && len(*text) > maxBytes) {
				return fmt.Errorf("syntax marker exceeds source limits")
			}

			if err := checkSpans(marker.Spans); err != nil {
				return err
			}
		}

		return nil
	}

	for _, node := range syntax.Nodes {
		if node == nil {
			continue
		}

		if err := checkSpans(node.Content); err != nil {
			return err
		}

		if err := checkMarkers(node.Markers); err != nil {
			return err
		}
	}

	return checkMarkers(syntax.Detached)
}
