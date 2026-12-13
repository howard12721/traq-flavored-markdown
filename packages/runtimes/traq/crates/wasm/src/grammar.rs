use super::buffers::IO;
use crate::abi;
use markdown_runtime_protocol::abi::{Error, ParseMode};
use std::cell::RefCell;
use traq_markdown_grammar::Grammar;
use traq_markdown_grammar::bindings::{GrammarConfiguration, GrammarConfigurationError};

thread_local! { static GRAMMAR: RefCell<Option<Grammar>> = const { RefCell::new(None) }; }

pub(super) fn with_grammar<T>(f: impl FnOnce(&Grammar) -> Result<T, Error>) -> Result<T, Error> {
    GRAMMAR.with_borrow(|grammar| f(grammar.as_ref().ok_or_else(Error::not_configured)?))
}

pub fn parse(
    grammar: &Grammar,
    source: &str,
    mode: ParseMode,
) -> Result<markdown_ast::Document, Error> {
    let parser = traq_markdown_grammar::Parser::new(grammar);

    match mode {
        ParseMode::Document => parser.parse(source).map_err(Error::from),
        ParseMode::Inline => parser.parse_inline(source).map_err(Error::from),
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn configure_grammar() -> u32 {
    IO.with_borrow_mut(|io| {
        let result = (|| {
            let configuration: GrammarConfiguration =
                serde_json::from_str(io.source()?).map_err(Error::request)?;

            GRAMMAR.set(Some(compile(&configuration)?));
            Ok(abi::configured())
        })();

        io.reply(&result);
        io.output_len()
    })
}

pub(super) fn compile(configuration: &GrammarConfiguration) -> Result<Grammar, Error> {
    configuration
        .compile(traq_markdown_grammar::bindings::syntax_catalog())
        .map_err(|error| match error {
            GrammarConfigurationError::Recipe(cause) => {
                let mut error = Error::request(cause);
                error.path = Some("$.recipe".into());
                error
            }
            GrammarConfigurationError::Edit { index, cause } => {
                let mut error = Error::request(cause);
                error.path = Some(format!("$.edits[{index}]").into());
                error
            }
            GrammarConfigurationError::Limit => {
                Error::request("grammar configuration limit exceeded")
            }
            GrammarConfigurationError::Build(cause) => Error::request(cause),
        })
}
