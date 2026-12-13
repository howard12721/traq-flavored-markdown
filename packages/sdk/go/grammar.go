package markdown

import (
	"context"
	"slices"
)

// GrammarSource supplies a recipe, composition, configuration, or builder draft.
type GrammarSource interface {
	grammarConfiguration() GrammarConfiguration
}

// Configuration returns the grammar request for this source.
func Configuration(source GrammarSource) GrammarConfiguration {
	return source.grammarConfiguration()
}

func (composition Composition) grammarConfiguration() GrammarConfiguration {
	return GrammarConfiguration{Base: composition.base(), Edits: []GrammarEdit{}}
}

func (recipe GrammarRecipe) grammarConfiguration() GrammarConfiguration {
	return GrammarConfiguration{Base: recipe.base(), Edits: []GrammarEdit{}}
}

func (configuration GrammarConfiguration) grammarConfiguration() GrammarConfiguration {
	return configuration
}

func (b *GrammarBuilder) grammarConfiguration() GrammarConfiguration {
	return GrammarConfiguration{Base: b.base, Edits: slices.Clone(b.edits)}
}

func (composition Composition) base() GrammarBase {
	return GrammarBase{Composition: &GrammarBaseComposition{Composition: composition}}
}

func (recipe GrammarRecipe) base() GrammarBase {
	return GrammarBase{Recipe: &GrammarBaseRecipe{Recipe: recipe}}
}

// EmptyGrammar starts a draft with no plugins.
func (r *Runtime) EmptyGrammar() *GrammarBuilder {
	return r.grammar(GrammarBase{Empty: &GrammarBaseEmpty{}})
}

// GrammarFromComposition starts a draft from an explicit composition.
func (r *Runtime) GrammarFromComposition(composition Composition) *GrammarBuilder {
	return r.grammar(composition.base())
}

// GrammarFromRecipe starts a draft using the registry names in a recipe.
func (r *Runtime) GrammarFromRecipe(recipe GrammarRecipe) *GrammarBuilder {
	return r.grammar(recipe.base())
}

func (r *Runtime) grammar(base GrammarBase) *GrammarBuilder {
	return &GrammarBuilder{runtime: r, base: base, edits: []GrammarEdit{}}
}

func (r *Runtime) compileGrammar(ctx context.Context, configuration GrammarConfiguration) (*Parser, error) {
	instance, err := r.configure(ctx, operationConfigureGrammar, configuration)
	if err != nil {
		return nil, err
	}

	return &Parser{instance: instance, payloads: r.payloads, extensions: r.extensions}, nil
}
