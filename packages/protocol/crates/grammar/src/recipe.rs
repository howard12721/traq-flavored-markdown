use markdown_parser::{BuildError, GrammarBuilder, ParsePhase, SyntaxPlugin, rules::Contribution};

/// An ordered set of plugins and precedence constraints resolved by the host's registry.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields)]
#[cfg_attr(feature = "contracts", derive(schemars::JsonSchema))]
pub struct GrammarRecipe {
    pub plugins: Vec<String>,
    pub before: Vec<RulePrecedence>,
}

/// Both rule paths use the registered plugin name followed by the rule name.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields)]
#[cfg_attr(feature = "contracts", derive(schemars::JsonSchema))]
pub struct RulePrecedence {
    pub phase: ParsePhase,
    pub rule: String,
    pub anchor: String,
}

impl GrammarRecipe {
    pub fn builder<'a>(
        &self,
        lookup: impl Fn(&str) -> Option<&'a SyntaxPlugin>,
    ) -> Result<GrammarBuilder, BuildError> {
        let mut builder = GrammarBuilder::new();
        let mut selected = std::collections::HashMap::new();

        for name in &self.plugins {
            let plugin = lookup(name).ok_or_else(|| missing(name))?;
            builder.add(plugin)?;
            selected.insert(name.as_str(), plugin);
        }

        for entry in &self.before {
            let rule = resolve(&selected, &entry.rule, entry.phase)?;
            let anchor = resolve(&selected, &entry.anchor, entry.phase)?;

            match (rule, anchor) {
                (Contribution::Inline(rule), Contribution::Inline(anchor)) => {
                    builder.before(rule, anchor)?
                }
                (Contribution::Block(rule), Contribution::Block(anchor)) => {
                    builder.before(rule, anchor)?
                }
                (Contribution::Text(rule), Contribution::Text(anchor)) => {
                    builder.before(rule, anchor)?
                }
                _ => return Err(missing(&entry.rule)),
            };
        }

        Ok(builder)
    }
}

fn resolve<'a>(
    selected: &std::collections::HashMap<&str, &'a SyntaxPlugin>,
    path: &str,
    phase: ParsePhase,
) -> Result<&'a Contribution, BuildError> {
    let (plugin, name) = path.rsplit_once('/').ok_or_else(|| missing(path))?;
    let plugin = selected.get(plugin).ok_or_else(|| missing(path))?;
    let mut candidates = plugin
        .rules()
        .iter()
        .filter(|rule| rule.phase() == phase && rule.name() == Some(name));
    let rule = candidates.next().ok_or_else(|| missing(path))?;

    if candidates.next().is_some() {
        return Err(BuildError::Duplicate {
            element: path.into(),
        });
    }

    Ok(rule)
}

fn missing(element: &str) -> BuildError {
    BuildError::Missing {
        element: element.into(),
    }
}
