//! A Rust-owned parser with a small, language-neutral host ABI.
mod buffers;
mod contract;
mod extraction;
mod grammar;
mod projections;
mod rendering;

#[cfg(test)]
mod benchmarks;

use buffers::IO;
use traq_markdown_wire as wire;

/// mode: 0=document, 1=inline. Configure the instance before parsing.
#[unsafe(no_mangle)]
pub extern "C" fn parse(mode: u32) -> u32 {
    IO.with_borrow_mut(|io| {
        let result = io.source().and_then(|source| {
            grammar::with_grammar(|grammar| wire::parse(grammar, source, mode.try_into()?))
        });

        io.output.reply_document(result);
        io.output_len()
    })
}

/// mode: 0=document, 1=inline. Source facts share this parse's validated document.
#[unsafe(no_mangle)]
pub extern "C" fn parse_with_syntax(mode: u32) -> u32 {
    IO.with_borrow_mut(|io| {
        let result = grammar::with_grammar(|grammar| {
            let mode = mode.try_into()?;
            wire::parse_with_syntax(grammar, io.source()?, mode)
        });

        io.output.reply_with_syntax(result);
        io.output_len()
    })
}
