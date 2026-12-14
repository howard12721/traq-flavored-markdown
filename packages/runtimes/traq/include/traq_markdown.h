#ifndef TRAQ_MARKDOWN_H
#define TRAQ_MARKDOWN_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define TFM_ABI_VERSION 1u
#define TFM_MODE_DOCUMENT 0u
#define TFM_MODE_INLINE 1u

typedef struct TfmParser TfmParser;
typedef struct TfmExtractor TfmExtractor;
typedef struct TfmRenderer TfmRenderer;

/*
 * Each result owns len bytes of read-only UTF-8 JSON, without a trailing NUL.
 * It contains either {"ok":...} or {"error":{"code":...,"message":...,...}}.
 * Results survive subsequent calls and handle destruction. Release every result,
 * including errors, exactly once with tfm_buffer_free. Never use free().
 */
typedef struct TfmBuffer {
    const uint8_t *data;
    size_t len;
} TfmBuffer;

uint32_t tfm_abi_version(void);

/* Returns the native abiVersion, grammar catalog and input/output/document limits. */
TfmBuffer tfm_contract(void);

/*
 * Input ranges are borrowed only for the call and must remain readable and
 * unchanged. Lengths count bytes. NULL is valid only with zero length.
 *
 * Each create function requires a separate writable output slot. Success returns
 * {"ok":null} and writes a new handle. Failure writes NULL to the slot.
 * Handles are independent. Calls may share a live handle across threads.
 * After all calls finish, release each handle once with its matching free
 * function. Passing NULL to a handle free function is a no-op.
 */

/* Pass (NULL, 0) for traQ v1 or pass a GrammarConfiguration JSON object. */
TfmBuffer tfm_parser_create(const uint8_t *configuration, size_t configuration_len,
                            TfmParser **out_parser);
void tfm_parser_free(TfmParser *parser);

/*
 * The mode is TFM_MODE_DOCUMENT or TFM_MODE_INLINE. Source is raw UTF-8 Markdown,
 * including any embedded NUL bytes. All source spans use UTF-8 byte offsets.
 */
TfmBuffer tfm_parse(const TfmParser *parser, const uint8_t *source,
                    size_t source_len, uint32_t mode);
TfmBuffer tfm_parse_with_syntax(const TfmParser *parser, const uint8_t *source,
                                size_t source_len, uint32_t mode);

/* Request is DocumentProjections JSON with source, ast and ordered jobs. */
TfmBuffer tfm_project_document(const TfmParser *parser, const uint8_t *request,
                               size_t request_len, uint32_t mode);

/*
 * Both consumers accept (NULL, 0) for defaults or a UTF-8 JSON options object.
 * Both support "origin" (default ""). The renderer also supports "whitespace"
 * with values "collapse" (default) and "preserve".
 *
 * tfm_extract and tfm_render take the Document JSON object itself, e.g. the
 * value of "ok" from tfm_parse or "ok.document" from tfm_parse_with_syntax.
 * Each call validates the AST and needs no live parser.
 */
TfmBuffer tfm_extractor_create(const uint8_t *options, size_t options_len,
                               TfmExtractor **out_extractor);
void tfm_extractor_free(TfmExtractor *extractor);

/* Returns an Extraction with messageText, attachments, citations and references. */
TfmBuffer tfm_extract(const TfmExtractor *extractor, const uint8_t *document,
                      size_t document_len);

TfmBuffer tfm_renderer_create(const uint8_t *options, size_t options_len,
                              TfmRenderer **out_renderer);
void tfm_renderer_free(TfmRenderer *renderer);

/* Returns plain text as a JSON string in "ok". */
TfmBuffer tfm_render(const TfmRenderer *renderer, const uint8_t *document,
                     size_t document_len);

/* Pass the original pair after all readers finish. {NULL, 0} is a no-op. */
void tfm_buffer_free(TfmBuffer buffer);

#ifdef __cplusplus
}
#endif

#endif
