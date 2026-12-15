use markdown_contract_export::{NodeExporter, Result, write};

fn main() -> Result<()> {
    let mut args = std::env::args().skip(1);
    let group = args.next().ok_or("Pass the plugin group")?;
    let directory = args.next().ok_or("Pass the output directory")?;
    let mut exporter = NodeExporter::default();

    macro_rules! register {
        ($group:literal; $($payload:ty => $kind:literal),+ $(,)?) => {
            $(exporter.register::<$payload>($group, $kind)?;)+
        };
    }

    match group.as_str() {
        "commonmark" => {
            markdown_commonmark_contracts::node_catalog!(register);
        }
        "extensions" => {
            markdown_extensions_contracts::node_catalog!(register);
        }
        "traq" => {
            markdown_traq_contracts::node_catalog!(register);
        }
        _ => return Err(format!("Unknown plugin group: {group}").into()),
    }

    write(directory, &exporter.finish()?)
}
