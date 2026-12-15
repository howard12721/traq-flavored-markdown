use markdown_runtime_abi_wasm::contracts::parser_contract;

fn main() -> markdown_contract_export::Result<()> {
    let directory = std::env::args_os()
        .nth(1)
        .ok_or("Pass the output directory")?;
    markdown_contract_export::write(directory, &parser_contract()?)
}
