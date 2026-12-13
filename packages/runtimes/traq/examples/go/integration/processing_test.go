package integration

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"reflect"
	"slices"
	"strings"
	"sync"
	"testing"

	"github.com/traPtitech/traq-flavored-markdown/packages/core/go/ast"
	"github.com/traPtitech/traq-flavored-markdown/packages/runtimes/traq/go"
	"github.com/traPtitech/traq-flavored-markdown/packages/sdk/go"
)

func TestASTConsumers(t *testing.T) {
	ctx := context.Background()

	wasm, err := os.ReadFile("../../../go/parser.wasm")

	if err != nil {
		t.Fatal(err)
	}

	runtime, err := traqruntime.NewRuntime(ctx, wasm, testPayloads)

	if err != nil {
		t.Fatal(err)
	}

	defer runtime.Close()

	parser, err := runtime.NewParser(ctx, traqRecipe)

	if err != nil {
		t.Fatal(err)
	}

	parse := func(source string) *markdown.Document {
		doc, err := parser.Parse(source).AST(ctx)

		if err != nil {
			t.Fatal(err)
		}

		return doc
	}

	extractor, err := runtime.NewExtractor(ctx, traqruntime.ExtractorOptions{Origin: "https://q.example.test"})

	if err != nil {
		t.Fatal(err)
	}

	renderer, err := runtime.NewPlainTextRenderer(ctx, traqruntime.PlainTextOptions{Origin: "https://q.example.test"})

	if err != nil {
		t.Fatal(err)
	}

	plain, err := runtime.NewPlainTextRenderer(ctx, traqruntime.PlainTextOptions{})

	if err != nil {
		t.Fatal(err)
	}

	raw, err := os.ReadFile("../../../../../sdk/tests/fixtures/processing-plain-text.json")

	if err != nil {
		t.Fatal(err)
	}

	var fixtures []struct {
		Name      string
		Source    string
		PlainText string `json:"plainText"`
	}

	if err := json.Unmarshal(raw, &fixtures); err != nil {
		t.Fatal(err)
	}

	if len(fixtures) != 787 {
		t.Fatal(len(fixtures))
	}

	for _, fixture := range fixtures {
		text, err := renderer.RenderDocument(ctx, parse(fixture.Source))

		if err != nil || text != fixture.PlainText {
			t.Fatalf("%s: got %q, want %q: %v", fixture.Name, text, fixture.PlainText, err)
		}
	}

	const id = "00000000-0000-0000-0000-000000000001"
	const user = `!{"type":"user","id":"` + id + `","raw":"@alice"}`

	document := parse("**" + user + "** !!" + user + "!! `" + user + "`")
	original, _ := json.Marshal(document)

	result, err := extractor.ExtractDocument(ctx, document)

	if err != nil {
		t.Fatal(err)
	}

	text, err := renderer.RenderDocument(ctx, document)

	if err != nil || text != "@alice ██████ "+user || !reflect.DeepEqual(result.References.Mentions, []string{id, id}) || !strings.HasPrefix(result.MessageText, "**@alice**") {
		t.Fatalf("%+v %q %v", result, text, err)
	}

	after, _ := json.Marshal(document)

	if string(after) != string(original) {
		t.Fatal("consumers changed document")
	}

	t.Run("malformed sibling spans are rejected without poisoning the extractor", func(t *testing.T) {
		doc, err := parser.ParseInline(user + " " + user).AST(ctx)

		if err != nil {
			t.Fatal(err)
		}

		check := func(document *markdown.Document) {
			t.Helper()
			result, err := extractor.ExtractDocument(ctx, document)

			if err != nil || result.MessageText != "@alice @alice" || result.ReferenceEmbedding.UnembeddedText != "@alice @alice" {
				t.Fatalf("source edits: %+v %v", result, err)
			}
		}

		checkInvalid := func(document *markdown.MutableDocument) {
			t.Helper()
			_, err := markdown.NewDocument(document, testPayloads)
			var failure *ast.ValidationError

			if !errors.As(err, &failure) || failure.Path == "" {
				t.Fatalf("expected invalid span for malformed siblings, got %v", err)
			}
		}

		reordered, err := doc.ToMutable()

		if err != nil {
			t.Fatal(err)
		}

		slices.Reverse(reordered.Children)
		checkInvalid(reordered)
		duplicated, err := doc.ToMutable()

		if err != nil {
			t.Fatal(err)
		}

		duplicated.Children = append(slices.Clone(duplicated.Children), duplicated.Children...)
		checkInvalid(duplicated)
		crossing, err := doc.ToMutable()

		if err != nil {
			t.Fatal(err)
		}

		crossing.Children[len(crossing.Children)-1].Span.Start = crossing.Children[0].Span.End - 1
		checkInvalid(crossing)
		check(doc)
	})

	url := "https://q.example.test/files/" + id

	if text, err := plain.RenderDocument(ctx, parse(url)); err != nil || text != url {
		t.Fatalf("%q %v", text, err)
	}

	for _, test := range []struct {
		composition markdown.GrammarSource
		commonmark  bool
	}{{commonMarkRecipe, true}, {traqRecipe, false}, {commonMarkRecipe, true}} {
		p, err := runtime.NewParser(ctx, test.composition)

		if err != nil {
			t.Fatal(err)
		}

		doc, err := p.Parse(user + " !!secret!!").AST(ctx)

		if err != nil {
			t.Fatal(err)
		}

		r, err := extractor.ExtractDocument(ctx, doc)

		if err != nil {
			t.Fatal(err)
		}

		text, err := renderer.RenderDocument(ctx, doc)

		if err != nil {
			t.Fatal(err)
		}

		if test.commonmark {
			if len(r.References.Mentions) != 0 || text != user+" !!secret!!" {
				t.Fatalf("%+v %q", r, text)
			}
		} else if len(r.References.Mentions) != 1 || text != "@alice ██████" {
			t.Fatalf("%+v %q", r, text)
		}

		p.Close()
	}

	invalid, err := parse("text").ToMutable()

	if err != nil {
		t.Fatal(err)
	}

	invalid.Children[0].Span.End++

	if _, err := markdown.NewDocument(invalid, testPayloads); err == nil {
		t.Fatal("accepted invalid AST")
	}

	if _, err := renderer.RenderDocument(ctx, &markdown.Document{}); err == nil {
		t.Fatal("rendered invalid AST")
	}

	if _, err := runtime.NewExtractor(ctx, traqruntime.ExtractorOptions{Origin: strings.Repeat("x", 2049)}); err == nil {
		t.Fatal("accepted oversized origin")
	}

	if _, err := runtime.NewPlainTextRenderer(ctx, traqruntime.PlainTextOptions{Origin: strings.Repeat("x", 2049)}); err == nil {
		t.Fatal("accepted oversized origin")
	}

	large := parse(strings.Repeat("x", 60000))

	if r, err := extractor.ExtractDocument(ctx, large); err != nil || r.MessageText != large.Source() {
		t.Fatalf("large AST: %v", err)
	}

	if text, err := renderer.RenderDocument(ctx, large); err != nil || text != large.Source() {
		t.Fatalf("large AST: %v", err)
	}

	canceled, cancel := context.WithCancel(ctx)
	cancel()

	if _, err := extractor.ExtractDocument(canceled, document); !errors.Is(err, context.Canceled) {
		t.Fatal(err)
	}

	if _, err := renderer.RenderDocument(canceled, document); !errors.Is(err, context.Canceled) {
		t.Fatal(err)
	}

	var wg sync.WaitGroup

	for range 8 {
		wg.Add(1)

		go func() {
			defer wg.Done()

			for range 8 {
				if r, err := extractor.ExtractDocument(ctx, document); err != nil || !reflect.DeepEqual(r, result) {
					t.Errorf("concurrent extraction: %v", err)
					return
				}

				if text, err := renderer.RenderDocument(ctx, document); err != nil || text != "@alice ██████ "+user {
					t.Errorf("concurrent rendering: %v", err)
					return
				}
			}
		}()
	}

	wg.Wait()
	extractor.Close()
	extractor.Close()

	if _, err := extractor.ExtractDocument(ctx, document); err == nil {
		t.Fatal("closed extractor accepted document")
	}

	if _, err := renderer.RenderDocument(ctx, document); err != nil {
		t.Fatal(err)
	}

	renderer.Close()
	renderer.Close()

	if _, err := renderer.RenderDocument(ctx, document); err == nil {
		t.Fatal("closed renderer accepted document")
	}

	if _, err := plain.RenderDocument(ctx, document); err != nil {
		t.Fatal(err)
	}

	runtime.Close()

	if _, err := plain.RenderDocument(ctx, document); err == nil {
		t.Fatal("runtime left renderer open")
	}

	if _, err := runtime.NewExtractor(ctx, traqruntime.ExtractorOptions{}); err == nil {
		t.Fatal("closed runtime accepted creation")
	}

	if _, err := runtime.NewPlainTextRenderer(ctx, traqruntime.PlainTextOptions{}); err == nil {
		t.Fatal("closed runtime accepted creation")
	}
}
