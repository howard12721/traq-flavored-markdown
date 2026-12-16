# traQ-Flavored Markdown

Markdown parsing, rendering and extraction for traQ, implemented in Rust with
TypeScript, Go, and [Kotlin Multiplatform](packages/runtimes/traq/kotlin/README.md)
bindings. The repository groups code by responsibility, then
by language within each package.

| Directory                                                            | Responsibility                                                    | npm package                                 |
| -------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------- |
| [packages/core](packages/core/README.md)                             | Grammar-independent AST, parser, renderer, extractor and codec    | `@traq-flavored-markdown/core`              |
| [packages/plugins/commonmark](packages/plugins/commonmark/README.md) | CommonMark grammar, contracts, and rendering                      | `@traq-flavored-markdown/plugin-commonmark` |
| [packages/plugins/extensions](packages/plugins/extensions/README.md) | Optional tables, math, mark, strikethrough, and linkify           | `@traq-flavored-markdown/plugin-extensions` |
| [packages/plugins/traq](packages/plugins/traq/README.md)             | traP references, stamps, spoilers and their rendering/extraction  | `@traq-flavored-markdown/plugin-traq`       |
| [packages/syntax-support](packages/syntax-support/README.md)         | Shared Rust syntax conventions                                    |                                             |
| [packages/profiles/traq](packages/profiles/traq/README.md)           | traQ v1 grammar recipe, message rendering, and editor policy      | `@traq-flavored-markdown/profile-traq`      |
| [packages/sdk](packages/sdk/README.md)                               | Host bindings and grammar configuration                           | `@traq-flavored-markdown/sdk`               |
| [packages/runtimes/traq](packages/runtimes/traq/README.md)           | Bundled traQ WebAssembly, native C ABI, and host bindings         | `@traq-flavored-markdown/runtime-traq`      |
| [packages/vue-editor](packages/vue-editor/README.md)                 | Vue reference input with host-owned reference data and completion | `@traq-flavored-markdown/vue-editor`        |

## Install from npm

Use Node 26 with npm 12.2.1. For the traQ profile, install the runtime, the SDK, the profile
and the plugin packages that supply the application's AST contracts:

```sh
npm install @traq-flavored-markdown/sdk @traq-flavored-markdown/runtime-traq @traq-flavored-markdown/profile-traq
npm install @traq-flavored-markdown/plugin-commonmark @traq-flavored-markdown/plugin-extensions @traq-flavored-markdown/plugin-traq
```

Plugins are composable syntax and AST processing components. The traQ profile
specifies how those components are combined. The npm names are
independent of directory names; Go module paths follow their directories.
They can be installed and composed independently, but release with one shared version.

When upgrading from a release that used the `<name>-plugin` naming convention,
update direct dependencies and import specifiers to `plugin-<name>`.

The Vue editor is a browser integration package. Its reference payloads and
completion UI are supplied by the host; the standalone task example uses no
traQ application stores or entity types. It depends on the SDK, while the SDK
and lower layers remain independent of Vue and Tiptap.

## Development

Install workspace dependencies, then run the full local check:

```sh
bun install --frozen-lockfile
bun run check
```

See [CONTRIBUTING](CONTRIBUTING.md) for the development, verification, and
release guides. The SDK contains the host API. The traQ runtime contains the
[runnable examples](examples/traq/README.md).
