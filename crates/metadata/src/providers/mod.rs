use crate::raw::RawMetadata;

cfg_select! {
  feature = "json" => {
    mod json;
    pub use json::*;
  },
  feature = "binary" => {
    mod binary;
    pub use binary::*;
  },
}

pub trait MetadataProvider {
  type Error: std::error::Error;

  fn load(self) -> Result<RawMetadata, Self::Error>;
}
