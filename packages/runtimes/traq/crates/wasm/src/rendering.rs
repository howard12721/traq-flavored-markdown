use crate::{buffers::IO, contract};
use markdown_runtime_protocol::abi::Error;
use std::cell::RefCell;
use traq_markdown_processing::rendering::PlainTextRenderer;

thread_local! { static RENDERER: RefCell<Option<PlainTextRenderer>> = const { RefCell::new(None) }; }

#[unsafe(no_mangle)]
pub extern "C" fn configure_renderer() -> u32 {
    IO.with_borrow_mut(|io| {
        let result = (|| {
            let renderer = traq_markdown_wire::create_renderer(Some(io.source()?))?;
            RENDERER.set(Some(renderer));
            Ok(contract::configured())
        })();

        io.output.reply(&result);
        io.output_len()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn render() -> u32 {
    IO.with_borrow_mut(|io| {
        let result = io.document().and_then(|document| {
            RENDERER.with_borrow(|renderer| {
                renderer
                    .as_ref()
                    .ok_or_else(Error::not_configured)?
                    .render(document.as_view())
                    .map_err(traq_markdown_wire::processing_error)
            })
        });

        io.output.reply(&result);
        io.output_len()
    })
}
