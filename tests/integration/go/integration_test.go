package integration

import (
	"os"
	"testing"

	extensions "github.com/traPtitech/traq-flavored-markdown/packages/plugins/extensions/go"
	"github.com/traPtitech/traq-flavored-markdown/packages/profiles/traq/go"
	"github.com/traPtitech/traq-flavored-markdown/packages/sdk/go"
)

func TestProfilePayloadFactoryAcceptsLegacyTableKind(t *testing.T) {
	if _, ok := traqprofile.NewPayload("extensions.table_header_row").(*extensions.HeaderRow); !ok {
		t.Fatal("legacy table row failed to resolve through the profile factory")
	}
}

var traqRecipe = traqprofile.V1()
var commonMarkRecipe = markdown.GrammarRecipe{
	Plugins: []string{"commonmark/core", "commonmark/html"},
	Before: []markdown.RulePrecedence{
		{Phase: "inline", Rule: "commonmark/html/html", Anchor: "commonmark/core/entity"},
		{Phase: "block", Rule: "commonmark/html/html", Anchor: "commonmark/core/heading"},
	},
}

func readWasm(t *testing.T) []byte {
	t.Helper()
	bytes, err := os.ReadFile("../../../packages/runtimes/traq/go/parser.wasm")

	if err != nil {
		t.Fatal(err)
	}

	return bytes
}
