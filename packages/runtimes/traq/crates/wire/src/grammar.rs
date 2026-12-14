use markdown_runtime_protocol::abi::{Error, ParseMode};
use markdown_runtime_protocol::source_syntax::SyntaxRecords;
use traq_markdown_grammar::bindings::{GrammarConfiguration, GrammarConfigurationError};
use traq_markdown_grammar::{Document, Grammar, Parser};

pub fn parse(grammar: &Grammar, source: &str, mode: ParseMode) -> Result<Document, Error> {
    let parser = Parser::new(grammar);

    match mode {
        ParseMode::Document => parser.parse(source).map_err(Error::from),
        ParseMode::Inline => parser.parse_inline(source).map_err(Error::from),
    }
}

pub fn parse_with_syntax(
    grammar: &Grammar,
    source: &str,
    mode: ParseMode,
) -> Result<(Document, SyntaxRecords), Error> {
    let parser = Parser::new(grammar);
    let parsed = match mode {
        ParseMode::Document => parser.parse_with_syntax(source),
        ParseMode::Inline => parser.parse_inline_with_syntax(source),
    }?;

    Ok((parsed.document, SyntaxRecords::try_from(parsed.syntax)?))
}

pub fn compile(source: &str) -> Result<Grammar, Error> {
    let configuration: GrammarConfiguration =
        serde_json::from_str(source).map_err(Error::request)?;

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
