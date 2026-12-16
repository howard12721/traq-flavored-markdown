use markdown_ast::{MutableDocument, MutableNode, NodeData, NodeRole, Span};
use markdown_definitions::PluginDeclaration as Declaration;
use markdown_extractor::ExtractionPlugin;
use markdown_extractor::ExtractionPresetBuilder;
use markdown_extractor::Extractor;
use std::{
    cell::Cell,
    rc::Rc,
    sync::{
        Arc,
        atomic::{AtomicUsize, Ordering},
    },
};

#[derive(Clone, Debug, PartialEq)]
struct Reference(u32);

impl NodeData for Reference {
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
struct Container;

impl NodeData for Container {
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

#[derive(Clone, Debug, PartialEq)]
struct Invalid;

impl NodeData for Invalid {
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

    fn validate_payload(&self, _: &[MutableNode]) -> Result<(), markdown_ast::PayloadError> {
        let valid = false;

        if valid {
            Ok(())
        } else {
            Err(markdown_ast::PayloadError::new("custom payload invariant"))
        }
    }
}

// A result need not be Clone, Send, or Sync.
#[derive(Default)]
struct Collected {
    ids: Vec<u32>,
    count: Rc<Cell<usize>>,
}

fn node<T: NodeData>(value: T, children: Vec<MutableNode>) -> MutableNode {
    MutableNode::new(Span { start: 0, end: 0 }, value, children)
}

fn document(children: Vec<MutableNode>) -> MutableDocument {
    MutableDocument {
        source: String::new(),
        children,
    }
}

fn plugin(calls: Arc<AtomicUsize>) -> ExtractionPlugin<Collected> {
    let mut plugin = ExtractionPlugin::new(&Declaration::new("references"));

    plugin
        .on::<Reference>(move |value, _, result: &mut Collected| {
            calls.fetch_add(1, Ordering::Relaxed);

            if value.0 == 99 {
                return Err(markdown_extractor::Error::Handler {
                    message: "handler failure".into(),
                });
            }

            result.ids.push(value.0);
            result.count.set(result.count.get() + 1);
            Ok(())
        })
        .unwrap();

    plugin
}

fn extractor(plugin: &ExtractionPlugin<Collected>) -> Extractor<Collected> {
    let mut builder = ExtractionPresetBuilder::new();
    builder.add(plugin).unwrap();
    Extractor::new(&builder.build().unwrap())
}

#[test]
fn fresh_results_keep_preorder_duplicates_and_unregistered_descendants() {
    let calls = Arc::new(AtomicUsize::new(0));
    let extractor = extractor(&plugin(calls.clone()));

    let doc = document(vec![node(
        Container,
        vec![
            node(Reference(1), vec![node(Reference(2), vec![])]),
            node(Reference(1), vec![]),
        ],
    )]);

    let doc = doc.finish().unwrap();
    let first = extractor.extract(&doc).unwrap();

    assert_eq!(first.ids, [1, 2, 1]);
    assert_eq!(first.count.get(), 3);

    // The extractor can cross threads even when its result cannot.
    std::thread::spawn(move || {
        let second = extractor.extract(&doc).unwrap();

        assert_eq!(second.ids, [1, 2, 1]);
        assert_eq!(second.count.get(), 3);
    })
    .join()
    .unwrap();

    assert_eq!(calls.load(Ordering::Relaxed), 6);
}

#[test]
fn validation_precedes_all_handlers_and_failed_runs_do_not_leak_results() {
    let calls = Arc::new(AtomicUsize::new(0));
    let extractor = extractor(&plugin(calls.clone()));

    let doc = document(vec![
        node(Reference(1), vec![]),
        node(Container, vec![node(Invalid, vec![])]),
    ]);

    assert!(matches!(
        doc.clone()
            .finish()
            .map_err(markdown_extractor::Error::from)
            .and_then(|doc| extractor.extract(&doc))
            .map_err(|error| error.code()),
        Err("invalid_node")
    ));

    assert_eq!(calls.load(Ordering::Relaxed), 0);

    let mut doc = document(vec![node(Reference(1), vec![])]);
    doc.source = "é".into();
    doc.children[0].span = Span { start: 1, end: 2 };

    assert!(matches!(
        doc.clone()
            .finish()
            .map_err(markdown_extractor::Error::from)
            .and_then(|doc| extractor.extract(&doc))
            .map_err(|error| error.code()),
        Err("invalid_node")
    ));

    assert_eq!(calls.load(Ordering::Relaxed), 0);

    let doc = document(vec![
        node(Reference(1), vec![]),
        node(Reference(99), vec![]),
    ]);

    assert!(matches!(
        doc.clone()
            .finish()
            .map_err(markdown_extractor::Error::from)
            .and_then(|doc| extractor.extract(&doc))
            .map_err(|error| error.code()),
        Err("handler_error")
    ));

    assert!(
        extractor
            .extract(&document(vec![]).finish().unwrap())
            .unwrap()
            .ids
            .is_empty()
    );
}

#[test]
fn snapshots_duplicate_rejection_and_removal_are_atomic() {
    let mut plugin = plugin(Arc::new(AtomicUsize::new(0)));
    let mut builder = ExtractionPresetBuilder::new();

    let registration = builder.add(&plugin).unwrap();
    let old = Extractor::new(&builder.clone().build().unwrap());

    assert!(builder.add(&plugin).is_err());
    assert!(plugin.on::<Reference>(|_, _, _| Ok(())).is_err());

    builder.clone().remove(&registration).unwrap();

    plugin
        .on::<Container>(|_, _, result| {
            result.ids.push(3);
            Ok(())
        })
        .unwrap();

    assert_eq!(builder.registration(&plugin), Some(registration.clone()));
    assert!(builder.add(&plugin).is_err());

    let doc = document(vec![node(Container, vec![])]);

    let doc = doc.finish().unwrap();
    assert!(old.extract(&doc).unwrap().ids.is_empty());

    assert!(
        Extractor::new(&builder.clone().build().unwrap())
            .extract(&doc)
            .unwrap()
            .ids
            .is_empty()
    );

    builder.remove(&registration).unwrap().add(&plugin).unwrap();

    assert!(builder.remove(&registration).is_err());

    assert_eq!(
        Extractor::new(&builder.build().unwrap())
            .extract(&doc)
            .unwrap()
            .ids,
        [3]
    );
}

#[test]
fn limits_also_apply_to_unregistered_nodes() {
    let extractor = extractor(&plugin(Arc::new(AtomicUsize::new(0))));
    let mut doc = document(vec![node(Container, vec![]); 16_384]);

    assert!(extractor.extract(&doc.clone().finish().unwrap()).is_ok());

    doc.children.push(node(Container, vec![]));

    assert!(matches!(
        doc.clone()
            .finish()
            .map_err(markdown_extractor::Error::from)
            .and_then(|doc| extractor.extract(&doc))
            .map_err(|error| error.code()),
        Err("resource_limit")
    ));

    let mut root = node(Container, vec![]);

    for _ in 1..64 {
        root = node(Container, vec![root]);
    }

    doc.children = vec![root];

    assert!(extractor.extract(&doc.clone().finish().unwrap()).is_ok());

    doc.children = vec![node(Container, doc.children)];

    assert!(matches!(
        doc.clone()
            .finish()
            .map_err(markdown_extractor::Error::from)
            .and_then(|doc| extractor.extract(&doc))
            .map_err(|error| error.code()),
        Err("resource_limit")
    ));

    doc.children.clear();
    doc.source = "x".repeat(65_536);

    assert!(extractor.extract(&doc.clone().finish().unwrap()).is_ok());

    doc.source.push('x');

    assert!(matches!(
        doc.clone()
            .finish()
            .map_err(markdown_extractor::Error::from)
            .and_then(|doc| extractor.extract(&doc))
            .map_err(|error| error.code()),
        Err("resource_limit")
    ));
}

#[test]
fn selected_names_are_checked_using_namespace_identity() {
    let group = Declaration::group("generic");
    let mut builder = ExtractionPresetBuilder::<Collected>::new();

    builder
        .add(&ExtractionPlugin::new(&group.plugin("same")))
        .unwrap();

    builder
        .add(&ExtractionPlugin::new(&group.plugin("same")))
        .unwrap();

    assert!(matches!(
        builder.build().map_err(|error| error.code()),
        Err("duplicate_name")
    ));

    let mut builder = ExtractionPresetBuilder::<Collected>::new();

    builder
        .add(&ExtractionPlugin::new(&group.group("one").plugin("same")))
        .unwrap();

    builder
        .add(&ExtractionPlugin::new(&group.group("two").plugin("same")))
        .unwrap();

    assert!(builder.build().is_ok());
}
