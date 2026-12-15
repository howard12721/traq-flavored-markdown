use markdown_ast::{MutableDocument, MutableNode, NodeData, NodeRole, Span};
use markdown_codec::Codec;
use markdown_definitions::WireTypeKey;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, WireTypeKey)]
#[wire_type(key = "test.score")]
#[serde(deny_unknown_fields)]
struct Score {
    value: f64,
}

impl NodeData for Score {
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

    fn validate_payload(&self, children: &[MutableNode]) -> Result<(), markdown_ast::PayloadError> {
        let valid = children.is_empty();

        if valid {
            Ok(())
        } else {
            Err(markdown_ast::PayloadError::new("custom payload invariant"))
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, WireTypeKey)]
#[wire_type(key = "test.renamed_score")]
struct RenamedScore {
    value: f64,
}

impl NodeData for RenamedScore {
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

#[test]
fn shared_types_work_across_independent_registration_orders() {
    let mut producer = Codec::default();

    let doc = MutableDocument {
        source: "猫".into(),
        children: vec![MutableNode::leaf(
            Span { start: 0, end: 3 },
            Score { value: 1.25 },
        )],
    };

    let doc = doc.finish().unwrap();
    assert!(producer.encode(&doc).is_err());
    producer.register::<Score>().unwrap();

    let bytes = producer.encode(&doc).unwrap();

    assert_eq!(producer.decode(&bytes).unwrap(), doc);

    let mut consumer = Codec::default();
    consumer.register::<RenamedScore>().unwrap();

    assert!(consumer.decode(&bytes).is_err()); // A renamed type is a new wire key.
    consumer.register::<Score>().unwrap();

    let restored = consumer.decode(&bytes).unwrap();

    assert_eq!(restored, doc);
    assert_eq!(consumer.encode(&restored).unwrap(), bytes);
    assert!(producer.register::<Score>().is_err());
    assert_eq!(producer.encode(&doc).unwrap(), bytes);
}

fn first(codec: &mut Codec) -> MutableDocument {
    #[derive(Debug, Clone, PartialEq, Serialize, Deserialize, WireTypeKey)]
    #[wire_type(key = "test.collision")]
    struct Collision {
        value: u8,
    }

    impl NodeData for Collision {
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

    codec.register::<Collision>().unwrap();

    MutableDocument {
        source: "".into(),
        children: vec![MutableNode::leaf(
            Span { start: 0, end: 0 },
            Collision { value: 1 },
        )],
    }
}

fn second(codec: &mut Codec) -> markdown_codec::Result<()> {
    #[derive(Debug, Clone, PartialEq, Serialize, Deserialize, WireTypeKey)]
    #[wire_type(key = "test.collision")]
    struct Collision {
        value: u16,
    }

    impl NodeData for Collision {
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

    codec.register::<Collision>()
}

#[test]
fn distinct_local_types_with_the_same_generated_key_are_rejected_atomically() {
    let mut codec = Codec::default();
    let doc = first(&mut codec);
    let doc = doc.finish().unwrap();
    let before = codec.encode(&doc).unwrap();

    assert!(second(&mut codec).is_err());
    assert_eq!(codec.encode(&doc).unwrap(), before);
    assert_eq!(codec.decode(&before).unwrap(), doc);
}

#[test]
fn aliases_decode_to_the_registered_type_and_encode_with_its_canonical_key() {
    let mut codec = Codec::new();
    assert!(codec.register_alias::<Score>("test.old_score").is_err());

    codec.register::<Score>().unwrap();
    codec.register_alias::<Score>("test.old_score").unwrap();

    assert!(codec.register_alias::<Score>("test.score").is_err());
    assert!(codec.register_alias::<Score>("test.old_score").is_err());

    let legacy = br#"{"source":"x","children":[{"kind":"test.old_score","span":{"start":0,"end":1},"data":{"value":1.25}}]}"#;
    let document = codec.decode(legacy).unwrap();
    assert_eq!(
        document.children().next().unwrap().payload::<Score>(),
        Some(&Score { value: 1.25 })
    );

    let encoded: serde_json::Value =
        serde_json::from_slice(&codec.encode(&document).unwrap()).unwrap();
    assert_eq!(encoded["children"][0]["kind"], "test.score");
}
