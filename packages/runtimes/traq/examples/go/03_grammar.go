//go:build ignore

package main

import (
	"context"
	"fmt"
	"strings"

	"traq-markdown-example/internal/example"

	commonmark "github.com/traPtitech/traq-flavored-markdown/packages/plugins/commonmark/go"
	extensions "github.com/traPtitech/traq-flavored-markdown/packages/plugins/extensions/go"
	traqprofile "github.com/traPtitech/traq-flavored-markdown/packages/profiles/traq/go"
	traqruntime "github.com/traPtitech/traq-flavored-markdown/packages/runtimes/traq/go"
	markdown "github.com/traPtitech/traq-flavored-markdown/packages/sdk/go"
)

func main() {
	example.Run(compareGrammars)
}

func compareGrammars(ctx context.Context, runtime *traqruntime.Runtime) error {
	catalog, err := runtime.GetGrammarCatalog()
	if err != nil {
		return err
	}

	plugins := make([]string, 0, len(catalog.PluginExports))

	for _, plugin := range catalog.PluginExports {
		plugins = append(plugins, plugin.Group+"/"+plugin.Member)
	}

	fmt.Println("Plugins provided by this Wasm:", strings.Join(plugins, ", "))

	standard := runtime.NewGrammarBuilder(traqprofile.V1())
	withoutMath := runtime.NewGrammarBuilder(traqprofile.V1()).RemovePlugin(extensions.SyntaxMath)

	commonmarkWithMath := runtime.NewGrammarBuilder(markdown.GrammarRecipe{}).
		AddPlugin(commonmark.SyntaxCore).
		AddPlugin(extensions.SyntaxMath)

	for _, variant := range []struct {
		label string
		draft *markdown.GrammarBuilder
	}{
		{"traQ v1", standard},
		{"traQ v1 without math", withoutMath},
		{"CommonMark with math", commonmarkWithMath},
	} {
		parser, err := variant.draft.Build(ctx)
		if err != nil {
			return err
		}

		document, err := parser.ParseInline("$x^2$").AST(ctx)
		if err != nil {
			return err
		}

		fmt.Printf("%s: %s\n", variant.label, document.Children()[0].Kind())
	}

	return nil
}
