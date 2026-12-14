use crate::{buffers::IO, contract};
use markdown_runtime_protocol::abi::Error;
use std::cell::RefCell;
use traq_markdown_processing::extraction::Extractor;

thread_local! { static EXTRACTOR: RefCell<Option<Extractor>> = const { RefCell::new(None) }; }

#[unsafe(no_mangle)]
pub extern "C" fn configure_extractor() -> u32 {
    IO.with_borrow_mut(|io| {
        let result = (|| {
            let extractor = traq_markdown_wire::create_extractor(Some(io.source()?))?;
            EXTRACTOR.set(Some(extractor));
            Ok(contract::configured())
        })();

        io.output.reply(&result);
        io.output_len()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn extract() -> u32 {
    IO.with_borrow_mut(|io| {
        let result = io.document().and_then(|document| {
            EXTRACTOR.with_borrow(|extractor| {
                extractor
                    .as_ref()
                    .ok_or_else(Error::not_configured)?
                    .extract(document.as_view())
                    .map_err(traq_markdown_wire::processing_error)
            })
        });

        io.output.reply(&result);
        io.output_len()
    })
}
