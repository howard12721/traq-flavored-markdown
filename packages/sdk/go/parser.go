// Package markdown runs composed Markdown grammars in Wasm.
package markdown

import (
	"context"
	"encoding/json"

	"github.com/traPtitech/traq-flavored-markdown/packages/core/go/ast"
	"github.com/traPtitech/traq-flavored-markdown/packages/core/go/binding"
	"github.com/traPtitech/traq-flavored-markdown/packages/core/go/contract"
)

// Runtime owns the compiled Wasm module and its sessions.
type Runtime struct {
	runtime     *binding.Runtime
	payloads    PayloadFactory
	layout      *ast.Layout
	catalog     json.RawMessage
	sourceBytes int
	extensions  negotiatedExtensions
}

// Parser parses Markdown using a compiled grammar.
type Parser struct {
	instance    *binding.Instance
	payloads    PayloadFactory
	layout      *ast.Layout
	sourceBytes int
	extensions  negotiatedExtensions
}

// NewRuntime compiles a compatible Markdown Wasm artifact.
func NewRuntime(ctx context.Context, wasm []byte, payloads PayloadFactory, extensions ...WasmExtension) (*Runtime, error) {
	if payloads == nil {
		return nil, &Error{Code: ErrorCodeInvalidRequest, Message: "a payload factory is required"}
	}

	requested, err := extensionRegistry(extensions)
	if err != nil {
		return nil, err
	}

	result := &Runtime{payloads: payloads, extensions: make(negotiatedExtensions)}
	runtime, err := binding.NewRuntime(
		ctx,
		wasm,
		binding.Artifact{
			InputBytes:  maxMessageBytes,
			SourceBytes: ast.DefaultLimits().SourceBytes,
			OutputBytes: maxMessageBytes,
			MemoryPages: maxWasmMemoryPages,
			Exports:     abiExports,
			DecodeError: decodeWireError,
			Negotiate: func(raw []byte) (binding.NegotiatedContract, error) {
				return result.negotiate(raw, requested)
			},
		},
	)
	if err != nil {
		return nil, err
	}

	result.runtime = runtime
	return result, nil
}

func (r *Runtime) negotiate(raw []byte, requested map[string]WasmExtension) (binding.NegotiatedContract, error) {
	var metadata struct {
		ContractID string
		ProtocolID string
		Extensions map[string]string
		Catalog    json.RawMessage
		Layout     json.RawMessage
		Limits     struct {
			InputBytes  int
			OutputBytes int
			MemoryBytes int
			Document    ast.Limits
		}
	}

	if json.Unmarshal(raw, &metadata) != nil || metadata.ProtocolID != protocolID {
		return binding.NegotiatedContract{}, &Error{Code: ErrorCodeContractMismatch, Message: "Wasm parser protocol does not match this SDK"}
	}

	limits := metadata.Limits
	document := limits.Document
	if limits.InputBytes <= 0 || limits.OutputBytes <= 0 ||
		limits.MemoryBytes <= 0 || limits.MemoryBytes > maxWasmMemoryPages*wasmPageBytes ||
		limits.MemoryBytes%wasmPageBytes != 0 ||
		document.SourceBytes <= 0 || document.PayloadBytes <= 0 || document.Nodes <= 0 || document.Depth <= 0 {
		return binding.NegotiatedContract{}, &Error{Code: ErrorCodeContractMismatch, Message: "Invalid Wasm limits"}
	}

	if _, err := decodeJSON[GrammarCatalog](metadata.Catalog); err != nil {
		return binding.NegotiatedContract{}, &Error{Code: ErrorCodeContractMismatch, Message: "invalid Wasm grammar catalog", Cause: err}
	}

	selected, err := r.selectExtensions(metadata.ContractID, metadata.Extensions, requested)
	if err != nil {
		return binding.NegotiatedContract{}, err
	}

	layout, err := ast.CompileLayout(metadata.Layout)
	if err != nil {
		return binding.NegotiatedContract{}, &Error{Code: ErrorCodeContractMismatch, Message: "invalid TFM1 layout", Cause: err}
	}

	r.layout = layout
	r.catalog = metadata.Catalog
	r.sourceBytes = min(ast.DefaultLimits().SourceBytes, document.SourceBytes)
	selected.Limits = &binding.MessageLimits{
		InputBytes:  limits.InputBytes,
		SourceBytes: r.sourceBytes,
		OutputBytes: limits.OutputBytes,
	}

	return selected, nil
}

// GetGrammarCatalog returns the registered syntax of this runtime.
func (r *Runtime) GetGrammarCatalog() (GrammarCatalog, error) {
	if r == nil || r.runtime == nil {
		return GrammarCatalog{}, &Error{Code: ErrorCodeDisposed, Message: "Wasm runtime is closed"}
	}

	return decodeJSON[GrammarCatalog](r.catalog)
}

// Close releases the runtime and all sessions.
func (r *Runtime) Close() error {
	return r.binding().Close()
}

func (r *Runtime) binding() *binding.Runtime {
	if r == nil {
		return nil
	}

	return r.runtime
}

// Close releases this parser session.
func (p *Parser) Close() error {
	if p == nil {
		return nil
	}

	return p.instance.Close()
}

// NewParser compiles a grammar source and opens a parser session.
func (r *Runtime) NewParser(ctx context.Context, source GrammarSource) (*Parser, error) {
	instance, err := r.configure(ctx, operationConfigureGrammar, Configuration(source))
	if err != nil {
		return nil, err
	}

	return &Parser{instance: instance, layout: r.layout, payloads: r.payloads, sourceBytes: r.sourceBytes, extensions: r.extensions}, nil
}

// Parse prepares a Markdown document for deferred processing.
func (p *Parser) Parse(source string) *DocumentBuilder {
	return &DocumentBuilder{parser: p, source: source, mode: parseDocumentMode}
}

// ParseInline prepares an inline Markdown document for deferred processing.
func (p *Parser) ParseInline(source string) *DocumentBuilder {
	return &DocumentBuilder{parser: p, source: source, mode: parseInlineMode}
}

const (
	parseDocumentMode uint64 = iota
	parseInlineMode
)

func (p *Parser) parse(ctx context.Context, source string, mode uint64) (*Document, error) {
	var instance *binding.Instance

	if p != nil {
		instance = p.instance

	}

	return binding.CallDecoded(ctx, instance, operationParse, source, func(raw []byte) (*Document, error) {
		reply, err := p.layout.Decode(raw, source, p.payloads)
		if err != nil {
			return nil, err
		}

		if len(reply.Syntax) != 0 || len(reply.Results) != 0 || reply.Document.Source() != source {
			return nil, contract.ErrBinary
		}

		return (*Document)(reply.Document), nil
	}, mode)
}
