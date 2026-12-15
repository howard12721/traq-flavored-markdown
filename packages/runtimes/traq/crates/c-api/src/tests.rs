use super::*;
use serde_json::{Value, json};

const CORE_ONLY: &[u8] = br#"{"recipe":{"plugins":["commonmark/core"],"before":[]},"edits":[]}"#;

fn bytes(buffer: TfmBuffer) -> Vec<u8> {
    assert!(!buffer.data.is_null());
    assert!((1..=wire::limits::MAX_OUTPUT).contains(&buffer.len));

    // SAFETY: Each test transfers an original, previously unread result here.
    unsafe {
        let value = slice::from_raw_parts(buffer.data, buffer.len).to_vec();
        tfm_buffer_free(buffer);
        value
    }
}

fn take(buffer: TfmBuffer) -> Value {
    serde_json::from_slice(&bytes(buffer)).unwrap()
}

fn word(bytes: &[u8], at: usize) -> usize {
    u32::from_le_bytes(bytes[at..at + 4].try_into().unwrap()) as usize
}

fn document(buffer: TfmBuffer) -> Document {
    wire::binary::decode(&bytes(buffer)).unwrap()
}

fn first_kind(buffer: TfmBuffer) -> String {
    let doc = document(buffer);

    wire::nodes::codec()
        .payload_for_encoding(doc.first_child().unwrap().data())
        .unwrap()
        .0
        .to_owned()
}

fn create<T>(
    constructor: unsafe extern "C" fn(*const u8, usize, *mut *mut T) -> TfmBuffer,
    config: Option<&[u8]>,
) -> *mut T {
    let mut handle = ptr::null_mut();
    let (data, len) = config.map_or((ptr::null(), 0), |bytes| (bytes.as_ptr(), bytes.len()));
    let reply = unsafe { constructor(data, len, &mut handle) };
    assert_eq!(take(reply), json!({"ok": null}));
    assert!(!handle.is_null());
    handle
}

#[test]
fn contract_describes_native_limits_and_grammar() {
    let reply = take(tfm_contract());
    let contract = &reply["ok"];
    assert_eq!(contract["limits"]["inputBytes"], MAX_INPUT);
    assert!(contract["limits"]["document"]["sourceBytes"].is_number());
    assert!(contract["limits"].get("memoryBytes").is_none());

    let json_contract_id = contract["jsonContractId"].as_str().unwrap();
    assert_eq!(json_contract_id.len(), 64);
    assert!(
        json_contract_id
            .bytes()
            .all(|byte| byte.is_ascii_hexdigit())
    );

    assert!(
        !contract["catalog"]["plugins"]
            .as_array()
            .unwrap()
            .is_empty()
    );
}

#[test]
fn buffers_outlive_inputs_other_calls_and_the_parser() {
    let parser = create(tfm_parser_create, None);
    let source = "\u{feff}日😀\r\n\0**bold**";
    let mut input = source.as_bytes().to_vec();
    let (document, syntax, empty) = unsafe {
        let document = tfm_parse(parser, input.as_ptr(), input.len(), 0);
        let syntax = tfm_parse_with_syntax(parser, input.as_ptr(), input.len(), 0);
        input.fill(0);
        let empty = tfm_parse(parser, ptr::null(), 0, 1);
        tfm_parser_free(parser);
        (document, syntax, empty)
    };
    let doc = bytes(document);
    let syntax = bytes(syntax);

    assert_eq!(wire::binary::decode(&doc).unwrap().source(), source);
    assert_eq!(&syntax[..12], &doc[..12]);
    assert!(word(&syntax, 12) > 0);
    assert_eq!(syntax.len(), doc.len() + word(&syntax, 12));
    assert_eq!(wire::binary::decode(&bytes(empty)).unwrap().source(), "");
}

#[test]
fn handles_keep_independent_grammars_and_modes() {
    let traq = create(tfm_parser_create, None);
    let core = create(tfm_parser_create, Some(CORE_ONLY));
    let source = b":stamp:";
    unsafe {
        for parser in [traq, core, traq] {
            let reply = first_kind(tfm_parse(parser, source.as_ptr(), source.len(), 1));
            let expected = if parser == traq {
                "traq.stamp"
            } else {
                "commonmark.text"
            };

            assert_eq!(reply, expected);
        }
        let reply = first_kind(tfm_parse(core, source.as_ptr(), source.len(), 0));
        assert_eq!(reply, "commonmark.paragraph");
        tfm_parser_free(core);
        tfm_parser_free(traq);
    }
}

#[test]
fn projections_are_ordered_and_ast_is_optional() {
    let parser = create(tfm_parser_create, None);
    for ast in [false, true] {
        let request = json!({
            "source": "**Hello** :stamp:", "ast": ast,
            "jobs": [
                {"kind": "plainText", "options": {}},
                {"kind": "extract", "options": {}},
                {"kind": "planReferenceEmbedding"},
                {"kind": "unembedReferences"}
            ]
        })
        .to_string();
        let response =
            bytes(unsafe { tfm_project_document(parser, request.as_ptr(), request.len(), 0) });
        let results: Value = if ast {
            assert!(response.starts_with(wire::binary::MAGIC));
            let length = word(&response, 20);
            serde_json::from_slice(&response[response.len() - length..]).unwrap()
        } else {
            serde_json::from_slice::<Value>(&response).unwrap()["ok"]["results"].take()
        };

        assert_eq!(results[0], "Hello :stamp:");
        assert_eq!(results[1]["messageText"], "**Hello** :stamp:");
        assert_eq!(results[2]["candidates"], json!([]));
        assert_eq!(results[3], "**Hello** :stamp:");
    }

    let invalid = br#"{"source":"","ast":true,"jobs":[{"kind":"unknown"}]}"#;
    let reply = take(unsafe { tfm_project_document(parser, invalid.as_ptr(), invalid.len(), 0) });
    assert_eq!(reply["error"]["code"], "invalid_request");
    unsafe { tfm_parser_free(parser) };
}

#[test]
fn standalone_consumers_match_projections_after_the_parser_is_freed() {
    let parser = create(tfm_parser_create, None);
    let user = "00000000-0000-0000-0000-000000000001";
    let file = "00000000-0000-0000-0000-000000000002";
    let origin = "https://q.example.test";
    let source =
        format!(r#"**!{{"type":"user","id":"{user}","raw":"@alice"}}** {origin}/files/{file}"#);
    let options = json!({"origin": origin});
    let request = json!({
        "source": source, "ast": false,
        "jobs": [{"kind": "extract", "options": options}, {"kind": "plainText", "options": options}]
    })
    .to_string();
    let ast = bytes(unsafe { tfm_parse(parser, source.as_ptr(), source.len(), 0) });
    let projected =
        take(unsafe { tfm_project_document(parser, request.as_ptr(), request.len(), 0) });
    unsafe { tfm_parser_free(parser) };

    let options = serde_json::to_vec(&options).unwrap();
    let extractor = create(tfm_extractor_create, Some(&options));
    let renderer = create(tfm_renderer_create, Some(&options));
    drop(options);
    let default_extractor = create(tfm_extractor_create, None);
    unsafe {
        for handle in [extractor, default_extractor, extractor] {
            let extraction = take(tfm_extract(handle, ast.as_ptr(), ast.len()));
            let result = &extraction["ok"];
            assert_eq!(result["references"]["mentions"], json!([user]));
            if handle == extractor {
                assert_eq!(result, &projected["ok"]["results"][0]);
                assert_eq!(result["attachments"], json!([file]));
                assert_eq!(result["messageText"], "**@alice** [添付ファイル]");
            } else {
                assert_eq!(result["attachments"], json!([]));
            }
        }
        tfm_extractor_free(default_extractor);
        tfm_extractor_free(extractor);
        let text = tfm_render(renderer, ast.as_ptr(), ast.len());
        tfm_renderer_free(renderer);
        let text = take(text);
        assert_eq!(text["ok"], projected["ok"]["results"][1]);
        assert_eq!(text["ok"], "@alice [添付ファイル]");
    }
}

#[test]
fn standalone_consumers_follow_the_supplied_ast_for_the_same_source() {
    let source = r#"!{"type":"user","id":"00000000-0000-0000-0000-000000000001","raw":"@alice"}"#;
    let extractor = create(tfm_extractor_create, None);
    let renderer = create(tfm_renderer_create, None);
    unsafe {
        for (config, expected) in [(Some(CORE_ONLY), source), (None, "@alice")] {
            let parser = create(tfm_parser_create, config);
            let ast = bytes(tfm_parse(parser, source.as_ptr(), source.len(), 1));
            tfm_parser_free(parser);

            let extracted = take(tfm_extract(extractor, ast.as_ptr(), ast.len()));
            let rendered = take(tfm_render(renderer, ast.as_ptr(), ast.len()));
            assert_eq!(extracted["ok"]["messageText"], expected);
            assert_eq!(rendered["ok"], expected);
        }
        tfm_extractor_free(extractor);
        tfm_renderer_free(renderer);
    }
}

#[test]
fn consumer_creation_rejects_bad_options_and_clears_output_slots() {
    let unknown = br#"{"whitespace":"preserve"}"#;
    let overlong = json!({"origin": "x".repeat(2049)}).to_string();
    let mut extractor = ptr::dangling_mut();
    let mut renderer = ptr::dangling_mut();
    unsafe {
        let reply = take(tfm_extractor_create(
            unknown.as_ptr(),
            unknown.len(),
            &mut extractor,
        ));
        assert_eq!(reply["error"]["code"], "invalid_request");
        assert!(extractor.is_null());
        let reply = take(tfm_renderer_create(
            overlong.as_ptr(),
            overlong.len(),
            &mut renderer,
        ));
        assert_eq!(reply["error"]["code"], "resource_limit");
        assert_eq!(reply["error"]["resource"], "origin_bytes");
        assert!(renderer.is_null());
        tfm_extractor_free(extractor);
        tfm_renderer_free(renderer);
    }
}

#[test]
fn standalone_calls_validate_the_document_and_recover_after_errors() {
    let parser = create(tfm_parser_create, None);
    let source = b"one\n\ntwo";
    let ast = bytes(unsafe { tfm_parse(parser, source.as_ptr(), source.len(), 0) });
    unsafe { tfm_parser_free(parser) };
    let mut invalid = ast.clone();
    invalid[24 + 12..24 + 16].copy_from_slice(&100_u32.to_le_bytes());
    let extractor = create(tfm_extractor_create, None);
    let renderer = create(tfm_renderer_create, Some(br#"{"whitespace":"preserve"}"#));
    let collapsed = create(tfm_renderer_create, None);
    unsafe {
        let reply = take(tfm_extract(ptr::null(), ast.as_ptr(), ast.len()));
        assert_eq!(reply["error"]["code"], "not_configured");
        let reply = take(tfm_render(renderer, b"a\xff".as_ptr(), 2));
        assert_eq!(reply["error"]["code"], "invalid_document");
        for reply in [
            tfm_extract(extractor, invalid.as_ptr(), invalid.len()),
            tfm_render(renderer, invalid.as_ptr(), invalid.len()),
        ] {
            let reply = take(reply);
            assert_eq!(reply["error"]["code"], "invalid_document");
            assert_eq!(reply["error"]["path"], "$.children[0]");
        }
        let reply = take(tfm_extract(extractor, ast.as_ptr(), ast.len()));
        assert_eq!(reply["ok"]["messageText"], "one\n\ntwo");
        let text = take(tfm_render(renderer, ast.as_ptr(), ast.len()));
        assert!(text["ok"].as_str().unwrap().contains('\n'));
        assert_eq!(
            take(tfm_render(collapsed, ast.as_ptr(), ast.len()))["ok"],
            "one two"
        );
        tfm_extractor_free(extractor);
        tfm_renderer_free(renderer);
        tfm_renderer_free(collapsed);
    }
}

#[test]
fn failed_creation_does_not_publish_a_handle() {
    let invalid = br#"{"recipe":{"plugins":["commonmark/core"],"before":[]},"edits":[{"type":"addPlugin","plugin":"missing"}]}"#;
    let mut slot = ptr::dangling_mut();
    unsafe {
        let reply = take(tfm_parser_create(
            invalid.as_ptr(),
            invalid.len(),
            &mut slot,
        ));
        assert_eq!(reply["error"]["code"], "invalid_request");
        assert_eq!(reply["error"]["path"], "$.edits[0]");
        assert!(slot.is_null());
        for (data, len) in [(ptr::null(), 1), (invalid.as_ptr(), 0)] {
            let reply = take(tfm_parser_create(data, len, &mut slot));
            assert_eq!(reply["error"]["code"], "invalid_request");
            assert!(slot.is_null());
        }
        let reply = take(tfm_parser_create(ptr::null(), 0, ptr::null_mut()));
        assert_eq!(reply["error"]["code"], "invalid_request");
        tfm_parser_free(ptr::null_mut());
        tfm_buffer_free(TfmBuffer {
            data: ptr::null(),
            len: 0,
        });
    }
}

#[test]
fn invalid_calls_preserve_error_details_and_allow_reuse() {
    let parser = create(tfm_parser_create, None);
    let invalid = b"a\xff";
    let long_source = vec![b'x'; wire::limits::metadata().document.source_bytes + 1];
    let long_request = vec![b'x'; MAX_INPUT + 1];
    unsafe {
        let error = take(tfm_parse(ptr::null(), ptr::null(), 0, 0));
        assert_eq!(error["error"]["code"], "not_configured");
        let error = take(tfm_parse(parser, ptr::null(), 1, 0));
        assert_eq!(error["error"]["code"], "invalid_request");
        let error = take(tfm_parse_with_syntax(parser, ptr::null(), 0, 2));
        assert_eq!(error["error"]["code"], "invalid_mode");
        let error = take(tfm_parse(parser, invalid.as_ptr(), invalid.len(), 0));
        assert_eq!(error["error"]["code"], "invalid_utf8");
        assert_eq!(error["error"]["offset"], 1);
        for (bytes, resource) in [(long_source, "source_bytes"), (long_request, "input_bytes")] {
            let error = take(tfm_parse(parser, bytes.as_ptr(), bytes.len(), 0));
            assert_eq!(error["error"]["code"], "resource_limit");
            assert_eq!(error["error"]["resource"], resource);
        }
        assert_eq!(document(tfm_parse(parser, ptr::null(), 0, 0)).source(), "");
        tfm_parser_free(parser);
    }
}

#[test]
fn handles_can_be_read_concurrently() {
    let parser = create(tfm_parser_create, None);
    let extractor = create(tfm_extractor_create, None);
    let renderer = create(tfm_renderer_create, None);
    std::thread::scope(|scope| {
        let (parser, extractor, renderer) = unsafe { (&*parser, &*extractor, &*renderer) };
        for (source, text) in [
            ("one", "one"),
            ("二", "二"),
            ("**3**", "3"),
            (":stamp:", ":stamp:"),
        ] {
            scope.spawn(move || {
                let ast = bytes(unsafe { tfm_parse(parser, source.as_ptr(), source.len(), 0) });
                assert_eq!(wire::binary::decode(&ast).unwrap().source(), source);
                let extracted = take(unsafe { tfm_extract(extractor, ast.as_ptr(), ast.len()) });
                assert_eq!(extracted["ok"]["messageText"], source);
                let rendered = take(unsafe { tfm_render(renderer, ast.as_ptr(), ast.len()) });
                assert_eq!(rendered["ok"], text);
            });
        }
    });
    unsafe {
        tfm_parser_free(parser);
        tfm_extractor_free(extractor);
        tfm_renderer_free(renderer);
    }
}

#[test]
#[cfg(panic = "unwind")]
fn unwinding_discards_partial_replies() {
    let reply = take(respond(|output| {
        output.reply(&Ok(1));
        panic!("private failure");
    }));
    assert_eq!(reply["error"]["code"], "internal_error");
    assert!(reply.get("ok").is_none());
    assert!(!reply.to_string().contains("private failure"));
}
