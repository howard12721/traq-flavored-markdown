// Code generated from the Rust processing ABI. DO NOT EDIT.

package traqruntime

import (
	"github.com/traPtitech/traq-flavored-markdown/packages/core/go/binding"
	"github.com/traPtitech/traq-flavored-markdown/packages/sdk/go"
)

const inputBytes = 1048576

var operationConfigureExtractor = binding.Operation{Name: "configureExtractor", Export: "configure_extractor", Input: "json", Params: []string{}, Result: "configuration", Configuration: true}

var operationConfigureRenderer = binding.Operation{Name: "configureRenderer", Export: "configure_renderer", Input: "json", Params: []string{}, Result: "configuration", Configuration: true}

var operationExtract = binding.Operation{Name: "extract", Export: "extract", Input: "document", Params: []string{}, Result: "extraction", Configuration: false}

var operationProjectDocument = binding.Operation{Name: "projectDocument", Export: "project_document", Input: "json", Params: []string{"i32"}, Result: "processing", Configuration: false}

var operationRender = binding.Operation{Name: "render", Export: "render", Input: "document", Params: []string{}, Result: "text", Configuration: false}

const processingExtensionName = "traq.processing"

const processingExtensionID = "f6040ef325d91d954ddb538bd56e18081d75f9957623f6370c180cd0b9866eb1"

// ProcessingExtension describes the Wasm contract for traQ processing.

func ProcessingExtension() markdown.WasmExtension {
	return markdown.WasmExtension{
		Name: processingExtensionName,
		ID:   processingExtensionID,
		Exports: map[string]binding.Signature{
			"configure_extractor": {Params: []string{}, Results: []string{"i32"}},
			"configure_renderer":  {Params: []string{}, Results: []string{"i32"}},
			"extract":             {Params: []string{}, Results: []string{"i32"}},
			"project_document":    {Params: []string{"i32"}, Results: []string{"i32"}},
			"render":              {Params: []string{}, Results: []string{"i32"}},
		},
	}
}
