use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Instant;

use hg_gamebiz::Uid;
use serde::Deserialize;
use tauri::ipc::{Channel, IpcResponse, Response};
use tracing::debug;

use crate::business::conversion::{
  ClassicSrgf, ClassicSrgfReader, ClassicSrgfWriter, ClassicUigf, ClassicUigfReader,
  ClassicUigfWriter, ConversionReader, ConversionSummarizer, ConversionSummary, ConversionWriter,
  ExportReport, ExportableAccount, ExportedAccount, ImportProgress, ImportReport, ImportSelection,
  UigfError, UigfExportPlan, UigfReader, UigfSummarizer, UigfWriter,
};
use crate::business::data_folder::{
  DataFolder, DataFolderLocateError, DataFolderLocator, DataFolderLocatorFactory,
};
use crate::business::fetcher::{self, FetchEventPayload, FetchOptions, GachaFetchError};
use crate::business::img_resolver;
use crate::business::metadata::TauriMetadataState;
use crate::business::stats::{AnalyzeContext, AnalyzeRecord, GachaStats};
use crate::business::url::{GachaUrl, GachaUrlError};
use crate::database::schemas::{
  AccountBusiness, GachaRecordQuestioner, GachaRecordSaveOnConflict, save_transaction,
};
use crate::database::{DatabaseError, TauriDatabaseState};
use crate::error::{AppError, BoxDynDetailedError, DetailedError};

#[allow(clippy::result_unit_err)]
#[tauri::command]
pub async fn business_metadata_hash(state: TauriMetadataState<'_>) -> Result<Arc<str>, ()> {
  Ok(state.hash().await)
}

#[allow(clippy::result_unit_err)]
#[tauri::command]
pub async fn business_metadata_locales(
  state: TauriMetadataState<'_>,
  business: AccountBusiness,
) -> Result<Option<Vec<String>>, ()> {
  let metadata = { &*state.read().await };
  match metadata.locales(business.into()) {
    None => Ok(None),
    Some(locales) => {
      let ret = locales.map(|locale| locale.lang().to_owned()).collect();
      Ok(Some(ret))
    }
  }
}

#[allow(clippy::result_unit_err)]
#[tauri::command]
pub async fn business_metadata_items(
  state: TauriMetadataState<'_>,
  business: AccountBusiness,
  category: String,
) -> Result<Option<Vec<u32>>, ()> {
  let metadata = { &*state.read().await };
  match metadata.locales(business.into()) {
    None => Ok(None),
    Some(mut locales) => {
      if let Some(first) = locales.next() {
        let items = first
          .items()
          .values()
          .filter(|item| item.category == category)
          .map(|item| item.item_id)
          .collect();

        Ok(Some(items))
      } else {
        Ok(None)
      }
    }
  }
}

#[tauri::command]
pub async fn business_validate_uid(business: AccountBusiness, uid: u32) -> Option<&'static str> {
  Uid::parse(business.as_game(), uid).map(|res| res.gamebiz().server().as_str())
}

#[tauri::command]
#[tracing::instrument]
pub async fn business_locate_data_folder(
  business: AccountBusiness,
  uid: u32,
  factory: DataFolderLocatorFactory,
) -> Result<Option<DataFolder>, AppError<DataFolderLocateError>> {
  // Generally, the uid should be valid, but we still need to check it here to avoid panics.
  let Some(uid) = Uid::parse(business.as_game(), uid) else {
    return Ok(None);
  };

  let data_folder = factory.locate(business, uid).await?;
  Ok(Some(data_folder))
}

#[tauri::command]
#[tracing::instrument]
pub async fn business_from_webcaches_gacha_url(
  business: AccountBusiness,
  uid: u32,
  data_folder: PathBuf,
) -> Result<Option<GachaUrl>, AppError<GachaUrlError>> {
  // Generally, the uid should be valid, but we still need to check it here to avoid panics.
  let Some(uid) = Uid::parse(business.as_game(), uid) else {
    return Ok(None);
  };

  let url = GachaUrl::from_webcaches(business, uid, data_folder).await?;
  Ok(Some(url))
}

#[tauri::command]
#[tracing::instrument(skip(dirty))]
pub async fn business_from_dirty_gacha_url(
  business: AccountBusiness,
  uid: u32,
  dirty: String,
) -> Result<Option<GachaUrl>, AppError<GachaUrlError>> {
  // Generally, the uid should be valid, but we still need to check it here to avoid panics.
  let Some(uid) = Uid::parse(business.as_game(), uid) else {
    return Ok(None);
  };

  let url = GachaUrl::from_dirty(business, uid, dirty).await?;
  Ok(Some(url))
}

#[tauri::command]
#[tracing::instrument]
pub async fn business_resolve_image(
  business: AccountBusiness,
  item_category: String,
  item_id: u32,
  online: Option<bool>,
) -> Result<impl IpcResponse, String> {
  match img_resolver::resolve(business, item_category, item_id, online).await {
    Ok(None) => Ok(Response::new(vec![])),
    Ok(Some(data)) => Ok(Response::new(data)),
    Err(err) => Err(err.to_string()),
  }
}

#[tauri::command]
#[tracing::instrument(skip(metadata, database))]
pub async fn business_analyze_records(
  metadata: TauriMetadataState<'_>,
  database: TauriDatabaseState<'_>,
  business: AccountBusiness,
  uid: u32,
  custom_locale: Option<String>,
) -> Result<serde_json::Value, AppError<DatabaseError>> {
  debug!(message = "Preparing to analyze records");

  // Generally, the uid should be valid, but we still need to check it here to avoid panics.
  let Some(uid) = Uid::parse(business.as_game(), uid) else {
    return Ok(serde_json::Value::Null);
  };

  let records = database
    .interact(move |conn| conn.find_analysis_records(business, uid.value()))
    .await?;

  let start = Instant::now();
  let records: Vec<AnalyzeRecord<'_>> = records.iter().map(AnalyzeRecord::from).collect();

  let metadata = &*{ metadata.read().await };
  let stats = GachaStats::analyze(AnalyzeContext::new(
    Some(metadata),
    business,
    uid,
    &records,
    custom_locale.as_deref(),
  ));

  debug!(
    message = "Analysis completed",
    records = records.len(),
    elapsed = ?start.elapsed()
  );

  // SAFETY: GachaStats is serializable
  Ok(serde_json::to_value(stats).unwrap())
}

#[tauri::command]
// #[tracing::instrument(skip(database, metadata, event_channel))] // See: fetcher::fetch
pub async fn business_fetch_records(
  database: TauriDatabaseState<'_>,
  metadata: TauriMetadataState<'_>,
  event_channel: Channel<FetchEventPayload>,
  options: FetchOptions<'_>,
) -> Result<i64, AppError<GachaFetchError>> {
  let metadata = { &*metadata.read().await };
  let result = fetcher::fetch(&database, metadata, event_channel, options)
    .await
    .map_err(AppError::from);

  // Flash the window and beep if unfocused to
  // notify the user that the fetching is completed
  let _ = hg_ffi::flash_window(None);
  result
}

// Import UIGF v4 Step 1: Summarize
#[tauri::command]
#[tracing::instrument]
pub async fn business_import_records_uigf_prepare(
  input: PathBuf,
) -> Result<ConversionSummary, AppError<UigfError>> {
  UigfSummarizer.summarize(input).map_err(Into::into)
}

// Import UIGF v4 Step 2: Confirm
#[tauri::command]
#[tracing::instrument(skip(database, metadata, progress_channel))]
pub async fn business_import_records_uigf_confirm(
  database: TauriDatabaseState<'_>,
  metadata: TauriMetadataState<'_>,
  input: PathBuf,
  selection: ImportSelection,
  save_on_conflict: Option<GachaRecordSaveOnConflict>,
  progress_channel: Channel<ImportProgress>,
) -> Result<ImportReport, BoxDynDetailedError> {
  let metadata = { &*metadata.read().await };
  let reader = UigfReader {
    businesses: selection.businesses,
    fallback_lang: selection.fallback_lang,
  };

  let records = reader.read(metadata, input).map_err(DetailedError::boxed)?;
  let mut report = ImportReport::compute(&reader.businesses, &records);
  let total = records.len() as u64;

  let progress_channel_cloned = progress_channel.clone(); // Arc inner
  report.total_changes = save_transaction(
    &database,
    records,
    save_on_conflict.unwrap_or_default(),
    Some(move |completes| {
      let _ = progress_channel_cloned.send(ImportProgress::Saving {
        current: completes,
        total,
      });
    }),
  )
  .await
  .map_err(DetailedError::boxed)?;

  let _ = progress_channel.send(ImportProgress::Done);
  Ok(report)
}

// Export UIGF v4 Step 1: Exportable
#[tauri::command]
#[tracing::instrument(skip(database))]
pub async fn business_export_records_uigf_prepare(
  database: TauriDatabaseState<'_>,
) -> Result<Vec<ExportableAccount>, AppError<DatabaseError>> {
  let accounts = database
    .interact(|conn| conn.find_exportable_record_accounts())
    .await?
    .into_iter()
    .map(Into::into)
    .collect();

  Ok(accounts)
}

// Export UIGF v4 Step 2: Confirm
#[tauri::command]
#[tracing::instrument(skip(database, metadata))]
pub async fn business_export_records_uigf_confirm(
  database: TauriDatabaseState<'_>,
  metadata: TauriMetadataState<'_>,
  plan: UigfExportPlan,
  output_dir: PathBuf,
  filename: String,
  #[cfg(windows)] opener: Option<bool>,
) -> Result<ExportReport, BoxDynDetailedError> {
  let mut records = Vec::new();
  let mut exported = Vec::new();

  for (business, uids) in &plan.accounts {
    for uid in uids.keys() {
      let fetched = database
        .interact({
          let business = *business;
          let uid = *uid;
          move |conn| conn.find_gacha_records(business, uid)
        })
        .await
        .map_err(DetailedError::boxed)?;

      if fetched.is_empty() {
        continue;
      }

      exported.push(ExportedAccount {
        business: *business,
        uid: *uid,
        count: fetched.len() as u64,
      });

      records.extend(fetched);
    }
  }

  let writer = UigfWriter {
    uigf_version: plan.version,
    businesses: plan.accounts.clone(),
    export_time: time::OffsetDateTime::now_utc().to_offset(*crate::constants::LOCAL_OFFSET),
    pretty: plan.pretty,
    minimized: plan.minimized,
  };

  let metadata = { &*metadata.read().await };
  let output = writer
    .write(metadata, records, output_dir.join(&filename))
    .map_err(DetailedError::boxed)?;

  #[cfg(windows)]
  if opener == Some(true) {
    let _ = hg_ffi::open_with_explorer(&output);
  }

  Ok(ExportReport {
    path: output,
    exported,
  })
}

// Classic UIGF / SRGF

#[derive(Debug, Deserialize)]
pub enum ConversionReaderFactory {
  ClassicUigf(ClassicUigfReader),
  ClassicSrgf(ClassicSrgfReader),
}

#[derive(Debug, Deserialize)]
pub enum ConversionWriterFactory {
  ClassicUigf(ClassicUigfWriter),
  ClassicSrgf(ClassicSrgfWriter),
}

#[tauri::command]
#[tracing::instrument(skip(database, metadata, progress_channel))]
pub async fn business_import_records_single(
  database: TauriDatabaseState<'_>,
  metadata: TauriMetadataState<'_>,
  reader: ConversionReaderFactory,
  input: PathBuf,
  save_on_conflict: Option<GachaRecordSaveOnConflict>,
  progress_channel: Channel<ImportProgress>,
) -> Result<ImportReport, BoxDynDetailedError> {
  let metadata = { &*metadata.read().await };
  let records = match reader {
    ConversionReaderFactory::ClassicUigf(r) => r.read(metadata, &input),
    ConversionReaderFactory::ClassicSrgf(r) => r.read(metadata, &input),
  }
  .map_err(DetailedError::boxed)?;

  let mut businesses: HashMap<AccountBusiness, Vec<u32>> = HashMap::new();
  for record in &records {
    let uids = businesses.entry(record.business).or_default();
    if !uids.contains(&record.uid) {
      uids.push(record.uid);
    }
  }

  let mut report = ImportReport::compute(&businesses, &records);
  let total = records.len() as u64;

  let progress_channel_cloned = progress_channel.clone();
  report.total_changes = save_transaction(
    &database,
    records,
    save_on_conflict.unwrap_or_default(),
    Some(move |completes| {
      let _ = progress_channel_cloned.send(ImportProgress::Saving {
        current: completes,
        total,
      });
    }),
  )
  .await
  .map_err(DetailedError::boxed)?;

  let _ = progress_channel.send(ImportProgress::Done);
  Ok(report)
}

#[tauri::command]
#[tracing::instrument(skip(database, metadata))]
pub async fn business_export_records_single(
  database: TauriDatabaseState<'_>,
  metadata: TauriMetadataState<'_>,
  writer: ConversionWriterFactory,
  output_dir: PathBuf,
  filename: String,
  #[cfg(windows)] opener: Option<bool>,
) -> Result<ExportReport, BoxDynDetailedError> {
  let (business, uid) = match &writer {
    ConversionWriterFactory::ClassicUigf(w) => (ClassicUigf::BUSINESS, w.uid),
    ConversionWriterFactory::ClassicSrgf(w) => (ClassicSrgf::BUSINESS, w.uid),
  };

  let records = database
    .interact(move |conn| conn.find_gacha_records(business, uid))
    .await
    .map_err(DetailedError::boxed)?;

  let count = records.len() as u64;
  let metadata = { &*metadata.read().await };
  let output = match writer {
    ConversionWriterFactory::ClassicUigf(w) => {
      w.write(metadata, records, output_dir.join(&filename))
    }
    ConversionWriterFactory::ClassicSrgf(w) => {
      w.write(metadata, records, output_dir.join(&filename))
    }
  }
  .map_err(DetailedError::boxed)?;

  #[cfg(windows)]
  if opener == Some(true) {
    let _ = hg_ffi::open_with_explorer(&output);
  }

  Ok(ExportReport {
    path: output,
    exported: vec![ExportedAccount {
      business,
      uid,
      count,
    }],
  })
}
