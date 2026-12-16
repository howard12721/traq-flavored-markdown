//! The traQ wire protocol shared by Wasm and native hosts. Each host owns its
//! grammar, input storage and the lifetime of its output and consumer caches.
#![forbid(unsafe_code)]

mod abi;
pub mod binary;
mod generated_frame;
mod generated_layout;
mod grammar;
pub mod limits;
mod node_catalog;
pub mod nodes;
mod projections;
mod reply;

pub use abi::{DocumentProjections, create_extractor, create_renderer, processing_error};
pub use grammar::{compile, parse, parse_with_syntax};
pub use projections::{PreparedProjections, ProjectionConsumers};
pub use reply::{Output, source};
