macro_rules! processing_wasm_exports {
    ($declare:ident) => {
        $declare! {
            fn configure_extractor() -> u32;
            fn configure_renderer() -> u32;
            fn extract() -> u32;
            fn render() -> u32;
            fn project_document(mode: u32) -> u32;
        }
    };
}

pub(crate) use processing_wasm_exports;
