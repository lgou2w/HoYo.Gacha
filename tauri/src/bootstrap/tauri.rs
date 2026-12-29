use std::env;
use std::error::Error as StdError;
use std::sync::Arc;

use tauri::webview::{ScrollBarStyle, WebviewWindowBuilder};
use tauri::window::Color;
use tauri::{
  App, Builder as TauriBuilder, Manager, WebviewUrl, Window, WindowEvent, generate_context,
  generate_handler,
};
use tracing::{debug, error, info};

use crate::bootstrap::context::{Context, ThemeData};
use crate::bootstrap::window_state::WindowState;
use crate::constants;

// Main window configuration
const MAIN_WINDOW_LABEL: &str = "main";
const MAIN_WINDOW_ENTRYPOINT: &str = "index.html"; // See: Vite
const MAIN_WINDOW_CLASSNAME: &str = constants::ID;
const MAIN_WINDOW_TITLE: &str = constants::APP_NAME;
const MAIN_WINDOW_WIDTH: f64 = 1280.;
const MAIN_WINDOW_HEIGHT: f64 = 720.;
const MAIN_WINDOW_FULLSCREEN: bool = false;
const MAIN_WINDOW_RESIZABLE: bool = true;
const MAIN_WINDOW_DECORATIONS: bool = false;

/// Tauri application lifecycle
pub async fn run(context: Context) -> ! {
  info!("Running Tauri application...");
  tauri::async_runtime::set(tokio::runtime::Handle::current());

  // Wrap the context in an Arc for shared ownership
  let context = Arc::new(context);

  // Load theme data
  let theme_data = context.load_theme_data().await.unwrap_or_default();

  // Build and run the Tauri application
  let exit_code = {
    debug!("Creating Tauri application...");

    let context_cloned = Arc::clone(&context);
    let app = TauriBuilder::default()
      .plugin(tauri_plugin_clipboard_manager::init())
      .plugin(tauri_plugin_shell::init())
      .setup(move|app| setup(app, context_cloned, theme_data))
      .on_window_event(on_window_event)
      .invoke_handler(generate_handler![
        // App
        crate::bootstrap::handlers::locale,
        crate::bootstrap::handlers::environment,
        crate::bootstrap::handlers::system_fonts,
        crate::bootstrap::handlers::create_app_lnk,
        crate::bootstrap::handlers::open_database_folder,
        crate::bootstrap::handlers::reveal_in_explorer,
        crate::bootstrap::handlers::pick_file,
        crate::bootstrap::handlers::pick_folder,
        // KValue
        crate::database::schemas::kvalue_handlers::database_find_kvalue,
        crate::database::schemas::kvalue_handlers::database_create_kvalue,
        crate::database::schemas::kvalue_handlers::database_update_kvalue,
        crate::database::schemas::kvalue_handlers::database_upsert_kvalue,
        crate::database::schemas::kvalue_handlers::database_delete_kvalue,
        // Account
        crate::database::schemas::account_handlers::database_find_accounts,
        crate::database::schemas::account_handlers::database_find_account,
        crate::database::schemas::account_handlers::database_create_account,
        crate::database::schemas::account_handlers::database_update_account_data_folder,
        crate::database::schemas::account_handlers::database_update_account_properties,
        crate::database::schemas::account_handlers::database_update_account_data_folder_and_properties,
        crate::database::schemas::account_handlers::database_delete_account,
        // GachaRecord
        crate::database::schemas::gacha_record_handlers::database_find_gacha_records,
        crate::database::schemas::gacha_record_handlers::database_find_gacha_records_with_limit,
        crate::database::schemas::gacha_record_handlers::database_delete_gacha_records,
        crate::database::schemas::gacha_record_handlers::database_delete_gacha_records_with_newer_than_end_id,
        // Business
        crate::business::handlers::business_metadata_hash,
        crate::business::handlers::business_metadata_locales,
        crate::business::handlers::business_metadata_items,
        crate::business::handlers::business_validate_uid,
        crate::business::handlers::business_locate_data_folder,
        crate::business::handlers::business_from_webcaches_gacha_url,
        crate::business::handlers::business_from_dirty_gacha_url,
        crate::business::handlers::business_resolve_image,
        crate::business::handlers::business_analyze_records,
        crate::business::handlers::business_fetch_records,
        crate::business::handlers::business_import_records_uigf_prepare,
        crate::business::handlers::business_import_records_uigf_confirm,
        crate::business::handlers::business_export_records_uigf_prepare,
        crate::business::handlers::business_export_records_uigf_confirm,
        crate::business::handlers::business_import_records_single,
        crate::business::handlers::business_export_records_single,
      ])
      .build(generate_context!())
      .expect("error while building Tauri application");

    // Wait for it to exit
    debug!("Starting Tauri application...");
    app.run_return(|_, _| ())
  };

  // Close the context and exit the process
  info!(message = "Tauri application exited", exit_code);
  Arc::into_inner(context)
    .expect("Unable to get context ownership")
    .close(exit_code)
    .await
}

// Setup function for Tauri application
#[tracing::instrument(skip_all)]
fn setup(
  app: &mut App,
  context: Arc<Context>,
  theme_data: ThemeData,
) -> Result<(), Box<dyn StdError + 'static>> {
  debug!("Setting up Tauri application...");

  // Load window state
  let (has_window_state, window_state) = context.load_window_state();

  // Shared context states
  app.manage(Arc::clone(&context.env));
  app.manage(Arc::clone(&context.metadata));
  app.manage(Arc::clone(&context.database));
  app.manage(window_state.clone()); // Because it's Arc

  // Create main window
  let window = WebviewWindowBuilder::new(
    app,
    MAIN_WINDOW_LABEL,
    WebviewUrl::App(MAIN_WINDOW_ENTRYPOINT.into()),
  )
  .window_classname(MAIN_WINDOW_CLASSNAME)
  .title(MAIN_WINDOW_TITLE)
  .inner_size(MAIN_WINDOW_WIDTH, MAIN_WINDOW_HEIGHT)
  .fullscreen(MAIN_WINDOW_FULLSCREEN)
  .resizable(MAIN_WINDOW_RESIZABLE)
  .decorations(MAIN_WINDOW_DECORATIONS)
  .transparent(!MAIN_WINDOW_DECORATIONS)
  .theme(theme_data.color_scheme)
  // HACK: FluentOverlay is enabled by default
  .scroll_bar_style(if matches!(theme_data.fluent_overlay, None | Some(true)) {
    ScrollBarStyle::FluentOverlay
  } else {
    ScrollBarStyle::Default
  })
  // Required for Mica: DWM treats black as transparent and any other RGB as opaque.
  // Since tao 0.38.0 (Tauri 2.13.1), the default white background is no longer covered by the WebView in time.
  .background_color(Color::from([0, 0, 0, 0]))
  .visible(false) // Later shown when ready
  .center()
  .build()?;

  hg_ffi::on_tauri_setup(app, &window)?;

  // Open devtools in debug or when specifying environment variable
  let devtools = cfg!(debug_assertions) || env::var(constants::ENV_DEVTOOLS).is_ok();
  if devtools {
    debug!("Opening devtools for main window");
    window.open_devtools();
  }

  #[cfg(windows)]
  {
    let context_cloned = Arc::clone(&context);
    window.with_webview(move |webview| {
      // Store the WebView2 version in the context
      if let Ok(Ok(value)) = hg_ffi::webview::version(&webview) {
        info!("Webview2 version: {value:?}");
        let _ = context_cloned.env.webview_version.set(value);
      }

      // Set WebView2 accelerator keys
      if let Err(err) = hg_ffi::webview::set_accelerator_keys_enabled(&webview, devtools) {
        error!(message = "Failed to set webview accelerator keys", ?err);
      }

      // Set WebView2 default context menus
      if let Err(err) = hg_ffi::webview::set_default_context_menus_enabled(&webview, devtools) {
        error!(
          message = "Failed to set webview default context menus",
          ?err
        );
      }
    })?;
  }

  #[cfg(windows)]
  window.set_effects(
    tauri::window::EffectsBuilder::new()
      .effect(tauri::window::Effect::Mica)
      .build(),
  )?;

  // Intersect the window state if it success,
  // otherwise update it with the current window state
  if has_window_state {
    window_state.intersects(&window)?;
  } else {
    window_state.update(&window)?;
  }

  // Show and focus the window when it's ready
  window.show()?;
  window.set_focus()?;

  debug!("Tauri application setup complete");
  Ok(())
}

// Window event for Tauri application
fn on_window_event(window: &Window, event: &WindowEvent) {
  if window.label() != MAIN_WINDOW_LABEL {
    return;
  }

  use tauri::WindowEvent;
  match event {
    WindowEvent::CloseRequested { .. } => {
      let main_window = window.get_webview_window(MAIN_WINDOW_LABEL).unwrap();
      let window_state = window.state::<WindowState>();
      match window_state.update(&main_window) {
        Err(err) => error!(message = "Failed to update window state on close", ?err),
        Ok(()) => window_state.save(),
      }
    }
    WindowEvent::Moved(position) => {
      window.state::<WindowState>().moving(position);
    }
    WindowEvent::Resized(size) => {
      window.state::<WindowState>().resizing(window, size);
    }
    _ => {}
  }
}
