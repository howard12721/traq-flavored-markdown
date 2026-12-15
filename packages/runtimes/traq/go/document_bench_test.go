package traqruntime

import (
	"strings"
	"testing"

	"github.com/traPtitech/traq-flavored-markdown/packages/profiles/traq/go"
)

func BenchmarkDocument(b *testing.B) {
	ctx := b.Context()
	runtime, err := NewRuntime(ctx)
	if err != nil {
		b.Fatal(err)
	}
	defer runtime.Close()

	parser, err := runtime.NewParser(ctx, traqprofile.V1())
	if err != nil {
		b.Fatal(err)
	}
	defer parser.Close()

	source := strings.Repeat("## 日😀\n\n> **bold** and [link](https://example.com) :stamp:\n\n- a\n- b\n\n", 40)

	b.Run("AST", func(b *testing.B) {
		b.ReportAllocs()

		for b.Loop() {
			if _, err := parser.Parse(source).AST(ctx); err != nil {
				b.Fatal(err)
			}
		}
	})

	b.Run("Syntax", func(b *testing.B) {
		b.ReportAllocs()

		for b.Loop() {
			if _, err := parser.ParseWithSyntax(ctx, source); err != nil {
				b.Fatal(err)
			}
		}
	})
}
