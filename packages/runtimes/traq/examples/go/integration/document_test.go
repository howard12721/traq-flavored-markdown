package integration

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"strings"
	"testing"

	"github.com/traPtitech/traq-flavored-markdown/packages/profiles/traq/go"
	"github.com/traPtitech/traq-flavored-markdown/packages/runtimes/traq/go"
	"github.com/traPtitech/traq-flavored-markdown/packages/sdk/go"
)

func TestSharedDocumentStructuralContract(t *testing.T) {
	raw, err := os.ReadFile("../../../../../../tests/fixtures/document-structure.json")

	if err != nil {
		t.Fatal(err)
	}

	var fixtures []struct {
		Name     string          `json:"name"`
		Valid    bool            `json:"valid"`
		Document json.RawMessage `json:"document"`
	}

	if err := json.Unmarshal(raw, &fixtures); err != nil {
		t.Fatal(err)
	}

	for _, fixture := range fixtures {
		t.Run(fixture.Name, func(t *testing.T) {
			_, err := markdown.DecodeDocument(fixture.Document, traqprofile.NewPayload)

			if (err == nil) != fixture.Valid {
				t.Fatalf("valid=%t: %v", fixture.Valid, err)
			}
		})
	}
}

func TestValidatedSnapshotsAcrossConsumers(t *testing.T) {
	ctx := context.Background()
	runtime, err := traqruntime.NewRuntime(ctx)

	if err != nil {
		t.Fatal(err)
	}

	defer runtime.Close()
	parser, err := runtime.NewParser(ctx, traqRecipe)

	if err != nil {
		t.Fatal(err)
	}

	renderer, err := runtime.NewPlainTextRenderer(ctx, traqruntime.PlainTextOptions{})

	if err != nil {
		t.Fatal(err)
	}

	extractor, err := runtime.NewExtractor(ctx, traqruntime.ExtractorOptions{})

	if err != nil {
		t.Fatal(err)
	}

	validated, err := parser.Parse("**é😀**").AST(ctx)

	if err != nil {
		t.Fatal(err)
	}

	for range 2 {
		text, err := renderer.RenderDocument(ctx, validated)

		if err != nil || text != "é😀" {
			t.Fatalf("%q %v", text, err)
		}

		result, err := extractor.ExtractDocument(ctx, validated)

		if err != nil || result.MessageText != "**é😀**" {
			t.Fatalf("%+v %v", result, err)
		}
	}

	snapshot, err := parser.Parse("original").AST(ctx)

	if err != nil {
		t.Fatal(err)
	}

	mutable, err := snapshot.ToMutable()

	if err != nil {
		t.Fatal(err)
	}

	mutable.Source = ""
	mutable.Children[0].Span.End = 0

	if text, err := renderer.RenderDocument(ctx, snapshot); err != nil || text != "original" {
		t.Fatalf("snapshot: %q %v", text, err)
	}

	if _, err := parser.Parse(string([]byte{0xff})).AST(ctx); err == nil {
		t.Fatal("accepted invalid UTF-8")
	} else {
		var typed *markdown.Error

		if !errors.As(err, &typed) || typed.Code != "invalid_utf8" {
			t.Fatal(err)
		}
	}

	if _, err := parser.Parse("reusable").AST(ctx); err != nil {
		t.Fatal(err)
	}

	if _, err := runtime.NewExtractor(ctx, traqruntime.ExtractorOptions{Origin: strings.Repeat("x", 2049)}); err == nil {
		t.Fatal("accepted resource excess")
	} else {
		var typed *markdown.Error

		if !errors.As(err, &typed) || typed.Code != "resource_limit" || typed.Resource != "origin_bytes" {
			t.Fatal(err)
		}
	}
}
