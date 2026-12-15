use super::{brackets, scan::State, token::*};

use crate::{
    AnyPayload, MutableNode, ParseError,
    engine::{Budget, source::SourceView},
};

pub(super) fn children_budget(
    nodes: &[MutableNode],
    budget: &mut Budget,
) -> Result<(), ParseError> {
    let mut pending: Vec<_> = nodes.iter().collect();

    while let Some(node) = pending.pop() {
        budget.node()?;
        pending.extend(&node.children);
    }

    Ok(())
}

pub(super) fn matched(
    state: &mut State<'_, '_>,
    key: usize,
    found: InlineMatch,
) -> Result<(), ParseError> {
    let start = state.position;
    let end = found.end.get();

    match found.action {
        InlineAction::Literal => state.literal(end)?,
        InlineAction::Text(value) => state.push(start, end, TokenKind::Decoded(value))?,

        InlineAction::Node {
            payload,
            children,
            inhibit_brackets,
            syntax,
        } => {
            apply_node(
                state,
                start,
                end,
                payload,
                children,
                inhibit_brackets,
                syntax,
            )?;
        }

        InlineAction::TrimmedNode {
            trim,
            payload,
            syntax,
        } => {
            apply_trimmed_node(state, start, end, trim, payload, syntax)?;
        }

        InlineAction::Delimiter(pairing) => apply_delimiter(state, key, start, end, pairing)?,

        InlineAction::OpenBracket {
            tag,
            inhibit_on_inner,
        } => open_bracket(state, start, end, tag, inhibit_on_inner)?,

        InlineAction::CloseBracket {
            payload,
            inhibit_brackets,
            syntax,
        } => brackets::close(state, end, payload, inhibit_brackets, syntax)?,

        InlineAction::DiscardBracket => {
            state.brackets.pop();
            state.literal(end)?;
        }
    }

    let mut cursor = state
        .source
        .cursor(state.source.offset(start)?, state.budget)?;

    cursor.advance(end - start)?;
    state.position = cursor.position().get();

    Ok(())
}

fn apply_node(
    state: &mut State<'_, '_>,
    start: usize,
    end: usize,
    payload: AnyPayload,
    children: Vec<MutableNode>,
    inhibit_brackets: bool,
    syntax: Option<crate::syntax::SourceSyntax>,
) -> Result<(), ParseError> {
    children_budget(&children, state.budget)?;

    let children = crate::engine::syntax::ParsedNodes::from_nodes(
        children,
        state.source.captures_syntax(),
        state.budget,
    )?;

    state.push(start, end, TokenKind::Atom(payload, children, syntax))?;

    if inhibit_brackets {
        brackets::inhibit(state);
    }

    Ok(())
}

fn apply_trimmed_node(
    state: &mut State<'_, '_>,
    start: usize,
    end: usize,
    trim: usize,
    payload: AnyPayload,
    syntax: Option<crate::syntax::SourceSyntax>,
) -> Result<(), ParseError> {
    let mut node_start = start;

    if trim > 0 {
        let Some(Token {
            end: previous_end,
            kind: TokenKind::Text(value),
            ..
        }) = state.tokens.last_mut()
        else {
            return Err(ParseError::InternalError);
        };

        if trim > value.len() || trim > start || !value.is_char_boundary(value.len() - trim) {
            return Err(ParseError::InternalError);
        }

        value.truncate(value.len() - trim);
        *previous_end -= trim;
        node_start -= trim;
    }

    state.push(
        node_start,
        end,
        TokenKind::Atom(
            payload,
            crate::engine::syntax::ParsedNodes::new(state.source.captures_syntax()),
            syntax,
        ),
    )
}

fn apply_delimiter(
    state: &mut State<'_, '_>,
    key: usize,
    start: usize,
    end: usize,
    pairing: Pairing,
) -> Result<(), ParseError> {
    validate_delimiter(state.source, start, end, pairing)?;
    let width = pairing.width.get();

    for offset in (0..end - start).step_by(width) {
        let token = state.tokens.len();

        state.push(
            start + offset,
            start + offset + width,
            TokenKind::Marker(state.source.text()[start + offset..start + offset + width].into()),
        )?;

        state.delimiters.push(Delimiter {
            key: (key, pairing.marker),
            length: pairing.run_length,
            token,
            open: pairing.open,
            close: pairing.close,
            end: None,
            pairing,
        });
    }

    Ok(())
}

fn validate_delimiter(
    source: &SourceView,
    start: usize,
    end: usize,
    pairing: Pairing,
) -> Result<(), ParseError> {
    if !(end - start).is_multiple_of(pairing.width.get())
        || !source.text().as_bytes()[start..end]
            .iter()
            .all(|byte| *byte == pairing.marker)
    {
        return Err(ParseError::InternalError);
    }

    Ok(())
}

fn open_bracket(
    state: &mut State<'_, '_>,
    start: usize,
    end: usize,
    tag: &'static str,
    inhibit_on_inner: bool,
) -> Result<(), ParseError> {
    state.budget.nesting(state.brackets.len() + 1)?;

    state.brackets.push(Bracket {
        token: state.tokens.len(),
        bottom: state.delimiters.len(),
        info: BracketInfo {
            label_start: state.source.offset(end)?,
            tag,
            active: true,
        },
        inhibit_on_inner,
    });

    state.push(
        start,
        end,
        TokenKind::Marker(state.source.text()[start..end].into()),
    )
}
