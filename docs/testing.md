# Testing and compatibility

Run `bun run check` before submitting a broad change. CI splits its checks
across jobs. TypeScript, corpus, architecture, and package checks run on Ubuntu
and Windows; the remaining checks run on Ubuntu.

`bun run test:rust` first builds each workspace library independently with every
combination of its declared features, then runs the workspace tests and doctests
with all features. Independent builds catch missing dependency-feature
propagation that workspace feature unification can otherwise hide.

`bun run lint:rust` runs Clippy for all workspace targets and features. Its Node
runner sets `CARGO_BUILD_WARNINGS=deny`, enforcing warning-free CI with Cargo
1.97+ without changing compiler flags or invalidating build caches. CI uses the
same runner.

Every Rust crate inherits the selected lint policy from `workspace.lints` in
the root `Cargo.toml`. The policy favors named module files, explicit lifetimes
in type paths, documented lint exceptions, checked use of self-returning APIs,
and `find_map` for the first matching conversion. Keep exceptions as narrow as
their reason permits. Use `expect` when a warning should remain present; use a
reasoned `allow` when a shared file legitimately differs across build targets.

## Choose the smallest useful check

| Change                     | Check                                                                |
| -------------------------- | -------------------------------------------------------------------- |
| Formatting-only change     | `bun run format:check`                                               |
| TypeScript implementation  | `bun run typecheck` and the relevant package test command            |
| Rust contracts or grammar  | `bun run build`, review generated files, then `bun run check`        |
| Go or Wasm behavior        | Build first, then run the affected Go tests                          |
| Go module dependencies     | `bun run check:go-mod-tidy`                                          |
| Go module distribution     | `bun run check:go-consumer` after building the SDK                   |
| Go concurrency             | `go -C packages/sdk/go test -race ./...` with a supported C compiler |
| Native Kotlin bindings     | [Gradle tests for JVM, Android, and iOS][kotlin-tests]               |
| Published API or packaging | `bun run check:package`                                              |
| Parser compatibility       | Fixture tests and, where appropriate, corpus comparison              |
| HTML, CSS, or viewer state | `bun run test:browser` after building all packages                   |

[kotlin-tests]: ../packages/runtimes/traq/kotlin/README.md#build-and-test

`check:package` packs all six public packages into a temporary consumer and
verifies public declarations, AST parsing, HTML, CSS, and the Wasm digest. It
removes temporary files and archives after the run.

Go tests execute the built Wasm. If the artifact changes, use `-count=1` for an
individual Go test invocation to avoid stale cache results.

`check:go-mod-tidy` runs `go mod tidy` on a temporary copy of each workspace Go
module's manifest with `GOWORK=off`. It reports the expected `go.mod` when
dependencies need updating. Local replacements in the temporary copies let the
check resolve internal modules before their release tags exist.

`check:go-consumer` creates a temporary module outside the repository with
`GOWORK=off`, loads the Go SDK and the Wasm from `runtime-traq`, and parses a message. It
uses local replacements only in that temporary consumer; the published modules
have no replacements. The release workflow repeats the check against the pushed
Go tags without local replacements.

## Generated sources

`bun run check:generated` generates into an isolated directory and compares all
managed output paths and contents with the checkout. The full check performs
the same check and compares the tracked Go Wasm's source fingerprint, semantic
contract, and ABI with the newly built SDK artifact. Generated TypeScript, Go,
and Kotlin files and `packages/runtimes/traq/go/parser.wasm` are committed.
Review their diffs and regenerate them from their sources.

## Resource-specific suites

`bun run test:typescript` executes the following suites serially. Each can also
be selected directly while iterating; the suite classifier is in
`tools/workspace/testing/suites.ts`. Its include/exclude globs declare each suite's
resources explicitly. Every discovered test must match exactly one suite;
unclassified or overlapping files fail before any test runs. Keep package-level
tests next to the package implementation. Put tests that assemble public packages in `tests/integration/typescript` or
`tests/integration/go`, and package installation probes in
`tests/package-consumer`. Choose the TypeScript suite according to the
resources the test reads. CI also validates direct imports and workspace package
exports in TypeScript tests and examples.

The Vue editor's `.test.ts` files run separately in Vitest for SFC compilation
and jsdom. Its browser suite uses the public package exports, while model and
component unit tests can import private modules directly without publishing them.

| Command                    | Required resources                                                                                |
| -------------------------- | ------------------------------------------------------------------------------------------------- |
| `bun run test:unit`        | Built TypeScript and local fixtures; no Wasm or Go compiler                                       |
| `bun run test:assembly`    | Exported contracts, built packages, and CSS                                                       |
| `bun run test:codegen`     | Go compiler for temporary generated modules                                                       |
| `bun run test:workspace`   | Go module commands and temporary workspaces                                                       |
| `bun run test:wasm`        | Built packages and the runtime Wasm artifact                                                      |
| `bun run test:corpus`      | Built TypeScript packages, synthetic streams, and injected adapters                               |
| `bun run test:corpus:go`   | Independent Go worker plus synthetic SDK comparison after building Wasm                           |
| `bun run test:browser`     | Built packages and Chromium; DOM, CSS, adapter and viewer interactions                            |
| `bun run test:vue`         | Built SDK Wasm; editor model and Vue contracts in jsdom; part of `test:typescript`                |
| `bun run test:vue:browser` | Built packages; task demo and editor selection/Undo/IME in three browsers and two mobile profiles |

For the shortest independent loop, run `bun run build:typescript` and then
`bun run test:unit`. CI runs that loop in a separate job that does not install
Rust or Go. Compiler, workspace, and Wasm suites have explicit process budgets
and are not mixed into the pure runner.

Install Chromium once with `bunx playwright install chromium`. On Windows the
browser runner can also use an installed Edge or Chrome for local development.
CI installs Playwright's Chromium on Ubuntu. Browser fixtures use local synthetic
data and the built package modules; retained failure traces and screenshots live
in the ignored `test-results/` directory. The gallery checks plugin layout,
spoiler visibility, images, stamps, math/highlighting adapters, safe rendering,
and independent editing drafts. Install all three engines with
`bunx playwright install chromium firefox webkit` for `test:vue:browser`.
That suite uses port 4181 and generic host fixtures; application-specific
references, completion, paste and posting remain covered in S-UI. The corpus tests exercise query controls,
bootstrap failures, and resource-isolated preview behavior in a real DOM.

## Fixtures and corpus

The unmodified CommonMark specification data has one copy in
[tests/fixtures](../tests/fixtures/README.md). Frozen traQ AST and plain-text
expectations live in [tests/fixtures/traq](../tests/fixtures/traq/README.md).
Do not regenerate compatibility expectations from the parser under test. Keep
their source, provenance, and attribution intact. For the unreleased v1 grammar,
review an intentional semantic change against its source and an independent
specification before editing individual expectations; record that review in the
fixture notes. Released grammar IDs retain their accepted meaning.

Fixtures contain no production messages or credentials. Private corpus data
belongs in ignored `.private` directories. The [corpus tool](../tools/corpus/README.md)
documents collection, comparison, synthetic samples, and its self-contained
report. Native Rust and Go/Wasm run the frozen plain-text corpus.
TypeScript/Wasm covers extraction, and TypeScript covers HTML rendering.
The [Kotlin integration tests](../tests/integration/kotlin/src/jvmTest/kotlin/CompatibilityTest.kt)
check source spans, block and inline tree shapes and plain text with
`./gradlew :integration:jvmTest`. They also rebuild each tree from a mutable
draft. Run `./gradlew :core:jvmTest` for standalone document validation without
Rust. Run `./gradlew :sdk:jvmTest` to exercise the runtime SPI with an
in-memory backend and a custom schema. The `:runtime-traq:jvmTest` suite
compares TFMB frames from Kotlin with
the Rust parser output for both parse modes.

The [Kotlin mobile workflow](../.github/workflows/kotlin-mobile.yml) runs
Android host tests, packages both JNI libraries in the AAR and exercises the
packaged library on an x86_64 Android emulator. On macOS it
compiles for iOS devices and runs the common tests on the iOS simulator.
Run `./gradlew :runtime-traq:connectedAndroidDeviceTest` locally to test the
packaged Android library on a connected device or emulator.

## Property and performance checks

The grammar's generated-source tests compare normal parsing with syntax capture
and check recursive shape and UTF-8 span boundaries. Go document fuzzing checks
codec round trips and immutable snapshots.

Run performance comparisons on the same machine and toolchain:

```sh
cargo test -p traq-markdown-wasm --release benchmark_pipeline_stages -- --ignored --nocapture
cd packages/core/go
go test ./ast -run '^$' -bench 'Benchmark(DecodeDocument|DocumentTransport)$' -benchmem
go test ./ast -run '^$' -fuzz '^FuzzDocumentRoundtrip$' -fuzztime=30s
```

The native benchmark measures parse, syntax capture, codec, and processing stages
separately. Go benchmarks cover wide/deep documents and repeated transport. These
are manual comparison baselines; timings depend on the host.

Vue's plain input model fixture and reference codec require only built TypeScript.
Run `bun run --cwd packages/vue-editor test typescript/tests/model/editor.test.ts`
for that loop. Markdown fixtures explicitly add the real Wasm parser and renderer.
