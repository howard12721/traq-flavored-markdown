/// Terminal domain labels recognized in bare URLs.
#[derive(Clone, Debug)]
pub struct TldPattern {
    literals: Vec<String>,
    punycode: bool,
}

impl Default for TldPattern {
    /// Use the plugin's default TLD list and recognize Punycode endings.
    fn default() -> Self {
        Self {
            literals: include_str!("default-tlds.txt")
                .split_ascii_whitespace()
                .map(str::to_owned)
                .collect(),
            punycode: true,
        }
    }
}

impl TldPattern {
    /// Use the supplied literal TLDs.
    pub fn from_tlds<'a>(tlds: impl IntoIterator<Item = &'a str>) -> Self {
        Self {
            literals: tlds.into_iter().map(str::to_owned).collect(),
            punycode: false,
        }
    }

    /// Add literal TLDs to this pattern.
    #[must_use]
    pub fn with_tlds<'a>(mut self, tlds: impl IntoIterator<Item = &'a str>) -> Self {
        self.literals.extend(tlds.into_iter().map(str::to_owned));

        self
    }

    pub(super) fn into_regex_source(self) -> Option<String> {
        let mut literals = self.literals;

        // Prefer complete endings such as .com when .co is also supported.
        literals.sort_unstable_by(|left, right| {
            right.len().cmp(&left.len()).then_with(|| left.cmp(right))
        });

        literals.dedup();

        let mut alternatives = literals
            .iter()
            .map(|tld| regex::escape(tld))
            .collect::<Vec<_>>();

        if self.punycode {
            // Leave room for the prefix within the DNS label limit.
            alternatives.insert(0, "xn--[a-z0-9-]{0,58}[a-z0-9]".into());
        }

        (!alternatives.is_empty()).then(|| alternatives.join("|"))
    }
}
