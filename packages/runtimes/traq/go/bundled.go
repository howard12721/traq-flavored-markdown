package traqruntime

import (
	"context"
	_ "embed"

	"github.com/traPtitech/traq-flavored-markdown/packages/profiles/traq/go"
	"github.com/traPtitech/traq-flavored-markdown/packages/sdk/go"
)

// bundledWasm is synchronized with the runtime build before each release.
//
//go:embed parser.wasm
var bundledWasm []byte

// NewRuntime opens the bundled Wasm with the traQ profile's payload factory.
func NewRuntime(ctx context.Context) (*Runtime, error) {
	runtime, err := markdown.NewRuntime(ctx, bundledWasm, traqprofile.NewPayload, ProcessingExtension())
	if err != nil {
		return nil, err
	}

	return AttachProcessing(runtime), nil
}
