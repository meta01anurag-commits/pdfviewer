import type { AnnotationEntry, BookmarkEntry } from '../components/Sidebar';
import type { BlueLightSettings } from '../components/BlueLightControl';

/** A committed value paired with a monotonically increasing version number. */
export type Versioned<T> = {
  value: T;
  version: number;
};

/** View state mirror of Rust `DocumentViewState` in `src-tauri/src/optimistic.rs`. */
export interface DocumentViewState {
  page: number;
  zoomMode: 'custom' | 'fit-width' | 'fit-page';
  scale: number;
  rotation: number;
  dualPage: boolean;
  continuous: boolean;
  inverted: boolean;
}

/**
 * In-memory optimistic state store.
 * Updates are applied immediately so the UI feels instant; call `commit` once
 * the Rust backend confirms the operation, or `rollback` if it rejects.
 */
export class OptimisticStore<T> {
  private committed: Versioned<T>;
  private pending: Map<number, T> = new Map();
  private nextId = 0;

  constructor(initial: T, initialVersion = 0) {
    this.committed = { value: initial, version: initialVersion };
  }

  /** Latest optimistic value, falling back to the committed one. */
  get current(): T {
    let latestId = -1;
    let latestValue: T | undefined;
    for (const [id, value] of this.pending) {
      if (id > latestId) {
        latestId = id;
        latestValue = value;
      }
    }
    return latestId >= 0 ? (latestValue as T) : this.committed.value;
  }

  /** Last confirmed value and its version number. */
  get lastCommitted(): Versioned<T> {
    return this.committed;
  }

  /** Number of pending unconfirmed optimistic mutations. */
  get pendingCount(): number {
    return this.pending.size;
  }

  /** Apply immediately; returns a token used to commit or roll back. */
  apply(next: T): number {
    const id = this.nextId++;
    this.pending.set(id, next);
    return id;
  }

  /** Confirm a pending update with the backend-assigned version number. */
  commit(id: number, version: number): void {
    const value = this.pending.get(id);
    if (value === undefined) return;
    this.pending.delete(id);
    this.committed = { value, version };
  }

  /** Revert a pending update without altering the committed value. */
  rollback(id: number): void {
    this.pending.delete(id);
  }

  /** Replace committed state directly (e.g., when hydrating from Rust snapshot). */
  hydrate(value: T, version: number): void {
    this.pending.clear();
    this.committed = { value, version };
  }
}

export interface OptimisticSnapshot {
  annotations: Record<string, AnnotationEntry[]>;
  annotationsVersion: number;
  bookmarks: Record<string, BookmarkEntry[]>;
  bookmarksVersion: number;
  viewStates: Record<string, DocumentViewState>;
  viewStatesVersion: number;
  blueLight: BlueLightSettings;
  blueLightVersion: number;
}
