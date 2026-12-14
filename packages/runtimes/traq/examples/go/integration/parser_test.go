package integration

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"reflect"
	"strings"
	"sync"
	"testing"

	"github.com/traPtitech/traq-flavored-markdown/packages/core/go/ast"
	commonmark "github.com/traPtitech/traq-flavored-markdown/packages/plugins/commonmark/go"
	traq "github.com/traPtitech/traq-flavored-markdown/packages/plugins/traq/go"
	"github.com/traPtitech/traq-flavored-markdown/packages/profiles/traq/go"
	"github.com/traPtitech/traq-flavored-markdown/packages/sdk/go"
)

func parserFor(t *testing.T, source markdown.GrammarSource) *markdown.Parser {
	t.Helper()
	bytes, err := os.ReadFile("../../../go/parser.wasm")

	if err != nil {
		t.Fatal(err)
	}

	r, err := markdown.NewRuntime(context.Background(), bytes, traqprofile.NewPayload)

	if err != nil {
		t.Fatal(err)
	}

	t.Cleanup(func() { r.Close() })
	p, err := r.NewParser(context.Background(), source)

	if err != nil {
		t.Fatal(err)
	}

	t.Cleanup(func() { p.Close() })
	return p
}

func TestFixtureAST(t *testing.T) {
	p := parserFor(t, traqRecipe)
	raw, err := os.ReadFile("../../../../../../tests/fixtures/commonmark-0.31.2.json")

	if err != nil {
		t.Fatal(err)
	}

	var common []struct {
		Example  int
		Markdown string
	}

	if err = json.Unmarshal(raw, &common); err != nil {
		t.Fatal(err)
	}

	sources := map[int]string{}

	for _, c := range common {
		sources[c.Example] = c.Markdown
	}

	for _, file := range []string{"traq-v1-commonmark", "traq-v1-extensions"} {
		raw, err := os.ReadFile("../../../../../sdk/tests/fixtures/" + file + ".json")

		if err != nil {
			t.Fatal(err)
		}

		var cases []struct {
			Name     string
			Source   string
			Example  int
			Expected map[string]struct {
				OK  json.RawMessage `json:"Ok"`
				Err json.RawMessage
			}
		}

		if err = json.Unmarshal(raw, &cases); err != nil {
			t.Fatal(err)
		}

		for i, fixture := range cases {
			parsers := map[string]func(string) *markdown.DocumentBuilder{
				"block":  p.Parse,
				"inline": p.ParseInline,
			}

			for mode, parse := range parsers {
				source := fixture.Source

				if fixture.Example != 0 {
					source = sources[fixture.Example]
				}

				got, err := parse(source).AST(context.Background())
				expected := fixture.Expected[mode]
				if expected.OK == nil {
					if err == nil {
						t.Fatalf("%s %d %s: expected error", file, i, mode)
					}

					continue
				}

				if err != nil {
					t.Fatalf("%s %d %s: %v", file, i, mode, err)
				}

				actual, err := json.Marshal(got)

				if err != nil {
					t.Fatal(err)
				}

				var a, b any
				json.Unmarshal(actual, &a)
				json.Unmarshal(expected.OK, &b)

				if !reflect.DeepEqual(a, b) {
					t.Fatalf("%s %d %s: AST mismatch\ngot %s\nwant %s", file, i, mode, actual, expected.OK)
				}
			}
		}
	}
}

func TestHexStampPayloadsPreserveShortRGBAndFullRGBA(t *testing.T) {
	ctx := context.Background()
	p := parserFor(t, traqRecipe)

	for _, example := range []struct {
		source string
		value  uint32
		alpha  bool
	}{
		{":0xf00:", 0xff0000, false},
		{":0x0aF:", 0x00aaff, false},
		{":0xF008.rotate.small:", 0xff000088, true},
		{":0x0000:", 0, true},
		{":0x00000001:", 1, true},
		{":0xff000080:", 0xff000080, true},
		{":0xFFFFFFFF:", 0xffffffff, true},
	} {
		document, err := p.ParseInline(example.source).AST(ctx)

		if err != nil {
			t.Fatal(err)
		}

		if len(document.Children()) != 1 {
			t.Fatalf("%s: expected one stamp", example.source)
		}

		var stamp traq.Stamp

		if err := document.Children()[0].DecodePayload(&stamp); err != nil {
			t.Fatal(err)
		}

		if stamp.Literal != example.source {
			t.Fatalf("literal changed: %q", stamp.Literal)
		}

		if example.alpha {
			if stamp.Kind.HexRGBAColor == nil || stamp.Kind.HexRGBAColor.RGBA != example.value {
				t.Fatalf("%s: incorrect RGBA payload: %#v", example.source, stamp.Kind)
			}
		} else if stamp.Kind.HexColor == nil || stamp.Kind.HexColor.RGB != example.value {
			t.Fatalf("%s: incorrect RGB payload: %#v", example.source, stamp.Kind)
		}

		encoded, err := json.Marshal(stamp)

		if err != nil {
			t.Fatal(err)
		}

		var roundTrip traq.Stamp

		if err := json.Unmarshal(encoded, &roundTrip); err != nil {
			t.Fatal(err)
		}

		if !reflect.DeepEqual(stamp, roundTrip) {
			t.Fatalf("%s: payload changed during JSON round trip", example.source)
		}
	}
}

func TestLifecycleAndBounds(t *testing.T) {
	ctx := context.Background()
	p := parserFor(t, traqRecipe)
	common := parserFor(t, commonMarkRecipe)
	first, err := p.ParseInline(":stamp:").AST(ctx)

	if err != nil {
		t.Fatal(err)
	}

	if err := first.Children()[0].DecodePayload(&traq.Stamp{}); err != nil {
		t.Fatal(err)
	}

	plain, err := common.ParseInline(":stamp:").AST(ctx)

	if err != nil {
		t.Fatal(err)
	}

	if plain.Children()[0].Kind() != commonmark.TextName {
		t.Fatal("commonmark used traq grammar")
	}

	for _, source := range []string{
		strings.Repeat("x", ast.DefaultLimits().SourceBytes+1),
		string([]byte{255}),
		strings.Repeat("!!", 100) + "deep" + strings.Repeat("!!", 100),
	} {
		if _, err := p.Parse(source).AST(ctx); err == nil {
			t.Fatal("expected error")
		}

		if _, err := p.Parse("after").AST(ctx); err != nil {
			t.Fatal(err)
		}
	}

	if first.Source() != ":stamp:" {
		t.Fatal("result aliases Wasm memory")
	}

	canceled, cancel := context.WithCancel(ctx)
	cancel()

	if _, err := p.Parse("x").AST(canceled); !errors.Is(err, context.Canceled) {
		t.Fatal(err)
	}

	if err := p.Close(); err != nil {
		t.Fatal(err)
	}

	if err := p.Close(); err != nil {
		t.Fatal(err)
	}

	if _, err := p.Parse("closed").AST(ctx); err == nil {
		t.Fatal("closed parser accepted input")
	}

	if _, err := common.Parse("independent").AST(ctx); err != nil {
		t.Fatal(err)
	}
}

func TestConcurrentCalls(t *testing.T) {
	p := parserFor(t, traqRecipe)
	var wg sync.WaitGroup

	for i := 0; i < 8; i++ {
		wg.Add(1)

		go func() {
			defer wg.Done()

			for j := 0; j < 20; j++ {
				got, err := p.Parse("**hello** 日本語").AST(context.Background())
				if err != nil {
					t.Error(err)
					return
				}

				if got.Source() != "**hello** 日本語" {
					t.Error("wrong source")
				}
			}
		}()
	}

	wg.Wait()
}

func TestInitialization(t *testing.T) {
	if _, err := markdown.NewRuntime(context.Background(), []byte{0}, traqprofile.NewPayload); err == nil {
		t.Fatal("accepted mismatched artifact")
	}

	bytes, err := os.ReadFile("../../../go/parser.wasm")

	if err != nil {
		t.Fatal(err)
	}

	r, err := markdown.NewRuntime(context.Background(), bytes, traqprofile.NewPayload)

	if err != nil {
		t.Fatal(err)
	}

	defer r.Close()

	invalid := markdown.GrammarRecipe{
		Plugins: []string{"unknown/plugin"},
		Before:  []markdown.RulePrecedence{},
	}

	if _, err := r.NewParser(context.Background(), invalid); err == nil {
		t.Fatal("accepted recipe with an unknown plugin")
	}
}

func TestParserBoundsAndPayloadIdentity(t *testing.T) {
	ctx := context.Background()
	p := parserFor(t, traqRecipe)
	_, err := p.Parse(strings.Repeat("x", ast.DefaultLimits().SourceBytes+1)).AST(ctx)
	var detail *markdown.Error
	if !errors.As(err, &detail) || detail.Code != markdown.ErrorCodeResourceLimit || detail.Resource != "source_bytes" {
		t.Fatalf("expected a source byte limit, got %v", err)
	}

	document, err := p.ParseInline("**text**").AST(ctx)
	if err != nil {
		t.Fatal(err)
	}

	node := document.Children()[0]
	if err := node.DecodePayload(&commonmark.Strong{}); err != nil {
		t.Fatal(err)
	}

	var payloadError *markdown.Error
	if err := node.DecodePayload(&commonmark.Emphasis{}); !errors.As(err, &payloadError) || payloadError.Code != markdown.ErrorCodeInvalidDocument {
		t.Fatalf("expected an error for a different node kind with an identical payload shape, got %v", err)
	}
}
