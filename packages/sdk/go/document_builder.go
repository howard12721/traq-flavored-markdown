package markdown

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"sync"
	"unicode/utf8"

	"github.com/traPtitech/traq-flavored-markdown/packages/core/go/binding"
)

// DocumentBuilder schedules operations over the same source and grammar.
type DocumentBuilder struct {
	parser   *Parser
	source   string
	mode     uint64
	mu       sync.Mutex
	identity *documentIdentity
	tasks    []documentTask
}

// A nonzero size gives each live document identity a distinct address.
type documentIdentity byte

type documentTask struct {
	host func(*Document) (any, error)
	wasm *wasmProjection
}

type wasmProjection struct {
	extension WasmExtension
	operation binding.Operation
	request   any
	decode    func([]byte) (any, error)
	check     func(context.Context) error
}

// ResultRef identifies the output of a requested document operation.
type ResultRef[T any] struct {
	identity *documentIdentity
	index    int
}

// DocumentResults contains the outputs of one call to Collect.
type DocumentResults struct {
	identity *documentIdentity
	values   []any
}

// Get looks up the reference in the supplied results.
func (ref ResultRef[T]) Get(results *DocumentResults) (T, error) {
	var zero T
	if ref.identity == nil || results == nil || ref.identity != results.identity || ref.index >= len(results.values) {
		return zero, &Error{Code: ErrorCodeInvalidRequest, Message: "no result for this reference"}
	}

	value := results.values[ref.index]
	if value == nil {
		return zero, nil
	}

	typed, ok := value.(T)
	if !ok {
		return zero, &Error{Code: ErrorCodeInvalidRequest, Message: "result reference has an incompatible type"}
	}

	return typed, nil
}

// AST parses and returns the validated tree.
func (d *DocumentBuilder) AST(ctx context.Context) (*Document, error) {
	if d == nil {
		return nil, &Error{Code: ErrorCodeDisposed, Operation: operationParse.OperationName(), Message: "document builder is unavailable"}
	}

	return d.parser.parse(ctx, d.source, d.mode)
}

// Materialize requests the validated tree as one of the results.
func (d *DocumentBuilder) Materialize() ResultRef[*Document] {
	return Project(d, func(document *Document) (*Document, error) { return document, nil })
}

// Project schedules a consumer of the validated document.
func Project[T any](document *DocumentBuilder, consume func(*Document) (T, error)) ResultRef[T] {
	return addDocumentTask[T](document, documentTask{
		host: func(document *Document) (any, error) { return consume(document) },
	})
}

// ProjectWasm schedules a native operation in the parser's Wasm session.
func ProjectWasm[T any](
	document *DocumentBuilder,
	extension WasmExtension,
	operation binding.Operation,
	request any,
	decode func([]byte) (T, error),
	check func(context.Context) error,
) ResultRef[T] {
	return addDocumentTask[T](document, documentTask{
		wasm: &wasmProjection{
			extension: extension,
			operation: operation,
			request:   request,
			decode:    func(raw []byte) (any, error) { return decode(raw) },
			check:     check,
		},
	})
}

func addDocumentTask[T any](document *DocumentBuilder, task documentTask) ResultRef[T] {
	if document == nil {
		return ResultRef[T]{}
	}

	document.mu.Lock()
	defer document.mu.Unlock()

	if document.identity == nil {
		document.identity = new(documentIdentity)
	}

	ref := ResultRef[T]{identity: document.identity, index: len(document.tasks)}
	document.tasks = append(document.tasks, task)

	return ref
}

// Collect computes the results requested at the time of the call.
func (d *DocumentBuilder) Collect(ctx context.Context) (*DocumentResults, error) {
	if d == nil {
		return nil, &Error{Code: ErrorCodeDisposed, Message: "document builder is unavailable"}
	}

	d.mu.Lock()
	identity := d.identity
	tasks := slices.Clone(d.tasks)
	d.mu.Unlock()

	var native []int

	for index, task := range tasks {
		if task.wasm != nil {
			native = append(native, index)
		}
	}

	needsAST := len(native) != len(tasks)
	var document *Document
	var err error
	results := &DocumentResults{identity: identity, values: make([]any, len(tasks))}

	switch {
	case len(native) > 0:
		document, err = d.projectWasm(ctx, tasks, native, needsAST, results)
	case needsAST:
		document, err = d.AST(ctx)
	}

	if err != nil {
		return nil, err
	}

	for index, task := range tasks {
		if task.host != nil {
			results.values[index], err = task.host(document)
			if err != nil {
				return nil, err
			}
		}
	}

	return results, nil
}

func (d *DocumentBuilder) projectWasm(
	ctx context.Context,
	tasks []documentTask,
	native []int,
	needsAST bool,
	results *DocumentResults,
) (document *Document, err error) {
	first := tasks[native[0]].wasm
	operation := first.operation
	defer func() { err = binding.WithOperation(err, operation.OperationName()) }()

	parser := d.parser
	if parser == nil || parser.instance == nil {
		return nil, &Error{Code: ErrorCodeDisposed, Message: "Wasm parser is closed"}
	}

	if _, err := parser.extensions.exportsFor(first.extension, operation.Export); err != nil {
		return nil, err
	}

	jobs := make([]any, 0, len(native))

	for _, index := range native {
		job := tasks[index].wasm

		if job.extension.Name != first.extension.Name || job.extension.ID != first.extension.ID || job.operation.Export != operation.Export {
			return nil, &Error{Code: ErrorCodeInvalidRequest, Message: "incompatible document projections"}
		}

		if job.check != nil {
			if err := job.check(ctx); err != nil {
				return nil, err
			}
		}

		jobs = append(jobs, job.request)
	}

	if len(d.source) > parser.sourceBytes {
		return nil, &Error{Code: ErrorCodeResourceLimit, Resource: "source_bytes", Message: "source_bytes limit exceeded"}
	}

	if !utf8.ValidString(d.source) {
		return nil, &Error{Code: ErrorCodeInvalidUTF8, Message: "input is not valid UTF-8"}
	}

	request, err := json.Marshal(struct {
		Source string `json:"source"`
		AST    bool   `json:"ast"`
		Jobs   []any  `json:"jobs"`
	}{d.source, needsAST, jobs})
	if err != nil {
		return nil, &Error{Code: ErrorCodeInvalidRequest, Message: "invalid document projection input", Cause: err}
	}

	return binding.CallDecoded(ctx, parser.instance, operation, string(request), func(raw []byte) (*Document, error) {
		var document *Document
		var output json.RawMessage
		if needsAST {
			reply, err := parser.layout.Decode(raw, d.source, parser.payloads)
			if err != nil {
				return nil, err
			}

			if len(reply.Syntax) != 0 || reply.Document.Source() != d.source {
				return nil, fmt.Errorf("invalid projection document")
			}

			output = reply.Results
			document = (*Document)(reply.Document)
		} else {
			reply, err := decodeJSON[map[string]json.RawMessage](raw)
			if err != nil || len(reply) != 1 {
				return nil, fmt.Errorf("invalid projection reply")
			}

			output = reply["results"]
		}

		parts, err := decodeJSON[[]json.RawMessage](output)
		if err != nil || len(parts) != len(native) {
			return nil, fmt.Errorf("malformed Wasm document projections")
		}

		for offset, index := range native {
			value, err := tasks[index].wasm.decode(parts[offset])
			if err != nil {
				return nil, err
			}

			results.values[index] = value
		}

		return document, nil
	}, d.mode)
}
