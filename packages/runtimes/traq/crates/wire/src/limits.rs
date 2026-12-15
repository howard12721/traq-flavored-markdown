use markdown_ast::ValidationLimits;
use markdown_runtime_wire::limits::WireLimits;

// AST consumers accept the parser's serialized output as input.
pub const MAX_INPUT: usize = MAX_OUTPUT;
pub const MAX_OUTPUT: usize = 1_048_576;

pub fn metadata() -> WireLimits {
    WireLimits {
        input_bytes: MAX_INPUT,
        output_bytes: MAX_OUTPUT,
        document: ValidationLimits::default().into(),
    }
}
