package markdown

import (
	"context"
	"errors"

	"testing"

	"github.com/traPtitech/traq-flavored-markdown/packages/core/go/ast"
)

func TestDocumentLimitsMatchGeneratedNativeContract(t *testing.T) {
	if actual := ast.DefaultLimits(); actual != documentLimits {
		t.Fatalf("Go document limits %+v differ from native contract %+v", actual, documentLimits)
	}
}

func TestSDKSourceErrors(t *testing.T) {
	source, err := NewSourceText("é")
	if err != nil {
		t.Fatal(err)
	}

	_, sliceErr := source.Slice(Span{Start: 1, End: 2})
	_, replaceErr := source.Replace([]SourceEdit{{Span: Span{End: 2}, Text: "\xff"}})
	for _, check := range []struct {
		err  error
		code ErrorCode
	}{{sliceErr, ErrorCodeInvalidDocument}, {replaceErr, ErrorCodeInvalidUTF8}} {
		var detail *Error
		var validation *ValidationError
		if !errors.As(check.err, &detail) || detail.Code != check.code || !errors.As(check.err, &validation) {
			t.Errorf("expected SDK error %s with AST details, got %v", check.code, check.err)
		}
	}
}

func TestZeroAndNilResources(t *testing.T) {
	ctx := context.Background()
	var nilRuntime *Runtime
	var nilParser *Parser

	for _, resource := range []interface{ Close() error }{
		nilRuntime, &Runtime{}, nilParser, &Parser{},
	} {
		if err := resource.Close(); err != nil {
			t.Fatal(err)
		}
	}

	_, constructErr := nilRuntime.NewGrammarBuilder(GrammarRecipe{}).Build(ctx)
	_, parseErr := nilParser.Parse("").AST(ctx)

	for _, err := range []error{constructErr, parseErr} {
		var detail *Error
		if !errors.As(err, &detail) || detail.Code != ErrorCodeDisposed {
			t.Errorf("expected a disposed error, got %v", err)
		}
	}
}
