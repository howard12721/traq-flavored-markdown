use markdown_runtime_wire::{Error, ErrorCode, source_syntax::SyntaxRecords};
use serde::Serialize;
use std::cell::RefCell;
use traq_markdown_wire::limits::MAX_INPUT;
use traq_markdown_wire::{Output, PreparedProjections, ProjectionConsumers};

#[derive(Default)]
pub struct Buffers {
    input: Vec<u8>,
    output: Output,
    valid: bool,
}

thread_local! {
    pub static IO: RefCell<Buffers> = const { RefCell::new(Buffers {
        input: Vec::new(),
        output: Output::new(),
        valid: false,
    }) };
}

impl Buffers {
    pub(super) fn reply<T: Serialize>(&mut self, result: &Result<T, Error>) -> bool {
        self.output.reply(result)
    }

    pub(super) fn reply_document(&mut self, result: Result<markdown_ast::Document, Error>) {
        self.output.reply_document(result, false);
    }

    pub(super) fn reply_with_syntax(
        &mut self,
        result: Result<(markdown_ast::Document, SyntaxRecords), Error>,
    ) {
        self.output.reply_with_syntax(result, false);
    }

    pub(super) fn reply_projections(
        &mut self,
        result: Result<PreparedProjections, Error>,
        consumers: &mut ProjectionConsumers,
    ) {
        self.output.reply_projections(result, consumers);
    }

    pub(crate) fn output_len(&self) -> u32 {
        self.output.as_bytes().len() as u32
    }

    pub fn document(&self) -> Result<markdown_ast::Document, Error> {
        traq_markdown_wire::binary::decode(self.input()?)
    }

    pub fn source(&self) -> Result<&str, Error> {
        traq_markdown_wire::source(self.input()?)
    }

    fn input(&self) -> Result<&[u8], Error> {
        if !self.valid {
            return Err(Error::new(
                ErrorCode::InvalidRequest,
                "input buffer is not initialized",
            ));
        }

        Ok(&self.input)
    }
}

pub(super) fn input_ptr(len: u32) -> u32 {
    IO.with_borrow_mut(|io| {
        io.output.clear();
        io.input.clear();
        io.valid = false;

        if len as usize > MAX_INPUT {
            return 0;
        }

        io.input.reserve((len as usize).max(1));
        io.input.resize(len as usize, 0);
        io.valid = true;
        io.input.as_mut_ptr() as u32
    })
}

pub(super) fn output_ptr() -> u32 {
    IO.with_borrow(|io| io.output.as_bytes().as_ptr() as u32)
}
