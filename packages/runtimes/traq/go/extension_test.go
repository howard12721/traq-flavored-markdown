package traqruntime

import (
	"bytes"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"github.com/traPtitech/traq-flavored-markdown/packages/core/go/binding"
	"github.com/traPtitech/traq-flavored-markdown/packages/sdk/go"
)

func TestRuntimeWithAnotherExtension(t *testing.T) {
	ctx := t.Context()
	extension := markdown.WasmExtension{
		Name: "test.plain-text",
		ID:   strings.Repeat("0", len(processingExtensionID)),
		Exports: map[string]binding.Signature{
			"configure_renderer": {Results: []string{"i32"}},
			"render":             {Results: []string{"i32"}},
		},
	}

	// Keep the Wasm data section lengths and offsets intact.
	replaced := bytes.ReplaceAll(bundledWasm, []byte(processingExtensionName), []byte(extension.Name))
	wasm := bytes.ReplaceAll(replaced, []byte(processingExtensionID), []byte(extension.ID))
	base, err := markdown.NewRuntime(ctx, wasm, markdown.CombinePayloadFactories(), ProcessingExtension(), extension)
	if err != nil {
		t.Fatal(err)
	}

	runtime := AttachProcessing(base)
	defer runtime.Close()

	if runtime.SupportsProcessing() || !runtime.SupportsExtension(extension) {
		t.Fatal("negotiated the wrong extension")
	}

	_, err = runtime.NewExtractor(ctx, ExtractorOptions{})
	var detail *markdown.Error
	if !errors.As(err, &detail) || detail.Code != markdown.ErrorCodeContractMismatch {
		t.Fatalf("expected an unavailable extension, got %v", err)
	}

	parser, err := runtime.NewGrammarBuilder(markdown.GrammarRecipe{}).AddPlugin("commonmark/core").Build(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer parser.Close()

	parseOperation := binding.Operation{Name: "parse", Export: "parse", Input: "text", Params: []string{"i32"}}
	wrongContract := extension
	wrongContract.ID = processingExtensionID

	for _, check := range []struct {
		extension markdown.WasmExtension
		operation binding.Operation
		code      markdown.ErrorCode
	}{
		{wrongContract, operationProjectDocument, markdown.ErrorCodeContractMismatch},
		{extension, parseOperation, markdown.ErrorCodeInvalidRequest},
	} {
		pending := parser.Parse("")
		markdown.ProjectWasm(pending, check.extension, check.operation, nil, decodeJSON[string], nil)

		_, err := pending.Collect(ctx)
		var detail *markdown.Error
		if !errors.As(err, &detail) || detail.Code != check.code || detail.Operation != check.operation.Name {
			t.Errorf("expected %s from %s, got %v", check.code, check.operation.Name, err)
		}
	}

	document, err := parser.Parse("").AST(ctx)
	if err != nil {
		t.Fatal(err)
	}

	session, err := runtime.OpenExtension(ctx, extension, operationConfigureRenderer, PlainTextOptions{})
	if err != nil {
		t.Fatal(err)
	}
	defer session.Close()

	_, err = markdown.CallExtension(ctx, session, parseOperation, "", decodeJSON[string], 0)
	if !errors.As(err, &detail) || detail.Code != markdown.ErrorCodeInvalidRequest {
		t.Fatalf("expected an out-of-contract operation error, got %v", err)
	}

	result, err := markdown.CallExtension(ctx, session, operationRender, document.JSONText(), func(raw []byte) (int, error) {
		var text string
		err := json.Unmarshal(raw, &text)
		return len(text), err
	})
	if err != nil || result != 0 {
		t.Fatalf("render length = %d, error = %v", result, err)
	}
}
