use traq_markdown_grammar::{presets, syntax::extensions::math::InlineMath};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let parser = presets::traq::v1::parser();
    let source = "# Hello\n\n:wave:";
    let document = parser.parse(source)?;

    for block in document.children() {
        let span = block.span();
        println!(
            "Block {}..{}: {}",
            span.start,
            span.end,
            &source[span.start..span.end]
        );
    }

    let inline = parser.parse_inline("$x^2$")?;

    for node in inline.children() {
        if let Some(math) = node.payload::<InlineMath>() {
            println!("Inline math TeX: {}", math.tex);
        }
    }

    Ok(())
}
