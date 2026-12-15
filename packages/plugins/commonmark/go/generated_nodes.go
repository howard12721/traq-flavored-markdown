// Code generated from Rust contracts. DO NOT EDIT.

package commonmark

import (
	"encoding/json"
	"fmt"
	"github.com/traPtitech/traq-flavored-markdown/packages/core/go/ast"
	"github.com/traPtitech/traq-flavored-markdown/packages/core/go/contract"
)

// Blockquote represents the Blockquote contract.
type Blockquote struct {
}

func (value *Blockquote) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire Blockquote
	var decoded wire

	if err := contract.Fields(object); err != nil {
		return err
	}

	*value = Blockquote(decoded)
	return nil
}

// CodeBlock represents the CodeBlock contract.
type CodeBlock struct {
	Fenced  bool   `json:"fenced"`
	Info    string `json:"info"`
	Literal string `json:"literal"`
}

func (value *CodeBlock) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire CodeBlock
	var decoded wire

	if err := contract.Fields(object, "fenced", "info", "literal"); err != nil {
		return err
	}

	if raw, present := object["fenced"]; present {
		if err := (contract.Decode[bool])(raw, &decoded.Fenced); err != nil {
			return fmt.Errorf("field %q: %w", "fenced", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "fenced")
	}

	if raw, present := object["info"]; present {
		if err := (contract.Decode[string])(raw, &decoded.Info); err != nil {
			return fmt.Errorf("field %q: %w", "info", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "info")
	}

	if raw, present := object["literal"]; present {
		if err := (contract.Decode[string])(raw, &decoded.Literal); err != nil {
			return fmt.Errorf("field %q: %w", "literal", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "literal")
	}

	*value = CodeBlock(decoded)
	return nil
}

// Emphasis represents the Emphasis contract.
type Emphasis struct {
}

func (value *Emphasis) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire Emphasis
	var decoded wire

	if err := contract.Fields(object); err != nil {
		return err
	}

	*value = Emphasis(decoded)
	return nil
}

// Hardbreak represents the Hardbreak contract.
type Hardbreak struct {
}

func (value *Hardbreak) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire Hardbreak
	var decoded wire

	if err := contract.Fields(object); err != nil {
		return err
	}

	*value = Hardbreak(decoded)
	return nil
}

// Heading represents the Heading contract.
type Heading struct {
	Level uint8 `json:"level"`
}

func (value *Heading) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire Heading
	var decoded wire

	if err := contract.Fields(object, "level"); err != nil {
		return err
	}

	if raw, present := object["level"]; present {
		if err := (func(raw json.RawMessage, value *uint8) error {
			if err := contract.Decode(raw, value); err != nil {
				return err
			}

			if *value < 1 || *value > 6 {
				return fmt.Errorf("number outside schema range")
			}

			return nil
		})(raw, &decoded.Level); err != nil {
			return fmt.Errorf("field %q: %w", "level", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "level")
	}

	*value = Heading(decoded)
	return nil
}

// HTMLBlock represents the HtmlBlock contract.
type HTMLBlock struct {
	Literal string `json:"literal"`
}

func (value *HTMLBlock) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire HTMLBlock
	var decoded wire

	if err := contract.Fields(object, "literal"); err != nil {
		return err
	}

	if raw, present := object["literal"]; present {
		if err := (contract.Decode[string])(raw, &decoded.Literal); err != nil {
			return fmt.Errorf("field %q: %w", "literal", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "literal")
	}

	*value = HTMLBlock(decoded)
	return nil
}

// HTMLInline represents the HtmlInline contract.
type HTMLInline struct {
	Literal string `json:"literal"`
}

func (value *HTMLInline) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire HTMLInline
	var decoded wire

	if err := contract.Fields(object, "literal"); err != nil {
		return err
	}

	if raw, present := object["literal"]; present {
		if err := (contract.Decode[string])(raw, &decoded.Literal); err != nil {
			return fmt.Errorf("field %q: %w", "literal", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "literal")
	}

	*value = HTMLInline(decoded)
	return nil
}

// Image represents the Image contract.
type Image struct {
	Destination string  `json:"destination"`
	LabelSource string  `json:"labelSource"`
	Title       *string `json:"title"`
}

func (value *Image) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire Image
	var decoded wire

	if err := contract.Fields(object, "destination", "labelSource", "title"); err != nil {
		return err
	}

	if raw, present := object["destination"]; present {
		if err := (contract.Decode[string])(raw, &decoded.Destination); err != nil {
			return fmt.Errorf("field %q: %w", "destination", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "destination")
	}

	if raw, present := object["labelSource"]; present {
		if err := (contract.Decode[string])(raw, &decoded.LabelSource); err != nil {
			return fmt.Errorf("field %q: %w", "labelSource", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "labelSource")
	}

	if raw, present := object["title"]; present {
		if err := (func(raw json.RawMessage, value **string) error {
			return contract.Nullable(raw, value, contract.Decode[string])
		})(raw, &decoded.Title); err != nil {
			return fmt.Errorf("field %q: %w", "title", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "title")
	}

	*value = Image(decoded)
	return nil
}

// InlineCode represents the InlineCode contract.
type InlineCode struct {
	Literal string `json:"literal"`
}

func (value *InlineCode) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire InlineCode
	var decoded wire

	if err := contract.Fields(object, "literal"); err != nil {
		return err
	}

	if raw, present := object["literal"]; present {
		if err := (contract.Decode[string])(raw, &decoded.Literal); err != nil {
			return fmt.Errorf("field %q: %w", "literal", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "literal")
	}

	*value = InlineCode(decoded)
	return nil
}

// Link represents the Link contract.
type Link struct {
	Destination LinkDestination `json:"destination"`
	Form        LinkForm        `json:"form"`
	Title       *string         `json:"title"`
}

func (value *Link) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire Link
	var decoded wire

	if err := contract.Fields(object, "destination", "form", "title"); err != nil {
		return err
	}

	if raw, present := object["destination"]; present {
		if err := (contract.Decode[LinkDestination])(raw, &decoded.Destination); err != nil {
			return fmt.Errorf("field %q: %w", "destination", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "destination")
	}

	if raw, present := object["form"]; present {
		if err := (contract.Decode[LinkForm])(raw, &decoded.Form); err != nil {
			return fmt.Errorf("field %q: %w", "form", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "form")
	}

	if raw, present := object["title"]; present {
		if err := (func(raw json.RawMessage, value **string) error {
			return contract.Nullable(raw, value, contract.Decode[string])
		})(raw, &decoded.Title); err != nil {
			return fmt.Errorf("field %q: %w", "title", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "title")
	}

	*value = Link(decoded)
	return nil
}

// LinkDestination represents the LinkDestination contract.
type LinkDestination struct {
	Kind LinkDestinationKind `json:"kind"`
	URL  string              `json:"url"`
}

func (value *LinkDestination) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire LinkDestination
	var decoded wire

	if err := contract.Fields(object, "kind", "url"); err != nil {
		return err
	}

	if raw, present := object["kind"]; present {
		if err := (contract.Decode[LinkDestinationKind])(raw, &decoded.Kind); err != nil {
			return fmt.Errorf("field %q: %w", "kind", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "kind")
	}

	if raw, present := object["url"]; present {
		if err := (contract.Decode[string])(raw, &decoded.URL); err != nil {
			return fmt.Errorf("field %q: %w", "url", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "url")
	}

	*value = LinkDestination(decoded)
	return nil
}

// LinkDestinationKind represents the LinkDestinationKind contract.
type LinkDestinationKind string

const (
	LinkDestinationKindAbsolute       LinkDestinationKind = "absolute"
	LinkDestinationKindRelative       LinkDestinationKind = "relative"
	LinkDestinationKindSchemeRelative LinkDestinationKind = "schemeRelative"
	LinkDestinationKindBareDomain     LinkDestinationKind = "bareDomain"
	LinkDestinationKindEmail          LinkDestinationKind = "email"
)

func (value *LinkDestinationKind) UnmarshalJSON(raw []byte) error {
	var decoded string
	if err := contract.Decode(raw, &decoded); err != nil {
		return err
	}

	if err := contract.Enum(decoded, "absolute", "relative", "schemeRelative", "bareDomain", "email"); err != nil {
		return err
	}

	*value = LinkDestinationKind(decoded)
	return nil
}

func (value LinkDestinationKind) MarshalJSON() ([]byte, error) {
	if err := contract.Enum(string(value), "absolute", "relative", "schemeRelative", "bareDomain", "email"); err != nil {
		return nil, err
	}

	return json.Marshal(string(value))
}

// LinkForm represents the LinkForm contract.
type LinkForm string

const (
	LinkFormExplicit LinkForm = "explicit"
	LinkFormAutolink LinkForm = "autolink"
	LinkFormLinkify  LinkForm = "linkify"
)

func (value *LinkForm) UnmarshalJSON(raw []byte) error {
	var decoded string
	if err := contract.Decode(raw, &decoded); err != nil {
		return err
	}

	if err := contract.Enum(decoded, "explicit", "autolink", "linkify"); err != nil {
		return err
	}

	*value = LinkForm(decoded)
	return nil
}

func (value LinkForm) MarshalJSON() ([]byte, error) {
	if err := contract.Enum(string(value), "explicit", "autolink", "linkify"); err != nil {
		return nil, err
	}

	return json.Marshal(string(value))
}

// List represents the List contract.
type List struct {
	Kind  ListKind `json:"kind"`
	Tight bool     `json:"tight"`
}

func (value *List) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire List
	var decoded wire

	if err := contract.Fields(object, "kind", "tight"); err != nil {
		return err
	}

	if raw, present := object["kind"]; present {
		if err := (contract.Decode[ListKind])(raw, &decoded.Kind); err != nil {
			return fmt.Errorf("field %q: %w", "kind", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "kind")
	}

	if raw, present := object["tight"]; present {
		if err := (contract.Decode[bool])(raw, &decoded.Tight); err != nil {
			return fmt.Errorf("field %q: %w", "tight", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "tight")
	}

	*value = List(decoded)
	return nil
}

// BulletMarker represents the BulletMarker contract.
type BulletMarker string

const (
	BulletMarkerDash     BulletMarker = "-"
	BulletMarkerPlus     BulletMarker = "+"
	BulletMarkerAsterisk BulletMarker = "*"
)

func (value *BulletMarker) UnmarshalJSON(raw []byte) error {
	var decoded string
	if err := contract.Decode(raw, &decoded); err != nil {
		return err
	}

	if err := contract.Enum(decoded, "-", "+", "*"); err != nil {
		return err
	}

	*value = BulletMarker(decoded)
	return nil
}

func (value BulletMarker) MarshalJSON() ([]byte, error) {
	if err := contract.Enum(string(value), "-", "+", "*"); err != nil {
		return nil, err
	}

	return json.Marshal(string(value))
}

// ListKind represents the ListKind contract.
type ListKind struct {
	Ordered *ListKindOrdered
	Bullet  *ListKindBullet
}

type ListKindOrdered struct {
	Delimiter OrderedDelimiter `json:"delimiter"`
	Start     uint32           `json:"start"`
}

type ListKindBullet struct {
	Marker BulletMarker `json:"marker"`
}

func (value *ListKind) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	var tag string
	if err := contract.Decode(object["type"], &tag); err != nil {
		return err
	}

	switch tag {
	case "ordered":
		var decoded ListKindOrdered

		if err := contract.Fields(object, "type", "delimiter", "start"); err != nil {
			return err
		}

		if raw, present := object["delimiter"]; present {
			if err := (contract.Decode[OrderedDelimiter])(raw, &decoded.Delimiter); err != nil {
				return fmt.Errorf("field %q: %w", "delimiter", err)
			}
		} else {
			return fmt.Errorf("missing required field %q", "delimiter")
		}

		if raw, present := object["start"]; present {
			if err := (func(raw json.RawMessage, value *uint32) error {
				if err := contract.Decode(raw, value); err != nil {
					return err
				}

				if *value < 0 || *value > 999999999 {
					return fmt.Errorf("number outside schema range")
				}

				return nil
			})(raw, &decoded.Start); err != nil {
				return fmt.Errorf("field %q: %w", "start", err)
			}
		} else {
			return fmt.Errorf("missing required field %q", "start")
		}

		*value = ListKind{Ordered: &decoded}
		return nil

	case "bullet":
		var decoded ListKindBullet

		if err := contract.Fields(object, "type", "marker"); err != nil {
			return err
		}

		if raw, present := object["marker"]; present {
			if err := (contract.Decode[BulletMarker])(raw, &decoded.Marker); err != nil {
				return fmt.Errorf("field %q: %w", "marker", err)
			}
		} else {
			return fmt.Errorf("missing required field %q", "marker")
		}

		*value = ListKind{Bullet: &decoded}
		return nil
	}

	return fmt.Errorf("unknown union tag %q", tag)
}

func (value ListKind) MarshalJSON() ([]byte, error) {
	count := 0

	if value.Ordered != nil {
		count++
	}

	if value.Bullet != nil {
		count++
	}

	if count != 1 {
		return nil, fmt.Errorf("union requires exactly one variant")
	}

	var raw []byte
	var err error

	if value.Ordered != nil {
		raw, err = json.Marshal(struct {
			Type string `json:"type"`
			*ListKindOrdered
		}{Type: "ordered", ListKindOrdered: value.Ordered})
	}

	if value.Bullet != nil {
		raw, err = json.Marshal(struct {
			Type string `json:"type"`
			*ListKindBullet
		}{Type: "bullet", ListKindBullet: value.Bullet})
	}

	if err != nil {
		return nil, err
	}

	var checked ListKind
	if err := json.Unmarshal(raw, &checked); err != nil {
		return nil, err
	}

	return raw, nil
}

// OrderedDelimiter represents the OrderedDelimiter contract.
type OrderedDelimiter string

const (
	OrderedDelimiterPeriod      OrderedDelimiter = "period"
	OrderedDelimiterParenthesis OrderedDelimiter = "parenthesis"
)

func (value *OrderedDelimiter) UnmarshalJSON(raw []byte) error {
	var decoded string
	if err := contract.Decode(raw, &decoded); err != nil {
		return err
	}

	if err := contract.Enum(decoded, "period", "parenthesis"); err != nil {
		return err
	}

	*value = OrderedDelimiter(decoded)
	return nil
}

func (value OrderedDelimiter) MarshalJSON() ([]byte, error) {
	if err := contract.Enum(string(value), "period", "parenthesis"); err != nil {
		return nil, err
	}

	return json.Marshal(string(value))
}

// ListItem represents the ListItem contract.
type ListItem struct {
}

func (value *ListItem) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire ListItem
	var decoded wire

	if err := contract.Fields(object); err != nil {
		return err
	}

	*value = ListItem(decoded)
	return nil
}

// Paragraph represents the Paragraph contract.
type Paragraph struct {
}

func (value *Paragraph) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire Paragraph
	var decoded wire

	if err := contract.Fields(object); err != nil {
		return err
	}

	*value = Paragraph(decoded)
	return nil
}

// Softbreak represents the Softbreak contract.
type Softbreak struct {
}

func (value *Softbreak) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire Softbreak
	var decoded wire

	if err := contract.Fields(object); err != nil {
		return err
	}

	*value = Softbreak(decoded)
	return nil
}

// Strong represents the Strong contract.
type Strong struct {
}

func (value *Strong) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire Strong
	var decoded wire

	if err := contract.Fields(object); err != nil {
		return err
	}

	*value = Strong(decoded)
	return nil
}

// Text represents the Text contract.
type Text struct {
	Value string `json:"value"`
}

func (value *Text) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire Text
	var decoded wire

	if err := contract.Fields(object, "value"); err != nil {
		return err
	}

	if raw, present := object["value"]; present {
		if err := (contract.Decode[string])(raw, &decoded.Value); err != nil {
			return fmt.Errorf("field %q: %w", "value", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "value")
	}

	*value = Text(decoded)
	return nil
}

// ThematicBreak represents the ThematicBreak contract.
type ThematicBreak struct {
	Marker string `json:"marker"`
}

func (value *ThematicBreak) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire ThematicBreak
	var decoded wire

	if err := contract.Fields(object, "marker"); err != nil {
		return err
	}

	if raw, present := object["marker"]; present {
		if err := (contract.Decode[string])(raw, &decoded.Marker); err != nil {
			return fmt.Errorf("field %q: %w", "marker", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "marker")
	}

	*value = ThematicBreak(decoded)
	return nil
}

const BlockquoteName = "commonmark.blockquote"

func (*Blockquote) NodePayload() {}

func (*Blockquote) NodeKind() string { return BlockquoteName }

func (*Blockquote) DecodeScalar(key, value string) bool { return key == "" && value == "" }

func (*Blockquote) NodeStructure() ast.NodeStructure {
	return ast.NodeStructure{Role: "block", Children: ast.ChildStructure{Kind: "roles", Roles: []string{"block"}, Nonempty: false}}
}

const CodeBlockName = "commonmark.code_block"

func (*CodeBlock) NodePayload() {}

func (*CodeBlock) NodeKind() string { return CodeBlockName }

func (*CodeBlock) NodeStructure() ast.NodeStructure {
	return ast.NodeStructure{Role: "block", Children: ast.ChildStructure{Kind: "leaf"}}
}

const EmphasisName = "commonmark.emphasis"

func (*Emphasis) NodePayload() {}

func (*Emphasis) NodeKind() string { return EmphasisName }

func (*Emphasis) DecodeScalar(key, value string) bool { return key == "" && value == "" }

func (*Emphasis) NodeStructure() ast.NodeStructure {
	return ast.NodeStructure{Role: "inline", Children: ast.ChildStructure{Kind: "roles", Roles: []string{"inline"}, Nonempty: false}}
}

const HardbreakName = "commonmark.hardbreak"

func (*Hardbreak) NodePayload() {}

func (*Hardbreak) NodeKind() string { return HardbreakName }

func (*Hardbreak) DecodeScalar(key, value string) bool { return key == "" && value == "" }

func (*Hardbreak) NodeStructure() ast.NodeStructure {
	return ast.NodeStructure{Role: "inline", Children: ast.ChildStructure{Kind: "leaf"}}
}

const HeadingName = "commonmark.heading"

func (*Heading) NodePayload() {}

func (*Heading) NodeKind() string { return HeadingName }

func (*Heading) NodeStructure() ast.NodeStructure {
	return ast.NodeStructure{Role: "block", Children: ast.ChildStructure{Kind: "roles", Roles: []string{"inline"}, Nonempty: false}}
}

const HTMLBlockName = "commonmark.html_block"

func (*HTMLBlock) NodePayload() {}

func (*HTMLBlock) NodeKind() string { return HTMLBlockName }

func (p *HTMLBlock) DecodeScalar(key, value string) bool {
	if key != "literal" {
		return false
	}

	p.Literal = value

	return true
}

func (*HTMLBlock) NodeStructure() ast.NodeStructure {
	return ast.NodeStructure{Role: "block", Children: ast.ChildStructure{Kind: "leaf"}}
}

const HTMLInlineName = "commonmark.html_inline"

func (*HTMLInline) NodePayload() {}

func (*HTMLInline) NodeKind() string { return HTMLInlineName }

func (p *HTMLInline) DecodeScalar(key, value string) bool {
	if key != "literal" {
		return false
	}

	p.Literal = value

	return true
}

func (*HTMLInline) NodeStructure() ast.NodeStructure {
	return ast.NodeStructure{Role: "inline", Children: ast.ChildStructure{Kind: "leaf"}}
}

const ImageName = "commonmark.image"

func (*Image) NodePayload() {}

func (*Image) NodeKind() string { return ImageName }

func (*Image) NodeStructure() ast.NodeStructure {
	return ast.NodeStructure{Role: "inline", Children: ast.ChildStructure{Kind: "roles", Roles: []string{"inline"}, Nonempty: false}}
}

const InlineCodeName = "commonmark.inline_code"

func (*InlineCode) NodePayload() {}

func (*InlineCode) NodeKind() string { return InlineCodeName }

func (p *InlineCode) DecodeScalar(key, value string) bool {
	if key != "literal" {
		return false
	}

	p.Literal = value

	return true
}

func (*InlineCode) NodeStructure() ast.NodeStructure {
	return ast.NodeStructure{Role: "inline", Children: ast.ChildStructure{Kind: "leaf"}}
}

const LinkName = "commonmark.link"

func (*Link) NodePayload() {}

func (*Link) NodeKind() string { return LinkName }

func (*Link) NodeStructure() ast.NodeStructure {
	return ast.NodeStructure{Role: "inline", Children: ast.ChildStructure{Kind: "roles", Roles: []string{"inline"}, Nonempty: false}}
}

const ListName = "commonmark.list"

func (*List) NodePayload() {}

func (*List) NodeKind() string { return ListName }

func (*List) NodeStructure() ast.NodeStructure {
	return ast.NodeStructure{Role: "block", Children: ast.ChildStructure{Kind: "types", Types: []string{"commonmark.list_item"}, Nonempty: true}}
}

const ListItemName = "commonmark.list_item"

func (*ListItem) NodePayload() {}

func (*ListItem) NodeKind() string { return ListItemName }

func (*ListItem) DecodeScalar(key, value string) bool { return key == "" && value == "" }

func (*ListItem) NodeStructure() ast.NodeStructure {
	return ast.NodeStructure{Role: "structural", Children: ast.ChildStructure{Kind: "roles", Roles: []string{"block"}, Nonempty: false}}
}

const ParagraphName = "commonmark.paragraph"

func (*Paragraph) NodePayload() {}

func (*Paragraph) NodeKind() string { return ParagraphName }

func (*Paragraph) DecodeScalar(key, value string) bool { return key == "" && value == "" }

func (*Paragraph) NodeStructure() ast.NodeStructure {
	return ast.NodeStructure{Role: "block", Children: ast.ChildStructure{Kind: "roles", Roles: []string{"inline"}, Nonempty: false}}
}

const SoftbreakName = "commonmark.softbreak"

func (*Softbreak) NodePayload() {}

func (*Softbreak) NodeKind() string { return SoftbreakName }

func (*Softbreak) DecodeScalar(key, value string) bool { return key == "" && value == "" }

func (*Softbreak) NodeStructure() ast.NodeStructure {
	return ast.NodeStructure{Role: "inline", Children: ast.ChildStructure{Kind: "leaf"}}
}

const StrongName = "commonmark.strong"

func (*Strong) NodePayload() {}

func (*Strong) NodeKind() string { return StrongName }

func (*Strong) DecodeScalar(key, value string) bool { return key == "" && value == "" }

func (*Strong) NodeStructure() ast.NodeStructure {
	return ast.NodeStructure{Role: "inline", Children: ast.ChildStructure{Kind: "roles", Roles: []string{"inline"}, Nonempty: false}}
}

const TextName = "commonmark.text"

func (*Text) NodePayload() {}

func (*Text) NodeKind() string { return TextName }

func (p *Text) DecodeScalar(key, value string) bool {
	if key != "value" {
		return false
	}

	p.Value = value

	return true
}

func (*Text) NodeStructure() ast.NodeStructure {
	return ast.NodeStructure{Role: "inline", Children: ast.ChildStructure{Kind: "leaf"}}
}

const ThematicBreakName = "commonmark.thematic_break"

func (*ThematicBreak) NodePayload() {}

func (*ThematicBreak) NodeKind() string { return ThematicBreakName }

func (p *ThematicBreak) DecodeScalar(key, value string) bool {
	if key != "marker" {
		return false
	}

	p.Marker = value

	return true
}

func (*ThematicBreak) NodeStructure() ast.NodeStructure {
	return ast.NodeStructure{Role: "block", Children: ast.ChildStructure{Kind: "leaf"}}
}

func NewPayload(kind string) ast.Payload {
	switch kind {
	case BlockquoteName:
		return &Blockquote{}
	case CodeBlockName:
		return &CodeBlock{}
	case EmphasisName:
		return &Emphasis{}
	case HardbreakName:
		return &Hardbreak{}
	case HeadingName:
		return &Heading{}
	case HTMLBlockName:
		return &HTMLBlock{}
	case HTMLInlineName:
		return &HTMLInline{}
	case ImageName:
		return &Image{}
	case InlineCodeName:
		return &InlineCode{}
	case LinkName:
		return &Link{}
	case ListName:
		return &List{}
	case ListItemName:
		return &ListItem{}
	case ParagraphName:
		return &Paragraph{}
	case SoftbreakName:
		return &Softbreak{}
	case StrongName:
		return &Strong{}
	case TextName:
		return &Text{}
	case ThematicBreakName:
		return &ThematicBreak{}
	}

	return nil
}
