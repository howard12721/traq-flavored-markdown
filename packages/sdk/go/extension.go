package markdown

import (
	"context"
	"slices"

	"github.com/traPtitech/traq-flavored-markdown/packages/core/go/ast"
	"github.com/traPtitech/traq-flavored-markdown/packages/core/go/binding"
)

// WasmExtension describes the exports for a named extension contract.
type WasmExtension struct {
	Name    string
	ID      string
	Exports map[string]binding.Signature
}

// WasmSession owns an independently configured extension instance.
type WasmSession struct {
	layout   *ast.Layout
	instance *binding.Instance
	exports  map[string]struct{}
}

// Negotiation finishes before the runtime shares the registry with parsers.
type negotiatedExtensions map[string]negotiatedExtension

type negotiatedExtension struct {
	id      string
	exports map[string]struct{}
}

func extensionRegistry(extensions []WasmExtension) (map[string]WasmExtension, error) {
	registry := make(map[string]WasmExtension, len(extensions))

	for _, extension := range extensions {
		if _, duplicate := registry[extension.Name]; duplicate || extension.Name == "" || extension.ID == "" {
			return nil, &Error{Code: ErrorCodeInvalidRequest, Message: "invalid or duplicate Wasm extension: " + extension.Name}
		}

		registry[extension.Name] = extension
	}

	return registry, nil
}

func (r *Runtime) selectExtensions(contractID string, advertised map[string]string, requested map[string]WasmExtension) (binding.NegotiatedContract, error) {
	selected := binding.NegotiatedContract{ContractID: contractID, Extensions: make(map[string]binding.Signature)}

	for name, id := range advertised {
		if name == "" || id == "" {
			return binding.NegotiatedContract{}, &Error{Code: ErrorCodeContractMismatch, Message: "invalid Wasm extension metadata"}
		}

		extension, ok := requested[name]
		if !ok || id != extension.ID {
			continue
		}

		exports := make(map[string]struct{}, len(extension.Exports))

		for name, signature := range extension.Exports {
			_, base := abiExports[name]
			_, duplicate := selected.Extensions[name]

			if base || duplicate || !slices.Equal(signature.Results, []string{"i32"}) ||
				slices.ContainsFunc(signature.Params, func(param string) bool { return param != "i32" }) {
				return binding.NegotiatedContract{}, &Error{Code: ErrorCodeContractMismatch, Message: "invalid Wasm export: " + name}
			}

			signature.Params = slices.Clone(signature.Params)
			signature.Results = slices.Clone(signature.Results)
			exports[name] = struct{}{}
			selected.Extensions[name] = signature
		}

		r.extensions[name] = negotiatedExtension{id: id, exports: exports}
	}

	return selected, nil
}

func (extensions negotiatedExtensions) lookup(extension WasmExtension) (negotiatedExtension, bool) {
	registered, ok := extensions[extension.Name]
	return registered, ok && registered.id == extension.ID
}

func (extensions negotiatedExtensions) exportsFor(extension WasmExtension, name string) (map[string]struct{}, error) {
	registered, ok := extensions.lookup(extension)
	if !ok {
		return nil, &Error{Code: ErrorCodeContractMismatch, Message: "Wasm extension is unavailable: " + extension.Name}
	}

	if _, ok := registered.exports[name]; !ok {
		return nil, &Error{Code: ErrorCodeInvalidRequest, Message: "Wasm export is outside the extension contract: " + name}
	}

	return registered.exports, nil
}

// SupportsExtension reports whether the loaded runtime negotiated this extension.
func (r *Runtime) SupportsExtension(extension WasmExtension) bool {
	if r == nil {
		return false
	}

	_, ok := r.extensions.lookup(extension)
	return ok
}

// OpenExtension configures an independent session for a registered extension.
func (r *Runtime) OpenExtension(ctx context.Context, extension WasmExtension, operation binding.Operation, options any) (session *WasmSession, err error) {
	defer func() { err = binding.WithOperation(err, operation.OperationName()) }()

	if r.binding() == nil {
		return nil, &Error{Code: ErrorCodeDisposed, Message: "Wasm runtime is closed"}
	}

	exports, err := r.extensions.exportsFor(extension, operation.Export)
	if err != nil {
		return nil, err
	}

	instance, err := r.configure(ctx, operation, options)
	if err != nil {
		return nil, err
	}

	return &WasmSession{layout: r.layout, instance: instance, exports: exports}, nil
}

// Close releases the extension session.
func (s *WasmSession) Close() error {
	if s == nil {
		return nil
	}

	return s.instance.Close()
}

// CheckOpen reports whether the session can accept another call.
func (s *WasmSession) CheckOpen(ctx context.Context) error {
	var instance *binding.Instance
	if s != nil {
		instance = s.instance
	}

	return instance.CheckOpen(ctx)
}

// CallExtension invokes a session operation and decodes its result.
func CallExtension[T any](ctx context.Context, s *WasmSession, operation binding.Operation, request string, decode func([]byte) (T, error), params ...uint64) (result T, err error) {
	var instance *binding.Instance
	if s != nil {
		if _, ok := s.exports[operation.Export]; !ok {
			return result, &Error{Code: ErrorCodeInvalidRequest, Operation: operation.OperationName(), Message: "operation export is outside the session contract"}
		}

		instance = s.instance
	}

	return binding.CallDecoded(ctx, instance, operation, request, decode, params...)
}

// CallDocument invokes a document consumer with the session's negotiated layout.
func CallDocument[T any](ctx context.Context, s *WasmSession, operation binding.Operation, document *Document, decode func([]byte) (T, error), params ...uint64) (result T, err error) {
	if s == nil {
		return result, &Error{Code: ErrorCodeDisposed, Operation: operation.OperationName(), Message: "Wasm session is closed"}
	}

	request, err := s.layout.Encode((*ast.Document)(document))
	if err != nil {
		return result, binding.WithOperation(binding.DocumentError(err), operation.OperationName())
	}

	return CallExtension(ctx, s, operation, request, decode, params...)
}
