package integration

import (
	"encoding/json"
	"errors"
	"os"
	"reflect"
	"testing"

	commonmark "github.com/traPtitech/traq-flavored-markdown/packages/plugins/commonmark/go"
	extensions "github.com/traPtitech/traq-flavored-markdown/packages/plugins/extensions/go"
	"github.com/traPtitech/traq-flavored-markdown/packages/runtimes/traq/go"
	"github.com/traPtitech/traq-flavored-markdown/packages/sdk/go"
)

func TestGrammarBuilder(t *testing.T) {
	raw, err := os.ReadFile("../../../../../sdk/tests/fixtures/grammar-builder.json")
	if err != nil {
		t.Fatal(err)
	}

	var fixture struct {
		Source   string                  `json:"source"`
		Children []any                   `json:"children"`
		Markers  []markdown.SyntaxMarker `json:"markers"`
	}

	if err := json.Unmarshal(raw, &fixture); err != nil {
		t.Fatal(err)
	}

	ctx := t.Context()
	runtime, err := traqruntime.NewBundledRuntime(ctx, testPayloads)
	if err != nil {
		t.Fatal(err)
	}

	defer runtime.Close()

	draft := runtime.GrammarFromRecipe(traqRecipe).RemovePlugin(extensions.SyntaxMath)
	parser, err := draft.Build(ctx)
	if err != nil {
		t.Fatal(err)
	}

	defer parser.Close()

	parsed, err := parser.ParseInlineWithSyntax(ctx, fixture.Source)
	if err != nil {
		t.Fatal(err)
	}

	var wire struct {
		Source   string `json:"source"`
		Children []any  `json:"children"`
	}

	if err := json.Unmarshal(parsed.Document.JSON(), &wire); err != nil {
		t.Fatal(err)
	}

	if wire.Source != fixture.Source || !reflect.DeepEqual(wire.Children, fixture.Children) {
		t.Fatalf("unexpected AST: %s", parsed.Document.JSONText())
	}

	if parsed.Syntax.Nodes[1] == nil || !reflect.DeepEqual(parsed.Syntax.Nodes[1].Markers, fixture.Markers) {
		t.Fatalf("unexpected source facts: %#v", parsed.Syntax.Nodes[1])
	}

	renderer, err := runtime.NewPlainTextRenderer(ctx, traqruntime.PlainTextOptions{})
	if err != nil {
		t.Fatal(err)
	}

	defer renderer.Close()

	pending := parser.ParseInline(fixture.Source)
	ast := pending.Materialize()
	renderer.Render(pending)
	result, err := pending.Collect(ctx)
	if err != nil {
		t.Fatal(err)
	}

	processed, err := ast.Get(result)
	if err != nil {
		t.Fatal(err)
	}

	if processed.JSONText() != parsed.Document.JSONText() {
		t.Fatalf("collected AST used a different grammar: %s", processed.JSONText())
	}

	draft.RemovePlugin(extensions.SyntaxMath)
	_, err = draft.Build(ctx)
	var failure *markdown.Error
	if !errors.As(err, &failure) || failure.Code != markdown.ErrorCodeInvalidRequest || failure.Path != "$.edits[1]" {
		t.Fatalf("expected the second edit to fail, got %v", err)
	}

	catalog, err := runtime.GetGrammarCatalog()
	if err != nil {
		t.Fatal(err)
	}

	var common markdown.PluginSpec

	for _, plugin := range catalog.PluginExports {
		if plugin.Group+"/"+plugin.Member == commonmark.SyntaxCore {
			common = catalog.Plugins[plugin.ID]
			break
		}
	}

	rebuilt, err := runtime.GrammarFromComposition(markdown.Composition{
		Groups:  catalog.Groups,
		Plugins: []markdown.PluginSpec{common},
		Order:   common.Rules,
	}).Build(ctx)
	if err != nil {
		t.Fatal(err)
	}

	defer rebuilt.Close()

	document, err := rebuilt.ParseInline(fixture.Source).AST(ctx)
	if err != nil {
		t.Fatal(err)
	}

	if document.JSONText() != parsed.Document.JSONText() {
		t.Fatalf("composition used a different grammar: %s", document.JSONText())
	}
}
