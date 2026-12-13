use traq_markdown_grammar::presets;
use traq_markdown_processing::{
    extraction::{Extractor, ExtractorOptions},
    rendering::{PlainTextOptions, PlainTextRenderer},
};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let origin = "https://q.example.test";
    let source =
        format!("**Release notes**\n\n{origin}/files/00000000-0000-0000-0000-000000000001");

    let parser = presets::traq::v1::parser();

    let extractor = Extractor::new(ExtractorOptions {
        origin: origin.into(),
    })?;

    let renderer = PlainTextRenderer::new(PlainTextOptions {
        origin: origin.into(),
        ..PlainTextOptions::default()
    })?;

    let document = parser.parse(&source)?;
    let document = document.as_view();

    println!(
        "Attachments: {:?}",
        extractor.extract(document)?.attachments
    );
    println!("Plain text: {}", renderer.render(document)?);

    Ok(())
}
