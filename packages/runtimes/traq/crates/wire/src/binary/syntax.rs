use super::{Result, Writer};
use markdown_runtime_wire::source_syntax::{
    SyntaxMarker, SyntaxMarkerKind, SyntaxRecords, SyntaxSpan,
};

fn spans(out: &mut Writer, values: &[SyntaxSpan]) -> Result<()> {
    out.count(values.len())?;

    for span in values {
        out.var(span.start)?;
        out.var(span.end)?;
    }

    Ok(())
}

fn markers(out: &mut Writer, values: &[SyntaxMarker]) -> Result<()> {
    out.count(values.len())?;

    for marker in values {
        out.byte(match marker.kind {
            SyntaxMarkerKind::Open => 0,
            SyntaxMarkerKind::Close => 1,
            SyntaxMarkerKind::Prefix => 2,
            SyntaxMarkerKind::Info => 3,
            SyntaxMarkerKind::Separator => 4,
            SyntaxMarkerKind::Definition => 5,
        })?;

        spans(out, &marker.spans)?;

        if let (Some(columns), Some(text)) = (marker.columns, &marker.text) {
            out.var(columns)?;
            out.string(text)?;
        }
    }

    Ok(())
}

pub(super) fn write(out: &mut Writer, syntax: &SyntaxRecords) -> Result<()> {
    for node in &syntax.nodes {
        out.byte(u8::from(node.is_some()))?;

        if let Some(facts) = node {
            spans(out, &facts.content)?;
            markers(out, &facts.markers)?;
        }
    }

    markers(out, &syntax.detached)
}
