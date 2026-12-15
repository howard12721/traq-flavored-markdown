use crate::{CodecLimits, Error, ErrorKind, Result, fields::Fields};

use markdown_ast::{AnyPayload, Document, NodeData};
use markdown_definitions::WireTypeKey;

use serde::{Deserialize, Serialize, de::DeserializeOwned};

use std::{any::TypeId, collections::HashMap};

#[derive(Debug, Clone)]
struct Entry {
    name: String,
    borrow: fn(&AnyPayload) -> Option<&dyn erased_serde::Serialize>,
    from_value: fn(serde_json::Value) -> serde_json::Result<AnyPayload>,
    decode: fn(Fields<'_>) -> serde_json::Result<AnyPayload>,
}

/// Reusable mapping between native payload types and generated wire keys.
#[derive(Debug, Default, Clone)]
pub struct Codec {
    entries: HashMap<TypeId, Entry>,
    names: HashMap<String, TypeId>,
}

impl Codec {
    pub fn new() -> Self {
        Self::default()
    }

    pub(crate) fn has_payload(&self, id: TypeId) -> bool {
        self.entries.contains_key(&id)
    }

    pub fn decode_payload(&self, name: &str, value: serde_json::Value) -> Result<AnyPayload> {
        let entry = self
            .names
            .get(name)
            .and_then(|id| self.entries.get(id))
            .ok_or_else(|| Error::new(ErrorKind::UnknownContract { name: name.into() }))?;

        Ok((entry.from_value)(value)?)
    }

    pub fn payload_for_encoding<'a>(
        &self,
        payload: &'a AnyPayload,
    ) -> Option<(&str, &'a dyn erased_serde::Serialize)> {
        let entry = self.entries.get(&payload.payload_type_id())?;
        Some((&entry.name, (entry.borrow)(payload)?))
    }

    /// Registration is atomic; duplicate types and names are rejected.
    pub fn register<T: NodeData + WireTypeKey + Serialize + DeserializeOwned>(
        &mut self,
    ) -> Result<()> {
        let name = T::wire_key();
        if name.is_empty() || name.chars().any(char::is_control) {
            return Err(Error::new(ErrorKind::InvalidContractKey {
                key: name,
                payload_type: std::any::type_name::<T>(),
            }));
        }

        let id = TypeId::of::<T>();
        if self.entries.contains_key(&id) || self.names.contains_key(&name) {
            return Err(Error::new(ErrorKind::DuplicateContract {
                key: name,
                payload_type: std::any::type_name::<T>(),
            }));
        }

        self.names.insert(name.clone(), id);

        self.entries.insert(
            id,
            Entry {
                name,
                borrow: |kind| kind.downcast_ref::<T>().map(|value| value as _),
                from_value: |data| serde_json::from_value::<T>(data).map(AnyPayload::new),
                decode: |fields| fields.deserialize_into::<T>().map(AnyPayload::new),
            },
        );

        Ok(())
    }

    pub fn register_alias<T: NodeData>(&mut self, alias: &str) -> Result<()> {
        let id = TypeId::of::<T>();
        let payload_type = std::any::type_name::<T>();
        if !self.entries.contains_key(&id) {
            return Err(Error::new(ErrorKind::UnregisteredPayload { payload_type }));
        }

        if alias.is_empty() || alias.chars().any(char::is_control) {
            return Err(Error::new(ErrorKind::InvalidContractKey {
                key: alias.into(),
                payload_type,
            }));
        }

        if self.names.contains_key(alias) {
            return Err(Error::new(ErrorKind::DuplicateContract {
                key: alias.into(),
                payload_type,
            }));
        }

        self.names.insert(alias.into(), id);
        Ok(())
    }

    pub fn encode(&self, document: &markdown_ast::Document) -> Result<Vec<u8>> {
        self.encode_with_limits(document, CodecLimits::default())
    }

    pub fn encode_with_limits(
        &self,
        document: &markdown_ast::Document,
        limits: CodecLimits,
    ) -> Result<Vec<u8>> {
        let mut output = Vec::new();
        self.encode_to_writer(document, &mut output, limits)?;
        Ok(output)
    }

    pub fn serialization_view<'a>(
        &self,
        document: &'a markdown_ast::Document,
        limits: markdown_ast::ValidationLimits,
    ) -> Result<crate::SerializableDocument<'_, 'a>> {
        crate::SerializableDocument::new(self, document, limits)
    }

    pub fn encode_to_writer(
        &self,
        document: &markdown_ast::Document,
        writer: impl std::io::Write,
        limits: CodecLimits,
    ) -> Result<()> {
        let document = self.serialization_view(document, limits.document)?;
        crate::write_json(writer, &document, limits.json_bytes)
    }

    pub fn decode(&self, json: &[u8]) -> Result<Document> {
        self.decode_with_limits(json, CodecLimits::default())
    }

    pub fn decode_with_limits(&self, json: &[u8], limits: CodecLimits) -> Result<Document> {
        crate::receive::decode(json, limits, &|name, mut fields| {
            let entry = self
                .names
                .get(name)
                .and_then(|id| self.entries.get(id))
                .ok_or_else(|| Error::new(ErrorKind::UnknownContract { name: name.into() }))?;

            let raw = fields.take("data")?;
            fields.end()?;
            Ok((entry.decode)(Deserialize::deserialize(raw)?)?)
        })
    }
}

impl PartialEq for Codec {
    fn eq(&self, other: &Self) -> bool {
        self.names == other.names
            && self.entries.iter().all(|(id, entry)| {
                other
                    .entries
                    .get(id)
                    .is_some_and(|other| entry.name == other.name)
            })
    }
}

impl Eq for Codec {}

impl std::hash::Hash for Codec {
    fn hash<H: std::hash::Hasher>(&self, state: &mut H) {
        let mut names: Vec<_> = self.names.iter().collect();
        names.sort_unstable();
        names.hash(state);

        let mut canonical: Vec<_> = self
            .entries
            .iter()
            .map(|(id, entry)| (id, &entry.name))
            .collect();
        canonical.sort_unstable();
        canonical.hash(state);
    }
}
