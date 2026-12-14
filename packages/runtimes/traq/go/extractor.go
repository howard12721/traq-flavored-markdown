package traqruntime

import (
	"context"

	"github.com/traPtitech/traq-flavored-markdown/packages/sdk/go"
)

// Extractor collects message text, references, attachments, and citations from a document.
type Extractor struct {
	session *markdown.WasmSession
	options ExtractorOptions
}

// Close releases this extraction session.
func (e *Extractor) Close() error {
	if e == nil {
		return nil
	}

	return e.session.Close()
}

// NewExtractor opens a reference extraction session.
func (r *Runtime) NewExtractor(
	ctx context.Context,
	options ExtractorOptions,
) (*Extractor, error) {
	session, err := r.configure(ctx, operationConfigureExtractor, options, options.Origin)
	if err != nil {
		return nil, err
	}

	return &Extractor{session: session, options: options}, nil
}

// Extract requests reference extraction when the document is built.
func (e *Extractor) Extract(document *markdown.DocumentBuilder) markdown.ResultRef[Extraction] {
	var options ExtractorOptions
	var session *markdown.WasmSession
	if e != nil {
		options = e.options
		session = e.session
	}

	return project(document, "extract", options, decodeJSON[Extraction], session.CheckOpen)
}

// ExtractDocument collects references from an existing validated document.
func (e *Extractor) ExtractDocument(ctx context.Context, document *markdown.Document) (Extraction, error) {
	if !document.IsValid() {
		return Extraction{}, &markdown.Error{Code: markdown.ErrorCodeInvalidDocument, Message: "document is required", Operation: operationExtract.OperationName()}
	}

	var session *markdown.WasmSession
	if e != nil {
		session = e.session
	}

	return markdown.CallExtension(ctx, session, operationExtract, document.JSONText(), decodeJSON[Extraction])
}
