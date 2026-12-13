//! A Rust-owned parser with a small, language-neutral host ABI.
mod abi;
mod buffers;
mod contract;
mod extraction;
mod grammar;
mod node_catalog;
mod nodes;
mod projections;
mod rendering;

#[cfg(test)]
mod benchmarks;

use buffers::IO;
use markdown_runtime_protocol::abi::{Error, ParseMode};
use markdown_runtime_protocol::{limits, source_syntax};

/// mode: 0=document, 1=inline. Configure the instance before parsing.
#[unsafe(no_mangle)]
pub extern "C" fn parse(mode: u32) -> u32 {
    IO.with_borrow_mut(|io| {
        let result = io.source().and_then(|source| {
            grammar::with_grammar(|grammar| grammar::parse(grammar, source, mode.try_into()?))
        });

        io.reply_document(result);
        io.output_len()
    })
}

/// mode: 0=document, 1=inline. Source facts share this parse's validated document.
#[unsafe(no_mangle)]
pub extern "C" fn parse_with_syntax(mode: u32) -> u32 {
    IO.with_borrow_mut(|io| {
        let result = grammar::with_grammar(|grammar| {
            let parser = traq_markdown_grammar::Parser::new(grammar);

            let parsed = match ParseMode::try_from(mode)? {
                ParseMode::Document => parser.parse_with_syntax(io.source()?),
                ParseMode::Inline => parser.parse_inline_with_syntax(io.source()?),
            }
            .map_err(Error::from)?;

            Ok((
                parsed.document,
                source_syntax::SyntaxRecords::try_from(parsed.syntax)?,
            ))
        });

        match result {
            Ok((document, syntax)) => {
                let reply = crate::nodes::codec()
                    .serialization_view(&document, Default::default())
                    .map_err(Error::encoding)
                    .map(|document| source_syntax::ParsedSyntaxReply { document, syntax });

                io.reply(&reply);
            }

            Err(error) => {
                io.reply::<()>(&Err(error));
            }
        }

        io.output_len()
    })
}
