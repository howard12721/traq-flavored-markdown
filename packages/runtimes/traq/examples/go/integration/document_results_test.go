package integration

import (
	"context"
	"errors"
	"reflect"
	"strings"
	"testing"

	"github.com/traPtitech/traq-flavored-markdown/packages/runtimes/traq/go"
	"github.com/traPtitech/traq-flavored-markdown/packages/sdk/go"
)

func TestCollectDocumentResults(t *testing.T) {
	ctx := context.Background()
	runtime, err := traqruntime.NewBundledRuntime(ctx, testPayloads)
	if err != nil {
		t.Fatal(err)
	}

	defer runtime.Close()
	origin := "https://q.example.test"
	source := "**hello**\n\n" + origin + "/files/00000000-0000-0000-0000-000000000001"
	parser, err := runtime.NewParser(ctx, traqRecipe)
	if err != nil {
		t.Fatal(err)
	}

	extractor, err := runtime.NewExtractor(ctx, traqruntime.ExtractorOptions{Origin: origin})
	if err != nil {
		t.Fatal(err)
	}

	renderer, err := runtime.NewPlainTextRenderer(ctx, traqruntime.PlainTextOptions{Origin: origin})
	if err != nil {
		t.Fatal(err)
	}

	for _, parse := range []func(string) *markdown.DocumentBuilder{parser.Parse, parser.ParseInline} {
		builder := parse(source)
		ast := builder.Materialize()
		text := renderer.Render(builder)
		references := extractor.Extract(builder)
		host := markdown.Project(builder, func(document *markdown.Document) (*markdown.Document, error) {
			return document, nil
		})
		result, err := builder.Collect(ctx)
		if err != nil {
			t.Fatal(err)
		}

		document, err := ast.Get(result)
		if err != nil {
			t.Fatal(err)
		}

		if shared, err := host.Get(result); shared != document || err != nil {
			t.Fatalf("host projection did not share the AST: %v", err)
		}

		extraction, err := extractor.ExtractDocument(ctx, document)
		if err != nil {
			t.Fatal(err)
		}

		if actual, err := references.Get(result); err != nil || !reflect.DeepEqual(actual, extraction) {
			t.Fatalf("unexpected extraction: %+v, %v", actual, err)
		}

		expected, err := renderer.RenderDocument(ctx, document)
		if err != nil {
			t.Fatal(err)
		}

		if actual, err := text.Get(result); err != nil || actual != expected {
			t.Fatalf("unexpected text: %q, %v", actual, err)
		}
	}

	preserved, err := runtime.NewPlainTextRenderer(ctx, traqruntime.PlainTextOptions{Whitespace: traqruntime.WhitespacePolicyPreserve})
	if err != nil {
		t.Fatal(err)
	}

	builder := parser.Parse("a\n\nb")
	preserve := preserved.Render(builder)
	collapse := renderer.Render(builder)
	canceled, cancel := context.WithCancel(ctx)
	cancel()

	if _, err := builder.Collect(canceled); !errors.Is(err, context.Canceled) {
		t.Fatalf("expected cancellation, got %v", err)
	}

	result, err := builder.Collect(ctx)
	if err != nil {
		t.Fatal(err)
	}

	if text, err := preserve.Get(result); err != nil || !strings.Contains(text, "\n") {
		t.Fatalf("preserved whitespace: %q, %v", text, err)
	}

	if text, err := collapse.Get(result); err != nil || text != "a b" {
		t.Fatalf("collapsed whitespace: %q, %v", text, err)
	}

	late := builder.Materialize()
	_, lateErr := late.Get(result)
	_, foreignErr := renderer.Render(parser.Parse("other")).Get(result)
	for _, err := range []error{lateErr, foreignErr} {
		var detail *markdown.Error
		if !errors.As(err, &detail) || detail.Code != markdown.ErrorCodeInvalidRequest {
			t.Fatalf("expected a reference error, got %v", err)
		}
	}

	updated, err := builder.Collect(ctx)
	if err != nil {
		t.Fatal(err)
	}

	if document, err := late.Get(updated); err != nil || document.Source() != "a\n\nb" {
		t.Fatalf("expected the later request in the collected results: %v, %v", document, err)
	}

	renderer.Close()
	if _, err := builder.Collect(ctx); err == nil {
		t.Fatal("Collect accepted a disposed renderer")
	}

	if err := parser.Close(); err != nil {
		t.Fatal(err)
	}

	if text, err := collapse.Get(result); err != nil || text != "a b" {
		t.Fatalf("collected result should outlive the parser: %q, %v", text, err)
	}
}

func TestCollectChecksTheConsumerRuntime(t *testing.T) {
	ctx := t.Context()
	owner, err := traqruntime.NewBundledRuntime(ctx, testPayloads)
	if err != nil {
		t.Fatal(err)
	}

	defer owner.Close()
	parserRuntime, err := traqruntime.NewBundledRuntime(ctx, testPayloads)
	if err != nil {
		t.Fatal(err)
	}

	defer parserRuntime.Close()
	parser, err := parserRuntime.NewParser(ctx, traqRecipe)
	if err != nil {
		t.Fatal(err)
	}

	renderer, err := owner.NewPlainTextRenderer(ctx, traqruntime.PlainTextOptions{})
	if err != nil {
		t.Fatal(err)
	}

	extractor, err := owner.NewExtractor(ctx, traqruntime.ExtractorOptions{})
	if err != nil {
		t.Fatal(err)
	}

	const source = "**hello**"
	rendering := parser.Parse(source)
	text := renderer.Render(rendering)
	extraction := parser.Parse(source)
	references := extractor.Extract(extraction)

	rendered, err := rendering.Collect(ctx)
	if err != nil {
		t.Fatal(err)
	}

	if value, err := text.Get(rendered); value != "hello" || err != nil {
		t.Fatalf("cross-runtime render: %q, %v", value, err)
	}

	extracted, err := extraction.Collect(ctx)
	if err != nil {
		t.Fatal(err)
	}

	if value, err := references.Get(extracted); value.MessageText != source || err != nil {
		t.Fatalf("cross-runtime extraction: %+v, %v", value, err)
	}

	if err := owner.Close(); err != nil {
		t.Fatal(err)
	}

	for _, document := range []*markdown.DocumentBuilder{rendering, extraction} {
		_, err := document.Collect(ctx)
		var detail *markdown.Error
		if !errors.As(err, &detail) || detail.Code != markdown.ErrorCodeDisposed {
			t.Fatalf("Collect accepted a closed consumer session: %v", err)
		}
	}

	if _, err := parser.Parse(source).AST(ctx); err != nil {
		t.Fatalf("closing the consumer should leave the parser available: %v", err)
	}
}
