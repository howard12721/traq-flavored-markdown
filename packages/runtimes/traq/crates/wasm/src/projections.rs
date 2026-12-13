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
use traq_markdown_processing::{
    extraction::{Extraction, Extractor},
    rendering::PlainTextRenderer,
};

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
            let mut results = Vec::new();
            let mut remaining = MAX_OUTPUT;

            for job in request.jobs {
                let result = project(job, document.as_view())?;
                let mut encoded = Vec::new();
                markdown_codec::write_json(&mut encoded, &result, remaining)
                    .map_err(Error::encoding)?;
                remaining -= encoded.len();
                let output = serde_json::from_slice(&encoded)
                    .map_err(|error| Error::new(ErrorCode::InternalError, error))?;
                results.push(output);
            }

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

fn project(job: DocumentProjection, document: DocumentView<'_>) -> Result<ProjectionResult, Error> {
    let result = match job {
        DocumentProjection::Extract(options) => Extractor::new(options)
            .and_then(|extractor| extractor.extract(document))
            .map(|value| ProjectionResult::Extraction(Box::new(value))),
        DocumentProjection::PlainText(options) => PlainTextRenderer::new(options)
            .and_then(|renderer| renderer.render(document))
            .map(ProjectionResult::PlainText),
    };

    result.map_err(abi::processing_error)
}
