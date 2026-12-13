//go:build ignore

package main

import (
	"context"
	"fmt"

	extensions "github.com/traPtitech/traq-flavored-markdown/packages/plugins/extensions/go"
	"github.com/traPtitech/traq-flavored-markdown/packages/profiles/traq/go"
	"github.com/traPtitech/traq-flavored-markdown/packages/runtimes/traq/go"
	"traq-markdown-example/internal/example"
)

func main() {
	example.Run(parse)
}

func parse(ctx context.Context, runtime *traqruntime.Runtime) error {
	parser, err := runtime.GrammarFromRecipe(traqprofile.V1()).Build(ctx)
	if err != nil {
		return err
	}

	document, err := parser.Parse("# Hello\n\n:wave:").AST(ctx)
	if err != nil {
		return err
	}

	for _, block := range document.Children() {
		span := block.Span()
		fmt.Printf("%s: %s\n", block.Kind(), document.Source()[span.Start:span.End])
	}

	inline, err := parser.ParseInline("$x^2$").AST(ctx)
	if err != nil {
		return err
	}

	for _, node := range inline.Children() {
		if node.Kind() == extensions.InlineMathName {
			var math extensions.InlineMath
			if err := node.DecodePayload(&math); err != nil {
				return err
			}

			fmt.Printf("Inline math TeX: %s\n", math.Tex)
		}
	}

	return nil
}
