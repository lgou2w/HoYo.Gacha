use std::borrow::Cow;
use std::collections::{BTreeMap, HashMap};
use std::fmt;
use std::fs::File;
use std::io::{BufReader, BufWriter, Read};
use std::path::{Path, PathBuf};
use std::str::FromStr;
use std::sync::LazyLock;

use hg_gamebiz::Uid;
use hg_metadata::{Item, Metadata};
use hg_url_scraper::GachaTypes::Hk4e;
use hg_url_scraper::helpers::{empty_string_number_into, string_number_into};
use hg_url_scraper::{GACHA_LOG_TIME_FORMAT, gacha_log_time_format};
use hg_url_scraper::{GachaType, gacha_log_default_count};
use regex::Regex;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::json;
use snafu::{OptionExt, ResultExt, Snafu, ensure};
use time::serde::rfc3339;
use time::{OffsetDateTime, PrimitiveDateTime, UtcOffset};

use crate::constants;
use crate::database::schemas::{AccountBusiness, ExportableAccountRow, GachaRecord, Properties};
use crate::error::{DetailedError, KIND, debug_detail, io_detail, iopath_detail};

pub trait ConversionWriter {
  type Error: DetailedError;

  fn write(
    &self,
    metadata: &dyn Metadata,
    records: Vec<GachaRecord>,
    output: impl AsRef<Path>,
  ) -> Result<PathBuf, Self::Error>;
}

pub trait ConversionReader {
  type Error: DetailedError;

  fn read(
    &self,
    metadata: &dyn Metadata,
    input: impl AsRef<Path>,
  ) -> Result<Vec<GachaRecord>, Self::Error>;

  fn read_from(
    &self,
    metadata: &dyn Metadata,
    input: impl Read,
  ) -> Result<Vec<GachaRecord>, Self::Error>;
}

// region: Generic types

#[derive(Copy, Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct UigfVersion {
  pub major: u16,
  pub minor: u16,
}

impl UigfVersion {
  pub const V1_0: Self = Self::new(1, 0);
  pub const V2_0: Self = Self::new(2, 0);
  pub const V2_1: Self = Self::new(2, 1);
  pub const V2_2: Self = Self::new(2, 2);
  pub const V2_3: Self = Self::new(2, 3);
  pub const V2_4: Self = Self::new(2, 4);
  pub const V3_0: Self = Self::new(3, 0);
  pub const V4_0: Self = Self::new(4, 0);
  pub const V4_1: Self = Self::new(4, 1);
  pub const V4_2: Self = Self::new(4, 2);

  #[inline]
  pub const fn new(major: u16, minor: u16) -> Self {
    Self { major, minor }
  }
}

impl fmt::Display for UigfVersion {
  fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
    write!(f, "v{}.{}", self.major, self.minor)
  }
}

impl FromStr for UigfVersion {
  type Err = ();

  fn from_str(s: &str) -> Result<Self, Self::Err> {
    static UIGF_VERSION_REGEX: LazyLock<Regex> =
      LazyLock::new(|| Regex::new(r"^v(?P<major>\d+)\.(?P<minor>\d+)$").unwrap());

    if let Some(captures) = UIGF_VERSION_REGEX.captures(s) {
      let major = captures["major"].parse().map_err(|_| ())?;
      let minor = captures["minor"].parse().map_err(|_| ())?;

      Ok(Self { major, minor })
    } else {
      Err(())
    }
  }
}

impl<'de> Deserialize<'de> for UigfVersion {
  fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
  where
    D: Deserializer<'de>,
  {
    let s = String::deserialize(deserializer)?;
    Self::from_str(&s).map_err(|_| serde::de::Error::custom("invalid uigf version"))
  }
}

impl Serialize for UigfVersion {
  fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
  where
    S: Serializer,
  {
    self.to_string().serialize(serializer)
  }
}

/*
 * Gacha type mapping between Official and UIGF
 * Only support: Genshin Impact
 */
static UIGF_GACHA_TYPE_MAPPINGS: LazyLock<HashMap<GachaType, GachaType>> = LazyLock::new(|| {
  HashMap::from_iter([
    (Hk4e::BEGINNER, Hk4e::BEGINNER),
    (Hk4e::PERMANENT, Hk4e::PERMANENT),
    (Hk4e::CHARACTER, Hk4e::CHARACTER),
    (Hk4e::CHARACTER2, Hk4e::CHARACTER), // Character2 -> Character
    (Hk4e::WEAPON, Hk4e::WEAPON),
    (Hk4e::CHRONICLED, Hk4e::CHRONICLED),
  ])
});

// endregion

// region: Uigf Error

#[derive(Debug, Snafu)]
#[snafu(module, context(suffix(false)))]
pub enum UigfError {
  #[snafu(display("Unsupported UIGF version: {actual} (Expected: {expected:?})"))]
  UnsupportedVersion {
    actual: UigfVersion,
    expected: &'static [UigfVersion],
  },

  #[snafu(display("Invalid {business:?} account uid: {value}"))]
  InvalidUid {
    business: AccountBusiness,
    value: u32,
  },

  #[snafu(display("Failed to mapping UIGF gacha type: {value} (Cursor: {cursor})"))]
  MappingGachaType { value: u32, cursor: usize },

  #[snafu(display("Missing metadata locale: {business:?}, lang: {lang}"))]
  MetadataLocale {
    business: AccountBusiness,
    lang: String,
  },

  #[snafu(display(
    "Missing metadata item: {business:?}, lang: {lang}, {field}: {value} (Cursor: {cursor})"
  ))]
  MetadataItem {
    business: AccountBusiness,
    lang: String,
    field: &'static str,
    value: String,
    cursor: usize,
  },

  #[snafu(display("Failed to create output '{}', cause: {source}", path.display()))]
  CreateOutput {
    path: PathBuf,
    source: std::io::Error,
  },

  #[snafu(display("Serialization json error: {source}"))]
  Serialize { source: serde_json::Error },

  #[snafu(display("Failed to open input '{}', cause: {source}", path.display()))]
  OpenInput {
    path: PathBuf,
    source: std::io::Error,
  },

  #[snafu(display("Failed to read input stream, cause: {source}"))]
  ReadInput { source: std::io::Error },

  #[snafu(display("Deserialization json error: {source}"))]
  Deserialize { source: serde_json::Error },

  #[snafu(display("Invalid UIGF version: {value}"))]
  InvalidVersion { value: String },

  #[snafu(display("Owner uid of the UIGF does not match: {actual} (Expected: {expected})"))]
  InconsistentUid { actual: u32, expected: u32 },

  #[snafu(display("Incorrect data. Missing required field: {path} (Cursor: {cursor})"))]
  RequiredField { path: &'static str, cursor: usize },

  #[snafu(display("Empty import selection"))]
  EmptySelection,

  #[snafu(display("No account information provided: {business:?}, uid: {uid}"))]
  VacantAccount { business: AccountBusiness, uid: u32 },
}

impl DetailedError for UigfError {
  fn name(&self) -> &'static str {
    stringify!(UigfError)
  }

  fn details(&self) -> Option<serde_json::Value> {
    Some(match self {
      Self::UnsupportedVersion { actual, expected } => json!({
        KIND: stringify!(UnsupportedVersion),
        "actual": actual,
        "expected": expected,
      }),
      Self::InvalidUid { business, value } => json!({
        KIND: stringify!(InvalidUid),
        "keyof": business.as_str(),
        "value": value,
      }),
      Self::MappingGachaType { value, cursor } => json!({
        KIND: stringify!(MappingGachaType),
        "value": value,
        "cursor": cursor,
      }),
      Self::MetadataLocale { business, lang } => json!({
        KIND: stringify!(MetadataLocale),
        "keyof": business.as_str(),
        "lang": lang,
      }),
      Self::MetadataItem {
        business,
        lang,
        field,
        value,
        cursor,
      } => json!({
        KIND: stringify!(MetadataItem),
        "keyof": business.as_str(),
        "lang": lang,
        "field": field,
        "value": value,
        "cursor": cursor,
      }),
      Self::CreateOutput { path, source } => iopath_detail(stringify!(CreateOutput), path, source),
      Self::Serialize { source } => debug_detail(stringify!(Serialize), source),
      Self::OpenInput { path, source } => iopath_detail(stringify!(OpenInput), path, source),
      Self::ReadInput { source } => io_detail(stringify!(ReadInput), source),
      Self::Deserialize { source } => debug_detail(stringify!(Deserialize), source),
      Self::InvalidVersion { value } => json!({
        KIND: stringify!(InvalidVersion),
        "value": value,
      }),
      Self::InconsistentUid { actual, expected } => json!({
        KIND: stringify!(InconsistentUid),
        "actual": actual,
        "expected": expected,
      }),
      Self::RequiredField { path, cursor } => json!({
        KIND: stringify!(RequiredField),
        "path": path,
        "cursor": cursor,
      }),
      Self::EmptySelection => json!({
        KIND: stringify!(EmptySelection),
      }),
      Self::VacantAccount { business, uid } => json!({
        KIND: stringify!(VacantAccount),
        "keyof": business.as_str(),
        "uid": uid,
      }),
    })
  }
}

// endregion

// region: Classic UIGF

// Classic UIGF (.json)
// Only business: Genshin Impact
// Only support: v2.0, v2.1, v2.2, v2.3, v2.4, v3.0
// https://uigf.org/zh/standards/uigf-legacy-v3.0.html

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct ClassicUigf<'a> {
  #[serde(borrow)]
  pub info: ClassicUigfInfo<'a>,
  pub list: Vec<ClassicUigfItem<'a>>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct ClassicUigfInfo<'a> {
  #[serde(with = "string_number_into")]
  pub uid: u32,
  pub lang: Option<Cow<'a, str>>,
  pub export_time: Option<Cow<'a, str>>,
  pub export_timestamp: Option<u64>,
  pub export_app: Option<Cow<'a, str>>,
  pub export_app_version: Option<Cow<'a, str>>,
  pub uigf_version: Cow<'a, str>,
  /// UIGF v2.4: required.
  pub region_time_zone: Option<i8>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct ClassicUigfItem<'a> {
  pub id: Cow<'a, str>,
  #[serde(with = "string_number_into::option", default = "Option::default")]
  pub uid: Option<u32>,
  #[serde(with = "string_number_into")]
  pub gacha_type: u32,
  #[serde(with = "string_number_into::option", default = "Option::default")]
  pub count: Option<u32>,
  #[serde(with = "gacha_log_time_format")]
  pub time: PrimitiveDateTime,
  /// UIGF v2.2: required.
  /// UIGF v2.3: nullable.
  pub name: Option<Cow<'a, str>>,
  pub lang: Option<Cow<'a, str>>,
  /// UIGF v2.2: is null or empty string.
  /// UIGF v2.3: required.
  #[serde(with = "empty_string_number_into", default = "Option::default")]
  pub item_id: Option<u32>,
  /// UIGF v2.2: required.
  /// UIGF v2.3: nullable.
  pub item_type: Option<Cow<'a, str>>,
  #[serde(with = "string_number_into::option", default = "Option::default")]
  pub rank_type: Option<u32>,
  #[serde(with = "string_number_into")]
  pub uigf_gacha_type: u32,
}

impl ClassicUigf<'_> {
  // Classic UIGF Gacha Records only support: 'Genshin Impact'
  // Supported version: v2.0, v2.1, v2.2, v2.3, v2.4, v3.0
  pub const BUSINESS: AccountBusiness = AccountBusiness::GenshinImpact;
  pub const SUPPORTED_VERSIONS: [UigfVersion; 6] = [
    UigfVersion::V2_0,
    UigfVersion::V2_1,
    UigfVersion::V2_2,
    UigfVersion::V2_3,
    UigfVersion::V2_4,
    UigfVersion::V3_0,
  ];
}

// Writer

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClassicUigfWriter {
  pub uigf_version: UigfVersion,
  pub uid: u32,
  pub lang: String,
  #[serde(with = "rfc3339")]
  pub export_time: OffsetDateTime,
  pub pretty: Option<bool>,
}

impl ConversionWriter for ClassicUigfWriter {
  type Error = UigfError;

  fn write(
    &self,
    metadata: &dyn Metadata,
    records: Vec<GachaRecord>,
    output: impl AsRef<Path>,
  ) -> Result<PathBuf, Self::Error> {
    // HACK: Please ensure that the records passed are ordered
    // and that the `business`, `uid`, and `records` match the current struct.
    // This method does not validate this data!
    //
    // records[].business == ClassicUigf::BUSINESS
    // records[].uid == self.uid

    ensure!(
      ClassicUigf::SUPPORTED_VERSIONS.contains(&self.uigf_version),
      uigf_error::UnsupportedVersion {
        actual: self.uigf_version,
        expected: &ClassicUigf::SUPPORTED_VERSIONS[..],
      }
    );

    let uid = Uid::parse(ClassicUigf::BUSINESS.as_game(), self.uid).with_context(|| {
      uigf_error::InvalidUid {
        business: ClassicUigf::BUSINESS,
        value: self.uid,
      }
    })?;

    let export_time_str = self.export_time.format(GACHA_LOG_TIME_FORMAT).unwrap(); // SAFETY
    let uigf_version_str = self.uigf_version.to_string();
    let mut list: Vec<ClassicUigfItem<'_>> = Vec::with_capacity(records.len());

    for (index, record) in records.iter().enumerate() {
      debug_assert_eq!(record.business, ClassicUigf::BUSINESS);
      debug_assert_eq!(record.uid, uid.value());

      let cursor = index + 1;
      let time = record.time_to_primitive();
      let uigf_gacha_type = *UIGF_GACHA_TYPE_MAPPINGS.get(&record.gacha_type).context(
        uigf_error::MappingGachaType {
          value: record.gacha_type,
          cursor,
        },
      )?;

      let GachaRecord {
        id,
        gacha_type,
        rank_type,
        count,
        lang: record_lang,
        item_name,
        item_type,
        item_id,
        ..
      } = record;

      let (resolved_name, resolved_type) = if record_lang.as_str() != self.lang.as_str() {
        let item = metadata
          .locale(ClassicUigf::BUSINESS.into(), &self.lang)
          .and_then(|locale| locale.item(*item_id))
          .with_context(|| uigf_error::MetadataItem {
            business: ClassicUigf::BUSINESS,
            lang: self.lang.clone(),
            field: "item_id",
            value: item_id.to_string(),
            cursor,
          })?;

        (item.item_name, item.category_name)
      } else {
        (item_name.as_str(), item_type.as_str())
      };

      list.push(ClassicUigfItem {
        id: Cow::Borrowed(id),
        uid: Some(uid.value()),
        gacha_type: *gacha_type,
        count: Some(*count),
        time,
        name: Some(Cow::Borrowed(resolved_name)),
        lang: Some(Cow::Borrowed(&self.lang)),
        item_id: Some(*item_id),
        item_type: Some(Cow::Borrowed(resolved_type)),
        rank_type: Some(*rank_type),
        uigf_gacha_type,
      })
    }

    let uigf = ClassicUigf {
      info: ClassicUigfInfo {
        uid: uid.value(),
        lang: Some(Cow::Borrowed(&self.lang)),
        export_time: Some(Cow::Borrowed(&export_time_str)),
        export_timestamp: Some(self.export_time.unix_timestamp() as _),
        export_app: Some(Cow::Borrowed(constants::ID)),
        export_app_version: Some(Cow::Borrowed(constants::VERSION_WITH_PREFIX)),
        uigf_version: Cow::Borrowed(&uigf_version_str),
        region_time_zone: Some(uid.gamebiz().timezone().whole_hours()),
      },
      list,
    };

    let output: PathBuf = format!("{}.json", output.as_ref().display()).into();
    let output_file = File::create(&output).with_context(|_| uigf_error::CreateOutput {
      path: output.clone(),
    })?;

    let writer = BufWriter::new(output_file);
    if self.pretty == Some(true) {
      serde_json::to_writer_pretty(writer, &uigf)
    } else {
      serde_json::to_writer(writer, &uigf)
    }
    .context(uigf_error::Serialize)?;

    Ok(output)
  }
}

// Reader

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClassicUigfReader {
  pub uid: u32,
  pub lang: String,
}

impl ConversionReader for ClassicUigfReader {
  type Error = UigfError;

  fn read(
    &self,
    metadata: &dyn Metadata,
    input: impl AsRef<Path>,
  ) -> Result<Vec<GachaRecord>, Self::Error> {
    let file = File::open(&input).with_context(|_| uigf_error::OpenInput {
      path: input.as_ref().to_path_buf(),
    })?;

    self.read_from(metadata, BufReader::new(file))
  }

  fn read_from(
    &self,
    metadata: &dyn Metadata,
    mut input: impl Read,
  ) -> Result<Vec<GachaRecord>, Self::Error> {
    let mut bytes = Vec::new();
    input
      .read_to_end(&mut bytes)
      .context(uigf_error::ReadInput)?;

    let uigf: ClassicUigf = serde_json::from_slice(&bytes).context(uigf_error::Deserialize)?;
    let uigf_version = UigfVersion::from_str(&uigf.info.uigf_version).map_err(|_| {
      uigf_error::InvalidVersion {
        value: uigf.info.uigf_version.into_owned(),
      }
      .build()
    })?;

    ensure!(
      ClassicUigf::SUPPORTED_VERSIONS.contains(&uigf_version),
      uigf_error::UnsupportedVersion {
        actual: uigf_version,
        expected: &ClassicUigf::SUPPORTED_VERSIONS[..]
      }
    );

    let uid = Uid::parse(ClassicUigf::BUSINESS.as_game(), self.uid).with_context(|| {
      uigf_error::InvalidUid {
        business: ClassicUigf::BUSINESS,
        value: self.uid,
      }
    })?;

    ensure!(
      uigf.info.uid == uid.value(),
      uigf_error::InconsistentUid {
        actual: uigf.info.uid,
        expected: uid.value(),
      }
    );

    let is_v2_0_to_v2_2 = (UigfVersion::V2_0..=UigfVersion::V2_2).contains(&uigf_version);
    let is_v2_3_and_higher = uigf_version >= UigfVersion::V2_3;
    let is_v2_4_and_higher = uigf_version >= UigfVersion::V2_4;

    // Required: uigf.info.region_time_zone
    if is_v2_4_and_higher {
      ensure!(
        uigf.info.region_time_zone.is_some(),
        uigf_error::RequiredField {
          path: "uigf.info.region_time_zone",
          cursor: 0_usize,
        }
      );
    }

    let server_timezone = uid.gamebiz().timezone();
    let target_timezone = uigf
      .info
      .region_time_zone
      .and_then(|hours| UtcOffset::from_hms(hours, 0, 0).ok())
      .unwrap_or(server_timezone);

    // Convert
    let mut records = Vec::with_capacity(uigf.list.len());
    for (index, item) in uigf.list.into_iter().enumerate() {
      let cursor = index + 1;

      if let Some(actual) = item.uid
        && actual != uid.value()
      {
        uigf_error::InconsistentUid {
          actual,
          expected: uid.value(),
        }
        .fail()?
      }

      enum Lookup<'a> {
        Name(&'a Cow<'a, str>),
        Id(u32),
      }

      let lookup = if is_v2_0_to_v2_2 {
        let Some(name) = &item.name else {
          uigf_error::RequiredField {
            path: "uigf.list[].name",
            cursor,
          }
          .fail()?
        };

        ensure!(
          item.item_type.is_some(),
          uigf_error::RequiredField {
            path: "uigf.list[].item_type",
            cursor,
          }
        );

        Lookup::Name(name)
      } else if is_v2_3_and_higher {
        let Some(id) = item.item_id else {
          uigf_error::RequiredField {
            path: "uigf.list[].item_id",
            cursor,
          }
          .fail()?
        };

        Lookup::Id(id)
      } else {
        // HACK: <!!!> uigf_version ∈ ClassicUigf::SUPPORTED_VERSIONS
        unreachable!();
      };

      let lang = item
        .lang
        .as_deref()
        .or(uigf.info.lang.as_deref())
        .unwrap_or(&self.lang);

      let locale = metadata
        .locale(ClassicUigf::BUSINESS.into(), lang)
        .with_context(|| uigf_error::MetadataLocale {
          business: ClassicUigf::BUSINESS,
          lang,
        })?;

      let metadata_item = match lookup {
        Lookup::Name(name) => {
          locale
            .item_by_name(name)
            .with_context(|| uigf_error::MetadataItem {
              business: ClassicUigf::BUSINESS,
              lang: lang.to_owned(),
              field: "name",
              value: name.clone().into_owned(),
              cursor,
            })?
        }
        Lookup::Id(item_id) => locale
          .item(item_id)
          .with_context(|| uigf_error::MetadataItem {
            business: ClassicUigf::BUSINESS,
            lang: lang.to_owned(),
            field: "item_id",
            value: item_id.to_string(),
            cursor,
          })?,
      };

      records.push(GachaRecord {
        business: ClassicUigf::BUSINESS,
        uid: uid.value(),
        id: item.id.to_string(),
        gacha_type: item.gacha_type,
        gacha_id: None,
        rank_type: item.rank_type.unwrap_or(metadata_item.rank_type as u32),
        count: item.count.unwrap_or(gacha_log_default_count()),
        time: item
          .time
          .assume_offset(target_timezone)
          .to_offset(server_timezone),
        lang: lang.to_string(),
        item_name: match lookup {
          Lookup::Name(name) => name.clone().into_owned(),
          Lookup::Id(_) => item
            .name
            .as_deref()
            .unwrap_or(metadata_item.item_name)
            .to_string(),
        },
        item_type: item
          .item_type
          .unwrap_or(Cow::Borrowed(metadata_item.category_name))
          .to_string(),
        item_id: item.item_id.unwrap_or(metadata_item.item_id),
        properties: None,
      })
    }

    Ok(records)
  }
}

// endregion

// region: Classic SRGF

// Classic SRGF (.json)
// Support: v1.0
// https://uigf.org/zh/standards/srgf.html

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct ClassicSrgf<'a> {
  #[serde(borrow)]
  pub info: ClassicSrgfInfo<'a>,
  pub list: Vec<ClassicSrgfItem<'a>>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct ClassicSrgfInfo<'a> {
  #[serde(with = "string_number_into")]
  pub uid: u32,
  pub lang: Cow<'a, str>,
  pub export_timestamp: Option<u64>,
  pub export_app: Option<Cow<'a, str>>,
  pub export_app_version: Option<Cow<'a, str>>,
  pub srgf_version: Cow<'a, str>,
  pub region_time_zone: i8,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct ClassicSrgfItem<'a> {
  pub id: Cow<'a, str>,
  #[serde(with = "string_number_into::option", default = "Option::default")]
  pub uid: Option<u32>,
  #[serde(with = "string_number_into")]
  pub gacha_id: u32,
  #[serde(with = "string_number_into")]
  pub gacha_type: u32,
  #[serde(with = "string_number_into::option", default = "Option::default")]
  pub count: Option<u32>,
  #[serde(with = "gacha_log_time_format")]
  pub time: PrimitiveDateTime,
  pub name: Option<Cow<'a, str>>,
  pub lang: Option<Cow<'a, str>>,
  #[serde(with = "string_number_into")]
  pub item_id: u32,
  pub item_type: Option<Cow<'a, str>>,
  #[serde(with = "string_number_into::option", default = "Option::default")]
  pub rank_type: Option<u32>,
}

impl ClassicSrgf<'_> {
  // Classic SRGF Gacha Records only support: 'Honkai: Star Rail'
  // Supported version: v1.0
  pub const BUSINESS: AccountBusiness = AccountBusiness::HonkaiStarRail;
  pub const SUPPORTED_VERSIONS: [UigfVersion; 1] = [UigfVersion::V1_0];
}

// Writer

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClassicSrgfWriter {
  pub srgf_version: UigfVersion,
  pub uid: u32,
  pub lang: String,
  #[serde(with = "rfc3339")]
  pub export_time: OffsetDateTime,
  pub pretty: Option<bool>,
}

impl ConversionWriter for ClassicSrgfWriter {
  type Error = UigfError;

  fn write(
    &self,
    metadata: &dyn Metadata,
    records: Vec<GachaRecord>,
    output: impl AsRef<Path>,
  ) -> Result<PathBuf, Self::Error> {
    // HACK: Please ensure that the records passed are ordered
    // and that the `business`, `uid`, and `records` match the current struct.
    // This method does not validate this data!
    //
    // records[].business == ClassicSrgf::BUSINESS
    // records[].uid == self.uid

    ensure!(
      ClassicSrgf::SUPPORTED_VERSIONS.contains(&self.srgf_version),
      uigf_error::UnsupportedVersion {
        actual: self.srgf_version,
        expected: &ClassicSrgf::SUPPORTED_VERSIONS[..],
      }
    );

    let uid = Uid::parse(ClassicSrgf::BUSINESS.as_game(), self.uid).with_context(|| {
      uigf_error::InvalidUid {
        business: ClassicSrgf::BUSINESS,
        value: self.uid,
      }
    })?;

    let export_timestamp = self.export_time.unix_timestamp() as u64;
    let srgf_version_str = self.srgf_version.to_string();
    let mut list: Vec<ClassicSrgfItem<'_>> = Vec::with_capacity(records.len());

    for (index, record) in records.iter().enumerate() {
      debug_assert_eq!(record.business, ClassicSrgf::BUSINESS);
      debug_assert_eq!(record.uid, uid.value());

      let cursor = index + 1;
      let time = record.time_to_primitive();

      // HACK: In 'Honkai: Star Rail' business,
      //   the gacha_id value of the Record must exist.
      //   Unless the user manually modifies the database record
      let gacha_id = *record
        .gacha_id
        .as_ref()
        .with_context(|| uigf_error::RequiredField {
          path: "records[].gacha_id",
          cursor,
        })?;

      let GachaRecord {
        id,
        gacha_type,
        rank_type,
        count,
        lang: record_lang,
        item_name,
        item_type,
        item_id,
        ..
      } = record;

      let (resolved_name, resolved_type) = if record_lang.as_str() != self.lang.as_str() {
        let item = metadata
          .locale(ClassicSrgf::BUSINESS.into(), &self.lang)
          .and_then(|locale| locale.item(*item_id))
          .with_context(|| uigf_error::MetadataItem {
            business: ClassicSrgf::BUSINESS,
            lang: self.lang.clone(),
            field: "item_id",
            value: item_id.to_string(),
            cursor,
          })?;

        (item.item_name, item.category_name)
      } else {
        (item_name.as_str(), item_type.as_str())
      };

      list.push(ClassicSrgfItem {
        id: Cow::Borrowed(id),
        uid: Some(uid.value()),
        gacha_id,
        gacha_type: *gacha_type,
        count: Some(*count),
        time,
        name: Some(Cow::Borrowed(resolved_name)),
        lang: Some(Cow::Borrowed(&self.lang)),
        item_id: *item_id,
        item_type: Some(Cow::Borrowed(resolved_type)),
        rank_type: Some(*rank_type),
      })
    }

    let srgf = ClassicSrgf {
      info: ClassicSrgfInfo {
        uid: uid.value(),
        lang: Cow::Borrowed(&self.lang),
        export_timestamp: Some(export_timestamp),
        export_app: Some(Cow::Borrowed(constants::ID)),
        export_app_version: Some(Cow::Borrowed(constants::VERSION_WITH_PREFIX)),
        srgf_version: Cow::Borrowed(&srgf_version_str),
        region_time_zone: uid.gamebiz().timezone().whole_hours(),
      },
      list,
    };

    let output: PathBuf = format!("{}.json", output.as_ref().display()).into();
    let output_file = File::create(&output).with_context(|_| uigf_error::CreateOutput {
      path: output.clone(),
    })?;

    let writer = BufWriter::new(output_file);
    if self.pretty == Some(true) {
      serde_json::to_writer_pretty(writer, &srgf)
    } else {
      serde_json::to_writer(writer, &srgf)
    }
    .context(uigf_error::Serialize)?;

    Ok(output)
  }
}

// Reader

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClassicSrgfReader {
  pub uid: u32,
}

impl ConversionReader for ClassicSrgfReader {
  type Error = UigfError;

  fn read(
    &self,
    metadata: &dyn Metadata,
    input: impl AsRef<Path>,
  ) -> Result<Vec<GachaRecord>, Self::Error> {
    let file = File::open(&input).with_context(|_| uigf_error::OpenInput {
      path: input.as_ref().to_path_buf(),
    })?;

    self.read_from(metadata, BufReader::new(file))
  }

  fn read_from(
    &self,
    metadata: &dyn Metadata,
    mut input: impl Read,
  ) -> Result<Vec<GachaRecord>, Self::Error> {
    let mut bytes = Vec::new();
    input
      .read_to_end(&mut bytes)
      .context(uigf_error::ReadInput)?;

    let srgf: ClassicSrgf = serde_json::from_slice(&bytes).context(uigf_error::Deserialize)?;
    let srgf_version = UigfVersion::from_str(&srgf.info.srgf_version).map_err(|_| {
      uigf_error::InvalidVersion {
        value: srgf.info.srgf_version.into_owned(),
      }
      .build()
    })?;

    ensure!(
      ClassicSrgf::SUPPORTED_VERSIONS.contains(&srgf_version),
      uigf_error::UnsupportedVersion {
        actual: srgf_version,
        expected: &ClassicSrgf::SUPPORTED_VERSIONS[..]
      }
    );

    let uid = Uid::parse(ClassicSrgf::BUSINESS.as_game(), self.uid).with_context(|| {
      uigf_error::InvalidUid {
        business: ClassicSrgf::BUSINESS,
        value: self.uid,
      }
    })?;

    ensure!(
      srgf.info.uid == uid.value(),
      uigf_error::InconsistentUid {
        actual: srgf.info.uid,
        expected: uid.value(),
      }
    );

    let server_timezone = uid.gamebiz().timezone();
    let target_timezone =
      UtcOffset::from_hms(srgf.info.region_time_zone, 0, 0).unwrap_or(server_timezone);

    let mut records = Vec::with_capacity(srgf.list.len());
    for (index, item) in srgf.list.into_iter().enumerate() {
      let cursor = index + 1;

      if let Some(actual) = item.uid
        && actual != uid.value()
      {
        uigf_error::InconsistentUid {
          actual,
          expected: uid.value(),
        }
        .fail()?
      }

      let lang = item.lang.as_deref().unwrap_or(&srgf.info.lang);
      let locale = metadata
        .locale(ClassicSrgf::BUSINESS.into(), lang)
        .with_context(|| uigf_error::MetadataLocale {
          business: ClassicSrgf::BUSINESS,
          lang: lang.to_owned(),
        })?;

      let metadata_item = locale
        .item(item.item_id)
        .with_context(|| uigf_error::MetadataItem {
          business: ClassicSrgf::BUSINESS,
          lang: lang.to_owned(),
          field: "item_id",
          value: item.item_id.to_string(),
          cursor,
        })?;

      records.push(GachaRecord {
        business: ClassicSrgf::BUSINESS,
        uid: uid.value(),
        id: item.id.into_owned(),
        gacha_type: item.gacha_type,
        gacha_id: Some(item.gacha_id),
        rank_type: item.rank_type.unwrap_or(metadata_item.rank_type as u32),
        count: item.count.unwrap_or(gacha_log_default_count()),
        time: item
          .time
          .assume_offset(target_timezone)
          .to_offset(server_timezone),
        lang: lang.to_owned(),
        item_name: item
          .name
          .unwrap_or(Cow::Borrowed(metadata_item.item_name))
          .into_owned(),
        item_type: item
          .item_type
          .unwrap_or(Cow::Borrowed(metadata_item.category_name))
          .into_owned(),
        item_id: item.item_id,
        properties: None,
      })
    }

    Ok(records)
  }
}

// endregion

// region: UIGF v4

// UIGF (.json)
// Support: v4.0, v4.1, v4.2
// https://uigf.org/zh/standards/uigf.html

// Deserialize helper for string or integer u64
fn string_or_integer_de<'de, D, T>(de: D) -> Result<T, D::Error>
where
  D: Deserializer<'de>,
  T: TryFrom<u64>,
  T::Error: fmt::Display,
{
  #[derive(Deserialize)]
  #[serde(untagged)]
  enum StringOrInteger<'a> {
    String(Cow<'a, str>),
    Integer(u64),
  }

  match StringOrInteger::deserialize(de)? {
    StringOrInteger::Integer(num) => T::try_from(num).map_err(serde::de::Error::custom),
    StringOrInteger::String(str) => {
      let num = str.parse::<u64>().map_err(serde::de::Error::custom)?;
      T::try_from(num).map_err(serde::de::Error::custom)
    }
  }
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Uigf<'a> {
  #[serde(borrow)]
  pub info: UigfInfo<'a>,
  #[serde(default = "Option::default", skip_serializing_if = "Option::is_none")]
  pub hk4e: Option<Vec<UigfProject<'a, UigfHk4eItem<'a>>>>,
  #[serde(default = "Option::default", skip_serializing_if = "Option::is_none")]
  pub hkrpg: Option<Vec<UigfProject<'a, UigfHkrpgItem<'a>>>>,
  #[serde(default = "Option::default", skip_serializing_if = "Option::is_none")]
  pub nap: Option<Vec<UigfProject<'a, UigfNapItem<'a>>>>,
  #[serde(default = "Option::default", skip_serializing_if = "Option::is_none")]
  pub hk4e_ugc: Option<Vec<UigfProject<'a, UigfHk4eBeyondItem<'a>>>>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct UigfInfo<'a> {
  #[serde(deserialize_with = "string_or_integer_de")]
  pub export_timestamp: u64,
  pub export_app: Cow<'a, str>,
  pub export_app_version: Cow<'a, str>,
  pub version: Cow<'a, str>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct UigfProject<'a, Item> {
  #[serde(deserialize_with = "string_or_integer_de")]
  pub uid: u32,
  pub timezone: i8,
  #[serde(default = "Option::default", skip_serializing_if = "Option::is_none")]
  pub lang: Option<Cow<'a, str>>,
  pub list: Vec<Item>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct UigfHk4eItem<'a> {
  #[serde(with = "string_number_into")]
  pub uigf_gacha_type: u32,
  #[serde(with = "string_number_into")]
  pub gacha_type: u32,
  #[serde(with = "string_number_into")]
  pub item_id: u32,
  #[serde(
    with = "string_number_into::option",
    default = "Option::default",
    skip_serializing_if = "Option::is_none"
  )]
  pub count: Option<u32>,
  #[serde(with = "gacha_log_time_format")]
  pub time: PrimitiveDateTime,
  #[serde(default = "Option::default", skip_serializing_if = "Option::is_none")]
  pub name: Option<Cow<'a, str>>,
  #[serde(default = "Option::default", skip_serializing_if = "Option::is_none")]
  pub item_type: Option<Cow<'a, str>>,
  #[serde(
    with = "string_number_into::option",
    default = "Option::default",
    skip_serializing_if = "Option::is_none"
  )]
  pub rank_type: Option<u32>,
  pub id: Cow<'a, str>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct UigfHkrpgItem<'a> {
  #[serde(with = "string_number_into")]
  pub gacha_id: u32,
  #[serde(with = "string_number_into")]
  pub gacha_type: u32,
  #[serde(with = "string_number_into")]
  pub item_id: u32,
  #[serde(
    with = "string_number_into::option",
    default = "Option::default",
    skip_serializing_if = "Option::is_none"
  )]
  pub count: Option<u32>,
  #[serde(with = "gacha_log_time_format")]
  pub time: PrimitiveDateTime,
  #[serde(default = "Option::default", skip_serializing_if = "Option::is_none")]
  pub name: Option<Cow<'a, str>>,
  #[serde(default = "Option::default", skip_serializing_if = "Option::is_none")]
  pub item_type: Option<Cow<'a, str>>,
  #[serde(
    with = "string_number_into::option",
    default = "Option::default",
    skip_serializing_if = "Option::is_none"
  )]
  pub rank_type: Option<u32>,
  pub id: Cow<'a, str>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct UigfNapItem<'a> {
  #[serde(
    with = "string_number_into::option",
    default = "Option::default",
    skip_serializing_if = "Option::is_none"
  )]
  pub gacha_id: Option<u32>,
  #[serde(with = "string_number_into")]
  pub gacha_type: u32,
  #[serde(with = "string_number_into")]
  pub item_id: u32,
  #[serde(
    with = "string_number_into::option",
    default = "Option::default",
    skip_serializing_if = "Option::is_none"
  )]
  pub count: Option<u32>,
  #[serde(with = "gacha_log_time_format")]
  pub time: PrimitiveDateTime,
  #[serde(default = "Option::default", skip_serializing_if = "Option::is_none")]
  pub name: Option<Cow<'a, str>>,
  #[serde(default = "Option::default", skip_serializing_if = "Option::is_none")]
  pub item_type: Option<Cow<'a, str>>,
  #[serde(
    with = "string_number_into::option",
    default = "Option::default",
    skip_serializing_if = "Option::is_none"
  )]
  pub rank_type: Option<u32>,
  pub id: Cow<'a, str>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct UigfHk4eBeyondItem<'a> {
  pub id: Cow<'a, str>,
  pub schedule_id: Cow<'a, str>,
  #[serde(with = "string_number_into")]
  pub op_gacha_type: u32,
  #[serde(with = "string_number_into")]
  pub item_id: u32,
  #[serde(with = "gacha_log_time_format")]
  pub time: PrimitiveDateTime,
  pub item_name: Cow<'a, str>,
  pub item_type: Cow<'a, str>,
  #[serde(with = "string_number_into")]
  pub rank_type: u32,
}

impl Uigf<'_> {
  pub const SUPPORTED_VERSIONS: [UigfVersion; 3] =
    [UigfVersion::V4_0, UigfVersion::V4_1, UigfVersion::V4_2];
}

// Writer

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UigfWriter {
  pub uigf_version: UigfVersion,
  pub businesses: BTreeMap<AccountBusiness, BTreeMap<u32, String>>,
  #[serde(with = "rfc3339")]
  pub export_time: OffsetDateTime,
  pub pretty: Option<bool>,
  /// When `true`, All `Option` fields of the `Item` are set to `None`.
  pub minimized: Option<bool>,
}

impl ConversionWriter for UigfWriter {
  type Error = UigfError;

  fn write(
    &self,
    metadata: &dyn Metadata,
    records: Vec<GachaRecord>,
    output: impl AsRef<Path>,
  ) -> Result<PathBuf, Self::Error> {
    ensure!(
      Uigf::SUPPORTED_VERSIONS.contains(&self.uigf_version),
      uigf_error::UnsupportedVersion {
        actual: self.uigf_version,
        expected: &Uigf::SUPPORTED_VERSIONS[..],
      }
    );

    ensure!(!self.businesses.is_empty(), uigf_error::EmptySelection);

    let minimized = self.minimized.unwrap_or_default();
    let export_timestamp = self.export_time.unix_timestamp() as u64;
    let version_str = self.uigf_version.to_string();

    // Group the records by business and uid
    let mut groups: BTreeMap<AccountBusiness, BTreeMap<u32, Vec<&GachaRecord>>> = BTreeMap::new();
    for record in records.iter() {
      groups
        .entry(record.business)
        .or_default()
        .entry(record.uid)
        .or_default()
        .push(record);
    }

    // Structuring
    let mut uigf = Uigf {
      info: UigfInfo {
        export_timestamp,
        export_app: Cow::Borrowed(constants::ID),
        export_app_version: Cow::Borrowed(constants::VERSION_WITH_PREFIX),
        version: Cow::Borrowed(&version_str),
      },
      hk4e: None,
      hkrpg: None,
      nap: None,
      hk4e_ugc: None,
    };

    // Convert project fn
    fn convert<'a, R>(
      writer: &'a UigfWriter,
      metadata: &'a dyn Metadata,
      business: AccountBusiness,
      uids: Option<BTreeMap<u32, Vec<&'a GachaRecord>>>,
      minimized: bool,
      mapper: impl Fn(&'a GachaRecord, usize, Item<'a>, bool) -> Result<R, UigfError>,
    ) -> Result<Option<Vec<UigfProject<'a, R>>>, UigfError> {
      let Some(uids) = uids else {
        return Ok(None);
      };
      if uids.is_empty() {
        return Ok(None);
      }

      let mut projects = Vec::with_capacity(uids.len());
      for (uid, records) in uids {
        let lang = writer
          .businesses
          .get(&business)
          .and_then(|map| map.get(&uid))
          .with_context(|| uigf_error::VacantAccount { business, uid })?;

        let uid = Uid::parse(business.as_game(), uid).with_context(|| uigf_error::InvalidUid {
          business,
          value: uid,
        })?;

        let mut items = Vec::with_capacity(records.len());
        for (index, record) in records.into_iter().enumerate() {
          let cursor = index + 1;

          let item = metadata
            .locale(business.into(), lang)
            .with_context(|| uigf_error::MetadataLocale {
              business,
              lang: lang.clone(),
            })?
            .item(record.item_id)
            .with_context(|| uigf_error::MetadataItem {
              business,
              lang: lang.clone(),
              field: "item_id",
              value: record.item_id.to_string(),
              cursor,
            })?;

          items.push(mapper(record, cursor, item, minimized)?);
        }

        projects.push(UigfProject {
          uid: uid.value(),
          timezone: uid.gamebiz().timezone().whole_hours(),
          lang: (!minimized).then_some(Cow::Borrowed(lang)),
          list: items,
        });
      }

      Ok(Some(projects))
    }

    // 'Genshin Impact'
    uigf.hk4e = convert(
      self,
      metadata,
      AccountBusiness::GenshinImpact,
      groups.remove(&AccountBusiness::GenshinImpact),
      minimized,
      |record, cursor, metadata_item, minimized| {
        let uigf_gacha_type = *UIGF_GACHA_TYPE_MAPPINGS.get(&record.gacha_type).context(
          uigf_error::MappingGachaType {
            value: record.gacha_type,
            cursor,
          },
        )?;

        Ok(UigfHk4eItem {
          uigf_gacha_type,
          gacha_type: record.gacha_type,
          item_id: record.item_id,
          count: (!minimized).then_some(record.count),
          time: record.time_to_primitive(),
          name: (!minimized).then_some(Cow::Borrowed(metadata_item.item_name)),
          item_type: (!minimized).then_some(Cow::Borrowed(metadata_item.category_name)),
          rank_type: (!minimized).then_some(metadata_item.rank_type as u32),
          id: Cow::Borrowed(&record.id),
        })
      },
    )?;

    // 'Honkai: Star Rail'
    uigf.hkrpg = convert(
      self,
      metadata,
      AccountBusiness::HonkaiStarRail,
      groups.remove(&AccountBusiness::HonkaiStarRail),
      minimized,
      |record, cursor, metadata_item, minimized| {
        let gacha_id = record.gacha_id.with_context(|| uigf_error::RequiredField {
          path: "records[].gacha_id",
          cursor,
        })?;

        Ok(UigfHkrpgItem {
          gacha_id,
          gacha_type: record.gacha_type,
          item_id: record.item_id,
          count: (!minimized).then_some(record.count),
          time: record.time_to_primitive(),
          name: (!minimized).then_some(Cow::Borrowed(metadata_item.item_name)),
          item_type: (!minimized).then_some(Cow::Borrowed(metadata_item.category_name)),
          rank_type: (!minimized).then_some(metadata_item.rank_type as u32),
          id: Cow::Borrowed(&record.id),
        })
      },
    )?;

    // 'Zenless Zone Zero'
    uigf.nap = convert(
      self,
      metadata,
      AccountBusiness::ZenlessZoneZero,
      groups.remove(&AccountBusiness::ZenlessZoneZero),
      minimized,
      |record, _cursor, metadata_item, minimized| {
        Ok(UigfNapItem {
          gacha_id: record.gacha_id,
          gacha_type: record.gacha_type,
          item_id: record.item_id,
          count: (!minimized).then_some(record.count),
          time: record.time_to_primitive(),
          name: (!minimized).then_some(Cow::Borrowed(metadata_item.item_name)),
          item_type: (!minimized).then_some(Cow::Borrowed(metadata_item.category_name)),
          rank_type: (!minimized).then_some(metadata_item.rank_type as u32),
          id: Cow::Borrowed(&record.id),
        })
      },
    )?;

    // 'Genshin Impact: Miliastra Wonderland'
    uigf.hk4e_ugc = convert(
      self,
      metadata,
      AccountBusiness::MiliastraWonderland,
      groups.remove(&AccountBusiness::MiliastraWonderland),
      minimized,
      |record, cursor, metadata_item, _minimized| {
        let schedule_id = record
          .properties
          .as_ref()
          .and_then(|props| props.get("schedule_id"))
          .and_then(|value| value.as_str())
          .with_context(|| uigf_error::RequiredField {
            path: "records[].properties.schedule_id",
            cursor,
          })?;

        Ok(UigfHk4eBeyondItem {
          schedule_id: Cow::Borrowed(schedule_id),
          op_gacha_type: record.gacha_type,
          item_id: record.item_id,
          time: record.time_to_primitive(),
          item_name: Cow::Borrowed(metadata_item.item_name),
          item_type: Cow::Borrowed(metadata_item.category_name),
          rank_type: metadata_item.rank_type as u32,
          id: Cow::Borrowed(&record.id),
        })
      },
    )?;

    // Write output
    let output: PathBuf = format!("{}.json", output.as_ref().display()).into();
    let output_file = File::create(&output).with_context(|_| uigf_error::CreateOutput {
      path: output.clone(),
    })?;

    let writer = BufWriter::new(output_file);
    if self.pretty == Some(true) {
      serde_json::to_writer_pretty(writer, &uigf)
    } else {
      serde_json::to_writer(writer, &uigf)
    }
    .context(uigf_error::Serialize)?;

    Ok(output)
  }
}

// Reader

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UigfReader {
  pub businesses: HashMap<AccountBusiness, Vec<u32>>,
  pub fallback_lang: String,
}

impl ConversionReader for UigfReader {
  type Error = UigfError;

  fn read(
    &self,
    metadata: &dyn Metadata,
    input: impl AsRef<Path>,
  ) -> Result<Vec<GachaRecord>, Self::Error> {
    let file = File::open(&input).with_context(|_| uigf_error::OpenInput {
      path: input.as_ref().to_path_buf(),
    })?;

    self.read_from(metadata, BufReader::new(file))
  }

  fn read_from(
    &self,
    metadata: &dyn Metadata,
    mut input: impl Read,
  ) -> Result<Vec<GachaRecord>, Self::Error> {
    ensure!(!self.businesses.is_empty(), uigf_error::EmptySelection);

    let mut bytes = Vec::new();
    input
      .read_to_end(&mut bytes)
      .context(uigf_error::ReadInput)?;

    let uigf: Uigf = serde_json::from_slice(&bytes).context(uigf_error::Deserialize)?;
    let uigf_version = UigfVersion::from_str(&uigf.info.version).map_err(|_| {
      uigf_error::InvalidVersion {
        value: uigf.info.version.into_owned(),
      }
      .build()
    })?;

    ensure!(
      Uigf::SUPPORTED_VERSIONS.contains(&uigf_version),
      uigf_error::UnsupportedVersion {
        actual: uigf_version,
        expected: &Uigf::SUPPORTED_VERSIONS[..]
      }
    );

    // Convert project fn
    type ConvertSupport = (Option<u32>, Option<Properties>); // gacha_id, properties

    trait ItemConvertible<'a>: Sized {
      fn item_id(&self) -> u32;
      fn gacha_type(&self) -> u32;
      fn rank_type(&self) -> Option<u32>;
      fn count(&self) -> Option<u32>;
      fn time(&self) -> PrimitiveDateTime;
      fn into_raw(self) -> (Cow<'a, str>, Option<Cow<'a, str>>); // id, item_type
    }

    macro_rules! impl_item_convertible {
      ($struct:ident, $gacha:ident) => {
        impl_item_convertible!($struct {
          gacha_type: $gacha,
          count:      field,
          rank:       field,
          item_type:  field,
        });
      };

      ($struct:ident {
        gacha_type: $gacha:ident,
        count:      $count:tt,
        rank:       $rank:tt,
        item_type:  $item_type:tt,
      }) => {
        impl<'a> ItemConvertible<'a> for $struct<'a> {
          fn item_id(&self)    -> u32 { self.item_id }
          fn gacha_type(&self) -> u32 { self.$gacha }
          fn time(&self)       -> PrimitiveDateTime { self.time }
          fn rank_type(&self)  -> Option<u32> { impl_item_convertible!(@rank self, $rank) }
          fn count(&self)      -> Option<u32> { impl_item_convertible!(@count self, $count) }
          fn into_raw(self)    -> (Cow<'a, str>, Option<Cow<'a, str>>) { impl_item_convertible!(@raw self, $item_type) }
        }
      };

      (@rank  $s:ident, field)      => { $s.rank_type };
      (@rank  $s:ident, some_field) => { Some($s.rank_type) };
      (@count $s:ident, field)      => { $s.count };
      (@count $s:ident, none)       => { None };
      (@raw   $s:ident, field)      => { ($s.id, $s.item_type) };
      (@raw   $s:ident, some_field) => { ($s.id, Some($s.item_type)) };
    }

    impl_item_convertible!(UigfHk4eItem, gacha_type);
    impl_item_convertible!(UigfHkrpgItem, gacha_type);
    impl_item_convertible!(UigfNapItem, gacha_type);
    impl_item_convertible!(UigfHk4eBeyondItem {
      gacha_type: op_gacha_type,
      count: none,
      rank: some_field,
      item_type: some_field,
    });

    fn convert<'a, T, Supplier>(
      reader: &UigfReader,
      metadata: &'a dyn Metadata,
      records: &mut Vec<GachaRecord>,
      business: AccountBusiness,
      projects: Option<Vec<UigfProject<'a, T>>>,
      supplier: Supplier,
    ) -> Result<(), UigfError>
    where
      T: ItemConvertible<'a>,
      Supplier: Fn(&T) -> ConvertSupport,
    {
      let Some(projects) = projects else {
        return Ok(());
      };
      if projects.is_empty() {
        return Ok(());
      }

      let selected_uids = reader.businesses.get(&business);

      for project in projects {
        let Some(uids) = selected_uids else {
          continue;
        };
        if !uids.contains(&project.uid) {
          continue;
        }

        let uid =
          Uid::parse(business.as_game(), project.uid).with_context(|| uigf_error::InvalidUid {
            business,
            value: project.uid,
          })?;

        let server_timezone = uid.gamebiz().timezone();
        let target_timezone =
          UtcOffset::from_hms(project.timezone, 0, 0).unwrap_or(server_timezone);

        let lang = project
          .lang
          .as_deref()
          .filter(|l| metadata.locale(business.into(), l).is_some())
          .unwrap_or(&reader.fallback_lang);

        for (index, item) in project.list.into_iter().enumerate() {
          let cursor = index + 1;

          let item_id = item.item_id();
          let metadata_item = metadata
            .locale(business.into(), lang)
            .with_context(|| uigf_error::MetadataLocale {
              business,
              lang: lang.to_owned(),
            })?
            .item(item_id)
            .with_context(|| uigf_error::MetadataItem {
              business,
              lang: lang.to_owned(),
              field: "item_id",
              value: item_id.to_string(),
              cursor,
            })?;

          let gacha_type = item.gacha_type();
          let rank_type = item.rank_type();
          let count = item.count();
          let time = item.time();
          let (gacha_id, properties) = supplier(&item);
          let (id, item_type) = item.into_raw();

          records.push(GachaRecord {
            business,
            uid: uid.value(),
            id: id.into_owned(),
            gacha_type,
            gacha_id,
            rank_type: rank_type.unwrap_or(metadata_item.rank_type as u32),
            count: count.unwrap_or(gacha_log_default_count()),
            lang: lang.to_owned(),
            time: time
              .assume_offset(target_timezone)
              .to_offset(server_timezone),
            item_name: metadata_item.item_name.to_owned(),
            item_type: item_type
              .unwrap_or(Cow::Borrowed(metadata_item.category_name))
              .into_owned(),
            item_id,
            properties,
          });
        }
      }

      Ok(())
    }

    let mut records = Vec::new();

    // 'Genshin Impact'
    convert(
      self,
      metadata,
      &mut records,
      AccountBusiness::GenshinImpact,
      uigf.hk4e,
      |_item| (None, None),
    )?;

    // 'Honkai: Star Rail'
    convert(
      self,
      metadata,
      &mut records,
      AccountBusiness::HonkaiStarRail,
      uigf.hkrpg,
      |item| (Some(item.gacha_id), None),
    )?;

    // 'Zenless Zone Zero'
    convert(
      self,
      metadata,
      &mut records,
      AccountBusiness::ZenlessZoneZero,
      uigf.nap,
      |item| (item.gacha_id, None),
    )?;

    // 'Genshin Impact: Miliastra Wonderland'
    convert(
      self,
      metadata,
      &mut records,
      AccountBusiness::MiliastraWonderland,
      uigf.hk4e_ugc,
      |item| {
        (
          None,
          Some(Properties::from_iter([(
            "schedule_id".into(),
            item.schedule_id.to_string().into(),
          )])),
        )
      },
    )?;

    Ok(records)
  }
}

// Summarizer

pub trait ConversionSummarizer {
  type Error: DetailedError;

  fn summarize(&self, input: impl AsRef<Path>) -> Result<ConversionSummary, Self::Error>;

  fn summarize_from(&self, input: impl Read) -> Result<ConversionSummary, Self::Error>;
}

pub struct UigfSummarizer;

impl ConversionSummarizer for UigfSummarizer {
  type Error = UigfError;

  fn summarize(&self, input: impl AsRef<Path>) -> Result<ConversionSummary, Self::Error> {
    let file = File::open(&input).with_context(|_| uigf_error::OpenInput {
      path: input.as_ref().to_path_buf(),
    })?;

    self.summarize_from(BufReader::new(file))
  }

  fn summarize_from(&self, mut input: impl Read) -> Result<ConversionSummary, Self::Error> {
    let mut bytes = Vec::new();
    input
      .read_to_end(&mut bytes)
      .context(uigf_error::ReadInput)?;

    let uigf: Uigf = serde_json::from_slice(&bytes).context(uigf_error::Deserialize)?;
    let version = UigfVersion::from_str(&uigf.info.version).map_err(|_| {
      uigf_error::InvalidVersion {
        value: uigf.info.version.into_owned(),
      }
      .build()
    })?;

    ensure!(
      Uigf::SUPPORTED_VERSIONS.contains(&version),
      uigf_error::UnsupportedVersion {
        actual: version,
        expected: &Uigf::SUPPORTED_VERSIONS[..]
      }
    );

    /// `last_time` is the newest item time of the project, which is what the
    /// confirm table shows. `id` is not needed as a tie-breaker: two items with
    /// the same `time` produce the same `last_time` anyway.
    fn push_projects<'a, T>(
      accounts: &mut Vec<AccountSummary>,
      business: AccountBusiness,
      projects: Option<Vec<UigfProject<'a, T>>>,
      time_of: impl Fn(&T) -> PrimitiveDateTime,
    ) {
      let Some(projects) = projects else {
        return;
      };
      for project in projects {
        let last_time = project.list.iter().map(&time_of).max().map(|time| {
          // The file stores naive local times; `timezone` is the only offset
          // available here. Malformed offsets fall back to UTC instead of
          // failing the whole summary — the import step reports bad data.
          time.assume_offset(UtcOffset::from_hms(project.timezone, 0, 0).unwrap_or(UtcOffset::UTC))
        });

        accounts.push(AccountSummary {
          business,
          uid: project.uid,
          count: project.list.len(),
          lang: project.lang.map(Cow::into_owned),
          timezone: project.timezone,
          last_time,
        });
      }
    }

    let mut accounts = Vec::new();
    push_projects(
      &mut accounts,
      AccountBusiness::GenshinImpact,
      uigf.hk4e,
      |item| item.time,
    );
    push_projects(
      &mut accounts,
      AccountBusiness::HonkaiStarRail,
      uigf.hkrpg,
      |item| item.time,
    );
    push_projects(
      &mut accounts,
      AccountBusiness::ZenlessZoneZero,
      uigf.nap,
      |item| item.time,
    );
    push_projects(
      &mut accounts,
      AccountBusiness::MiliastraWonderland,
      uigf.hk4e_ugc,
      |item| item.time,
    );

    Ok(ConversionSummary {
      version,
      export_app: Some(uigf.info.export_app.into_owned()),
      export_timestamp: Some(uigf.info.export_timestamp as i64),
      accounts,
    })
  }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConversionSummary {
  pub version: UigfVersion,
  pub export_app: Option<String>,
  pub export_timestamp: Option<i64>,
  pub accounts: Vec<AccountSummary>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountSummary {
  pub business: AccountBusiness,
  pub uid: u32,
  pub count: usize,
  pub lang: Option<String>,
  pub timezone: i8,
  #[serde(with = "rfc3339::option")]
  pub last_time: Option<OffsetDateTime>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportSelection {
  pub businesses: HashMap<AccountBusiness, Vec<u32>>,
  pub fallback_lang: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportReport {
  pub total_imported: usize,
  pub total_skipped: usize,
  pub total_changes: usize,
  pub per_accounts: Vec<AccountImportReport>,
  pub skipped_accounts: Vec<SkippedAccount>,
}

impl ImportReport {
  pub fn compute(businesses: &HashMap<AccountBusiness, Vec<u32>>, records: &[GachaRecord]) -> Self {
    let mut imported: BTreeMap<(AccountBusiness, u32), usize> = BTreeMap::new();
    for record in records {
      *imported.entry((record.business, record.uid)).or_default() += 1;
    }

    let mut per_accounts = Vec::new();
    let mut skipped_accounts = Vec::new();

    for (business, uids) in businesses {
      for uid in uids {
        match imported.get(&(*business, *uid)) {
          Some(count) if *count > 0 => per_accounts.push(AccountImportReport {
            business: *business,
            uid: *uid,
            imported: *count,
          }),
          _ => skipped_accounts.push(SkippedAccount {
            business: *business,
            uid: *uid,
            reason: SkipReason::MissingInFile,
          }),
        }
      }
    }

    Self {
      total_imported: records.len(),
      total_skipped: skipped_accounts.len(),
      total_changes: 0,
      per_accounts,
      skipped_accounts,
    }
  }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountImportReport {
  pub business: AccountBusiness,
  pub uid: u32,
  pub imported: usize,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SkippedAccount {
  pub business: AccountBusiness,
  pub uid: u32,
  pub reason: SkipReason,
}

#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum SkipReason {
  MissingInFile,
}

#[derive(Clone, Debug, Serialize)]
#[serde(tag = "phase", rename_all = "camelCase")]
pub enum ImportProgress {
  Saving { current: u64, total: u64 },
  Done,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportableAccount {
  pub business: AccountBusiness,
  pub uid: u32,
  pub display_name: Option<String>,
  pub record_count: u64,
  #[serde(with = "rfc3339::option")]
  pub last_time: Option<OffsetDateTime>,
  pub last_lang: String,
}

impl From<ExportableAccountRow> for ExportableAccount {
  fn from(value: ExportableAccountRow) -> Self {
    Self {
      business: value.business,
      uid: value.uid,
      display_name: value.display_name,
      record_count: value.record_count,
      last_time: value.last_time,
      last_lang: value.last_lang,
    }
  }
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UigfExportPlan {
  pub version: UigfVersion,
  pub accounts: BTreeMap<AccountBusiness, BTreeMap<u32, String>>,
  pub pretty: Option<bool>,
  pub minimized: Option<bool>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportReport {
  pub path: PathBuf,
  pub exported: Vec<ExportedAccount>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportedAccount {
  pub business: AccountBusiness,
  pub uid: u32,
  pub count: u64,
}

// endregion

// region: Tests

#[cfg(test)]
mod tests {
  use std::assert_matches;
  use std::io::Cursor;

  use time::macros::datetime;

  use super::*;
  use crate::business::metadata::MetadataService;

  // ---------- UigfVersion ----------

  #[test]
  fn parse_uigf_version() {
    assert_eq!("v2.2".parse(), Ok(UigfVersion::V2_2));
    assert_eq!("v2.3".parse(), Ok(UigfVersion::V2_3));
    assert_eq!("v2.4".parse(), Ok(UigfVersion::V2_4));
    assert_eq!("v4.0".parse(), Ok(UigfVersion::V4_0));

    assert_eq!("v2.2.1".parse::<UigfVersion>(), Err(()));
    assert_eq!("v2".parse::<UigfVersion>(), Err(()));
    assert_eq!("2.2".parse::<UigfVersion>(), Err(()));
    assert_eq!("2".parse::<UigfVersion>(), Err(()));
  }

  // ---------- Classic UIGF: Reader ----------

  #[test]
  fn uigf_v2_2_reader() {
    // v2.2: The name and item_type fields must be provided.
    let input = br#"{
      "info": {
        "uid": "100000000",
        "uigf_version": "v2.2"
      },
      "list": [
        {
          "id": "1000000000000000000",
          "gacha_type": "301",
          "time": "2023-01-01 00:00:00",
          "name": "Kamisato Ayaka",
          "item_type": "Character",
          "uigf_gacha_type": "301"
        }
      ]
    }"#;

    let records = ClassicUigfReader {
      lang: "en-us".into(),
      uid: 100_000_000,
    }
    .read_from(MetadataService::embedded(), Cursor::new(input))
    .unwrap();

    assert_eq!(records.len(), 1);
    assert_eq!(
      records[0],
      GachaRecord {
        business: AccountBusiness::GenshinImpact,
        uid: 100_000_000,
        id: "1000000000000000000".into(),
        gacha_type: 301,
        gacha_id: None,
        rank_type: 5,
        count: 1,
        lang: "en-us".into(),
        time: datetime!(2023-01-01 00:00:00 +8),
        item_name: "Kamisato Ayaka".into(),
        item_type: "Character".into(),
        item_id: 10000002,
        properties: None,
      }
    );
  }

  #[test]
  fn uigf_v2_2_reader_inconsistent_uid() {
    let input = br#"{
      "info": {
        "uid": "100000000",
        "uigf_version": "v2.2"
      },
      "list": [
        {
          "uid": "100000001",
          "id": "1000000000000000000",
          "gacha_type": "301",
          "time": "2023-01-01 00:00:00",
          "name": "Kamisato Ayaka",
          "item_type": "Character",
          "uigf_gacha_type": "301"
        }
      ]
    }"#;

    let err = ClassicUigfReader {
      lang: "en-us".to_owned(),
      uid: 100_000_000,
    }
    .read_from(MetadataService::embedded(), Cursor::new(input))
    .unwrap_err();

    assert_matches!(
      err,
      UigfError::InconsistentUid { actual, expected }
        if actual == 100_000_001 && expected == 100_000_000
    );
  }

  #[test]
  fn uigf_v2_3_reader() {
    // v2.3: The item_id field must be provided.
    let input = br#"{
      "info": {
        "uid": "100000000",
        "uigf_version": "v2.3"
      },
      "list": [
        {
          "id": "1000000000000000000",
          "gacha_type": "301",
          "time": "2023-01-01 00:00:00",
          "item_id": "10000002",
          "uigf_gacha_type": "301"
        }
      ]
    }"#;

    let records = ClassicUigfReader {
      lang: "en-us".into(),
      uid: 100_000_000,
    }
    .read_from(MetadataService::embedded(), Cursor::new(input))
    .unwrap();

    assert_eq!(records.len(), 1);
    assert_eq!(
      records[0],
      GachaRecord {
        business: AccountBusiness::GenshinImpact,
        uid: 100_000_000,
        id: "1000000000000000000".into(),
        gacha_type: 301,
        gacha_id: None,
        rank_type: 5,
        count: 1,
        lang: "en-us".into(),
        time: datetime!(2023-01-01 00:00:00 +8),
        item_name: "Kamisato Ayaka".into(),
        item_type: "Character".into(),
        item_id: 10000002,
        properties: None,
      }
    );
  }

  #[test]
  fn uigf_v2_4_reader_null_region_time_zone() {
    // v2.4: The region_time_zone field must be provided.
    let input = br#"{
      "info": {
        "uid": "100000000",
        "uigf_version": "v2.4",
        "region_time_zone": null
      },
      "list": [
        {
          "id": "1000000000000000000",
          "gacha_type": "301",
          "time": "2023-01-01 00:00:00",
          "item_id": "10000002",
          "uigf_gacha_type": "301"
        }
      ]
    }"#;

    let err = ClassicUigfReader {
      lang: "en-us".into(),
      uid: 100_000_000,
    }
    .read_from(MetadataService::embedded(), Cursor::new(input))
    .unwrap_err();

    assert_matches!(
      err,
      UigfError::RequiredField { path, .. }
        if path.contains("region_time_zone")
    );
  }

  #[test]
  fn uigf_v2_2_reader_missing_name() {
    let input = br#"{
      "info": {
        "uid": "100000000",
        "uigf_version": "v2.2"
      },
      "list": [
        {
          "id": "1000000000000000000",
          "gacha_type": "301",
          "time": "2023-01-01 00:00:00",
          "item_type": "Character",
          "uigf_gacha_type": "301"
        }
      ]
    }"#;

    let err = ClassicUigfReader {
      lang: "en-us".into(),
      uid: 100_000_000,
    }
    .read_from(MetadataService::embedded(), Cursor::new(input))
    .unwrap_err();

    assert_matches!(
      err,
      UigfError::RequiredField { path, .. } if path.contains("name")
    );
  }

  #[test]
  fn uigf_v2_2_reader_missing_item_type() {
    let input = br#"{
      "info": {
        "uid": "100000000",
        "uigf_version": "v2.2"
      },
      "list": [
        {
          "id": "1000000000000000000",
          "gacha_type": "301",
          "time": "2023-01-01 00:00:00",
          "name": "Kamisato Ayaka",
          "uigf_gacha_type": "301"
        }
      ]
    }"#;

    let err = ClassicUigfReader {
      lang: "en-us".into(),
      uid: 100_000_000,
    }
    .read_from(MetadataService::embedded(), Cursor::new(input))
    .unwrap_err();

    assert_matches!(
      err,
      UigfError::RequiredField { path, .. } if path.contains("item_type")
    );
  }

  #[test]
  fn uigf_v2_3_reader_missing_item_id() {
    let input = br#"{
      "info": {
        "uid": "100000000",
        "uigf_version": "v2.3"
      },
      "list": [
        {
          "id": "1000000000000000000",
          "gacha_type": "301",
          "time": "2023-01-01 00:00:00",
          "uigf_gacha_type": "301"
        }
      ]
    }"#;

    let err = ClassicUigfReader {
      lang: "en-us".into(),
      uid: 100_000_000,
    }
    .read_from(MetadataService::embedded(), Cursor::new(input))
    .unwrap_err();

    assert_matches!(
      err,
      UigfError::RequiredField { path, .. } if path.contains("item_id")
    );
  }

  #[test]
  fn uigf_v2_2_reader_unsupported_version() {
    let input = br#"{
      "info": {
        "uid": "100000000",
        "uigf_version": "v1.0"
      },
      "list": []
    }"#;

    let err = ClassicUigfReader {
      lang: "en-us".into(),
      uid: 100_000_000,
    }
    .read_from(MetadataService::embedded(), Cursor::new(input))
    .unwrap_err();

    assert_matches!(err, UigfError::UnsupportedVersion { .. });
  }

  #[test]
  fn uigf_v2_2_reader_invalid_version() {
    let input = br#"{
      "info": {
        "uid": "100000000",
        "uigf_version": "2.2"
      },
      "list": []
    }"#;

    let err = ClassicUigfReader {
      lang: "en-us".into(),
      uid: 100_000_000,
    }
    .read_from(MetadataService::embedded(), Cursor::new(input))
    .unwrap_err();

    assert_matches!(err, UigfError::InvalidVersion { .. });
  }

  #[test]
  fn uigf_v2_2_reader_unsupported_lang() {
    let input = br#"{
      "info": {
        "uid": "100000000",
        "uigf_version": "v2.2",
        "lang": "unsupported-lang"
      },
      "list": [
        {
          "id": "1000000000000000000",
          "gacha_type": "301",
          "time": "2023-01-01 00:00:00",
          "name": "Kamisato Ayaka",
          "item_type": "Character",
          "uigf_gacha_type": "301"
        }
      ]
    }"#;

    let err = ClassicUigfReader {
      lang: "en-us".into(),
      uid: 100_000_000,
    }
    .read_from(MetadataService::embedded(), Cursor::new(input))
    .unwrap_err();

    assert_matches!(
      err,
      UigfError::MetadataLocale { lang, .. } if lang == "unsupported-lang"
    );
  }

  // ---------- Classic UIGF: Writer roundtrip ----------

  #[test]
  fn uigf_v2_2_writer_and_reader() {
    let records = vec![GachaRecord {
      business: AccountBusiness::GenshinImpact,
      uid: 100_000_000,
      id: "1000000000000000000".into(),
      gacha_type: 301,
      gacha_id: None,
      rank_type: 5,
      count: 1,
      lang: "en-us".to_owned(),
      time: datetime!(2023-01-01 00:00:00 +8),
      item_name: "Kamisato Ayaka".into(),
      item_type: "Character".into(),
      item_id: 10000002,
      properties: None,
    }];

    let temp_dir = tempfile::tempdir().unwrap();
    let output = temp_dir.path().join("test_uigf_v2_2_writer_and_reader");

    ClassicUigfWriter {
      uigf_version: UigfVersion::V2_2,
      lang: "en-us".to_owned(),
      uid: 100_000_000,
      export_time: OffsetDateTime::now_utc().to_offset(*constants::LOCAL_OFFSET),
      pretty: None,
    }
    .write(MetadataService::embedded(), records.clone(), &output)
    .unwrap();

    let input = File::open(output.with_extension("json")).unwrap();
    let read_records = ClassicUigfReader {
      lang: "en-us".into(),
      uid: 100_000_000,
    }
    .read_from(MetadataService::embedded(), input)
    .unwrap();

    assert_eq!(records, read_records);

    temp_dir.close().unwrap();
  }

  // ---------- Classic SRGF: Reader ----------

  #[test]
  fn srgf_v1_0_reader() {
    let input = br#"{
      "info": {
        "uid": "100000000",
        "lang": "en-us",
        "srgf_version": "v1.0",
        "region_time_zone": 8
      },
      "list": [
        {
          "id": "1000000000000000000",
          "gacha_id": "1",
          "gacha_type": "301",
          "time": "2023-01-01 00:00:00",
          "item_id": "1001"
        }
      ]
    }"#;

    let records = ClassicSrgfReader { uid: 100_000_000 }
      .read_from(MetadataService::embedded(), Cursor::new(input))
      .unwrap();

    assert_eq!(records.len(), 1);
    assert_eq!(
      records[0],
      GachaRecord {
        business: AccountBusiness::HonkaiStarRail,
        uid: 100_000_000,
        id: "1000000000000000000".into(),
        gacha_type: 301,
        gacha_id: Some(1),
        rank_type: 4,
        count: 1,
        lang: "en-us".into(),
        time: datetime!(2023-01-01 00:00:00 +8),
        item_name: "March 7th".into(),
        item_type: "Character".into(),
        item_id: 1001,
        properties: None,
      }
    );
  }

  #[test]
  fn srgf_v1_0_reader_inconsistent_uid() {
    let input = br#"{
      "info": {
        "uid": "100000000",
        "lang": "en-us",
        "srgf_version": "v1.0",
        "region_time_zone": 8
      },
      "list": [
        {
          "uid": "100000001",
          "id": "1000000000000000000",
          "gacha_id": "1",
          "gacha_type": "301",
          "time": "2023-01-01 00:00:00",
          "item_id": "1001"
        }
      ]
    }"#;

    let err = ClassicSrgfReader { uid: 100_000_000 }
      .read_from(MetadataService::embedded(), Cursor::new(input))
      .unwrap_err();

    assert_matches!(
      err,
      UigfError::InconsistentUid { actual, expected }
        if actual == 100_000_001 && expected == 100_000_000
    );
  }

  #[test]
  fn srgf_v1_0_reader_invalid_version() {
    let input = br#"{
      "info": {
        "uid": "100000000",
        "lang": "en-us",
        "srgf_version": "v2.0",
        "region_time_zone": 8
      },
      "list": []
    }"#;

    let err = ClassicSrgfReader { uid: 100_000_000 }
      .read_from(MetadataService::embedded(), Cursor::new(input))
      .unwrap_err();

    assert_matches!(err, UigfError::UnsupportedVersion { .. });
  }

  // ---------- Classic SRGF: Writer roundtrip ----------

  #[test]
  fn srgf_v1_0_writer_and_reader() {
    let records = vec![GachaRecord {
      business: AccountBusiness::HonkaiStarRail,
      uid: 100_000_000,
      id: "1000000000000000000".into(),
      gacha_type: 301,
      gacha_id: Some(1),
      rank_type: 4,
      count: 1,
      lang: "en-us".into(),
      time: datetime!(2023-01-01 00:00:00 +8),
      item_name: "March 7th".into(),
      item_type: "Character".into(),
      item_id: 1001,
      properties: None,
    }];

    let temp_dir = tempfile::tempdir().unwrap();
    let output = temp_dir.path().join("test_srgf_v1_0_writer_and_reader");

    ClassicSrgfWriter {
      srgf_version: UigfVersion::V1_0,
      lang: "en-us".into(),
      uid: 100_000_000,
      export_time: OffsetDateTime::now_utc().to_offset(*constants::LOCAL_OFFSET),
      pretty: None,
    }
    .write(MetadataService::embedded(), records.clone(), &output)
    .unwrap();

    let input = File::open(output.with_extension("json")).unwrap();
    let read_records = ClassicSrgfReader { uid: 100_000_000 }
      .read_from(MetadataService::embedded(), input)
      .unwrap();

    assert_eq!(records, read_records);

    temp_dir.close().unwrap();
  }

  #[test]
  fn srgf_writer_missing_gacha_id() {
    let records = vec![GachaRecord {
      business: AccountBusiness::HonkaiStarRail,
      uid: 100_000_000,
      id: "1000000000000000000".into(),
      gacha_type: 301,
      gacha_id: None, // HACK: On purpose
      rank_type: 4,
      count: 1,
      lang: "en-us".into(),
      time: datetime!(2023-01-01 00:00:00 +8),
      item_name: "March 7th".into(),
      item_type: "Character".into(),
      item_id: 1001,
      properties: None,
    }];

    let temp_dir = tempfile::tempdir().unwrap();
    let output = temp_dir.path().join("test_srgf_writer_missing_gacha_id");

    let err = ClassicSrgfWriter {
      srgf_version: UigfVersion::V1_0,
      lang: "en-us".into(),
      uid: 100_000_000,
      export_time: OffsetDateTime::now_utc().to_offset(*constants::LOCAL_OFFSET),
      pretty: None,
    }
    .write(MetadataService::embedded(), records, &output)
    .unwrap_err();

    assert_matches!(
      err,
      UigfError::RequiredField { path, .. } if path.contains("gacha_id")
    );

    temp_dir.close().unwrap();
  }

  // ---------- UIGF v4: Reader ----------

  #[test]
  fn uigf_v4_reader_basic() {
    let input = br#"{
      "info": {
        "export_timestamp": "1672531200",
        "export_app": "foobar",
        "export_app_version": "1.0.0",
        "version": "v4.2"
      },
      "hk4e": [
        {
          "uid": "100000000",
          "timezone": 8,
          "list": [
            {
              "uigf_gacha_type": "301",
              "gacha_type": "301",
              "item_id": "10000002",
              "time": "2023-01-01 00:00:00",
              "id": "1000000000000000000"
            }
          ]
        }
      ],
      "hkrpg": [
        {
          "uid": "100000001",
          "timezone": 8,
          "list": [
            {
              "gacha_id": "1",
              "gacha_type": "11",
              "item_id": "1001",
              "time": "2023-01-01 00:00:00",
              "id": "1000000000000000001"
            }
          ]
        }
      ],
      "nap": [
        {
          "uid": "10000002",
          "timezone": 8,
          "list": [
            {
              "gacha_type": "1",
              "item_id": "1011",
              "time": "2023-01-01 00:00:00",
              "id": "1000000000000000002"
            }
          ]
        }
      ]
    }"#;

    let records = UigfReader {
      businesses: HashMap::from_iter([
        (AccountBusiness::GenshinImpact, vec![100_000_000]),
        (AccountBusiness::HonkaiStarRail, vec![100_000_001]),
        (AccountBusiness::ZenlessZoneZero, vec![10_000_002]),
      ]),
      fallback_lang: "en-us".into(),
    }
    .read_from(MetadataService::embedded(), Cursor::new(input))
    .unwrap();

    assert_eq!(records.len(), 3);

    assert_eq!(
      records[0],
      GachaRecord {
        business: AccountBusiness::GenshinImpact,
        uid: 100_000_000,
        id: "1000000000000000000".into(),
        gacha_type: 301,
        gacha_id: None,
        rank_type: 5,
        count: 1,
        lang: "en-us".into(),
        time: datetime!(2023-01-01 00:00:00 +8),
        item_name: "Kamisato Ayaka".into(),
        item_type: "Character".into(),
        item_id: 10000002,
        properties: None,
      }
    );

    assert_eq!(
      records[1],
      GachaRecord {
        business: AccountBusiness::HonkaiStarRail,
        uid: 100_000_001,
        id: "1000000000000000001".into(),
        gacha_type: 11,
        gacha_id: Some(1),
        rank_type: 4,
        count: 1,
        lang: "en-us".into(),
        time: datetime!(2023-01-01 00:00:00 +8),
        item_name: "March 7th".into(),
        item_type: "Character".into(),
        item_id: 1001,
        properties: None,
      }
    );

    assert_eq!(
      records[2],
      GachaRecord {
        business: AccountBusiness::ZenlessZoneZero,
        uid: 10_000_002,
        id: "1000000000000000002".into(),
        gacha_type: 1,
        gacha_id: None,
        rank_type: 3,
        count: 1,
        lang: "en-us".into(),
        time: datetime!(2023-01-01 00:00:00 +8),
        item_name: "Anby".into(),
        item_type: "Agents".into(),
        item_id: 1011,
        properties: None,
      }
    );
  }

  #[test]
  fn uigf_v4_reader_selection_filters() {
    let input = br#"{
      "info": {
        "export_timestamp": "1672531200",
        "export_app": "foobar",
        "export_app_version": "1.0.0",
        "version": "v4.2"
      },
      "hk4e": [
        {
          "uid": "100000000",
          "timezone": 8,
          "list": [
            {
              "uigf_gacha_type": "301",
              "gacha_type": "301",
              "item_id": "10000002",
              "time": "2023-01-01 00:00:00",
              "id": "1000000000000000000"
            }
          ]
        },
        {
          "uid": "100000001",
          "timezone": 8,
          "list": [
            {
              "uigf_gacha_type": "301",
              "gacha_type": "301",
              "item_id": "10000002",
              "time": "2023-01-01 00:00:00",
              "id": "1000000000000000001"
            }
          ]
        }
      ]
    }"#;

    let records = UigfReader {
      businesses: HashMap::from_iter([(AccountBusiness::GenshinImpact, vec![100_000_000])]),
      fallback_lang: "en-us".into(),
    }
    .read_from(MetadataService::embedded(), Cursor::new(input))
    .unwrap();

    assert_eq!(records.len(), 1);
    assert_eq!(records[0].uid, 100_000_000);
  }

  #[test]
  fn uigf_v4_reader_empty_selection() {
    let input = br#"{
      "info": {
        "export_timestamp": "1672531200",
        "export_app": "foobar",
        "export_app_version": "1.0.0",
        "version": "v4.2"
      }
    }"#;

    let err = UigfReader {
      businesses: HashMap::new(),
      fallback_lang: "en-us".into(),
    }
    .read_from(MetadataService::embedded(), Cursor::new(input))
    .unwrap_err();

    assert_matches!(err, UigfError::EmptySelection);
  }

  #[test]
  fn uigf_v4_reader_unsupported_version() {
    let input = br#"{
      "info": {
        "export_timestamp": "1672531200",
        "export_app": "foobar",
        "export_app_version": "1.0.0",
        "version": "v3.0"
      }
    }"#;

    let err = UigfReader {
      businesses: HashMap::from_iter([(AccountBusiness::GenshinImpact, vec![100_000_000])]),
      fallback_lang: "en-us".into(),
    }
    .read_from(MetadataService::embedded(), Cursor::new(input))
    .unwrap_err();

    assert_matches!(err, UigfError::UnsupportedVersion { .. });
  }

  #[test]
  fn uigf_v4_reader_invalid_version() {
    let input = br#"{
      "info": {
        "export_timestamp": "1672531200",
        "export_app": "foobar",
        "export_app_version": "1.0.0",
        "version": "4.0"
      }
    }"#;

    let err = UigfReader {
      businesses: HashMap::from_iter([(AccountBusiness::GenshinImpact, vec![100_000_000])]),
      fallback_lang: "en-us".into(),
    }
    .read_from(MetadataService::embedded(), Cursor::new(input))
    .unwrap_err();

    assert_matches!(err, UigfError::InvalidVersion { .. });
  }

  #[test]
  fn uigf_v4_reader_fallback_lang() {
    // project.lang = "unsupported-lang", fallback = "en-us"
    let input = br#"{
      "info": {
        "export_timestamp": "1672531200",
        "export_app": "foobar",
        "export_app_version": "1.0.0",
        "version": "v4.2"
      },
      "hk4e": [
        {
          "uid": "100000000",
          "timezone": 8,
          "lang": "unsupported-lang",
          "list": [
            {
              "uigf_gacha_type": "301",
              "gacha_type": "301",
              "item_id": "10000002",
              "time": "2023-01-01 00:00:00",
              "id": "1000000000000000000"
            }
          ]
        }
      ]
    }"#;

    let records = UigfReader {
      businesses: HashMap::from_iter([(AccountBusiness::GenshinImpact, vec![100_000_000])]),
      fallback_lang: "en-us".into(),
    }
    .read_from(MetadataService::embedded(), Cursor::new(input))
    .unwrap();

    assert_eq!(records.len(), 1);
    assert_eq!(records[0].lang, "en-us");
    assert_eq!(records[0].item_name, "Kamisato Ayaka");
  }

  #[test]
  fn uigf_v4_reader_project_lang_preferred() {
    // project.lang = "zh-cn"
    let input = br#"{
      "info": {
        "export_timestamp": "1672531200",
        "export_app": "foobar",
        "export_app_version": "1.0.0",
        "version": "v4.2"
      },
      "hk4e": [
        {
          "uid": "100000000",
          "timezone": 8,
          "lang": "zh-cn",
          "list": [
            {
              "uigf_gacha_type": "301",
              "gacha_type": "301",
              "item_id": "10000002",
              "time": "2023-01-01 00:00:00",
              "id": "1000000000000000000"
            }
          ]
        }
      ]
    }"#;

    let records = UigfReader {
      businesses: HashMap::from_iter([(AccountBusiness::GenshinImpact, vec![100_000_000])]),
      fallback_lang: "en-us".into(),
    }
    .read_from(MetadataService::embedded(), Cursor::new(input))
    .unwrap();

    assert_eq!(records.len(), 1);
    assert_eq!(records[0].lang, "zh-cn");
    assert_eq!(records[0].item_name, "神里绫华");
  }

  #[test]
  fn uigf_v4_reader_missing_uid_in_file() {
    let input = br#"{
      "info": {
        "export_timestamp": "1672531200",
        "export_app": "foobar",
        "export_app_version": "1.0.0",
        "version": "v4.2"
      },
      "hk4e": [
        {
          "uid": "100000000",
          "timezone": 8,
          "list": [
            {
              "uigf_gacha_type": "301",
              "gacha_type": "301",
              "item_id": "10000002",
              "time": "2023-01-01 00:00:00",
              "id": "1000000000000000000"
            }
          ]
        }
      ]
    }"#;

    let records = UigfReader {
      businesses: HashMap::from_iter([(AccountBusiness::GenshinImpact, vec![100_000_001])]),
      fallback_lang: "en-us".into(),
    }
    .read_from(MetadataService::embedded(), Cursor::new(input))
    .unwrap();

    assert!(records.is_empty());
  }

  // ---------- UIGF v4: Writer ----------

  #[test]
  fn uigf_v4_writer_and_reader() {
    let records = vec![
      GachaRecord {
        business: AccountBusiness::GenshinImpact,
        uid: 100_000_000,
        id: "1000000000000000000".into(),
        gacha_type: 301,
        gacha_id: None,
        rank_type: 5,
        count: 1,
        lang: "en-us".into(),
        time: datetime!(2023-01-01 00:00:00 +8),
        item_name: "Kamisato Ayaka".into(),
        item_type: "Character".into(),
        item_id: 10000002,
        properties: None,
      },
      GachaRecord {
        business: AccountBusiness::HonkaiStarRail,
        uid: 100_000_001,
        id: "1000000000000000001".into(),
        gacha_type: 11,
        gacha_id: Some(1),
        rank_type: 4,
        count: 1,
        lang: "en-us".into(),
        time: datetime!(2023-01-01 00:00:00 +8),
        item_name: "March 7th".into(),
        item_type: "Character".into(),
        item_id: 1001,
        properties: None,
      },
      GachaRecord {
        business: AccountBusiness::ZenlessZoneZero,
        uid: 10_000_002,
        id: "1000000000000000002".into(),
        gacha_type: 1,
        gacha_id: None,
        rank_type: 3,
        count: 1,
        lang: "en-us".into(),
        time: datetime!(2023-01-01 00:00:00 +8),
        item_name: "Anby".into(),
        item_type: "Agents".into(),
        item_id: 1011,
        properties: None,
      },
      GachaRecord {
        business: AccountBusiness::MiliastraWonderland,
        uid: 100_000_003,
        id: "1000000000000000003".into(),
        gacha_type: 20021,
        gacha_id: None,
        rank_type: 5,
        count: 1,
        lang: "en-us".into(),
        time: datetime!(2026-01-01 00:00:00 +8),
        item_name: "Manekina Cosmetic - \"Candlelit Revelry\"".into(),
        item_type: "Cosmetic Set".into(),
        item_id: 265044,
        properties: Some(Properties::from_iter([("schedule_id".into(), "20".into())])),
      },
    ];

    let temp_dir = tempfile::tempdir().unwrap();
    let output = temp_dir.path().join("test_uigf_v4_writer_and_reader");
    let businesses = BTreeMap::from_iter([
      (
        AccountBusiness::GenshinImpact,
        BTreeMap::from_iter([(100_000_000, "en-us".into())]),
      ),
      (
        AccountBusiness::HonkaiStarRail,
        BTreeMap::from_iter([(100_000_001, "en-us".into())]),
      ),
      (
        AccountBusiness::ZenlessZoneZero,
        BTreeMap::from_iter([(10_000_002, "en-us".into())]),
      ),
      (
        AccountBusiness::MiliastraWonderland,
        BTreeMap::from_iter([(100_000_003, "en-us".into())]),
      ),
    ]);

    UigfWriter {
      uigf_version: UigfVersion::V4_2,
      businesses: businesses.clone(),
      export_time: OffsetDateTime::now_utc().to_offset(*constants::LOCAL_OFFSET),
      minimized: None,
      pretty: None,
    }
    .write(MetadataService::embedded(), records.clone(), &output)
    .unwrap();

    let input = File::open(output.with_extension("json")).unwrap();
    let read_records = UigfReader {
      businesses: HashMap::from_iter([
        (AccountBusiness::GenshinImpact, vec![100_000_000]),
        (AccountBusiness::HonkaiStarRail, vec![100_000_001]),
        (AccountBusiness::ZenlessZoneZero, vec![10_000_002]),
        (AccountBusiness::MiliastraWonderland, vec![100_000_003]),
      ]),
      fallback_lang: "en-us".into(),
    }
    .read_from(MetadataService::embedded(), input)
    .unwrap();

    assert_eq!(records, read_records);

    temp_dir.close().unwrap();
  }

  #[test]
  fn uigf_v4_writer_empty_businesses() {
    let temp_dir = tempfile::tempdir().unwrap();
    let output = temp_dir.path().join("test_uigf_v4_writer_empty_businesses");

    let err = UigfWriter {
      uigf_version: UigfVersion::V4_2,
      businesses: BTreeMap::new(),
      export_time: OffsetDateTime::now_utc().to_offset(*constants::LOCAL_OFFSET),
      minimized: None,
      pretty: None,
    }
    .write(MetadataService::embedded(), Vec::new(), &output)
    .unwrap_err();

    assert_matches!(err, UigfError::EmptySelection);

    temp_dir.close().unwrap();
  }

  #[test]
  fn uigf_v4_writer_minimized() {
    let records = vec![GachaRecord {
      business: AccountBusiness::GenshinImpact,
      uid: 100_000_000,
      id: "1000000000000000000".into(),
      gacha_type: 301,
      gacha_id: None,
      rank_type: 5,
      count: 1,
      lang: "en-us".into(),
      time: datetime!(2023-01-01 00:00:00 +8),
      item_name: "Kamisato Ayaka".into(),
      item_type: "Character".into(),
      item_id: 10000002,
      properties: None,
    }];

    let temp_dir = tempfile::tempdir().unwrap();
    let output = temp_dir.path().join("test_uigf_v4_writer_minimized");

    UigfWriter {
      uigf_version: UigfVersion::V4_2,
      businesses: BTreeMap::from_iter([(
        AccountBusiness::GenshinImpact,
        BTreeMap::from_iter([(100_000_000, "en-us".into())]),
      )]),
      export_time: OffsetDateTime::now_utc().to_offset(*constants::LOCAL_OFFSET),
      minimized: Some(true),
      pretty: None,
    }
    .write(MetadataService::embedded(), records, &output)
    .unwrap();

    let content = std::fs::read_to_string(output.with_extension("json")).unwrap();
    let value: serde_json::Value = serde_json::from_str(&content).unwrap();
    let item = &value["hk4e"][0]["list"][0];

    assert!(item.get("count").is_none());
    assert!(item.get("name").is_none());
    assert!(item.get("item_type").is_none());
    assert!(item.get("rank_type").is_none());
    assert!(value["hk4e"][0].get("lang").is_none());

    temp_dir.close().unwrap();
  }

  // ---------- UIGF v4: Summarizer ----------

  #[test]
  fn uigf_v4_summarizer_basic() {
    let input = br#"{
      "info": {
        "export_timestamp": "1672531200",
        "export_app": "foobar",
        "export_app_version": "1.0.0",
        "version": "v4.2"
      },
      "hk4e": [
        {
          "uid": "100000000",
          "timezone": 8,
          "lang": "en-us",
          "list": [
            { "uigf_gacha_type": "301", "gacha_type": "301", "item_id": "10000002", "time": "2023-01-01 00:00:00", "id": "1" },
            { "uigf_gacha_type": "301", "gacha_type": "301", "item_id": "10000002", "time": "2023-01-02 12:00:00", "id": "2" }
          ]
        }
      ],
      "hkrpg": [
        {
          "uid": "100000001",
          "timezone": 8,
          "list": [
            { "gacha_id": "1", "gacha_type": "11", "item_id": "1001", "time": "2023-01-01 00:00:00", "id": "3" }
          ]
        }
      ],
      "nap": [
        {
          "uid": "10000002",
          "timezone": 8,
          "list": [
            { "gacha_type": "1", "item_id": "1011", "time": "2023-01-01 00:00:00", "id": "4" }
          ]
        }
      ]
    }"#;

    let summary = UigfSummarizer.summarize_from(Cursor::new(input)).unwrap();

    assert_eq!(summary.version, UigfVersion::V4_2);
    assert_eq!(summary.export_app.as_deref(), Some("foobar"));
    assert_eq!(summary.export_timestamp, Some(1672531200));
    assert_eq!(summary.accounts.len(), 3);

    assert_eq!(summary.accounts[0].business, AccountBusiness::GenshinImpact);
    assert_eq!(summary.accounts[0].uid, 100_000_000);
    assert_eq!(summary.accounts[0].count, 2);
    assert_eq!(summary.accounts[0].lang.as_deref(), Some("en-us"));
    assert_eq!(summary.accounts[0].timezone, 8);
    // Newest item of the project, shifted by the project timezone.
    assert_eq!(
      summary.accounts[0].last_time,
      Some(datetime!(2023-01-02 12:00:00 +8))
    );

    assert_eq!(
      summary.accounts[1].business,
      AccountBusiness::HonkaiStarRail
    );
    assert_eq!(summary.accounts[1].count, 1);
    assert_eq!(summary.accounts[1].lang, None);

    assert_eq!(
      summary.accounts[2].business,
      AccountBusiness::ZenlessZoneZero
    );
    assert_eq!(summary.accounts[2].count, 1);
  }

  #[test]
  fn uigf_v4_summarizer_unsupported_version() {
    let input = br#"{
      "info": {
        "export_timestamp": "1672531200",
        "export_app": "foobar",
        "export_app_version": "1.0.0",
        "version": "v3.0"
      }
    }"#;

    let err = UigfSummarizer
      .summarize_from(Cursor::new(input))
      .unwrap_err();

    assert_matches!(err, UigfError::UnsupportedVersion { .. });
  }

  #[test]
  fn uigf_v4_writer_vacant_account() {
    let records = vec![GachaRecord {
      business: AccountBusiness::GenshinImpact,
      uid: 100_000_000,
      id: "1000000000000000000".into(),
      gacha_type: 301,
      gacha_id: None,
      rank_type: 5,
      count: 1,
      lang: "en-us".into(),
      time: datetime!(2023-01-01 00:00:00 +8),
      item_name: "Kamisato Ayaka".into(),
      item_type: "Character".into(),
      item_id: 10000002,
      properties: None,
    }];

    let temp_dir = tempfile::tempdir().unwrap();
    let output = temp_dir.path().join("test_uigf_v4_writer_vacant_account");

    let err = UigfWriter {
      uigf_version: UigfVersion::V4_2,
      // No GenshinImpact
      businesses: BTreeMap::from_iter([(
        AccountBusiness::HonkaiStarRail,
        BTreeMap::from_iter([(100_000_001, "en-us".into())]),
      )]),
      export_time: OffsetDateTime::now_utc().to_offset(*constants::LOCAL_OFFSET),
      minimized: None,
      pretty: None,
    }
    .write(MetadataService::embedded(), records, &output)
    .unwrap_err();

    assert_matches!(
      err,
      UigfError::VacantAccount {
        business: AccountBusiness::GenshinImpact,
        uid: 100_000_000
      }
    );

    temp_dir.close().unwrap();
  }

  #[test]
  fn uigf_v4_reader_project_lang_missing_uses_fallback() {
    // project.lang undefined → fallback_lang
    let input = br#"{
      "info": {
        "export_timestamp": "1672531200",
        "export_app": "foobar",
        "export_app_version": "1.0.0",
        "version": "v4.2"
      },
      "hk4e": [
        {
          "uid": "100000000",
          "timezone": 8,
          "list": [
            {
              "uigf_gacha_type": "301",
              "gacha_type": "301",
              "item_id": "10000002",
              "time": "2023-01-01 00:00:00",
              "id": "1000000000000000000"
            }
          ]
        }
      ]
    }"#;

    let records = UigfReader {
      businesses: HashMap::from_iter([(AccountBusiness::GenshinImpact, vec![100_000_000])]),
      fallback_lang: "en-us".into(),
    }
    .read_from(MetadataService::embedded(), Cursor::new(input))
    .unwrap();

    assert_eq!(records.len(), 1);
    assert_eq!(records[0].lang, "en-us");
    assert_eq!(records[0].item_name, "Kamisato Ayaka");
  }

  #[test]
  fn classic_uigf_reader_lang_fallback_v2_3() {
    // item.lang / info.lang missing → self.lang
    let input = br#"{
      "info": {
        "uid": "100000000",
        "uigf_version": "v2.3"
      },
      "list": [
        {
          "id": "1000000000000000000",
          "gacha_type": "301",
          "time": "2023-01-01 00:00:00",
          "item_id": "10000002",
          "uigf_gacha_type": "301"
        }
      ]
    }"#;

    let records = ClassicUigfReader {
      lang: "zh-cn".into(),
      uid: 100_000_000,
    }
    .read_from(MetadataService::embedded(), Cursor::new(input))
    .unwrap();

    assert_eq!(records.len(), 1);
    assert_eq!(records[0].lang, "zh-cn");
    assert_eq!(records[0].item_name, "神里绫华");
  }

  #[test]
  fn classic_srgf_reader_item_lang_preferred() {
    // item.lang = "zh-cn", info.lang = "en-us" → Use zh-cn
    let input = br#"{
      "info": {
        "uid": "100000000",
        "lang": "en-us",
        "srgf_version": "v1.0",
        "region_time_zone": 8
      },
      "list": [
        {
          "id": "1000000000000000000",
          "gacha_id": "1",
          "gacha_type": "301",
          "time": "2023-01-01 00:00:00",
          "item_id": "1001",
          "lang": "zh-cn"
        }
      ]
    }"#;

    let records = ClassicSrgfReader { uid: 100_000_000 }
      .read_from(MetadataService::embedded(), Cursor::new(input))
      .unwrap();

    assert_eq!(records.len(), 1);
    assert_eq!(records[0].lang, "zh-cn");
    assert_eq!(records[0].item_name, "三月七");
  }
}

// endregion
