use cbindgen::{Builder, Config, Language, SortKey};
use markdown_runtime_abi_c::ParseMode;
use std::{
    env, fs,
    path::{Path, PathBuf},
};

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

fn render(source: &Path, header: bool) -> Result<Vec<u8>> {
    let mut after_includes = format!(
        "#define TFM_MODE_DOCUMENT {}u\n#define TFM_MODE_INLINE {}u",
        ParseMode::Document as u32,
        ParseMode::Inline as u32,
    );

    if header {
        after_includes.push_str("\n#define TFM_ABI_ID \"@TFM_ABI_ID@\"");
    }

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
        .with_src(Path::new(env!("CARGO_MANIFEST_DIR")).join("src/lib.rs"))
        .with_src(source)
        .with_config(config)
        .generate()?;

    let mut output = Vec::new();
    bindings.write(&mut output);

    Ok(output)
}

fn main() -> Result<()> {
    let mut arguments = env::args_os().skip(1);
    let source = PathBuf::from(arguments.next().ok_or("Pass the Rust source file")?);
    let output = PathBuf::from(arguments.next().ok_or("Pass the output directory")?);

    fs::create_dir_all(&output)?;
    fs::write(output.join("declarations.h"), render(&source, false)?)?;
    fs::write(output.join("header.h"), render(&source, true)?)?;

    Ok(())
}
