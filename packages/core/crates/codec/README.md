# markdown-codec

JSON import and export for typed ASTs. The traQ runtime uses binary frames on its Wasm and C boundaries. Register the contract types used by a
distribution, then reuse the codec to encode and decode documents:

```rust
codec.register::<List>()?;
let json = codec.encode(&document)?;
let document = codec.decode(&json)?;
# Ok::<(), Box<dyn std::error::Error>>(())
```

Core has no fixed list of node types. A registered type implements `NodeData`,
`WireTypeKey`, `Serialize`, and `DeserializeOwned`; `#[derive(WireTypeKey)]` generates
its transport metadata. Each external plugin type declares its `NodeRole` and
owned payload byte count through `NodeData`, including every dynamic string.
Plugins and explicit contract-version IDs are not part of registration.

## Format and validation

Documents use `{ source, children }`; nodes use `{ kind, span, data, children }`.
Empty `children` are omitted. Payload data is serialized directly from its
contract type.

Decoding selects a registered concrete type from `kind`, then validates it and
the complete tree. It rejects unknown contracts, unknown or duplicate wrapper
fields, duplicate registrations, and invalid source positions. Payload field
handling is defined by the payload's serde implementation. Failed registration
does not change existing registrations, and registered keys are reused instead
of regenerated for every node.

## Compatibility and limits

AST JSON is an intermediate exchange format, not a persistent compatibility
format. Producers and consumers must share compatible definitions and generated
bindings; matching type keys alone do not guarantee payload compatibility.

Default limits are 8 MiB of JSON, 65,536 source bytes, 8 MiB of payload,
16,384 nodes, and depth 64. Encoding validates type, position, and resource
limits too. The tree limits come from `markdown_ast::ValidationLimits`;
`CodecLimits` adds the JSON byte limit. `encode_with_limits` and
`decode_with_limits` accept the same explicit limits when a producer uses a
larger tree budget. Pass checked documents directly to a renderer or extractor.
Use `Document::check_limits` to apply a tighter tree budget. Grammar selection
and parser or renderer lifecycle management are outside this crate.

`encode_to_writer(document, writer, limits)` streams JSON into a caller-owned
sink. `serialization_view(document, validation_limits)` returns a borrowed
`SerializableDocument` that can be a field of another serializable response.
It checks registered payload support once without constructing a JSON tree.
`write_json(writer, value, byte_limit)` bounds the whole response, including
its envelope, and distinguishes byte limits from payload or writer failures.
