package traqruntime

import (
	"context"
	"errors"

	"github.com/traPtitech/traq-flavored-markdown/packages/sdk/go"
)

// PlainTextRenderer renders an AST using the traQ PlainText policy owned by Rust.
type PlainTextRenderer struct {
	session *markdown.WasmSession
	options PlainTextOptions
}

// NewPlainTextRenderer opens a plain-text rendering session.
func (r *Runtime) NewPlainTextRenderer(ctx context.Context, options PlainTextOptions) (*PlainTextRenderer, error) {
	session, err := r.configure(ctx, operationConfigureRenderer, options, options.Origin)
	if err != nil {
		return nil, err
	}

	return &PlainTextRenderer{session: session, options: options}, nil
}

// Render requests plain-text rendering when the document is built.
func (r *PlainTextRenderer) Render(document *markdown.DocumentBuilder) markdown.ResultRef[string] {
	var options PlainTextOptions
	var session *markdown.WasmSession
	if r != nil {
		options = r.options
		session = r.session
	}

	return project(document, "plainText", options, decodeText, session.CheckOpen)
}

// RenderDocument converts an existing validated document to plain text.
func (r *PlainTextRenderer) RenderDocument(ctx context.Context, document *markdown.Document) (string, error) {
	if !document.IsValid() {
		return "", &markdown.Error{Code: markdown.ErrorCodeInvalidDocument, Message: "document is required", Operation: operationRender.OperationName()}
	}

	var session *markdown.WasmSession
	if r != nil {
		session = r.session
	}

	return markdown.CallExtension(ctx, session, operationRender, document.JSONText(), decodeText)
}

// Close releases this rendering session.
func (r *PlainTextRenderer) Close() error {
	if r == nil {
		return nil
	}

	return r.session.Close()
}

func decodeText(raw []byte) (string, error) {
	value, err := decodeJSON[*string](raw)
	if err != nil {
		return "", err
	}

	if value == nil {
		return "", errors.New("expected plain text")
	}

	return *value, nil
}
