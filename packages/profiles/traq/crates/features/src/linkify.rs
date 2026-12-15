//! traQ V1 link recognition.
use std::sync::LazyLock;

use markdown_extensions_syntax::linkify::{Syntax, TldPattern};

pub fn syntax() -> &'static Syntax {
    static SYNTAX: LazyLock<Syntax> =
        LazyLock::new(|| Syntax::with_tld_pattern(TldPattern::default()));

    &SYNTAX
}
