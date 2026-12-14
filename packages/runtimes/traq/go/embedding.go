package traqruntime

import (
	"bytes"
	"encoding/json"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/traPtitech/traq-flavored-markdown/packages/core/go/binding"
	"github.com/traPtitech/traq-flavored-markdown/packages/sdk/go"
)

// PlanReferenceEmbedding requests the ordered name lookups for reference embedding.
func PlanReferenceEmbedding(document *markdown.DocumentBuilder) markdown.ResultRef[ReferenceEmbeddingPlan] {
	return project(document, "planReferenceEmbedding", nil, decodeJSON[ReferenceEmbeddingPlan], nil)
}

// UnembedReferences requests the source Markdown with embedded references restored to labels.
func UnembedReferences(document *markdown.DocumentBuilder) markdown.ResultRef[string] {
	return project(document, "unembedReferences", nil, decodeText, nil)
}

// EmbedReferences resolves Rust's ordered AST-derived candidates, preserving all other source bytes.
func EmbedReferences(
	source string,
	plan ReferenceEmbeddingPlan,
	resolve func(ReferenceKind, string) (string, bool),
) (result string, err error) {
	defer func() { err = binding.WithOperation(err, "embedReferences") }()

	text, err := markdown.NewSourceText(source)
	if err != nil {
		return "", err
	}

	if len(plan.Candidates) == 0 {
		return source, nil
	}

	if resolve == nil {
		return "", &markdown.Error{Code: markdown.ErrorCodeInvalidRequest, Message: "embedding resolver is required"}
	}

	candidates := slices.Clone(plan.Candidates)

	// Validate every candidate before invoking caller code, including candidates
	// that will be skipped after an overlapping earlier replacement is resolved.
	for _, candidate := range candidates {
		raw, err := text.Slice(markdown.Span{Start: candidate.Start, End: candidate.End})
		if err != nil || candidate.End <= candidate.Start || raw != candidate.Raw {
			return "", &markdown.Error{Code: markdown.ErrorCodeInvalidRequest, Message: "embedding plan does not match source"}
		}

		if !utf8.ValidString(candidate.Name) {
			return "", &markdown.Error{Code: markdown.ErrorCodeInvalidUTF8, Message: "embedding candidate is not valid UTF-8"}
		}

		if candidate.Kind != ReferenceKindUser && candidate.Kind != ReferenceKindGroup && candidate.Kind != ReferenceKindChannel {
			return "", &markdown.Error{Code: markdown.ErrorCodeInvalidRequest, Message: "invalid embedding lookup kind"}
		}
	}

	position := uint32(0)
	edits := make([]markdown.SourceEdit, 0, len(candidates))

	for _, candidate := range candidates {
		if candidate.Start < position {
			continue
		}

		id, ok := resolve(candidate.Kind, candidate.Name)
		if !ok || id == "" {
			continue
		}

		if !utf8.ValidString(id) {
			return "", &markdown.Error{Code: markdown.ErrorCodeInvalidUTF8, Message: "resolved identifier is not valid UTF-8"}
		}

		value := struct {
			Type string `json:"type"`
			Raw  string `json:"raw"`
			ID   string `json:"id"`
		}{Type: string(candidate.Kind), Raw: candidate.Raw, ID: id}

		var encoded bytes.Buffer
		encoder := json.NewEncoder(&encoded)
		encoder.SetEscapeHTML(false)
		if err := encoder.Encode(value); err != nil {
			return "", err
		}

		edits = append(edits, markdown.SourceEdit{Span: markdown.Span{Start: candidate.Start, End: candidate.End}, Text: "!" + javascriptJSON(encoded.Bytes())})
		position = candidate.End
	}

	return text.Replace(edits)
}

// MentionsUser reports whether the extraction mentions a user or one of their groups.
func MentionsUser(references References, userID string, groupIDs []string) bool {
	return slices.Contains(references.Mentions, userID) || slices.ContainsFunc(references.GroupMentions, func(id string) bool {
		return slices.Contains(groupIDs, id)
	})
}

// Go escapes JavaScript line separators even with HTML escaping disabled.
func javascriptJSON(raw []byte) string {
	raw = bytes.TrimSuffix(raw, []byte{'\n'})

	if !bytes.Contains(raw, []byte("\\u2028")) && !bytes.Contains(raw, []byte("\\u2029")) {
		return string(raw)
	}

	var output strings.Builder

	for len(raw) > 0 {
		if raw[0] != '\\' || len(raw) == 1 {
			output.WriteByte(raw[0])
			raw = raw[1:]
			continue
		}

		switch {
		case bytes.HasPrefix(raw, []byte("\\u2028")):
			output.WriteRune('\u2028')
			raw = raw[6:]
		case bytes.HasPrefix(raw, []byte("\\u2029")):
			output.WriteRune('\u2029')
			raw = raw[6:]
		default:
			output.Write(raw[:2])
			raw = raw[2:]
		}
	}

	return output.String()
}
