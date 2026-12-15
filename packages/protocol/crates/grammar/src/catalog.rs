use super::{CatalogExports, GroupId, PluginId, PresetId, RuleId};
use markdown_parser::GrammarBuilder;
use markdown_parser::grammar::PluginGroup;
use markdown_parser::grammar::SyntaxPlugin;
use markdown_parser::rules::Contribution;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "contracts", derive(schemars::JsonSchema))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct GroupSpec {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub parent: Option<GroupId>,
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "contracts", derive(schemars::JsonSchema))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PluginSpec {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub group: Option<GroupId>,
    pub name: String,
    pub rules: Vec<RuleId>,
    /// The catalog plugin supplying ordinary-text construction.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text_provider: Option<PluginId>,
    /// The catalog plugin supplying block-sequence behavior.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub block_policy: Option<PluginId>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "contracts", derive(schemars::JsonSchema))]
#[serde(deny_unknown_fields)]
pub struct RuleSpec {
    pub name: Option<String>,
    pub phase: markdown_parser::ParsePhase,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "contracts", derive(schemars::JsonSchema))]
#[serde(deny_unknown_fields)]
pub struct PresetSpec {
    pub description: String,
    pub plugins: Vec<PluginId>,
    pub order: Vec<RuleId>,
}

#[derive(Default)]
pub struct Catalog {
    groups: Vec<(PluginGroup, GroupSpec)>,
    plugins: Vec<(SyntaxPlugin, PluginSpec)>,
    rules: Vec<Contribution>,
    presets: Vec<PresetSpec>,
    exports: CatalogExports,
}

impl Catalog {
    pub fn exports(&self) -> &CatalogExports {
        &self.exports
    }

    pub fn exports_mut(&mut self) -> &mut CatalogExports {
        &mut self.exports
    }

    fn group(&mut self, group: &PluginGroup) -> GroupId {
        if let Some(index) = self.groups.iter().position(|(g, _)| g == group) {
            return GroupId(index);
        }

        let parent = group.parent().map(|parent| self.group(parent));
        let spec = GroupSpec {
            parent,
            name: group.name().to_owned(),
        };

        self.groups.push((group.clone(), spec));
        GroupId(self.groups.len() - 1)
    }

    pub fn plugin(&mut self, plugin: &SyntaxPlugin) -> PluginId {
        if let Some(index) = self.plugins.iter().position(|(p, _)| p.same(plugin)) {
            return PluginId(index);
        }

        let group = plugin.namespace().map(|group| self.group(group));
        let rules = plugin.rules().iter().map(|rule| self.rule(rule)).collect();

        let id = PluginId(self.plugins.len());
        let spec = PluginSpec {
            group,
            name: plugin.name().to_owned(),
            rules,
            text_provider: plugin.has_text_provider().then_some(id),
            block_policy: plugin.has_block_policy().then_some(id),
        };

        self.plugins.push((plugin.clone(), spec));
        id
    }

    pub fn preset(
        &mut self,
        definition: &GrammarBuilder,
    ) -> Result<PresetId, crate::grammar::BuildError> {
        // Metadata registration validates the recipe without compiling dispatch
        // tables or invoking a preset parser for recognizer warmup.
        definition.validate_definition()?;

        let description = definition.describe();
        let plugins = definition.plugins().map(|p| self.plugin(p)).collect();

        let order = definition.rules().map(|r| self.rule(r)).collect();

        self.presets.push(PresetSpec {
            plugins,
            order,
            description,
        });

        Ok(PresetId(self.presets.len() - 1))
    }

    fn rule(&mut self, rule: &Contribution) -> RuleId {
        if let Some(index) = self
            .rules
            .iter()
            .position(|registered| registered.same(rule))
        {
            return RuleId(index);
        }

        let id = RuleId(self.rules.len());
        self.rules.push(rule.clone());
        id
    }

    pub(super) fn registered_plugin(&self, id: PluginId) -> Option<&SyntaxPlugin> {
        self.plugins.get(id.0).map(|(plugin, _)| plugin)
    }

    pub(super) fn plugin_export(&self, name: &str) -> Option<PluginId> {
        let (group, member) = name.split_once('/')?;
        self.exports.plugins.get(group)?.get(member).copied()
    }

    pub(super) fn registered_rule(&self, id: RuleId) -> Option<&Contribution> {
        self.rules.get(id.0)
    }

    fn group_specs(&self) -> Vec<GroupSpec> {
        self.groups.iter().map(|(_, spec)| spec.clone()).collect()
    }

    pub fn describe(&self) -> CatalogDescription {
        let rules = self
            .rules
            .iter()
            .map(|r| RuleSpec {
                name: r.name().map(str::to_owned),
                phase: r.phase(),
            })
            .collect::<Vec<_>>();

        let plugins = self
            .plugins
            .iter()
            .map(|(_, spec)| spec.clone())
            .collect::<Vec<_>>();

        CatalogDescription {
            groups: self.group_specs(),
            plugins,
            rules,
            presets: self.presets.clone(),
            exports: self.exports.clone(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogDescription {
    pub groups: Vec<GroupSpec>,
    pub plugins: Vec<PluginSpec>,
    pub rules: Vec<RuleSpec>,
    pub presets: Vec<PresetSpec>,
    pub exports: CatalogExports,
}
