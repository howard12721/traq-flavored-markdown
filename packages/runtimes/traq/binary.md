# Binary document transport

Each frame carries one immutable Markdown document. The parser, renderer,
extractor and editor use the same zero-based preorder IDs. A node owns the
half-open range from its ID through its exclusive subtree end. Advancing by
one visits the next node in preorder. Advancing to the subtree end skips
all descendants. A node at that position is a sibling if it has the same
parent. Editing and validating a draft creates a new ID space.

Frames are transient values for a runtime and bindings built together.
The [frame definition](../../../tools/contracts/model/frame.ts) drives the Rust,
Go, Kotlin and TypeScript field offsets, sizes and marker tags. The contract hash
includes this definition and the ordered payload layouts. The four-byte
tag distinguishes documents from JSON on operations that can return either.

## Frame

All fixed-width integers are unsigned little-endian. The first 24 bytes
describe the sections that follow in table order.

| Offset | Size | Field                                                                              |
| ------ | ---- | ---------------------------------------------------------------------------------- |
| 0      | 4    | ASCII `TFMB`                                                                       |
| 4      | 4    | Node count N, followed after the header by N records of 20 bytes each              |
| 8      | 4    | Payload section length in bytes                                                    |
| 12     | 4    | Syntax section length in bytes, zero when absent                                   |
| 16     | 4    | Original UTF-8 source length in bytes, or `0xffffffff` to reuse the request source |
| 20     | 4    | JSON projection results array length in bytes, zero when absent                    |

The total must match the received byte length exactly. Wasm parse replies
reuse the request source. Native replies and projections include it.
A standalone frame for extraction or rendering includes the source and
has zero syntax and results lengths. Configurations, errors and operations
returning only projection results use UTF-8 JSON envelopes.

## Records

| Offset | Size | Field                                       |
| ------ | ---- | ------------------------------------------- |
| 0      | 2    | Kind index into the runtime's `layout`      |
| 2      | 2    | Parent ID or `0xffff` for a root            |
| 4      | 2    | Exclusive subtree end                       |
| 6      | 2    | Flags                                       |
| 8      | 4    | Inclusive source byte start                 |
| 12     | 4    | Exclusive source byte end                   |
| 16     | 4    | Byte offset relative to the payload section |

The first payload starts at offset zero. The following record's offset or
the payload section length terminates each payload. Empty payloads share an
offset. Flag zero selects the declared layout. Flag one is valid only for
`commonmark.text` with an empty payload. Its value is the exact UTF-8 slice
of the source. Escapes and entities whose text differs use flag zero.

Check the enclosing subtree, depth and sibling order as each record arrives.
Spans must lie on UTF-8 boundaries inside their parent and siblings must be
disjoint and ordered. Validate typed payloads and child policies before
exposing a document. The bundled runtime limits source to 65,536 bytes,
node count to 16,384, depth to 64 and each ABI message to 1 MiB.
Use the negotiated limits for custom artifacts.

## Payloads

The [layout generator](../../../tools/contracts/model/binary.ts) derives
ordered kind, field and variant tables from Rust node contracts. Use the
layout in the loaded runtime's contract metadata. Adding a kind can shift the indices.

Lengths, counts, variant indices and unsigned integers use canonical unsigned
LEB128 bounded to 32 bits. Strings store a byte length and UTF-8 bytes.
Booleans and presence tags are one byte, zero or one. Floating-point numbers
use finite IEEE 754 binary64 in little-endian order.

- Objects concatenate values in field order. Literal strings are implicit.
- Enums store the variant index. A tagged choice stores the selected index
  followed by its fields. The literal `type` field comes from the layout.
- Nullable fields store a presence tag and the value when present.
- Arrays store a count followed by each element.

## Syntax

Read one presence tag for each node ID. A present entry contains an array
of content spans followed by an array of markers. An array of detached
markers follows the last entry. These include definitions with no AST node.

Spans store absolute start and end byte positions as unsigned LEB128.
Each marker stores a byte tag followed by a span array. Tags zero through
five designate open, close, prefix, info, separator and definition in that
order. A prefix additionally carries the column count and text string.

## Measurements

### Same-build transport and payload decoding

The following local samples compare the packaged runtime at `830d2ff7` with
the current implementation using the same 720-node input described below.

| Metric per call                |  Previous |   Current |
| ------------------------------ | --------: | --------: |
| Go AST                         |   7.49 ms |   5.91 ms |
| Go AST allocated bytes         | 2,050,444 | 1,214,351 |
| Go AST allocations             |    30,704 |    21,023 |
| Go with syntax                 |   8.95 ms |   6.84 ms |
| Go with syntax allocated bytes | 2,138,534 | 1,302,113 |
| Go with syntax allocations     |    33,065 |    23,384 |
| TypeScript AST                 |   2.37 ms |   2.44 ms |
| TypeScript with syntax         |   4.11 ms |   4.01 ms |

Go uses the median of three runs of 50 calls. Generated Go decoders handle
empty objects and single required unconstrained strings directly. Other
payloads use JSON validation. Rust reads inline text directly. TypeScript
skips creating a payload reader for source slices. Alternating both SDKs
in Bun for nine batches of 50 calls after 20 warmups gave small timing
differences in opposite directions. The Wasm module grew by 437 bytes
to 2,468,632 bytes.

### Historical JSON comparison

The test input repeats a heading, quoted emphasis, link, stamp and list
40 times, yielding 2,920 UTF-8 bytes and 720 nodes. The following measurements
are local samples on Windows x64, Intel Core i7-13620H, Bun 1.4.2 and Go 1.26.4.
They compare the previous packaged runtime at `7417f10f` with the binary build at `830d2ff7`.
Initialization and compilation are excluded.

| Measurement                  |        JSON |      Binary |
| ---------------------------- | ----------: | ----------: |
| Wasm module                  | 2,425,749 B | 2,468,195 B |
| Wasm parse reply             |    73,341 B |    16,184 B |
| Wasm parse reply with syntax |   133,595 B |    23,940 B |
| Wasm parse call              |    0.949 ms |    0.684 ms |
| Wasm parse call with syntax  |    1.422 ms |    0.819 ms |
| TypeScript SDK AST           |     3.04 ms |     2.51 ms |
| TypeScript SDK with syntax   |     5.38 ms |     4.14 ms |
| Go SDK AST                   |    20.23 ms |     6.56 ms |
| Go SDK with syntax           |    35.31 ms |     7.44 ms |

The Wasm call includes writing the input and obtaining a response view.
SDK timings include decoding and validating the document. Bun timings use
the median of five batches of 50 calls after 15 warmups. Go timings use
the median of three 50-call runs. The same Go benchmark was copied into
the baseline source archive for comparison. Go AST allocations fell from
about 7.11 MB to 2.05 MB per call. The Go host used the generated
JSON validators for individual payloads. Rust uses intermediate Serde values
for complex payloads. These costs are included.

A separate native release run compared both codecs on the same finished Rust
document, including source bytes. JSON used 73,334 bytes and the binary format used
19,104 bytes. Over 200 iterations, encoding averaged 220 µs and 109 µs
respectively. Decoding averaged 919 µs and 158 µs. These results describe
one workload. Small messages, different node mixes and other engines may
give different results.

Run the benchmarks from the repository root after building the runtime.

```sh
cargo test -p traq-markdown-wasm --release benchmark_pipeline_stages -- --ignored --nocapture
bun packages/runtimes/traq/scripts/benchmark.ts
go test ./packages/runtimes/traq/go -run '^$' -bench '^BenchmarkDocument$' -count 3 -benchtime 50x
```
