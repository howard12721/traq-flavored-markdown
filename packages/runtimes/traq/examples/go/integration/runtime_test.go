package integration

import (
	"context"
	"errors"
	"os"
	"sync"
	"testing"

	commonmark "github.com/traPtitech/traq-flavored-markdown/packages/plugins/commonmark/go"
	traq "github.com/traPtitech/traq-flavored-markdown/packages/plugins/traq/go"
	"github.com/traPtitech/traq-flavored-markdown/packages/profiles/traq/go"
	"github.com/traPtitech/traq-flavored-markdown/packages/sdk/go"
)

func TestRuntimeOwnership(t *testing.T) {
	ctx := context.Background()
	wasm, err := os.ReadFile("../../../go/parser.wasm")

	if err != nil {
		t.Fatal(err)
	}

	runtime, err := markdown.NewRuntime(ctx, wasm, traqprofile.NewPayload)

	if err != nil {
		t.Fatal(err)
	}

	defer runtime.Close()

	traqParser, err := runtime.NewParser(ctx, traqRecipe)

	if err != nil {
		t.Fatal(err)
	}

	common, err := runtime.NewParser(ctx, commonMarkRecipe)

	if err != nil {
		t.Fatal(err)
	}

	for parser, kind := range map[*markdown.Parser]string{
		traqParser: traq.StampName,
		common:     commonmark.TextName,
	} {
		doc, err := parser.ParseInline(":stamp:").AST(ctx)

		if err != nil {
			t.Fatal(err)
		}

		if doc.Children()[0].Kind() != kind {
			t.Fatal("parser grammars were shared")
		}
	}

	_, err = runtime.NewParser(ctx, markdown.GrammarRecipe{})
	var failure *markdown.Error
	if !errors.As(err, &failure) || failure.Code != markdown.ErrorCodeInvalidRequest ||
		failure.Message != "missing registration: text provider" {
		t.Fatalf("expected the empty recipe to have no text provider, got %v", err)
	}

	canceled, cancel := context.WithCancel(ctx)
	cancel()

	if parser, err := runtime.NewParser(canceled, traqRecipe); err == nil {
		parser.Close()
		t.Fatal("accepted canceled creation")
	}

	if err := traqParser.Close(); err != nil {
		t.Fatal(err)
	}

	if _, err := common.Parse("still open").AST(ctx); err != nil {
		t.Fatal(err)
	}

	// Creation and parsing share only the compiled module, including after a failure or Close.
	var wg sync.WaitGroup

	for i := 0; i < 4; i++ {
		wg.Add(1)

		go func() {
			defer wg.Done()
			p, err := runtime.NewParser(ctx, traqRecipe)
			if err != nil {
				t.Error(err)
				return
			}

			defer p.Close()

			if _, err := p.Parse("**parallel**").AST(ctx); err != nil {
				t.Error(err)
			}
		}()
	}

	wg.Wait()

	if err := runtime.Close(); err != nil {
		t.Fatal(err)
	}

	if err := runtime.Close(); err != nil {
		t.Fatal(err)
	}

	if _, err := common.Parse("closed").AST(ctx); err == nil {
		t.Fatal("Runtime.Close left a parser open")
	}

	if _, err := runtime.NewParser(ctx, traqRecipe); err == nil {
		t.Fatal("closed Runtime created a parser")
	}

	if err := common.Close(); err != nil {
		t.Fatal(err)
	}
}
