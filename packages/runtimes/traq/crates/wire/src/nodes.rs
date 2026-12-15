use crate::selected_node_catalogs;
use markdown_ast::Document;
use markdown_codec::{Codec, CodecLimits};
use markdown_runtime_protocol::{abi::Error, limits::MAX_INPUT};
use std::sync::LazyLock;

pub fn decode(source: &str) -> Result<Document, Error> {
    codec()
        .decode_with_limits(
            source.as_bytes(),
            CodecLimits {
                json_bytes: MAX_INPUT,
                ..Default::default()
            },
        )
        .map_err(Error::document)
}

pub fn codec() -> &'static Codec {
    static CODEC: LazyLock<Codec> = LazyLock::new(|| {
        let mut codec = Codec::default();

        macro_rules! register {
            ($group:literal; $($ty:ty => $kind:literal),+ $(,)?) => {
                $(
                    codec
                        .register::<$ty>()
                        .expect("unique node contract");
                )*
            };
        }

        selected_node_catalogs!(register);
        codec
            .register_alias::<markdown_extensions_contracts::HeaderRow>(
                "extensions.table_header_row",
            )
            .expect("legacy table header contract");

        codec
    });

    &CODEC
}
