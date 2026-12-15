use serde::{Deserialize, Serialize};

macro_rules! identifier {
    ($name:ident) => {
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
        #[cfg_attr(feature = "contracts", derive(schemars::JsonSchema))]
        #[serde(transparent)]
        pub struct $name(#[cfg_attr(feature = "contracts", schemars(with = "u32"))] pub usize);
    };
}

identifier!(GroupId);
identifier!(PluginId);
identifier!(RuleId);
identifier!(PresetId);
