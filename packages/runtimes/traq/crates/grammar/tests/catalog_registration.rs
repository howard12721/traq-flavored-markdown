use markdown_definitions::PluginDeclaration as Declaration;
use markdown_parser::GrammarBuilder;
use markdown_parser::NodeData;
use markdown_parser::NodeRole;
use markdown_parser::Parser;
use markdown_parser::SyntaxPlugin;
use std::sync::{
    Arc,
    atomic::{AtomicUsize, Ordering},
};
use traq_markdown_grammar::bindings::Catalog;

#[derive(Debug, Clone, PartialEq)]
struct Text(String);

impl NodeData for Text {
    fn structure() -> &'static markdown_ast::NodeStructure {
        static STRUCTURE: markdown_ast::NodeStructure = markdown_ast::NodeStructure {
            role: NodeRole::Inline,
            children: markdown_ast::ChildStructure::Any,
        };

        &STRUCTURE
    }

    fn payload_bytes(&self) -> usize {
        self.0.len()
    }
}

#[test]
fn registration_is_atomic_and_does_not_invoke_the_text_provider() {
    let calls = Arc::new(AtomicUsize::new(0));
    let count = calls.clone();
    let mut plugin = SyntaxPlugin::new(&Declaration::new("text"));

    plugin.text(move |value| {
        count.fetch_add(1, Ordering::Relaxed);
        Text(value)
    });

    let mut catalog = Catalog::default();
    let index = catalog.plugin(&plugin);

    assert_eq!(catalog.plugin(&plugin), index);

    let before = catalog.describe();

    assert!(catalog.preset(&GrammarBuilder::new()).is_err());
    assert_eq!(catalog.describe(), before);

    let mut builder = GrammarBuilder::new();
    builder.add(&plugin).unwrap();

    catalog.preset(&builder).unwrap();

    assert_eq!(calls.load(Ordering::Relaxed), 0);

    let grammar = builder.clone().build().unwrap();

    assert_eq!(calls.load(Ordering::Relaxed), 0);

    let doc = Parser::new(&grammar).parse_inline("hello").unwrap();

    assert_eq!(calls.load(Ordering::Relaxed), 1);

    assert_eq!(
        doc.children().next().unwrap().payload::<Text>(),
        Some(&Text("hello".into()))
    );

    let mut other = SyntaxPlugin::new(&Declaration::new("another"));
    other.text(Text);
    builder.add(&other).unwrap();

    let before = catalog.describe();

    assert!(catalog.preset(&builder).is_err());
    assert_eq!(catalog.describe(), before);
}
