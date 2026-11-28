use std::path::PathBuf;

use crate::bootstrap::environment::TauriEnvState;
use crate::constants;
use crate::database::TauriDatabaseState;

#[tauri::command]
pub fn locale() -> &'static str {
  &constants::LOCALE
}

#[tauri::command]
pub fn environment<'r>(env: TauriEnvState<'r>) -> serde_json::Value {
  env.to_json()
}

#[tauri::command]
pub fn system_fonts() -> Result<Vec<String>, String> {
  hg_ffi::system_fonts(&constants::LOCALE).map_err(|err| format!("{err:?}"))
}

#[tauri::command]
pub fn create_app_lnk() -> Result<(), String> {
  let desktop = hg_ffi::desktop_dir().map_err(|err| format!("{err:?}"))?;
  let dst_file = desktop.join(format!("{}.lnk", constants::APP_NAME));
  if dst_file.is_file() {
    Ok(())
  } else {
    hg_ffi::create_lnk(&*constants::EXE_PATH, dst_file).map_err(|err| format!("{err:?}"))
  }
}

#[tauri::command]
pub fn open_database_folder(state: TauriDatabaseState<'_>) {
  let _ = hg_ffi::open_with_explorer(&state.pool.manager().path);
}

/// Open the system file explorer at `path`, selecting it when possible.
///
/// [`hg_ffi::open_with_explorer`] runs `explorer /select,<path>`: for a file the
/// parent folder opens with the file selected, for a directory the parent folder
/// opens with the directory selected. That is the behaviour both callers want
/// (`open_database_folder` above and the conversion report's "open containing
/// folder").
#[tauri::command]
pub fn reveal_in_explorer(path: PathBuf) {
  let _ = hg_ffi::open_with_explorer(path);
}

#[tauri::command]
pub async fn pick_file(
  title: Option<String>,
  directory: Option<PathBuf>,
  filters: Option<Vec<(String, Vec<String>)>>,
) -> Option<PathBuf> {
  let mut rfd = hg_ffi::rfd::new(None)
    .set_title(title.unwrap_or_default())
    .set_directory(directory.unwrap_or_default());

  if let Some(filters) = filters {
    for (name, extensions) in filters {
      rfd = rfd.add_filter(name, &extensions);
    }
  }

  rfd.pick_file().await.map(Into::into)
}

#[tauri::command]
pub async fn pick_folder(title: Option<String>, directory: Option<PathBuf>) -> Option<PathBuf> {
  hg_ffi::rfd::new(None)
    .set_title(title.unwrap_or_default())
    .set_directory(directory.unwrap_or_default())
    .pick_folder()
    .await
    .map(Into::into)
}
