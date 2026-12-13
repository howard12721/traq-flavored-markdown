package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"os"
	"time"

	before "corpuscomparison/go-before"
	commonmark "github.com/traPtitech/traq-flavored-markdown/packages/plugins/commonmark/go"
	extensions "github.com/traPtitech/traq-flavored-markdown/packages/plugins/extensions/go"
	traq "github.com/traPtitech/traq-flavored-markdown/packages/plugins/traq/go"
	"github.com/traPtitech/traq-flavored-markdown/packages/profiles/traq/go"
	"github.com/traPtitech/traq-flavored-markdown/packages/runtimes/traq/go"
	"github.com/traPtitech/traq-flavored-markdown/packages/sdk/go"
	worker "github.com/traPtitech/traq-flavored-markdown/tools/corpus/comparison/go"
)

func main() {
	planPath := flag.String("plan", "", "comparison plan JSON")
	flag.Parse()

	if *planPath == "" {
		fmt.Fprintln(os.Stderr, "-plan is required")
		os.Exit(1)
	}

	if err := compare(*planPath); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func compare(planPath string) (err error) {
	data, err := os.ReadFile(planPath)
	if err != nil {
		return err
	}

	plan, err := worker.ParsePlan(data)
	if err != nil {
		return err
	}

	if _, compared := plan.Provenance.Before["plainText"]; !compared {
		return fmt.Errorf("plain-text comparison is not selected")
	}

	started := time.Now()
	before.SetOrigin(plan.Origin)
	beforeMS := float64(time.Since(started).Nanoseconds()) / 1e6
	bytes, err := os.ReadFile(plan.Wasm)
	if err != nil {
		return err
	}

	started = time.Now()
	ctx := context.Background()
	payloads := markdown.CombinePayloadFactories(commonmark.NewPayload, extensions.NewPayload, traq.NewPayload)
	runtime, err := traqruntime.NewRuntime(ctx, bytes, payloads)
	if err != nil {
		return err
	}

	defer func() { err = errors.Join(err, runtime.Close()) }()
	parser, err := runtime.NewParser(ctx, traqprofile.V1())
	if err != nil {
		return err
	}

	defer func() { err = errors.Join(err, parser.Close()) }()

	renderer, err := runtime.NewPlainTextRenderer(ctx, traqruntime.PlainTextOptions{Origin: plan.Origin})
	if err != nil {
		return err
	}

	defer func() { err = errors.Join(err, renderer.Close()) }()

	initialization := worker.Initialization{BeforeMS: beforeMS, AfterMS: float64(time.Since(started).Nanoseconds()) / 1e6}
	baseline := func(source string) (string, error) { return before.Parse(source).NotificationText(), nil }

	candidate := func(source string) (string, error) {
		document := parser.Parse(source)
		text := renderer.Render(document)
		result, err := document.Collect(ctx)
		if err != nil {
			return "", err
		}

		return text.Get(result)
	}

	result, err := worker.RunFiles(plan, baseline, candidate, initialization)
	if err != nil {
		return err
	}

	return json.NewEncoder(os.Stdout).Encode(result)
}
