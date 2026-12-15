//! TFM1 documents share one preorder index for nodes, payloads and source facts.
mod layout;
pub use layout::Layout;
mod syntax;

use crate::{
    limits::{MAX_INPUT, MAX_OUTPUT},
    nodes::codec,
};
use layout::KINDS;
use markdown_ast::{AnyPayload, Document, MutableDocument, MutableNode, Span, ValidationLimits};
use markdown_commonmark_contracts::Text;
use markdown_runtime_wire::{Error, ErrorCode};
use std::sync::LazyLock;

const HEADER: usize = 24;
const RECORD: usize = 20;
const ROOT: u16 = u16::MAX;
const SOURCE_TEXT: u16 = 1;
pub const MAGIC: &[u8; 4] = b"TFM1";

type Result<T> = std::result::Result<T, Error>;

pub fn layout() -> &'static [(String, Layout)] {
    LazyLock::force(&KINDS).as_slice()
}

fn invalid() -> Error {
    Error::new(ErrorCode::InvalidDocument, "invalid TFM1 document")
}

struct Writer(Vec<u8>);

impl Writer {
    fn bytes(&mut self, bytes: &[u8]) -> Result<()> {
        if bytes.len() > MAX_OUTPUT - self.0.len() {
            return Err(Error::limit("output_bytes"));
        }

        self.0.extend_from_slice(bytes);
        Ok(())
    }

    fn byte(&mut self, byte: u8) -> Result<()> {
        self.bytes(&[byte])
    }

    fn count(&mut self, n: usize) -> Result<()> {
        self.var(u32::try_from(n).map_err(|_| invalid())?)
    }

    fn var(&mut self, mut n: u32) -> Result<()> {
        while n >= 128 {
            self.byte(n as u8 | 128)?;
            n >>= 7;
        }

        self.byte(n as u8)
    }

    fn string(&mut self, value: &str) -> Result<()> {
        self.count(value.len())?;
        self.bytes(value.as_bytes())
    }
}

struct Reader<'a>(&'a [u8]);

impl<'a> Reader<'a> {
    fn take(&mut self, n: usize) -> Result<&'a [u8]> {
        let (head, tail) = self.0.split_at_checked(n).ok_or_else(invalid)?;
        self.0 = tail;
        Ok(head)
    }

    fn boolean(&mut self) -> Result<bool> {
        match self.take(1)?[0] {
            0 => Ok(false),
            1 => Ok(true),
            _ => Err(invalid()),
        }
    }

    fn var(&mut self) -> Result<u32> {
        let mut n = 0;

        for shift in (0..=28).step_by(7) {
            let b = self.take(1)?[0];

            if (shift == 28 && b > 15) || (shift != 0 && b == 0) {
                return Err(invalid());
            }

            n |= u32::from(b & 127) << shift;

            if b < 128 {
                return Ok(n);
            }
        }

        Err(invalid())
    }

    fn string(&mut self) -> Result<&'a str> {
        let n = self.var()? as usize;
        std::str::from_utf8(self.take(n)?).map_err(|_| invalid())
    }
}

fn put(bytes: &mut [u8], at: usize, n: usize) {
    bytes[at..at + 4].copy_from_slice(&(n as u32).to_le_bytes());
}

fn word(bytes: &[u8], at: usize) -> usize {
    u32::from_le_bytes(bytes[at..at + 4].try_into().unwrap()) as usize
}

fn short(bytes: &[u8], at: usize) -> u16 {
    u16::from_le_bytes(bytes[at..at + 2].try_into().unwrap())
}

/// The caller may supply the original source separately for a parse response.
pub fn encode(
    document: &Document,
    syntax: Option<&traq_markdown_grammar::SyntaxTable>,
    results: &[u8],
    include_source: bool,
) -> Result<Vec<u8>> {
    document
        .check_limits(ValidationLimits::default())
        .map_err(|e| Error::validation(&e))?;

    if syntax.is_some() && !results.is_empty() {
        return Err(invalid());
    }

    let count = document.node_count();
    let base = HEADER + count * RECORD;
    let mut out = Writer(vec![0; base]);
    out.0[..4].copy_from_slice(MAGIC);
    put(&mut out.0, 4, count);

    for node in document.nodes() {
        let (name, data) = codec()
            .payload_for_encoding(node.data())
            .ok_or_else(invalid)?;
        let kind = KINDS
            .binary_search_by(|(key, _)| key.as_str().cmp(name))
            .map_err(|_| invalid())?;
        let layout = &KINDS[kind].1;
        let span = node.span();
        let parent = node.parent().map_or(ROOT, |n| n.id().index() as u16);
        let offset = out.0.len() - base;
        let mut flags = 0;

        if let Some(text) = node.payload::<Text>() {
            if document.source()[span.start..span.end] == text.value {
                flags = SOURCE_TEXT;
            } else {
                out.string(&text.value)?;
            }
        } else if !layout.empty() {
            layout.write(
                &mut out,
                &serde_json::to_value(data).map_err(|_| invalid())?,
            )?;
        }

        let record = &mut out.0[HEADER + RECORD * node.id().index()..];
        put(record, 0, kind | ((parent as usize) << 16));
        put(record, 4, node.subtree_end() | ((flags as usize) << 16));
        put(record, 8, span.start);
        put(record, 12, span.end);
        put(record, 16, offset);
    }

    let payload_end = out.0.len();
    put(&mut out.0, 8, payload_end - base);

    if let Some(syntax) = syntax {
        if syntax.nodes.len() != count {
            return Err(invalid());
        }

        syntax::write(&mut out, syntax)?;
    }

    let syntax_len = out.0.len() - payload_end;
    put(&mut out.0, 12, syntax_len);
    let source = document.source().as_bytes();
    put(
        &mut out.0,
        16,
        if include_source {
            source.len()
        } else {
            u32::MAX as usize
        },
    );
    put(&mut out.0, 20, results.len());

    if include_source {
        out.bytes(source)?;
    }

    out.bytes(results)?;
    Ok(out.0)
}

fn payload(record: &[u8], source: &str, span: Span, bytes: &[u8]) -> Result<AnyPayload> {
    let (name, layout) = KINDS.get(short(record, 0) as usize).ok_or_else(invalid)?;
    let mut input = Reader(bytes);
    let data = match short(record, 6) {
        0 => codec()
            .decode_payload(name, layout.read(&mut input)?)
            .map_err(Error::document)?,
        SOURCE_TEXT if name == "commonmark.text" => AnyPayload::new(Text {
            value: source
                .get(span.start..span.end)
                .ok_or_else(invalid)?
                .to_owned(),
        }),
        _ => return Err(invalid()),
    };

    if !input.0.is_empty() {
        return Err(invalid());
    }

    Ok(data)
}

/// Only standalone documents (with source and without response sections) are consumer inputs.
pub fn decode(bytes: &[u8]) -> Result<Document> {
    if bytes.len() > MAX_INPUT {
        return Err(Error::limit("input_bytes"));
    }

    let mut input = Reader(bytes);
    let header = input.take(HEADER)?;

    if &header[..4] != MAGIC || word(header, 12) != 0 || word(header, 20) != 0 {
        return Err(invalid());
    }

    let limits = ValidationLimits::default();
    let count = word(header, 4);

    if count > limits.nodes {
        return Err(Error::limit("nodes"));
    }

    let records = input.take(count * RECORD)?;
    let payloads = input.take(word(header, 8))?;
    let source = std::str::from_utf8(input.take(word(header, 16))?).map_err(|_| invalid())?;

    if source.len() > limits.source_bytes {
        return Err(Error::limit("source_bytes"));
    }

    if !input.0.is_empty() || (count == 0 && !payloads.is_empty()) {
        return Err(invalid());
    }

    let mut roots = Vec::new();
    let mut stack: Vec<(u16, usize, MutableNode)> = Vec::new();
    let mut offset = 0;
    let mut total = 0usize;

    for (i, record) in records.as_chunks::<RECORD>().0.iter().enumerate() {
        let parent = stack.last().map_or(ROOT, |p| p.0);
        let end = short(record, 4) as usize;

        if short(record, 2) != parent
            || end <= i
            || end > stack.last().map_or(count, |p| p.1)
            || word(record, 16) != offset
        {
            return Err(invalid());
        }

        if stack.len() >= limits.depth {
            return Err(Error::limit("depth"));
        }

        let span = Span {
            start: word(record, 8),
            end: word(record, 12),
        };

        let next = if i + 1 == count {
            payloads.len()
        } else {
            word(records, (i + 1) * RECORD + 16)
        };

        let data = payload(
            record,
            source,
            span,
            payloads.get(offset..next).ok_or_else(invalid)?,
        )?;

        offset = next;
        total = total
            .checked_add(data.payload_bytes())
            .filter(|n| *n <= limits.payload_bytes)
            .ok_or_else(|| Error::limit("payload_bytes"))?;

        stack.push((i as u16, end, MutableNode::leaf(span, data)));

        while stack.last().is_some_and(|p| p.1 == i + 1) {
            let (_, _, node) = stack.pop().unwrap();

            if let Some((_, _, parent)) = stack.last_mut() {
                parent.children.push(node);
            } else {
                roots.push(node);
            }
        }
    }

    MutableDocument {
        source: source.to_owned(),
        children: roots,
    }
    .finish()
    .map_err(|e| Error::validation(&e))
}

#[cfg(test)]
mod tests {
    use super::*;
    use traq_markdown_grammar::presets;

    #[test]
    fn rejects_truncation_and_inconsistent_topology() {
        let doc = presets::traq::v1::parser()
            .parse("**日😀** :stamp:")
            .unwrap();
        let bytes = encode(&doc, None, &[], true).unwrap();
        assert_eq!(decode(&bytes).unwrap(), doc);

        for length in 0..bytes.len() {
            assert!(decode(&bytes[..length]).is_err());
        }

        for at in [
            0,
            4,
            8,
            12,
            16,
            20,
            HEADER,
            HEADER + 2,
            HEADER + 4,
            HEADER + 6,
            HEADER + 8,
            HEADER + 12,
            HEADER + 16,
            HEADER + RECORD + 2,
        ] {
            let mut broken = bytes.clone();
            broken[at] ^= 0xff;
            assert!(decode(&broken).is_err(), "offset {at}");
        }

        let mut trailing = bytes;
        trailing.push(0);
        assert!(decode(&trailing).is_err());
    }

    #[test]
    fn response_sections_cannot_be_submitted_as_a_document() {
        let parsed = presets::traq::v1::parser()
            .parse_with_syntax("**a**")
            .unwrap();
        let doc = &parsed.document;
        let syntax = parsed.syntax;

        assert!(decode(&encode(doc, None, &[], false).unwrap()).is_err());
        assert!(decode(&encode(doc, None, b"[]", true).unwrap()).is_err());
        assert!(decode(&encode(doc, Some(&syntax), &[], true).unwrap()).is_err());
    }
}
