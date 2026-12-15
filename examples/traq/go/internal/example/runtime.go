package example

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"os"

	"github.com/traPtitech/traq-flavored-markdown/packages/profiles/traq/go"
	"github.com/traPtitech/traq-flavored-markdown/packages/runtimes/traq/go"
	"github.com/traPtitech/traq-flavored-markdown/packages/sdk/go"
)

func Run(demo func(context.Context, *traqruntime.Runtime) error) {
	wasmPath := flag.String("wasm", "", "optional path to a compatible Wasm artifact")
	flag.Parse()

	if err := run(context.Background(), *wasmPath, demo); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(ctx context.Context, wasmPath string, demo func(context.Context, *traqruntime.Runtime) error) (err error) {
	runtime, err := openRuntime(ctx, wasmPath)
	if err != nil {
		return err
	}

	defer func() { err = errors.Join(err, runtime.Close()) }()

	return demo(ctx, runtime)
}

func openRuntime(ctx context.Context, wasmPath string) (*traqruntime.Runtime, error) {
	if wasmPath == "" {
		return traqruntime.NewRuntime(ctx)
	}

	wasm, err := os.ReadFile(wasmPath)
	if err != nil {
		return nil, err
	}

	runtime, err := markdown.NewRuntime(ctx, wasm, traqprofile.NewPayload, traqruntime.ProcessingExtension())
	if err != nil {
		return nil, err
	}

	return traqruntime.AttachProcessing(runtime), nil
}
