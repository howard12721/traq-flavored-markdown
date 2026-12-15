// Generated from the binary document contract. Do not edit.

pub const MAGIC: &[u8; 4] = b"TFMB";
pub(crate) const ROOT: u16 = 65535;
pub(crate) const EXTERNAL_SOURCE: usize = 4294967295;
pub(crate) const SOURCE_TEXT: u16 = 1;
pub(crate) const OPEN: u8 = 0;
pub(crate) const CLOSE: u8 = 1;
pub(crate) const PREFIX: u8 = 2;
pub(crate) const INFO: u8 = 3;
pub(crate) const SEPARATOR: u8 = 4;
pub(crate) const DEFINITION: u8 = 5;

pub(crate) mod header {
    use crate::binary::Field;
    pub(crate) const SIZE: usize = 24;
    pub(crate) const MAGIC: Field<4> = Field(0);
    pub(crate) const COUNT: Field<4> = Field(4);
    pub(crate) const PAYLOAD: Field<4> = Field(8);
    pub(crate) const SYNTAX: Field<4> = Field(12);
    pub(crate) const SOURCE: Field<4> = Field(16);
    pub(crate) const RESULTS: Field<4> = Field(20);
}

pub(crate) mod record {
    use crate::binary::Field;
    pub(crate) const SIZE: usize = 20;
    pub(crate) const KIND: Field<2> = Field(0);
    pub(crate) const PARENT: Field<2> = Field(2);
    pub(crate) const END: Field<2> = Field(4);
    pub(crate) const FLAGS: Field<2> = Field(6);
    pub(crate) const START_BYTE: Field<4> = Field(8);
    pub(crate) const END_BYTE: Field<4> = Field(12);
    pub(crate) const OFFSET: Field<4> = Field(16);
}
