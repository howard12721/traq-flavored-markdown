//go:build ignore

package main

import (
	"context"
	"fmt"

	"github.com/traPtitech/traq-flavored-markdown/packages/profiles/traq/go"
	"github.com/traPtitech/traq-flavored-markdown/packages/runtimes/traq/go"
	"traq-markdown-example/internal/example"
)

func main() {
	example.Run(inspectSyntax)
}

func inspectSyntax(ctx context.Context, runtime *traqruntime.Runtime) error {
	parser, err := runtime.NewParser(ctx, traqprofile.V1())
	if err != nil {
		return err
	}

	parsed, err := parser.ParseInlineWithSyntax(ctx, "**こんにちは**")
	if err != nil {
		return err
	}

	// Records follow AST preorder. The opening strong node comes first.
	facts := parsed.Syntax.Nodes[0]
	source := parsed.Document.Source()

	for _, span := range facts.Content {
		fmt.Printf("Content: %q\n", source[span.Start:span.End])
	}

	for _, marker := range facts.Markers {
		for _, span := range marker.Spans {
			fmt.Printf("%s: %q\n", marker.Kind, source[span.Start:span.End])
		}
	}

	return nil
}
