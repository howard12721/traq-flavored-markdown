use traq_markdown_grammar::presets;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let source = "**こんにちは**";
    let parser = presets::traq::v1::parser();
    let parsed = parser.parse_inline_with_syntax(source)?;
    let facts = parsed.syntax.children[0]
        .source
        .as_ref()
        .expect("strong emphasis source facts");

    for span in &facts.content {
        println!("Content: {:?}", &source[span.start..span.end]);
    }

    for marker in &facts.markers {
        for span in marker.spans() {
            println!("Marker: {:?}", &source[span.start..span.end]);
        }
    }

    Ok(())
}
