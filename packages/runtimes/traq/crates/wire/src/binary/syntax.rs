use super::{Result, Writer};
use traq_markdown_grammar::{MarkerKind, Span, SyntaxMarker, SyntaxTable};

fn spans(out: &mut Writer, values: &[Span]) -> Result<()> {
    out.count(values.len())?;

    for span in values {
        out.count(span.start)?;
        out.count(span.end)?;
    }

    Ok(())
}

fn markers(out: &mut Writer, values: &[SyntaxMarker]) -> Result<()> {
    out.count(values.len())?;

    for marker in values {
        match marker {
            SyntaxMarker::Marker {
                kind,
                spans: ranges,
            } => {
                out.byte(match kind {
                    MarkerKind::Open => 0,
                    MarkerKind::Close => 1,
                    MarkerKind::Info => 3,
                    MarkerKind::Separator => 4,
                    MarkerKind::Definition => 5,
                })?;

                spans(out, ranges)?;
            }

            SyntaxMarker::Prefix {
                spans: ranges,
                columns,
                text,
            } => {
                out.byte(2)?;
                spans(out, ranges)?;
                out.count(*columns)?;
                out.string(text)?;
            }
        }
    }

    Ok(())
}

pub(super) fn write(out: &mut Writer, syntax: &SyntaxTable) -> Result<()> {
    for node in &syntax.nodes {
        out.byte(u8::from(node.is_some()))?;

        if let Some(facts) = node {
            spans(out, &facts.content)?;
            markers(out, &facts.markers)?;
        }
    }

    markers(out, &syntax.detached)
}
