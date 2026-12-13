use crate::{
    abi::{self, DocumentProjection, DocumentProjections},
    buffers::IO,
    grammar,
};
use markdown_ast::DocumentView;
use markdown_runtime_protocol::{
    abi::{Error, ErrorCode},
    limits::MAX_OUTPUT,
};
use serde::Serialize;
use serde_json::value::RawValue;
use std::cell::RefCell;
use traq_markdown_processing::{
    Result as ProcessingResult,
    extraction::{Extraction, Extractor, ExtractorOptions},
    rendering::{PlainTextOptions, PlainTextRenderer},
};

thread_local! {
    static CONSUMERS: RefCell<ProjectionConsumers> = const {
        RefCell::new(ProjectionConsumers {
            extractors: ConsumerCache::new(),
            renderers: ConsumerCache::new(),
        })
    };
}

#[derive(Serialize)]
struct ProjectedDocument<'a> {
    #[serde(skip_serializing_if = "Option::is_none")]
    document: Option<markdown_codec::SerializableDocument<'a, 'a>>,
    results: Vec<Box<RawValue>>,
}

#[derive(Serialize)]
#[serde(untagged)]
enum ProjectionResult {
    Extraction(Box<Extraction>),
    PlainText(String),
}

struct ProjectionConsumers {
    extractors: ConsumerCache<ExtractorOptions, Extractor>,
    renderers: ConsumerCache<PlainTextOptions, PlainTextRenderer>,
}

impl ProjectionConsumers {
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
                .map(ProjectionResult::PlainText),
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

#[unsafe(no_mangle)]
pub extern "C" fn project_document(mode: u32) -> u32 {
    IO.with_borrow_mut(|io| {
        let request = io.source().and_then(|source| {
            serde_json::from_str::<DocumentProjections>(source).map_err(Error::request)
        });
        let result = request.and_then(|request| {
            let document = grammar::with_grammar(|grammar| {
                grammar::parse(grammar, &request.source, mode.try_into()?)
            })?;

            let results = CONSUMERS.with_borrow_mut(|consumers| -> Result<_, Error> {
                let mut results = Vec::new();
                let mut remaining = MAX_OUTPUT;

                for job in request.jobs {
                    let result = consumers.project(job, document.as_view())?;
                    let mut encoded = Vec::new();
                    markdown_codec::write_json(&mut encoded, &result, remaining)
                        .map_err(Error::encoding)?;
                    remaining -= encoded.len();
                    let output = serde_json::from_slice(&encoded)
                        .map_err(|error| Error::new(ErrorCode::InternalError, error))?;
                    results.push(output);
                }

                Ok(results)
            })?;

            Ok((document, results, request.ast))
        });

        match result {
            Ok((document, results, ast)) => {
                let reply = ast
                    .then(|| {
                        crate::nodes::codec().serialization_view(&document, Default::default())
                    })
                    .transpose()
                    .map_err(Error::encoding)
                    .map(|document| ProjectedDocument { document, results });
                io.reply(&reply);
            }
            Err(error) => {
                io.reply::<()>(&Err(error));
            }
        }

        io.output_len()
    })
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
