// Code generated from the Rust ABI contract. DO NOT EDIT.

package markdown

import "github.com/traPtitech/traq-flavored-markdown/packages/core/go/binding"
import "github.com/traPtitech/traq-flavored-markdown/packages/core/go/ast"

const abiVersion = 1
const protocolID = "0c2636d51b5da6b99261928ada04260f999185e982abaab2ae315db294dfbb55"
const inputBytes = 1048576
const outputBytes = 1048576
const memoryPages = 512

var documentLimits = ast.Limits{SourceBytes: 65536, PayloadBytes: 8388608, Nodes: 16384, Depth: 64}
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
