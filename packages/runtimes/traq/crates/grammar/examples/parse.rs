use markdown_commonmark_contracts::Text;
use traq_markdown_grammar::Document;
use traq_markdown_grammar::Parser;
use traq_markdown_grammar::presets;
use traq_markdown_grammar::syntax::extensions;

fn print_text(document: &Document) {
    for node in document.nodes() {
        if let Some(text) = node.payload::<Text>() {
            println!("{}..{}: {}", node.span().start, node.span().end, text.value);
        }
    }
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let parser = presets::traq::v1::parser();

    for source in ["**hello** :stamp:", "another message"] {
        let document = parser.parse(source)?;
        print_text(&document);
    }

    let mut builder = presets::traq::v1::builder();

    builder.remove(
        &builder
            .registration(extensions::math::plugin())
            .expect("registered preset feature"),
    )?;

    let customized = Parser::new(&builder.build()?);
    let document = customized.parse_inline("$literal without math$")?;
    print_text(&document);
    Ok(())
}
