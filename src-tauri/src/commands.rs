use crate::optimistic::{
    AnnotationEntry, BlueLightSettings, BookmarkEntry, DocumentViewState, OptimisticApplyResult,
    OptimisticSnapshot,
};
use crate::pdf_engine::{
    self, DocumentProperties, OutlineNode, PdfFilePayload, SearchSnippetResult,
};
use crate::state::AppState;
use serde::Serialize;
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackendRuntimeInfo {
    pub runtime: &'static str,
    pub pdf_parser: &'static str,
    pub pdfium_enabled: bool,
    pub metadata_cache_entries: usize,
    pub pending_optimistic_ops: usize,
}

// ---------------------------------------------------------------------------
// File opening & Electron-parity IPC commands
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn get_initial_pdf_files(state: State<'_, AppState>) -> Vec<PdfFilePayload> {
    let paths: Vec<String> = {
        match state.pending_pdf_paths.lock() {
            Ok(mut guard) => std::mem::take(&mut *guard),
            Err(_) => return Vec::new(),
        }
    };

    let mut payloads = Vec::with_capacity(paths.len());
    for path in paths {
        if let Ok(payload) = pdf_engine::read_pdf_payload(&path) {
            payloads.push(payload);
        }
    }
    payloads
}

#[tauri::command]
pub fn read_pdf_by_path(file_path: String) -> Result<PdfFilePayload, String> {
    pdf_engine::read_pdf_payload(&file_path)
}

#[tauri::command]
pub async fn open_pdf_dialog(app: AppHandle) -> Result<Option<PdfFilePayload>, String> {
    let (tx, rx) = std::sync::mpsc::channel();
    app.dialog()
        .file()
        .add_filter("PDF Documents", &["pdf"])
        .pick_file(move |file_path| {
            let _ = tx.send(file_path);
        });

    match rx.recv() {
        Ok(Some(path)) => {
            let path_str = path.to_string();
            Ok(Some(pdf_engine::read_pdf_payload(&path_str)?))
        }
        Ok(None) => Ok(None),
        Err(e) => Err(format!("Dialog channel error: {}", e)),
    }
}

// ---------------------------------------------------------------------------
// Rust lopdf parsing, search & structural editing commands
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn get_pdf_metadata(
    file_path: String,
    state: State<'_, AppState>,
) -> Result<DocumentProperties, String> {
    if let Some(cached) = state.get_cached_metadata(&file_path) {
        return Ok(cached);
    }
    let props = pdf_engine::parse_pdf_metadata(&file_path)?;
    state.insert_cached_metadata(file_path, props.clone());
    Ok(props)
}

#[tauri::command]
pub fn get_pdf_outline(file_path: String) -> Result<Vec<OutlineNode>, String> {
    pdf_engine::parse_pdf_outline(&file_path)
}

#[tauri::command]
pub fn extract_page_text(file_path: String, page_number: u32) -> Result<String, String> {
    pdf_engine::extract_page_text(&file_path, page_number)
}

#[tauri::command]
pub fn search_pdf_text(
    file_path: String,
    query: String,
    case_sensitive: Option<bool>,
    max_results: Option<usize>,
) -> Result<Vec<SearchSnippetResult>, String> {
    pdf_engine::search_pdf_text(&file_path, &query, case_sensitive.unwrap_or(false), max_results)
}

#[tauri::command]
pub fn delete_pdf_pages(
    input_path: String,
    pages_to_delete: Vec<u32>,
    output_path: String,
) -> Result<u32, String> {
    pdf_engine::delete_pdf_pages(&input_path, &pages_to_delete, &output_path)
}

#[tauri::command]
pub fn split_pdf(
    input_path: String,
    keep_pages: Vec<u32>,
    output_path: String,
) -> Result<u32, String> {
    pdf_engine::split_pdf(&input_path, &keep_pages, &output_path)
}

#[tauri::command]
pub fn rotate_pdf_pages(
    input_path: String,
    target_pages: Vec<u32>,
    delta_degrees: i32,
    output_path: String,
) -> Result<u32, String> {
    pdf_engine::rotate_pdf_pages(&input_path, &target_pages, delta_degrees, &output_path)
}

#[tauri::command]
pub fn merge_pdfs(input_paths: Vec<String>, output_path: String) -> Result<u32, String> {
    pdf_engine::merge_pdfs(&input_paths, &output_path)
}

#[tauri::command]
pub fn clear_pdf_cache(state: State<'_, AppState>) -> usize {
    state.clear_metadata_cache()
}

#[tauri::command]
pub fn get_backend_runtime_info(state: State<'_, AppState>) -> BackendRuntimeInfo {
    let pending_optimistic_ops = state
        .optimistic
        .lock()
        .map(|s| {
            s.annotations.pending_count()
                + s.bookmarks.pending_count()
                + s.view_states.pending_count()
                + s.blue_light.pending_count()
        })
        .unwrap_or(0);

    BackendRuntimeInfo {
        runtime: "tauri-2-rust",
        pdf_parser: "lopdf",
        pdfium_enabled: cfg!(feature = "pdfium"),
        metadata_cache_entries: state.metadata_cache_len(),
        pending_optimistic_ops,
    }
}

#[tauri::command]
pub fn open_windows_default_apps() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "", "ms-settings:defaultapps"])
            .spawn()
            .map_err(|e| format!("Failed to open Windows Default Apps settings: {}", e))?;
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Default PDF viewer settings shortcut is available on Windows 11.".to_string())
    }
}

#[cfg(feature = "pdfium")]
#[tauri::command]
pub fn render_thumbnail_png(
    file_path: String,
    page_number: u32,
    target_width_px: i32,
) -> Result<String, String> {
    pdf_engine::render_thumbnail_png_pdfium(&file_path, page_number, target_width_px)
}

#[cfg(not(feature = "pdfium"))]
#[tauri::command]
pub fn render_thumbnail_png(
    _file_path: String,
    _page_number: u32,
    _target_width_px: i32,
) -> Result<String, String> {
    Err("Native PDFium backend is disabled. Frontend pdf.js renders thumbnails by default to keep the binary small and DLL-free. Rebuild with --features pdfium to enable.".to_string())
}

// ---------------------------------------------------------------------------
// In-memory OptimisticStore<T> IPC commands
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn get_optimistic_snapshot(state: State<'_, AppState>) -> Result<OptimisticSnapshot, String> {
    let guard = state
        .optimistic
        .lock()
        .map_err(|_| "Optimistic state lock poisoned".to_string())?;
    Ok(guard.snapshot())
}

#[tauri::command]
pub fn apply_annotations(
    doc_key: String,
    entries: Vec<AnnotationEntry>,
    state: State<'_, AppState>,
) -> Result<OptimisticApplyResult<Vec<AnnotationEntry>>, String> {
    let mut guard = state
        .optimistic
        .lock()
        .map_err(|_| "Optimistic state lock poisoned".to_string())?;
    let mut next_map = guard.annotations.current().clone();
    next_map.insert(doc_key, entries.clone());
    let token = guard.annotations.apply(next_map);
    Ok(OptimisticApplyResult {
        token,
        version: guard.annotations.committed().version,
        current: entries,
    })
}

#[tauri::command]
pub fn commit_annotations(token: u64, state: State<'_, AppState>) -> Result<Option<u64>, String> {
    let mut guard = state
        .optimistic
        .lock()
        .map_err(|_| "Optimistic state lock poisoned".to_string())?;
    Ok(guard.annotations.commit_next(token))
}

#[tauri::command]
pub fn rollback_annotations(token: u64, state: State<'_, AppState>) -> Result<bool, String> {
    let mut guard = state
        .optimistic
        .lock()
        .map_err(|_| "Optimistic state lock poisoned".to_string())?;
    Ok(guard.annotations.rollback(token))
}

#[tauri::command]
pub fn apply_bookmarks(
    doc_key: String,
    entries: Vec<BookmarkEntry>,
    state: State<'_, AppState>,
) -> Result<OptimisticApplyResult<Vec<BookmarkEntry>>, String> {
    let mut guard = state
        .optimistic
        .lock()
        .map_err(|_| "Optimistic state lock poisoned".to_string())?;
    let mut next_map = guard.bookmarks.current().clone();
    next_map.insert(doc_key, entries.clone());
    let token = guard.bookmarks.apply(next_map);
    Ok(OptimisticApplyResult {
        token,
        version: guard.bookmarks.committed().version,
        current: entries,
    })
}

#[tauri::command]
pub fn commit_bookmarks(token: u64, state: State<'_, AppState>) -> Result<Option<u64>, String> {
    let mut guard = state
        .optimistic
        .lock()
        .map_err(|_| "Optimistic state lock poisoned".to_string())?;
    Ok(guard.bookmarks.commit_next(token))
}

#[tauri::command]
pub fn rollback_bookmarks(token: u64, state: State<'_, AppState>) -> Result<bool, String> {
    let mut guard = state
        .optimistic
        .lock()
        .map_err(|_| "Optimistic state lock poisoned".to_string())?;
    Ok(guard.bookmarks.rollback(token))
}

#[tauri::command]
pub fn apply_view_state(
    doc_key: String,
    view_state: DocumentViewState,
    state: State<'_, AppState>,
) -> Result<OptimisticApplyResult<DocumentViewState>, String> {
    let mut guard = state
        .optimistic
        .lock()
        .map_err(|_| "Optimistic state lock poisoned".to_string())?;
    let mut next_map = guard.view_states.current().clone();
    next_map.insert(doc_key, view_state.clone());
    let token = guard.view_states.apply(next_map);
    Ok(OptimisticApplyResult {
        token,
        version: guard.view_states.committed().version,
        current: view_state,
    })
}

#[tauri::command]
pub fn commit_view_state(token: u64, state: State<'_, AppState>) -> Result<Option<u64>, String> {
    let mut guard = state
        .optimistic
        .lock()
        .map_err(|_| "Optimistic state lock poisoned".to_string())?;
    Ok(guard.view_states.commit_next(token))
}

#[tauri::command]
pub fn rollback_view_state(token: u64, state: State<'_, AppState>) -> Result<bool, String> {
    let mut guard = state
        .optimistic
        .lock()
        .map_err(|_| "Optimistic state lock poisoned".to_string())?;
    Ok(guard.view_states.rollback(token))
}

#[tauri::command]
pub fn apply_blue_light(
    settings: BlueLightSettings,
    state: State<'_, AppState>,
) -> Result<OptimisticApplyResult<BlueLightSettings>, String> {
    let mut guard = state
        .optimistic
        .lock()
        .map_err(|_| "Optimistic state lock poisoned".to_string())?;
    let token = guard.blue_light.apply(settings.clone());
    Ok(OptimisticApplyResult {
        token,
        version: guard.blue_light.committed().version,
        current: settings,
    })
}

#[tauri::command]
pub fn commit_blue_light(token: u64, state: State<'_, AppState>) -> Result<Option<u64>, String> {
    let mut guard = state
        .optimistic
        .lock()
        .map_err(|_| "Optimistic state lock poisoned".to_string())?;
    Ok(guard.blue_light.commit_next(token))
}

#[tauri::command]
pub fn rollback_blue_light(token: u64, state: State<'_, AppState>) -> Result<bool, String> {
    let mut guard = state
        .optimistic
        .lock()
        .map_err(|_| "Optimistic state lock poisoned".to_string())?;
    Ok(guard.blue_light.rollback(token))
}

#[tauri::command]
pub fn release_document_state(doc_key: String, state: State<'_, AppState>) -> Result<(), String> {
    let mut guard = state
        .optimistic
        .lock()
        .map_err(|_| "Optimistic state lock poisoned".to_string())?;
    guard.release_document(&doc_key);
    Ok(())
}
