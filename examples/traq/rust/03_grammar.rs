use traq_markdown_grammar::{
    GrammarBuilder, Parser, presets,
    syntax::{commonmark, extensions::math},
};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let standard = presets::traq::v1::parser();
    let mut draft = presets::traq::v1::builder();
    let math_registration = draft.registration(math::plugin()).expect("math in traQ v1");
    draft.remove(&math_registration)?;
    let without_math = Parser::new(&draft.build()?);

    let mut draft = GrammarBuilder::new();
    draft.add(&commonmark::Syntax::new().plugin)?;
    draft.add(math::plugin())?;
    let commonmark_with_math = Parser::new(&draft.build()?);

    for (label, parser) in [
        ("traQ v1", standard),
        ("traQ v1 without math", without_math),
        ("CommonMark with math", commonmark_with_math),
    ] {
        let document = parser.parse_inline("$x^2$")?;
        let is_math = document
            .children()
            .next()
            .unwrap()
            .payload::<math::InlineMath>()
            .is_some();

        println!("{label}: inline math = {is_math}");
    }

    Ok(())
}
