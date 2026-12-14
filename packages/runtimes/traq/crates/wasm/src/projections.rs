use crate::{buffers::IO, grammar};
use std::cell::RefCell;
use traq_markdown_wire::{DocumentProjections, ProjectionConsumers};

thread_local! {
    static CONSUMERS: RefCell<ProjectionConsumers> = const { RefCell::new(ProjectionConsumers::new()) };
}

#[unsafe(no_mangle)]
pub extern "C" fn project_document(mode: u32) -> u32 {
    IO.with_borrow_mut(|io| {
        let result = io.source().and_then(|source| {
            let request = DocumentProjections::decode(source)?;
            grammar::with_grammar(|grammar| request.prepare(grammar, mode.try_into()?))
        });

        CONSUMERS.with_borrow_mut(|consumers| io.output.reply_projections(result, consumers));
        io.output_len()
    })
}
