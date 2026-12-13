package traqruntime

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/traPtitech/traq-flavored-markdown/packages/sdk/go"
)

func TestConfigurationBoundsBeforeEncodingAndInstantiation(t *testing.T) {
	// A zero Runtime has no Wasm host. Oversized options must fail before using it.
	runtime := &Runtime{}
	origin := strings.Repeat("x", inputBytes+1)
	_, extractorErr := runtime.NewExtractor(context.Background(), ExtractorOptions{Origin: origin})
	_, rendererErr := runtime.NewPlainTextRenderer(context.Background(), PlainTextOptions{Origin: origin})

	for _, err := range []error{extractorErr, rendererErr} {
		var detail *markdown.Error

		if !errors.As(err, &detail) || detail.Code != "resource_limit" || detail.Resource != "input_bytes" {
			t.Fatalf("expected bounded configuration failure, got %v", err)
		}
	}
}

func TestEmbeddingPreservesSourceBytesAndPreflightsCandidates(t *testing.T) {
	source := "\ufeff@é\r\n\x00"
	plan := ReferenceEmbeddingPlan{Candidates: []ReferenceEmbeddingCandidate{{Kind: ReferenceKindUser, Name: "é", Raw: "@é", Start: 3, End: 6}}}
	unchanged, err := EmbedReferences(source, ReferenceEmbeddingPlan{}, func(ReferenceKind, string) (string, bool) { t.Fatal("unexpected resolver"); return "", false })

	if err != nil || unchanged != source {
		t.Fatalf("no-op %q %v", unchanged, err)
	}

	result, err := EmbedReferences(source, plan, func(ReferenceKind, string) (string, bool) { return "caller-defined-id", true })

	if err != nil || !strings.HasPrefix(result, "\ufeff!{") || !strings.HasSuffix(result, "\r\n\x00") {
		t.Fatalf("%q %v", result, err)
	}

	plan.Candidates = append(plan.Candidates, ReferenceEmbeddingCandidate{Kind: ReferenceKindUser, Raw: "bad", Start: 4, End: 99})
	calls := 0

	if _, err := EmbedReferences(source, plan, func(ReferenceKind, string) (string, bool) { calls++; return "id", true }); err == nil || calls != 0 {
		t.Fatalf("malformed candidate passed resolver: %v, calls=%d", err, calls)
	}

	plan.Candidates = plan.Candidates[:1]

	if _, err := EmbedReferences(source, plan, func(ReferenceKind, string) (string, bool) { return string([]byte{0xff}), true }); err == nil {
		t.Fatal("accepted lossy identifier")
	}
}

func TestEmbeddingResolverCannotChangeValidatedPlan(t *testing.T) {
	plan := ReferenceEmbeddingPlan{Candidates: []ReferenceEmbeddingCandidate{
		{Kind: ReferenceKindUser, Name: "a", Raw: "@a", Start: 0, End: 2},
		{Kind: ReferenceKindUser, Name: "b", Raw: "@b", Start: 3, End: 5},
	}}

	var seen []string

	output, err := EmbedReferences("@a @b", plan, func(_ ReferenceKind, name string) (string, bool) {
		seen = append(seen, name)
		plan.Candidates[1].End = 1000
		plan.Candidates[1].Name = "changed"
		return name, true
	})

	if err != nil || strings.Join(seen, ",") != "a,b" || !strings.Contains(output, `"id":"b"`) {
		t.Fatalf("plan changed after validation: %q %+v %v", output, seen, err)
	}
}

func TestZeroAndNilResources(t *testing.T) {
	ctx := context.Background()
	var nilRuntime *Runtime

	var nilExtractor *Extractor
	var nilRenderer *PlainTextRenderer

	for _, resource := range []interface{ Close() error }{
		nilRuntime, &Runtime{}, nilExtractor, &Extractor{},
		nilRenderer, &PlainTextRenderer{},
	} {
		if err := resource.Close(); err != nil {
			t.Fatal(err)
		}
	}

	document, err := markdown.NewDocument(&markdown.MutableDocument{}, nil)
	if err != nil {
		t.Fatal(err)
	}

	_, extractErr := nilExtractor.ExtractDocument(ctx, document)
	_, renderErr := nilRenderer.RenderDocument(ctx, document)
	for _, err := range []error{extractErr, renderErr} {
		var detail *markdown.Error
		if !errors.As(err, &detail) || detail.Code != markdown.ErrorCodeDisposed {
			t.Errorf("expected a disposed error, got %v", err)
		}
	}
}
