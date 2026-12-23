pub mod commands;
pub mod optimistic;
pub mod pdf_engine;
pub mod state;

use state::AppState;
use tauri::{Emitter, Manager};

/// Extracts valid `.pdf` file paths from process command-line arguments.
fn extract_pdf_args(args: impl IntoIterator<Item = String>) -> Vec<String> {
    args.into_iter()
        .skip(1)
        .filter(|arg| !arg.is_empty() && !arg.starts_with('-'))
        .filter(|arg| pdf_engine::validate_pdf_path(arg).is_ok())
        .collect()
}

/// Transparently bridges the existing frontend's `window.electronAPI` calls to Tauri 2 IPC
/// so zero lines of existing React/TypeScript UI code need to be modified.
const TAURI_COMPAT_SHIM: &str = r#"
(function () {
  if (window.electronAPI) return;
  const invoke = (cmd, args) => window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke(cmd, args || {});
  const decodeBase64 = (b64) => {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  };
  const toPayload = (item) => {
    if (!item || !item.bytesBase64) return null;
    return {
      filePath: item.filePath,
      fileName: item.fileName,
      bytes: decodeBase64(item.bytesBase64),
    };
  };

  window.electronAPI = {
    isElectron: true,
    getInitialPdfFiles: async () => {
      try {
        const items = await invoke('get_initial_pdf_files');
        return Array.isArray(items) ? items.map(toPayload).filter(Boolean) : [];
      } catch (err) {
        console.error('Tauri get_initial_pdf_files failed:', err);
        return [];
      }
    },
    readPdfByPath: async (filePath) => {
      try {
        const item = await invoke('read_pdf_by_path', { filePath });
        return toPayload(item);
      } catch (err) {
        console.error('Tauri read_pdf_by_path failed:', err);
        return null;
      }
    },
    onOpenPdfFile: (callback) => {
      const listeners = window.__TAURI__ && window.__TAURI__.event;
      if (!listeners || !listeners.listen) return () => {};
      let disposed = false;
      let unlistenFn = null;
      listeners.listen('evince://open-pdf', (event) => {
        const payload = toPayload(event && event.payload);
        if (payload && !disposed) callback(payload);
      }).then((fn) => {
        if (disposed) fn();
        else unlistenFn = fn;
      });
      return () => {
        disposed = true;
        if (unlistenFn) unlistenFn();
      };
    },
  };
})();
"#;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let initial_pdfs = extract_pdf_args(std::env::args());
    let app_state = AppState::default();
    if let Ok(mut pending) = app_state.pending_pdf_paths.lock() {
        pending.extend(initial_pdfs);
    }

    tauri::Builder::default()
        // single-instance MUST be registered first so double-clicking another PDF opens a tab in the running window
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            let pdfs = extract_pdf_args(argv);
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
            for path in pdfs {
                if let Ok(payload) = pdf_engine::read_pdf_payload(&path) {
                    let _ = app.emit("evince://open-pdf", payload);
                }
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .manage(app_state)
        .setup(|app| {
            // Guarantees `window.electronAPI` shim runs BEFORE React/pdf.js scripts execute
            let builder = tauri::WebviewWindowBuilder::new(
                app,
                "main",
                tauri::WebviewUrl::App("index.html".into()),
            )
            .title("PDF VIEWER")
            .inner_size(1280.0, 820.0)
            .min_inner_size(720.0, 500.0)
            .resizable(true)
            .initialization_script(TAURI_COMPAT_SHIM);

            #[cfg(target_os = "windows")]
            let builder = {
                let mut b = builder.additional_browser_args(
                    "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --disable-background-networking --disable-component-update --disable-extensions --disable-sync --js-flags=--max-old-space-size=192",
                );
                if let Ok(local_dir) = app.path().app_local_data_dir() {
                    b = b.data_directory(local_dir.join("webview2-profile"));
                }
                b
            };

            let _window = builder.build()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_initial_pdf_files,
            commands::read_pdf_by_path,
            commands::open_pdf_dialog,
            commands::get_pdf_metadata,
            commands::get_pdf_outline,
            commands::extract_page_text,
            commands::search_pdf_text,
            commands::delete_pdf_pages,
            commands::split_pdf,
            commands::rotate_pdf_pages,
            commands::merge_pdfs,
            commands::clear_pdf_cache,
            commands::get_backend_runtime_info,
            commands::open_windows_default_apps,
            commands::render_thumbnail_png,
            commands::get_optimistic_snapshot,
            commands::apply_annotations,
            commands::commit_annotations,
            commands::rollback_annotations,
            commands::apply_bookmarks,
            commands::commit_bookmarks,
            commands::rollback_bookmarks,
            commands::apply_view_state,
            commands::commit_view_state,
            commands::rollback_view_state,
            commands::apply_blue_light,
            commands::commit_blue_light,
            commands::rollback_blue_light,
            commands::release_document_state,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Tauri 2 application");
}
