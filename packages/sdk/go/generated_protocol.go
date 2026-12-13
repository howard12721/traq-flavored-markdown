// Code generated from Rust contracts. DO NOT EDIT.

package markdown

import (
	"encoding/json"
	"fmt"
	"github.com/traPtitech/traq-flavored-markdown/packages/core/go/contract"
)

// GrammarCatalog A snapshot of the available building blocks. IDs are local to this catalog.
type GrammarCatalog struct {
	Groups        []GroupSpec    `json:"groups"`
	PluginExports []PluginExport `json:"pluginExports"`
	Plugins       []PluginSpec   `json:"plugins"`
	Rules         []RuleSpec     `json:"rules"`
}

func (value *GrammarCatalog) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire GrammarCatalog
	var decoded wire

	if err := contract.Fields(object, "groups", "pluginExports", "plugins", "rules"); err != nil {
		return err
	}

	if raw, present := object["groups"]; present {
		if err := (func(raw json.RawMessage, value *[]GroupSpec) error {
			if err := contract.Array(raw, value, contract.Decode[GroupSpec]); err != nil {
				return err
			}

			return nil
		})(raw, &decoded.Groups); err != nil {
			return fmt.Errorf("field %q: %w", "groups", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "groups")
	}

	if raw, present := object["pluginExports"]; present {
		if err := (func(raw json.RawMessage, value *[]PluginExport) error {
			if err := contract.Array(raw, value, contract.Decode[PluginExport]); err != nil {
				return err
			}

			return nil
		})(raw, &decoded.PluginExports); err != nil {
			return fmt.Errorf("field %q: %w", "pluginExports", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "pluginExports")
	}

	if raw, present := object["plugins"]; present {
		if err := (func(raw json.RawMessage, value *[]PluginSpec) error {
			if err := contract.Array(raw, value, contract.Decode[PluginSpec]); err != nil {
				return err
			}

			return nil
		})(raw, &decoded.Plugins); err != nil {
			return fmt.Errorf("field %q: %w", "plugins", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "plugins")
	}

	if raw, present := object["rules"]; present {
		if err := (func(raw json.RawMessage, value *[]RuleSpec) error {
			if err := contract.Array(raw, value, contract.Decode[RuleSpec]); err != nil {
				return err
			}

			return nil
		})(raw, &decoded.Rules); err != nil {
			return fmt.Errorf("field %q: %w", "rules", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "rules")
	}

	*value = GrammarCatalog(decoded)
	return nil
}

// GroupID represents the GroupId contract.
type GroupID uint32

func (value *GroupID) UnmarshalJSON(raw []byte) error {
	var decoded uint32
	if err := (func(raw json.RawMessage, value *uint32) error {
		if err := contract.Decode(raw, value); err != nil {
			return err
		}

		if *value < 0 || *value > 4294967295 {
			return fmt.Errorf("number outside schema range")
		}

		return nil
	})(raw, &decoded); err != nil {
		return err
	}

	*value = GroupID(decoded)
	return nil
}

func (value GroupID) MarshalJSON() ([]byte, error) {
	raw, err := json.Marshal(uint32(value))
	if err != nil {
		return nil, err
	}

	var checked GroupID
	if err := json.Unmarshal(raw, &checked); err != nil {
		return nil, err
	}

	return raw, nil
}

// GroupSpec represents the GroupSpec contract.
type GroupSpec struct {
	Name   string                          `json:"name"`
	Parent contract.NullableField[GroupID] `json:"parent,omitzero"`
}

func (value *GroupSpec) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire GroupSpec
	var decoded wire

	if err := contract.Fields(object, "name", "parent"); err != nil {
		return err
	}

	if raw, present := object["name"]; present {
		if err := (contract.Decode[string])(raw, &decoded.Name); err != nil {
			return fmt.Errorf("field %q: %w", "name", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "name")
	}

	if raw, present := object["parent"]; present {
		if err := (func(raw json.RawMessage, value **GroupID) error {
			return contract.Nullable(raw, value, contract.Decode[GroupID])
		})(raw, &decoded.Parent.Value); err != nil {
			return fmt.Errorf("field %q: %w", "parent", err)
		}

		decoded.Parent.Present = true
	}

	*value = GroupSpec(decoded)
	return nil
}

// PluginExport represents the PluginExport contract.
type PluginExport struct {
	Group  string   `json:"group"`
	ID     PluginID `json:"id"`
	Member string   `json:"member"`
}

func (value *PluginExport) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire PluginExport
	var decoded wire

	if err := contract.Fields(object, "group", "id", "member"); err != nil {
		return err
	}

	if raw, present := object["group"]; present {
		if err := (contract.Decode[string])(raw, &decoded.Group); err != nil {
			return fmt.Errorf("field %q: %w", "group", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "group")
	}

	if raw, present := object["id"]; present {
		if err := (contract.Decode[PluginID])(raw, &decoded.ID); err != nil {
			return fmt.Errorf("field %q: %w", "id", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "id")
	}

	if raw, present := object["member"]; present {
		if err := (contract.Decode[string])(raw, &decoded.Member); err != nil {
			return fmt.Errorf("field %q: %w", "member", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "member")
	}

	*value = PluginExport(decoded)
	return nil
}

// PluginID represents the PluginId contract.
type PluginID uint32

func (value *PluginID) UnmarshalJSON(raw []byte) error {
	var decoded uint32
	if err := (func(raw json.RawMessage, value *uint32) error {
		if err := contract.Decode(raw, value); err != nil {
			return err
		}

		if *value < 0 || *value > 4294967295 {
			return fmt.Errorf("number outside schema range")
		}

		return nil
	})(raw, &decoded); err != nil {
		return err
	}

	*value = PluginID(decoded)
	return nil
}

func (value PluginID) MarshalJSON() ([]byte, error) {
	raw, err := json.Marshal(uint32(value))
	if err != nil {
		return nil, err
	}

	var checked PluginID
	if err := json.Unmarshal(raw, &checked); err != nil {
		return nil, err
	}

	return raw, nil
}

// PluginSpec represents the PluginSpec contract.
type PluginSpec struct {
	BlockPolicy  contract.NullableField[PluginID] `json:"blockPolicy,omitzero"`
	Group        contract.NullableField[GroupID]  `json:"group,omitzero"`
	Name         string                           `json:"name"`
	Rules        []RuleID                         `json:"rules"`
	TextProvider contract.NullableField[PluginID] `json:"textProvider,omitzero"`
}

func (value *PluginSpec) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire PluginSpec
	var decoded wire

	if err := contract.Fields(object, "blockPolicy", "group", "name", "rules", "textProvider"); err != nil {
		return err
	}

	if raw, present := object["blockPolicy"]; present {
		if err := (func(raw json.RawMessage, value **PluginID) error {
			return contract.Nullable(raw, value, contract.Decode[PluginID])
		})(raw, &decoded.BlockPolicy.Value); err != nil {
			return fmt.Errorf("field %q: %w", "blockPolicy", err)
		}

		decoded.BlockPolicy.Present = true
	}

	if raw, present := object["group"]; present {
		if err := (func(raw json.RawMessage, value **GroupID) error {
			return contract.Nullable(raw, value, contract.Decode[GroupID])
		})(raw, &decoded.Group.Value); err != nil {
			return fmt.Errorf("field %q: %w", "group", err)
		}

		decoded.Group.Present = true
	}

	if raw, present := object["name"]; present {
		if err := (contract.Decode[string])(raw, &decoded.Name); err != nil {
			return fmt.Errorf("field %q: %w", "name", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "name")
	}

	if raw, present := object["rules"]; present {
		if err := (func(raw json.RawMessage, value *[]RuleID) error {
			if err := contract.Array(raw, value, contract.Decode[RuleID]); err != nil {
				return err
			}

			return nil
		})(raw, &decoded.Rules); err != nil {
			return fmt.Errorf("field %q: %w", "rules", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "rules")
	}

	if raw, present := object["textProvider"]; present {
		if err := (func(raw json.RawMessage, value **PluginID) error {
			return contract.Nullable(raw, value, contract.Decode[PluginID])
		})(raw, &decoded.TextProvider.Value); err != nil {
			return fmt.Errorf("field %q: %w", "textProvider", err)
		}

		decoded.TextProvider.Present = true
	}

	*value = PluginSpec(decoded)
	return nil
}

// RuleID represents the RuleId contract.
type RuleID uint32

func (value *RuleID) UnmarshalJSON(raw []byte) error {
	var decoded uint32
	if err := (func(raw json.RawMessage, value *uint32) error {
		if err := contract.Decode(raw, value); err != nil {
			return err
		}

		if *value < 0 || *value > 4294967295 {
			return fmt.Errorf("number outside schema range")
		}

		return nil
	})(raw, &decoded); err != nil {
		return err
	}

	*value = RuleID(decoded)
	return nil
}

func (value RuleID) MarshalJSON() ([]byte, error) {
	raw, err := json.Marshal(uint32(value))
	if err != nil {
		return nil, err
	}

	var checked RuleID
	if err := json.Unmarshal(raw, &checked); err != nil {
		return nil, err
	}

	return raw, nil
}

// RuleSpec represents the RuleSpec contract.
type RuleSpec struct {
	Name  *string    `json:"name"`
	Phase ParsePhase `json:"phase"`
}

func (value *RuleSpec) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire RuleSpec
	var decoded wire

	if err := contract.Fields(object, "name", "phase"); err != nil {
		return err
	}

	if raw, present := object["name"]; present {
		if err := (func(raw json.RawMessage, value **string) error {
			return contract.Nullable(raw, value, contract.Decode[string])
		})(raw, &decoded.Name); err != nil {
			return fmt.Errorf("field %q: %w", "name", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "name")
	}

	if raw, present := object["phase"]; present {
		if err := (contract.Decode[ParsePhase])(raw, &decoded.Phase); err != nil {
			return fmt.Errorf("field %q: %w", "phase", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "phase")
	}

	*value = RuleSpec(decoded)
	return nil
}

// GrammarConfiguration represents the GrammarConfiguration contract.
type GrammarConfiguration struct {
	Edits  []GrammarEdit `json:"edits"`
	Recipe GrammarRecipe `json:"recipe"`
}

func (value *GrammarConfiguration) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire GrammarConfiguration
	var decoded wire

	if err := contract.Fields(object, "edits", "recipe"); err != nil {
		return err
	}

	if raw, present := object["edits"]; present {
		if err := (func(raw json.RawMessage, value *[]GrammarEdit) error {
			if err := contract.Array(raw, value, contract.Decode[GrammarEdit]); err != nil {
				return err
			}

			return nil
		})(raw, &decoded.Edits); err != nil {
			return fmt.Errorf("field %q: %w", "edits", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "edits")
	}

	if raw, present := object["recipe"]; present {
		if err := (contract.Decode[GrammarRecipe])(raw, &decoded.Recipe); err != nil {
			return fmt.Errorf("field %q: %w", "recipe", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "recipe")
	}

	*value = GrammarConfiguration(decoded)
	return nil
}

// GrammarEdit represents the GrammarEdit contract.
type GrammarEdit struct {
	AddPlugin      *GrammarEditAddPlugin
	RemovePlugin   *GrammarEditRemovePlugin
	MoveRuleBefore *GrammarEditMoveRuleBefore
	SetRuleOrder   *GrammarEditSetRuleOrder
}

type GrammarEditAddPlugin struct {
	Plugin string `json:"plugin"`
}

type GrammarEditRemovePlugin struct {
	Plugin string `json:"plugin"`
}

type GrammarEditMoveRuleBefore struct {
	Anchor RuleID `json:"anchor"`
	Rule   RuleID `json:"rule"`
}

type GrammarEditSetRuleOrder struct {
	Order []RuleID `json:"order"`
}

func (value *GrammarEdit) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	var tag string
	if err := contract.Decode(object["type"], &tag); err != nil {
		return err
	}

	switch tag {
	case "addPlugin":
		var decoded GrammarEditAddPlugin

		if err := contract.Fields(object, "type", "plugin"); err != nil {
			return err
		}

		if raw, present := object["plugin"]; present {
			if err := (contract.Decode[string])(raw, &decoded.Plugin); err != nil {
				return fmt.Errorf("field %q: %w", "plugin", err)
			}
		} else {
			return fmt.Errorf("missing required field %q", "plugin")
		}

		*value = GrammarEdit{AddPlugin: &decoded}
		return nil

	case "removePlugin":
		var decoded GrammarEditRemovePlugin

		if err := contract.Fields(object, "type", "plugin"); err != nil {
			return err
		}

		if raw, present := object["plugin"]; present {
			if err := (contract.Decode[string])(raw, &decoded.Plugin); err != nil {
				return fmt.Errorf("field %q: %w", "plugin", err)
			}
		} else {
			return fmt.Errorf("missing required field %q", "plugin")
		}

		*value = GrammarEdit{RemovePlugin: &decoded}
		return nil

	case "moveRuleBefore":
		var decoded GrammarEditMoveRuleBefore

		if err := contract.Fields(object, "type", "anchor", "rule"); err != nil {
			return err
		}

		if raw, present := object["anchor"]; present {
			if err := (contract.Decode[RuleID])(raw, &decoded.Anchor); err != nil {
				return fmt.Errorf("field %q: %w", "anchor", err)
			}
		} else {
			return fmt.Errorf("missing required field %q", "anchor")
		}

		if raw, present := object["rule"]; present {
			if err := (contract.Decode[RuleID])(raw, &decoded.Rule); err != nil {
				return fmt.Errorf("field %q: %w", "rule", err)
			}
		} else {
			return fmt.Errorf("missing required field %q", "rule")
		}

		*value = GrammarEdit{MoveRuleBefore: &decoded}
		return nil

	case "setRuleOrder":
		var decoded GrammarEditSetRuleOrder

		if err := contract.Fields(object, "type", "order"); err != nil {
			return err
		}

		if raw, present := object["order"]; present {
			if err := (func(raw json.RawMessage, value *[]RuleID) error {
				if err := contract.Array(raw, value, contract.Decode[RuleID]); err != nil {
					return err
				}

				return nil
			})(raw, &decoded.Order); err != nil {
				return fmt.Errorf("field %q: %w", "order", err)
			}
		} else {
			return fmt.Errorf("missing required field %q", "order")
		}

		*value = GrammarEdit{SetRuleOrder: &decoded}
		return nil
	}

	return fmt.Errorf("unknown union tag %q", tag)
}

func (value GrammarEdit) MarshalJSON() ([]byte, error) {
	count := 0

	if value.AddPlugin != nil {
		count++
	}

	if value.RemovePlugin != nil {
		count++
	}

	if value.MoveRuleBefore != nil {
		count++
	}

	if value.SetRuleOrder != nil {
		count++
	}

	if count != 1 {
		return nil, fmt.Errorf("union requires exactly one variant")
	}

	var raw []byte
	var err error

	if value.AddPlugin != nil {
		raw, err = json.Marshal(struct {
			Type string `json:"type"`
			*GrammarEditAddPlugin
		}{Type: "addPlugin", GrammarEditAddPlugin: value.AddPlugin})
	}

	if value.RemovePlugin != nil {
		raw, err = json.Marshal(struct {
			Type string `json:"type"`
			*GrammarEditRemovePlugin
		}{Type: "removePlugin", GrammarEditRemovePlugin: value.RemovePlugin})
	}

	if value.MoveRuleBefore != nil {
		raw, err = json.Marshal(struct {
			Type string `json:"type"`
			*GrammarEditMoveRuleBefore
		}{Type: "moveRuleBefore", GrammarEditMoveRuleBefore: value.MoveRuleBefore})
	}

	if value.SetRuleOrder != nil {
		raw, err = json.Marshal(struct {
			Type string `json:"type"`
			*GrammarEditSetRuleOrder
		}{Type: "setRuleOrder", GrammarEditSetRuleOrder: value.SetRuleOrder})
	}

	if err != nil {
		return nil, err
	}

	var checked GrammarEdit
	if err := json.Unmarshal(raw, &checked); err != nil {
		return nil, err
	}

	return raw, nil
}

// GrammarRecipe An ordered set of plugins and precedence constraints resolved by the host's registry.
type GrammarRecipe struct {
	Before  []RulePrecedence `json:"before"`
	Plugins []string         `json:"plugins"`
}

func (value *GrammarRecipe) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire GrammarRecipe
	var decoded wire

	if err := contract.Fields(object, "before", "plugins"); err != nil {
		return err
	}

	if raw, present := object["before"]; present {
		if err := (func(raw json.RawMessage, value *[]RulePrecedence) error {
			if err := contract.Array(raw, value, contract.Decode[RulePrecedence]); err != nil {
				return err
			}

			return nil
		})(raw, &decoded.Before); err != nil {
			return fmt.Errorf("field %q: %w", "before", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "before")
	}

	if raw, present := object["plugins"]; present {
		if err := (func(raw json.RawMessage, value *[]string) error {
			if err := contract.Array(raw, value, contract.Decode[string]); err != nil {
				return err
			}

			return nil
		})(raw, &decoded.Plugins); err != nil {
			return fmt.Errorf("field %q: %w", "plugins", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "plugins")
	}

	*value = GrammarRecipe(decoded)
	return nil
}

// RulePrecedence Both rule paths use the registered plugin name followed by the rule name.
type RulePrecedence struct {
	Anchor string     `json:"anchor"`
	Phase  ParsePhase `json:"phase"`
	Rule   string     `json:"rule"`
}

func (value *RulePrecedence) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire RulePrecedence
	var decoded wire

	if err := contract.Fields(object, "anchor", "phase", "rule"); err != nil {
		return err
	}

	if raw, present := object["anchor"]; present {
		if err := (contract.Decode[string])(raw, &decoded.Anchor); err != nil {
			return fmt.Errorf("field %q: %w", "anchor", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "anchor")
	}

	if raw, present := object["phase"]; present {
		if err := (contract.Decode[ParsePhase])(raw, &decoded.Phase); err != nil {
			return fmt.Errorf("field %q: %w", "phase", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "phase")
	}

	if raw, present := object["rule"]; present {
		if err := (contract.Decode[string])(raw, &decoded.Rule); err != nil {
			return fmt.Errorf("field %q: %w", "rule", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "rule")
	}

	*value = RulePrecedence(decoded)
	return nil
}

// SyntaxRecords represents the SyntaxRecords contract.
type SyntaxRecords struct {
	Detached []SyntaxMarker  `json:"detached"`
	Nodes    []*SourceSyntax `json:"nodes"`
}

func (value *SyntaxRecords) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire SyntaxRecords
	var decoded wire

	if err := contract.Fields(object, "detached", "nodes"); err != nil {
		return err
	}

	if raw, present := object["detached"]; present {
		if err := (func(raw json.RawMessage, value *[]SyntaxMarker) error {
			if err := contract.Array(raw, value, contract.Decode[SyntaxMarker]); err != nil {
				return err
			}

			return nil
		})(raw, &decoded.Detached); err != nil {
			return fmt.Errorf("field %q: %w", "detached", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "detached")
	}

	if raw, present := object["nodes"]; present {
		if err := (func(raw json.RawMessage, value *[]*SourceSyntax) error {
			if err := contract.Array(raw, value, func(raw json.RawMessage, value **SourceSyntax) error {
				return contract.Nullable(raw, value, contract.Decode[SourceSyntax])
			}); err != nil {
				return err
			}

			return nil
		})(raw, &decoded.Nodes); err != nil {
			return fmt.Errorf("field %q: %w", "nodes", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "nodes")
	}

	*value = SyntaxRecords(decoded)
	return nil
}

// SourceSyntax represents the SourceSyntax contract.
type SourceSyntax struct {
	Content []SyntaxSpan   `json:"content"`
	Markers []SyntaxMarker `json:"markers"`
}

func (value *SourceSyntax) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire SourceSyntax
	var decoded wire

	if err := contract.Fields(object, "content", "markers"); err != nil {
		return err
	}

	if raw, present := object["content"]; present {
		if err := (func(raw json.RawMessage, value *[]SyntaxSpan) error {
			if err := contract.Array(raw, value, contract.Decode[SyntaxSpan]); err != nil {
				return err
			}

			return nil
		})(raw, &decoded.Content); err != nil {
			return fmt.Errorf("field %q: %w", "content", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "content")
	}

	if raw, present := object["markers"]; present {
		if err := (func(raw json.RawMessage, value *[]SyntaxMarker) error {
			if err := contract.Array(raw, value, contract.Decode[SyntaxMarker]); err != nil {
				return err
			}

			return nil
		})(raw, &decoded.Markers); err != nil {
			return fmt.Errorf("field %q: %w", "markers", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "markers")
	}

	*value = SourceSyntax(decoded)
	return nil
}

// SyntaxMarker represents the SyntaxMarker contract.
type SyntaxMarker struct {
	Columns contract.NullableField[uint32] `json:"columns,omitzero"`
	Kind    SyntaxMarkerKind               `json:"kind"`
	Spans   []SyntaxSpan                   `json:"spans"`
	Text    contract.NullableField[string] `json:"text,omitzero"`
}

func (value *SyntaxMarker) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire SyntaxMarker
	var decoded wire

	if err := contract.Fields(object, "columns", "kind", "spans", "text"); err != nil {
		return err
	}

	if raw, present := object["columns"]; present {
		if err := (func(raw json.RawMessage, value **uint32) error {
			return contract.Nullable(raw, value, func(raw json.RawMessage, value *uint32) error {
				if err := contract.Decode(raw, value); err != nil {
					return err
				}

				if *value < 0 || *value > 4294967295 {
					return fmt.Errorf("number outside schema range")
				}

				return nil
			})
		})(raw, &decoded.Columns.Value); err != nil {
			return fmt.Errorf("field %q: %w", "columns", err)
		}

		decoded.Columns.Present = true
	}

	if raw, present := object["kind"]; present {
		if err := (contract.Decode[SyntaxMarkerKind])(raw, &decoded.Kind); err != nil {
			return fmt.Errorf("field %q: %w", "kind", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "kind")
	}

	if raw, present := object["spans"]; present {
		if err := (func(raw json.RawMessage, value *[]SyntaxSpan) error {
			if err := contract.Array(raw, value, contract.Decode[SyntaxSpan]); err != nil {
				return err
			}

			return nil
		})(raw, &decoded.Spans); err != nil {
			return fmt.Errorf("field %q: %w", "spans", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "spans")
	}

	if raw, present := object["text"]; present {
		if err := (func(raw json.RawMessage, value **string) error {
			return contract.Nullable(raw, value, contract.Decode[string])
		})(raw, &decoded.Text.Value); err != nil {
			return fmt.Errorf("field %q: %w", "text", err)
		}

		decoded.Text.Present = true
	}

	*value = SyntaxMarker(decoded)
	return nil
}

// SyntaxMarkerKind represents the SyntaxMarkerKind contract.
type SyntaxMarkerKind string

const (
	SyntaxMarkerKindOpen       SyntaxMarkerKind = "open"
	SyntaxMarkerKindClose      SyntaxMarkerKind = "close"
	SyntaxMarkerKindPrefix     SyntaxMarkerKind = "prefix"
	SyntaxMarkerKindInfo       SyntaxMarkerKind = "info"
	SyntaxMarkerKindSeparator  SyntaxMarkerKind = "separator"
	SyntaxMarkerKindDefinition SyntaxMarkerKind = "definition"
)

func (value *SyntaxMarkerKind) UnmarshalJSON(raw []byte) error {
	var decoded string
	if err := contract.Decode(raw, &decoded); err != nil {
		return err
	}

	if err := contract.Enum(decoded, "open", "close", "prefix", "info", "separator", "definition"); err != nil {
		return err
	}

	*value = SyntaxMarkerKind(decoded)
	return nil
}

func (value SyntaxMarkerKind) MarshalJSON() ([]byte, error) {
	if err := contract.Enum(string(value), "open", "close", "prefix", "info", "separator", "definition"); err != nil {
		return nil, err
	}

	return json.Marshal(string(value))
}

// SyntaxSpan represents the SyntaxSpan contract.
type SyntaxSpan struct {
	End   uint32 `json:"end"`
	Start uint32 `json:"start"`
}

func (value *SyntaxSpan) UnmarshalJSON(raw []byte) error {
	object, err := contract.Object(raw)
	if err != nil {
		return err
	}

	type wire SyntaxSpan
	var decoded wire

	if err := contract.Fields(object, "end", "start"); err != nil {
		return err
	}

	if raw, present := object["end"]; present {
		if err := (func(raw json.RawMessage, value *uint32) error {
			if err := contract.Decode(raw, value); err != nil {
				return err
			}

			if *value < 0 || *value > 4294967295 {
				return fmt.Errorf("number outside schema range")
			}

			return nil
		})(raw, &decoded.End); err != nil {
			return fmt.Errorf("field %q: %w", "end", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "end")
	}

	if raw, present := object["start"]; present {
		if err := (func(raw json.RawMessage, value *uint32) error {
			if err := contract.Decode(raw, value); err != nil {
				return err
			}

			if *value < 0 || *value > 4294967295 {
				return fmt.Errorf("number outside schema range")
			}

			return nil
		})(raw, &decoded.Start); err != nil {
			return fmt.Errorf("field %q: %w", "start", err)
		}
	} else {
		return fmt.Errorf("missing required field %q", "start")
	}

	*value = SyntaxSpan(decoded)
	return nil
}
