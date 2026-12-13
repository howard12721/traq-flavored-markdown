//go:build ignore

package main

import (
	"context"
	"fmt"

	"traq-markdown-example/internal/example"

	traqprofile "github.com/traPtitech/traq-flavored-markdown/packages/profiles/traq/go"
	traqruntime "github.com/traPtitech/traq-flavored-markdown/packages/runtimes/traq/go"
)

func main() {
	example.Run(process)
}

func process(ctx context.Context, runtime *traqruntime.Runtime) error {
	const origin = "https://q.example.test"
	const source = "**Release notes**\n\n" + origin + "/files/00000000-0000-0000-0000-000000000001"
	parser, err := runtime.NewParser(ctx, traqprofile.V1())
	if err != nil {
		return err
	}

	extractor, err := runtime.NewExtractor(ctx, traqruntime.ExtractorOptions{Origin: origin})
	if err != nil {
		return err
	}

	renderer, err := runtime.NewPlainTextRenderer(ctx, traqruntime.PlainTextOptions{Origin: origin})
	if err != nil {
		return err
	}

	document := parser.Parse(source)

	references := extractor.Extract(document)
	text := renderer.Render(document)

	result, err := document.Collect(ctx)
	if err != nil {
		return err
	}

	extraction, err := references.Get(result)
	if err != nil {
		return err
	}

	plainText, err := text.Get(result)
	if err != nil {
		return err
	}

	fmt.Println("Attachments:", extraction.Attachments)
	fmt.Println("Plain text:", plainText)

	return nil
}
