package traqruntime

import (
	"context"
	"encoding/json"
	"unicode/utf8"

	"github.com/traPtitech/traq-flavored-markdown/packages/core/go/binding"
	"github.com/traPtitech/traq-flavored-markdown/packages/sdk/go"
)

// Runtime binds the traQ processing protocol to an SDK runtime.
type Runtime struct {
	*markdown.Runtime
}

var processingContract = markdown.WasmExtension{Name: processingExtensionName, ID: processingExtensionID}

// NewRuntime loads the given Wasm and registers the traQ processing extension.
func NewRuntime(ctx context.Context, wasm []byte, payloads markdown.PayloadFactory, extensions ...markdown.WasmExtension) (*Runtime, error) {
	extensions = append([]markdown.WasmExtension{ProcessingExtension()}, extensions...)
	runtime, err := markdown.NewRuntime(ctx, wasm, payloads, extensions...)
	if err != nil {
		return nil, err
	}

	return AttachProcessing(runtime), nil
}

// AttachProcessing binds an SDK runtime registered with ProcessingExtension.
func AttachProcessing(runtime *markdown.Runtime) *Runtime {
	return &Runtime{Runtime: runtime}
}

// SupportsProcessing reports whether the Wasm implements the traQ processing contract.
func (r *Runtime) SupportsProcessing() bool {
	return r != nil && r.Runtime.SupportsExtension(processingContract)
}

// Close releases the runtime and all sessions.
func (r *Runtime) Close() error {
	if r == nil {
		return nil
	}

	return r.Runtime.Close()
}

func (r *Runtime) configure(ctx context.Context, operation binding.Operation, options any, origin string) (session *markdown.WasmSession, err error) {
	defer func() { err = binding.WithOperation(err, operation.OperationName()) }()

	if len(origin) > inputBytes {
		return nil, &markdown.Error{Code: markdown.ErrorCodeResourceLimit, Resource: "input_bytes", Message: "input_bytes limit exceeded"}
	}

	if !utf8.ValidString(origin) {
		return nil, &markdown.Error{Code: markdown.ErrorCodeInvalidUTF8, Message: "origin is not valid UTF-8"}
	}

	var runtime *markdown.Runtime
	if r != nil {
		runtime = r.Runtime
	}

	return runtime.OpenExtension(ctx, processingContract, operation, options)
}

func decodeJSON[T any](raw []byte) (result T, err error) {
	err = json.Unmarshal(raw, &result)
	return
}

func project[T any](document *markdown.DocumentBuilder, kind string, options any, decode func([]byte) (T, error), check func(context.Context) error) markdown.ResultRef[T] {
	request := struct {
		Kind    string `json:"kind"`
		Options any    `json:"options,omitempty"`
	}{kind, options}

	return markdown.ProjectWasm(document, processingContract, operationProjectDocument, request, decode, check)
}
