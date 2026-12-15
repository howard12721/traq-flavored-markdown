use cbindgen::{Builder, Config, Language, SortKey};
use std::{
    env, fs,
    path::{Path, PathBuf},
};

const MODES: &str = "#define TFM_MODE_DOCUMENT 0u\n#define TFM_MODE_INLINE 1u";

fn render(source: &Path, header: bool) -> markdown_contract_export::Result<Vec<u8>> {
    let after_includes = if header {
        format!("{MODES}\n#define TFM_ABI_ID \"@TFM_ABI_ID@\"")
    } else {
        MODES.into()
    };

    let config = Config {
        language: Language::C,
        sort_by: SortKey::Name,
        usize_is_size_t: true,
        documentation: header,
        include_guard: header.then(|| "TRAQ_MARKDOWN_H".into()),
        cpp_compat: header,
        autogen_warning: header.then(|| "/* Generated from the Rust C ABI. Do not edit. */".into()),
        after_includes: Some(after_includes),
        ..Config::default()
    };

    let bindings = Builder::new()
        .with_src(source)
        .with_config(config)
        .generate()
        .map_err(|error| error.to_string())?;
    let mut output = Vec::new();
    bindings.write(&mut output);

    Ok(output)
}

fn main() -> markdown_contract_export::Result<()> {
    let mut arguments = env::args_os().skip(1);
    let source = PathBuf::from(arguments.next().ok_or("Pass the Rust source file")?);
    let output = PathBuf::from(arguments.next().ok_or("Pass the output directory")?);

    fs::create_dir_all(&output)?;
    fs::write(output.join("declarations.h"), render(&source, false)?)?;
    fs::write(output.join("header.h"), render(&source, true)?)?;

    Ok(())
}
