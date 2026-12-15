mod implementation {
    pub(super) use crate::{
        buffers::{input_ptr, output_ptr},
        contract::{contract_len, contract_ptr},
        extraction::{configure_extractor, extract},
        grammar::configure_grammar,
        parse, parse_with_syntax,
        projections::project_document,
        rendering::{configure_renderer, render},
    };
}

macro_rules! export_functions {
    ($(fn $name:ident($($arg:ident: $param:ty),*) -> $result:ty;)*) => {
        $(
            #[unsafe(no_mangle)]
            pub extern "C" fn $name($($arg: $param),*) -> $result {
                implementation::$name($($arg),*)
            }
        )*
    };
}

markdown_runtime_protocol::parser_wasm_exports!(export_functions);
crate::processing_exports::processing_wasm_exports!(export_functions);
