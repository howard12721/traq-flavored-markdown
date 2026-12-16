use super::{Reader, Result, Writer, invalid};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::sync::LazyLock;

pub static KINDS: LazyLock<Vec<(String, Layout)>> = LazyLock::new(|| {
    serde_json::from_str(crate::generated_layout::LAYOUT).expect("generated AST layout")
});

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Layout {
    String,
    Boolean,
    Uint,
    Float,
    Literal(String),
    Variants(Vec<String>),
    Nullable(Box<Self>),
    Array(Box<Self>),
    Object(Vec<(String, Self)>),
    Choice(Vec<Self>),
}

impl Layout {
    fn tag(&self) -> Option<&str> {
        let Self::Object(fields) = self else {
            return None;
        };

        fields.iter().find_map(|(name, layout)| match layout {
            Self::Literal(value) if name == "type" => Some(value.as_str()),
            _ => None,
        })
    }

    pub(super) fn empty(&self) -> bool {
        matches!(self, Self::Object(fields) if fields.is_empty())
    }

    pub(super) fn write(&self, w: &mut Writer, v: &Value) -> Result<()> {
        match self {
            Self::String => w.string(v.as_str().ok_or_else(invalid)?)?,
            Self::Boolean => w.byte(u8::from(v.as_bool().ok_or_else(invalid)?))?,
            Self::Uint => w.var(
                v.as_u64()
                    .and_then(|n| u32::try_from(n).ok())
                    .ok_or_else(invalid)?,
            )?,
            Self::Float => w.bytes(&v.as_f64().ok_or_else(invalid)?.to_le_bytes())?,
            Self::Literal(text) if v.as_str() == Some(text) => (),
            Self::Literal(_) => return Err(invalid()),
            Self::Variants(items) => w.count(
                items
                    .iter()
                    .position(|item| v.as_str() == Some(item))
                    .ok_or_else(invalid)?,
            )?,
            Self::Nullable(inner) => {
                w.byte(u8::from(!v.is_null()))?;

                if !v.is_null() {
                    inner.write(w, v)?;
                }
            }
            Self::Array(item) => {
                let values = v.as_array().ok_or_else(invalid)?;
                w.count(values.len())?;

                for value in values {
                    item.write(w, value)?;
                }
            }
            Self::Object(fields) => {
                let data = v.as_object().ok_or_else(invalid)?;

                if data.len() != fields.len() {
                    return Err(invalid());
                }

                for (name, field) in fields {
                    field.write(w, data.get(name).ok_or_else(invalid)?)?;
                }
            }
            Self::Choice(items) => {
                let tag = v["type"].as_str().ok_or_else(invalid)?;
                let index = items
                    .iter()
                    .position(|item| item.tag() == Some(tag))
                    .ok_or_else(invalid)?;

                w.count(index)?;
                items[index].write(w, v)?;
            }
        }

        Ok(())
    }

    pub(super) fn read(&self, r: &mut Reader<'_>) -> Result<Value> {
        Ok(match self {
            Self::String => Value::String(r.string()?.to_owned()),
            Self::Boolean => Value::Bool(r.boolean()?),
            Self::Uint => r.var()?.into(),
            Self::Float => {
                let value = f64::from_le_bytes(r.take(8)?.try_into().unwrap());

                serde_json::Number::from_f64(value)
                    .ok_or_else(invalid)?
                    .into()
            }
            Self::Literal(text) => Value::String(text.clone()),
            Self::Variants(items) => {
                Value::String(items.get(r.var()? as usize).ok_or_else(invalid)?.clone())
            }
            Self::Nullable(inner) => {
                if r.boolean()? {
                    inner.read(r)?
                } else {
                    Value::Null
                }
            }
            Self::Array(item) => {
                let length = r.var()? as usize;

                if length > r.0.len() {
                    return Err(invalid());
                }

                let mut values = Vec::new();

                for _ in 0..length {
                    values.push(item.read(r)?);
                }

                Value::Array(values)
            }
            Self::Object(fields) => {
                let mut data = serde_json::Map::new();

                for (name, field) in fields {
                    data.insert(name.clone(), field.read(r)?);
                }

                Value::Object(data)
            }
            Self::Choice(items) => items.get(r.var()? as usize).ok_or_else(invalid)?.read(r)?,
        })
    }
}
