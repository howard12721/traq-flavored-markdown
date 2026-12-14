//! Message meaning is collected independently of rendering and source editing.
use crate::{References, Result, presets::traq};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize, Serialize)]
#[cfg_attr(feature = "contracts", derive(schemars::JsonSchema))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ExtractorOptions {
    /// Origin used to recognize traQ file/message URLs; empty leaves URLs as text.
    #[serde(default)]
    pub origin: String,
}

#[derive(Debug, PartialEq, Serialize)]
#[cfg_attr(feature = "contracts", derive(schemars::JsonSchema))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Extraction {
    pub message_text: String,
    pub attachments: Vec<String>,
    pub citations: Vec<String>,
    pub references: References,
}

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct Extractor {
    message: traq::message::Extractor,
    references: markdown_extractor::Extractor<References>,
}

impl Extractor {
    pub fn new(options: ExtractorOptions) -> Result<Self> {
        Ok(Self {
            message: traq::message::Extractor::new(&options.origin)?,
            references: markdown_extractor::Extractor::new(&traq::references::preset()?),
        })
    }

    pub fn extract<'a>(
        &self,
        document: impl markdown_ast::DocumentInput<'a>,
    ) -> Result<Extraction> {
        let document = document.into_view()?;
        let mut collectors = (
            self.references.collector::<crate::Error>(),
            traq::message::Collector::new(&self.message),
        );

        markdown_extractor::collect(document, &mut collectors)?;
        let (references, message) = collectors;
        let message = message.finish(&document.document().source)?;

        Ok(Extraction {
            references: references.finish(),
            message_text: message.source_text,
            attachments: message.attachments,
            citations: message.citations,
        })
    }
}
