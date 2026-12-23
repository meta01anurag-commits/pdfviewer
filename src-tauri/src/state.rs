use crate::optimistic::AppOptimisticState;
use crate::pdf_engine::DocumentProperties;
use std::collections::{HashMap, VecDeque};
use std::sync::Mutex;

/// Bounded metadata cache size so RAM stays flat across many opened tabs.
const MAX_CACHED_METADATA: usize = 8;

/// Thread-safe backend state shared across all Tauri commands.
pub struct AppState {
    /// PDF paths passed via CLI or double-clicked in Windows Explorer before WebView finishes booting.
    pub pending_pdf_paths: Mutex<Vec<String>>,
    /// In-memory optimistic store for annotations, bookmarks, view state, and blue light settings.
    pub optimistic: Mutex<AppOptimisticState>,
    /// Lightweight bounded cache of parsed PDF properties (never caches raw bytes or page bitmaps).
    metadata_cache: Mutex<(HashMap<String, DocumentProperties>, VecDeque<String>)>,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            pending_pdf_paths: Mutex::new(Vec::new()),
            optimistic: Mutex::new(AppOptimisticState::default()),
            metadata_cache: Mutex::new((HashMap::new(), VecDeque::new())),
        }
    }
}

impl AppState {
    pub fn get_cached_metadata(&self, path: &str) -> Option<DocumentProperties> {
        let guard = self.metadata_cache.lock().ok()?;
        guard.0.get(path).cloned()
    }

    pub fn insert_cached_metadata(&self, path: String, props: DocumentProperties) {
        if let Ok(mut guard) = self.metadata_cache.lock() {
            let (map, order) = &mut *guard;
            if !map.contains_key(&path) {
                while order.len() >= MAX_CACHED_METADATA {
                    if let Some(evicted) = order.pop_front() {
                        map.remove(&evicted);
                    }
                }
                order.push_back(path.clone());
            }
            map.insert(path, props);
        }
    }

    pub fn metadata_cache_len(&self) -> usize {
        self.metadata_cache.lock().map(|g| g.0.len()).unwrap_or(0)
    }

    pub fn clear_metadata_cache(&self) -> usize {
        if let Ok(mut guard) = self.metadata_cache.lock() {
            let count = guard.0.len();
            guard.0.clear();
            guard.1.clear();
            count
        } else {
            0
        }
    }
}
