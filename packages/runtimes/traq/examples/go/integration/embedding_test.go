package integration

import (
	"context"
	"encoding/json"
	"os"
	"testing"

	"github.com/traPtitech/traq-flavored-markdown/packages/runtimes/traq/go"
)

func TestEmbeddingFixtures(t *testing.T) {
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

	extractor, err := runtime.NewExtractor(ctx, traqruntime.ExtractorOptions{})

	if err != nil {
		t.Fatal(err)
	}

	raw, err := os.ReadFile("../../../../../sdk/tests/fixtures/embedding.json")

	if err != nil {
		t.Fatal(err)
	}

	var fixtures [][2]string

	if err := json.Unmarshal(raw, &fixtures); err != nil {
		t.Fatal(err)
	}

	identities := map[traqruntime.ReferenceKind]map[string]string{
		"user": {
			"a":                                "dfdff0c9-5de0-46ee-9721-2525e8bb3d44",
			"takashi_trap":                     "dfdff0c9-5de0-46ee-9721-2525e8bb3d45",
			"takashi_trape":                    "dfdff0c9-5de0-46ee-9721-2525e8bb3d46",
			"very_long_long_long_long_lo_name": "dfdff0c9-5de0-46ee-9721-2525e8bb3d47",
		},
		"group": {
			"okあok":         "dfabf0c9-5de0-46ee-9721-2525e8bb3d45",
			"takashi_trapo": "dfabf0c9-5de0-46ee-9721-2525e8bb3d46",
			"a\"}":          "dfabf0c9-5de0-46ee-9721-2525e8bb3d45",
		},
		"channel": {
			"a": "ea452867-553b-4808-a14f-a47ee0009ee6",
		},
	}

	resolve := func(kind traqruntime.ReferenceKind, name string) (string, bool) {
		id, ok := identities[kind][name]
		return id, ok
	}

	parser, err := runtime.NewParser(ctx, traqRecipe)

	if err != nil {
		t.Fatal(err)
	}

	for _, fixture := range fixtures {
		document, err := parser.Parse(fixture[0]).AST(ctx)

		if err != nil {
			t.Fatal(err)
		}

		output, err := extractor.ExtractDocument(ctx, document)

		if err != nil {
			t.Fatal(err)
		}

		actual, err := traqruntime.EmbedReferences(fixture[0], output.ReferenceEmbedding, resolve)

		if err != nil {
			t.Fatal(err)
		}

		if actual != fixture[1] {
			t.Errorf("source %q\ngot  %s\nwant %s", fixture[0], actual, fixture[1])
		}
	}
}
