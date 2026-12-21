use std::process;
use std::sync::Arc;

use serde::Deserialize;
use tauri::Theme;
use tracing::{error, info};

use crate::bootstrap::environment::Environment;
use crate::bootstrap::tracing::Tracing;
use crate::bootstrap::window_state::WindowState;
use crate::business::metadata::MetadataService;
use crate::database::Database;

pub struct Context {
  tracing: Tracing,

  // Shared to Tauri state
  pub env: Arc<Environment>,
  pub metadata: Arc<MetadataService>,
  pub database: Arc<Database>,
  window_state: WindowState, // Because it's Arc
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThemeData {
  // pub namespace: Option<String>,
  pub color_scheme: Option<Theme>,
  // pub scale: Option<u32>,
  // pub font: Option<String>,
  pub fluent_overlay: Option<bool>,
}

// See: app/contexts/Theme/store.ts
const KEY_THEME_DATA: &str = "HG_THEME_DATA";

impl Context {
  #[tracing::instrument]
  pub async fn new() -> Self {
    let tracing = Tracing::new();

    info!("Initializing application context");
    let env = Environment::new();
    let metadata = MetadataService::load()
      .await
      .expect("Failed to initialize gacha metadata");

    let database = Database::new().await.expect("Failed to connect database");
    database
      .apply_migrations()
      .await
      .expect("Failed to apply database migrations");

    Self {
      tracing,
      env: Arc::new(env),
      metadata: Arc::new(metadata),
      database: Arc::new(database),
      window_state: WindowState::default(),
    }
  }

  pub async fn close(self, exit_code: i32) -> ! {
    info!("Closing application context");

    // Other cleanup tasks can be added here
    self.database.close();
    //

    info!("bye!");
    self.tracing.close();

    // Exit the process with the given code
    process::exit(exit_code)
  }

  /// Loads the theme data from the database and returns an `Option<ThemeData>`.
  #[tracing::instrument(skip_all)]
  pub async fn load_theme_data(&self) -> Option<ThemeData> {
    use crate::database::schemas::{KValue, KValueQuestioner};

    if let Some(KValue { val, .. }) = self
      .database
      .interact(|conn| conn.find_kvalue(KEY_THEME_DATA.into()))
      .await
      .inspect_err(|err| error!(message = "Failed to load theme data from database", ?err))
      .ok()
      .flatten()
    {
      match serde_json::from_str::<ThemeData>(&val) {
        Ok(theme_data) => {
          info!(message = "Loaded theme data from database", ?theme_data);
          return Some(theme_data);
        }
        Err(err) => {
          // Delete corrupted data
          error!(message = "Failed to deserialize theme data", ?err);
          let _ = self
            .database
            .interact(|conn| conn.delete_kvalue(KEY_THEME_DATA.into()))
            .await;
        }
      }
    }

    None
  }

  /// Loads the window state from the file and returns a tuple containing a boolean indicating whether the state was loaded successfully and the `WindowState` instance.
  pub fn load_window_state(&self) -> (bool, WindowState) {
    if self.window_state.load() {
      // You can clone it freely because its internal is Arc.
      (true, self.window_state.clone())
    } else {
      (false, WindowState::default())
    }
  }
}
