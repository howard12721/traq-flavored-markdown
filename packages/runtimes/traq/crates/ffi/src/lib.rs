//! Native entry points for the traQ Markdown runtime.
//! The public ownership and threading contract lives in include/traq_markdown.h.
mod contract;
mod generated_abi;
mod generated_json_contract;

#[cfg(test)]
mod tests;

use markdown_runtime_protocol::{
    abi::{Error, ErrorCode, ParseMode},
    limits::MAX_INPUT,
};
use std::{
    ffi::c_char,
    panic::{AssertUnwindSafe, catch_unwind},
    ptr, slice,
};
use traq_markdown_grammar::{Document, Grammar, presets};
use traq_markdown_processing::{
    self as processing, extraction::Extractor, rendering::PlainTextRenderer,
};
use traq_markdown_wire::{self as wire, DocumentProjections, Output, ProjectionConsumers};

/// Opaque to the caller. All mutable parse state is local to each call.
pub struct TfmParser {
    grammar: Grammar,
}

pub struct TfmExtractor(Extractor);

pub struct TfmRenderer(PlainTextRenderer);

/// Each result owns len bytes of read-only UTF-8 JSON, without a trailing NUL.
/// It contains either {"ok":...} or {"error":{"code":...,"message":...,...}}.
/// Results survive subsequent calls and handle destruction. Release every result,
/// including errors, exactly once with tfm_buffer_free. Never use free().
#[repr(C)]
pub struct TfmBuffer {
    pub data: *const u8,
    pub len: usize,
}

impl From<Output> for TfmBuffer {
    fn from(output: Output) -> Self {
        let bytes = output.into_bytes().into_boxed_slice();
        Self {
            len: bytes.len(),
            data: Box::into_raw(bytes).cast::<u8>(),
        }
    }
}

fn respond(operation: impl FnOnce(&mut Output) -> Result<(), Error>) -> TfmBuffer {
    // Handles are immutable. Creation publishes the handle last.
    let mut output = Output::new();
    let result = catch_unwind(AssertUnwindSafe(|| operation(&mut output))).unwrap_or_else(|_| {
        Err(Error::new(
            ErrorCode::InternalError,
            "native operation panicked",
        ))
    });

    if let Err(error) = result {
        // reply clears any partial output, including after a panic.
        output.reply::<()>(&Err(error));
    }
    output.into()
}

/// # Safety
/// A nonempty, non-null input must be readable and immutable for 'a.
unsafe fn input<'a>(data: *const u8, len: usize) -> Result<&'a str, Error> {
    if len > MAX_INPUT {
        return Err(Error::limit("input_bytes"));
    }
    if len == 0 {
        return Ok("");
    }
    if data.is_null() {
        return Err(Error::request("null input with nonzero length"));
    }

    // SAFETY: The caller supplies one readable range. The bound above fits isize.
    wire::source(unsafe { slice::from_raw_parts(data, len) })
}

/// Returns a NUL-terminated ABI ID owned by the loaded library.
/// Compare it with TFM_ABI_ID before calling any other entry point.
#[unsafe(no_mangle)]
pub extern "C" fn tfm_abi_id() -> *const c_char {
    generated_abi::ABI_ID.as_ptr()
}

/// Returns jsonContractId (SHA-256), the grammar catalog and limits.
#[unsafe(no_mangle)]
pub extern "C" fn tfm_contract() -> TfmBuffer {
    respond(|output| {
        output.reply(&Ok(contract::metadata()));
        Ok(())
    })
}

/// # Safety
/// A non-null out must point to a writable, aligned pointer slot distinct
/// from the input. Non-null data must be readable and immutable for len bytes.
unsafe fn create_handle<T>(
    data: *const u8,
    len: usize,
    out: *mut *mut T,
    missing_slot: &'static str,
    build: impl FnOnce(Option<&str>) -> Result<T, Error>,
) -> TfmBuffer {
    respond(|output| {
        if out.is_null() {
            return Err(Error::request(missing_slot));
        }
        // SAFETY: The caller provides a writable slot, which may be uninitialized.
        unsafe { out.write(ptr::null_mut()) };
        let configuration = if data.is_null() && len == 0 {
            None
        } else {
            // SAFETY: The input is borrowed only while building the handle.
            Some(unsafe { input(data, len)? })
        };
        let handle = build(configuration)?;
        if output.reply(&Ok(())) {
            // SAFETY: Transfer ownership only after successful initialization.
            unsafe { out.write(Box::into_raw(Box::new(handle))) };
        }
        Ok(())
    })
}

/// # Safety
/// A non-null handle must be a live, exclusively owned allocation from create_handle.
unsafe fn free_handle<T>(handle: *mut T) {
    if !handle.is_null() {
        // SAFETY: Consume the unique allocation transferred by create_handle.
        drop(unsafe { Box::from_raw(handle) });
    }
}

/// Pass (NULL, 0) for traQ v1 or pass a GrammarConfiguration JSON object.
/// Success returns {"ok":null} and writes a new handle. Failure writes NULL.
///
/// # Safety
/// A non-null out_parser must point to a writable, aligned pointer slot distinct
/// from the configuration. Non-null input must be readable and immutable for
/// configuration_len bytes for the duration of this call.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tfm_parser_create(
    configuration: *const u8,
    configuration_len: usize,
    out_parser: *mut *mut TfmParser,
) -> TfmBuffer {
    // SAFETY: The host supplies the input and output slot required by create_handle.
    unsafe {
        create_handle(
            configuration,
            configuration_len,
            out_parser,
            "out_parser is required",
            |source| {
                let grammar = match source {
                    Some(source) => wire::compile(source)?,
                    None => presets::traq::v1::grammar().clone(),
                };
                Ok(TfmParser { grammar })
            },
        )
    }
}

/// # Safety
/// Pass NULL or a live parser returned by tfm_parser_create exactly once.
/// All calls using this parser must have completed before freeing it.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tfm_parser_free(parser: *mut TfmParser) {
    // SAFETY: The host transfers exclusive ownership of the parser.
    unsafe { free_handle(parser) };
}

/// # Safety
/// A non-null parser must be live. Input must remain readable and unchanged
/// throughout this call. Neither pointer is retained.
unsafe fn with_parser(
    parser: *const TfmParser,
    data: *const u8,
    len: usize,
    mode: u32,
    operation: impl FnOnce(&mut Output, &Grammar, &str, ParseMode),
) -> TfmBuffer {
    respond(|output| {
        // SAFETY: The host keeps the handle and byte range alive for this call.
        let parser = unsafe { parser.as_ref() }.ok_or_else(Error::not_configured)?;
        let source = unsafe { input(data, len)? };
        operation(output, &parser.grammar, source, mode.try_into()?);
        Ok(())
    })
}

/// Parses raw UTF-8 Markdown, including embedded NUL bytes. Pass TFM_MODE_DOCUMENT
/// or TFM_MODE_INLINE. Source spans use UTF-8 byte offsets.
///
/// # Safety
/// Keep the parser and source byte range live and immutable during this call.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tfm_parse(
    parser: *const TfmParser,
    source: *const u8,
    source_len: usize,
    mode: u32,
) -> TfmBuffer {
    // SAFETY: The host supplies the borrows required by with_parser.
    unsafe {
        with_parser(
            parser,
            source,
            source_len,
            mode,
            |output, grammar, source, mode| {
                output.reply_document(wire::parse(grammar, source, mode));
            },
        )
    }
}

/// Parses Markdown and returns the document and its source syntax.
/// Uses the same source and mode as tfm_parse.
///
/// # Safety
/// Keep the parser and source byte range live and immutable during this call.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tfm_parse_with_syntax(
    parser: *const TfmParser,
    source: *const u8,
    source_len: usize,
    mode: u32,
) -> TfmBuffer {
    // SAFETY: The host supplies the borrows required by with_parser.
    unsafe {
        with_parser(
            parser,
            source,
            source_len,
            mode,
            |output, grammar, source, mode| {
                output.reply_with_syntax(wire::parse_with_syntax(grammar, source, mode));
            },
        )
    }
}

/// Takes a DocumentProjections JSON request with source, ast and ordered jobs.
///
/// # Safety
/// Keep the parser and request byte range live and immutable during this call.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tfm_project_document(
    parser: *const TfmParser,
    request: *const u8,
    request_len: usize,
    mode: u32,
) -> TfmBuffer {
    // SAFETY: The host supplies the borrows required by with_parser.
    unsafe {
        with_parser(
            parser,
            request,
            request_len,
            mode,
            |output, grammar, request, mode| {
                let result = DocumentProjections::decode(request)
                    .and_then(|request| request.prepare(grammar, mode));
                output.reply_projections(result, &mut ProjectionConsumers::new());
            },
        )
    }
}

/// # Safety
/// Keep the consumer and document byte range live and immutable during this call.
unsafe fn with_document<T, R: serde::Serialize>(
    consumer: *const T,
    data: *const u8,
    len: usize,
    operation: impl FnOnce(&T, &Document) -> processing::Result<R>,
) -> TfmBuffer {
    respond(|output| {
        // SAFETY: The host keeps the handle and byte range alive for this call.
        let consumer = unsafe { consumer.as_ref() }.ok_or_else(Error::not_configured)?;
        let document = wire::nodes::decode(unsafe { input(data, len)? })?;
        output.reply(&operation(consumer, &document).map_err(wire::processing_error));
        Ok(())
    })
}

/// Pass (NULL, 0) for defaults or a UTF-8 JSON options object with "origin".
/// Success returns {"ok":null} and writes a new handle. Failure writes NULL.
///
/// # Safety
/// A non-null out_extractor must be a writable, aligned slot distinct from
/// options. Non-null options must be readable and immutable for options_len bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tfm_extractor_create(
    options: *const u8,
    options_len: usize,
    out_extractor: *mut *mut TfmExtractor,
) -> TfmBuffer {
    // SAFETY: The host supplies the input and output slot required by create_handle.
    unsafe {
        create_handle(
            options,
            options_len,
            out_extractor,
            "out_extractor is required",
            |source| wire::create_extractor(source).map(TfmExtractor),
        )
    }
}

/// Consumes the Document JSON itself and returns an Extraction with messageText,
/// attachments, citations and references.
///
/// # Safety
/// Keep the extractor and document byte range live and immutable during this call.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tfm_extract(
    extractor: *const TfmExtractor,
    document: *const u8,
    document_len: usize,
) -> TfmBuffer {
    // SAFETY: The host supplies the borrows required by with_document.
    unsafe {
        with_document(extractor, document, document_len, |extractor, document| {
            extractor.0.extract(document.as_view())
        })
    }
}

/// # Safety
/// Pass NULL or a live extractor returned by tfm_extractor_create exactly once,
/// after all calls using it have completed.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tfm_extractor_free(extractor: *mut TfmExtractor) {
    // SAFETY: The host transfers exclusive ownership of the extractor.
    unsafe { free_handle(extractor) };
}

/// Pass (NULL, 0) for defaults or a UTF-8 JSON options object with "origin"
/// and "whitespace". Success returns {"ok":null} and writes a new handle.
/// Failure writes NULL.
///
/// # Safety
/// A non-null out_renderer must be a writable, aligned slot distinct from
/// options. Non-null options must be readable and immutable for options_len bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tfm_renderer_create(
    options: *const u8,
    options_len: usize,
    out_renderer: *mut *mut TfmRenderer,
) -> TfmBuffer {
    // SAFETY: The host supplies the input and output slot required by create_handle.
    unsafe {
        create_handle(
            options,
            options_len,
            out_renderer,
            "out_renderer is required",
            |source| wire::create_renderer(source).map(TfmRenderer),
        )
    }
}

/// Consumes the Document JSON itself and returns plain text as a JSON string in ok.
///
/// # Safety
/// Keep the renderer and document byte range live and immutable during this call.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tfm_render(
    renderer: *const TfmRenderer,
    document: *const u8,
    document_len: usize,
) -> TfmBuffer {
    // SAFETY: The host supplies the borrows required by with_document.
    unsafe {
        with_document(renderer, document, document_len, |renderer, document| {
            renderer.0.render(document.as_view())
        })
    }
}

/// # Safety
/// Pass NULL or a live renderer returned by tfm_renderer_create exactly once,
/// after all calls using it have completed.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tfm_renderer_free(renderer: *mut TfmRenderer) {
    // SAFETY: The host transfers exclusive ownership of the renderer.
    unsafe { free_handle(renderer) };
}

/// # Safety
/// Pass an unmodified buffer returned by this library exactly once, after all
/// readers have finished. A null buffer is also accepted.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tfm_buffer_free(buffer: TfmBuffer) {
    if !buffer.data.is_null() {
        let bytes = ptr::slice_from_raw_parts_mut(buffer.data.cast_mut(), buffer.len);
        // SAFETY: Reconstruct the original boxed slice including its exact length.
        drop(unsafe { Box::from_raw(bytes) });
    }
}
