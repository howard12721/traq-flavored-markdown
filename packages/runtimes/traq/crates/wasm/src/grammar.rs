use crate::{buffers::IO, contract};
use markdown_runtime_protocol::abi::Error;
use std::cell::RefCell;
use traq_markdown_grammar::Grammar;

thread_local! { static GRAMMAR: RefCell<Option<Grammar>> = const { RefCell::new(None) }; }

pub(super) fn with_grammar<T>(f: impl FnOnce(&Grammar) -> Result<T, Error>) -> Result<T, Error> {
    GRAMMAR.with_borrow(|grammar| f(grammar.as_ref().ok_or_else(Error::not_configured)?))
}

#[unsafe(no_mangle)]
pub extern "C" fn configure_grammar() -> u32 {
    IO.with_borrow_mut(|io| {
        let result = (|| {
            GRAMMAR.set(Some(traq_markdown_wire::compile(io.source()?)?));
            Ok(contract::configured())
        })();

        io.output.reply(&result);
        io.output_len()
    })
}
