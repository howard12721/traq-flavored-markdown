// Package binding implements the generated Markdown Wasm ABI, independent of presets.
package binding

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"math"
	"sync"
	"unicode/utf8"

	"github.com/tetratelabs/wazero"
	"github.com/tetratelabs/wazero/api"
	"github.com/traPtitech/traq-flavored-markdown/packages/core/go/contract"
)

type Operation struct {
	Name          string
	Export        string
	Input         string
	Params        []string
	Result        string
	Configuration bool
}

// OperationName returns the SDK name used for diagnostics.
func (o Operation) OperationName() string {
	if o.Name != "" {
		return o.Name
	}

	return o.Export
}

type Signature struct {
	Params  []string
	Results []string
}

type Artifact struct {
	ContractID  string
	InputBytes  int
	SourceBytes int
	OutputBytes int
	MemoryPages uint32
	Exports     map[string]Signature
	DecodeError func(json.RawMessage) (*Error, error)
	Negotiate   func([]byte) (NegotiatedContract, error)
}

type NegotiatedContract struct {
	ContractID string
	Extensions map[string]Signature
	Limits     *MessageLimits
}

type MessageLimits struct {
	InputBytes  int
	SourceBytes int
	OutputBytes int
}

type Runtime struct {
	runtime  wazero.Runtime
	compiled wazero.CompiledModule
	artifact Artifact
	mu       sync.RWMutex
	closed   bool
}

// Instance serializes execution and validation. Canceled executions can be retried.
type Instance struct {
	runtime   *Runtime
	configure Operation
	config    string
	module    api.Module
	gate      chan struct{}
	closed    bool
}

func NewRuntime(ctx context.Context, wasm []byte, artifact Artifact) (result *Runtime, err error) {
	defer func() { err = WithOperation(err, "") }()

	if err := ctx.Err(); err != nil {
		return nil, err
	}

	if (artifact.ContractID == "" && artifact.Negotiate == nil) || artifact.InputBytes <= 0 || artifact.OutputBytes <= 0 || artifact.MemoryPages == 0 || len(artifact.Exports) == 0 {
		return nil, failure(ErrorCodeContractMismatch, "incomplete artifact descriptor")
	}

	rt := wazero.NewRuntimeWithConfig(ctx, wazero.NewRuntimeConfig().WithMemoryLimitPages(artifact.MemoryPages).WithCloseOnContextDone(true))
	compiled, err := rt.CompileModule(ctx, wasm)
	if err != nil {
		if ctx.Err() != nil {
			err = ctx.Err()
		}

		return nil, withCloseError(err, rt.Close(context.Background()))
	}

	if err := validateExports(compiled, artifact.Exports); err != nil {
		return nil, withCloseError(err, rt.Close(context.Background()))
	}

	if artifact.Negotiate != nil {
		metadata, err := readMetadata(ctx, rt, compiled, artifact.OutputBytes)
		if err != nil {
			return nil, withCloseError(err, rt.Close(context.Background()))
		}

		selected, err := artifact.Negotiate(metadata)
		if err != nil {
			return nil, withCloseError(err, rt.Close(context.Background()))
		}

		if selected.ContractID == "" {
			return nil, withCloseError(failure(ErrorCodeContractMismatch, "missing runtime contract ID"), rt.Close(context.Background()))
		}

		if limits := selected.Limits; limits != nil {
			if limits.InputBytes <= 0 || limits.SourceBytes <= 0 || limits.OutputBytes <= 0 {
				return nil, withCloseError(failure(ErrorCodeContractMismatch, "invalid runtime message limits"), rt.Close(context.Background()))
			}

			artifact.InputBytes = min(artifact.InputBytes, limits.InputBytes)
			artifact.OutputBytes = min(artifact.OutputBytes, limits.OutputBytes)
			if artifact.SourceBytes <= 0 {
				artifact.SourceBytes = limits.SourceBytes
			} else {
				artifact.SourceBytes = min(artifact.SourceBytes, limits.SourceBytes)
			}
		}

		if err := validateExports(compiled, selected.Extensions); err != nil {
			return nil, withCloseError(err, rt.Close(context.Background()))
		}

		exports := make(map[string]Signature, len(artifact.Exports)+len(selected.Extensions))

		for name, signature := range artifact.Exports {
			exports[name] = signature
		}

		for name, signature := range selected.Extensions {
			exports[name] = signature
		}

		artifact.ContractID = selected.ContractID
		artifact.Exports = exports
		artifact.Negotiate = nil
	}

	return &Runtime{runtime: rt, compiled: compiled, artifact: artifact}, nil
}

func readMetadata(ctx context.Context, rt wazero.Runtime, compiled wazero.CompiledModule, limit int) (_ []byte, err error) {
	module, err := rt.InstantiateModule(ctx, compiled, wazero.NewModuleConfig().WithName(""))
	if err != nil {
		return nil, err
	}

	defer func() { err = withCloseError(err, module.Close(context.Background())) }()

	probe := &Instance{module: module}
	pointer, err := probe.invoke(ctx, "contract_ptr")
	if err != nil {
		return nil, err
	}

	length, err := probe.invoke(ctx, "contract_len")
	if err != nil {
		return nil, err
	}

	if length == 0 || uint64(length) > uint64(limit) {
		return nil, failure(ErrorCodeContractMismatch, "invalid Wasm contract length")
	}

	raw, ok := module.Memory().Read(pointer, length)
	if !ok || contract.ValidateJSON(raw) != nil {
		return nil, failure(ErrorCodeContractMismatch, "invalid Wasm contract")
	}

	return bytes.Clone(raw), nil
}

func validateExports(compiled wazero.CompiledModule, signatures map[string]Signature) error {
	if compiled.ExportedMemories()["memory"] == nil {
		return failure(ErrorCodeContractMismatch, "missing Wasm memory")
	}

	for name, signature := range signatures {
		function := compiled.ExportedFunctions()[name]
		if function == nil || !matches(function.ParamTypes(), signature.Params) || !matches(function.ResultTypes(), signature.Results) {
			return failure(ErrorCodeContractMismatch, "invalid Wasm export signature: "+name)
		}
	}

	return nil
}

func matches(actual []api.ValueType, expected []string) bool {
	if len(actual) != len(expected) {
		return false
	}

	for i, value := range expected {
		if value != "i32" || actual[i] != api.ValueTypeI32 {
			return false
		}
	}

	return true
}

// Close waits for active calls and releases all modules and compiled code.
func (r *Runtime) Close() error {
	if r == nil || r.runtime == nil {
		return nil
	}

	r.mu.Lock()
	defer r.mu.Unlock()

	if r.closed {
		return nil
	}

	r.closed = true
	return r.runtime.Close(context.Background())
}

// NewInstance creates and configures an execution session.
func (r *Runtime) NewInstance(ctx context.Context, operation Operation, config string) (result *Instance, err error) {
	defer func() { err = WithOperation(err, operation.OperationName()) }()

	if r == nil || r.runtime == nil {
		return nil, failure(ErrorCodeDisposed, "Wasm runtime is closed")
	}

	r.mu.RLock()
	defer r.mu.RUnlock()

	if r.closed {
		return nil, failure(ErrorCodeDisposed, "Wasm runtime is closed")
	}

	if err := ctx.Err(); err != nil {
		return nil, err
	}

	if !operation.Configuration {
		return nil, failure("invalid_request", "instance requires a configuration operation")
	}

	instance := &Instance{runtime: r, configure: operation, config: config, gate: make(chan struct{}, 1)}
	if err := instance.open(ctx); err != nil {
		return nil, err
	}

	return instance, nil
}

func (i *Instance) open(ctx context.Context) error {
	r := i.runtime
	module, err := r.runtime.InstantiateModule(ctx, r.compiled, wazero.NewModuleConfig().WithName(""))
	if err != nil {
		if ctx.Err() != nil {
			return ctx.Err()
		}

		return err
	}

	i.module = module

	if _, err := i.call(ctx, i.configure, i.config); err != nil {
		return withCloseError(err, i.closeModule())
	}

	return nil
}

// Close waits for the current call and releases this session.
func (i *Instance) Close() error {
	if i == nil || i.gate == nil {
		return nil
	}

	i.gate <- struct{}{}
	defer func() { <-i.gate }()

	if i.runtime != nil {
		i.runtime.mu.RLock()
		defer i.runtime.mu.RUnlock()
	}

	i.closed = true
	return i.closeModule()
}

func (i *Instance) closeModule() error {
	if i.module == nil {
		return nil
	}

	module := i.module
	i.module = nil
	return module.Close(context.Background())
}

// Call executes an operation and returns its validated reply envelope's success value.
func (i *Instance) Call(ctx context.Context, operation Operation, input string, args ...uint64) (json.RawMessage, error) {
	return CallDecoded(ctx, i, operation, input, func(raw []byte) (json.RawMessage, error) {
		return raw, nil
	}, args...)
}

// CallDecoded validates the success value before another request can enter the session.
func CallDecoded[T any](ctx context.Context, i *Instance, operation Operation, input string, decode func([]byte) (T, error), args ...uint64) (result T, err error) {
	defer func() { err = WithOperation(err, operation.OperationName()) }()

	if err := i.lockOpen(ctx); err != nil {
		return result, err
	}

	defer i.unlock()

	// Wazero interrupts a canceled execution by closing the module. Keep the
	// configuration so the next request can start with fresh Wasm state.
	if i.module == nil {
		if err := i.open(ctx); err != nil {
			return result, i.poison(err)
		}
	}

	raw, err := i.call(ctx, operation, input, args...)
	if err != nil {
		return result, err
	}

	result, err = decode(raw)
	if err != nil {
		var zero T
		return zero, i.poison(causedFailure(ErrorCodeTransportError, err))
	}

	return result, nil
}

// CheckOpen reports whether the session can accept another call.
func (i *Instance) CheckOpen(ctx context.Context) error {
	if err := i.lockOpen(ctx); err != nil {
		return err
	}

	i.unlock()
	return nil
}

func (i *Instance) lockOpen(ctx context.Context) (err error) {
	if i == nil || i.gate == nil {
		return failure(ErrorCodeDisposed, "Wasm instance is closed")
	}

	select {
	case i.gate <- struct{}{}:
	case <-ctx.Done():
		return ctx.Err()
	}

	defer func() {
		if err != nil {
			<-i.gate
		}
	}()

	if err := ctx.Err(); err != nil {
		return err
	}

	if i.closed || i.runtime == nil {
		return failure(ErrorCodeDisposed, "Wasm instance is closed")
	}

	r := i.runtime
	r.mu.RLock()
	if r.closed {
		r.mu.RUnlock()
		return failure(ErrorCodeDisposed, "Wasm runtime is closed")
	}

	return nil
}

func (i *Instance) unlock() {
	i.runtime.mu.RUnlock()
	<-i.gate
}

func withCloseError(err, closeErr error) error {
	if closeErr == nil {
		return err
	}

	return errors.Join(err, closeErr)
}

func (i *Instance) poison(err error) error {
	err = withCloseError(err, i.closeModule())

	if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
		return err
	}

	i.closed = true

	var typed *Error
	if errors.As(err, &typed) {
		return err
	}

	return causedFailure(ErrorCodeTransportError, err)
}

func (i *Instance) call(ctx context.Context, operation Operation, input string, args ...uint64) (json.RawMessage, error) {
	if i.module.IsClosed() {
		return nil, failure(ErrorCodeDisposed, "Wasm instance is closed")
	}

	if len(args) != len(operation.Params) {
		return nil, failure("invalid_request", "wrong operation argument count")
	}

	artifact := i.runtime.artifact
	signature, ok := artifact.Exports[operation.Export]
	if !ok || len(signature.Params) != len(args) {
		return nil, failure("invalid_request", "unsupported operation")
	}

	for _, arg := range args {
		if arg > math.MaxUint32 {
			return nil, failure("invalid_request", "operation argument is outside i32")
		}
	}

	limit, resourceName := artifact.InputBytes, "input_bytes"
	if operation.Input == "text" && !operation.Configuration && artifact.SourceBytes > 0 && artifact.SourceBytes <= limit {
		limit, resourceName = artifact.SourceBytes, "source_bytes"
	}

	if len(input) > limit {
		return nil, resource(resourceName)
	}

	if operation.Input != "document" && !utf8.ValidString(input) {
		return nil, failure("invalid_utf8", "input is not valid UTF-8")
	}

	pointer, err := i.invoke(ctx, "input_ptr", uint64(len(input)))
	if err != nil {
		return nil, i.poison(err)
	}

	if pointer == 0 {
		return nil, i.poison(failure(ErrorCodeTransportError, "Wasm rejected bounded input allocation"))
	}

	if !i.module.Memory().Write(pointer, []byte(input)) {
		return nil, i.poison(failure(ErrorCodeTransportError, "invalid Wasm input range"))
	}

	length, err := i.invoke(ctx, operation.Export, args...)
	if err != nil {
		return nil, i.poison(err)
	}

	if length == 0 || uint64(length) > uint64(artifact.OutputBytes) {
		return nil, i.poison(failure(ErrorCodeTransportError, "invalid Wasm output length"))
	}

	pointer, err = i.invoke(ctx, "output_ptr")
	if err != nil {
		return nil, i.poison(err)
	}

	output, ok := i.module.Memory().Read(pointer, length)
	if !ok {
		return nil, i.poison(failure(ErrorCodeTransportError, "invalid Wasm output range"))
	}

	result, err := decodeReply(output, operation, artifact.ContractID, artifact.DecodeError)
	var typed *Error
	if err != nil && (!errors.As(err, &typed) || typed.Code == ErrorCodeTransportError || typed.Code == ErrorCodeContractMismatch) {
		return nil, i.poison(err)
	}

	return result, err
}

func (i *Instance) invoke(ctx context.Context, name string, args ...uint64) (uint32, error) {
	function := i.module.ExportedFunction(name)
	if function == nil {
		return 0, failure(ErrorCodeTransportError, "missing Wasm export: "+name)
	}

	values, err := function.Call(ctx, args...)
	if err != nil {
		if ctx.Err() != nil {
			return 0, ctx.Err()
		}

		return 0, err
	}

	if len(values) != 1 || values[0] > math.MaxUint32 {
		return 0, failure(ErrorCodeTransportError, "invalid Wasm result: "+name)
	}

	return uint32(values[0]), nil
}

func decodeReply(output []byte, operation Operation, contractID string, decodeError func(json.RawMessage) (*Error, error)) (json.RawMessage, error) {
	malformed := func() (json.RawMessage, error) { return nil, failure(ErrorCodeTransportError, "malformed Wasm reply") }

	if len(output) >= contract.HeaderSize && contract.Header(output).Magic() == contract.DocumentMagic && (operation.Result == "document" || operation.Result == "syntax" || operation.Result == "processing") {
		return bytes.Clone(output), nil
	}

	if contract.ValidateJSON(output) != nil {
		return malformed()
	}

	var reply map[string]json.RawMessage
	if json.Unmarshal(output, &reply) != nil || len(reply) != 1 {
		return malformed()
	}

	if raw, ok := reply["error"]; ok {
		if decodeError == nil {
			return malformed()
		}

		result, err := decodeError(raw)
		if err != nil || result == nil || result.Message == "" {
			return malformed()
		}

		return nil, result
	}

	raw, ok := reply["ok"]
	if !ok {
		return malformed()
	}

	if operation.Configuration {
		var config map[string]json.RawMessage
		var received string
		if json.Unmarshal(raw, &config) != nil || len(config) != 1 || json.Unmarshal(config["contractId"], &received) != nil || received == "" {
			return malformed()
		}

		if received != contractID {
			return nil, failure(ErrorCodeContractMismatch, "Wasm contract does not match this SDK")
		}
	}

	if operation.Result == "text" {
		var text string
		if json.Unmarshal(raw, &text) != nil {
			return malformed()
		}
	}

	if bytes.Equal(raw, []byte("null")) {
		return malformed()
	}

	return raw, nil
}
