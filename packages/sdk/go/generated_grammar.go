// Code generated from Rust grammar contracts. DO NOT EDIT.

package markdown

import "context"

// GrammarBuilder records grammar edits for the next build.

type GrammarBuilder struct {
	runtime *Runtime
	recipe  GrammarRecipe
	edits   []GrammarEdit
}

// AddPlugin queues a grammar edit.
func (b *GrammarBuilder) AddPlugin(plugin string) *GrammarBuilder {
	b.edits = append(b.edits, GrammarEdit{AddPlugin: &GrammarEditAddPlugin{Plugin: plugin}})
	return b
}

// RemovePlugin queues a grammar edit.
func (b *GrammarBuilder) RemovePlugin(plugin string) *GrammarBuilder {
	b.edits = append(b.edits, GrammarEdit{RemovePlugin: &GrammarEditRemovePlugin{Plugin: plugin}})
	return b
}

// MoveRuleBefore queues a grammar edit.
func (b *GrammarBuilder) MoveRuleBefore(edit GrammarEditMoveRuleBefore) *GrammarBuilder {
	b.edits = append(b.edits, GrammarEdit{MoveRuleBefore: &GrammarEditMoveRuleBefore{Anchor: edit.Anchor, Rule: edit.Rule}})
	return b
}

// SetRuleOrder queues a grammar edit.
func (b *GrammarBuilder) SetRuleOrder(order []RuleID) *GrammarBuilder {
	b.edits = append(b.edits, GrammarEdit{SetRuleOrder: &GrammarEditSetRuleOrder{Order: append([]RuleID{}, order...)}})
	return b
}

// Build compiles the draft and opens a parser session.

func (b *GrammarBuilder) Build(ctx context.Context) (*Parser, error) {
	return b.runtime.NewParser(ctx, b)
}
