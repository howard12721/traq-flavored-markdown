use markdown_ast::{MutableDocument, MutableNode, NodeData, NodeRole, Span};
use markdown_definitions::PluginDeclaration as Declaration;
use markdown_renderer::RenderPlugin;
use markdown_renderer::RenderPresetBuilder;
use markdown_renderer::Renderer;
use std::sync::Arc;

#[derive(Clone, Debug, PartialEq)]
struct Text;

impl NodeData for Text {
    fn structure() -> &'static markdown_ast::NodeStructure {
        static STRUCTURE: markdown_ast::NodeStructure = markdown_ast::NodeStructure {
            role: NodeRole::Inline,
            children: markdown_ast::ChildStructure::Any,
        };

        &STRUCTURE
    }

    fn payload_bytes(&self) -> usize {
        0
    }
}

#[derive(Clone, Debug, PartialEq)]
struct Other;

impl NodeData for Other {
    fn structure() -> &'static markdown_ast::NodeStructure {
        static STRUCTURE: markdown_ast::NodeStructure = markdown_ast::NodeStructure {
            role: NodeRole::Opaque,
            children: markdown_ast::ChildStructure::Any,
        };

        &STRUCTURE
    }

    fn payload_bytes(&self) -> usize {
        0
    }
}

fn document<T: NodeData>(value: T) -> markdown_ast::Document {
    MutableDocument {
        source: String::new(),
        children: vec![MutableNode::leaf(Span { start: 0, end: 0 }, value)],
    }
    .finish()
    .unwrap()
}

fn renderer(plugin: &RenderPlugin) -> Renderer {
    let mut builder = RenderPresetBuilder::new();
    builder.add(plugin).unwrap();
    Renderer::new(&builder.build().unwrap())
}

#[test]
fn replacement_changes_only_the_selected_type_in_the_new_snapshot() {
    let old_config = Arc::new("old".to_owned());
    let old_weak = Arc::downgrade(&old_config);
    let mut plugin = RenderPlugin::new(&Declaration::new("configured"));

    plugin
        .on::<Text>(move |_, _, _, output| output.push(&old_config))
        .unwrap();

    plugin
        .on::<Other>(|_, _, _, output| output.push("other"))
        .unwrap();

    let old = renderer(&plugin);
    let config = Arc::new("new".to_owned());
    let weak = Arc::downgrade(&config);

    plugin
        .replace::<Text>(move |_, _, _, output| output.push(&config))
        .unwrap();

    assert!(
        plugin
            .on::<Text>(|_, _, _, output| output.push("duplicate"))
            .is_err()
    );

    let new = renderer(&plugin);
    drop(plugin);

    assert_eq!(
        old.render(&document(Text))
            .map_err(|error| error.code())
            .unwrap(),
        "old"
    );

    assert_eq!(
        new.render(&document(Text))
            .map_err(|error| error.code())
            .unwrap(),
        "new"
    );

    assert_eq!(
        new.render(&document(Other))
            .map_err(|error| error.code())
            .unwrap(),
        "other"
    );

    assert!(old_weak.upgrade().is_some());
    assert!(weak.upgrade().is_some());
    drop(old);

    assert!(old_weak.upgrade().is_none());
    assert!(weak.upgrade().is_some());
    drop(new);

    assert!(weak.upgrade().is_none());
}

#[test]
fn missing_replacement_is_atomic_and_does_not_register_a_handler() {
    let mut plugin = RenderPlugin::new(&Declaration::new("text"));

    plugin
        .on::<Text>(|_, _, _, output| output.push("unchanged"))
        .unwrap();

    let mut builder = RenderPresetBuilder::new();
    builder.add(&plugin).unwrap();

    assert_eq!(
        plugin
            .replace::<Other>(|_, _, _, output| output.push("unexpected"))
            .map_err(|error| error.code()),
        Err("missing_handler")
    );

    // Failure must not fork the registered implementation snapshot.
    builder
        .remove(&builder.registration(&plugin).unwrap())
        .unwrap();

    let renderer = renderer(&plugin);

    assert_eq!(
        renderer
            .render(&document(Other))
            .map_err(|error| error.code()),
        Err("unsupported_node")
    );

    assert_eq!(
        renderer
            .render(&document(Text))
            .map_err(|error| error.code())
            .unwrap(),
        "unchanged"
    );
}
