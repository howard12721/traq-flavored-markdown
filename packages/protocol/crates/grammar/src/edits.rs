use super::{Catalog, GrammarRecipe, GroupSpec, PluginId, PluginSpec, RuleId, RuleSpec};
use crate::{Grammar, GrammarBuilder, grammar::BuildError, rules::Contribution};
use markdown_definitions::RegistrationHandle;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Deserialize, Serialize)]
#[cfg_attr(feature = "contracts", derive(schemars::JsonSchema))]
#[serde(tag = "type", rename_all = "camelCase", deny_unknown_fields)]
pub enum GrammarEdit {
    AddPlugin { plugin: String },
    RemovePlugin { plugin: String },
    MoveRuleBefore { rule: RuleId, anchor: RuleId },
    SetRuleOrder { order: Vec<RuleId> },
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[cfg_attr(feature = "contracts", derive(schemars::JsonSchema))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct GrammarConfiguration {
    pub recipe: GrammarRecipe,
    pub edits: Vec<GrammarEdit>,
}

/// A snapshot of the available building blocks. IDs are local to this catalog.
#[derive(Serialize)]
#[cfg_attr(feature = "contracts", derive(schemars::JsonSchema))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct GrammarCatalog {
    pub groups: Vec<GroupSpec>,
    pub plugins: Vec<PluginSpec>,
    pub rules: Vec<RuleSpec>,
    pub plugin_exports: Vec<PluginExport>,
}

#[derive(Serialize)]
#[cfg_attr(feature = "contracts", derive(schemars::JsonSchema))]
#[serde(deny_unknown_fields)]
pub struct PluginExport {
    pub group: String,
    pub member: String,
    pub id: PluginId,
}

impl From<&Catalog> for GrammarCatalog {
    fn from(catalog: &Catalog) -> Self {
        let description = catalog.describe();
        let plugin_exports = description
            .exports
            .plugins
            .into_iter()
            .flat_map(|(group, members)| {
                members.into_iter().map(move |(member, id)| PluginExport {
                    group: group.clone(),
                    member,
                    id,
                })
            })
            .collect();

        Self {
            groups: description.groups,
            plugins: description.plugins,
            rules: description.rules,
            plugin_exports,
        }
    }
}

#[derive(Debug)]
pub enum GrammarConfigurationError {
    Recipe(BuildError),
    Edit {
        index: usize,
        cause: GrammarEditError,
    },
    Limit,
    Build(BuildError),
}

#[derive(Debug)]
pub enum GrammarEditError {
    Invalid(&'static str),
    Build(BuildError),
}

impl From<BuildError> for GrammarEditError {
    fn from(error: BuildError) -> Self {
        Self::Build(error)
    }
}

impl std::fmt::Display for GrammarEditError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Invalid(reason) => write!(f, "invalid grammar edit: {reason}"),
            Self::Build(error) => error.fmt(f),
        }
    }
}

impl std::error::Error for GrammarEditError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Invalid(_) => None,
            Self::Build(error) => Some(error),
        }
    }
}

impl GrammarConfiguration {
    pub fn compile(&self, catalog: &Catalog) -> Result<Grammar, GrammarConfigurationError> {
        use GrammarConfigurationError as Error;

        if self.edits.len() > 256
            || self.recipe.plugins.len() > 256
            || self.recipe.before.len() > 4096
        {
            return Err(Error::Limit);
        }

        let resolve_plugin = |name: &str| {
            let id = catalog.plugin_export(name)?;
            Some((id, catalog.registered_plugin(id)?))
        };

        let mut builder = self
            .recipe
            .builder(|name| resolve_plugin(name).map(|(_, plugin)| plugin))
            .map_err(Error::Recipe)?;
        let mut registrations = self
            .recipe
            .plugins
            .iter()
            .filter_map(|name| {
                let (id, plugin) = resolve_plugin(name)?;
                Some((id, builder.registration(plugin)?))
            })
            .collect();

        for (index, edit) in self.edits.iter().enumerate() {
            edit.apply(catalog, &mut builder, &mut registrations)
                .map_err(|cause| Error::Edit { index, cause })?;
        }

        builder.build().map_err(Error::Build)
    }
}

impl GrammarEdit {
    fn apply(
        &self,
        catalog: &Catalog,
        builder: &mut GrammarBuilder,
        registrations: &mut HashMap<PluginId, RegistrationHandle>,
    ) -> Result<(), GrammarEditError> {
        use GrammarEditError::Invalid;

        let plugin = |name: &str| catalog.plugin_export(name).ok_or(Invalid("unknown plugin"));
        let rule = |id| catalog.registered_rule(id).ok_or(Invalid("unknown rule"));

        match self {
            Self::AddPlugin { plugin: name } => {
                let id = plugin(name)?;
                if registrations.contains_key(&id) {
                    return Err(Invalid("plugin is already registered"));
                }

                let syntax = catalog
                    .registered_plugin(id)
                    .ok_or(Invalid("unknown plugin"))?;
                registrations.insert(id, builder.add(syntax)?);
            }

            Self::RemovePlugin { plugin: name } => {
                let id = plugin(name)?;
                let handle = registrations
                    .get(&id)
                    .ok_or(Invalid("plugin is not registered"))?;

                builder.remove(handle)?;
                registrations.remove(&id);
            }

            Self::MoveRuleBefore { rule: id, anchor } => {
                match (rule(*id)?, rule(*anchor)?) {
                    (Contribution::Inline(rule), Contribution::Inline(anchor)) => {
                        builder.before(rule, anchor)?
                    }
                    (Contribution::Block(rule), Contribution::Block(anchor)) => {
                        builder.before(rule, anchor)?
                    }
                    (Contribution::Text(rule), Contribution::Text(anchor)) => {
                        builder.before(rule, anchor)?
                    }
                    _ => return Err(Invalid("rules have different phases")),
                };
            }

            Self::SetRuleOrder { order } => {
                if order.len() != builder.rules().count() {
                    return Err(Invalid("incomplete rule order"));
                }

                let order = order
                    .iter()
                    .map(|&id| rule(id).cloned())
                    .collect::<Result<Vec<_>, _>>()?;
                builder.reorder(&order)?;
            }
        }

        Ok(())
    }
}
