/// Shared signatures for the buffered parser. The SDK collects them and hosts
/// generate their Wasm entry points from the same declaration.
#[macro_export]
macro_rules! parser_wasm_exports {
    ($declare:ident) => {
        $declare! {
            fn input_ptr(len: u32) -> u32;
            fn output_ptr() -> u32;
            fn contract_ptr() -> u32;
            fn contract_len() -> u32;
            fn configure_grammar() -> u32;
            fn parse(mode: u32) -> u32;
            fn parse_with_syntax(mode: u32) -> u32;
        }
    };
}
