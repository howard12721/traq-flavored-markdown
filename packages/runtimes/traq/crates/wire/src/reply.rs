use markdown_runtime_protocol::abi::{Error, ErrorCode};
use markdown_runtime_protocol::limits::MAX_OUTPUT;
use markdown_runtime_protocol::source_syntax::{ParsedSyntaxReply, SyntaxRecords};
use serde::{Serialize, ser::SerializeMap};

pub fn source(input: &[u8]) -> Result<&str, Error> {
    std::str::from_utf8(input).map_err(|invalid| {
        let mut error = Error::new(ErrorCode::InvalidUtf8, "input is not valid UTF-8");
        error.offset = Some(invalid.valid_up_to() as u32);
        error
    })
}

#[derive(Default)]
pub struct Output {
    bytes: Vec<u8>,
}

impl Output {
    pub const fn new() -> Self {
        Self { bytes: Vec::new() }
    }

    pub fn as_bytes(&self) -> &[u8] {
        &self.bytes
    }

    pub fn into_bytes(self) -> Vec<u8> {
        self.bytes
    }

    pub fn clear(&mut self) {
        self.bytes.clear();
    }

    pub fn reply_document(&mut self, result: Result<markdown_ast::Document, Error>) {
        match result {
            Ok(document) => {
                let view = crate::nodes::codec()
                    .serialization_view(&document, Default::default())
                    .map_err(Error::encoding);

                self.reply(&view);
            }
            Err(error) => {
                self.reply::<()>(&Err(error));
            }
        }
    }

    pub fn reply_with_syntax(
        &mut self,
        result: Result<(markdown_ast::Document, SyntaxRecords), Error>,
    ) {
        match result {
            Ok((document, syntax)) => {
                let reply = crate::nodes::codec()
                    .serialization_view(&document, Default::default())
                    .map_err(Error::encoding)
                    .map(|document| ParsedSyntaxReply { document, syntax });

                self.reply(&reply);
            }
            Err(error) => {
                self.reply::<()>(&Err(error));
            }
        }
    }

    pub fn reply<T: Serialize>(&mut self, result: &Result<T, Error>) -> bool {
        self.bytes.clear();

        match markdown_codec::write_json(&mut self.bytes, &Reply(result), MAX_OUTPUT) {
            Ok(()) => true,

            Err(error) => {
                self.bytes.clear();

                // The fallback has bounded, static text even for custom serializers.
                let error = if error.resource() == Some("json_bytes") {
                    Error::limit("output_bytes")
                } else {
                    Error::new(ErrorCode::InternalError, "response serialization failed")
                };

                let fallback = Err::<(), _>(error);

                if markdown_codec::write_json(&mut self.bytes, &Reply(&fallback), MAX_OUTPUT)
                    .is_err()
                {
                    self.bytes.clear();
                }

                false
            }
        }
    }

    pub(super) fn reply_with(
        &mut self,
        write_body: impl FnOnce(&mut ReplyWriter<'_>) -> Result<(), Error>,
    ) {
        self.bytes.clear();
        let mut writer = ReplyWriter(&mut self.bytes);
        let result = (|| {
            writer.fragment(br#"{"ok":"#)?;
            write_body(&mut writer)?;
            writer.fragment(b"}")
        })();

        if let Err(error) = result {
            self.reply::<()>(&Err(error));
        }
    }
}

pub(super) struct ReplyWriter<'a>(&'a mut Vec<u8>);

impl ReplyWriter<'_> {
    pub(super) fn fragment(&mut self, bytes: &'static [u8]) -> Result<(), Error> {
        if bytes.len() > self.remaining() {
            return Err(Error::limit("output_bytes"));
        }

        self.0.extend_from_slice(bytes);

        Ok(())
    }

    pub(super) fn value<T: Serialize + ?Sized>(&mut self, value: &T) -> Result<(), Error> {
        let remaining = self.remaining();
        markdown_codec::write_json(&mut self.0, value, remaining).map_err(Error::encoding)
    }

    fn remaining(&self) -> usize {
        MAX_OUTPUT - self.0.len()
    }
}

struct Reply<'a, T>(&'a Result<T, Error>);

impl<T: Serialize> Serialize for Reply<'_, T> {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let mut map = serializer.serialize_map(Some(1))?;

        match self.0 {
            Ok(value) => map.serialize_entry("ok", value)?,
            Err(error) => map.serialize_entry("error", error)?,
        }

        map.end()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn replies_have_one_typed_outcome_and_bounded_output() {
        let mut io = Output::default();

        assert!(io.reply(&Ok("text")));

        assert_eq!(
            serde_json::from_slice::<serde_json::Value>(&io.bytes).unwrap(),
            json!({"ok":"text"})
        );

        assert!(io.reply::<()>(&Err(Error::not_configured())));

        assert_eq!(
            serde_json::from_slice::<serde_json::Value>(&io.bytes).unwrap()["error"]["code"],
            "not_configured"
        );

        assert!(!io.reply(&Ok("x".repeat(MAX_OUTPUT))));
        let reply: serde_json::Value = serde_json::from_slice(&io.bytes).unwrap();

        assert_eq!(reply["error"]["resource"], "output_bytes");
        assert!(reply["error"]["message"].is_string());
        assert!(io.bytes.len() <= MAX_OUTPUT);
    }

    #[test]
    fn streamed_replies_include_the_envelope_in_the_budget_and_discard_partial_output() {
        let mut io = Output::default();
        let mut value = "x".repeat(MAX_OUTPUT - br#"{"ok":""}"#.len());

        io.reply_with(|writer| writer.value(&value));
        assert_eq!(io.bytes.len(), MAX_OUTPUT);
        assert_eq!(
            serde_json::from_slice::<serde_json::Value>(&io.bytes).unwrap()["ok"],
            value
        );

        value.push('x');
        io.reply_with(|writer| writer.value(&value));
        let reply: serde_json::Value = serde_json::from_slice(&io.bytes).unwrap();

        assert_eq!(reply["error"]["resource"], "output_bytes");

        io.reply_with(|writer| {
            writer.fragment(b"[")?;
            writer.value("first")?;
            Err(Error::request("invalid job"))
        });
        let reply: serde_json::Value = serde_json::from_slice(&io.bytes).unwrap();

        assert_eq!(reply["error"]["message"], "invalid job");
        assert!(reply.get("ok").is_none());
    }

    #[test]
    fn invalid_utf8_retains_its_byte_offset() {
        let error = source(&[b'a', 0xff]).unwrap_err();

        assert!(matches!(error.code, ErrorCode::InvalidUtf8));
        assert_eq!(error.offset, Some(1));
    }

    #[test]
    fn serialization_failures_are_not_reported_as_resource_limits() {
        struct Broken;

        impl Serialize for Broken {
            fn serialize<S: serde::Serializer>(&self, _: S) -> Result<S::Ok, S::Error> {
                Err(serde::ser::Error::custom("broken payload serializer"))
            }
        }

        let mut io = Output::default();

        assert!(!io.reply(&Ok(Broken)));
        let reply: serde_json::Value = serde_json::from_slice(&io.bytes).unwrap();

        assert_eq!(reply["error"]["code"], "internal_error");
        assert!(reply["error"].get("resource").is_none());
    }

    #[test]
    fn parsed_documents_reuse_the_validated_owner() {
        let parser = traq_markdown_grammar::presets::traq::v1::parser();
        let result = parser.parse("\u{feff}é\r\n\0😀").map_err(Error::from);
        let mut io = Output::default();
        io.reply_document(result);
        let reply: serde_json::Value = serde_json::from_slice(&io.bytes).unwrap();

        assert_eq!(reply["ok"]["source"], "\u{feff}é\r\n\0😀");
    }
}
