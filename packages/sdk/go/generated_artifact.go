// Code generated from the Rust ABI contract and SDK host limits. DO NOT EDIT.

package markdown

import "github.com/traPtitech/traq-flavored-markdown/packages/core/go/binding"

const protocolID = "aa3826c2da808f6c122fa9359d6c66da5a4c3624b44946a84a0d14d498184f76"
const (
	maxMessageBytes    = 1048576
	maxWasmMemoryPages = 512
	wasmPageBytes      = 65536
)

var operationConfigureGrammar = binding.Operation{Name: "configureGrammar", Export: "configure_grammar", Input: "json", Params: []string{}, Result: "configuration", Configuration: true}
var operationParse = binding.Operation{Name: "parse", Export: "parse", Input: "text", Params: []string{"i32"}, Result: "document", Configuration: false}
var operationParseWithSyntax = binding.Operation{Name: "parseWithSyntax", Export: "parse_with_syntax", Input: "text", Params: []string{"i32"}, Result: "syntax", Configuration: false}

var abiExports = map[string]binding.Signature{
	"configure_grammar": {Params: []string{}, Results: []string{"i32"}},
	"contract_len":      {Params: []string{}, Results: []string{"i32"}},
	"contract_ptr":      {Params: []string{}, Results: []string{"i32"}},
	"input_ptr":         {Params: []string{"i32"}, Results: []string{"i32"}},
	"output_ptr":        {Params: []string{}, Results: []string{"i32"}},
	"parse":             {Params: []string{"i32"}, Results: []string{"i32"}},
	"parse_with_syntax": {Params: []string{"i32"}, Results: []string{"i32"}},
}
