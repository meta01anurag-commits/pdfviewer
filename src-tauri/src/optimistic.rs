use serde::{Deserialize, Serialize};
use std::collections::HashMap;

/// A committed value paired with a monotonically increasing version number.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Versioned<T> {
    pub value: T,
    pub version: u64,
}

/// Generic in-memory optimistic state store.
///
/// Updates are applied immediately as pending entries so the UI responds
/// without waiting for disk I/O or validation. Call `commit` once the backend
/// confirms persistence, or `rollback` if it fails.
#[derive(Debug, Clone)]
pub struct OptimisticStore<T: Clone> {
    committed: Versioned<T>,
    pending: HashMap<u64, T>,
    next_id: u64,
}

impl<T: Clone> OptimisticStore<T> {
    pub fn new(initial: T) -> Self {
        Self {
            committed: Versioned {
                value: initial,
                version: 0,
            },
            pending: HashMap::new(),
            next_id: 0,
        }
    }

    /// Returns the latest pending optimistic value, falling back to the committed value.
    pub fn current(&self) -> &T {
        self.pending
            .iter()
            .max_by_key(|(id, _)| **id)
            .map(|(_, v)| v)
            .unwrap_or(&self.committed.value)
    }

    /// Returns the last committed value and its version.
    pub fn committed(&self) -> &Versioned<T> {
        &self.committed
    }

    /// Returns the number of unconfirmed optimistic updates currently pending.
    pub fn pending_count(&self) -> usize {
        self.pending.len()
    }

    /// Applies an optimistic update immediately and returns a token for commit/rollback.
    pub fn apply(&mut self, next: T) -> u64 {
        let id = self.next_id;
        self.next_id += 1;
        self.pending.insert(id, next);
        id
    }

    /// Confirms a pending optimistic update and advances the committed version.
    pub fn commit(&mut self, id: u64, version: u64) -> bool {
        if let Some(value) = self.pending.remove(&id) {
            self.committed = Versioned { value, version };
            true
        } else {
            false
        }
    }

    /// Convenience helper that commits using `committed.version + 1`.
    pub fn commit_next(&mut self, id: u64) -> Option<u64> {
        let next_version = self.committed.version.saturating_add(1);
        if self.commit(id, next_version) {
            Some(next_version)
        } else {
            None
        }
    }

    /// Reverts a pending optimistic update without modifying the committed value.
    pub fn rollback(&mut self, id: u64) -> bool {
        self.pending.remove(&id).is_some()
    }

    /// Drops all pending unconfirmed updates to reclaim memory immediately.
    pub fn clear_pending(&mut self) {
        self.pending.clear();
    }
}

/// Receipt returned to the frontend when applying an optimistic change.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OptimisticApplyResult<T> {
    pub token: u64,
    pub version: u64,
    pub current: T,
}

// ---------------------------------------------------------------------------
// Domain models matching the existing TypeScript frontend types exactly
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AnnotationEntry {
    pub id: String,
    pub page_number: u32,
    pub author: String,
    pub text: String,
    pub color: String,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkEntry {
    pub page_number: u32,
    pub label: String,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DocumentViewState {
    pub page: u32,
    pub zoom_mode: String,
    pub scale: f64,
    pub rotation: i32,
    pub dual_page: bool,
    pub continuous: bool,
    pub inverted: bool,
}

impl Default for DocumentViewState {
    fn default() -> Self {
        Self {
            page: 1,
            zoom_mode: "fit-page".to_string(),
            scale: 1.0,
            rotation: 0,
            dual_page: false,
            continuous: true,
            inverted: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BlueLightSettings {
    pub enabled: bool,
    pub intensity: f64,
    pub brightness: f64,
    pub temperature_k: u32,
}

impl Default for BlueLightSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            intensity: 0.35,
            brightness: 1.0,
            temperature_k: 3400,
        }
    }
}

/// Snapshot of all in-memory optimistic stores for instant frontend hydration.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OptimisticSnapshot {
    pub annotations: HashMap<String, Vec<AnnotationEntry>>,
    pub annotations_version: u64,
    pub bookmarks: HashMap<String, Vec<BookmarkEntry>>,
    pub bookmarks_version: u64,
    pub view_states: HashMap<String, DocumentViewState>,
    pub view_states_version: u64,
    pub blue_light: BlueLightSettings,
    pub blue_light_version: u64,
}

/// Unified in-memory optimistic state for the entire viewer session.
/// Kept compact inside Rust RAM so the WebView doesn't duplicate large histories.
pub struct AppOptimisticState {
    pub annotations: OptimisticStore<HashMap<String, Vec<AnnotationEntry>>>,
    pub bookmarks: OptimisticStore<HashMap<String, Vec<BookmarkEntry>>>,
    pub view_states: OptimisticStore<HashMap<String, DocumentViewState>>,
    pub blue_light: OptimisticStore<BlueLightSettings>,
}

impl Default for AppOptimisticState {
    fn default() -> Self {
        Self {
            annotations: OptimisticStore::new(HashMap::new()),
            bookmarks: OptimisticStore::new(HashMap::new()),
            view_states: OptimisticStore::new(HashMap::new()),
            blue_light: OptimisticStore::new(BlueLightSettings::default()),
        }
    }
}

impl AppOptimisticState {
    pub fn snapshot(&self) -> OptimisticSnapshot {
        OptimisticSnapshot {
            annotations: self.annotations.current().clone(),
            annotations_version: self.annotations.committed().version,
            bookmarks: self.bookmarks.current().clone(),
            bookmarks_version: self.bookmarks.committed().version,
            view_states: self.view_states.current().clone(),
            view_states_version: self.view_states.committed().version,
            blue_light: self.blue_light.current().clone(),
            blue_light_version: self.blue_light.committed().version,
        }
    }

    pub fn release_document(&mut self, doc_key: &str) {
        let mut next_views = self.view_states.current().clone();
        if next_views.remove(doc_key).is_some() {
            let token = self.view_states.apply(next_views);
            let _ = self.view_states.commit_next(token);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn apply_commit_advances_version() {
        let mut store = OptimisticStore::new(vec!["initial"]);
        assert_eq!(*store.current(), vec!["initial"]);
        assert_eq!(store.committed().version, 0);

        let token = store.apply(vec!["initial", "note-1"]);
        assert_eq!(*store.current(), vec!["initial", "note-1"]);
        assert_eq!(store.committed().version, 0);
        assert_eq!(store.pending_count(), 1);

        let version = store.commit_next(token).expect("token should commit");
        assert_eq!(version, 1);
        assert_eq!(store.committed().version, 1);
        assert_eq!(*store.current(), vec!["initial", "note-1"]);
        assert_eq!(store.pending_count(), 0);
    }

    #[test]
    fn rollback_restores_previous_value() {
        let mut store = OptimisticStore::new(10u32);
        let t1 = store.apply(20);
        let t2 = store.apply(30);
        assert_eq!(*store.current(), 30);

        assert!(store.rollback(t2));
        assert_eq!(*store.current(), 20);

        assert!(store.rollback(t1));
        assert_eq!(*store.current(), 10);
        assert_eq!(store.pending_count(), 0);
    }
}
