use crate::{
    abi::{self, DocumentProjection, DocumentProjections},
    grammar,
    reply::{Output, ReplyWriter},
};
use markdown_ast::{Document, DocumentView};
use markdown_runtime_protocol::abi::Error;
use markdown_runtime_protocol::abi::ParseMode;
use serde::Serialize;
use traq_markdown_grammar::Grammar;
use traq_markdown_processing::{
    Result as ProcessingResult,
    extraction::{Extraction, Extractor, ExtractorOptions},
    presets::traq::embedding::{self, ReferenceEmbeddingPlan},
    rendering::{PlainTextOptions, PlainTextRenderer},
};

#[derive(Serialize)]
#[serde(untagged)]
enum ProjectionResult {
    Extraction(Box<Extraction>),
    ReferenceEmbeddingPlan(ReferenceEmbeddingPlan),
    Text(String),
}

pub struct ProjectionConsumers {
    extractors: ConsumerCache<ExtractorOptions, Extractor>,
    renderers: ConsumerCache<PlainTextOptions, PlainTextRenderer>,
}

impl Default for ProjectionConsumers {
    fn default() -> Self {
        Self::new()
    }
}

impl ProjectionConsumers {
    pub const fn new() -> Self {
        Self {
            extractors: ConsumerCache::new(),
            renderers: ConsumerCache::new(),
        }
    }

    fn project(
        &mut self,
        job: DocumentProjection,
        document: DocumentView<'_>,
    ) -> Result<ProjectionResult, Error> {
        let result = match job {
            DocumentProjection::Extract(options) => self
                .extractors
                .get_or_prepare(options, Extractor::new)
                .and_then(|extractor| extractor.extract(document))
                .map(|value| ProjectionResult::Extraction(Box::new(value))),
            DocumentProjection::PlainText(options) => self
                .renderers
                .get_or_prepare(options, PlainTextRenderer::new)
                .and_then(|renderer| renderer.render(document))
                .map(ProjectionResult::Text),
            DocumentProjection::PlanReferenceEmbedding => {
                embedding::plan(document).map(ProjectionResult::ReferenceEmbeddingPlan)
            }
            DocumentProjection::UnembedReferences => {
                embedding::unembed(document).map(ProjectionResult::Text)
            }
        };

        result.map_err(abi::processing_error)
    }
}

// Each parser instance can see many configurations over its lifetime.
const CACHED_OPTIONS_PER_CONSUMER: usize = 4;

struct ConsumerCache<Options, Consumer> {
    entries: Vec<(Options, Consumer)>,
}

impl<Options: Clone + Eq, Consumer> ConsumerCache<Options, Consumer> {
    const fn new() -> Self {
        Self {
            entries: Vec::new(),
        }
    }

    fn get_or_prepare(
        &mut self,
        options: Options,
        prepare: impl FnOnce(Options) -> ProcessingResult<Consumer>,
    ) -> ProcessingResult<&Consumer> {
        let index = self.entries.iter().position(|(key, _)| key == &options);
        let index = match index {
            Some(index) => index,
            None => {
                let consumer = prepare(options.clone())?;

                if self.entries.len() == CACHED_OPTIONS_PER_CONSUMER {
                    self.entries.pop();
                }

                self.entries.push((options, consumer));
                self.entries.len() - 1
            }
        };

        self.entries[..=index].rotate_right(1);

        Ok(&self.entries[0].1)
    }
}

pub struct PreparedProjections {
    document: Document,
    ast: bool,
    jobs: Vec<DocumentProjection>,
}

impl DocumentProjections {
    pub fn decode(request: &str) -> Result<Self, Error> {
        serde_json::from_str(request).map_err(Error::request)
    }

    pub fn prepare(self, grammar: &Grammar, mode: ParseMode) -> Result<PreparedProjections, Error> {
        Ok(PreparedProjections {
            document: grammar::parse(grammar, &self.source, mode)?,
            ast: self.ast,
            jobs: self.jobs,
        })
    }
}

impl Output {
    pub fn reply_projections(
        &mut self,
        result: Result<PreparedProjections, Error>,
        consumers: &mut ProjectionConsumers,
    ) {
        self.reply_with(|writer| write_projections(writer, result?, consumers));
    }
}

fn write_projections(
    writer: &mut ReplyWriter<'_>,
    request: PreparedProjections,
    consumers: &mut ProjectionConsumers,
) -> Result<(), Error> {
    let PreparedProjections {
        document,
        ast,
        jobs,
    } = request;
    writer.fragment(br#"{"results":["#)?;

    for (index, job) in jobs.into_iter().enumerate() {
        let result = consumers.project(job, document.as_view())?;

        if index != 0 {
            writer.fragment(b",")?;
        }

        writer.value(&result)?;
    }

    writer.fragment(b"]")?;

    if ast {
        let document = crate::nodes::codec()
            .serialization_view(&document, Default::default())
            .map_err(Error::encoding)?;

        writer.fragment(br#","document":"#)?;
        writer.value(&document)?;
    }

    writer.fragment(b"}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reuses_recent_consumers_and_evicts_only_after_successful_preparation() {
        let mut cache = ConsumerCache::new();

        for key in 0..CACHED_OPTIONS_PER_CONSUMER {
            assert_eq!(*cache.get_or_prepare(key, Ok).unwrap(), key);
        }

        let rebuild = |key| Ok(key + 100);
        assert_eq!(*cache.get_or_prepare(0, rebuild).unwrap(), 0);

        let new_key = CACHED_OPTIONS_PER_CONSUMER;
        let failed = cache.get_or_prepare(new_key, |_| {
            Err(traq_markdown_processing::Error::ResourceLimit {
                resource: "origin_bytes",
                limit: 2048,
            })
        });

        assert!(failed.is_err());
        assert_eq!(cache.entries.len(), CACHED_OPTIONS_PER_CONSUMER);

        assert_eq!(*cache.get_or_prepare(new_key, Ok).unwrap(), new_key);
        assert_eq!(*cache.get_or_prepare(0, rebuild).unwrap(), 0);
        assert_eq!(*cache.get_or_prepare(1, rebuild).unwrap(), 101);
    }
}
