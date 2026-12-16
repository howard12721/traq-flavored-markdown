use traq_markdown_grammar::presets;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let source = "**こんにちは**";
    let parser = presets::traq::v1::parser();
    let parsed = parser.parse_inline_with_syntax(source)?;
    let root = parsed.document.first_child().unwrap();
    let facts = parsed
        .syntax
        .get(root.id())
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
