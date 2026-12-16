# traQ Markdown examples

Run `bun install --frozen-lockfile` and `bun run build` at the repository root to
prepare the TypeScript packages and Wasm. The Rust examples use the native crates.
The Kotlin examples use JDK 21, rustup and a C++17 compiler. Gradle builds
the [JNI library](../../packages/runtimes/traq/kotlin/README.md#jvm) automatically.

| Example       | What it shows                                                              | TypeScript                                | Go                                  | Rust                                | Kotlin                        |
| ------------- | -------------------------------------------------------------------------- | ----------------------------------------- | ----------------------------------- | ----------------------------------- | ----------------------------- |
| `00_parse`    | Parse blocks and inline Markdown. Read source spans and a typed node.      | [00_parse.ts](typescript/00_parse.ts)     | [00_parse](go/00_parse/main.go)     | [00_parse.rs](rust/00_parse.rs)     | [00_parse.kt][kt-parse]       |
| `01_process`  | Collect attachment IDs and render plain text from a single parse.          | [01_process.ts](typescript/01_process.ts) | [01_process](go/01_process/main.go) | [01_process.rs](rust/01_process.rs) | [01_process.kt][kt-process]   |
| `02_render`   | Generate standard and condensed HTML with attachment cards.                | [02_render.ts](typescript/02_render.ts)   |                                     |                                     |                               |
| `03_grammar`  | Remove math from the traQ profile or add math to a new CommonMark grammar. | [03_grammar.ts](typescript/03_grammar.ts) | [03_grammar](go/03_grammar/main.go) | [03_grammar.rs](rust/03_grammar.rs) | [03_grammar.kt][kt-grammar]   |
| `04_syntax`   | Recover the exact content and delimiters of strong emphasis.               | [04_syntax.ts](typescript/04_syntax.ts)   | [04_syntax](go/04_syntax/main.go)   | [04_syntax.rs](rust/04_syntax.rs)   | [04_syntax.kt][kt-syntax]     |
| `05_edit`     | Plan a line break that continues an ordered list inside a quote.           | [05_edit.ts](typescript/05_edit.ts)       |                                     |                                     |                               |
| `06_edit_ast` | Edit a draft, update its UTF-8 span and render both snapshots.             |                                           |                                     |                                     | [06_edit_ast.kt][kt-edit-ast] |

[kt-parse]: kotlin/src/commonMain/kotlin/00_parse.kt
[kt-process]: kotlin/src/commonMain/kotlin/01_process.kt
[kt-grammar]: kotlin/src/commonMain/kotlin/03_grammar.kt
[kt-syntax]: kotlin/src/commonMain/kotlin/04_syntax.kt
[kt-edit-ast]: kotlin/src/commonMain/kotlin/06_edit_ast.kt

Start with `00_parse` to see the basic flow. To run another example from the
repository root, substitute its numbered name in the corresponding command.

```sh
bun run examples/traq/typescript/00_parse.ts
go -C examples/traq/go run ./00_parse
cargo run -p traq-markdown-example --bin 00_parse
./gradlew -q :examples:jvmRun --args=00_parse
```

Each Kotlin example in `commonMain` uses `withParser` to release the parser
when its block ends. Run `./gradlew -q :examples:jvmRun` to try all five
with the [JVM launcher](kotlin/src/jvmMain/kotlin/Main.kt).

The TypeScript, Go and Kotlin `03_grammar` examples also list the plugins from
the grammar catalog. The TypeScript examples open the bundled runtime through
`@traq-flavored-markdown/runtime-traq/node`. The [Go launcher](go/internal/example/runtime.go)
uses the bundled runtime by default and accepts another compatible Wasm artifact.
The Go programs accept `-wasm /absolute/path/to/parser.wasm` after the example directory.

Run all four languages from the repository root with `bun run examples`.
To run one language, use `bun run --cwd examples/traq example:ts`,
`bun run --cwd examples/traq example:go`, `bun run --cwd examples/traq example:rust`
or `bun run --cwd examples/traq example:kotlin`.
