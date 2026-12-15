//! Wire grammar recipes and edits resolved against an application-provided registry.
#![forbid(unsafe_code)]

mod catalog;
mod edits;
mod exports;
mod ids;
mod recipe;

pub use catalog::{Catalog, CatalogDescription, GroupSpec, PluginSpec, PresetSpec, RuleSpec};
pub use edits::{
    GrammarCatalog, GrammarConfiguration, GrammarConfigurationError, GrammarEdit, GrammarEditError,
};
pub use exports::{CatalogExports, ExportEntry, ExportTree};
pub use ids::{GroupId, PluginId, PresetId, RuleId};
pub use recipe::{GrammarRecipe, RulePrecedence};

use markdown_parser::{Grammar, GrammarBuilder, grammar, rules};
