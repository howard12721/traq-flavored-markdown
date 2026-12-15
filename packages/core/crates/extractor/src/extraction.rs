use crate::{AnalysisContext, Collector, Error, ExtractionPreset, Result};
use std::marker::PhantomData;

pub struct Extractor<R> {
    preset: ExtractionPreset<R>,
}

impl<R> Extractor<R> {
    pub fn new(preset: &ExtractionPreset<R>) -> Self {
        Self {
            preset: preset.clone(),
        }
    }

    /// Run typed handlers in preorder, reusing checked document inputs.
    pub fn extract(&self, document: &markdown_ast::Document) -> Result<R>
    where
        R: Default,
    {
        let mut collector = self.collector::<Error>();
        crate::collect(document, &mut collector)?;
        Ok(collector.finish())
    }

    /// Compose these handlers with scoped analyses in a single traversal.
    pub fn collector<E: From<Error>>(&self) -> Extraction<'_, R, E>
    where
        R: Default,
    {
        Extraction {
            extractor: self,
            result: R::default(),
            error: PhantomData,
        }
    }
}

pub struct Extraction<'e, R, E> {
    extractor: &'e Extractor<R>,
    result: R,
    error: PhantomData<fn() -> E>,
}

impl<R, E> Extraction<'_, R, E> {
    pub fn finish(self) -> R {
        self.result
    }
}

impl<'a, R, E: From<Error>> Collector<'a> for Extraction<'_, R, E> {
    type Scope = ();
    type Error = E;
    fn initial(&self) {}

    fn observe(&mut self, context: AnalysisContext<'a>, _: &()) -> std::result::Result<(), E> {
        if let Some(handler) = self
            .extractor
            .preset
            .handler(context.visit.node.payload_type_id())
        {
            handler(context, &mut self.result)?;
        }

        Ok(())
    }
}

impl<R> std::fmt::Debug for Extractor<R> {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Extractor")
            .field("preset", &self.preset)
            .finish()
    }
}

impl<R> Clone for Extractor<R> {
    fn clone(&self) -> Self {
        Self {
            preset: self.preset.clone(),
        }
    }
}

impl<R> PartialEq for Extractor<R> {
    fn eq(&self, other: &Self) -> bool {
        self.preset == other.preset
    }
}

impl<R> Eq for Extractor<R> {}

impl<R> std::hash::Hash for Extractor<R> {
    fn hash<H: std::hash::Hasher>(&self, state: &mut H) {
        self.preset.hash(state);
    }
}
