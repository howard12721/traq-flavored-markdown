//! traQ resource link policy shared by the message and plain-text projections.
//! Exact lexical matching shared with TypeScript through traq-links.json.
use markdown_commonmark_contracts::{Link, LinkDestinationKind, LinkForm};
use markdown_traq_contracts::ReferenceId;

const MAX_ORIGIN_BYTES: usize = 2048;

fn validate_origin(origin: &str) -> crate::Result<()> {
    if origin.len() > MAX_ORIGIN_BYTES {
        Err(crate::Error::ResourceLimit {
            resource: "origin_bytes",
            limit: MAX_ORIGIN_BYTES,
        })
    } else {
        Ok(())
    }
}

#[derive(Debug, PartialEq)]
pub enum Target {
    File { id: String },
    Message { id: String },
}

/// Classifies absolute traQ resource URLs using an exact configured prefix.
/// This is a lexical classifier, not a URL resolver: relative URLs are never
/// joined to a base URL. An empty origin explicitly disables classification.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct TraqUrlClassifier {
    origin: Option<String>,
}

impl TraqUrlClassifier {
    pub fn new(origin: &str) -> crate::Result<Self> {
        validate_origin(origin)?;
        let origin = origin.trim_end_matches('/');

        Ok(Self {
            origin: (!origin.is_empty()).then(|| origin.into()),
        })
    }

    pub(crate) fn classify_link(&self, link: &Link) -> Option<Target> {
        if (link.form, link.destination.kind)
            == (LinkForm::Linkify, LinkDestinationKind::BareDomain)
        {
            return None;
        }

        self.classify(&link.destination.url)
    }

    pub fn classify(&self, url: &str) -> Option<Target> {
        let origin = self.origin.as_deref()?;
        let path = url.strip_prefix(origin)?.split(['?', '#']).next()?;

        if let Some(id) = path
            .strip_prefix("/files/")
            .filter(|id| ReferenceId::is_hyphenated(id))
        {
            Some(Target::File {
                id: id.to_ascii_lowercase(),
            })
        } else {
            let id = path
                .strip_prefix("/messages/")
                .filter(|id| ReferenceId::is_hyphenated(id))?;

            Some(Target::Message {
                id: id.to_ascii_lowercase(),
            })
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shared_url_contract() {
        #[derive(serde::Deserialize)]
        struct Fixture {
            name: String,
            origin: String,
            url: String,
            target: serde_json::Value,
        }

        let fixtures: Vec<Fixture> = serde_json::from_str(include_str!(
            "../../../../../../tests/fixtures/traq/traq-links.json"
        ))
        .unwrap();

        for fixture in fixtures {
            let target = match TraqUrlClassifier::new(&fixture.origin)
                .unwrap()
                .classify(&fixture.url)
            {
                Some(Target::File { id }) => serde_json::json!({"type": "file", "id": id}),
                Some(Target::Message { id }) => serde_json::json!({"type": "message", "id": id}),
                None => serde_json::Value::Null,
            };

            assert_eq!(target, fixture.target, "{}", fixture.name);
        }
    }
}
