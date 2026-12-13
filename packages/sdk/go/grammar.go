package markdown

import "slices"

// GrammarSource supplies a recipe, configuration, or builder draft.
type GrammarSource interface {
	grammarConfiguration() GrammarConfiguration
}

// Configuration returns the grammar request for this source.
func Configuration(source GrammarSource) GrammarConfiguration {
	configuration := source.grammarConfiguration()

	// The wire contract represents empty lists as arrays.
	if configuration.Recipe.Plugins == nil {
		configuration.Recipe.Plugins = []string{}
	}

	if configuration.Recipe.Before == nil {
		configuration.Recipe.Before = []RulePrecedence{}
	}

	if configuration.Edits == nil {
		configuration.Edits = []GrammarEdit{}
	}

	return configuration
}

func (recipe GrammarRecipe) grammarConfiguration() GrammarConfiguration {
	return GrammarConfiguration{Recipe: recipe}
}

func (configuration GrammarConfiguration) grammarConfiguration() GrammarConfiguration {
	return configuration
}

func (b *GrammarBuilder) grammarConfiguration() GrammarConfiguration {
	return GrammarConfiguration{Recipe: b.recipe, Edits: slices.Clone(b.edits)}
}

// NewGrammarBuilder starts a draft from recipe. A zero recipe starts an empty draft.
func (r *Runtime) NewGrammarBuilder(recipe GrammarRecipe) *GrammarBuilder {
	return &GrammarBuilder{runtime: r, recipe: recipe}
}
