#ifndef TRAQ_MARKDOWN_H
#define TRAQ_MARKDOWN_H

/* Generated from the Rust C ABI. Do not edit. */

#include <stdarg.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#define TFM_MODE_DOCUMENT 0u
#define TFM_MODE_INLINE 1u
#define TFM_ABI_ID "36fa278da7fef6d2c7a0553afbe1128c90d206d230d456d90b30da2292a7a15c"

typedef struct TfmExtractor TfmExtractor;

/**
 * Opaque to the caller. All mutable parse state is local to each call.
 */
typedef struct TfmParser TfmParser;

typedef struct TfmRenderer TfmRenderer;

/**
 * Each result owns len read-only bytes. AST replies begin with TFM1.
 * Other replies contain UTF-8 JSON with one ok or error field.
 * Results survive subsequent calls and handle destruction. Release every result,
 * including errors, exactly once with tfm_buffer_free. Never use free().
 */
typedef struct TfmBuffer {
  const uint8_t *data;
  size_t len;
} TfmBuffer;

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

/**
 * Returns a NUL-terminated ABI ID owned by the loaded library.
 * Compare it with TFM_ABI_ID before calling any other entry point.
 */
const char *tfm_abi_id(void);

/**
 * # Safety
 * Pass an unmodified buffer returned by this library exactly once, after all
 * readers have finished. A null buffer is also accepted.
 */
void tfm_buffer_free(struct TfmBuffer buffer);

/**
 * Returns jsonContractId (SHA-256), the AST layout, grammar catalog and limits.
 */
struct TfmBuffer tfm_contract(void);

/**
 * Consumes a standalone TFM1 document and returns an Extraction with messageText,
 * attachments, citations and references.
 *
 * # Safety
 * Keep the extractor and document byte range live and immutable during this call.
 */
struct TfmBuffer tfm_extract(const struct TfmExtractor *extractor,
                             const uint8_t *document,
                             size_t document_len);

/**
 * Pass (NULL, 0) for defaults or a UTF-8 JSON options object with "origin".
 * Success returns {"ok":null} and writes a new handle. Failure writes NULL.
 *
 * # Safety
 * A non-null out_extractor must be a writable, aligned slot distinct from
 * options. Non-null options must be readable and immutable for options_len bytes.
 */
struct TfmBuffer tfm_extractor_create(const uint8_t *options,
                                      size_t options_len,
                                      struct TfmExtractor **out_extractor);

/**
 * # Safety
 * Pass NULL or a live extractor returned by tfm_extractor_create exactly once,
 * after all calls using it have completed.
 */
void tfm_extractor_free(struct TfmExtractor *extractor);

/**
 * Parses raw UTF-8 Markdown, including embedded NUL bytes. Pass TFM_MODE_DOCUMENT
 * or TFM_MODE_INLINE. Returns a standalone TFM1 document with UTF-8 byte spans.
 *
 * # Safety
 * Keep the parser and source byte range live and immutable during this call.
 */
struct TfmBuffer tfm_parse(const struct TfmParser *parser,
                           const uint8_t *source,
                           size_t source_len,
                           uint32_t mode);

/**
 * Parses Markdown and returns TFM1 with a syntax section.
 * Uses the same source and mode as tfm_parse.
 *
 * # Safety
 * Keep the parser and source byte range live and immutable during this call.
 */
struct TfmBuffer tfm_parse_with_syntax(const struct TfmParser *parser,
                                       const uint8_t *source,
                                       size_t source_len,
                                       uint32_t mode);

/**
 * Pass (NULL, 0) for traQ v1 or pass a GrammarConfiguration JSON object.
 * Success returns {"ok":null} and writes a new handle. Failure writes NULL.
 *
 * # Safety
 * A non-null out_parser must point to a writable, aligned pointer slot distinct
 * from the configuration. Non-null input must be readable and immutable for
 * configuration_len bytes for the duration of this call.
 */
struct TfmBuffer tfm_parser_create(const uint8_t *configuration,
                                   size_t configuration_len,
                                   struct TfmParser **out_parser);

/**
 * # Safety
 * Pass NULL or a live parser returned by tfm_parser_create exactly once.
 * All calls using this parser must have completed before freeing it.
 */
void tfm_parser_free(struct TfmParser *parser);

/**
 * Takes a DocumentProjections JSON request with source, ast and ordered jobs.
 * With ast=true, returns TFM1 with a JSON results array in the last section.
 *
 * # Safety
 * Keep the parser and request byte range live and immutable during this call.
 */
struct TfmBuffer tfm_project_document(const struct TfmParser *parser,
                                      const uint8_t *request,
                                      size_t request_len,
                                      uint32_t mode);

/**
 * Consumes a standalone TFM1 document and returns plain text as a JSON string in ok.
 *
 * # Safety
 * Keep the renderer and document byte range live and immutable during this call.
 */
struct TfmBuffer tfm_render(const struct TfmRenderer *renderer,
                            const uint8_t *document,
                            size_t document_len);

/**
 * Pass (NULL, 0) for defaults or a UTF-8 JSON options object with "origin"
 * and "whitespace". Success returns {"ok":null} and writes a new handle.
 * Failure writes NULL.
 *
 * # Safety
 * A non-null out_renderer must be a writable, aligned slot distinct from
 * options. Non-null options must be readable and immutable for options_len bytes.
 */
struct TfmBuffer tfm_renderer_create(const uint8_t *options,
                                     size_t options_len,
                                     struct TfmRenderer **out_renderer);

/**
 * # Safety
 * Pass NULL or a live renderer returned by tfm_renderer_create exactly once,
 * after all calls using it have completed.
 */
void tfm_renderer_free(struct TfmRenderer *renderer);

#ifdef __cplusplus
}  // extern "C"
#endif  // __cplusplus

#endif  /* TRAQ_MARKDOWN_H */
